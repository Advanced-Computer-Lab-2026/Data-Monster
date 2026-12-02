const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const StandardScheduleTemplate = require('../models/StandardScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');
const StudentActionRequest = require('../models/StudentActionRequest');

const { recordScheduleAction } = require('../services/scheduleHistory');
const { notifyUser } = require('../services/notifications');
const { gradeIsFailed, mandatoryTranscriptCodes, mandatoryTranscriptRecords, studentHourAllowance } = require('../utils/advisingRules');
const { bachelorProjectEligibility } = require('../utils/bachelorProjectEligibility');

const SchedulingPreference = require('../models/SchedulingPreference');
const { inspectDailyPeriodLimit, validateDailyPeriodLimit } = require('../utils/schedulePeriods');


const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const dayIndex = (day) => DAYS.indexOf(day);

exports.getScheduleOptions = async (_req, res) => {
  try {
    const [terms, offerings] = await Promise.all([
      AcademicTerm.find({}).sort({ termStart: -1 }).select('name academicYear season').lean(),
      CourseOffering.find({ published: true }).populate('course', 'code name').populate('term', 'name academicYear season').lean()
    ]);
    res.json({ terms, offerings });
  } catch (error) { handleError(res, error, 'Unable to load schedule options'); }
};

async function resolveEntries(rawEntries, termId, major, semester) {
  if (!Array.isArray(rawEntries)) throw Object.assign(new Error('entries must be a list of course slot assignments'), { status: 400 });
  const entries = [];
  for (const raw of rawEntries) {
    if (!raw.courseId || !raw.offeringId || !raw.slotId) throw Object.assign(new Error('Each entry requires courseId, offeringId and slotId'), { status: 400 });
    const offering = await CourseOffering.findOne({ _id: raw.offeringId, course: raw.courseId, term: termId, published: true }).populate('course', 'code name contactHours');
    if (!offering) throw Object.assign(new Error('Every schedule assignment must use a published offering in the selected term'), { status: 400 });
    if (offering.eligibleMajors.length && !offering.eligibleMajors.includes(major)) throw Object.assign(new Error(`${offering.course.code} is not offered to ${major}`), { status: 400 });
    if (offering.eligibleSemesters.length && !offering.eligibleSemesters.includes(Number(semester))) throw Object.assign(new Error(`${offering.course.code} is not offered in semester ${semester}`), { status: 400 });
    const slot = offering.slots.id(raw.slotId);
    if (!slot) throw Object.assign(new Error(`A selected teaching group for ${offering.course.code} was not found`), { status: 400 });
    entries.push({ course: offering.course._id, offering: offering._id, slot: slot._id });
  }
  const seen = new Set();
  for (const entry of entries) {
    const offering = await CourseOffering.findById(entry.offering).populate('course', 'code');
    const slot = offering.slots.id(entry.slot);
    const key = `${offering.course.code}:${slot.type}`;
    if (seen.has(key)) throw Object.assign(new Error(`Only one ${slot.type} group may be assigned for ${offering.course.code}`), { status: 400 });
    seen.add(key);
  }
  const details = await Promise.all(entries.map(async (entry) => {
    const offering = await CourseOffering.findById(entry.offering).populate('course', 'code');
    return { course: offering.course, slot: offering.slots.id(entry.slot) };
  }));
  for (let i = 0; i < details.length; i += 1) for (let j = i + 1; j < details.length; j += 1) {
    const a = details[i].slot; const b = details[j].slot;
    if (a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime) {
      throw Object.assign(new Error(`Timetable conflict between ${details[i].course.code} and ${details[j].course.code}`), { status: 409 });
    }
  }
  await validateDailyPeriodLimit(entries);
  return entries;
}

async function calculateBlockingIssues(entries, major, semester, studentType) {
  const requirements = await CurriculumRequirement.find({
    major: { $in: [major, 'ALL'] }, semester, kind: 'course', courseCode: { $exists: true, $ne: '' },
    appliesTo: { $in: ['all', studentType === 'normal' ? 'normalStudent' : 'advisingStudent'] }
  }).lean();
  if (!requirements.length) {
    // Semester 8 for advising students is represented by bachelor-project
    // eligibility, not a set of regular course groups in this curriculum.
    if (Number(semester) === 8 && studentType !== 'normal') return [];
    return ['MET/DMET curriculum requirements are not loaded for this major and semester'];
  }
  const needed = new Map();
  for (const requirement of requirements) needed.set(requirement.courseCode, new Set());
  const courseIds = entries.map((entry) => entry.course);
  const courses = await Course.find({ _id: { $in: courseIds } }).select('code name creditHours contactHours').lean();
  const codeById = new Map(courses.map((course) => [String(course._id), course]));
  const assigned = new Map();
  for (const entry of entries) {
    const course = codeById.get(String(entry.course));
    const offering = await CourseOffering.findById(entry.offering);
    const slot = offering?.slots.id(entry.slot);
    if (!course || !slot) continue;
    if (!assigned.has(course.code)) assigned.set(course.code, new Set());
    assigned.get(course.code).add(slot.type);
  }
  const issues = [];
  for (const [code, types] of needed) {
    const course = courses.find((item) => item.code === code) || await Course.findOne({ code }).select('contactHours').lean();
    if (!course) { issues.push(`Required course ${code} is missing from the catalogue`); continue; }
    const requiredTypes = Object.entries(course.contactHours || {}).filter(([, hours]) => hours > 0).map(([type]) => type);
    if (!requiredTypes.length) { issues.push(`${code} has no lecture, tutorial or lab hours defined`); continue; }
    const chosen = assigned.get(code) || new Set();
    for (const type of requiredTypes) if (!chosen.has(type)) issues.push(`${code} is missing a ${type} group`);
  }
  return issues;
}

function handleError(res, error, fallback) {
  if (error.status) return res.status(error.status).json({ message: error.message });
  if (error.code === 11000) return res.status(409).json({ message: 'A schedule already exists for this student and term, or template for this group and term' });
  if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
  console.error(fallback, error.message);
  return res.status(500).json({ message: fallback });
}

exports.listTemplates = async (req, res) => {
  try {
    const filter = {};
    for (const key of ['major', 'semester', 'studyGroup', 'termId']) {
      if (req.query[key] !== undefined) filter[key === 'termId' ? 'term' : key] = key === 'semester' ? Number(req.query[key]) : req.query[key];
    }
    const templates = await StandardScheduleTemplate.find(filter).populate('term', 'name academicYear season').populate('entries.course', 'code name contactHours').populate('entries.offering', 'published slots').sort({ major: 1, semester: 1, studyGroup: 1 }).lean();
    res.json({ count: templates.length, templates: templates.map((template) => ({ ...template, entries: template.entries.map((entry) => ({ ...entry, teachingGroup: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) })) })) });
  } catch (error) { handleError(res, error, 'Unable to retrieve schedule templates'); }
};

exports.saveTemplate = async (req, res) => {
  try {
    const { major, semester, studyGroup, termId, entries } = req.body;
    if (!['CS', 'DMET'].includes(String(major).toUpperCase()) || !Number.isInteger(Number(semester)) || Number(semester) < 1 || Number(semester) > 10 || !String(studyGroup || '').trim() || !termId) return res.status(400).json({ message: 'major, semester (1–10), studyGroup and termId are required' });
    if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const term = await AcademicTerm.findById(termId);
    if (!term) return res.status(404).json({ message: 'Academic term was not found' });
    const normalizedMajor = String(major).toUpperCase();
    const normalizedSemester = Number(semester);
    const resolved = await resolveEntries(entries, termId, normalizedMajor, normalizedSemester);
    const issues = await calculateBlockingIssues(resolved, normalizedMajor, normalizedSemester, 'normal');
    if (issues.length) return res.status(400).json({ message: 'The template must include each required course and its required teaching groups', blockingIssues: issues });
    const template = await StandardScheduleTemplate.findOneAndUpdate(
      { major: normalizedMajor, semester: normalizedSemester, studyGroup: String(studyGroup).trim(), term: termId },
      { $set: { entries: resolved } }, { upsert: true, returnDocument: 'after', runValidators: true }
    ).populate('term', 'name academicYear season').populate('entries.course', 'code name').lean();
    res.status(200).json({ template, message: 'Standard schedule template saved' });
  } catch (error) { handleError(res, error, 'Unable to save schedule template'); }
};

function canAccessStudent(req, student) {
  const user = req.user;
  if (user.role === 'normalStudent' || user.role === 'advisingStudent') return String(user._id) === String(student._id);
  if (user.role === 'administrator' || user.role === 'coordinator') return true;
  return user.role === 'advisor' && student.role === 'advisingStudent';
}

async function reserveTeachingGroup(entry) {
  const offering = await CourseOffering.findById(entry.offering).select('published slots').lean();
  const slot = offering?.slots.find((item) => String(item._id) === String(entry.slot));
  if (!offering?.published || !slot) return false;
  const result = await CourseOffering.updateOne(
    { _id: entry.offering, published: true, slots: { $elemMatch: { _id: entry.slot, assignedStudentCount: { $lt: slot.maximumCapacity } } } },
    { $inc: { 'slots.$[slot].assignedStudentCount': 1 } },
    { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $lt: slot.maximumCapacity } }] }
  );
  return result.modifiedCount === 1;
}

async function releaseTeachingGroups(entries) {
  for (const entry of entries) {
    await CourseOffering.updateOne(
      { _id: entry.offering },
      { $inc: { 'slots.$[slot].assignedStudentCount': -1 } },
      { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] }
    );
  }
}

exports.getAdvisingAssignmentOptions = async (req, res) => {
  try {
    const id = req.query.studentId;
    if (!id) return res.status(400).json({ message: 'studentId is required' });
    const student = await User.findOne({ ...(mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id }), role: 'advisingStudent' });
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    if (req.query.termId && !mongoose.isValidObjectId(req.query.termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const [terms, offerings, schedules] = await Promise.all([
      AcademicTerm.find({}).sort({ termStart: -1 }).select('name academicYear season').lean(),
      CourseOffering.find({ published: true, ...(req.query.termId ? { term: req.query.termId } : {}) })
        .populate('course', 'code name major recommendedSemester').populate('term', 'name academicYear season').lean(),
      StudentSchedule.find({ student: student._id, ...(req.query.termId ? { term: req.query.termId } : {}), scheduleType: 'advising', status: { $ne: 'processed' } })
        .sort({ updatedAt: -1 }).populate('term', 'name academicYear season').populate('entries.course', 'code name').populate('entries.offering', 'slots').select('entries status blockingIssues bachelorProjectSeason term updatedAt').lean()
    ]);
    const schedule = req.query.termId
      ? schedules[0] || null
      : [...schedules].sort((a, b) => (b.entries?.length || 0) - (a.entries?.length || 0) || new Date(b.updatedAt) - new Date(a.updatedAt))[0] || null;
    const projectEligibility = Number(student.currentSemester) >= 7 ? await bachelorProjectEligibility(student) : null;
    const blockingIssues = schedule
      ? (projectEligibility?.eligible ? [] : await calculateBlockingIssues(schedule.entries || [], student.major, student.currentSemester, student.studentType || 'advising'))
      : [];
    const availableOfferings = offerings.filter((offering) => {
      const courseMajor = String(offering.course?.major || '').split('/').map((item) => item.trim());
      return (!offering.eligibleMajors?.length || offering.eligibleMajors.includes(student.major))
        && (!offering.eligibleSemesters?.length || offering.eligibleSemesters.includes(student.currentSemester))
        && (!['CS', 'DMET'].includes(offering.course?.major) || courseMajor.includes(student.major))
        && (!offering.course?.recommendedSemester || offering.course.recommendedSemester <= student.currentSemester);
    }).map((offering) => ({ ...offering, slots: offering.slots.map((slot) => ({ ...slot, remainingCapacity: Math.max(0, slot.maximumCapacity - slot.assignedStudentCount) })) }));
    res.json({ student: { id: student._id, fullName: student.fullName, studentId: student.studentId, major: student.major, currentSemester: student.currentSemester }, terms, offerings: availableOfferings, draft: schedule || null, blockingIssues });
  } catch (error) { handleError(res, error, 'Unable to load advising schedule assignment options'); }
};

exports.getStudentSchedule = async (req, res) => {
  try {
    const student = await User.findOne({
      ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }),
      role: { $in: ['normalStudent', 'advisingStudent'] }
    });
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'You are not authorized to view this schedule' });
    const isOwnStudent = ['normalStudent', 'advisingStudent'].includes(req.user.role);
    const filter = { student: student._id, ...(req.query.termId ? { term: req.query.termId } : {}) };
    if (isOwnStudent && student.role === 'normalStudent') Object.assign(filter, { scheduleType: 'standard', status: 'processed' });
    if (isOwnStudent && student.role === 'advisingStudent') Object.assign(filter, { status: { $in: ['readyForStudentReview', 'processed'] } });
    let schedule = await StudentSchedule.findOne(filter).sort({ updatedAt: -1 }).populate('term', 'name academicYear season advisingDeadline wholeScheduleSwapDeadline').populate('entries.course', 'code name creditHours').populate('entries.offering', 'published slots').populate('additionalCourseIds', 'code name creditHours category').lean();
    if (!schedule) return res.status(404).json({ message: 'No current schedule is available' });
    const periodLimitIssues = await inspectDailyPeriodLimit(schedule.entries);
    if (isOwnStudent && student.role === 'normalStudent' && (schedule.scheduleType !== 'standard' || schedule.status !== 'processed')) return res.status(404).json({ message: 'No processed standard schedule is available' });
    if (isOwnStudent && student.role === 'advisingStudent' && !['readyForStudentReview', 'processed'].includes(schedule.status)) return res.status(404).json({ message: 'Your schedule is not ready for student review' });
    const entries = schedule.entries.map((entry) => ({ courseId: entry.course?._id, offeringId: entry.offering?._id, courseCode: entry.course?.code, courseName: entry.course?.name, creditHours: entry.course?.creditHours || 0, slot: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) })).filter((entry) => entry.slot).sort((a, b) => dayIndex(a.slot.day) - dayIndex(b.slot.day) || a.slot.startTime.localeCompare(b.slot.startTime));
    const daysWithClasses = new Set(entries.map(({ slot }) => slot.day));
    const registeredCourses = new Map(entries.map((entry) => [entry.courseCode, entry.creditHours]));
    res.json({ student: { id: student._id, studentId: student.studentId, fullName: student.fullName }, schedule: { id: schedule._id, type: schedule.scheduleType, status: schedule.status, term: schedule.term, bachelorProjectSeason: schedule.bachelorProjectSeason || null, additionalCoursesApprovalStatus: schedule.additionalCoursesApprovalStatus || 'notRequired', additionalCourses: schedule.additionalCourseIds || [], entries, slotChangeRequests: schedule.slotChangeRequests || [], totalCreditHours: [...registeredCourses.values()].reduce((total, hours) => total + hours, 0), daysOff: DAYS.filter((day) => !daysWithClasses.has(day)), periodLimitIssues } });
  } catch (error) { handleError(res, error, 'Unable to retrieve the student schedule'); }
};

exports.getMyStudentSchedule = async (req, res) => {
  req.params.studentId = req.user.studentId || String(req.user._id);
  return exports.getStudentSchedule(req, res);
};

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function findOwnStudent(req, studentId) {
  const student = await User.findOne({
    ...(mongoose.isValidObjectId(studentId) ? { _id: studentId } : { studentId }),
    role: { $in: ['normalStudent', 'advisingStudent'] }
  });
  if (!student) return { status: 404, message: 'Student not found' };
  if (String(student._id) !== String(req.user._id)) return { status: 403, message: 'You can access only your own student schedule' };
  return { student };
}

// Req 49: export a student's currently available schedule as a portable CSV file.
exports.getScheduleExport = async (req, res) => {
  try {
    const result = await findOwnStudent(req, req.params.studentId);
    if (result.status) return res.status(result.status).json({ message: result.message });
    const { student } = result;
    const schedule = await StudentSchedule.findOne({
      student: student._id,
      status: student.role === 'advisingStudent' ? { $in: ['readyForStudentReview', 'processed'] } : 'processed',
      ...(student.role === 'normalStudent' ? { scheduleType: 'standard' } : { scheduleType: 'advising' }),
      ...(req.query.termId ? { term: req.query.termId } : {})
    }).sort({ updatedAt: -1 }).populate('term', 'name academicYear season').populate('entries.course', 'code name creditHours').populate('entries.offering', 'slots').lean();
    if (!schedule) return res.status(404).json({ message: 'No schedule available for download' });
    const rows = [['Student ID', 'Full Name', 'Term', 'Course Code', 'Course Name', 'Credit Hours', 'Section', 'Group', 'Day', 'Start Time', 'End Time', 'Room']];
    const entries = schedule.entries.map((entry) => ({ ...entry, slotDetails: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) })).filter((entry) => entry.slotDetails).sort((a, b) => dayIndex(a.slotDetails.day) - dayIndex(b.slotDetails.day) || a.slotDetails.startTime.localeCompare(b.slotDetails.startTime));
    entries.forEach((entry) => rows.push([student.studentId, student.fullName, schedule.term?.name || '', entry.course?.code || '', entry.course?.name || '', entry.course?.creditHours || 0, entry.slotDetails.type, entry.slotDetails.groupNumber, entry.slotDetails.day, entry.slotDetails.startTime, entry.slotDetails.endTime, entry.slotDetails.room]));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    const filenameStatus = schedule.status === 'processed' ? 'processed-' : '';
    res.set('Content-Disposition', `attachment; filename="${student.studentId || 'student'}-${filenameStatus}schedule.csv"`);
    res.send(rows.map((row) => row.map(csvCell).join(',')).join('\r\n'));
  } catch (error) { handleError(res, error, 'Unable to export the processed schedule'); }
};

// Req 34: return only standard groups with the exact same course-code set.
exports.getWholeScheduleSwapOptions = async (req, res) => {
  try {
    const result = await findOwnStudent(req, req.params.studentId);
    if (result.status) return res.status(result.status).json({ message: result.message });
    const { student } = result;
    const current = await StudentSchedule.findOne({ student: student._id, scheduleType: 'standard', status: 'processed', ...(req.query.termId ? { term: req.query.termId } : {}) }).sort({ updatedAt: -1 }).populate('term', 'name academicYear season').populate('entries.course', 'code name creditHours').lean();
    if (!current) return res.status(404).json({ message: 'No processed standard schedule is available' });
    const subjectCodes = [...new Set(current.entries.map((entry) => entry.course?.code).filter(Boolean))].sort();
    const templates = await StandardScheduleTemplate.find({ major: student.major, semester: student.currentSemester, term: current.term._id }).populate('entries.course', 'code name creditHours').populate('entries.offering', 'slots').sort({ studyGroup: 1 }).lean();
    const sameSubjects = (template) => {
      const codes = [...new Set(template.entries.map((entry) => entry.course?.code).filter(Boolean))].sort();
      return codes.length === subjectCodes.length && codes.every((code, index) => code === subjectCodes[index]);
    };
    const options = templates.filter((template) => template.studyGroup !== student.studyGroup && sameSubjects(template)).map((template) => ({ templateId: template._id, destinationGroupNumber: template.studyGroup, major: template.major, semester: template.semester, term: current.term, entries: template.entries.map((entry) => ({ courseCode: entry.course?.code, courseName: entry.course?.name, creditHours: entry.course?.creditHours || 0, slot: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) })).filter((entry) => entry.slot).sort((a, b) => dayIndex(a.slot.day) - dayIndex(b.slot.day) || a.slot.startTime.localeCompare(b.slot.startTime)) }));
    res.json({ currentGroupNumber: student.studyGroup || null, subjectCodes, term: current.term, count: options.length, options });
  } catch (error) { handleError(res, error, 'Unable to retrieve whole-schedule swap options'); }
};

exports.assignStandardTemplate = async (req, res) => {
  const reserved = [];
  const released = [];
  let createdSchedule;
  let student;
  let previousStudyGroup;
  try {
    student = await User.findOne({
      ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }),
      role: 'normalStudent'
    });
    if (!student) return res.status(404).json({ message: 'Normal student not found' });
    const { termId } = req.body;
    const studyGroup = String(req.body.studyGroup || '').trim();
    if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
    if (!studyGroup) return res.status(400).json({ message: 'studyGroup is required' });
    previousStudyGroup = student.studyGroup;
    const template = await StandardScheduleTemplate.findOne({ major: student.major, semester: student.currentSemester, studyGroup, term: termId }).lean();
    if (!template) return res.status(404).json({ message: 'No standard schedule template exists for this student group and term' });
    await validateDailyPeriodLimit(template.entries);
    const previous = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'standard', status: 'processed' }).sort({ updatedAt: -1 });
    const latestSchedule = await StudentSchedule.findOne({ student: student._id, term: termId }).sort({ updatedAt: -1 }).select('version').lean();
    const previousKeys = new Set((previous?.entries || []).map((entry) => `${entry.offering}:${entry.slot}`));
    const nextKeys = new Set(template.entries.map((entry) => `${entry.offering}:${entry.slot}`));
    for (const entry of template.entries) {
      const offering = await CourseOffering.findOne({ _id: entry.offering, course: entry.course, term: termId, published: true });
      const slot = offering?.slots.id(entry.slot);
      if (!slot) throw Object.assign(new Error('The standard template contains an unavailable offering or teaching group'), { status: 409 });
      const key = `${entry.offering}:${entry.slot}`;
      if (previousKeys.has(key)) continue;
      const update = await CourseOffering.updateOne(
        { _id: entry.offering, slots: { $elemMatch: { _id: entry.slot, assignedStudentCount: { $lt: slot.maximumCapacity } } } },
        { $inc: { 'slots.$[slot].assignedStudentCount': 1 } },
        { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $lt: slot.maximumCapacity } }] }
      );
      if (!update.modifiedCount) throw Object.assign(new Error('A teaching group in the standard schedule has no remaining capacity'), { status: 409 });
      reserved.push(entry);
    }
    createdSchedule = await StudentSchedule.create({ student: student._id, term: termId, scheduleType: 'standard', status: 'processed', version: (latestSchedule?.version || 0) + 1, entries: template.entries, blockingIssues: [], reviewedBy: req.user.email, reviewedAt: new Date() });
    for (const entry of previous?.entries || []) {
      const key = `${entry.offering}:${entry.slot}`;
      if (nextKeys.has(key)) continue;
      const update = await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
      if (update.modifiedCount) released.push(entry);
    }
    student.studyGroup = studyGroup;
    await student.save();
    await recordScheduleAction({ student, schedule: createdSchedule, action: 'processed', staff: req.user });
    await notifyUser(student, 'Schedule processed', 'Your standard schedule has been processed and is available in your weekly schedule.');
    res.json({ message: previous ? 'Student reassigned to the standard schedule group' : 'Student assigned to the standard schedule group', schedule: { id: createdSchedule._id, status: createdSchedule.status, term: createdSchedule.term }, studyGroup });
  } catch (error) {
    if (createdSchedule) await StudentSchedule.deleteOne({ _id: createdSchedule._id });
    for (const entry of released) await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': 1 } }, { arrayFilters: [{ 'slot._id': entry.slot }] });
    for (const entry of reserved) await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
    if (student && previousStudyGroup !== undefined) { student.studyGroup = previousStudyGroup; await student.save().catch(() => {}); }
    handleError(res, error, 'Unable to assign the standard schedule template');
  }
};

exports.saveStudentSchedule = async (req, res) => {
  try {
    const { studentId } = req.params;
    const student = await User.findOne({ _id: studentId, role: { $in: ['normalStudent', 'advisingStudent'] } });
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (!['coordinator', 'advisor'].includes(req.user.role)) return res.status(403).json({ message: 'Only advisors and coordinators can manage schedules' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const { termId, entries } = req.body;
    if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const targetTerm = await AcademicTerm.findById(termId).select('season').lean();
    if (!targetTerm) return res.status(400).json({ message: 'A valid termId is required' });
    const scheduleType = student.role === 'normalStudent' ? 'standard' : 'advising';
    const previous = await StudentSchedule.findOne({ student: student._id, term: termId, status: { $ne: 'processed' } }).sort({ updatedAt: -1 });
    const resolved = await resolveEntries(entries, termId, student.major, student.currentSemester);
    const projectEligibility = Number(student.currentSemester) >= 7 ? await bachelorProjectEligibility(student) : null;
    const issues = projectEligibility?.eligible
      ? []
      : await calculateBlockingIssues(resolved, student.major, student.currentSemester, student.studentType || (scheduleType === 'standard' ? 'normal' : 'advising'));
    const lastProcessed = await StudentSchedule.findOne({ student: student._id, term: termId, status: 'processed' }).sort({ updatedAt: -1 });
    const reopening = Boolean(lastProcessed && !previous) || previous?.status === 'readyForStudentReview';
    const key = (entry) => `${entry.offering}:${entry.slot}`;
    const previousKeys = new Set((previous?.entries || []).map(key));
    const processedKeys = new Set((lastProcessed?.entries || []).map(key));
    const nextKeys = new Set(resolved.map(key));
    const added = resolved.filter((entry) => !previousKeys.has(key(entry)) && !processedKeys.has(key(entry)));
    const removed = (previous?.entries || []).filter((entry) => !nextKeys.has(key(entry)) && !processedKeys.has(key(entry)));
    const reserved = [];
    for (const entry of added) {
      if (!await reserveTeachingGroup(entry)) {
        await releaseTeachingGroups(reserved);
        return res.status(409).json({ message: 'A selected teaching group has no remaining capacity' });
      }
      reserved.push(entry);
    }
    const updateFilter = previous ? { _id: previous._id } : { student: student._id, term: termId, status: { $ne: 'processed' } };
    const scheduleVersion = (previous?.version || lastProcessed?.version || 0) + 1;
    let schedule;
    try {
      schedule = await StudentSchedule.findOneAndUpdate(
        previous ? { ...updateFilter, updatedAt: previous.updatedAt } : updateFilter,
        { $set: { student: student._id, term: termId, scheduleType, version: scheduleVersion, entries: resolved, blockingIssues: issues, status: 'draft', reviewedBy: null, reviewedAt: null } },
        { upsert: !previous, returnDocument: 'after', runValidators: true }
      );
      if (!schedule) throw Object.assign(new Error('The schedule changed while it was being edited. Reload and try again.'), { status: 409 });
    } catch (error) {
      await releaseTeachingGroups(reserved);
      throw error;
    }
    for (const entry of removed) await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
    if (reopening) {
      await recordScheduleAction({ student, schedule, action: 'reopened', staff: req.user, reopeningReason: req.body.reopeningReason });
      await notifyUser(student, 'Schedule reopened', 'Your schedule was reopened for changes and is now a draft for review.');
    }
    res.json({ schedule: { id: schedule._id, status: schedule.status, blockingIssues: issues }, message: 'Schedule draft saved' });
  } catch (error) { handleError(res, error, 'Unable to save schedule draft'); }
};

async function activeMandatoryCodes(student) {
  const removed = await StudentActionRequest.find({
    student: student._id,
    type: 'mandatoryCourseRemoval',
    status: 'approved',
    'mandatoryCourseRemoval.courseCode': { $exists: true }
  }).distinct('mandatoryCourseRemoval.courseCode');
  const removedCodes = new Set(removed.map((code) => String(code).toUpperCase()));
  return mandatoryTranscriptCodes(student).filter((code) => !removedCodes.has(String(code).toUpperCase()));
}

// Req 62/63: provide student-specific draft information and allow an empty advising draft.
exports.getAdvisingDraftOptions = async (req, res) => {
  try {
    const student = await User.findOne({ ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }), role: 'advisingStudent' });
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    if (!mongoose.isValidObjectId(req.query.termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const term = await AcademicTerm.findById(req.query.termId).lean();
    if (!term) return res.status(404).json({ message: 'Academic term was not found' });
    const [preference, previous, bachelorProject, additionalCourses] = await Promise.all([
      SchedulingPreference.findOne({ student: student._id, term: term._id }).lean(),
      StudentSchedule.findOne({ student: student._id, term: term._id, scheduleType: 'advising', status: { $ne: 'processed' } }).sort({ updatedAt: -1 }).populate('entries.course', 'code name creditHours category').populate('entries.offering', 'slots').lean(),
      bachelorProjectEligibility(student),
      Course.find({ major: { $in: [student.major, 'MET'] }, $or: [{ category: 'core' }, { code: { $in: ['DE 101', 'DE 202', 'DE 303', 'DE 404', 'HUMA 1001'] } }, { name: /seminar|introduction to management|project management/i }] }).select('code name creditHours category').sort({ code: 1 }).lean()
    ]);
    const mandatoryRecords = mandatoryTranscriptRecords(student);
    const removedCodes = new Set((await StudentActionRequest.find({ student: student._id, type: 'mandatoryCourseRemoval', status: 'approved', 'mandatoryCourseRemoval.courseCode': { $exists: true } }).distinct('mandatoryCourseRemoval.courseCode')).map((code) => String(code).toUpperCase()));
    const activeMandatoryRecords = mandatoryRecords.filter((item) => !removedCodes.has(item.courseCode));
    const mandatoryCodes = activeMandatoryRecords.map((item) => item.courseCode);
    const mandatoryCourses = await Course.find({ code: { $in: mandatoryCodes } }).select('code name creditHours category').lean();
    const [offerings, additionalOfferings] = await Promise.all([
      CourseOffering.find({ term: term._id, published: true, course: { $in: mandatoryCourses.map((course) => course._id) } }).populate('course', 'code name creditHours category').lean(),
      CourseOffering.find({ term: term._id, published: true, course: { $in: additionalCourses.map((course) => course._id) } }).populate('course', 'code name creditHours category').lean()
    ]);
    const withCapacity = (offering) => ({
      ...offering,
      slots: (offering.slots || []).map((slot) => ({
        ...slot,
        remainingCapacity: Math.max(0, Number(slot.maximumCapacity || 0) - Number(slot.assignedStudentCount || 0))
      }))
    });
    const availableCourses = additionalCourses.map((course) => ({
      ...course,
      offerings: additionalOfferings.filter((offering) =>
        String(offering.course?._id) === String(course._id)
        && (!offering.eligibleMajors?.length || offering.eligibleMajors.includes(student.major))
        && (!offering.eligibleSemesters?.length || offering.eligibleSemesters.includes(student.currentSemester))
      ).map(withCapacity)
    })).filter((course) => course.offerings.length > 0);
    const preferences = preference ? { submitted: true, lastUpdatedAt: preference.updatedAt, note: preference.note, items: [...preference.items].sort((a, b) => a.priority - b.priority) } : { submitted: false, lastUpdatedAt: null, note: '', items: [] };
    const mandatoryByCode = new Map(activeMandatoryRecords.map((item) => [item.courseCode, item]));
    const storedIssues = previous?.blockingIssues || [];
    const visibleIssues = Number(student.currentSemester) >= 7 && bachelorProject.eligible
      ? storedIssues.filter((issue) => !/ is missing a (lecture|tutorial|lab) group$/.test(issue))
      : storedIssues;
    res.json({ student: { id: student._id, studentId: student.studentId, fullName: student.fullName, major: student.major, currentSemester: student.currentSemester, gpa: student.gpa, academicStanding: student.academicStanding }, term: { id: term._id, name: term.name, academicYear: term.academicYear, season: term.season }, allowedCreditHours: studentHourAllowance(student), bachelorProject, preferences, mandatoryCourses: mandatoryCourses.map((course) => { const transcriptItem = mandatoryByCode.get(String(course.code).toUpperCase()); return { ...course, mandatoryStatus: transcriptItem?.status || '', mandatoryGrade: transcriptItem?.grade || '', mandatorySemester: transcriptItem?.semesterTaken ?? null, offerings: offerings.filter((item) => String(item.course?._id) === String(course._id)).map(withCapacity) }; }), additionalCourses, availableCourses, draft: previous ? { id: previous._id, status: previous.status, blockingIssues: visibleIssues, entries: previous.entries, mandatoryCourseIds: previous.mandatoryCourses || [], bachelorProjectSeason: previous.bachelorProjectSeason || null, additionalCourseIds: previous.additionalCourseIds || [], additionalCoursesApprovalStatus: previous.additionalCoursesApprovalStatus || 'notRequired', pendingCourseIds: previous.pendingCourseIds || [], slotChangeRequests: previous.slotChangeRequests || [], lastSavedBy: previous.lastSavedBy || null, lastSavedAt: previous.lastSavedAt || previous.updatedAt } : null });
  } catch (error) { handleError(res, error, 'Unable to load advising draft options'); }
};

const findAdvisingStudent = (studentId) => User.findOne({ ...(mongoose.isValidObjectId(studentId) ? { _id: studentId } : { studentId }), role: 'advisingStudent' });
const findOpenAdvisingDraft = (student, termId) => StudentSchedule.findOne({ student: student._id, scheduleType: 'advising', status: { $ne: 'processed' }, ...(termId ? { term: termId } : {}) }).sort({ updatedAt: -1 });
const releaseSlot = (entry) => CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });

// Req 74/79/80: the single set of advising-draft rules, so saving a draft, removing a course
// and marking the schedule ready for student review all report the same blocking issues.
async function advisingDraftIssues(student, entries, mandatoryCourses, selectedMandatoryIds, pendingCourseIds = [], bachelorProjectSeason = '') {
  // An eligible student who has selected a bachelor-project season follows the
  // project workflow, not the regular current-semester curriculum checklist.
  // The project add-ons are validated separately below (category/count and
  // extra-hours approval), so requiring every semester-7 lecture/tutorial/lab
  // here would incorrectly block the project draft.
  const projectEligibility = Number(student.currentSemester) >= 7 ? await bachelorProjectEligibility(student) : null;
  const issues = projectEligibility?.eligible
    ? []
    : await calculateBlockingIssues(entries, student.major, student.currentSemester, 'advising');
  const selectedEntryCourseIds = new Set(entries.map((entry) => String(entry.course)));
  const missingEntryIds = [...selectedMandatoryIds].filter((id) => !selectedEntryCourseIds.has(id));
  if (missingEntryIds.length) {
    const missingCourses = mandatoryCourses.filter((course) => missingEntryIds.includes(String(course._id)));
    issues.push(...missingCourses.map((course) => `${course.code} is mandatory and needs a published offering and teaching group`));
  }
  const pendingIds = pendingCourseIds.map(String).filter((id) => !selectedEntryCourseIds.has(id) && !selectedMandatoryIds.has(id));
  const [selectedMandatoryCourses, entryCourses, pendingCourses] = await Promise.all([
    Course.find({ _id: { $in: [...selectedMandatoryIds] } }).select('code creditHours').lean(),
    Course.find({ _id: { $in: entries.map((entry) => entry.course) } }).select('code creditHours prerequisiteCodes contactHours').lean(),
    Course.find({ _id: { $in: pendingIds } }).select('code creditHours').lean()
  ]);
  const courseById = new Map(entryCourses.map((course) => [String(course._id), course]));
  const assigned = [];
  const assignedTypes = new Map();
  const offeredTypes = new Map();
  for (const entry of entries) {
    const course = courseById.get(String(entry.course));
    const offering = await CourseOffering.findById(entry.offering);
    const slot = offering?.slots.id(entry.slot);
    if (!course) continue;
    if (!offering?.published || !slot) { issues.push(`An assigned teaching group for ${course.code} is no longer published`); continue; }
    assigned.push({ course, slot });
    if (!assignedTypes.has(course.code)) assignedTypes.set(course.code, new Set());
    assignedTypes.get(course.code).add(slot.type);
    offeredTypes.set(course.code, new Set(offering.slots.map((item) => item.type)));
  }
  // Every scheduled course needs each lecture, tutorial or lab component it teaches.
  for (const course of entryCourses) {
    const offered = offeredTypes.get(course.code) || new Set();
    const chosen = assignedTypes.get(course.code) || new Set();
    for (const [type, hours] of Object.entries(course.contactHours || {})) {
      if (Number(hours) > 0 && offered.has(type) && !chosen.has(type)) issues.push(`${course.code} is missing a ${type} group`);
    }
  }
  for (let i = 0; i < assigned.length; i += 1) for (let j = i + 1; j < assigned.length; j += 1) {
    const a = assigned[i].slot; const b = assigned[j].slot;
    if (a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime) issues.push(`Timetable conflict between ${assigned[i].course.code} and ${assigned[j].course.code}`);
  }
  issues.push(...pendingCourses.map((course) => `${course.code} was added to the draft but has no teaching groups assigned yet`));
  const mandatoryCreditHours = selectedMandatoryCourses.reduce((sum, course) => sum + Number(course.creditHours || 0), 0);
  const otherCourseIds = new Set(entries.map((entry) => String(entry.course)).filter((id) => !selectedMandatoryIds.has(id)));
  const otherCreditHours = entryCourses.filter((course) => otherCourseIds.has(String(course._id))).reduce((sum, course) => sum + Number(course.creditHours || 0), 0)
    + pendingCourses.reduce((sum, course) => sum + Number(course.creditHours || 0), 0);
  const passedCodes = new Set((student.transcript || []).filter((item) => item.status === 'completed' && !gradeIsFailed(item.grade)).map((item) => String(item.courseCode).toUpperCase()));
  for (const course of entryCourses) {
    const missingPrerequisites = (course.prerequisiteCodes || []).filter((code) => !passedCodes.has(String(code).toUpperCase()));
    if (missingPrerequisites.length) issues.push(`${course.code} has unmet prerequisites: ${missingPrerequisites.join(', ')}`);
  }
  const allowedCreditHours = studentHourAllowance(student);
  if (mandatoryCreditHours + otherCreditHours > allowedCreditHours) issues.push(`Mandatory courses are counted first. The selected schedule uses ${mandatoryCreditHours + otherCreditHours} credit hours, above the ${allowedCreditHours}-hour allowance`);
  return { issues: [...new Set(issues)], pendingIds, creditHours: { mandatory: mandatoryCreditHours, other: otherCreditHours, selected: mandatoryCreditHours + otherCreditHours, allowed: allowedCreditHours, remaining: Math.max(0, allowedCreditHours - mandatoryCreditHours - otherCreditHours) } };
}

exports.saveAdvisingDraft = async (req, res) => {
  try {
    const student = await findAdvisingStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const { termId, entries = [], mandatoryCourseIds = [], bachelorProjectSeason, additionalCourseIds = [], pendingCourseIds = [] } = req.body;
    if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const targetTerm = await AcademicTerm.findById(termId).select('season').lean();
    if (!targetTerm) return res.status(400).json({ message: 'A valid termId is required' });
    if (![entries, mandatoryCourseIds, additionalCourseIds, pendingCourseIds].every(Array.isArray)) return res.status(400).json({ message: 'entries, mandatoryCourseIds, additionalCourseIds and pendingCourseIds must be lists' });
    if (!pendingCourseIds.every(mongoose.isValidObjectId)) return res.status(400).json({ message: 'pendingCourseIds must contain valid course ids' });
    const uniquePendingIds = [...new Set(pendingCourseIds.map(String))];
    if (await Course.countDocuments({ _id: { $in: uniquePendingIds } }) !== uniquePendingIds.length) return res.status(400).json({ message: 'One or more pending draft courses were not found' });
    const mandatoryCodes = await activeMandatoryCodes(student);
    const mandatoryCourses = await Course.find({ code: { $in: mandatoryCodes } }).select('_id code').lean();
    const requiredIds = new Set(mandatoryCourses.map((course) => String(course._id)));
    const selectedMandatoryIds = new Set(mandatoryCourseIds.map(String));
    const omitted = [...requiredIds].filter((id) => !selectedMandatoryIds.has(id));
    if (omitted.length) return res.status(400).json({ message: 'Include every failed or unattended mandatory course in the advising draft', missingMandatoryCourseIds: omitted });
    if (mandatoryCourseIds.some((id) => !requiredIds.has(String(id)))) return res.status(400).json({ message: 'A selected mandatory course is not on this student transcript' });
    const projectEligibility = await bachelorProjectEligibility(student);
    if (bachelorProjectSeason && (!['Winter', 'Spring'].includes(bachelorProjectSeason) || bachelorProjectSeason !== targetTerm.season || !projectEligibility.eligible)) return res.status(400).json({ message: 'Bachelor project can be selected only for an eligible student and must match a Winter or Spring target term' });
    if (bachelorProjectSeason) {
      const hasGenericExtraEntry = entries.some((entry) => !requiredIds.has(String(entry.courseId)));
      const hasGenericPendingCourse = pendingCourseIds.some((courseId) => !requiredIds.has(String(courseId)));
      if (hasGenericExtraEntry || hasGenericPendingCourse) return res.status(400).json({ message: 'With a bachelor project, use only the dedicated additional-course selections: at most 2 core and 2 humanities courses' });
    }
    if (additionalCourseIds.length) {
      if (!bachelorProjectSeason || !projectEligibility.eligible) return res.status(400).json({ message: 'Additional courses with the bachelor project require an eligible student and a selected project season' });
      if (new Set(additionalCourseIds.map(String)).size !== additionalCourseIds.length) return res.status(400).json({ message: 'Additional courses may be selected only once' });
      const extras = await Course.find({ _id: { $in: additionalCourseIds } }).select('code name category major').lean();
      if (extras.length !== additionalCourseIds.length) return res.status(400).json({ message: 'One or more additional courses were not found' });
      if (extras.some((course) => !['MET', student.major].includes(course.major))) return res.status(400).json({ message: 'An additional course is not available to this student major' });
      const eligibleHumanities = (course) => course.category === 'huma' && (/^DE\s/i.test(course.code) || /seminar|introduction to management|project management/i.test(course.name));
      if (extras.some((course) => course.category !== 'core' && !eligibleHumanities(course))) return res.status(400).json({ message: 'Additional courses must be core or an eligible humanities course (German, Seminar, Introduction to Management, or Project Management)' });
      const coreCount = extras.filter((course) => course.category === 'core').length;
      const humanitiesCount = extras.filter((course) => course.category === 'huma').length;
      if (extras.length > 4 || coreCount > 2 || humanitiesCount > 2 || coreCount + humanitiesCount !== extras.length) return res.status(400).json({ message: 'With a bachelor project, select at most 2 core and 2 humanities courses' });
    }
    const resolved = await resolveEntries(entries, termId, student.major, student.currentSemester);
    const { issues, pendingIds, creditHours } = await advisingDraftIssues(student, resolved, mandatoryCourses, selectedMandatoryIds, uniquePendingIds, bachelorProjectSeason);
    const previous = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: { $ne: 'processed' } }).sort({ updatedAt: -1 });
    const lastProcessed = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: 'processed' }).sort({ updatedAt: -1 });
    const key = (entry) => `${entry.offering}:${entry.slot}`;
    const previousKeys = new Set([...(previous?.entries || []), ...(lastProcessed?.entries || [])].map(key));
    const nextKeys = new Set(resolved.map(key));
    const added = resolved.filter((entry) => !previousKeys.has(key(entry)));
    const removed = (previous?.entries || []).filter((entry) => !nextKeys.has(key(entry)));
    const reserved = [];
    for (const entry of added) {
      if (!await reserveTeachingGroup(entry)) {
        await releaseTeachingGroups(reserved);
        return res.status(409).json({ message: 'A selected teaching group has no remaining capacity' });
      }
      reserved.push(entry);
    }
    const approvalStatus = additionalCourseIds.length ? 'pending' : 'notRequired';
    const savedAt = new Date();
    const updateFilter = previous ? { _id: previous._id } : { student: student._id, term: termId, scheduleType: 'advising', status: { $ne: 'processed' } };
    let schedule;
    try {
      schedule = await StudentSchedule.findOneAndUpdate(
        previous ? { ...updateFilter, updatedAt: previous.updatedAt } : updateFilter,
        { $set: { student: student._id, term: termId, scheduleType: 'advising', entries: resolved, mandatoryCourses: [...selectedMandatoryIds], pendingCourseIds: pendingIds, bachelorProjectSeason: bachelorProjectSeason || undefined, additionalCourseIds, additionalCoursesApprovalStatus: approvalStatus, blockingIssues: issues, status: 'draft', reviewedBy: null, reviewedAt: null, lastSavedBy: req.user.email, lastSavedAt: savedAt } },
        { upsert: !previous, returnDocument: 'after', runValidators: true }
      );
      if (!schedule) throw Object.assign(new Error('The schedule changed while it was being edited. Reload and try again.'), { status: 409 });
    } catch (error) {
      await releaseTeachingGroups(reserved);
      throw error;
    }
    for (const entry of removed) await releaseSlot(entry);
    res.json({ message: 'Open advising schedule draft saved', schedule: { id: schedule._id, status: schedule.status, isComplete: issues.length === 0, blockingIssues: issues, pendingCourseIds: pendingIds, creditHours, lastSavedBy: req.user.email, lastSavedAt: savedAt, bachelorProjectSeason: schedule.bachelorProjectSeason, additionalCoursesApprovalStatus: approvalStatus }, preferencesSubmitted: await SchedulingPreference.exists({ student: student._id, term: termId }) !== null });
  } catch (error) { handleError(res, error, 'Unable to save advising schedule draft'); }
};

// Req 74: reopen a saved (possibly incomplete) advising draft exactly as it was left.
exports.getAdvisingDraft = async (req, res) => {
  try {
    const student = await findAdvisingStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    if (!mongoose.isValidObjectId(req.query.termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const draft = await StudentSchedule.findOne({ student: student._id, term: req.query.termId, scheduleType: 'advising', status: { $ne: 'processed' } }).sort({ updatedAt: -1 })
      .populate('term', 'name academicYear season advisingDeadline').populate('entries.course', 'code name creditHours category').populate('entries.offering', 'slots')
      .populate('mandatoryCourses', 'code name creditHours').populate('pendingCourseIds', 'code name creditHours').populate('additionalCourseIds', 'code name creditHours category').lean();
    if (!draft) return res.status(404).json({ message: 'No saved advising draft exists for this student and term' });
    const mandatoryIds = new Set((draft.mandatoryCourses || []).map((course) => String(course._id)));
    const entries = draft.entries.map((entry) => ({ courseId: entry.course?._id, courseCode: entry.course?.code, courseName: entry.course?.name, creditHours: entry.course?.creditHours || 0, mandatory: mandatoryIds.has(String(entry.course?._id)), offeringId: entry.offering?._id, slot: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) || null }));
    const creditByCourse = new Map([...entries.map((entry) => [String(entry.courseId), entry.creditHours]), ...(draft.mandatoryCourses || []).map((course) => [String(course._id), course.creditHours || 0]), ...(draft.pendingCourseIds || []).map((course) => [String(course._id), course.creditHours || 0])]);
    const selected = [...creditByCourse.values()].reduce((sum, hours) => sum + Number(hours || 0), 0);
    const allowed = studentHourAllowance(student);
    res.json({ student: { id: student._id, studentId: student.studentId, fullName: student.fullName }, draft: { id: draft._id, status: draft.status, term: draft.term, isComplete: !(draft.blockingIssues || []).length && !(draft.pendingCourseIds || []).length, blockingIssues: draft.blockingIssues || [], entries, mandatoryCourses: draft.mandatoryCourses || [], pendingCourses: draft.pendingCourseIds || [], bachelorProjectSeason: draft.bachelorProjectSeason || null, additionalCourses: draft.additionalCourseIds || [], additionalCoursesApprovalStatus: draft.additionalCoursesApprovalStatus || 'notRequired', creditHours: { selected, allowed, remaining: Math.max(0, allowed - selected) }, lastSavedBy: draft.lastSavedBy || null, lastSavedAt: draft.lastSavedAt || draft.updatedAt } });
  } catch (error) { handleError(res, error, 'Unable to load the advising draft'); }
};

// Req 72: remove one non-mandatory course (all of its teaching groups) from an advising draft.
exports.removeAdvisingDraftCourse = async (req, res) => {
  try {
    const student = await findAdvisingStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    const termId = req.query.termId || req.body?.termId;
    const { courseId } = req.params;
    if (!mongoose.isValidObjectId(termId) || !mongoose.isValidObjectId(courseId)) return res.status(400).json({ message: 'Valid termId and courseId are required' });
    const course = await Course.findById(courseId).select('code name creditHours').lean();
    if (!course) return res.status(404).json({ message: 'Course not found' });
    const draft = await findOpenAdvisingDraft(student, termId);
    if (!draft) return res.status(404).json({ message: 'No open advising draft exists for this student and term' });
    const mandatoryCodes = await activeMandatoryCodes(student);
    const mandatoryCourses = await Course.find({ code: { $in: mandatoryCodes } }).select('_id code').lean();
    const isMandatory = mandatoryCourses.some((item) => String(item._id) === String(courseId)) || draft.mandatoryCourses.some((id) => String(id) === String(courseId));
    if (isMandatory) return res.status(409).json({ message: `${course.code} is a mandatory course and cannot be removed from the draft. Submit a mandatory-course removal request instead.` });
    const removedEntries = draft.entries.filter((entry) => String(entry.course) === String(courseId));
    const wasPending = draft.pendingCourseIds.some((id) => String(id) === String(courseId));
    const wasAdditional = draft.additionalCourseIds.some((id) => String(id) === String(courseId));
    if (!removedEntries.length && !wasPending && !wasAdditional) return res.status(404).json({ message: `${course.code} is not in this advising draft` });
    const entries = draft.entries.filter((entry) => String(entry.course) !== String(courseId)).map((entry) => ({ course: entry.course, offering: entry.offering, slot: entry.slot }));
    const pendingCourseIds = draft.pendingCourseIds.filter((id) => String(id) !== String(courseId));
    const additionalCourseIds = draft.additionalCourseIds.filter((id) => String(id) !== String(courseId));
    const selectedMandatoryIds = new Set(draft.mandatoryCourses.map(String));
    const { issues, pendingIds, creditHours } = await advisingDraftIssues(student, entries, mandatoryCourses, selectedMandatoryIds, pendingCourseIds, draft.bachelorProjectSeason || '');
    const approvalStatus = additionalCourseIds.length ? draft.additionalCoursesApprovalStatus : 'notRequired';
    // Only write if nobody else saved the draft since it was read, so capacity is never released twice.
    const update = await StudentSchedule.updateOne({ _id: draft._id, updatedAt: draft.updatedAt, status: { $ne: 'processed' } }, { $set: { entries, pendingCourseIds: pendingIds, additionalCourseIds, additionalCoursesApprovalStatus: approvalStatus, blockingIssues: issues, status: 'draft', lastSavedBy: req.user.email, lastSavedAt: new Date() }, $unset: { reviewedAt: 1, reviewedBy: 1 } });
    if (!update.modifiedCount) return res.status(409).json({ message: 'The draft changed while you were editing it. Reload and try again.' });
    const lastProcessed = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: 'processed' }).sort({ updatedAt: -1 }).select('entries').lean();
    const processedKeys = new Set((lastProcessed?.entries || []).map((entry) => `${entry.offering}:${entry.slot}`));
    for (const entry of removedEntries) if (!processedKeys.has(`${entry.offering}:${entry.slot}`)) await releaseSlot(entry);
    res.json({ message: `${course.code} removed from the advising draft`, removedCourse: { id: course._id, code: course.code, name: course.name, creditHours: course.creditHours }, releasedGroups: removedEntries.length, schedule: { id: draft._id, status: 'draft', isComplete: issues.length === 0, blockingIssues: issues, creditHours, additionalCoursesApprovalStatus: approvalStatus } });
  } catch (error) { handleError(res, error, 'Unable to remove the course from the advising draft'); }
};

// Req 80: allowed only when the draft is complete and passes every validation rule again right now.
exports.markReadyForReview = async (req, res) => {
  try {
    if (!['advisor', 'coordinator'].includes(req.user.role)) return res.status(403).json({ message: 'Only an advisor or coordinator can mark a schedule ready for review' });
    const student = await findAdvisingStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Only advising student schedules can be marked ready for review' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may review only their assigned advising students' });
    if (req.body?.termId && !mongoose.isValidObjectId(req.body.termId)) return res.status(400).json({ message: 'termId must be a valid id' });
    const schedule = await findOpenAdvisingDraft(student, req.body?.termId);
    if (!schedule) return res.status(404).json({ message: 'Schedule draft not found' });
    if (schedule.additionalCoursesApprovalStatus === 'pending') return res.status(409).json({ message: 'Additional courses need extra-hours approval and payment before the draft can proceed' });
    const mandatoryCodes = await activeMandatoryCodes(student);
    const mandatoryCourses = await Course.find({ code: { $in: mandatoryCodes } }).select('_id code').lean();
    const selectedMandatoryIds = new Set([...schedule.mandatoryCourses.map(String), ...mandatoryCourses.map((course) => String(course._id))]);
    const { issues } = await advisingDraftIssues(student, schedule.entries, mandatoryCourses, selectedMandatoryIds, schedule.pendingCourseIds, schedule.bachelorProjectSeason || '');
    if (!schedule.entries.length && !schedule.bachelorProjectSeason) issues.unshift('The schedule has no assigned courses');
    if (issues.length) {
      await StudentSchedule.updateOne({ _id: schedule._id }, { $set: { blockingIssues: issues } }, { timestamps: false });
      return res.status(409).json({ message: 'Resolve all blocking issues before marking the draft ready', blockingIssues: issues });
    }
    const wasReadyForReview = schedule.status === 'readyForStudentReview';
    schedule.status = 'readyForStudentReview'; schedule.blockingIssues = []; schedule.reviewedBy = req.user.email; schedule.reviewedAt = new Date(); await schedule.save();
    if (!wasReadyForReview) await notifyUser(student, 'Schedule ready for review', 'Your advisor has submitted a schedule for your review.');
    res.json({ message: 'Schedule marked Ready for Student Review', status: schedule.status, schedule: { id: schedule._id, term: schedule.term, reviewedBy: schedule.reviewedBy, reviewedAt: schedule.reviewedAt, entries: schedule.entries.length } });
  } catch (error) { handleError(res, error, 'Unable to mark schedule ready for review'); }
};

exports.processSchedule = async (req, res) => {
  try {
    if (!['advisor', 'coordinator'].includes(req.user.role)) return res.status(403).json({ message: 'Only an advisor or coordinator can process an advising schedule' });
    if (req.body?.termId && !mongoose.isValidObjectId(req.body.termId)) return res.status(400).json({ message: 'termId must be a valid id' });
    const student = await findAdvisingStudent(req.params.studentId);
    // Keep the existing coordinator processing path for non-advising schedules intact.
    if (!student) {
      if (req.user.role !== 'coordinator') return res.status(404).json({ message: 'Advising student not found' });
      const normalStudent = await User.findOne({ ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }), role: 'normalStudent' });
      if (!normalStudent) return res.status(404).json({ message: 'Schedule draft not found' });
      const standardSchedule = await StudentSchedule.findOne({ student: normalStudent._id, status: { $ne: 'processed' }, ...(req.body?.termId ? { term: req.body.termId } : {}) }).sort({ updatedAt: -1 });
      if (!standardSchedule) return res.status(404).json({ message: 'Schedule draft not found' });
      if (standardSchedule.blockingIssues?.length) return res.status(409).json({ message: 'Resolve all blocking issues before processing this schedule' });
      const standardIssues = await calculateBlockingIssues(standardSchedule.entries, normalStudent.major, normalStudent.currentSemester, normalStudent.studentType || 'normal');
      if (standardIssues.length) return res.status(409).json({ message: 'The schedule is incomplete', blockingIssues: standardIssues });
      const previousStandard = await StudentSchedule.findOne({ student: normalStudent._id, term: standardSchedule.term, status: 'processed' }).sort({ updatedAt: -1 });
      standardSchedule.status = 'processed'; standardSchedule.reviewedBy = req.user.email; standardSchedule.reviewedAt = new Date(); await standardSchedule.save();
      await recordScheduleAction({ student: normalStudent, schedule: standardSchedule, action: 'processed', staff: req.user });
      await notifyUser(normalStudent, 'Schedule processed', 'Your schedule has been processed and is available in your weekly schedule.');
      if (previousStandard) {
        const retainedKeys = new Set(standardSchedule.entries.map((entry) => `${entry.offering}:${entry.slot}`));
        const decremented = new Set();
        for (const entry of previousStandard.entries) {
          const assignmentKey = `${entry.offering}:${entry.slot}`;
          if (retainedKeys.has(assignmentKey) || decremented.has(assignmentKey)) continue;
          decremented.add(assignmentKey);
          await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
        }
      }
      return res.json({ message: 'Schedule processed', status: standardSchedule.status });
    }
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may process only their assigned advising students' });
    if (req.user.role === 'advisor' && String(student.assignedAdvisorEmail || '').toLowerCase() !== String(req.user.email || '').toLowerCase()) return res.status(403).json({ message: 'Advisors may process only students assigned to them' });
    const schedule = await findOpenAdvisingDraft(student, req.body?.termId);
    if (!schedule) return res.status(404).json({ message: 'Schedule draft not found' });
    if (schedule.status !== 'readyForStudentReview') return res.status(409).json({ message: 'Mark the complete schedule Ready for Student Review before processing it' });
    if (schedule.blockingIssues?.length) return res.status(409).json({ message: 'Resolve all blocking issues before processing this schedule', blockingIssues: schedule.blockingIssues });
    if (schedule.slotChangeRequests?.some((request) => request.status === 'pending')) return res.status(409).json({ message: 'Resolve pending student slot-change requests before processing this schedule' });
    if (schedule.additionalCoursesApprovalStatus === 'pending' || (schedule.additionalCourseIds?.length && schedule.additionalCoursesApprovalStatus !== 'approved')) return res.status(409).json({ message: 'Resolve additional-course approval and payment, or remove rejected additional courses, before processing this schedule' });
    if (schedule.additionalCourseIds?.length) {
      const paymentRequest = await StudentActionRequest.findOne({ student: student._id, type: 'extraHours', status: { $in: ['approved', 'settled'] }, 'extraHours.courses.course': { $in: schedule.additionalCourseIds } }).sort({ updatedAt: -1 }).select('extraHours.paymentStatus').lean();
      if (!paymentRequest || !['Paid', 'Deferred to Next Installment'].includes(paymentRequest.extraHours?.paymentStatus)) return res.status(409).json({ message: 'Complete the required payment choice for approved extra courses before processing this schedule' });
    }
    const mandatoryCodes = await activeMandatoryCodes(student);
    const mandatoryCourses = await Course.find({ code: { $in: mandatoryCodes } }).select('_id code').lean();
    const selectedMandatoryIds = new Set([...schedule.mandatoryCourses.map(String), ...mandatoryCourses.map((course) => String(course._id))]);
    const { issues } = await advisingDraftIssues(student, schedule.entries, mandatoryCourses, selectedMandatoryIds, schedule.pendingCourseIds, schedule.bachelorProjectSeason || '');
    if (!schedule.entries.length && !schedule.bachelorProjectSeason) issues.unshift('The schedule has no assigned courses');
    if (issues.length) return res.status(409).json({ message: 'The schedule is incomplete', blockingIssues: issues });
    const previousProcessed = await StudentSchedule.findOne({ student: student._id, term: schedule.term, scheduleType: 'advising', status: 'processed' }).sort({ updatedAt: -1 });
    schedule.status = 'processed'; schedule.reviewedBy = req.user.email; schedule.reviewedAt = new Date(); await schedule.save();
    await recordScheduleAction({ student, schedule, action: 'processed', staff: req.user });
    await notifyUser(student, 'Schedule processed', 'Your schedule has been processed and is available in your weekly schedule.');
    if (previousProcessed) {
      const retainedKeys = new Set(schedule.entries.map((entry) => `${entry.offering}:${entry.slot}`));
      const decremented = new Set();
      for (const entry of previousProcessed.entries) {
        const assignmentKey = `${entry.offering}:${entry.slot}`;
        if (retainedKeys.has(assignmentKey) || decremented.has(assignmentKey)) continue;
        decremented.add(assignmentKey);
        await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
      }
    }
    res.json({ message: 'Schedule processed', status: schedule.status });
  } catch (error) { handleError(res, error, 'Unable to process schedule'); }
};
