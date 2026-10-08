const mongoose = require('mongoose');
const User = require('../models/User');

const advisingStudentFilter = { role: 'advisingStudent' };
const profileFields = 'fullName email studentId studentType major currentSemester academicStanding assignedAdvisorEmail workflowStatus blockingStep updatedAt';

const withAdvisorDetails = async (students) => {
  const advisorEmails = students.map((student) => student.assignedAdvisorEmail).filter(Boolean);
  const advisors = await User.find({ role: 'advisor', email: { $in: advisorEmails } }).select('fullName email').lean();
  const advisorByEmail = new Map(advisors.map((advisor) => [advisor.email, advisor]));
  return students.map((student) => ({
    id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: student.studentId,
    studentType: student.studentType,
    major: student.major,
    currentSemester: student.currentSemester,
    academicStanding: student.academicStanding,
    assignedAdvisor: advisorByEmail.get(student.assignedAdvisorEmail) || null,
    workflowStatus: student.workflowStatus,
    blockingStep: student.blockingStep || null,
    lastUpdateTime: student.updatedAt
  }));
};

exports.listAdvisingStudents = async (_req, res) => {
  try {
    const students = await User.find(advisingStudentFilter).select(profileFields).sort({ studentId: 1 }).lean();
    res.json({ count: students.length, students: await withAdvisorDetails(students) });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve advising students' });
  }
};

exports.getAdvisingStudent = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: 'Advising student not found' });
  try {
    const student = await User.findOne({ _id: req.params.id, ...advisingStudentFilter }).select(profileFields).lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    const [result] = await withAdvisorDetails([student]);
    res.json({ student: result });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve advising student details' });
  }
};
