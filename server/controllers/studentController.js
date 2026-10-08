const User = require('../models/User');
const CurriculumRequirement = require('../models/CurriculumRequirement');
const Course = require('../models/Course');
const mongoose = require('mongoose');

const escapeRegex = (value) => value.replace(/[.*+^${}()|[\]\\]/g, '\\$&');



exports.listStudents = async (req, res) => {
  try {
    const {
      search,
      studentType,
      advisor,
      major,
      currentSemester,
      academicStanding,
      workflowStatus,
      blockingStep,
      accountStatus
    } = req.query;

    const query = { role: { $in: ['normalStudent', 'advisingStudent'] } };

    if (search?.trim()) {
      const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [
        { studentId: searchRegex },
        { fullName: searchRegex },
        { email: searchRegex }
      ];
    }

    if (studentType) {
      if (!['normal', 'advising'].includes(studentType)) {
        return res.status(400).json({ message: 'studentType must be normal or advising' });
      }
      query.studentType = studentType;
    }

    if (advisor?.trim()) {
      const advisorRegex = new RegExp(escapeRegex(advisor.trim()), 'i');
      const matchingAdvisors = await User.find({
        role: 'advisor',
        $or: [{ email: advisorRegex }, { fullName: advisorRegex }]
      }).select('email').lean();

      query.assignedAdvisorEmail = { $in: matchingAdvisors.map((item) => item.email) };
    }

    if (major) {
      if (!['CS', 'DMET'].includes(major.toUpperCase())) {
        return res.status(400).json({ message: 'major must be CS or DMET' });
      }
      query.major = major.toUpperCase();
    }

    if (currentSemester !== undefined) {
      const semester = Number(currentSemester);
      if (!Number.isInteger(semester) || semester < 1 || semester > 10) {
        return res.status(400).json({ message: 'currentSemester must be an integer from 1 to 10' });
      }
      query.currentSemester = semester;
    }

    if (academicStanding) query.academicStanding = academicStanding;
    if (workflowStatus) query.workflowStatus = workflowStatus;
    if (blockingStep) query.blockingStep = new RegExp(escapeRegex(blockingStep), 'i');

    if (accountStatus) {
      const normalizedStatus = accountStatus.toLowerCase();
      if (!['active', 'inactive'].includes(normalizedStatus)) {
        return res.status(400).json({ message: 'accountStatus must be active or inactive' });
      }
      query.isActive = normalizedStatus === 'active';
    }

    const students = await User.find(query)
      .select('fullName email studentId studentType major currentSemester academicStanding assignedAdvisorEmail workflowStatus blockingStep updatedAt isActive')
      .sort({ studentId: 1 })
      .lean();

    const advisorEmails = students.map((student) => student.assignedAdvisorEmail).filter(Boolean);
    const advisors = await User.find({ email: { $in: advisorEmails } }).select('fullName email').lean();
    const advisorByEmail = new Map(advisors.map((advisor) => [advisor.email, advisor]));

    const results = students.map((student) => {
      const advisor = advisorByEmail.get(student.assignedAdvisorEmail);
      return {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        studentType: student.studentType,
        major: student.major,
        currentSemester: student.currentSemester,
        academicStanding: student.academicStanding,
        assignedAdvisor: advisor ? { fullName: advisor.fullName, email: advisor.email } : null,
        workflowStatus: student.workflowStatus,
        blockingStep: student.blockingStep || null,
        lastUpdateTime: student.updatedAt,
        accountStatus: student.isActive ? 'Active' : 'Inactive'
      };
    });

    res.status(200).json({ count: results.length, students: results });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve students' });
  }
};
exports.getStudentDetails = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.studentId)) {
      return res.status(400).json({
        message: 'A valid student record ID is required'
      });
    }

    const student = await User.findOne({
      _id: req.params.studentId,
      role: { $in: ['normalStudent', 'advisingStudent'] }
    })
      .select(
        'fullName email studentId studentType faculty major currentSemester studyGroup gpa academicStanding assignedAdvisorEmail workflowStatus blockingStep updatedAt createdAt isActive'
      )
      .lean();

    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    const advisor = student.assignedAdvisorEmail
      ? await User.findOne({
          email: student.assignedAdvisorEmail,
          role: 'advisor'
        })
          .select('fullName email')
          .lean()
      : null;

    res.status(200).json({
      student: {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        studentType: student.studentType,
        faculty: student.faculty || 'MET',
        major: student.major,
        currentSemester: student.currentSemester,
        studyGroup: student.studyGroup,
        gpa: student.gpa,
        academicStanding: student.academicStanding,
        assignedAdvisor: advisor
          ? {
              fullName: advisor.fullName,
              email: advisor.email
            }
          : null,
        workflowStatus: student.workflowStatus,
        blockingStep: student.blockingStep || null,
        lastUpdateTime: student.updatedAt,
        accountStatus: student.isActive ? 'Active' : 'Inactive'
      }
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({
        message: 'A valid student record ID is required'
      });
    }

    res.status(500).json({
      message: 'Unable to retrieve student details'
    });
  }
};

exports.getAcademicHistory = async (req, res) => {
  try {
    const { studentId } = req.params;
    const requestingUser = req.user;

    if (!mongoose.isValidObjectId(studentId)) {
      return res.status(400).json({ message: 'A valid student record ID is required' });
    }

    if (requestingUser.role === 'normalStudent' || requestingUser.role === 'advisingStudent') {
      const student = await User.findById(studentId);
      if (!student || student._id.toString() !== requestingUser._id.toString()) {
        return res.status(403).json({ message: 'You are not authorized to view this academic history' });
      }
    }

    const student = await User.findOne({ _id: studentId, role: { $in: ['normalStudent', 'advisingStudent'] } }).lean();
    if (!student) return res.status(404).json({ message: 'Student not found' });

    const transcript = student.transcript || [];
    const failedGrades = ['F', 'U', 'W'];

    const passedCodes = transcript
      .filter(t => t.status === 'completed' && t.grade && !failedGrades.includes(t.grade.toUpperCase()))
      .map(t => t.courseCode?.trim().toUpperCase())
      .filter(Boolean);

    const currentCodes = transcript
      .filter(t => t.status === 'current')
      .map(t => t.courseCode?.trim().toUpperCase())
      .filter(Boolean);



    const requirements = await CurriculumRequirement.find({ major: student.major }).lean();
    const requirementCodes = requirements.map(r => r.courseCode?.trim().toUpperCase()).filter(Boolean);

    const allCourseCodes = [...passedCodes, ...currentCodes, ...requirementCodes];
    const coursesInfo = await Course.find({ code: { $in: allCourseCodes } }).lean();
    const courseMap = new Map(coursesInfo.map(c => [c.code?.trim().toUpperCase(), c]));


    const completed = transcript
      .filter(t => t.status === 'completed')
      .map(t => ({
        ...t,
        name: courseMap.get(t.courseCode)?.name || 'Unknown Course',
        creditHours: courseMap.get(t.courseCode)?.creditHours || 0
      }));


    const current = transcript
      .filter(t => t.status === 'current')
      .map(t => ({
        ...t,
        name: courseMap.get(t.courseCode)?.name || 'Unknown Course',
        creditHours: courseMap.get(t.courseCode)?.creditHours || 0
      }));

    const remaining = requirements
      .filter(r => r.kind === 'course' && r.courseCode && !passedCodes.includes(r.courseCode))
      .map(r => ({
        code: r.courseCode,
        name: courseMap.get(r.courseCode)?.name || 'Unknown Course',
        creditHours: r.creditHours || courseMap.get(r.courseCode)?.creditHours || 0,
        prerequisites: courseMap.get(r.courseCode)?.prerequisiteCodes || [],
        offeringSeason: courseMap.get(r.courseCode)?.offeringSeason?.[0] || 'N/A'
      }));

    const removedReqs = (student.removedRequirements || []).map(r => r?.trim().toUpperCase());

    const mandatoryCandidates = transcript
      .filter(t => {
        const code = t.courseCode?.trim().toUpperCase();
        const isRequirement = requirementCodes.some(rc => rc === code);
        const isRemoved = removedReqs.includes(code);
        const isFailed = t.status === 'completed' && (failedGrades.includes(t.grade?.toUpperCase()) || !t.grade);
        const isNotYetPassed = !passedCodes.includes(code);

        return isRequirement && !isRemoved && isFailed && isNotYetPassed;
      })
      .map(t => {
        const code = t.courseCode?.trim().toUpperCase();
        return {
          code: code,
          name: courseMap.get(code)?.name || 'Unknown Course',
          creditHours: courseMap.get(code)?.creditHours || 0
        };
      });

    // Remove duplicates if a course was failed multiple times
    const uniqueMandatoryCandidates = Array.from(
      new Map(mandatoryCandidates.map(item => [item.code, item])).values()
    );

    const totalCompletedHours = completed.reduce((sum, c) => sum + c.creditHours, 0);

    res.json({
      student: {
        fullName: student.fullName,
        major: student.major,
        gpa: student.gpa,
        currentSemester: student.currentSemester,
        completedHours: totalCompletedHours,
        assignedAdvisor: student.assignedAdvisorEmail
      },
      completed,
      current,
      remaining,
      mandatoryCandidates: uniqueMandatoryCandidates
    });
  } catch (error) {
    console.error('Academic history error:', error);
    res.status(500).json({ message: 'Unable to retrieve academic history' });
  }
};
