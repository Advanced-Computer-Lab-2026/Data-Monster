const mongoose = require('mongoose');

const OfficeHourSlotSchema = new mongoose.Schema({
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  window: { type: mongoose.Schema.Types.ObjectId, ref: 'WeeklyOfficeHourPattern', required: true, index: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  status: { type: String, enum: ['available', 'pending', 'booked'], default: 'available', index: true },
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'OfficeHourBooking', default: null }
}, { timestamps: true });

OfficeHourSlotSchema.index({ advisor: 1, startAt: 1 }, { unique: true });
module.exports = mongoose.model('OfficeHourSlot', OfficeHourSlotSchema);
