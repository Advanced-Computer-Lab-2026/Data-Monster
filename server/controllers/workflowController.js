const mongoose = require('mongoose');
const User = require('../models/User');
const StudentSchedule = require('../models/StudentSchedule');
const WholeScheduleSwapRequest = require('../models/WholeScheduleSwapRequest');
const StudentActionRequest = require('../models/StudentActionRequest');
const WalletTransaction = require('../models/WalletTransaction');
const { notifyUser } = require('../services/notifications');

const COORDINATOR_TYPES = ['graduationPlan', 'exitExam', 'mandatoryCourseRemoval', 'extraHours', 'financialReversal', 'deferredCharge'];
exports.listCoordinatorActionRequests = async (_req, res) => {
  try {
    const requests = await StudentActionRequest.find({ type: { $in: COORDINATOR_TYPES } }).populate('student', 'fullName email studentId role studentType').populate('exitExam.course', 'code name').sort({ status: 1, createdAt: -1 }).lean();
    res.json({ count: requests.length, requests });
  } catch { res.status(500).json({ message: 'Unable to retrieve coordinator requests' }); }
};

exports.getWorkflowDashboard = async (_req, res) => {
  try {
    const [swaps, students, schedules, requests] = await Promise.all([
      WholeScheduleSwapRequest.find({ status: { $in: ['Open', 'Completed'] } }).populate('requester', 'fullName studentId studyGroup').populate('completedBy', 'fullName studentId').populate('term', 'name').sort({ updatedAt: -1 }).lean(),
      User.find({ role: 'advisingStudent' }).select('fullName email studentId assignedAdvisorEmail').sort({ studentId: 1 }).lean(),
      StudentSchedule.find({ scheduleType: 'advising' }).sort({ updatedAt: -1 }).select('student term status version updatedAt').populate('term', 'name').lean(),
      StudentActionRequest.find({ student: { $in: await User.find({ role: 'advisingStudent' }).distinct('_id') } }).sort({ updatedAt: -1 }).lean()
    ]);
    const latestSchedule = new Map();
    schedules.forEach((item) => { if (!latestSchedule.has(String(item.student))) latestSchedule.set(String(item.student), item); });
    const requestsByStudent = new Map();
    requests.forEach((item) => { const key = String(item.student); if (!requestsByStudent.has(key)) requestsByStudent.set(key, []); requestsByStudent.get(key).push(item); });
    const deferredIds = requests.filter((item) => item.type === 'deferredCharge' && item.status === 'approved').map((item) => item._id);
    const settlements = deferredIds.length ? await WalletTransaction.find({ relatedType: 'request', relatedId: { $in: deferredIds.map(String) }, type: 'payment' }).select('relatedId createdAt').lean() : [];
    const settled = new Set(settlements.map((item) => item.relatedId));
    const advisingWorkflow = students.map((student) => {
      const studentRequests = requestsByStudent.get(String(student._id)) || [];
      const states = [];
      const schedule = latestSchedule.get(String(student._id));
      if (schedule?.status === 'draft') states.push('draft');
      if (schedule?.status === 'readyForStudentReview') states.push('review');
      if (schedule?.status === 'processed') states.push('processing');
      if (studentRequests.some((item) => item.type === 'slotChange' && item.status === 'requiresAction')) states.push('change-request');
      if (studentRequests.some((item) => ['approved', 'rejected'].includes(item.status))) states.push('approval');
      if (studentRequests.some((item) => ['approved', 'settled'].includes(item.status) && ['deferredCharge', 'financialReversal'].includes(item.type))) states.push('settlement');
      return { student: { id: student._id, fullName: student.fullName, studentId: student.studentId, email: student.email, assignedAdvisorEmail: student.assignedAdvisorEmail }, schedule: schedule || null, requests: studentRequests.map((item) => ({ ...item, settled: item.status === 'settled' || (item.type === 'deferredCharge' && settled.has(String(item._id))) })), states };
    });
    res.json({ normalStudentSwaps: swaps.map((item) => ({ ...item, requestStatus: item.status })), advisingWorkflow });
  } catch (error) { console.error('Unable to build workflow dashboard:', error.message); res.status(500).json({ message: 'Unable to retrieve workflow dashboard' }); }
};

exports.decideSlotChange = async (req, res) => {
  const { decision, note } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'slotChange', status: 'requiresAction' }).populate('student', 'fullName studentId assignedAdvisorEmail');
    if (!request) return res.status(404).json({ message: 'Open slot-change request not found' });
    if (request.student.assignedAdvisorEmail !== req.user.email) return res.status(403).json({ message: 'You can decide only requests from your assigned students' });
    request.status = decision; request.decisionNote = String(note || '').trim(); request.decidedByName = req.user.fullName; request.decidedByEmail = req.user.email; request.decidedByRole = 'advisor'; request.decidedAt = new Date(); await request.save();
    await notifyUser(request.student, `Slot-change request ${decision}`, `Your slot-change request was ${decision}.${request.decisionNote ? ` Note: ${request.decisionNote}` : ''}`);
    res.json({ message: 'Slot-change decision saved', request });
  } catch { res.status(500).json({ message: 'Unable to decide slot-change request' }); }
};

exports.listAdvisorSlotChanges = async (req, res) => {
  try {
    const students = await User.find({ role: 'advisingStudent', assignedAdvisorEmail: req.user.email }).distinct('_id');
    const requests = await StudentActionRequest.find({ student: { $in: students }, type: 'slotChange' }).populate('student', 'fullName studentId').sort({ createdAt: -1 }).lean();
    res.json({ count: requests.length, requests });
  } catch { res.status(500).json({ message: 'Unable to load slot-change requests' }); }
};
