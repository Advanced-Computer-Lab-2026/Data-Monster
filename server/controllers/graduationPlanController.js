const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const AcademicTerm = require('../models/AcademicTerm');
const StudentActionRequest = require('../models/StudentActionRequest');
const GraduationPlan = require('../models/GraduationPlan');
const { gradeIsFailed, studentHourAllowance } = require('../utils/advisingRules');

// Maximum total hours any student may ever be approved for (Requirement 83).
const MAXIMUM_APPROVED_HOURS = 34;

const latestTranscript = (student) => {
  const latest = new Map();
  (student.transcript || []).forEach((row) => latest.set(String(row.courseCode).toUpperCase(), row));
  return latest;
};
const completedCodesFor = (student) => new Set([...latestTranscript(student)]
  .filter(([, row]) => row.status === 'completed' && !gradeIsFailed(row.grade))
  .map(([code]) => code));
const resolveStudent = (id) => User.findOne({ ...(mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id }), role: 'advisingStudent' });
const canAccess = (req, student) => req.user.role === 'advisor' && student.assignedAdvisorEmail === req.user.email;

async function contextFor(student) {
  const [requirements, terms, approvedExams, approvedHours, saved] = await Promise.all([
    CurriculumRequirement.find({ major: { $in: [student.major, 'ALL'] }, kind: 'course', courseCode: { $exists: true, $ne: '' }, appliesTo: { $in: ['all', 'advisingStudent'] } }).lean(),
    AcademicTerm.find({ termStart: { $gte: new Date() } }).sort({ termStart: 1 }).lean(),
    StudentActionRequest.find({ student: student._id, type: 'exitExam', status: 'approved' }).sort({ decidedAt: -1, updatedAt: -1 }).lean(),
    StudentActionRequest.find({ student: student._id, type: 'extraHours', status: 'approved' }).sort({ decidedAt: -1, updatedAt: -1 }).lean(),
    GraduationPlan.findOne({ student: student._id }).populate('assignments.course', 'code name creditHours offeringSeasons prerequisiteCodes').populate('assignments.term', 'name academicYear season termStart').lean()
  ]);
  const requiredCodes = [...new Set(requirements.map((item) => String(item.courseCode).toUpperCase()))];
  // Look courses up by curriculum code: a course shared by CS and DMET is stored with a combined major value.
  const courses = await Course.find({ code: { $in: requiredCodes } }).lean();
  const courseByCode = new Map(courses.map((course) => [course.code, course]));
  // Published/created offerings are used only when the catalogue records no offering season for a course.
  const offerings = await CourseOffering.find({ course: { $in: courses.map((course) => course._id) } }).populate('term', 'season').lean();
  const offeredSeasons = new Map();
  for (const offering of offerings) {
    if (!offering.term?.season) continue;
    const key = String(offering.course);
    offeredSeasons.set(key, new Set([...(offeredSeasons.get(key) || []), offering.term.season]));
  }
  const seasonsFor = (course) => (course.offeringSeasons?.length ? [...course.offeringSeasons] : [...(offeredSeasons.get(String(course._id)) || [])]);

  const passed = completedCodesFor(student);
  const transcriptLatest = latestTranscript(student);
  const failed = new Set([...transcriptLatest].filter(([, row]) => row.status === 'completed' && gradeIsFailed(row.grade)).map(([code]) => code));
  const current = new Set([...transcriptLatest].filter(([, row]) => row.status === 'current').map(([code]) => code));
  const failedRequiredCodes = [...failed].filter((code) => requiredCodes.includes(code) && !current.has(code));
  // An approved exit exam only applies when it covers the student's single remaining failed course.
  const exitExam = failedRequiredCodes.length === 1 ? approvedExams.find((request) => {
    const code = String(request.relatedId || '').trim().toUpperCase();
    return code && failed.has(code) && requiredCodes.includes(code);
  }) || null : null;
  const waivedCode = exitExam ? String(exitExam.relatedId).trim().toUpperCase() : null;
  // Courses placed before the student's current semester are treated as done unless the transcript shows them failed or unattended.
  // Planning covers the current and later semesters plus every failed or unattended required course.
  const semesterOf = new Map();
  for (const item of requirements) {
    const code = String(item.courseCode).toUpperCase();
    semesterOf.set(code, Math.min(semesterOf.get(code) ?? Infinity, Number(item.semester)));
  }
  const currentSemester = Number(student.currentSemester) || 1;
  const unattended = new Set([...transcriptLatest].filter(([, row]) => row.status === 'unattended').map(([code]) => code));
  const mustRetake = (code) => failed.has(code) || unattended.has(code);
  const assumedDone = new Set(requiredCodes.filter((code) => semesterOf.get(code) < currentSemester && !mustRetake(code)));
  const remaining = requiredCodes.filter((code) => !passed.has(code) && !current.has(code) && code !== waivedCode && (semesterOf.get(code) >= currentSemester || mustRetake(code))).map((code) => {
    const course = courseByCode.get(code);
    return course ? { _id: course._id, code: course.code, name: course.name, creditHours: course.creditHours, offeringSeasons: seasonsFor(course), prerequisiteCodes: course.prerequisiteCodes || [], failed: failed.has(code) } : { code, name: code, creditHours: requirements.find((r) => r.courseCode === code)?.creditHours || 0, offeringSeasons: [], prerequisiteCodes: [], unavailableInCatalogue: true };
  });

  // Extra-hours approvals are recorded as free-text requests. Only accept a clear numeric approved limit,
  // never above the 34-hour maximum, and never for probation students (Requirements 59 and 83).
  const standard = studentHourAllowance(student);
  const approvalAmounts = student.academicStanding === 'Probation' ? [] : approvedHours.map((request) => {
    const text = `${request.decisionNote || ''} ${request.details || ''}`;
    const total = text.match(/(?:limit|maximum|up to|total)\D{0,20}(\d+(?:\.\d+)?)\s*(?:credit\s*)?hours?/i);
    const extra = text.match(/(\d+(?:\.\d+)?)\s*(?:additional|extra)\s*(?:credit\s*)?hours?/i);
    const match = total || extra || text.match(/(?:approved\s*)?(\d+(?:\.\d+)?)\s*(?:credit\s*)?hours?/i);
    if (!match) return null;
    const amount = Number(match[1]);
    return (extra && match === extra) || (!total && amount < standard) ? standard + amount : amount;
  }).filter((value) => Number.isFinite(value) && value > 0);
  const allowedCreditHours = approvalAmounts.length ? Math.min(MAXIMUM_APPROVED_HOURS, Math.max(standard, ...approvalAmounts)) : standard;
  return { remaining, terms, exitExam, waivedCode, allowedCreditHours, saved, passed, current, assumedDone };
}

exports.getGraduationPlanOptions = async (req, res) => {
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const context = await contextFor(student);
    res.json({
      student: { id: student._id, studentId: student.studentId, fullName: student.fullName, major: student.major, currentSemester: student.currentSemester },
      remaining: context.remaining,
      terms: context.terms,
      allowedCreditHours: context.allowedCreditHours,
      standardCreditHours: studentHourAllowance(student),
      approvedExitExam: context.exitExam ? { id: context.exitExam._id, courseCode: context.waivedCode, decisionNote: context.exitExam.decisionNote } : null,
      plan: context.saved ? { id: context.saved._id, assignments: context.saved.assignments.map((item) => ({ courseId: item.course?._id, courseCode: item.course?.code, termId: item.term?._id, termName: item.term?.name, season: item.term?.season })), updatedAt: context.saved.updatedAt } : null
    });
  } catch { res.status(500).json({ message: 'Unable to load graduation plan options' }); }
};

exports.saveGraduationPlan = async (req, res) => {
  try {
    const student = await resolveStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccess(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const { assignments } = req.body || {};
    if (!Array.isArray(assignments) || assignments.some((item) => !item || typeof item !== 'object')) return res.status(400).json({ message: 'assignments must be a list of course and term IDs' });
    const context = await contextFor(student);
    const expected = new Map(context.remaining.filter((course) => course._id).map((course) => [String(course._id), course]));
    if (context.remaining.some((course) => course.unavailableInCatalogue)) return res.status(409).json({ message: 'A remaining curriculum course is missing from the course catalogue', courses: context.remaining.filter((course) => course.unavailableInCatalogue).map((course) => course.code) });
    const submitted = new Set(assignments.map((item) => String(item.courseId)));
    // Only the student's remaining courses may be assigned: passed, in-progress, exit-exam-covered or unknown courses are refused.
    const notRemaining = assignments.filter((item) => !expected.has(String(item.courseId))).map((item) => String(item.courseId));
    if (notRemaining.length) {
      const known = await Course.find({ _id: { $in: notRemaining.filter((id) => mongoose.isValidObjectId(id)) } }, 'code').lean();
      const labels = notRemaining.map((id) => known.find((course) => String(course._id) === id)?.code || id);
      return res.status(400).json({ message: `Only remaining courses can be assigned. Not a remaining course for this student: ${labels.join(', ')}`, notRemainingCourseCodes: labels });
    }
    if (assignments.length !== expected.size || submitted.size !== expected.size || assignments.some((item) => !expected.has(String(item.courseId)))) {
      return res.status(400).json({ message: 'Assign every remaining course exactly once', missingCourseCodes: [...expected].filter(([id]) => !submitted.has(id)).map(([, course]) => course.code) });
    }
    const termsById = new Map(context.terms.map((term) => [String(term._id), term]));
    const assignedAt = new Map();
    const totals = new Map();
    for (const item of assignments) {
      const course = expected.get(String(item.courseId));
      const term = termsById.get(String(item.termId));
      if (!term) return res.status(400).json({ message: `Select a future Winter, Spring or Summer term for ${course.code}` });
      if (!course.offeringSeasons.includes(term.season)) return res.status(400).json({ message: `${course.code} is not offered in ${term.season}` });
      assignedAt.set(course.code, term.termStart);
      totals.set(String(term._id), (totals.get(String(term._id)) || 0) + Number(course.creditHours || 0));
    }
    // A prerequisite is satisfied when it is passed, in progress this term, from an earlier semester, replaced by the approved exit exam,
    // or assigned to a strictly earlier planned term.
    const satisfied = (code) => context.passed.has(code) || context.current.has(code) || context.assumedDone.has(code) || code === context.waivedCode;
    for (const course of expected.values()) for (const prerequisite of course.prerequisiteCodes) {
      if (satisfied(prerequisite)) continue;
      const prerequisiteTerm = assignedAt.get(prerequisite);
      const courseTerm = assignedAt.get(course.code);
      if (!prerequisiteTerm || prerequisiteTerm >= courseTerm) return res.status(400).json({ message: `${course.code} must be scheduled after prerequisite ${prerequisite} is completed or assigned to an earlier term` });
    }
    for (const [termId, credits] of totals) if (credits > context.allowedCreditHours) return res.status(400).json({ message: `Term ${termsById.get(termId).name} contains ${credits} credit hours, above the ${context.allowedCreditHours}-hour allowance`, termId, assignedCreditHours: credits, allowedCreditHours: context.allowedCreditHours });
    const plan = await GraduationPlan.findOneAndUpdate({ student: student._id }, { $set: { updatedBy: req.user._id, assignments: assignments.map((item) => ({ course: item.courseId, term: item.termId })), waivedCourseCodes: context.waivedCode ? [context.waivedCode] : [], approvedExitExam: context.exitExam?._id ?? null, allowedCreditHours: context.allowedCreditHours }, $setOnInsert: { student: student._id, createdBy: req.user._id } }, { upsert: true, new: true, runValidators: true });
    res.json({ message: 'Graduation plan saved', planId: plan._id, assignments: assignments.length });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to save graduation plan' });
  }
};