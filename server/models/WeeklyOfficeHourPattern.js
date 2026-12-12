const mongoose = require('mongoose');

const WeeklyOfficeHourPatternSchema = new mongoose.Schema({
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  weekday: { type: String, enum: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], required: true },
  startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ }
}, { timestamps: true });

WeeklyOfficeHourPatternSchema.index({ advisor: 1, weekday: 1, startTime: 1, endTime: 1 }, { unique: true });
module.exports = mongoose.model('WeeklyOfficeHourPattern', WeeklyOfficeHourPatternSchema);
