const mongoose = require('mongoose');

const TYPES = ['graduationPlan', 'exitExam', 'mandatoryCourseRemoval', 'extraHours', 'financialReversal', 'deferredCharge', 'slotChange'];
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
  decidedAt: Date
}, { timestamps: true });

StudentActionRequestSchema.statics.requestTypes = TYPES;
module.exports = mongoose.model('StudentActionRequest', StudentActionRequestSchema);
