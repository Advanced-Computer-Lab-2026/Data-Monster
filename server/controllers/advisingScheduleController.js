const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');

const overlap = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const passedTranscriptCodes = (transcript = []) => new Set(transcript
  .filter((item) => item.status === 'completed' && !['F', 'FAIL', 'FAILED'].includes(String(item.grade || '').trim().toUpperCase()))
  .map((item) => String(item.courseCode).toUpperCase()));

async function getStudent(req, res) {
  const student = await User.findOne({
    ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }),
    role: 'advisingStudent'
  });
  if (!student) { res.status(404).json({ message: 'Advising student not found' }); return null; }
  if (req.user.role === 'advisingStudent' && String(req.user._id) !== String(student._id)) {
    res.status(403).json({ message: 'You can access only your own advising schedule' }); return null;
  }
  return student;
}

async function getOpenSchedule(student, termId) {
  return StudentSchedule.findOne({ student: student._id, scheduleType: 'advising', ...(termId ? { term: termId } : {}) })
    .sort({ updatedAt: -1 }).populate('term', 'name academicYear season advisingDeadline')
    .populate('entries.course', 'code name creditHours category contactHours')
    .populate('entries.offering', 'slots').exec();
}

exports.submitSlotChangeRequest = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId, courseId, componentType, currentSlotId, preferenceNote = '' } = req.body || {};
    if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(termId) || !mongoose.isValidObjectId(currentSlotId) || !['lecture', 'tutorial', 'lab'].includes(componentType)) {
      return res.status(400).json({ message: 'termId, courseId, currentSlotId and a valid componentType are required' });
    }
    if (typeof preferenceNote !== 'string' || preferenceNote.length > 500) return res.status(400).json({ message: 'Preference note must be 500 characters or fewer' });
    const schedule = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: 'readyForStudentReview' });
    if (!schedule) return res.status(409).json({ message: 'A completed schedule must be Ready for Student Review before requesting a slot change' });
    const term = await AcademicTerm.findById(termId).select('advisingDeadline');
    if (!term || new Date() > term.advisingDeadline) return res.status(409).json({ message: 'The advising deadline has passed' });
    const entry = schedule.entries.find((item) => String(item.course) === String(courseId) && String(item.slot) === String(currentSlotId));
    const offering = entry && await CourseOffering.findById(entry.offering);
    const slot = offering?.slots.id(currentSlotId);
    if (!entry || !slot || slot.type !== componentType) return res.status(400).json({ message: 'The requested course component is not assigned in this schedule' });
    if (schedule.slotChangeRequests.some((request) => request.status === 'pending' && String(request.course) === String(courseId) && request.componentType === componentType)) {
      return res.status(409).json({ message: 'A pending request already exists for this course component' });
    }
    schedule.slotChangeRequests.push({ course: courseId, offering: entry.offering, slot: currentSlotId, componentType, preferenceNote: preferenceNote.trim() });
    await schedule.save();
    res.status(201).json({ message: 'Slot change request submitted. Your assigned schedule has not been changed.', request: schedule.slotChangeRequests.at(-1) });
  } catch (error) { res.status(500).json({ message: 'Unable to submit the slot change request' }); }
};

exports.listEligibleCourses = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId } = req.query;
    if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
    const term = await AcademicTerm.findById(termId).select('season');
    if (!term) return res.status(404).json({ message: 'Academic term not found' });
    const completed = new Set((student.transcript || []).filter((item) => item.status === 'completed').map((item) => String(item.courseCode).toUpperCase()));
    const schedule = await getOpenSchedule(student, termId);
    const alreadyScheduled = new Set((schedule?.entries || []).map((entry) => String(entry.course?._id || entry.course)));
    const [offerings, requirements] = await Promise.all([
      CourseOffering.find({ term: termId, published: true }).populate('course', 'code name category major recommendedSemester offeringSeasons prerequisiteCodes creditHours').lean(),
      CurriculumRequirement.find({ major: { $in: [student.major, 'ALL'] }, semester: { $lte: student.currentSemester }, kind: 'course', courseCode: { $exists: true, $ne: '' } }).select('courseCode semester').lean()
    ]);
    const eligibleProgression = new Map();
    for (const requirement of requirements) eligibleProgression.set(requirement.courseCode, Math.min(eligibleProgression.get(requirement.courseCode) || Infinity, requirement.semester));
    const rows = offerings.filter((offering) => {
      const course = offering.course;
      if (!course || completed.has(course.code) || alreadyScheduled.has(String(course._id))) return false;
      const courseMajors = String(course.major || '').split('/').map((major) => major.trim());
      if (['CS', 'DMET'].includes(course.major) && !courseMajors.includes(student.major)) return false;
      if (course.recommendedSemester && course.recommendedSemester > student.currentSemester) return false;
      if (eligibleProgression.size && !eligibleProgression.has(course.code) && course.category === 'core') return false;
      if (offering.eligibleMajors?.length && !offering.eligibleMajors.includes(student.major)) return false;
      if (offering.eligibleSemesters?.length && !offering.eligibleSemesters.includes(student.currentSemester)) return false;
      if (course.offeringSeasons?.length && !course.offeringSeasons.includes(term.season)) return false;
      return (course.prerequisiteCodes || []).every((code) => completed.has(code));
    }).map((offering) => ({ course: offering.course, offeringId: offering._id, slots: offering.slots.map((slot) => ({ ...slot, remainingCapacity: Math.max(0, slot.maximumCapacity - slot.assignedStudentCount) })) }));
    res.json({ termId, season: term.season, courses: rows });
  } catch { res.status(500).json({ message: 'Unable to retrieve eligible courses' }); }
};

exports.getCourseSlots = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId } = req.query;
    if (!mongoose.isValidObjectId(termId) || !mongoose.isValidObjectId(req.params.courseId)) return res.status(400).json({ message: 'Valid termId and courseId are required' });
    const offering = await CourseOffering.findOne({ course: req.params.courseId, term: termId, published: true }).populate('course', 'code name category').lean();
    if (!offering) return res.status(404).json({ message: 'No published offering exists for this course and term' });
    res.json({ course: offering.course, offeringId: offering._id, slots: offering.slots.map((slot) => ({ ...slot, remainingCapacity: Math.max(0, slot.maximumCapacity - slot.assignedStudentCount) })) });
  } catch { res.status(500).json({ message: 'Unable to retrieve course slots' }); }
};

exports.getBachelorProjectEligibility = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const courses = await Course.find({}).select('code name major recommendedSemester').lean();
    const completed = passedTranscriptCodes(student.transcript);
    const failed = new Set((student.transcript || []).filter((item) => Number(item.semesterTaken) <= 6 && ['F', 'FAIL', 'FAILED'].includes(String(item.grade || '').trim().toUpperCase())).map((item) => String(item.courseCode).toUpperCase()));
    const required = courses.filter((course) => (String(course.major || '').split('/').map((major) => major.trim()).includes(student.major) || !['CS', 'DMET'].includes(course.major)) && course.recommendedSemester >= 1 && course.recommendedSemester <= 6);
    const missing = required.filter((course) => !completed.has(course.code) && !failed.has(course.code));
    const english = courses.filter((course) => (String(course.major || '').split('/').map((major) => major.trim()).includes(student.major) || !['CS', 'DMET'].includes(course.major)) && /english|\beng\b|rpw/i.test(`${course.code} ${course.name}`));
    const missingEnglish = english.filter((course) => !completed.has(course.code));
    const eligible = missing.length === 0 && missingEnglish.length === 0 && failed.size <= 2;
    res.json({ eligible, failedCourseCount: failed.size, missingCourses: missing.map((course) => ({ code: course.code, name: course.name })), missingEnglishCourses: missingEnglish.map((course) => ({ code: course.code, name: course.name })), seasons: ['Winter', 'Spring'] });
  } catch { res.status(500).json({ message: 'Unable to check bachelor-project eligibility' }); }
};

exports.setBachelorProjectSeason = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId, season } = req.body || {};
    if (!mongoose.isValidObjectId(termId) || !['Winter', 'Spring'].includes(season)) return res.status(400).json({ message: 'Choose a term and Winter or Spring project season' });
    const term = await AcademicTerm.findById(termId).select('season');
    if (!term || term.season !== season) return res.status(400).json({ message: 'Project season must match the selected term season' });
    const courses = await Course.find({}).select('code name major recommendedSemester').lean();
    const completed = passedTranscriptCodes(student.transcript);
    const failed = new Set((student.transcript || []).filter((item) => Number(item.semesterTaken) <= 6 && ['F', 'FAIL', 'FAILED'].includes(String(item.grade || '').trim().toUpperCase())).map((item) => String(item.courseCode).toUpperCase()));
    const required = courses.filter((course) => (String(course.major || '').split('/').map((major) => major.trim()).includes(student.major) || !['CS', 'DMET'].includes(course.major)) && course.recommendedSemester >= 1 && course.recommendedSemester <= 6);
    const english = courses.filter((course) => (String(course.major || '').split('/').map((major) => major.trim()).includes(student.major) || !['CS', 'DMET'].includes(course.major)) && /english|\beng\b|rpw/i.test(`${course.code} ${course.name}`));
    if (failed.size > 2 || required.some((course) => !completed.has(course.code) && !failed.has(course.code)) || english.some((course) => !completed.has(course.code))) return res.status(409).json({ message: 'Student does not meet the bachelor-project eligibility rules' });
    const schedule = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: { $in: ['draft', 'readyForStudentReview', 'processed'] } }).sort({ updatedAt: -1 });
    if (!schedule) return res.status(404).json({ message: 'Advising schedule draft not found' });
    schedule.bachelorProjectSeason = season;
    schedule.bachelorProjectEligibilityCheckedAt = new Date();
    schedule.status = 'draft'; schedule.reviewedAt = undefined; schedule.reviewedBy = undefined;
    await schedule.save();
    res.json({ message: `Bachelor Project added for ${season}`, bachelorProjectSeason: season, status: schedule.status });
  } catch { res.status(500).json({ message: 'Unable to add the bachelor project' }); }
};

exports.changeAssignedSlot = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId, courseId, componentType, slotId } = req.body || {};
    if (![termId, courseId, slotId].every(mongoose.isValidObjectId) || !['lecture', 'tutorial', 'lab'].includes(componentType)) return res.status(400).json({ message: 'termId, courseId, slotId and valid componentType are required' });
    const schedule = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: { $in: ['draft', 'readyForStudentReview', 'processed'] } }).sort({ updatedAt: -1 });
    if (!schedule) return res.status(404).json({ message: 'Editable advising schedule not found' });
    const sameCourseComponent = [];
    for (let i = 0; i < schedule.entries.length; i += 1) {
      const entry = schedule.entries[i];
      const offering = await CourseOffering.findById(entry.offering).populate('course', 'code');
      const slot = offering?.slots.id(entry.slot);
      if (String(entry.course) === String(courseId) && slot?.type === componentType) sameCourseComponent.push(i);
    }
    if (!sameCourseComponent.length) return res.status(404).json({ message: 'The course component is not assigned in this schedule' });
    const entryIndex = sameCourseComponent[0];
    const current = schedule.entries[entryIndex];
    const currentOffering = await CourseOffering.findById(current.offering).populate('course', 'code');
    const currentSlot = currentOffering?.slots.id(current.slot);
    const targetOffering = await CourseOffering.findOne({ course: courseId, term: termId, published: true });
    const targetSlot = targetOffering?.slots.id(slotId);
    if (!currentSlot || !targetSlot || targetSlot.type !== componentType) return res.status(400).json({ message: 'Choose an available slot for the same course component' });
    if (String(current.offering) === String(targetOffering._id) && String(current.slot) === String(slotId)) return res.json({ message: 'This slot is already assigned' });
    for (let i = 0; i < schedule.entries.length; i += 1) {
      if (i === entryIndex) continue;
      const entry = schedule.entries[i];
      const offering = await CourseOffering.findById(entry.offering);
      const slot = offering?.slots.id(entry.slot);
      if (slot && overlap(slot, targetSlot)) return res.status(409).json({ message: 'The selected slot overlaps another assigned class' });
    }
    const reserve = await CourseOffering.updateOne({ _id: targetOffering._id, slots: { $elemMatch: { _id: slotId, assignedStudentCount: { $lt: targetSlot.maximumCapacity } } }, published: true }, { $inc: { 'slots.$[slot].assignedStudentCount': 1 } }, { arrayFilters: [{ 'slot._id': slotId, 'slot.assignedStudentCount': { $lt: targetSlot.maximumCapacity } }] });
    if (!reserve.modifiedCount) return res.status(409).json({ message: 'The selected slot has no remaining capacity' });
    const oldOfferingId = current.offering; const oldSlotId = current.slot;
    let updated;
    try {
      updated = await StudentSchedule.updateOne({ _id: schedule._id, status: { $in: ['draft', 'readyForStudentReview', 'processed'] }, entries: { $elemMatch: { course: courseId, offering: oldOfferingId, slot: oldSlotId } } }, { $set: { 'entries.$.offering': targetOffering._id, 'entries.$.slot': targetSlot._id, status: 'draft' }, $unset: { reviewedAt: 1, reviewedBy: 1 } });
      if (!updated.modifiedCount) throw Object.assign(new Error('The schedule changed while you were editing it. Reload and try again.'), { status: 409 });
    } catch (error) {
      await CourseOffering.updateOne({ _id: targetOffering._id }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': slotId, 'slot.assignedStudentCount': { $gt: 0 } }] });
      throw error;
    }
    if (schedule.status !== 'processed') await CourseOffering.updateOne({ _id: oldOfferingId }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': oldSlotId, 'slot.assignedStudentCount': { $gt: 0 } }] });
    res.json({ message: 'Assigned slot changed', status: 'draft' });
  } catch (error) { if (error.status) return res.status(error.status).json({ message: error.message }); res.status(500).json({ message: 'Unable to change the assigned slot' }); }
};

exports.removeAssignedSlot = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId, courseId, componentType } = req.body || {};
    if (![termId, courseId].every(mongoose.isValidObjectId) || !['lecture', 'tutorial', 'lab'].includes(componentType)) return res.status(400).json({ message: 'termId, courseId and valid componentType are required' });
    const schedule = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: { $in: ['draft', 'readyForStudentReview', 'processed'] } }).sort({ updatedAt: -1 });
    if (!schedule) return res.status(404).json({ message: 'Editable advising schedule not found' });
    let matchIndex = -1;
    for (let i = 0; i < schedule.entries.length; i += 1) {
      const entry = schedule.entries[i]; const offering = await CourseOffering.findById(entry.offering); const slot = offering?.slots.id(entry.slot);
      if (String(entry.course) === String(courseId) && slot?.type === componentType) { matchIndex = i; break; }
    }
    if (matchIndex < 0) return res.status(404).json({ message: 'The course component is not assigned in this schedule' });
    const removed = schedule.entries[matchIndex];
    const update = await StudentSchedule.updateOne({ _id: schedule._id, status: { $in: ['draft', 'readyForStudentReview', 'processed'] }, entries: { $elemMatch: { course: removed.course, offering: removed.offering, slot: removed.slot } } }, { $pull: { entries: { course: removed.course, offering: removed.offering, slot: removed.slot } }, $set: { status: 'draft' }, $unset: { reviewedAt: 1, reviewedBy: 1 } });
    if (!update.modifiedCount) return res.status(409).json({ message: 'The schedule changed while you were editing it. Reload and try again.' });
    if (schedule.status !== 'processed') await CourseOffering.updateOne({ _id: removed.offering }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': removed.slot, 'slot.assignedStudentCount': { $gt: 0 } }] });
    res.json({ message: 'Assigned slot removed', status: 'draft' });
  } catch { res.status(500).json({ message: 'Unable to remove the assigned slot' }); }
};
