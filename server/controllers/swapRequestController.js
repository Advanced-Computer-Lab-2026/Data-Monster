const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const StandardScheduleTemplate = require('../models/StandardScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');
const WholeScheduleSwapRequest = require('../models/WholeScheduleSwapRequest');
const { notifyUser } = require('../services/notifications');

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const dayIndex = (day) => DAYS.indexOf(day);

function fail(status, message) { throw Object.assign(new Error(message), { status }); }

async function findOwnNormalStudent(req, id) {
  const student = await User.findOne({
    ...(mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id }),
    role: 'normalStudent'
  });
  if (!student) fail(404, 'Normal student not found');
  if (String(student._id) !== String(req.user._id)) fail(403, 'You can access only your own swap requests');
  return student;
}

function courseCodes(entries) {
  return [...new Set(entries.map((entry) => entry.course?.code).filter(Boolean))].sort();
}

function exactCodes(left, right) {
  return left.length === right.length && left.every((code, index) => code === right[index]);
}

function scheduleAssignments(entries = []) {
  return entries.map((entry) => `${entry.course?._id || entry.course}:${entry.offering?._id || entry.offering}:${entry.slot}`).sort();
}

function sameSchedule(left = [], right = []) {
  const leftAssignments = scheduleAssignments(left);
  const rightAssignments = scheduleAssignments(right);
  return exactCodes(leftAssignments, rightAssignments);
}

function formatEntries(schedule) {
  return schedule.entries.map((entry) => {
    const slot = entry.offering?.slots?.find((item) => String(item._id) === String(entry.slot));
    return {
      courseCode: entry.course?.code,
      courseName: entry.course?.name,
      creditHours: entry.course?.creditHours || 0,
      slot
    };
  }).filter((entry) => entry.slot).sort((a, b) => dayIndex(a.slot.day) - dayIndex(b.slot.day) || a.slot.startTime.localeCompare(b.slot.startTime));
}

async function latestProcessed(student, termId) {
  return StudentSchedule.findOne({ student: student._id, ...(termId ? { term: termId } : {}), scheduleType: 'standard', status: 'processed' })
    .sort({ updatedAt: -1 })
    .populate('term', 'name academicYear season wholeScheduleSwapDeadline')
    .populate('entries.course', 'code name creditHours')
    .populate('entries.offering', 'slots')
    .lean();
}

async function getEligibleTemplates(student, schedule, groups = undefined) {
  const subjectCodes = courseCodes(schedule.entries);
  const templates = await StandardScheduleTemplate.find({
    major: student.major,
    semester: student.currentSemester,
    term: schedule.term._id,
    ...(groups ? { studyGroup: { $in: groups } } : {})
  }).populate('entries.course', 'code name creditHours').populate('entries.offering', 'slots').lean();
  return templates.filter((template) => template.studyGroup !== student.studyGroup && exactCodes(subjectCodes, courseCodes(template.entries)));
}

exports.createSwapRequest = async (req, res) => {
  try {
    const student = await findOwnNormalStudent(req, req.params.studentId);
    const desiredGroups = [...new Set((Array.isArray(req.body.desiredGroups) ? req.body.desiredGroups : []).map((group) => String(group).trim()).filter(Boolean))];
    if (!desiredGroups.length) return res.status(400).json({ message: 'Select at least one desired destination group' });
    const schedule = await latestProcessed(student, req.body.termId || req.query.termId);
    if (!schedule) return res.status(404).json({ message: 'No processed standard schedule is available' });
    const deadline = schedule.term.wholeScheduleSwapDeadline;
    if (deadline && new Date() >= new Date(deadline)) return res.status(409).json({ message: 'The whole-schedule-swap deadline has passed' });
    const active = await WholeScheduleSwapRequest.findOne({ requester: student._id, status: 'Open' });
    if (active) return res.status(409).json({ message: 'You already have an active whole-schedule swap request' });
    const templates = await getEligibleTemplates(student, schedule, desiredGroups);
    const validGroups = templates.map((template) => template.studyGroup);
    const invalid = desiredGroups.filter((group) => !validGroups.includes(group));
    if (invalid.length) return res.status(400).json({ message: 'Every desired group must be an eligible exact-subject destination', invalidGroups: invalid });
    const request = await WholeScheduleSwapRequest.create({
      requester: student._id,
      term: schedule.term._id,
      currentGroup: student.studyGroup,
      desiredGroups: validGroups,
      currentSchedule: schedule.entries,
      subjectCodes: courseCodes(schedule.entries),
      status: 'Open',
      expiresAt: deadline || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    });
    const possibleStudents = await User.find({ role: 'normalStudent', major: student.major, currentSemester: student.currentSemester, studyGroup: { $in: validGroups }, _id: { $ne: student._id } }).select('_id major currentSemester studyGroup');
    const eligibleStudents = (await Promise.all(possibleStudents.map(async (candidate) => {
      const candidateSchedule = await latestProcessed(candidate, schedule.term._id);
      return candidateSchedule && exactCodes(request.subjectCodes, courseCodes(candidateSchedule.entries)) ? candidate : null;
    }))).filter(Boolean);
    await Promise.all([
      notifyUser(student, 'Schedule swap request open', `Your schedule swap request for ${validGroups.join(', ')} is open.`),
      ...eligibleStudents.map((recipient) => notifyUser(recipient, 'Schedule swap opportunity', `${student.fullName} opened a schedule swap request for your group.`))
    ]);
    res.status(201).json({ message: 'Whole-schedule swap request submitted', request: { id: request._id, currentGroup: request.currentGroup, desiredGroups: request.desiredGroups, status: request.status, expiresAt: request.expiresAt } });
  } catch (error) { handleError(res, error, 'Unable to submit whole-schedule swap request'); }
};

exports.listOpenSwapRequests = async (req, res) => {
  try {
    const student = await findOwnNormalStudent(req, req.params.studentId);
    const ownSchedule = await latestProcessed(student, req.query.termId);
    if (!ownSchedule) return res.status(404).json({ message: 'No processed standard schedule is available' });
    await WholeScheduleSwapRequest.updateMany({ status: 'Open', expiresAt: { $lte: new Date() } }, { $set: { status: 'Expired' } });
    const ownCodes = courseCodes(ownSchedule.entries);
    const requests = await WholeScheduleSwapRequest.find({ status: 'Open', term: ownSchedule.term._id, desiredGroups: student.studyGroup, requester: { $ne: student._id } })
      .populate('requester', 'major currentSemester studyGroup').populate('term', 'name academicYear season').populate('currentSchedule.course', 'code name creditHours').populate('currentSchedule.offering', 'slots').lean();
    const eligible = (await Promise.all(requests.map(async (request) => {
      if (!request.requester || request.requester.major !== student.major || request.requester.currentSemester !== student.currentSemester || !exactCodes(ownCodes, request.subjectCodes)) return null;
      const requesterSchedule = await latestProcessed(request.requester, ownSchedule.term._id);
      if (!requesterSchedule || !exactCodes(ownCodes, courseCodes(requesterSchedule.entries))) return null;
      if (request.requester.studyGroup !== request.currentGroup) return null;
      if (!sameSchedule(request.currentSchedule, requesterSchedule.entries)) return null;
      return {
      id: request._id,
      currentGroup: request.currentGroup,
      desiredGroups: request.desiredGroups,
      term: request.term,
      expiresAt: request.expiresAt,
      currentSchedule: formatEntries({ entries: request.currentSchedule })
      };
    }))).filter(Boolean);
    res.json({ count: eligible.length, requests: eligible });
  } catch (error) { handleError(res, error, 'Unable to retrieve open swap requests'); }
};

exports.completeSwapRequest = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const student = await findOwnNormalStudent(req, req.params.studentId);
    let result;
    await session.withTransaction(async () => {
      const request = await WholeScheduleSwapRequest.findOne({ _id: req.params.requestId, status: 'Open' }).session(session).populate('requester');
      if (!request) fail(404, 'Open swap request not found');
      if (request.expiresAt <= new Date()) fail(409, 'This swap request has expired');
      if (!request.desiredGroups.includes(student.studyGroup)) fail(403, 'Your current group is not a desired group for this request');
      const requester = request.requester;
      if (String(requester._id) === String(student._id)) fail(400, 'You cannot complete your own swap request');
      if (requester.role !== 'normalStudent' || !requester.isActive) fail(409, 'The requester is no longer an active normal student');
      if (requester.major !== student.major || Number(requester.currentSemester) !== Number(student.currentSemester)) fail(409, 'Both students must be in the same major and semester');
      if (requester.studyGroup !== request.currentGroup) fail(409, 'The requester has changed groups since opening this request');
      if (request.currentGroup === student.studyGroup) fail(409, 'The requested group is no longer a different destination');
      const [requesterSchedule, studentSchedule] = await Promise.all([
        StudentSchedule.findOne({ student: requester._id, term: request.term, scheduleType: 'standard', status: 'processed' }).session(session),
        StudentSchedule.findOne({ student: student._id, term: request.term, scheduleType: 'standard', status: 'processed' }).session(session)
      ]);
      if (!requesterSchedule || !studentSchedule) fail(409, 'Both students must have processed standard schedules');
      if (!sameSchedule(request.currentSchedule, requesterSchedule.entries)) fail(409, 'The requester schedule changed after this request was submitted');
      const requesterCourses = await CourseCodesForEntries(requesterSchedule.entries);
      const studentCourses = await CourseCodesForEntries(studentSchedule.entries);
      if (!exactCodes(requesterCourses, studentCourses)) fail(409, 'The students do not have the exact same course-code set');
      const requesterEntries = requesterSchedule.entries.map((entry) => entry.toObject ? entry.toObject() : entry);
      const studentEntries = studentSchedule.entries.map((entry) => entry.toObject ? entry.toObject() : entry);
      requesterSchedule.entries = studentEntries;
      studentSchedule.entries = requesterEntries;
      requesterSchedule.markModified('entries'); studentSchedule.markModified('entries');
      await requesterSchedule.save({ session }); await studentSchedule.save({ session });
      request.completedGroup = student.studyGroup;
      requester.studyGroup = student.studyGroup; student.studyGroup = request.currentGroup;
      await requester.save({ session }); await student.save({ session });
      request.status = 'Completed'; request.completedBy = student._id; request.completedAt = new Date();
      await request.save({ session });
      result = { requester: requester.studentId, completedBy: student.studentId, requesterGroup: requester.studyGroup, completedByGroup: student.studyGroup, completedGroup: request.completedGroup };
    });
    const [requesterUser, completingUser] = await Promise.all([
      User.findOne({ studentId: result.requester, role: 'normalStudent' }), User.findOne({ studentId: result.completedBy, role: 'normalStudent' })
    ]);
    await Promise.all([
      notifyUser(requesterUser, 'Schedule swap completed', `${completingUser.fullName} completed your schedule swap request.`),
      notifyUser(completingUser, 'Schedule swap completed', `Your schedule swap with ${requesterUser.fullName} is complete.`)
    ]);
    res.json({ message: 'Whole-schedule swap completed', swap: result });
  } catch (error) { handleError(res, error, 'Unable to complete whole-schedule swap'); }
  finally { await session.endSession(); }
};

exports.listMySwapRequests = async (req, res) => {
  try {
    const student = await findOwnNormalStudent(req, req.params.studentId);
    await WholeScheduleSwapRequest.updateMany({ requester: student._id, status: 'Open', expiresAt: { $lte: new Date() } }, { $set: { status: 'Expired' } });
    const requests = await WholeScheduleSwapRequest.find({ requester: student._id }).populate('term', 'name academicYear season').populate('currentSchedule.course', 'code name creditHours').populate('currentSchedule.offering', 'slots').sort({ createdAt: -1 }).lean();
    res.json({ count: requests.length, requests: requests.map((request) => ({ id: request._id, currentGroup: request.currentGroup, desiredGroups: request.desiredGroups, completedGroup: request.completedGroup || null, status: request.status, term: request.term, createdAt: request.createdAt, expiresAt: request.expiresAt, completedAt: request.completedAt, currentSchedule: formatEntries({ entries: request.currentSchedule }) })) });
  } catch (error) { handleError(res, error, 'Unable to retrieve swap request history'); }
};

exports.withdrawSwapRequest = async (req, res) => {
  try {
    const student = await findOwnNormalStudent(req, req.params.studentId);
    const now = new Date();
    const request = await WholeScheduleSwapRequest.findOne({ _id: req.params.requestId, requester: student._id });
    if (!request) return res.status(404).json({ message: 'Swap request not found' });
    if (request.status !== 'Open') return res.status(409).json({ message: 'Only an open swap request can be withdrawn' });
    if (request.expiresAt <= now) {
      await WholeScheduleSwapRequest.updateOne({ _id: request._id, requester: student._id, status: 'Open' }, { $set: { status: 'Expired' } });
      return res.status(409).json({ message: 'This swap request has expired' });
    }
    const withdrawn = await WholeScheduleSwapRequest.findOneAndUpdate(
      { _id: request._id, requester: student._id, status: 'Open', expiresAt: { $gt: now } },
      { $set: { status: 'Withdrawn' } },
      { new: true }
    );
    if (!withdrawn) return res.status(409).json({ message: 'This swap request is no longer open' });
    res.json({ message: 'Whole-schedule swap request withdrawn', request: { id: withdrawn._id, status: withdrawn.status } });
  } catch (error) { handleError(res, error, 'Unable to withdraw whole-schedule swap request'); }
};

async function CourseCodesForEntries(entries) {
  const courses = await require('../models/Course').find({ _id: { $in: entries.map((entry) => entry.course) } }).select('code').lean();
  return courses.map((course) => course.code).sort();
}

function handleError(res, error, fallback) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
}
