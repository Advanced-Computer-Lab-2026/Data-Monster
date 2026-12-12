const mongoose = require('mongoose');

const OfficeHourBookingSchema = new mongoose.Schema({
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  slot: { type: mongoose.Schema.Types.ObjectId, ref: 'OfficeHourSlot', required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  topic: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['pending', 'processing', 'accepted', 'rejected', 'offered'], default: 'pending', index: true },
  activeRequest: { type: Boolean, default: true },
  processingFromStatus: { type: String, enum: ['pending', 'offered', 'accepted', 'rejected', null], default: null },
  processingStartedAt: { type: Date, default: null },
  rejectionReason: { type: String, trim: true, maxlength: 1000, default: '' },
  alternatives: [{ slot: { type: mongoose.Schema.Types.ObjectId, ref: 'OfficeHourSlot' }, startAt: Date, endAt: Date }],
  calendarEventId: { type: String, trim: true, default: '' },
  decidedAt: Date
}, { timestamps: true });

OfficeHourBookingSchema.index({ advisor: 1, createdAt: -1 });
OfficeHourBookingSchema.index({ student: 1, createdAt: -1 });
OfficeHourBookingSchema.index({ student: 1 }, { unique: true, partialFilterExpression: { activeRequest: true } });
module.exports = mongoose.model('OfficeHourBooking', OfficeHourBookingSchema);
