const Course = require('../models/Course');
const AcademicTerm = require('../models/AcademicTerm');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const mongoose = require('mongoose');
const { requirements } = require('../data/curriculum');
const User = require('../models/User');

const seasons = ['Winter', 'Spring', 'Summer'];
const courseTypes = ['core', 'elective', 'huma'];

exports.updateUserAccountStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const { isActive } = req.body;

    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean' });
    }

    if (req.user._id.toString() === userId && !isActive) {
      return res.status(400).json({ message: 'You cannot deactivate your own account' });
    }

    const user = await User.findOneAndUpdate(
      { _id: userId, role: { $in: ['normalStudent', 'advisingStudent'] } },
      { $set: { isActive } },
      { new: true, runValidators: true }
    )
      .select('fullName email role isActive studentId studentType academicStanding workflowStatus updatedAt')
      .lean();

    if (!user) return res.status(404).json({ message: 'Student account not found' });

    res.status(200).json({
      message: `User account ${isActive ? 'activated' : 'deactivated'} successfully`,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        studentId: user.studentId,
        studentType: user.studentType,
        academicStanding: user.academicStanding,
        workflowStatus: user.workflowStatus,
        accountStatus: user.isActive ? 'Active' : 'Inactive',
        updatedAt: user.updatedAt
      }
    });
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ message: 'A valid user ID is required' });
    res.status(500).json({ message: 'Unable to update the user account status' });
  }
};

exports.listCourses = async (_req, res) => {
  try {
    const storedCourses = await Course.find({}).sort({ code: 1 }).lean();
    const courses = storedCourses.map((course) => {
      const placements = requirements.filter((item) => item.courseCode === course.code);
      const majors = [...new Set(placements.map((item) => item.major).filter((major) => major !== 'ALL'))];
      return {
        ...course,
        faculty: course.faculty || 'MET',
        major: course.major || (majors.length ? majors.join(' / ') : 'MET'),
        recommendedSemester: course.recommendedSemester || (placements.length ? Math.min(...placements.map((item) => item.semester)) : undefined),
        offeringSeasons: course.offeringSeasons || []
      };
    });
    res.json({ count: courses.length, courses });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve the course catalogue' });
  }
};

exports.createCourse = async (req, res) => {
  try {
    const { code, name, creditHours, category, faculty, major, recommendedSemester, offeringSeasons, prerequisiteCodes } = req.body;
    if (!code?.trim() || !name?.trim() || creditHours === undefined || !faculty?.trim() || !major?.trim()) {
      return res.status(400).json({ message: 'Code, name, credit hours, faculty and major are required' });
    }
    if (!courseTypes.includes(category)) return res.status(400).json({ message: 'Course type must be core, elective or huma' });
    if (!Number.isFinite(Number(creditHours)) || Number(creditHours) < 0) return res.status(400).json({ message: 'Credit hours must be a non-negative number' });
    if (recommendedSemester !== undefined && (!Number.isInteger(Number(recommendedSemester)) || Number(recommendedSemester) < 1 || Number(recommendedSemester) > 10)) {
      return res.status(400).json({ message: 'Recommended semester must be from 1 to 10' });
    }
    if (!Array.isArray(offeringSeasons) || offeringSeasons.length === 0 || offeringSeasons.some((season) => !seasons.includes(season))) {
      return res.status(400).json({ message: 'Select at least one valid offering season' });
    }
    const course = await Course.create({
      code: code.trim().toUpperCase(), name: name.trim(), creditHours: Number(creditHours), category,
      faculty: faculty.trim().toUpperCase(), major: major.trim().toUpperCase(),
      ...(recommendedSemester ? { recommendedSemester: Number(recommendedSemester) } : {}),
      offeringSeasons,
      prerequisiteCodes: Array.isArray(prerequisiteCodes) ? prerequisiteCodes.map((value) => String(value).trim().toUpperCase()).filter(Boolean) : []
    });
    res.status(201).json({ course });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A course with this code already exists' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to create the course' });
  }
};

const normalizeCourseUpdate = (body, currentCode) => {
  const { code, name, creditHours, category, faculty, major, recommendedSemester, offeringSeasons, prerequisiteCodes } = body;
  if (![code, name, faculty, major].every((value) => typeof value === 'string' && value.trim())) {
    return { error: 'Code, name, faculty and major are required' };
  }
  if (creditHours === undefined || creditHours === '' || !Number.isFinite(Number(creditHours)) || Number(creditHours) < 0) {
    return { error: 'Credit hours must be a non-negative number' };
  }
  if (!courseTypes.includes(category)) return { error: 'Course type must be core, elective or huma' };
  if (recommendedSemester !== undefined && recommendedSemester !== '' && (!Number.isInteger(Number(recommendedSemester)) || Number(recommendedSemester) < 1 || Number(recommendedSemester) > 10)) {
    return { error: 'Recommended semester must be from 1 to 10' };
  }
  if (!Array.isArray(offeringSeasons) || offeringSeasons.length === 0 || offeringSeasons.some((season) => !seasons.includes(season))) {
    return { error: 'Select at least one valid offering season' };
  }
  if (prerequisiteCodes !== undefined && !Array.isArray(prerequisiteCodes)) return { error: 'Prerequisites must be a list of course codes' };

  const normalizedCode = code.trim().toUpperCase();
  const normalizedPrerequisites = [...new Set((prerequisiteCodes || []).map((value) => String(value).trim().toUpperCase()).filter(Boolean))];
  if (normalizedPrerequisites.includes(normalizedCode)) return { error: 'A course cannot be its own prerequisite' };
  if (normalizedCode === currentCode && normalizedPrerequisites.includes(currentCode)) return { error: 'A course cannot be its own prerequisite' };

  return {
    value: {
      code: normalizedCode,
      name: name.trim(),
      creditHours: Number(creditHours),
      category,
      faculty: faculty.trim().toUpperCase(),
      major: major.trim().toUpperCase(),
      ...(recommendedSemester === undefined || recommendedSemester === '' ? { recommendedSemester: undefined } : { recommendedSemester: Number(recommendedSemester) }),
      offeringSeasons: [...new Set(offeringSeasons)],
      prerequisiteCodes: normalizedPrerequisites
    }
  };
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

exports.updateCourse = async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Course not found' });
  const session = await mongoose.startSession();
  try {
    let updatedCourse;
    await session.withTransaction(async () => {
      const course = await Course.findById(req.params.id).session(session);
      if (!course) {
        const error = new Error('Course not found');
        error.status = 404;
        throw error;
      }

      const { value, error } = normalizeCourseUpdate(req.body, course.code);
      if (error) {
        const validationError = new Error(error);
        validationError.status = 400;
        throw validationError;
      }

      const duplicate = await Course.findOne({ code: value.code, _id: { $ne: course._id } }).session(session).lean();
      if (duplicate) {
        const conflict = new Error('A course with this code already exists');
        conflict.status = 409;
        throw conflict;
      }
      const missingPrerequisites = value.prerequisiteCodes.length
        ? await Course.find({ code: { $in: value.prerequisiteCodes }, _id: { $ne: course._id } }).distinct('code').session(session)
        : [];
      const missing = value.prerequisiteCodes.filter((code) => !missingPrerequisites.includes(code));
      if (missing.length) {
        const validationError = new Error(`Unknown prerequisite course${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`);
        validationError.status = 400;
        throw validationError;
      }

      const oldCode = course.code;
      Object.assign(course, value);
      await course.save({ session });

      if (oldCode !== course.code) {
        const dependentCourses = await Course.find({ prerequisiteCodes: oldCode }).session(session);
        for (const dependent of dependentCourses) {
          dependent.prerequisiteCodes = [...new Set(dependent.prerequisiteCodes.map((code) => code === oldCode ? course.code : code))];
          await dependent.save({ session });
        }

        const curriculumLinks = await CurriculumRequirement.find({ courseCode: oldCode }).session(session);
        const changedKeys = curriculumLinks.map((item) => ({ item, key: item.key.replace(oldCode.replace(/ /g, '-'), course.code.replace(/ /g, '-')) }));
        const duplicateKeys = await CurriculumRequirement.find({ key: { $in: changedKeys.map(({ key }) => key) }, _id: { $nin: curriculumLinks.map(({ _id }) => _id) } }).session(session).distinct('key');
        if (duplicateKeys.length) {
          const conflict = new Error('The new course code conflicts with an existing curriculum requirement');
          conflict.status = 409;
          throw conflict;
        }
        for (const { item, key } of changedKeys) {
          item.courseCode = course.code;
          item.key = key;
          item.label = item.label === oldCode ? course.code : item.label;
          await item.save({ session });
        }
      }
      updatedCourse = course.toObject();
    });
    res.json({ course: updatedCourse });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A course with this code already exists' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to update the course' });
  } finally {
    await session.endSession();
  }
};

exports.deleteCourse = async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Course not found' });
  try {
    const course = await Course.findById(req.params.id).lean();
    if (!course) return res.status(404).json({ message: 'Course not found' });

    const [dependentCourse, curriculumRequirement] = await Promise.all([
      Course.findOne({ prerequisiteCodes: course.code }).select('code').lean(),
      CurriculumRequirement.findOne({ courseCode: course.code }).select('key').lean()
    ]);
    if (dependentCourse || curriculumRequirement) {
      return res.status(409).json({ message: 'This course is referenced by another course or curriculum requirement and cannot be deleted yet' });
    }

    await Course.deleteOne({ _id: course._id });
    res.json({ message: 'Course deleted successfully', id: String(course._id) });
  } catch {
    res.status(500).json({ message: 'Unable to delete the course' });
  }
};

exports.listTerms = async (_req, res) => {
  try {
    const terms = await AcademicTerm.find({}).sort({ termStart: -1 }).lean();
    res.json({ count: terms.length, terms });
  } catch (error) {
    console.error('Unable to retrieve academic terms:', error.message);
    res.status(500).json({ message: 'Unable to retrieve academic terms' });
  }
};

exports.updateTerm = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, wholeScheduleSwapDeadline } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (academicYear !== undefined) updates.academicYear = academicYear.trim();
    if (season !== undefined) {
      if (!seasons.includes(season)) return res.status(400).json({ message: 'Season must be Winter, Spring or Summer' });
      updates.season = season;
    }

    const dateFields = ['termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'wholeScheduleSwapDeadline'];
    dateFields.forEach(field => {
      if (req.body[field] !== undefined) {
        const date = new Date(req.body[field]);
        if (Number.isNaN(date.getTime())) return res.status(400).json({ message: `${field} must be a valid date` });
        updates[field] = date;
      }
    });

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'No valid update fields provided' });
    }

    const term = await AcademicTerm.findByIdAndUpdate(id, updates, { new: true, runValidators: true });
    if (!term) return res.status(404).json({ message: 'Academic term not found' });

    res.json({ term });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An academic term with this name already exists' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to update the academic term' });
  }
};

exports.createTerm = async (req, res) => {

  try {
    const { name, academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, wholeScheduleSwapDeadline } = req.body;
    const required = { name, academicYear, season, termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, wholeScheduleSwapDeadline };
    if (Object.values(required).some((value) => value === undefined || value === '')) {
      return res.status(400).json({ message: 'Complete every term date and identifier' });
    }
    if (!seasons.includes(season)) return res.status(400).json({ message: 'Season must be Winter, Spring or Summer' });
    const dates = Object.fromEntries(Object.entries(required).filter(([key]) => key.endsWith('Start') || key.endsWith('End') || key.endsWith('Deadline')));
    for (const [field, value] of Object.entries(dates)) {
      if (Number.isNaN(new Date(value).getTime())) return res.status(400).json({ message: `${field} must be a valid date` });
    }
    const term = await AcademicTerm.create(required);
    res.status(201).json({ term });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An academic term with this name already exists' });
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to create the academic term' });
  }
};
