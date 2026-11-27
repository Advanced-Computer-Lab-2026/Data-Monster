const Course = require('../models/Course');
const AcademicTerm = require('../models/AcademicTerm');
const CourseOffering = require('../models/CourseOffering');
const { ROOM_CODE_FORMAT, normalizeRoomCode } = require('../utils/roomCode');
const ALLOWED_PERIODS = new Set(['08:15-09:45', '10:00-11:30', '11:45-13:15', '13:45-15:15', '15:45-17:15']);

const overlaps = (left, right) => left.day === right.day
  && left.startTime < right.endTime
  && right.startTime < left.endTime;

function findInternalTimetableConflict(slots, instructors) {
  for (let index = 0; index < slots.length; index += 1) {
    for (const other of slots.slice(index + 1)) {
      if (!overlaps(slots[index], other)) continue;
      const sameRoom = String(slots[index].room || '').trim().toLowerCase() === String(other.room || '').trim().toLowerCase();
      if (sameRoom || (instructors || []).length > 0) {
        return 'This change conflicts with another group in the same offering';
      }
    }
  }
  return null;
}

async function findTimetableConflict(termId, offeringId, candidateSlots, instructors) {
  const existing = await CourseOffering.find({ term: termId, ...(offeringId ? { _id: { $ne: offeringId } } : {}) })
    .select('instructors slots').lean();
  for (const candidate of candidateSlots) {
    for (const offering of existing) {
      const sharedInstructor = (instructors || []).some((name) => offering.instructors
        .some((other) => other.trim().toLowerCase() === name.trim().toLowerCase()));
      for (const slot of offering.slots) {
        const sameRoom = String(candidate.room || '').trim().toLowerCase() === String(slot.room || '').trim().toLowerCase();
        if (sameRoom && !String(candidate.room || '').trim()) continue;
        if (overlaps(candidate, slot) && (sameRoom || sharedInstructor)) {
          return `This change conflicts with ${sameRoom ? 'another group using the same room' : 'an instructor assigned to another group'}`;
        }
      }
    }
  }
  return null;
}

const asyncHandler = (handler) => (req, res) => handler(req, res).catch((error) => {
  if (error.code === 11000) return res.status(409).json({ message: 'This course already has an offering in the selected term' });
  if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
  console.error('Course offering request failed:', error.message);
  return res.status(500).json({ message: 'Unable to process course offering request' });
});

exports.listOfferings = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.termId) filter.term = req.query.termId;
  const storedOfferings = await CourseOffering.find(filter)
    .populate('course', 'code name creditHours category faculty major recommendedSemester offeringSeasons prerequisiteCodes')
    .populate('term', 'name academicYear season')
    .sort({ 'course.code': 1 })
    .lean({ virtuals: true });
  const offerings = storedOfferings.map((offering) => ({
    ...offering,
    slots: offering.slots.map((slot) => ({
      ...slot,
      remainingCapacity: Math.max(0, Number(slot.maximumCapacity) - Number(slot.assignedStudentCount || 0))
    }))
  }));
  res.json({ count: offerings.length, offerings });
});

exports.createOffering = asyncHandler(async (req, res) => {
  const { courseId, termId, instructors = [], eligibleMajors = [], eligibleSemesters = [], published = false, slots } = req.body;
  if (!courseId || !termId) return res.status(400).json({ message: 'Select a catalogue course and academic term' });
  if (!Array.isArray(slots) || slots.length === 0) return res.status(400).json({ message: 'Add at least one lecture, tutorial or lab slot' });
  const normalizedSlots = slots.map((slot) => ({ ...slot, room: normalizeRoomCode(slot?.room) }));
  if (normalizedSlots.some((slot) => !ALLOWED_PERIODS.has(`${slot.startTime}-${slot.endTime}`))) return res.status(400).json({ message: 'Choose one of the five approved schedule periods.' });
  const invalidRoomIndex = normalizedSlots.findIndex((slot) => !slot.room);
  if (invalidRoomIndex !== -1) return res.status(400).json({ message: `Slot ${invalidRoomIndex + 1}: ${ROOM_CODE_FORMAT}` });
  if (typeof published !== 'boolean') return res.status(400).json({ message: 'Publication status must be draft or published' });
  if (!Array.isArray(eligibleSemesters) || eligibleSemesters.some((semester) => !Number.isInteger(Number(semester)) || Number(semester) < 1 || Number(semester) > 10)) {
    return res.status(400).json({ message: 'Eligible semesters must be whole numbers from 1 to 10' });
  }

  const [course, term] = await Promise.all([Course.findById(courseId), AcademicTerm.findById(termId)]);
  if (!course) return res.status(404).json({ message: 'The selected course is not in the catalogue' });
  if (!term) return res.status(404).json({ message: 'The selected academic term was not found' });
  if (course.offeringSeasons?.length && !course.offeringSeasons.includes(term.season)) {
    return res.status(400).json({ message: `${course.code} is not listed as offered in the ${term.season} season` });
  }

  const instructorsClean = Array.isArray(instructors) ? instructors.map((value) => String(value).trim()).filter(Boolean) : [];
  const internalConflict = findInternalTimetableConflict(normalizedSlots, instructorsClean);
  if (internalConflict) return res.status(409).json({ message: internalConflict });
  const conflict = await findTimetableConflict(term._id, null, normalizedSlots, instructorsClean);
  if (conflict) return res.status(409).json({ message: conflict });

  const offering = await CourseOffering.create({
    course: course._id,
    term: term._id,
    instructors: instructorsClean,
    eligibleMajors: Array.isArray(eligibleMajors) ? eligibleMajors.map((value) => String(value).trim().toUpperCase()).filter(Boolean) : [],
    eligibleSemesters: Array.isArray(eligibleSemesters) ? eligibleSemesters.map(Number) : [],
    published,
    slots: normalizedSlots.map((slot) => ({ ...slot, assignedStudentCount: 0 }))
  });
  await offering.populate([{ path: 'course', select: 'code name creditHours category faculty major' }, { path: 'term', select: 'name academicYear season' }]);
  res.status(201).json({ offering });
});

// Req 24: copy a previous term's offering structure as unpublished drafts.
exports.duplicateOfferings = asyncHandler(async (req, res) => {
  const { sourceTermId, targetTermId } = req.body;
  if (!sourceTermId || !targetTermId) {
    return res.status(400).json({ message: 'Select a source term and target term' });
  }
  const target = await AcademicTerm.findById(targetTermId);
  if (!target) return res.status(404).json({ message: 'Target academic term was not found' });
  const source = await AcademicTerm.findById(sourceTermId);
  if (!source) return res.status(404).json({ message: 'Source academic term was not found' });
  if (new Date(source.termStart) >= new Date(target.termStart)) {
    return res.status(400).json({ message: 'Choose a source term that starts before the target academic term' });
  }
  const [sourceOfferings, existing] = await Promise.all([
    CourseOffering.find({ term: source._id }).populate('course', 'code offeringSeasons').lean(),
    CourseOffering.find({ term: target._id }).select('course instructors slots').populate('course', 'code').lean()
  ]);
  const existingCodes = new Set(existing.map((item) => item.course?.code).filter(Boolean));
  const created = [];
  const skipped = [];
  const conflicts = [];
  const targetBusy = [...existing];
  for (const original of sourceOfferings) {
    const code = original.course?.code;
    if (!code) { skipped.push({ offeringId: original._id, reason: 'Course record is missing' }); continue; }
    if (existingCodes.has(code)) { skipped.push({ courseCode: code, reason: 'An offering already exists in the target term' }); continue; }
    if (original.course.offeringSeasons?.length && !original.course.offeringSeasons.includes(target.season)) {
      skipped.push({ courseCode: code, reason: `Course is not offered in the ${target.season} season` });
      continue;
    }
    const slots = (original.slots || []).map((slot) => ({
      type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime,
      endTime: slot.endTime, room: slot.room, maximumCapacity: slot.maximumCapacity, assignedStudentCount: 0
    }));
    const issues = [];
    for (let index = 0; index < slots.length; index += 1) {
      for (const otherSlot of slots.slice(index + 1)) {
        if (overlaps(slots[index], otherSlot)) issues.push({ courseCode: code, conflictingCourseCode: code, day: slots[index].day, startTime: slots[index].startTime, endTime: slots[index].endTime, conflict: String(slots[index].room || '').trim() && String(slots[index].room || '').trim().toLowerCase() === String(otherSlot.room || '').trim().toLowerCase() ? 'room' : 'instructor', withinOffering: true });
      }
    }
    for (const slot of slots) {
      for (const other of targetBusy) {
        const sharedInstructor = (original.instructors || []).some((name) => (other.instructors || []).some((otherName) => otherName.trim().toLowerCase() === name.trim().toLowerCase()));
        for (const otherSlot of other.slots || []) {
          if (!overlaps(slot, otherSlot)) continue;
          const room = String(slot.room || '').trim().toLowerCase();
          const sameRoom = Boolean(room) && room === String(otherSlot.room || '').trim().toLowerCase();
          if (sameRoom || sharedInstructor) issues.push({ courseCode: code, conflictingCourseCode: other.course?.code, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, conflict: sameRoom ? 'room' : 'instructor' });
        }
      }
    }
    const copy = await CourseOffering.create({ course: original.course._id, term: target._id, instructors: original.instructors || [], eligibleMajors: original.eligibleMajors || [], eligibleSemesters: original.eligibleSemesters || [], published: false, slots });
    created.push(copy);
    existingCodes.add(code);
    targetBusy.push({ ...copy.toObject(), course: original.course });
    conflicts.push(...issues);
  }
  res.status(201).json({ message: 'Offerings copied as unpublished drafts', sourceTerm: { academicYear: source.academicYear, season: source.season }, targetTerm: { id: target._id, name: target.name, academicYear: target.academicYear, season: target.season }, createdCount: created.length, skippedCount: skipped.length, conflictCount: conflicts.length, created: created.map((item) => item._id), skipped, conflicts });
});

exports.updateOffering = asyncHandler(async (req, res) => {
  const offering = await CourseOffering.findById(req.params.offeringId);
  if (!offering) return res.status(404).json({ message: 'Course offering was not found' });
  const allowed = ['instructors', 'eligibleMajors', 'eligibleSemesters', 'published'];
  if (Object.keys(req.body).some((key) => !allowed.includes(key)) || !Object.keys(req.body).length) {
    return res.status(400).json({ message: 'Update instructors, eligible groups, or publication status' });
  }
  if (req.body.published !== undefined) {
    if (typeof req.body.published !== 'boolean') return res.status(400).json({ message: 'Publication status must be true or false' });
    if (!req.body.published && offering.published && offering.slots.some((slot) => slot.assignedStudentCount > 0)) {
      return res.status(409).json({ message: 'This offering cannot be unpublished while students are assigned to its groups' });
    }
    offering.published = req.body.published;
  }
  if (req.body.instructors !== undefined) {
    if (!Array.isArray(req.body.instructors)) return res.status(400).json({ message: 'Instructors must be a list' });
    const instructors = req.body.instructors.map((value) => String(value).trim()).filter(Boolean);
    const internalConflict = findInternalTimetableConflict(offering.slots, instructors);
    if (internalConflict) return res.status(409).json({ message: internalConflict });
    const conflict = await findTimetableConflict(offering.term, offering._id, offering.slots, instructors);
    if (conflict) return res.status(409).json({ message: conflict });
    offering.instructors = instructors;
  }
  if (req.body.eligibleMajors !== undefined) {
    if (!Array.isArray(req.body.eligibleMajors)) return res.status(400).json({ message: 'Eligible majors must be a list' });
    offering.eligibleMajors = req.body.eligibleMajors.map((value) => String(value).trim().toUpperCase()).filter(Boolean);
  }
  if (req.body.eligibleSemesters !== undefined) {
    if (!Array.isArray(req.body.eligibleSemesters) || req.body.eligibleSemesters.some((value) => !Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 10)) {
      return res.status(400).json({ message: 'Eligible semesters must be whole numbers from 1 to 10' });
    }
    offering.eligibleSemesters = req.body.eligibleSemesters.map(Number);
  }
  await offering.save();
  res.json({ offering });
});

exports.deleteOffering = asyncHandler(async (req, res) => {
  const offering = await CourseOffering.findById(req.params.offeringId);
  if (!offering) return res.status(404).json({ message: 'Course offering was not found' });
  if (offering.slots.some((slot) => slot.assignedStudentCount > 0)) {
    return res.status(409).json({ message: 'Move or remove student assignments before deleting this offering' });
  }
  await offering.deleteOne();
  res.json({ message: 'Course offering deleted' });
});

exports.updateSlot = asyncHandler(async (req, res) => {
  const offering = await CourseOffering.findById(req.params.offeringId);
  if (!offering) return res.status(404).json({ message: 'Course offering was not found' });
  const slot = offering.slots.id(req.params.slotId);
  if (!slot) return res.status(404).json({ message: 'Teaching group was not found' });
  const allowed = ['type', 'groupNumber', 'day', 'startTime', 'endTime', 'room', 'maximumCapacity'];
  if (Object.keys(req.body).some((key) => !allowed.includes(key)) || !Object.keys(req.body).length) {
    return res.status(400).json({ message: 'Provide valid teaching group details to update' });
  }
  const update = { ...req.body };
  if (update.room !== undefined) {
    update.room = normalizeRoomCode(update.room);
    if (!update.room) return res.status(400).json({ message: ROOM_CODE_FORMAT });
  }
  const candidate = { ...slot.toObject(), ...update };
  if (!ALLOWED_PERIODS.has(`${candidate.startTime}-${candidate.endTime}`)) return res.status(400).json({ message: 'Choose one of the five approved schedule periods.' });
  if (Number(candidate.maximumCapacity) < slot.assignedStudentCount) {
    return res.status(400).json({ message: 'Maximum capacity cannot be lower than assigned students' });
  }
  const conflict = await findTimetableConflict(offering.term, offering._id, [candidate], offering.instructors);
  if (conflict) return res.status(409).json({ message: conflict });
  const internalConflict = findInternalTimetableConflict(
    offering.slots.map((item) => item._id.toString() === slot._id.toString() ? candidate : item.toObject()),
    offering.instructors
  );
  if (internalConflict) return res.status(409).json({ message: internalConflict });
  Object.assign(slot, update);
  await offering.save();
  res.json({ offering });
});

exports.deleteSlot = asyncHandler(async (req, res) => {
  const offering = await CourseOffering.findById(req.params.offeringId);
  if (!offering) return res.status(404).json({ message: 'Course offering was not found' });
  const slot = offering.slots.id(req.params.slotId);
  if (!slot) return res.status(404).json({ message: 'Teaching group was not found' });
  if (slot.assignedStudentCount > 0) return res.status(409).json({ message: 'Move or remove student assignments before deleting this group' });
  if (offering.slots.length === 1) return res.status(409).json({ message: 'An offering must retain at least one teaching group; delete the whole offering instead' });
  slot.deleteOne();
  await offering.save();
  res.json({ offering });
});
