const mongoose = require('mongoose');
const Course = require('../models/Course');
const StudentActionRequest = require('../models/StudentActionRequest');

function completedCourseCodes(student) {
  return [...new Set((student.transcript || [])
    .filter((row) => row.status === 'completed' && row.courseCode)
    .map((row) => String(row.courseCode).trim().toUpperCase()))];
}

exports.submitExitExamRequest = async (req, res) => {
  const details = String(req.body?.details || '').trim();
  const relatedId = String(req.body?.relatedId || '').trim().toUpperCase();
  if (!details) return res.status(400).json({ message: 'Describe why you are requesting an exit exam' });
  if (!relatedId) return res.status(400).json({ message: 'Choose a completed course for the exit-exam request' });
  if (details.length > 3000 || relatedId.length > 100) return res.status(400).json({ message: 'The request details are too long' });
  if (!completedCourseCodes(req.user).includes(relatedId)) return res.status(400).json({ message: 'Exit-exam requests are limited to courses on your completed transcript' });
  try {
    const request = await StudentActionRequest.create({ student: req.user._id, studentId: req.user.studentId, type: 'exitExam', details, relatedId, status: 'requiresAction' });
    res.status(201).json({ message: 'Exit-exam request submitted to the coordinator', request });
  } catch (error) {
    console.error('Unable to submit exit-exam request:', error.message);
    res.status(500).json({ message: 'Unable to submit the exit-exam request' });
  }
};

exports.listMyActionRequests = async (req, res) => {
  try {
    const [requests, courses] = await Promise.all([
      StudentActionRequest.find({ student: req.user._id, type: 'exitExam' }).sort({ createdAt: -1 }).lean(),
      Course.find({ code: { $in: completedCourseCodes(req.user) } }).select('code name').lean()
    ]);
    const courseByCode = new Map(courses.map((course) => [course.code, course]));
    const eligibleCourses = completedCourseCodes(req.user)
      .map((code) => courseByCode.get(code))
      .filter(Boolean)
      .sort((a, b) => a.code.localeCompare(b.code));
    res.json({ count: requests.length, requests, eligibleCourses });
  } catch (error) {
    console.error('Unable to list student action requests:', error.message);
    res.status(500).json({ message: 'Unable to retrieve your exit-exam requests' });
  }
};

exports.listCoordinatorExitExamRequests = async (_req, res) => {
  try {
    const requests = await StudentActionRequest.find({ type: 'exitExam' })
      .populate('student', 'fullName email studentId studentType major currentSemester assignedAdvisorEmail')
      .sort({ status: 1, createdAt: -1 }).lean();
    res.json({ count: requests.length, requests });
  } catch (error) {
    console.error('Unable to retrieve exit-exam requests:', error.message);
    res.status(500).json({ message: 'Unable to retrieve exit-exam requests' });
  }
};

exports.decideExitExamRequest = async (req, res) => {
  const { decision, note = '' } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (typeof note !== 'string' || note.length > 1000) return res.status(400).json({ message: 'Coordinator response must be 1,000 characters or fewer' });
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOneAndUpdate(
      { _id: req.params.requestId, type: 'exitExam', status: 'requiresAction' },
      { $set: { status: decision, decisionNote: note.trim(), decidedByName: req.user.fullName, decidedByEmail: req.user.email, decidedAt: new Date() } },
      { new: true, runValidators: true }
    );
    if (!request) return res.status(404).json({ message: 'Pending exit-exam request not found' });
    res.json({ message: 'Exit-exam decision recorded', request });
  } catch (error) {
    console.error('Unable to record exit-exam decision:', error.message);
    res.status(500).json({ message: 'Unable to record the coordinator response' });
  }
};
