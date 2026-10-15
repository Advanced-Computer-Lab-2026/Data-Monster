const mongoose = require('mongoose');

const ScheduleHistorySchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  studentId: { type: String, required: true, index: true },
  action: { type: String, enum: ['processed', 'reopened'], required: true },
  scheduleVersion: { type: Number, required: true },
  staffName: { type: String, required: true },
  staffEmail: { type: String, required: true },
  staffRole: { type: String, enum: ['advisor', 'coordinator', 'administrator'], required: true },
  reopeningReason: { type: String, trim: true },
  occurredAt: { type: Date, default: Date.now, required: true }
}, { timestamps: false });

ScheduleHistorySchema.index({ student: 1, occurredAt: -1 });
module.exports = mongoose.model('ScheduleHistory', ScheduleHistorySchema);
