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
  try {
    const filter = { type: 'mandatoryCourseRemoval' };
    if (req.user.role === 'advisor') {
      const students = await User.find({ role: 'advisingStudent', assignedAdvisorEmail: req.user.email }).distinct('_id');
      filter.student = { $in: students };
    }
    const requests = await StudentActionRequest.find(filter).populate('student', 'fullName studentId assignedAdvisorEmail').populate('mandatoryCourseRemoval.course', 'code name').sort({ createdAt: -1 }).lean();
    res.json({ count: requests.length, requests });
  } catch { res.status(500).json({ message: 'Unable to retrieve mandatory-course removal requests' }); }
};
