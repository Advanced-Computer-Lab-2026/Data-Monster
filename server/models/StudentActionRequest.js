const mongoose = require('mongoose');

const TYPES = ['graduationPlan', 'exitExam', 'mandatoryCourseRemoval', 'extraHours', 'financialReversal', 'deferredCharge', 'slotChange'];
const PaymentEventSchema = new mongoose.Schema({
  status: { type: String, enum: ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'], required: true },
  at: { type: Date, default: Date.now },
  reference: { type: String, trim: true },
  note: { type: String, trim: true, maxlength: 1000 }
}, { _id: false });

const StudentActionRequestSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  studentId: { type: String, required: true, index: true },
  type: { type: String, enum: TYPES, required: true, index: true },
  details: { type: String, trim: true, maxlength: 3000, default: '' },
  relatedId: { type: String, trim: true },
  status: { type: String, enum: ['requiresAction', 'approved', 'rejected', 'settled', 'completed', 'withdrawn'], default: 'requiresAction', index: true },
  decisionNote: { type: String, trim: true, maxlength: 1000 },
  decidedByName: String,
  decidedByEmail: String,
  decidedByRole: { type: String, enum: ['coordinator', 'administrator'] },
  decidedAt: Date,
  requestedBy: {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, enum: ['advisor', 'coordinator'] }
  },
  mandatoryCourseRemoval: {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
    courseCode: { type: String, trim: true, uppercase: true },
    reasonType: { type: String, enum: ['firstMakeup', 'secondMakeup', 'over157Hours', 'restrictedPair'] }
  },
  exitExam: {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
    courseCode: { type: String, trim: true, uppercase: true },
    reasonType: { type: String, enum: ['courseNotOffered', 'noValidPlacement'] }
  },
  extraHours: {
    requestedAmount: { type: Number, min: 0 },
    // Amount due in EGP once a Coordinator approves (read by the payment flow).
    amount: { type: Number, min: 0 },
    // Req 87: hours and itemized total confirmed by the Coordinator at approval.
    approvedHours: { type: Number, min: 0 },
    totalCost: { type: Number, min: 0 },
    courses: [{ course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' }, courseCode: String, creditHours: Number, pricePerHour: Number }],
    paymentStatus: { type: String, enum: ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'] },
    settlementOption: { type: String, enum: ['wallet', 'gateway', 'deferred'] },
    transactionReference: { type: String, trim: true },
    stripeCheckoutSessionId: { type: String, trim: true },
    stripePaymentIntentId: { type: String, trim: true },
    deferredChargeReference: { type: String, trim: true },
    nextInstallment: { type: String, trim: true },
    confirmationDate: Date,
    history: { type: [PaymentEventSchema], default: [] },
    reversal: {
      requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentActionRequest' },
      status: { type: String, enum: ['Refunded', 'Cancelled'] },
      at: Date,
      byName: String,
      note: { type: String, trim: true, maxlength: 1000 }
    },
    // Req 96: who withdrew the request before a Coordinator decision, and when.
    withdrawnAt: Date,
    withdrawnByName: { type: String, trim: true },
    withdrawnByEmail: { type: String, trim: true, lowercase: true },
    withdrawalNote: { type: String, trim: true, maxlength: 1000 }
  }
}, { timestamps: true });

StudentActionRequestSchema.statics.requestTypes = TYPES;
module.exports = mongoose.model('StudentActionRequest', StudentActionRequestSchema);
