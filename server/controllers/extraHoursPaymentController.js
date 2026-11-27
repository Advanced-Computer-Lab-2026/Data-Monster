const crypto = require('crypto');
const mongoose = require('mongoose');
const StudentActionRequest = require('../models/StudentActionRequest');
const StudentSchedule = require('../models/StudentSchedule');
const WalletTransaction = require('../models/WalletTransaction');
const User = require('../models/User');
const Stripe = require('stripe');
const { notifyUser } = require('../services/notifications');
const { SimplePdf } = require('../utils/simplePdf');

const PAYMENT_STATES = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'];
const openPaymentStates = ['Awaiting Payment Choice', 'Failed', 'Cancelled'];

function stripeClient() {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret || !secret.startsWith('sk_test_')) {
    throw Object.assign(new Error('Stripe test mode is not configured. Set STRIPE_SECRET_KEY to an sk_test_ key.'), { status: 503 });
  }
  return new Stripe(secret);
}

function clientBaseUrl() {
  return String(process.env.CLIENT_URL || 'http://localhost:5001').replace(/\/$/, '');
}

async function markStripeSessionPaid(session) {
  if (!session || session.mode !== 'payment' || session.payment_status !== 'paid') return false;
  const { requestId, studentId } = session.metadata || {};
  if (!mongoose.isValidObjectId(requestId) || !mongoose.isValidObjectId(studentId)) return false;
  const request = await StudentActionRequest.findOne({ _id: requestId, student: studentId, type: 'extraHours' });
  if (!request) return false;
  const extra = request.extraHours || {};
  if (String(extra.stripeCheckoutSessionId || '') !== String(session.id)) return false;
  if (extra.paymentStatus === 'Paid') return true;
  if (request.status !== 'approved' || !openPaymentStates.includes(extra.paymentStatus)) return false;
  const amount = amountFor(request);
  if (!amount || Number(session.amount_total) !== Math.round(amount * 100) || String(session.currency).toLowerCase() !== 'egp') return false;

  const paymentReference = typeof session.payment_intent === 'string' ? session.payment_intent : session.id;
  const updated = await StudentActionRequest.updateOne(
    { _id: request._id, status: 'approved', 'extraHours.paymentStatus': extra.paymentStatus, 'extraHours.settlementOption': 'gateway', 'extraHours.stripeCheckoutSessionId': session.id },
    {
      $set: {
        status: 'settled',
        'extraHours.paymentStatus': 'Paid',
        'extraHours.transactionReference': paymentReference,
        'extraHours.stripePaymentIntentId': typeof session.payment_intent === 'string' ? session.payment_intent : '',
        'extraHours.confirmationDate': new Date()
      },
      $push: { 'extraHours.history': { status: 'Paid', at: new Date(), reference: paymentReference, note: 'Stripe Checkout payment confirmed' } }
    }
  );
  if (!updated.modifiedCount) {
    const fresh = await StudentActionRequest.findById(request._id).select('extraHours.paymentStatus').lean();
    return fresh?.extraHours?.paymentStatus === 'Paid';
  }

  const settled = await StudentActionRequest.findById(request._id);
  await activateApprovedCourses(settled);
  const student = await User.findById(studentId);
  if (student) await notifyUser(student, 'Extra-hours payment received', `Your extra-hours payment of EGP ${amount.toFixed(2)} was successful. Reference: ${paymentReference}.`);
  return true;
}

async function markStripeSessionCancelled(session) {
  const { requestId, studentId } = session?.metadata || {};
  if (!mongoose.isValidObjectId(requestId) || !mongoose.isValidObjectId(studentId)) return false;
  const updated = await StudentActionRequest.updateOne(
    { _id: requestId, student: studentId, type: 'extraHours', status: 'approved', 'extraHours.stripeCheckoutSessionId': session.id, 'extraHours.paymentStatus': 'Awaiting Payment Choice' },
    {
      $set: { 'extraHours.paymentStatus': 'Cancelled', 'extraHours.confirmationDate': new Date() },
      $push: { 'extraHours.history': { status: 'Cancelled', at: new Date(), reference: session.id, note: 'Stripe Checkout was cancelled or expired before payment' } }
    }
  );
  if (updated.modifiedCount) {
    const student = await User.findById(studentId);
    if (student) await notifyUser(student, 'Extra-hours payment cancelled', 'Your third-party payment was cancelled or expired before it completed. You can retry the payment from Service Requests.');
  }
  return Boolean(updated.modifiedCount);
}

async function markStripeSessionFailed(session) {
  const { requestId, studentId } = session?.metadata || {};
  if (!mongoose.isValidObjectId(requestId) || !mongoose.isValidObjectId(studentId)) return false;
  const updated = await StudentActionRequest.updateOne(
    { _id: requestId, student: studentId, type: 'extraHours', status: 'approved', 'extraHours.stripeCheckoutSessionId': session.id, 'extraHours.paymentStatus': 'Awaiting Payment Choice' },
    {
      $set: { 'extraHours.paymentStatus': 'Failed', 'extraHours.confirmationDate': new Date() },
      $push: { 'extraHours.history': { status: 'Failed', at: new Date(), reference: session.id, note: 'Stripe reported that the asynchronous payment failed' } }
    }
  );
  if (updated.modifiedCount) {
    const student = await User.findById(studentId);
    if (student) await notifyUser(student, 'Extra-hours payment failed', 'Your third-party payment could not be completed. You can retry the payment from Service Requests.');
  }
  return Boolean(updated.modifiedCount);
}

exports.stripeWebhook = async (req, res) => {
  let event;
  try {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return res.status(503).send('Stripe webhook is not configured');
    event = stripeClient().webhooks.constructEvent(req.body, req.headers['stripe-signature'], secret);
  } catch (error) {
    return res.status(400).send(`Webhook signature verification failed: ${error.message}`);
  }
  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      await markStripeSessionPaid(event.data.object);
    } else if (event.type === 'checkout.session.async_payment_failed') {
      await markStripeSessionFailed(event.data.object);
    } else if (event.type === 'checkout.session.expired') {
      await markStripeSessionCancelled(event.data.object);
    }
    return res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook processing failed:', error.message);
    return res.status(500).send('Webhook processing failed');
  }
};

exports.confirmStripeCheckoutReturn = async (req, res) => {
  try {
    const sessionId = String(req.query.session_id || '');
    if (!sessionId) return res.status(400).json({ message: 'Stripe Checkout session ID is required' });
    const request = await findPaymentRequest(req.params.requestId, req.user._id);
    if (!request || String(request.extraHours?.stripeCheckoutSessionId || '') !== sessionId) return res.status(404).json({ message: 'Checkout session not found for this request' });
    const stripe = stripeClient();
    let session = await stripe.checkout.sessions.retrieve(sessionId);
    if (String(session.metadata?.requestId || '') !== String(request._id) || String(session.metadata?.studentId || '') !== String(req.user._id)) {
      return res.status(403).json({ message: 'Checkout session does not belong to this request' });
    }
    if (session.payment_status === 'paid') {
      await markStripeSessionPaid(session);
    } else if (req.query.result === 'cancelled' && session.status === 'open') {
      session = await stripe.checkout.sessions.expire(session.id);
      await markStripeSessionCancelled(session);
    }
    const current = await StudentActionRequest.findById(request._id).select('extraHours.paymentStatus extraHours.transactionReference').lean();
    return res.json({ paymentStatus: current?.extraHours?.paymentStatus || 'Awaiting Payment Choice', reference: current?.extraHours?.transactionReference || null });
  } catch (error) {
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to verify the Stripe Checkout result' });
  }
};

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
  const { method } = req.body || {};
  if (!['wallet', 'gateway'].includes(method)) return res.status(400).json({ message: 'Choose wallet or gateway payment' });
  try {
    const request = await findPaymentRequest(req.params.requestId, req.user._id);
    if (!request) return res.status(404).json({ message: 'Extra-hours request not found' });
    const amount = amountFor(request);
    const currentStatus = request.extraHours?.paymentStatus || 'Awaiting Payment Choice';
    if (request.status !== 'approved' || !amount || !openPaymentStates.includes(currentStatus)) return res.status(409).json({ message: 'This extra-hours request cannot be paid in its current state' });

    request.extraHours = request.extraHours || {};
    request.extraHours.settlementOption = method;
    if (method === 'gateway') {
      const stripe = stripeClient();
      if (request.extraHours.stripeCheckoutSessionId) {
        try {
          const previous = await stripe.checkout.sessions.retrieve(request.extraHours.stripeCheckoutSessionId);
          if (previous.payment_status === 'paid') {
            await markStripeSessionPaid(previous);
            return res.status(409).json({ message: 'Stripe has already confirmed this payment. Refresh request history.' });
          }
          if (previous.status === 'open') await stripe.checkout.sessions.expire(previous.id);
        } catch (error) {
          console.error('Unable to close previous Stripe Checkout session:', error.message);
          return res.status(502).json({ message: 'Unable to safely start a new Stripe Checkout session. Please retry.' });
        }
      }
      const base = clientBaseUrl();
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        allowed_payment_method_types: ['card'],
        customer_email: req.user.email,
        client_reference_id: String(request._id),
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'egp',
            unit_amount: Math.round(amount * 100),
            product_data: { name: `Approved extra hours · request ${request._id}` }
          }
        }],
        metadata: { requestId: String(request._id), studentId: String(req.user._id) },
        payment_intent_data: { metadata: { requestId: String(request._id), studentId: String(req.user._id) } },
        success_url: `${base}/dashboard?page=service-requests&stripe=success&request_id=${request._id}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/dashboard?page=service-requests&stripe=cancelled&request_id=${request._id}&session_id={CHECKOUT_SESSION_ID}`
      }, { idempotencyKey: `extra-hours-${request._id}-${crypto.randomUUID()}` });

      request.extraHours.paymentStatus = 'Awaiting Payment Choice';
      request.extraHours.stripeCheckoutSessionId = session.id;
      request.extraHours.history.push({ status: 'Awaiting Payment Choice', at: new Date(), reference: session.id, note: 'Stripe Checkout session created' });
      await request.save();
      return res.json({ checkoutUrl: session.url, checkoutSessionId: session.id });
    }

    const paymentReference = reference(method === 'wallet' ? 'WALLET' : 'GATEWAY');
    if (method === 'wallet') {
      const lastTransaction = await WalletTransaction.findOne({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).lean();
      const balance = Number(lastTransaction?.balanceAfter || 0);
      if (balance < amount) return res.status(409).json({ message: 'Your wallet balance is insufficient for this payment' });
      await WalletTransaction.create({ user: req.user._id, type: 'payment', amount, relatedType: 'payment', relatedId: paymentReference, description: `Extra-hours request ${request._id}`, balanceAfter: balance - amount });
    }
    request.extraHours.transactionReference = paymentReference;
    addHistory(request, 'Paid', { reference: paymentReference, note: 'Wallet payment completed' });
    request.status = 'settled';
    await request.save();
    await activateApprovedCourses(request);
    await notifyUser(req.user, 'Extra-hours payment received', `Your extra-hours payment of EGP ${amount.toFixed(2)} was successful. Reference: ${paymentReference}.`);
    res.json({ message: 'Payment completed and approved extra hours are now active', paymentReference, request });
  } catch (error) {
    console.error('Unable to process extra-hours payment:', {
      name: error.name,
      type: error.type,
      code: error.code,
      message: error.message
    });
    const stripeError = String(error.type || '').startsWith('Stripe');
    const status = error.status || (stripeError ? 502 : 500);
    const message = error.status
      ? error.message
      : stripeError
        ? `Stripe could not start Checkout: ${error.message}`
        : 'Unable to process extra-hours payment';
    res.status(status).json({ message });
  }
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
