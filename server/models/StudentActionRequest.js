const mongoose = require('mongoose');

const StudentActionRequestSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  studentId: { type: String, required: true, index: true },
  type: { type: String, enum: ['exitExam'], required: true, index: true },
  details: { type: String, trim: true, maxlength: 3000, required: true },
  relatedId: { type: String, trim: true },
  status: { type: String, enum: ['requiresAction', 'approved', 'rejected'], default: 'requiresAction', index: true },
  decisionNote: { type: String, trim: true, maxlength: 1000, default: '' },
  decidedByName: { type: String, trim: true },
  decidedByEmail: { type: String, trim: true, lowercase: true },
  decidedAt: Date
}, { timestamps: true });

StudentActionRequestSchema.index({ student: 1, type: 1, createdAt: -1 });
module.exports = mongoose.model('StudentActionRequest', StudentActionRequestSchema);
