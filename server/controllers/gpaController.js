const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const StudentSchedule = require('../models/StudentSchedule');
const {
  PROBATION_CUTOFF,
  AT_RISK_FROM,
  HONORS_CUTOFF,
  calculateGpa,
  probationTarget,
  honorsProgress
} = require('../utils/gpaCalculator');

const STUDENT_ROLES = ['normalStudent', 'advisingStudent'];
const STAFF_ROLES = ['coordinator', 'administrator'];

// Same access as the transcript: students see their own GPA, advisors see their
// assigned advising students, coordinators and administrators see any student.
function canViewGpa(user, student) {
  if (STUDENT_ROLES.includes(user.role)) return String(user._id) === String(student._id);
  if (user.role === 'advisor') return student.role === 'advisingStudent' && student.assignedAdvisorEmail === user.email;
  return STAFF_ROLES.includes(user.role);
}

async function creditMapFor(codes) {
  const filter = codes ? { code: { $in: [...new Set(codes)] } } : {};
  const courses = await Course.find(filter).select('code name creditHours').lean();
  return {
    credit: new Map(courses.map((course) => [String(course.code).toUpperCase(), Number(course.creditHours || 0)])),
    name: new Map(courses.map((course) => [String(course.code).toUpperCase(), course.name]))
  };
}

// This term's courses: the student's latest visible schedule (one row per course),
// or the transcript rows marked "current" when there is no schedule.
async function currentCoursesFor(student, courseNames, creditByCode) {
  const filter = { student: student._id };
  if (student.role === 'normalStudent') Object.assign(filter, { scheduleType: 'standard', status: 'processed' });
  else Object.assign(filter, { status: { $in: ['readyForStudentReview', 'processed'] } });
  const schedule = await StudentSchedule.findOne(filter).sort({ updatedAt: -1 })
    .populate('term', 'name academicYear season').populate('entries.course', 'code name creditHours').lean();
  const byCode = new Map();
  if (schedule?.entries?.length) {
    for (const entry of schedule.entries) {
      const code = String(entry.course?.code || '').toUpperCase();
      if (code && !byCode.has(code)) byCode.set(code, { courseCode: code, courseName: entry.course?.name || code, creditHours: Number(entry.course?.creditHours || 0) });
    }
    return { termName: schedule.term?.name || null, source: 'schedule', courses: [...byCode.values()].filter((course) => course.creditHours > 0) };
  }
  for (const row of student.transcript || []) {
    if (row.status !== 'current') continue;
    const code = String(row.courseCode || '').toUpperCase();
    const creditHours = Number(creditByCode.get(code) || 0);
    if (code && creditHours && !byCode.has(code)) byCode.set(code, { courseCode: code, courseName: courseNames.get(code) || code, creditHours });
  }
  return { termName: null, source: byCode.size ? 'transcript' : 'none', courses: [...byCode.values()] };
}

async function buildGpaReport(student) {
  const codes = (student.transcript || []).map((row) => String(row.courseCode || '').toUpperCase());
  const { credit, name } = await creditMapFor(codes);
  const result = calculateGpa(student.transcript || [], credit);
  const currentTerm = await currentCoursesFor(student, name, credit);
  const currentHours = currentTerm.courses.reduce((total, course) => total + course.creditHours, 0);
  return {
    student: {
      id: student._id,
      studentId: student.studentId,
      fullName: student.fullName,
      major: student.major,
      currentSemester: student.currentSemester,
      academicStanding: student.academicStanding || null
    },
    gpa: {
      scale: 'German (0.7 best, 4.0 lowest pass, 5.0 fail)',
      calculated: result.calculated,
      stored: Number.isFinite(student.gpa) ? student.gpa : null,
      countedHours: result.countedHours,
      countedPoints: result.countedPoints,
      termsCounted: result.perTerm.length,
      status: result.status,
      perTerm: result.perTerm,
      counted: result.counted,
      excludedRows: result.excluded,
      currentTerm: { ...currentTerm, hours: currentHours },
      probationTarget: probationTarget(result.counted, currentTerm.courses),
      honors: honorsProgress(result.calculated),
      thresholds: { probation: PROBATION_CUTOFF, atRiskFrom: AT_RISK_FROM, honors: HONORS_CUTOFF }
    }
  };
}

async function sendReport(res, student) {
  res.json(await buildGpaReport(student));
}

// GET /api/students/me/gpa
exports.getMyGpa = async (req, res) => {
  try {
    const student = await User.findOne({ _id: req.user._id, role: { $in: STUDENT_ROLES } }).lean();
    if (!student) return res.status(404).json({ message: 'Student not found' });
    await sendReport(res, student);
  } catch (error) {
    console.error('GPA error:', error.message);
    res.status(500).json({ message: 'Unable to calculate the GPA' });
  }
};

// GET /api/students/:studentId/gpa
exports.getStudentGpa = async (req, res) => {
  try {
    const { studentId } = req.params;
    const filter = mongoose.isValidObjectId(studentId) ? { _id: studentId } : { studentId };
    const student = await User.findOne({ ...filter, role: { $in: STUDENT_ROLES } }).lean();
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (!canViewGpa(req.user, student)) return res.status(403).json({ message: 'You are not authorized to view this GPA' });
    await sendReport(res, student);
  } catch (error) {
    console.error('GPA error:', error.message);
    res.status(500).json({ message: 'Unable to calculate the GPA' });
  }
};

// GET /api/students/gpa-overview
// Advisors: their assigned advising students. Coordinators and administrators: every student.
exports.getGpaOverview = async (req, res) => {
  try {
    const filter = { role: { $in: STUDENT_ROLES } };
    if (req.user.role === 'advisor') Object.assign(filter, { role: 'advisingStudent', assignedAdvisorEmail: req.user.email });
    const students = await User.find(filter).select('fullName studentId gpa transcript').lean();
    const { credit } = await creditMapFor();
    const overview = students.map((student) => {
      const result = calculateGpa(student.transcript || [], credit);
      return {
        id: student._id,
        studentId: student.studentId,
        fullName: student.fullName,
        calculated: result.calculated,
        stored: Number.isFinite(student.gpa) ? student.gpa : null,
        status: result.status,
        distanceToProbation: result.calculated === null ? null : Math.round((PROBATION_CUTOFF - result.calculated) * 100) / 100
      };
    });
    res.json({ students: overview, thresholds: { probation: PROBATION_CUTOFF, atRiskFrom: AT_RISK_FROM, honors: HONORS_CUTOFF } });
  } catch (error) {
    console.error('GPA overview error:', error.message);
    res.status(500).json({ message: 'Unable to load the GPA overview' });
  }
};

exports.buildGpaReport = buildGpaReport;