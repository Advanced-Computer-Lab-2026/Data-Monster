const User = require('../models/User');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
