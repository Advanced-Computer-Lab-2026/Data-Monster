const mongoose = require('mongoose');
const Course = require('../models/Course');
const StudentActionRequest = require('../models/StudentActionRequest');
const User = require('../models/User');
const { mandatoryTranscriptCodes } = require('../utils/advisingRules');
const { notifyCoordinators } = require('../services/notifications');

const REASONS = ['firstMakeup', 'secondMakeup', 'over157Hours', 'restrictedPair'];

exports.createMandatoryRemovalRequest = async (req, res) => {
  const { courseId, reasonType, reason } = req.body || {};
  if (!mongoose.isValidObjectId(courseId) || !REASONS.includes(reasonType) || !String(reason || '').trim()) {
    return res.status(400).json({ message: 'courseId, a valid removal reason type, and a reason are required' });
  }
  try {
    const student = await User.findOne({ ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }), role: 'advisingStudent' });
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    if (req.user.role === 'advisor' && student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You may request a removal only for an assigned advising student' });
    const course = await Course.findById(courseId).select('code name');
    if (!course || !mandatoryTranscriptCodes(student).includes(course.code)) return res.status(409).json({ message: 'The selected course is not currently mandatory for this student' });
    const duplicate = await StudentActionRequest.exists({ student: student._id, type: 'mandatoryCourseRemoval', 'mandatoryCourseRemoval.course': course._id, status: 'requiresAction' });
    if (duplicate) return res.status(409).json({ message: 'A mandatory-course removal request for this course is already pending' });
    const request = await StudentActionRequest.create({
      student: student._id,
      studentId: student.studentId,
      type: 'mandatoryCourseRemoval',
      details: String(reason).trim(),
      relatedId: String(course._id),
      requestedBy: { name: req.user.fullName, email: req.user.email, role: req.user.role },
      mandatoryCourseRemoval: { course: course._id, courseCode: course.code, reasonType }
    });
    await notifyCoordinators('Mandatory-course removal request requires action', `${req.user.fullName} requested removal of ${course.code} for ${student.fullName} (${student.studentId}).`);
    res.status(201).json({ message: 'Mandatory-course removal request submitted', request });
  } catch { res.status(500).json({ message: 'Unable to submit mandatory-course removal request' }); }
};

exports.listMandatoryRemovalRequests = async (req, res) => {
  const { search = '', advisor = '', status = '', date = '' } = req.query || {};
  const searchText = String(search).trim();
  if (searchText.length > 100) return res.status(400).json({ message: 'Search must be 100 characters or fewer' });
  if (advisor && advisor !== 'all' && (String(advisor).length > 254 || !/^[^\s@]+@guc\.edu\.eg$/i.test(String(advisor).trim()))) {
    return res.status(400).json({ message: 'Advisor filter must be a valid GUC email' });
  }
  const statuses = ['requiresAction', 'approved', 'rejected', 'settled', 'completed', 'withdrawn'];
  if (status && status !== 'all' && !statuses.includes(String(status))) return res.status(400).json({ message: 'Invalid request status filter' });
  const parseDate = (value, label) => {
    if (!value) return null;
    const text = String(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} must use YYYY-MM-DD format`);
    const parsed = new Date(`${text}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) throw new Error(`${label} is not a valid date`);
    return parsed;
  };
  try {
    const filter = { type: 'mandatoryCourseRemoval' };
    if (req.user.role === 'advisor') {
      const students = await User.find({ role: 'advisingStudent', assignedAdvisorEmail: req.user.email }).distinct('_id');
      filter.student = { $in: students };
    }
    if (req.user.role === 'coordinator' && searchText) {
      const escaped = searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(escaped, 'i');
      filter.$or = [
        { studentId: match },
        { 'mandatoryCourseRemoval.courseCode': match },
        { 'requestedBy.name': match },
        { 'requestedBy.email': match }
      ];
    }
    if (req.user.role === 'coordinator' && advisor && advisor !== 'all') filter['requestedBy.email'] = String(advisor).trim().toLowerCase();
    if (req.user.role === 'coordinator' && status && status !== 'all') filter.status = String(status);
    if (req.user.role === 'coordinator') {
      const start = parseDate(date, 'Submission date');
      if (start) {
        const end = new Date(start);
        end.setUTCHours(23, 59, 59, 999);
        filter.createdAt = { $gte: start, $lte: end };
      }
    }
    const requests = await StudentActionRequest.find(filter).populate('student', 'fullName studentId assignedAdvisorEmail').populate('mandatoryCourseRemoval.course', 'code name').sort({ createdAt: -1 }).lean();
    let advisors = [];
    if (req.user.role === 'coordinator') {
      const advisorRows = await User.find({ role: 'advisor' }).select('fullName email').sort({ fullName: 1, email: 1 }).lean();
      advisors = advisorRows.map((item) => ({ name: item.fullName, email: item.email }));
    }
    res.json({ count: requests.length, requests, advisors });
  } catch (error) {
    if (error.message.includes('must use YYYY-MM-DD') || error.message.includes('is not a valid date')) return res.status(400).json({ message: error.message });
    console.error('Unable to retrieve mandatory-course removal requests:', error.message);
    res.status(500).json({ message: 'Unable to retrieve mandatory-course removal requests' });
  }
};
