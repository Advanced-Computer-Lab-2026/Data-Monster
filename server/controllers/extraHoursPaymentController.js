const crypto = require('crypto');
const mongoose = require('mongoose');
const StudentActionRequest = require('../models/StudentActionRequest');
const StudentSchedule = require('../models/StudentSchedule');
const WalletTransaction = require('../models/WalletTransaction');
const { notifyUser } = require('../services/notifications');
const { SimplePdf } = require('../utils/simplePdf');

const PAYMENT_STATES = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'];
const openPaymentStates = ['Awaiting Payment Choice', 'Failed', 'Cancelled'];

function reference(prefix) {
  return `${prefix}-${crypto.randomUUID().split('-')[0].toUpperCase()}`;
}

function amountFor(request) {
  const amount = Number(request.extraHours?.amount);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

async function findPaymentRequest(requestId, studentId) {
  if (!mongoose.isValidObjectId(requestId)) return null;
  return StudentActionRequest.findOne({ _id: requestId, student: studentId, type: 'extraHours' });
}

async function activateApprovedCourses(request) {
  // Bachelor-project extra courses are held on the draft until financial settlement.
  await StudentSchedule.updateMany(
    { student: request.student, scheduleType: 'advising', additionalCoursesApprovalStatus: 'pending', 'additionalCourseIds.0': { $exists: true } },
    { $set: { additionalCoursesApprovalStatus: 'approved' } }
  );
}

function addHistory(request, status, details = {}) {
  request.extraHours.history.push({ status, at: new Date(), ...details });
  request.extraHours.paymentStatus = status;
  request.extraHours.confirmationDate = new Date();
}

exports.getPaymentOptions = async (req, res) => {
  try {
    const request = await findPaymentRequest(req.params.requestId, req.user._id);
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    const amount = amountFor(request);
    if (request.status !== 'approved' || !amount) return res.status(409).json({ message: 'A Coordinator-approved extra-hours request with an approved amount is required' });
    const paymentStatus = request.extraHours?.paymentStatus || 'Awaiting Payment Choice';
    res.json({ request: { id: request._id, amount, courses: request.extraHours.courses || [], paymentStatus, settlementOption: request.extraHours.settlementOption || null, canPay: openPaymentStates.includes(paymentStatus), canRetryGateway: ['Failed', 'Cancelled'].includes(paymentStatus) && request.extraHours.settlementOption === 'gateway' } });
  } catch { res.status(500).json({ message: 'Unable to retrieve extra-hours payment options' }); }
};

exports.payExtraHours = async (req, res) => {
  const { method, gatewayOutcome = 'success' } = req.body || {};
  if (!['wallet', 'gateway'].includes(method)) return res.status(400).json({ message: 'Choose wallet or gateway payment' });
  if (method === 'gateway' && !['success', 'failed', 'cancelled'].includes(gatewayOutcome)) return res.status(400).json({ message: 'Invalid sandbox gateway outcome' });
  try {
    const request = await findPaymentRequest(req.params.requestId, req.user._id);
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    const amount = amountFor(request);
    const currentStatus = request.extraHours?.paymentStatus || 'Awaiting Payment Choice';
    if (request.status !== 'approved' || !amount || !openPaymentStates.includes(currentStatus)) return res.status(409).json({ message: 'This extra-hours request cannot be paid in its current state' });

    request.extraHours = request.extraHours || {};
    request.extraHours.settlementOption = method;
    if (method === 'gateway' && gatewayOutcome !== 'success') {
      addHistory(request, gatewayOutcome === 'failed' ? 'Failed' : 'Cancelled', { note: 'Sandbox gateway payment did not complete' });
      await request.save();
      return res.status(409).json({ message: `Gateway payment ${gatewayOutcome}. You can retry it.`, request });
    }

    const paymentReference = reference(method === 'wallet' ? 'WALLET' : 'GATEWAY');
    if (method === 'wallet') {
      const lastTransaction = await WalletTransaction.findOne({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).lean();
      const balance = Number(lastTransaction?.balanceAfter || 0);
      if (balance < amount) return res.status(409).json({ message: 'Your wallet balance is insufficient for this payment' });
      await WalletTransaction.create({ user: req.user._id, type: 'payment', amount, relatedType: 'payment', relatedId: paymentReference, description: `Extra-hours request ${request._id}`, balanceAfter: balance - amount });
    }
    request.extraHours.transactionReference = paymentReference;
    addHistory(request, 'Paid', { reference: paymentReference, note: `${method === 'wallet' ? 'Wallet' : 'Sandbox gateway'} payment completed` });
    request.status = 'settled';
    await request.save();
    await activateApprovedCourses(request);
    await notifyUser(req.user, 'Extra-hours payment received', `Your extra-hours payment of EGP ${amount.toFixed(2)} was successful. Reference: ${paymentReference}.`);
    res.json({ message: 'Payment completed and approved extra hours are now active', paymentReference, request });
  } catch { res.status(500).json({ message: 'Unable to process extra-hours payment' }); }
};

exports.deferExtraHours = async (req, res) => {
  const { nextInstallment } = req.body || {};
  if (!String(nextInstallment || '').trim()) return res.status(400).json({ message: 'The related next installment is required' });
  try {
    const request = await findPaymentRequest(req.params.requestId, req.user._id);
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    const amount = amountFor(request);
    const currentStatus = request.extraHours?.paymentStatus || 'Awaiting Payment Choice';
    if (request.status !== 'approved' || !amount || !openPaymentStates.includes(currentStatus)) return res.status(409).json({ message: 'This extra-hours request cannot be deferred in its current state' });
    request.extraHours = request.extraHours || {};
    request.extraHours.settlementOption = 'deferred';
    request.extraHours.nextInstallment = String(nextInstallment).trim();
    request.extraHours.deferredChargeReference = reference('DEFERRED');
    addHistory(request, 'Deferred to Next Installment', { reference: request.extraHours.deferredChargeReference, note: `Due with ${request.extraHours.nextInstallment}` });
    request.status = 'settled';
    await request.save();
    await activateApprovedCourses(request);
    await notifyUser(req.user, 'Extra-hours charge deferred', `EGP ${amount.toFixed(2)} was added to ${request.extraHours.nextInstallment}. Reference: ${request.extraHours.deferredChargeReference}.`);
    res.json({ message: 'Deferred charge confirmed and approved extra hours are now active', deferredChargeReference: request.extraHours.deferredChargeReference, request });
  } catch { res.status(500).json({ message: 'Unable to defer extra-hours charge' }); }
};

exports.retryGatewayPayment = async (req, res) => {
  const request = await findPaymentRequest(req.params.requestId, req.user._id);
  if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
  if (!['Failed', 'Cancelled'].includes(request.extraHours?.paymentStatus) || request.extraHours?.settlementOption !== 'gateway') return res.status(409).json({ message: 'Only a failed or cancelled gateway payment can be retried' });
  req.body = { ...(req.body || {}), method: 'gateway' };
  return exports.payExtraHours(req, res);
};

exports.getExtraHoursHistory = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, type: 'extraHours' }).populate('student', 'fullName studentId assignedAdvisorEmail').lean();
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    const isStudent = String(request.student?._id) === String(req.user._id);
    const isAssignedAdvisor = req.user.role === 'advisor' && request.student?.assignedAdvisorEmail === req.user.email;
    if (!isStudent && !isAssignedAdvisor && !['coordinator', 'administrator'].includes(req.user.role)) return res.status(403).json({ message: 'You are not authorized to view this request history' });
    const payment = request.extraHours || {};
    const history = [
      { status: 'Submitted', at: request.createdAt, note: request.details || '' },
      ...(request.decidedAt ? [{ status: request.status === 'rejected' ? 'Rejected' : 'Coordinator Approved', at: request.decidedAt, note: request.decisionNote || '' }] : []),
      ...(payment.withdrawnAt ? [{ status: 'Withdrawn', at: payment.withdrawnAt, note: payment.withdrawalNote || `Withdrawn by ${payment.withdrawnByName || 'the Advisor'}` }] : []),
      ...(payment.history || [])
    ];
    res.json({ request: { id: request._id, student: request.student, amount: payment.amount || null, decision: request.status, paymentStatus: payment.paymentStatus || (request.status === 'approved' ? 'Awaiting Payment Choice' : null), settlementOption: payment.settlementOption || null, nextInstallment: payment.nextInstallment || null, transactionReference: payment.transactionReference || payment.deferredChargeReference || null, history } });
  } catch { res.status(500).json({ message: 'Unable to retrieve extra-hours request history' }); }
};

// Req 94: generate a paid receipt or a clearly distinct deferred-charge confirmation.
exports.downloadSettlementDocument = async (req, res) => {
  try {
    const request = await findPaymentRequest(req.params.requestId, req.user._id);
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    const extra = request.extraHours || {};
    const status = extra.paymentStatus;
    if (!['Paid', 'Deferred to Next Installment'].includes(status)) return res.status(409).json({ message: 'A document is available only after payment or deferral is confirmed' });
    const pdf = new SimplePdf();
    const deferred = status === 'Deferred to Next Installment';
    const title = deferred ? 'Deferred-Payment Confirmation' : 'Extra-Hours Payment Receipt';
    const fields = deferred
      ? [['Request', request._id], ['Amount due', `EGP ${Number(extra.amount).toFixed(2)}`], ['Related installment', extra.nextInstallment], ['Deferred-charge reference', extra.deferredChargeReference], ['Confirmation date', extra.confirmationDate?.toISOString() || '']]
      : [['Request', request._id], ['Amount paid', `EGP ${Number(extra.amount).toFixed(2)}`], ['Payment method', extra.settlementOption === 'wallet' ? 'Wallet' : 'Sandbox payment gateway'], ['Transaction reference', extra.transactionReference], ['Payment date', extra.confirmationDate?.toISOString() || '']];
    pdf.text(48, 70, title, { size: 18, bold: true });
    fields.forEach(([label, value], index) => { pdf.text(48, 115 + index * 28, `${label}: ${value || '—'}`, { size: 11 }); });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${deferred ? 'deferred-payment-confirmation' : 'payment-receipt'}-${request._id}.pdf"` });
    return res.send(pdf.toBuffer());
  } catch { return res.status(500).json({ message: 'Unable to create settlement document' }); }
};

// Req 88: itemized cost of a Coordinator-approved request, as confirmed at approval.
const APPROVED_STATES = ['approved', 'settled', 'completed'];
function describeApprovedCost(request) {
  const extra = request.extraHours || {};
  const items = (extra.courses || []).map((item) => {
    const creditHours = Number(item.creditHours || 0);
    const pricePerHour = Number(item.pricePerHour || 0);
    return { courseId: item.course?._id || item.course || null, courseCode: item.courseCode || item.course?.code || '', courseName: item.course?.name || '', creditHours, pricePerHour, costType: pricePerHour >= 1000 ? 'Repeated course' : 'New course', subtotal: creditHours * pricePerHour };
  });
  const totalHours = items.reduce((sum, item) => sum + item.creditHours, 0);
  const itemsTotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const paymentStatus = extra.paymentStatus || 'Awaiting Payment Choice';
  return {
    id: request._id,
    approvedAt: request.decidedAt || null,
    approvedBy: request.decidedByName || null,
    coordinatorNote: request.decisionNote || '',
    reason: request.details || '',
    requestedBy: request.requestedBy?.name || null,
    approvedHours: Number(extra.approvedHours || extra.requestedAmount || totalHours),
    currency: 'EGP',
    items,
    totalHours,
    totalCost: Number(extra.totalCost ?? itemsTotal),
    amountDue: amountFor(request),
    paymentStatus,
    settlementOption: extra.settlementOption || null,
    canSettle: request.status === 'approved' && openPaymentStates.includes(paymentStatus),
    hoursActive: ['Paid', 'Deferred to Next Installment'].includes(paymentStatus)
  };
}

// Req 88: the student's Coordinator-approved extra-hours requests with their itemized cost.
exports.listMyApprovedExtraHours = async (req, res) => {
  try {
    const requests = await StudentActionRequest.find({ student: req.user._id, type: 'extraHours', status: { $in: APPROVED_STATES } }).populate('extraHours.courses.course', 'code name').sort({ decidedAt: -1, createdAt: -1 }).lean();
    res.json({ count: requests.length, requests: requests.map(describeApprovedCost) });
  } catch { res.status(500).json({ message: 'Unable to retrieve approved extra-hours requests' }); }
};

// Req 88: one Coordinator-approved extra-hours request with courses, credit hours, price per hour, subtotals and total.
exports.getApprovedExtraHours = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.requestId)) return res.status(400).json({ message: 'A valid request ID is required' });
  try {
    const request = await StudentActionRequest.findOne({ _id: req.params.requestId, student: req.user._id, type: 'extraHours' }).populate('extraHours.courses.course', 'code name').lean();
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    if (!APPROVED_STATES.includes(request.status)) {
      const label = { requiresAction: 'still awaiting a Coordinator decision', rejected: 'rejected by the Coordinator', withdrawn: 'withdrawn by your Advisor' }[request.status] || request.status;
      return res.status(409).json({ message: `The cost breakdown is available only after Coordinator approval. This request is ${label}.`, status: request.status });
    }
    res.json({ request: describeApprovedCost(request) });
  } catch { res.status(500).json({ message: 'Unable to retrieve the extra-hours request' }); }
};

exports.PAYMENT_STATES = PAYMENT_STATES;
