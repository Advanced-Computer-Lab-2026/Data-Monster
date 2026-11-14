const mongoose = require('mongoose');
const AcademicTerm = require('../models/AcademicTerm');
const Course = require('../models/Course');
const CourseOffering = require('../models/CourseOffering');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const StudentSchedule = require('../models/StudentSchedule');
const User = require('../models/User');
const { notifyUser } = require('../services/notifications');
const { validateDailyPeriodLimit } = require('../utils/schedulePeriods');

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

// Moves one assigned course component to another slot of the same course (used by Req 41 approvals too).
// Returns { status, body } instead of writing the response so callers can reuse it.
async function moveAssignedSlot(student, { termId, courseId, componentType, slotId }) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
  const schedule = await StudentSchedule.findOne({ student: student._id, term: termId, scheduleType: 'advising', status: { $in: ['draft', 'readyForStudentReview', 'processed'] } }).sort({ updatedAt: -1 }).session(session);
  if (!schedule) return { status: 404, body: { message: 'Editable advising schedule not found' } };
  const sameCourseComponent = [];
  for (let i = 0; i < schedule.entries.length; i += 1) {
    const entry = schedule.entries[i];
    const offering = await CourseOffering.findById(entry.offering).populate('course', 'code').session(session);
    const slot = offering?.slots.id(entry.slot);
    if (String(entry.course) === String(courseId) && slot?.type === componentType) sameCourseComponent.push(i);
  }
  if (!sameCourseComponent.length) return { status: 404, body: { message: 'The course component is not assigned in this schedule' } };
  const entryIndex = sameCourseComponent[0];
  const current = schedule.entries[entryIndex];
  const currentOffering = await CourseOffering.findById(current.offering).populate('course', 'code').session(session);
  const currentSlot = currentOffering?.slots.id(current.slot);
  const targetOffering = await CourseOffering.findOne({ course: courseId, term: termId, published: true }).session(session);
  const targetSlot = targetOffering?.slots.id(slotId);
  if (!currentSlot || !targetSlot || targetSlot.type !== componentType) return { status: 400, body: { message: 'Choose an available slot for the same course component' } };
  if (String(current.offering) === String(targetOffering._id) && String(current.slot) === String(slotId)) return { status: 200, body: { message: 'This slot is already assigned' } };
  for (let i = 0; i < schedule.entries.length; i += 1) {
    if (i === entryIndex) continue;
    const entry = schedule.entries[i];
    const offering = await CourseOffering.findById(entry.offering).session(session);
    const slot = offering?.slots.id(entry.slot);
    if (slot && overlap(slot, targetSlot)) return { status: 409, body: { message: 'The selected slot overlaps another assigned class' } };
  }
  const proposedEntries = schedule.entries.map((entry, index) => index === entryIndex
    ? { ...entry.toObject(), offering: targetOffering._id, slot: targetSlot._id }
    : entry);
  await validateDailyPeriodLimit(proposedEntries);
  const reserve = await CourseOffering.updateOne({ _id: targetOffering._id, slots: { $elemMatch: { _id: slotId, assignedStudentCount: { $lt: targetSlot.maximumCapacity } } }, published: true }, { $inc: { 'slots.$[slot].assignedStudentCount': 1 } }, { arrayFilters: [{ 'slot._id': slotId, 'slot.assignedStudentCount': { $lt: targetSlot.maximumCapacity } }], session });
  if (!reserve.modifiedCount) return { status: 409, body: { message: 'The selected slot has no remaining capacity' } };
  const oldOfferingId = current.offering; const oldSlotId = current.slot;
  let updated;
  try {
    updated = await StudentSchedule.updateOne({ _id: schedule._id, status: { $in: ['draft', 'readyForStudentReview', 'processed'] }, entries: { $elemMatch: { course: courseId, offering: oldOfferingId, slot: oldSlotId } } }, { $set: { 'entries.$.offering': targetOffering._id, 'entries.$.slot': targetSlot._id, status: 'draft' }, $unset: { reviewedAt: 1, reviewedBy: 1 } }, { session });
    if (!updated.modifiedCount) throw Object.assign(new Error('The schedule changed while you were editing it. Reload and try again.'), { status: 409 });
  } catch (error) {
    throw error;
  }
  await CourseOffering.updateOne({ _id: oldOfferingId }, { $inc: { 'slots.$[slot].assignedStudentCount': -1 } }, { arrayFilters: [{ 'slot._id': oldSlotId, 'slot.assignedStudentCount': { $gt: 0 } }], session });
  return { status: 200, body: { message: 'Assigned slot changed', status: 'draft' }, offeringId: targetOffering._id, slotId: targetSlot._id };
    });
  } finally { await session.endSession(); }
}

exports.changeAssignedSlot = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const { termId, courseId, componentType, slotId } = req.body || {};
    if (![termId, courseId, slotId].every(mongoose.isValidObjectId) || !['lecture', 'tutorial', 'lab'].includes(componentType)) return res.status(400).json({ message: 'termId, courseId, slotId and valid componentType are required' });
    const result = await moveAssignedSlot(student, { termId, courseId, componentType, slotId });
    res.status(result.status).json(result.body);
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

// ---------------------------------------------------------------------------
// Req 41 / 42: an advising student's slot-change requests (submitted under Req 40).
// ---------------------------------------------------------------------------
const SLOT_CHANGE_LABELS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const describeSlot = (slot) => slot ? { id: slot._id, type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room } : null;

async function describeSlotChangeRequests(schedules) {
  const offeringIds = new Set();
  schedules.forEach((schedule) => (schedule.slotChangeRequests || []).forEach((request) => {
    if (request.offering) offeringIds.add(String(request.offering));
    if (request.replacementOffering) offeringIds.add(String(request.replacementOffering));
  }));
  const offerings = await CourseOffering.find({ _id: { $in: [...offeringIds] } }).populate('course', 'code name').lean();
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const findSlot = (offeringId, slotId) => (offeringById.get(String(offeringId))?.slots || []).find((slot) => String(slot._id) === String(slotId));
  const rows = [];
  for (const schedule of schedules) {
    for (const request of schedule.slotChangeRequests || []) {
      const offering = offeringById.get(String(request.offering));
      rows.push({
        id: request._id,
        scheduleId: schedule._id,
        term: schedule.term ? { id: schedule.term._id, name: schedule.term.name } : null,
        course: { id: request.course, code: offering?.course?.code || '', name: offering?.course?.name || '' },
        componentType: request.componentType,
        currentSlot: describeSlot(findSlot(request.offering, request.slot)),
        preferenceNote: request.preferenceNote || '',
        status: request.status,
        statusLabel: SLOT_CHANGE_LABELS[request.status] || request.status,
        requestedAt: request.requestedAt || request.createdAt,
        response: request.respondedAt ? { note: request.responseNote || '', by: request.respondedBy?.name || null, email: request.respondedBy?.email || null, role: request.respondedBy?.role || null, at: request.respondedAt } : null,
        replacementSlot: request.status === 'approved' && request.replacementSlot ? describeSlot(findSlot(request.replacementOffering, request.replacementSlot)) : null,
        withdrawnAt: request.withdrawnAt || null,
        canWithdraw: request.status === 'pending'
      });
    }
  }
  return rows.sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));
}

// Req 41: the student's own slot-change requests with status and the Advisor or Coordinator response.
exports.listMySlotChangeRequests = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    const schedules = await StudentSchedule.find({ student: student._id, scheduleType: 'advising', 'slotChangeRequests.0': { $exists: true } }).populate('term', 'name').lean();
    const requests = await describeSlotChangeRequests(schedules);
    res.json({ count: requests.length, requests });
  } catch (error) {
    console.error('Unable to load slot-change requests:', error.message);
    res.status(500).json({ message: 'Unable to load slot-change requests' });
  }
};

// Req 42: the student withdraws a Pending slot-change request. Approved, rejected or withdrawn requests cannot be withdrawn.
exports.withdrawMySlotChangeRequest = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const student = await getStudent(req, res); if (!student) return;
    const schedule = await StudentSchedule.findOne({ student: student._id, scheduleType: 'advising', 'slotChangeRequests._id': req.params.requestId }).select('slotChangeRequests').lean();
    const request = schedule?.slotChangeRequests.find((item) => String(item._id) === String(req.params.requestId));
    if (!request) return res.status(404).json({ message: 'Slot-change request not found' });
    if (request.status !== 'pending') return res.status(409).json({ message: `Only a Pending request can be withdrawn. This request is already ${SLOT_CHANGE_LABELS[request.status] || request.status}.`, status: request.status });
    // Conditional update so a response recorded at the same moment cannot be overwritten.
    const updated = await StudentSchedule.updateOne(
      { _id: schedule._id, slotChangeRequests: { $elemMatch: { _id: request._id, status: 'pending' } } },
      { $set: { 'slotChangeRequests.$.status': 'withdrawn', 'slotChangeRequests.$.withdrawnAt': new Date() } }
    );
    if (!updated.modifiedCount) return res.status(409).json({ message: 'This request was answered before it could be withdrawn' });
    if (student.assignedAdvisorEmail) {
      const advisor = await User.findOne({ email: student.assignedAdvisorEmail, role: 'advisor', isActive: true }).select('_id').lean();
      await notifyUser(advisor, 'Slot-change request withdrawn', `${student.fullName} (${student.studentId}) withdrew a ${request.componentType} slot-change request.`);
    }
    const fresh = await StudentSchedule.find({ _id: schedule._id }).populate('term', 'name').lean();
    const rows = await describeSlotChangeRequests(fresh);
    res.json({ message: 'Slot-change request withdrawn', request: rows.find((row) => String(row.id) === String(request._id)) });
  } catch (error) {
    console.error('Unable to withdraw slot-change request:', error.message);
    res.status(500).json({ message: 'Unable to withdraw the slot-change request' });
  }
};

// Req 41 (response side): the assigned Advisor or a Coordinator approves or rejects a Pending slot-change request with a note.
// Approval may name a replacement slot of the same course component; the schedule is then moved to it (and returns to draft).
exports.listStudentSlotChangeRequests = async (req, res) => {
  try {
    const student = await getStudent(req, res); if (!student) return;
    if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You may view slot-change requests only for your assigned advising students' });
    const schedules = await StudentSchedule.find({ student: student._id, scheduleType: 'advising', 'slotChangeRequests.0': { $exists: true } }).populate('term', 'name').lean();
    const requests = await describeSlotChangeRequests(schedules);
    res.json({ count: requests.length, requests });
  } catch { res.status(500).json({ message: 'Unable to load slot-change requests' }); }
};

// Req 46: compare the current component slot with alternatives, live capacity,
// and conflicts against the student's other assigned schedule entries.
exports.getSlotChangeAlternatives = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const student = await getStudent(req, res); if (!student) return;
    if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You may compare slots only for your assigned advising students' });
    const schedule = await StudentSchedule.findOne({ student: student._id, scheduleType: 'advising', 'slotChangeRequests._id': req.params.requestId })
      .populate('term', 'name academicYear season')
      .populate('entries.course', 'code name')
      .populate('entries.offering', 'slots')
      .lean();
    const request = schedule?.slotChangeRequests.find((item) => String(item._id) === String(req.params.requestId));
    if (!schedule || !request) return res.status(404).json({ message: 'Slot-change request not found' });
    const [course, currentOffering, targetOffering] = await Promise.all([
      Course.findById(request.course).select('code name').lean(),
      CourseOffering.findById(request.offering).lean(),
      CourseOffering.findOne({ course: request.course, term: schedule.term?._id || schedule.term, published: true }).lean()
    ]);
    if (!targetOffering) return res.status(404).json({ message: 'No published offering exists for this course and term' });
    const current = currentOffering?.slots?.find((slot) => String(slot._id) === String(request.slot)) || null;
    const asSlot = (slot) => ({ id: slot._id, type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room, remainingSeats: Math.max(0, Number(slot.maximumCapacity || 0) - Number(slot.assignedStudentCount || 0)) });
    const clashesFor = (candidate) => (schedule.entries || []).flatMap((entry) => {
      if (String(entry.course?._id || entry.course) === String(request.course) && String(entry.slot) === String(request.slot)) return [];
      const slot = entry.offering?.slots?.find((item) => String(item._id) === String(entry.slot));
      if (!slot || !overlap(slot, candidate)) return [];
      return [{ courseCode: entry.course?.code || 'Course', courseName: entry.course?.name || '', groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime }];
    });
    const alternatives = (targetOffering.slots || []).filter((slot) => slot.type === request.componentType && String(slot._id) !== String(request.slot)).map((slot) => {
      const remainingSeats = Math.max(0, Number(slot.maximumCapacity || 0) - Number(slot.assignedStudentCount || 0));
      const clashes = clashesFor(slot);
      return { ...asSlot(slot), clashes, available: remainingSeats > 0 && clashes.length === 0 };
    });
    res.json({
      student: { id: student._id, fullName: student.fullName, studentId: student.studentId },
      term: schedule.term ? { id: schedule.term._id, name: schedule.term.name, academicYear: schedule.term.academicYear, season: schedule.term.season } : null,
      course: course ? { id: course._id, code: course.code, name: course.name } : null,
      componentType: request.componentType,
      currentSlot: current ? asSlot(current) : null,
      alternatives
    });
  } catch (error) {
    console.error('Unable to compare slot alternatives:', error.message);
    res.status(500).json({ message: 'Unable to compare slot alternatives' });
  }
};

// Req 44 / 45: staff listing across advising schedules, with authorization and
// filters applied before pagination so page counts reflect the selected criteria.
exports.listStaffSlotChangeRequests = async (req, res) => {
  const { search = '', status = '', advisorEmail = '', courseId = '', from = '', to = '', page = '1', pageSize = '20' } = req.query;
  const statuses = { Pending: 'pending', Approved: 'approved', Rejected: 'rejected', Withdrawn: 'withdrawn', pending: 'pending', approved: 'approved', rejected: 'rejected', withdrawn: 'withdrawn' };
  if (status && !statuses[status]) return res.status(400).json({ message: 'Invalid request status' });
  if (courseId && !mongoose.isValidObjectId(courseId)) return res.status(400).json({ message: 'Invalid course' });
  const pageNumber = Math.max(1, Math.min(100000, Number.parseInt(page, 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(pageSize, 10) || 20));
  const parseDate = (value, end = false) => {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
    const date = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? false : date;
  };
  const fromDate = parseDate(from); const toDate = parseDate(to, true);
  if (fromDate === false || toDate === false || (fromDate && toDate && fromDate > toDate)) return res.status(400).json({ message: 'Provide a valid submission date range' });
  try {
    const studentQuery = { role: 'advisingStudent' };
    const selectedAdvisorEmail = (advisorEmail || (req.user.role === 'advisor' ? req.user.email : '')).trim().toLowerCase();
    if (selectedAdvisorEmail) {
      const selectedAdvisor = await User.findOne({ role: 'advisor', email: selectedAdvisorEmail }).select('_id').lean();
      if (!selectedAdvisor) return res.status(400).json({ message: 'Select a valid advisor' });
      studentQuery.assignedAdvisorEmail = selectedAdvisorEmail;
    }
    const students = await User.find(studentQuery).select('_id fullName studentId assignedAdvisorEmail').lean();
    const studentById = new Map(students.map((student) => [String(student._id), student]));
    const schedules = students.length ? await StudentSchedule.find({ student: { $in: students.map((student) => student._id) }, scheduleType: 'advising', 'slotChangeRequests.0': { $exists: true } }).populate('term', 'name').lean() : [];
    let requests = await describeSlotChangeRequests(schedules);
    const query = String(search).trim().toLocaleLowerCase();
    const scheduleStudent = new Map(schedules.map((schedule) => [String(schedule._id), studentById.get(String(schedule.student)) || null]));
    requests = requests.map((request) => ({ ...request, student: scheduleStudent.get(String(request.scheduleId)) || null }));
    const courses = await Course.find({}).select('code name').sort({ code: 1 }).lean();
    const courseOptions = courses.map(({ _id, code, name }) => ({ id: _id, code, name }));
    requests = requests.filter((request) => {
      const requestedAt = new Date(request.requestedAt);
      return (!statuses[status] || request.status === statuses[status])
        && (!courseId || request.course.id && String(request.course.id) === String(courseId))
        && (!fromDate || requestedAt >= fromDate) && (!toDate || requestedAt <= toDate)
        && (!query || [request.student?.studentId, request.student?.fullName, request.course?.code].some((value) => String(value || '').toLocaleLowerCase().includes(query)));
    });
    requests.sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));
    const total = requests.length;
    const advisors = await User.find({ role: 'advisor', isActive: true }).select('fullName email').sort({ fullName: 1 }).lean();
    res.json({ count: total, page: pageNumber, pageSize: limit, totalPages: Math.ceil(total / limit), requests: requests.slice((pageNumber - 1) * limit, pageNumber * limit), advisors: advisors.map(({ _id, fullName, email }) => ({ id: _id, fullName, email })), courses: courseOptions });
  } catch (error) {
    console.error('Unable to search slot-change requests:', error.message);
    res.status(500).json({ message: 'Unable to load slot-change requests' });
  }
};

exports.decideSlotChangeRequest = async (req, res) => {
  const { decision, note, replacementSlotId } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (note !== undefined && note !== null && typeof note !== 'string') return res.status(400).json({ message: 'note must be a string' });
  const responseNote = typeof note === 'string' ? note.trim() : '';
  if (responseNote.length > 1000) return res.status(400).json({ message: 'The response note must be 1000 characters or fewer' });
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  if (replacementSlotId && !mongoose.isValidObjectId(replacementSlotId)) return res.status(400).json({ message: 'replacementSlotId must be a valid slot ID' });
  if (decision === 'approved' && !replacementSlotId) return res.status(400).json({ message: 'Choose an exact replacement slot before approving this request' });
  if (decision === 'rejected' && replacementSlotId) return res.status(400).json({ message: 'A replacement slot can only be given when approving' });
  try {
    const student = await getStudent(req, res); if (!student) return;
    if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You may answer slot-change requests only for your assigned advising students' });
    const schedule = await StudentSchedule.findOne({ student: student._id, scheduleType: 'advising', 'slotChangeRequests._id': req.params.requestId }).lean();
    const request = schedule?.slotChangeRequests.find((item) => String(item._id) === String(req.params.requestId));
    if (!request) return res.status(404).json({ message: 'Slot-change request not found' });
    if (request.status !== 'pending') return res.status(409).json({ message: `This request is already ${SLOT_CHANGE_LABELS[request.status] || request.status} and cannot be answered again`, status: request.status });

    let replacement = null;
    if (decision === 'approved' && replacementSlotId) {
      const moved = await moveAssignedSlot(student, { termId: schedule.term, courseId: request.course, componentType: request.componentType, slotId: replacementSlotId });
      if (moved.status !== 200 || !moved.offeringId) return res.status(moved.status === 200 ? 409 : moved.status).json({ message: moved.status === 200 ? 'The replacement slot is already the assigned slot' : moved.body.message });
      replacement = { offering: moved.offeringId, slot: moved.slotId };
    }
    const set = {
      'slotChangeRequests.$.status': decision,
      'slotChangeRequests.$.responseNote': responseNote,
      'slotChangeRequests.$.respondedBy': { name: req.user.fullName, email: req.user.email, role: req.user.role },
      'slotChangeRequests.$.respondedAt': new Date()
    };
    if (replacement) { set['slotChangeRequests.$.replacementOffering'] = replacement.offering; set['slotChangeRequests.$.replacementSlot'] = replacement.slot; }
    const updated = await StudentSchedule.updateOne({ _id: schedule._id, slotChangeRequests: { $elemMatch: { _id: request._id, status: 'pending' } } }, { $set: set });
    if (!updated.modifiedCount) return res.status(409).json({ message: 'This request was withdrawn or answered before your response was saved' });
    await notifyUser(student, `Slot-change request ${decision}`, `Your ${request.componentType} slot-change request was ${decision}${replacement ? ' and your schedule was moved to the approved replacement slot' : ''}. Note: ${responseNote}`);
    const fresh = await StudentSchedule.find({ _id: schedule._id }).populate('term', 'name').lean();
    const rows = await describeSlotChangeRequests(fresh);
    res.json({ message: `Slot-change request ${decision}${replacement ? '. The schedule now uses the replacement slot and is back in draft for review.' : ''}`, request: rows.find((row) => String(row.id) === String(request._id)) });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Unable to answer slot-change request:', error.message);
    res.status(500).json({ message: 'Unable to answer the slot-change request' });
  }
};
