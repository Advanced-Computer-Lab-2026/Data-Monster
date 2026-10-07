const Course = require('../models/Course');
const AcademicTerm = require('../models/AcademicTerm');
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
      return res.status(400).json({ message: 'You cannot deactivate your own administrator account' });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { $set: { isActive } },
      { new: true, runValidators: true }
    )
      .select('fullName email role isActive studentId studentType academicStanding workflowStatus updatedAt')
      .lean();

    if (!user) return res.status(404).json({ message: 'User account not found' });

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
