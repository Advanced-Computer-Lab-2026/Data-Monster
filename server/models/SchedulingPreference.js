const mongoose = require('mongoose');

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const KINDS = ['preferredDay', 'avoidedDay', 'preferredTime', 'avoidedTime', 'preferredGroup', 'dayOff'];

// One ranked preference. priority 1 = most important to the student.
const PreferenceItemSchema = new mongoose.Schema({
  kind: { type: String, enum: KINDS, required: true },
  day: { type: String, enum: DAYS },
  startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  group: { type: String, trim: true, maxlength: 50 },
  priority: { type: Number, required: true, min: 1 }
}, { _id: false });

// One document per student per term. Re-submitting updates the same document,
// so createdAt = first submission and updatedAt = last update time.
const SchedulingPreferenceSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  items: { type: [PreferenceItemSchema], default: [] },
  note: { type: String, trim: true, maxlength: 500, default: '' }
}, { timestamps: true });

SchedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

module.exports = mongoose.model('SchedulingPreference', SchedulingPreferenceSchema);
module.exports.DAYS = DAYS;
module.exports.KINDS = KINDS;