const mongoose = require('mongoose');
const FaqItemSchema = new mongoose.Schema({
  kind: { type: String, enum: ['article', 'question'], required: true, index: true },
  question: { type: String, required: true, trim: true, maxlength: 200 },
  answer: { type: String, trim: true, maxlength: 5000, default: '' },
  audience: { type: String, enum: ['all', 'advising'], default: 'all', index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  studentUsername: { type: String, trim: true, lowercase: true },
  status: { type: String, enum: ['pending', 'answered'], default: 'pending', index: true },
  answeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reportedAt: Date,
  reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reportReason: { type: String, trim: true, maxlength: 250 },
  reportStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
}, { timestamps: true });
module.exports = mongoose.model('FaqItem', FaqItemSchema);
