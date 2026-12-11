const mongoose = require('mongoose');

const StudentChatMessageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  senderName: { type: String, required: true, trim: true },
  senderRole: { type: String, enum: ['normalStudent', 'advisingStudent'], required: true },
  message: { type: String, required: true, trim: true, maxlength: 250 },
}, { timestamps: true });

module.exports = mongoose.model('StudentChatMessage', StudentChatMessageSchema);
