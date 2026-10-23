const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const StandardScheduleTemplate = require('../models/StandardScheduleTemplate');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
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
  return entries;
}

async function calculateBlockingIssues(entries, major, semester, studentType) {
  const requirements = await CurriculumRequirement.find({
    major: { $in: [major, 'ALL'] }, semester, kind: 'course', courseCode: { $exists: true, $ne: '' },
    appliesTo: { $in: ['all', studentType === 'normal' ? 'normalStudent' : 'advisingStudent'] }
  }).lean();
  if (!requirements.length) return ['MET/DMET curriculum requirements are not loaded for this major and semester'];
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
  return user.role === 'advisor' && student.role === 'advisingStudent' && student.assignedAdvisorEmail === user.email;
}

exports.getAdvisingAssignmentOptions = async (req, res) => {
  try {
    const id = req.query.studentId;
    if (!id) return res.status(400).json({ message: 'studentId is required' });
    const student = await User.findOne({ ...(mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id }), role: 'advisingStudent' });
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may manage only their assigned advising students' });
    if (req.query.termId && !mongoose.isValidObjectId(req.query.termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const [terms, offerings, schedules] = await Promise.all([
      AcademicTerm.find({}).sort({ termStart: -1 }).select('name academicYear season').lean(),
      CourseOffering.find({ published: true, ...(req.query.termId ? { term: req.query.termId } : {}) })
        .populate('course', 'code name major recommendedSemester').populate('term', 'name academicYear season').lean(),
      StudentSchedule.find({ student: student._id, ...(req.query.termId ? { term: req.query.termId } : {}), scheduleType: 'advising', status: { $ne: 'processed' } })
        .sort({ updatedAt: -1 }).populate('term', 'name academicYear season').select('entries status blockingIssues term updatedAt').lean()
    ]);
    const schedule = req.query.termId
      ? schedules[0] || null
      : [...schedules].sort((a, b) => (b.entries?.length || 0) - (a.entries?.length || 0) || new Date(b.updatedAt) - new Date(a.updatedAt))[0] || null;
    const blockingIssues = schedule
      ? await calculateBlockingIssues(schedule.entries || [], student.major, student.currentSemester, student.studentType || 'advising')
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
    let schedule = await StudentSchedule.findOne(filter).sort({ updatedAt: -1 }).populate('term', 'name academicYear season').populate('entries.course', 'code name creditHours').populate('entries.offering', 'published slots').lean();
    if (!schedule) return res.status(404).json({ message: 'No current schedule is available' });
    if (isOwnStudent && student.role === 'normalStudent' && (schedule.scheduleType !== 'standard' || schedule.status !== 'processed')) return res.status(404).json({ message: 'No processed standard schedule is available' });
    if (isOwnStudent && student.role === 'advisingStudent' && !['readyForStudentReview', 'processed'].includes(schedule.status)) return res.status(404).json({ message: 'Your schedule is not ready for student review' });
    const entries = schedule.entries.map((entry) => ({ courseCode: entry.course?.code, courseName: entry.course?.name, creditHours: entry.course?.creditHours || 0, slot: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) })).filter((entry) => entry.slot).sort((a, b) => dayIndex(a.slot.day) - dayIndex(b.slot.day) || a.slot.startTime.localeCompare(b.slot.startTime));
    const daysWithClasses = new Set(entries.map(({ slot }) => slot.day));
    const registeredCourses = new Map(entries.map((entry) => [entry.courseCode, entry.creditHours]));
    res.json({ student: { id: student._id, studentId: student.studentId, fullName: student.fullName }, schedule: { id: schedule._id, type: schedule.scheduleType, status: schedule.status, term: schedule.term, entries, totalCreditHours: [...registeredCourses.values()].reduce((total, hours) => total + hours, 0), daysOff: DAYS.filter((day) => !daysWithClasses.has(day)) } });
  } catch (error) { handleError(res, error, 'Unable to retrieve the student schedule'); }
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

// Req 49: export the processed schedule as a portable CSV file.
exports.getScheduleExport = async (req, res) => {
  try {
    const result = await findOwnStudent(req, req.params.studentId);
    if (result.status) return res.status(result.status).json({ message: result.message });
    const { student } = result;
    const schedule = await StudentSchedule.findOne({
      student: student._id,
      status: 'processed',
      ...(student.role === 'normalStudent' ? { scheduleType: 'standard' } : { scheduleType: 'advising' })
    }).sort({ updatedAt: -1 }).populate('term', 'name academicYear season').populate('entries.course', 'code name creditHours').populate('entries.offering', 'slots').lean();
    if (!schedule) return res.status(404).json({ message: 'No processed schedule is available' });
    const rows = [['Student ID', 'Full Name', 'Term', 'Course Code', 'Course Name', 'Credit Hours', 'Section', 'Group', 'Day', 'Start Time', 'End Time', 'Room']];
    const entries = schedule.entries.map((entry) => ({ ...entry, slotDetails: entry.offering?.slots?.find((slot) => String(slot._id) === String(entry.slot)) })).filter((entry) => entry.slotDetails).sort((a, b) => dayIndex(a.slotDetails.day) - dayIndex(b.slotDetails.day) || a.slotDetails.startTime.localeCompare(b.slotDetails.startTime));
    entries.forEach((entry) => rows.push([student.studentId, student.fullName, schedule.term?.name || '', entry.course?.code || '', entry.course?.name || '', entry.course?.creditHours || 0, entry.slotDetails.type, entry.slotDetails.groupNumber, entry.slotDetails.day, entry.slotDetails.startTime, entry.slotDetails.endTime, entry.slotDetails.room]));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${student.studentId || 'student'}-processed-schedule.csv"`);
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
    const previous = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'standard', status: 'processed' }).sort({ updatedAt: -1 });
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
    createdSchedule = await StudentSchedule.create({ student: student._id, term: termId, scheduleType: 'standard', status: 'processed', entries: template.entries, blockingIssues: [], reviewedBy: req.user.email, reviewedAt: new Date() });
    for (const entry of previous?.entries || []) {
      const key = `${entry.offering}:${entry.slot}`;
      if (nextKeys.has(key)) continue;
      const update = await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
      if (update.modifiedCount) released.push(entry);
    }
    student.studyGroup = studyGroup;
    await student.save();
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
    if (!mongoose.isValidObjectId(termId) || !await AcademicTerm.exists({ _id: termId })) return res.status(400).json({ message: 'A valid termId is required' });
    const scheduleType = student.role === 'normalStudent' ? 'standard' : 'advising';
    const resolved = await resolveEntries(entries, termId, student.major, student.currentSemester);
    const issues = await calculateBlockingIssues(resolved, student.major, student.currentSemester, student.studentType || (scheduleType === 'standard' ? 'normal' : 'advising'));
    const previous = await StudentSchedule.findOne({ student: student._id, term: termId, status: { $ne: 'processed' } }).sort({ updatedAt: -1 });
    const lastProcessed = await StudentSchedule.findOne({ student: student._id, term: termId, status: 'processed' }).sort({ updatedAt: -1 });
    const key = (entry) => `${entry.offering}:${entry.slot}`;
    const previousKeys = new Set((previous?.entries || []).map(key));
    const processedKeys = new Set((lastProcessed?.entries || []).map(key));
    const nextKeys = new Set(resolved.map(key));
    const added = resolved.filter((entry) => !previousKeys.has(key(entry)) && !processedKeys.has(key(entry)));
    const removed = (previous?.entries || []).filter((entry) => !nextKeys.has(key(entry)) && !processedKeys.has(key(entry)));
    const reserved = [];
    const addedEntries = resolved.filter((item) => !previousKeys.has(key(item)) && !processedKeys.has(key(item)));
    for (const entry of addedEntries) {
      const offering = await CourseOffering.findById(entry.offering).select('published slots').lean();
      const slot = offering?.slots.find((item) => String(item._id) === String(entry.slot));
      const claim = slot && await CourseOffering.updateOne(
        { _id: entry.offering, published: true, slots: { $elemMatch: { _id: entry.slot, assignedStudentCount: { $lt: slot.maximumCapacity } } } },
        { $inc: { 'slots.$[slot].assignedStudentCount': 1 } },
        { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $lt: slot.maximumCapacity } }] }
      );
      if (!claim?.modifiedCount) {
        for (const claimed of reserved) await CourseOffering.updateOne({ _id: claimed.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': claimed.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
        return res.status(409).json({ message: 'A selected teaching group has no remaining capacity' });
      }
      reserved.push(entry);
    }
    const updateFilter = previous ? { _id: previous._id } : { student: student._id, term: termId, status: { $ne: 'processed' } };
    let schedule;
    try {
      schedule = await StudentSchedule.findOneAndUpdate(
        previous ? { ...updateFilter, updatedAt: previous.updatedAt } : updateFilter,
        { $set: { student: student._id, term: termId, scheduleType, entries: resolved, blockingIssues: issues, status: 'draft', reviewedBy: null, reviewedAt: null } },
        { upsert: !previous, returnDocument: 'after', runValidators: true }
      );
      if (!schedule) throw Object.assign(new Error('The schedule changed while it was being edited. Reload and try again.'), { status: 409 });
    } catch (error) {
      for (const entry of reserved) await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
      throw error;
    }
    for (const entry of removed) await CourseOffering.updateOne({ _id: entry.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': entry.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
    res.json({ schedule: { id: schedule._id, status: schedule.status, blockingIssues: issues }, message: 'Schedule draft saved' });
  } catch (error) { handleError(res, error, 'Unable to save schedule draft'); }
};

exports.markReadyForReview = async (req, res) => {
  try {
    if (!['advisor', 'coordinator'].includes(req.user.role)) return res.status(403).json({ message: 'Only an advisor or coordinator can mark a schedule ready for review' });
    const schedule = await StudentSchedule.findOne({ student: req.params.studentId, status: { $ne: 'processed' }, ...(req.body.termId ? { term: req.body.termId } : {}) }).sort({ updatedAt: -1 });
    if (!schedule) return res.status(404).json({ message: 'Schedule draft not found' });
    const student = await User.findById(schedule.student);
    if (!student || student.role !== 'advisingStudent') return res.status(400).json({ message: 'Only advising student drafts can be marked ready for review' });
    if (!canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may review only their assigned advising students' });
    if (schedule.blockingIssues.length) return res.status(409).json({ message: 'Resolve all blocking issues before marking the draft ready', blockingIssues: schedule.blockingIssues });
    const issues = await calculateBlockingIssues(schedule.entries, student.major, student.currentSemester, 'advising');
    if (issues.length) return res.status(409).json({ message: 'The draft is incomplete', blockingIssues: issues });
    schedule.status = 'readyForStudentReview'; schedule.reviewedBy = req.user.email; schedule.reviewedAt = new Date(); await schedule.save();
    res.json({ message: 'Schedule marked Ready for Student Review', status: schedule.status });
  } catch (error) { handleError(res, error, 'Unable to mark schedule ready for review'); }
};

exports.processSchedule = async (req, res) => {
  try {
    if (req.user.role !== 'coordinator') return res.status(403).json({ message: 'Only coordinators can process a final schedule' });
    const schedule = await StudentSchedule.findOne({ student: req.params.studentId, status: { $ne: 'processed' }, ...(req.body.termId ? { term: req.body.termId } : {}) }).sort({ updatedAt: -1 });
    if (!schedule) return res.status(404).json({ message: 'Schedule draft not found' });
    const student = await User.findById(schedule.student);
    if (!student || schedule.blockingIssues.length) return res.status(409).json({ message: 'Resolve all blocking issues before processing this schedule' });
    if (schedule.scheduleType === 'advising' && schedule.slotChangeRequests?.some((request) => request.status === 'pending')) return res.status(409).json({ message: 'Resolve pending student slot-change requests before processing this schedule' });
    if (schedule.scheduleType === 'advising' && (schedule.additionalCoursesApprovalStatus === 'pending' || (schedule.additionalCourseIds?.length && schedule.additionalCoursesApprovalStatus !== 'approved'))) return res.status(409).json({ message: 'Resolve additional-course approval and payment, or remove rejected additional courses, before processing this schedule' });
    const issues = await calculateBlockingIssues(schedule.entries, student.major, student.currentSemester, student.studentType || (student.role === 'normalStudent' ? 'normal' : 'advising'));
    if (issues.length) return res.status(409).json({ message: 'The schedule is incomplete', blockingIssues: issues });
    const previousProcessed = await StudentSchedule.findOne({ student: student._id, term: schedule.term, status: 'processed' }).sort({ updatedAt: -1 });
    schedule.status = 'processed'; schedule.reviewedBy = req.user.email; schedule.reviewedAt = new Date(); await schedule.save();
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

exports.decideSlotChangeRequest = async (req, res) => {
  const { decision, note = '' } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (typeof note !== 'string' || note.length > 1000) return res.status(400).json({ message: 'Response note must be 1,000 characters or fewer' });
  if (!mongoose.isValidObjectId(req.params.scheduleId) || !mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'Valid schedule and request IDs are required' });
  try {
    const schedule = await StudentSchedule.findOne({ _id: req.params.scheduleId, scheduleType: 'advising' });
    if (!schedule) return res.status(404).json({ message: 'Advising schedule not found' });
    const student = await User.findById(schedule.student);
    if (!student || !canAccessStudent(req, student)) return res.status(403).json({ message: 'Advisors may decide requests only for their assigned advising students' });
    const request = schedule.slotChangeRequests.id(req.params.requestId);
    if (!request || request.status !== 'pending') return res.status(404).json({ message: 'Pending slot-change request not found' });
    request.status = decision;
    request.decisionNote = note.trim();
    request.decidedByName = req.user.fullName;
    request.decidedByEmail = req.user.email;
    request.decidedAt = new Date();
    await schedule.save();
    res.json({ message: `Slot-change request ${decision}`, request });
  } catch (error) { handleError(res, error, 'Unable to save the slot-change decision'); }
};
