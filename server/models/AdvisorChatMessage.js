const mongoose = require('mongoose');

const AdvisorChatMessageSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  senderName: { type: String, required: true, trim: true },
  senderRole: { type: String, enum: ['advisingStudent', 'advisor'], required: true },
  message: { type: String, required: true, trim: true, maxlength: 250 },
}, { timestamps: true });

AdvisorChatMessageSchema.index({ student: 1, advisor: 1, createdAt: 1 });

module.exports = mongoose.model('AdvisorChatMessage', AdvisorChatMessageSchema);
