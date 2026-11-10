const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const StudentActionRequest = require('../models/StudentActionRequest');
const StudentSchedule = require('../models/StudentSchedule');
const { notifyCoordinators, notifyUser } = require('../services/notifications');
const { decideExtraHoursRequest } = require('./workflowController');
const { decideExitExamRequest } = require('./graduationPlanController');
const { applyExtraHoursReversal } = require('./extraHoursFinancialController');

const labels = { graduationPlan: 'graduation plan', exitExam: 'exit-exam', mandatoryCourseRemoval: 'mandatory-course removal', extraHours: 'extra-hours', financialReversal: 'financial-reversal', deferredCharge: 'deferred-charge', slotChange: 'slot-change' };
const coordinatorKinds = ['graduationPlan', 'exitExam', 'mandatoryCourseRemoval', 'extraHours', 'financialReversal', 'deferredCharge'];

exports.submitActionRequest = async (req, res) => {
  const { type, details, relatedId } = req.body || {};
  if (!StudentActionRequest.requestTypes.includes(type)) return res.status(400).json({ message: 'Unknown request type' });
  let exitExam;
  if (type === 'exitExam') {
    const code = String(relatedId || '').trim().toUpperCase();
    const completedCodes = new Set((req.user.transcript || [])
      .filter((row) => row.status === 'completed' && row.courseCode)
      .map((row) => String(row.courseCode).trim().toUpperCase()));
    if (!String(details || '').trim()) return res.status(400).json({ message: 'Describe why you are requesting an exit exam' });
    if (!code || !completedCodes.has(code)) return res.status(400).json({ message: 'Exit-exam requests are limited to courses on your completed transcript' });
    try {
      const course = await Course.findOne({ code }).select('_id code').lean();
      if (!course) return res.status(400).json({ message: 'The selected transcript course is not available in the course catalogue' });
      exitExam = { course: course._id, courseCode: code };
    } catch { return res.status(500).json({ message: 'Unable to validate the completed transcript course' }); }
  }
  if (type === 'slotChange' && req.user.role !== 'advisingStudent') return res.status(403).json({ message: 'Slot-change requests are available to advising students only' });
  if (type === 'extraHours' && req.user.role !== 'advisingStudent') return res.status(403).json({ message: 'Extra-hours requests are available to advising students only' });
  if (type === 'deferredCharge' && req.user.role !== 'advisingStudent') return res.status(403).json({ message: 'Deferred-charge requests are available to advising students only' });
  if (['financialReversal', 'deferredCharge'].includes(type)) {
    if (req.user.role !== 'advisingStudent') return res.status(403).json({ message: 'Financial requests are available to advising students only' });
    if (!mongoose.isValidObjectId(relatedId)) return res.status(400).json({ message: 'Select the extra-hours request to reverse' });
    if (!String(details || '').trim()) return res.status(400).json({ message: 'Describe why the extra-hours request was cancelled' });
    try {
      const target = await StudentActionRequest.findOne({ _id: relatedId, student: req.user._id, type: 'extraHours' }).select('status extraHours.paymentStatus extraHours.reversal').lean();
      const expected = type === 'financialReversal' ? 'Paid' : 'Deferred to Next Installment';
      if (!target || target.extraHours?.paymentStatus !== expected || target.extraHours?.reversal) return res.status(409).json({ message: `Only an unreversed ${expected.toLowerCase()} extra-hours charge is eligible` });
      const alreadyRequested = await StudentActionRequest.exists({ student: req.user._id, type, relatedId: String(relatedId), status: { $in: ['requiresAction', 'approved', 'settled'] } });
      if (alreadyRequested) return res.status(409).json({ message: 'A financial request for this charge is already open or completed' });
    } catch { return res.status(500).json({ message: 'Unable to validate the financial request' }); }
  }
  try {
    const advisor = type === 'slotChange' && req.user.assignedAdvisorEmail
      ? await User.findOne({ email: req.user.assignedAdvisorEmail, role: 'advisor', isActive: true }) : null;
    if (type === 'slotChange' && !advisor) return res.status(409).json({ message: 'An active assigned advisor is required for a slot-change request' });
    const request = await StudentActionRequest.create({ student: req.user._id, studentId: req.user.studentId, type, details: String(details || '').trim(), relatedId: type === 'exitExam' ? exitExam.courseCode : String(relatedId || '').trim(), ...(exitExam ? { exitExam } : {}) });
    if (type === 'slotChange') {
      await notifyUser(advisor, 'Slot-change request submitted', `${req.user.fullName} (${req.user.studentId}) submitted a slot-change request.`);
    } else if (coordinatorKinds.includes(type)) {
      await notifyCoordinators(`${labels[type]} request requires action`, `${req.user.fullName} (${req.user.studentId}) submitted a ${labels[type]} request.`);
    }
    res.status(201).json({ message: 'Request submitted', request });
  } catch { res.status(500).json({ message: 'Unable to submit request' }); }
};

exports.listMyActionRequests = async (req, res) => {
  try {
    const completedCodes = [...new Set((req.user.transcript || [])
      .filter((row) => row.status === 'completed' && row.courseCode)
      .map((row) => String(row.courseCode).trim().toUpperCase()))];
    const [requests, courses] = await Promise.all([
      StudentActionRequest.find({ student: req.user._id }).sort({ createdAt: -1 }).lean(),
      Course.find({ code: { $in: completedCodes } }).select('code name').lean()
    ]);
    res.json({ count: requests.length, requests, eligibleCourses: courses.sort((a, b) => a.code.localeCompare(b.code)) });
  } catch { res.status(500).json({ message: 'Unable to retrieve requests' }); }
};

exports.withdrawSlotChangeRequest = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOneAndUpdate(
      { _id: req.params.requestId, student: req.user._id, type: 'slotChange', status: 'requiresAction' },
      { $set: { status: 'withdrawn', decidedAt: new Date() } },
      { new: true }
    );
    if (!request) return res.status(404).json({ message: 'Open slot-change request not found' });
    const advisor = req.user.assignedAdvisorEmail
      ? await User.findOne({ email: req.user.assignedAdvisorEmail, role: 'advisor', isActive: true })
      : null;
    if (advisor) {
      await notifyUser(advisor, 'Slot-change request withdrawn', `${req.user.fullName} (${req.user.studentId}) withdrew a slot-change request.`);
    }
    res.json({ message: 'Slot-change request withdrawn', request });
  } catch { res.status(500).json({ message: 'Unable to withdraw request' }); }
};

exports.decideCoordinatorRequest = async (req, res) => {
  const { decision, note } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (note !== undefined && note !== null && typeof note !== 'string') return res.status(400).json({ message: 'note must be a string' });
  const decisionNote = typeof note === 'string' ? note.trim() : '';
  if (decisionNote.length > 1000) return res.status(400).json({ message: 'note must be 1000 characters or fewer' });
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: { $in: coordinatorKinds }, status: 'requiresAction' }).populate('student', 'fullName studentId email');
    if (!request) return res.status(404).json({ message: 'Open coordinator request not found' });
    // Req 87: extra-hours decisions need eligibility checks, cost confirmation and a response note.
    if (request.type === 'extraHours') return decideExtraHoursRequest(req, res);
    // Req 109: exit-exam decisions need a response note and a re-check of the single failed course.
    if (request.type === 'exitExam') return decideExitExamRequest(req, res);
    if (['financialReversal', 'deferredCharge'].includes(request.type)) {
      if (decision === 'approved') {
        const reversal = await applyExtraHoursReversal({ actionRequest: request, actor: req.user, note: decisionNote });
        if (reversal.error) return res.status(reversal.status || 409).json({ message: reversal.error });
        request.status = 'settled';
      } else request.status = 'rejected';
      request.decisionNote = decisionNote; request.decidedByName = req.user.fullName; request.decidedByEmail = req.user.email; request.decidedByRole = req.user.role; request.decidedAt = new Date();
      await request.save();
      if (decision === 'rejected') await notifyUser(request.student, `${labels[request.type]} request rejected`, `Your request was rejected.${decisionNote ? ` Note: ${decisionNote}` : ''}`);
      return res.json({ message: 'Financial request decision saved', request });
    }
    if (request.type === 'mandatoryCourseRemoval' && decision === 'approved' && !request.mandatoryCourseRemoval?.course) {
      return res.status(409).json({ message: 'This mandatory-course removal request has no course attached and cannot be approved' });
    }
    request.status = decision; request.decisionNote = decisionNote; request.decidedByName = req.user.fullName; request.decidedByEmail = req.user.email; request.decidedByRole = req.user.role; request.decidedAt = new Date();
    await request.save();
    if (request.type === 'mandatoryCourseRemoval' && decision === 'approved' && request.mandatoryCourseRemoval?.course) {
      await StudentSchedule.updateMany(
        { student: request.student._id, scheduleType: 'advising', status: { $ne: 'processed' } },
        { $pull: { mandatoryCourses: request.mandatoryCourseRemoval.course, entries: { course: request.mandatoryCourseRemoval.course } }, $set: { status: 'draft', reviewedAt: null, reviewedBy: null } }
      );
    }
    await notifyUser(request.student, `${labels[request.type]} request ${decision}`, `Your ${labels[request.type]} request was ${decision}.${request.decisionNote ? ` Note: ${request.decisionNote}` : ''}`);
    res.json({ message: 'Request decision saved', request });
  } catch { res.status(500).json({ message: 'Unable to record request decision' }); }
};

exports.decideSlotChangeRequest = async (req, res) => {
  const { decision, note } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'slotChange', status: 'requiresAction' }).populate('student', 'fullName studentId assignedAdvisorEmail');
    if (!request) return res.status(404).json({ message: 'Open slot-change request not found' });
    if (request.student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You can decide only requests from your assigned students' });
    request.status = decision; request.decisionNote = String(note || '').trim(); request.decidedByName = req.user.fullName; request.decidedByEmail = req.user.email; request.decidedByRole = req.user.role; request.decidedAt = new Date();
    await request.save();
    await notifyUser(request.student, `Slot-change request ${decision}`, `Your slot-change request was ${decision}.${request.decisionNote ? ` Note: ${request.decisionNote}` : ''}`);
    res.json({ message: 'Slot-change decision saved', request });
  } catch { res.status(500).json({ message: 'Unable to record slot-change decision' }); }
};
