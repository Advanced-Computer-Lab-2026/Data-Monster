const Course = require('../models/Course');
const AcademicTerm = require('../models/AcademicTerm');
const CourseOffering = require('../models/CourseOffering');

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

  const offering = await CourseOffering.create({
    course: course._id,
    term: term._id,
    instructors: Array.isArray(instructors) ? instructors.map((value) => String(value).trim()).filter(Boolean) : [],
    eligibleMajors: Array.isArray(eligibleMajors) ? eligibleMajors.map((value) => String(value).trim().toUpperCase()).filter(Boolean) : [],
    eligibleSemesters: Array.isArray(eligibleSemesters) ? eligibleSemesters.map(Number) : [],
    published,
    slots: slots.map((slot) => ({ ...slot, assignedStudentCount: 0 }))
  });
  await offering.populate([{ path: 'course', select: 'code name creditHours category faculty major' }, { path: 'term', select: 'name academicYear season' }]);
  res.status(201).json({ offering });
});
