const mongoose = require('mongoose');
const User = require('../models/User');
const StudentSchedule = require('../models/StudentSchedule');
const WholeScheduleSwapRequest = require('../models/WholeScheduleSwapRequest');
const StudentActionRequest = require('../models/StudentActionRequest');
const WalletTransaction = require('../models/WalletTransaction');
const { notifyUser } = require('../services/notifications');
const { studentHourAllowance } = require('../utils/advisingRules');

const COORDINATOR_TYPES = ['graduationPlan', 'exitExam', 'mandatoryCourseRemoval', 'extraHours', 'financialReversal', 'deferredCharge'];
exports.listCoordinatorActionRequests = async (_req, res) => {
  try {
    const requests = await StudentActionRequest.find({ type: { $in: COORDINATOR_TYPES } }).populate('student', 'fullName email studentId role studentType').populate('exitExam.course', 'code name').sort({ status: 1, createdAt: -1 }).lean();
    res.json({ count: requests.length, requests });
  } catch { res.status(500).json({ message: 'Unable to retrieve coordinator requests' }); }
};

const EXTRA_HOURS_STUDENT_FIELDS = 'fullName studentId email major currentSemester gpa academicStanding assignedAdvisorEmail';
const DECISION_LABELS = { requiresAction: 'Awaiting Coordinator decision', approved: 'Approved', settled: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', completed: 'Approved' };

// Req 84: the extra-hours rules from Req 83, evaluated against the student's current record.
function extraHoursEligibility(student, requestedHours, courseHours) {
  if (!student) return { eligible: false, checks: [{ rule: 'Student record', passed: false, detail: 'The student record no longer exists' }] };
  const standardHours = studentHourAllowance(student);
  const withinOneYear = Number(student.currentSemester) >= 7;
  const probation = student.academicStanding === 'Probation';
  const maximumHours = probation ? standardHours : Math.min(34, standardHours + (withinOneYear ? 34 : 3));
  const totalHours = standardHours + requestedHours;
  const checks = [
    { rule: 'Not on academic probation', passed: !probation, detail: probation ? 'Probation students cannot receive extra hours' : `Academic standing: ${student.academicStanding || 'Not recorded'}` },
    { rule: withinOneYear ? 'Graduating within one year: total up to 34 hours' : 'Not graduating within one year: at most 3 hours above the standard allowance', passed: probation ? false : totalHours <= maximumHours, detail: `${standardHours} standard + ${requestedHours} requested = ${totalHours} of ${maximumHours} allowed hours` },
    { rule: 'Total does not exceed 34 hours', passed: totalHours <= 34, detail: `${totalHours} total hours` },
    { rule: 'Requested hours match the selected courses', passed: courseHours === requestedHours, detail: `Courses total ${courseHours} hours; ${requestedHours} hours requested` }
  ];
  return { standardHours, maximumHours, requestedHours, totalHours, withinOneYear, probation, eligible: checks.every((check) => check.passed), checks };
}

function describeExtraHoursRequest(request) {
  const extra = request.extraHours || {};
  const items = (extra.courses || []).map((item) => {
    const creditHours = Number(item.creditHours || 0);
    const pricePerHour = Number(item.pricePerHour || 0);
    return { courseId: item.course?._id || item.course || null, courseCode: item.courseCode || item.course?.code || '', courseName: item.course?.name || '', creditHours, pricePerHour, costType: pricePerHour === 1000 ? 'Repeated course' : 'New course', subtotal: creditHours * pricePerHour };
  });
  const courseHours = items.reduce((sum, item) => sum + item.creditHours, 0);
  const requestedHours = Number(extra.requestedAmount || extra.amount || courseHours);
  const approved = ['approved', 'settled', 'completed'].includes(request.status);
  return {
    ...request,
    summary: {
      submittedAt: request.createdAt,
      student: request.student ? { id: request.student._id, fullName: request.student.fullName, studentId: request.student.studentId, email: request.student.email, major: request.student.major, currentSemester: request.student.currentSemester, gpa: request.student.gpa, academicStanding: request.student.academicStanding } : { studentId: request.studentId },
      requestingAdvisor: { name: request.requestedBy?.name || null, email: request.requestedBy?.email || null },
      reason: request.details || '',
      requestedHours,
      approvedHours: approved ? Number(extra.approvedHours || requestedHours) : null,
      eligibility: extraHoursEligibility(request.student, requestedHours, courseHours),
      cost: { currency: 'EGP', items, totalHours: courseHours, total: items.reduce((sum, item) => sum + item.subtotal, 0) },
      decision: { status: request.status, label: DECISION_LABELS[request.status] || request.status, decidedBy: request.decidedByName || null, decidedByEmail: request.decidedByEmail || null, decidedAt: request.decidedAt || null, note: request.decisionNote || '' },
      settlement: { option: extra.settlementOption || null, status: extra.paymentStatus || (approved ? 'Awaiting Payment Choice' : 'Not started'), transactionReference: extra.transactionReference || null, deferredChargeReference: extra.deferredChargeReference || null, nextInstallment: extra.nextInstallment || null, confirmationDate: extra.confirmationDate || null, history: extra.history || [] }
    }
  };
}

exports.listExtraHoursRequests = async (req, res) => {
  const { search = '', advisor = '', decision = '', settlementOption = '', settlementStatus = '' } = req.query || {};
  const text = String(search).trim();
  if (text.length > 100) return res.status(400).json({ message: 'Student ID search must be 100 characters or fewer' });
  const decisions = ['requiresAction', 'approved', 'rejected', 'withdrawn'];
  const options = ['wallet', 'gateway', 'deferred'];
  const settlements = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'];
  if (decision && decision !== 'all' && !decisions.includes(String(decision))) return res.status(400).json({ message: 'Invalid Coordinator decision filter' });
  if (settlementOption && settlementOption !== 'all' && !options.includes(String(settlementOption))) return res.status(400).json({ message: 'Invalid settlement option filter' });
  if (settlementStatus && settlementStatus !== 'all' && !settlements.includes(String(settlementStatus))) return res.status(400).json({ message: 'Invalid settlement status filter' });
  if (advisor && advisor !== 'all' && (String(advisor).length > 254 || !/^[^\s@]+@guc\.edu\.eg$/i.test(String(advisor).trim()))) return res.status(400).json({ message: 'Advisor filter must be a valid GUC email' });
  try {
    const filter = { type: 'extraHours' };
    if (text) filter.studentId = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (advisor && advisor !== 'all') filter['requestedBy.email'] = String(advisor).trim().toLowerCase();
    if (decision && decision !== 'all') filter.status = decision === 'approved' ? { $in: ['approved', 'settled'] } : String(decision);
    if (settlementOption && settlementOption !== 'all') filter['extraHours.settlementOption'] = String(settlementOption);
    if (settlementStatus && settlementStatus !== 'all') filter['extraHours.paymentStatus'] = String(settlementStatus);
    const [requests, advisorRows] = await Promise.all([
      StudentActionRequest.find(filter).populate('student', EXTRA_HOURS_STUDENT_FIELDS).populate('extraHours.courses.course', 'code name').sort({ createdAt: -1 }).lean(),
      User.find({ role: 'advisor' }).select('fullName email').sort({ fullName: 1, email: 1 }).lean()
    ]);
    res.json({ count: requests.length, requests: requests.map(describeExtraHoursRequest), advisors: advisorRows.map((item) => ({ name: item.fullName, email: item.email })) });
  } catch (error) {
    console.error('Unable to retrieve extra-hours requests:', error.message);
    res.status(500).json({ message: 'Unable to retrieve extra-hours requests' });
  }
};

// Req 84: full details of one extra-hours request for the Coordinator.
exports.getExtraHoursRequest = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'extraHours' }).populate('student', EXTRA_HOURS_STUDENT_FIELDS).populate('extraHours.courses.course', 'code name').lean();
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    res.json({ request: describeExtraHoursRequest(request) });
  } catch (error) {
    console.error('Unable to retrieve extra-hours request:', error.message);
    res.status(500).json({ message: 'Unable to retrieve the extra-hours request' });
  }
};

// Req 87: price per hour for one course. Repeated courses (already on the transcript) cost EGP 1,000 per hour, new courses EGP 800.
const EXTRA_HOURS_RATES = { repeated: 1000, new: 800 };

// Req 87: the Coordinator approves or rejects an extra-hours request with a response note.
// Approval re-checks the Req 83 eligibility rules against the student's current record, confirms the
// itemized cost, and moves the request to Awaiting Payment Choice. It does NOT activate the hours or
// add any course to the usable schedule: that only happens after the student pays or defers.
exports.decideExtraHoursRequest = async (req, res) => {
  const { decision, note } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ message: 'decision must be approved or rejected' });
  if (note !== undefined && note !== null && typeof note !== 'string') return res.status(400).json({ message: 'note must be a string' });
  const responseNote = typeof note === 'string' ? note.trim() : '';
  if (!responseNote) return res.status(400).json({ message: 'A response note is required when approving or rejecting an extra-hours request' });
  if (responseNote.length > 1000) return res.status(400).json({ message: 'The response note must be 1000 characters or fewer' });
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'extraHours' }).populate('student');
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    if (request.status !== 'requiresAction') {
      const label = DECISION_LABELS[request.status] || request.status;
      return res.status(409).json({ message: `This extra-hours request has already been ${request.status === 'withdrawn' ? 'withdrawn by the Advisor' : `decided (${label})`} and cannot be decided again` });
    }
    const student = request.student;
    const extra = request.extraHours || {};
    if (!student) return res.status(409).json({ message: 'The student on this request no longer exists' });

    let confirmed = null;
    if (decision === 'approved') {
      // Re-price every course from the student's current transcript so the confirmed cost is accurate.
      const repeated = new Set((student.transcript || []).map((row) => String(row.courseCode || '').trim().toUpperCase()));
      const items = (extra.courses || []).map((item) => {
        const code = String(item.courseCode || '').trim().toUpperCase();
        const creditHours = Number(item.creditHours || 0);
        const pricePerHour = repeated.has(code) ? EXTRA_HOURS_RATES.repeated : EXTRA_HOURS_RATES.new;
        return { course: item.course, courseCode: code, creditHours, pricePerHour, subtotal: creditHours * pricePerHour };
      });
      if (!items.length || items.some((item) => !item.courseCode || item.creditHours <= 0)) return res.status(409).json({ message: 'This request has no valid courses and cannot be approved' });
      const courseHours = items.reduce((sum, item) => sum + item.creditHours, 0);
      const requestedHours = Number(extra.requestedAmount || courseHours);
      const eligibility = extraHoursEligibility(student, requestedHours, courseHours);
      if (!eligibility.eligible) {
        return res.status(409).json({ message: 'The student no longer meets the extra-hours eligibility rules, so this request cannot be approved. Reject it with a note instead.', eligibility });
      }
      const totalCost = items.reduce((sum, item) => sum + item.subtotal, 0);
      request.extraHours.courses = items.map(({ subtotal, ...item }) => item);
      request.extraHours.approvedHours = requestedHours;
      request.extraHours.totalCost = totalCost;
      request.extraHours.amount = totalCost;
      request.extraHours.paymentStatus = 'Awaiting Payment Choice';
      request.extraHours.history = [...(extra.history || []), { status: 'Awaiting Payment Choice', at: new Date(), note: `Coordinator approved ${requestedHours} hours for EGP ${totalCost.toLocaleString()}` }];
      confirmed = { approvedHours: requestedHours, totalCost, currency: 'EGP', items, eligibility };
    }

    request.status = decision;
    request.decisionNote = responseNote;
    request.decidedByName = req.user.fullName;
    request.decidedByEmail = req.user.email;
    request.decidedByRole = req.user.role;
    request.decidedAt = new Date();
    await request.save();

    const advisor = request.requestedBy?.email ? await User.findOne({ email: request.requestedBy.email, role: 'advisor' }).select('_id').lean() : null;
    if (decision === 'approved') {
      await notifyUser(student, 'Extra-hours request approved', `Your extra-hours request for ${confirmed.approvedHours} hours was approved. Total cost: EGP ${confirmed.totalCost.toLocaleString()}. Choose to pay now or add it to your next installment; the hours become active only after you settle. Note: ${responseNote}`);
      await notifyUser(advisor, 'Extra-hours request approved', `The extra-hours request for ${student.fullName} (${student.studentId}) was approved and is awaiting the student's payment choice. Note: ${responseNote}`);
    } else {
      await notifyUser(student, 'Extra-hours request rejected', `Your extra-hours request was rejected. Note: ${responseNote}`);
      await notifyUser(advisor, 'Extra-hours request rejected', `The extra-hours request for ${student.fullName} (${student.studentId}) was rejected. Note: ${responseNote}`);
    }

    const saved = await StudentActionRequest.findById(request._id).populate('student', EXTRA_HOURS_STUDENT_FIELDS).populate('extraHours.courses.course', 'code name').lean();
    res.json({ message: decision === 'approved' ? 'Extra-hours request approved. The student can now choose how to settle it; the hours are not active until then.' : 'Extra-hours request rejected', request: describeExtraHoursRequest(saved) });
  } catch (error) {
    console.error('Unable to record extra-hours decision:', error.message);
    res.status(500).json({ message: 'Unable to record the extra-hours decision' });
  }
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