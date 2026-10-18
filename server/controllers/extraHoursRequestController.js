const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const StudentActionRequest = require('../models/StudentActionRequest');
const { studentHourAllowance } = require('../utils/advisingRules');
const { notifyCoordinators } = require('../services/notifications');

const findStudent = (id) => User.findOne({ ...(mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id }), role: 'advisingStudent' });

exports.getExtraHoursOptions = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You may request extra hours only for an assigned advising student' });
    const baseHours = studentHourAllowance(student);
    const withinOneYear = Number(student.currentSemester) >= 7;
    const ceiling = student.academicStanding === 'Probation' ? baseHours : Math.min(34, baseHours + (withinOneYear ? 34 : 3));
    const courses = await Course.find({ major: { $in: [student.major, 'ALL', 'MET'] } }).select('code name creditHours category').sort({ code: 1 }).lean();
    const repeatedCodes = [...new Set((student.transcript || []).map((row) => String(row.courseCode || '').toUpperCase()))];
    res.json({ student: { id: student._id, studentId: student.studentId, academicStanding: student.academicStanding, currentSemester: student.currentSemester }, standardHours: baseHours, maximumHours: ceiling, withinOneYear, probation: student.academicStanding === 'Probation', repeatedCourseCodes: repeatedCodes, courses });
  } catch { res.status(500).json({ message: 'Unable to load extra-hours request options' }); }
};

exports.createExtraHoursRequest = async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  const rawCourses = req.body?.courses;
  const requestedAmount = Number(req.body?.requestedAmount);
  if (!Array.isArray(rawCourses) || rawCourses.length < 1 || !Number.isFinite(requestedAmount) || requestedAmount <= 0 || !reason) {
    return res.status(400).json({ message: 'Select courses, enter the requested additional hours, and provide a reason' });
  }
  if (reason.length > 3000 || rawCourses.length > 12) return res.status(400).json({ message: 'The reason must be 3000 characters or fewer and at most 12 courses may be requested' });
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You may request extra hours only for an assigned advising student' });
    if (student.academicStanding === 'Probation') return res.status(409).json({ message: 'Probation students cannot receive extra hours' });
    const baseHours = studentHourAllowance(student);
    const withinOneYear = Number(student.currentSemester) >= 7;
    const maximumHours = Math.min(34, baseHours + (withinOneYear ? 34 : 3));
    if (baseHours + requestedAmount > maximumHours) return res.status(400).json({ message: `This student may request up to ${Math.max(0, maximumHours - baseHours)} additional hours (maximum total ${maximumHours})`, standardHours: baseHours, maximumHours });
    const ids = rawCourses.map((item) => String(item?.courseId || ''));
    if (ids.some((id) => !mongoose.isValidObjectId(id)) || new Set(ids).size !== ids.length) return res.status(400).json({ message: 'Select each valid course once' });
    const courses = await Course.find({ _id: { $in: ids } }).select('code name creditHours major').lean();
    if (courses.length !== ids.length || courses.some((course) => ![student.major, 'ALL', 'MET'].includes(course.major))) return res.status(400).json({ message: 'One or more selected courses are unavailable for this student' });
    const repeated = new Set((student.transcript || []).map((row) => String(row.courseCode || '').toUpperCase()));
    const courseDetails = courses.map((course) => ({ course: course._id, courseCode: course.code, creditHours: Number(course.creditHours), pricePerHour: repeated.has(course.code.toUpperCase()) ? 1000 : 800 }));
    const hoursAcrossCourses = courseDetails.reduce((sum, course) => sum + course.creditHours, 0);
    if (hoursAcrossCourses !== requestedAmount) return res.status(400).json({ message: `Requested additional hours must equal the selected courses’ total credit hours (${hoursAcrossCourses})` });
    const pending = await StudentActionRequest.exists({ student: student._id, type: 'extraHours', status: 'requiresAction' });
    if (pending) return res.status(409).json({ message: 'An extra-hours request is already awaiting a Coordinator decision' });
    const request = await StudentActionRequest.create({ student: student._id, studentId: student.studentId, type: 'extraHours', details: reason, requestedBy: { user: req.user._id, name: req.user.fullName, email: req.user.email, role: 'advisor' }, extraHours: { requestedAmount, courses: courseDetails } });
    await notifyCoordinators('Extra-hours request requires action', `${req.user.fullName} requested ${requestedAmount} extra hours for ${student.fullName} (${student.studentId}).`);
    res.status(201).json({ message: 'Extra-hours request submitted', request });
  } catch (error) {
    console.error('Unable to submit extra-hours request:', error.message);
    res.status(500).json({ message: 'Unable to submit extra-hours request' });
  }
};
