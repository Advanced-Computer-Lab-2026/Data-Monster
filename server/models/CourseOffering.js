const mongoose = require('mongoose');
const { ROOM_CODE_REGEX, ROOM_CODE_FORMAT, normalizeRoomCode } = require('../utils/roomCode');

const SlotSchema = new mongoose.Schema({
  type: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
  groupNumber: { type: String, required: true, trim: true },
  day: { type: String, enum: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], required: true },
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  room: {
    type: String,
    required: true,
    trim: true,
    set: normalizeRoomCode,
    validate: {
      validator(value) { return !this.isModified('room') || ROOM_CODE_REGEX.test(value || ''); },
      message: ROOM_CODE_FORMAT
    }
  },
  maximumCapacity: { type: Number, required: true, min: 1 },
  assignedStudentCount: { type: Number, default: 0, min: 0 }
}, { _id: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

SlotSchema.virtual('remainingCapacity').get(function remainingCapacity() {
  return Math.max(0, this.maximumCapacity - this.assignedStudentCount);
});

const CourseOfferingSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  instructors: [{ type: String, trim: true }],
  eligibleMajors: [{ type: String, trim: true, uppercase: true }],
  eligibleSemesters: [{ type: Number, min: 1, max: 10 }],
  published: { type: Boolean, default: false },
  slots: { type: [SlotSchema], validate: { validator: (slots) => slots.length > 0, message: 'An offering must have at least one lecture, tutorial or lab slot' } }
}, { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } });

CourseOfferingSchema.index({ course: 1, term: 1 }, { unique: true });
CourseOfferingSchema.pre('validate', function validateSlots() {
  for (const slot of this.slots) {
    if (slot.startTime && slot.endTime && slot.startTime >= slot.endTime) {
      slot.invalidate('endTime', 'End time must be later than start time');
    }
    if (slot.assignedStudentCount > slot.maximumCapacity) {
      slot.invalidate('maximumCapacity', 'Maximum capacity cannot be lower than assigned students');
    }
  }
});

module.exports = mongoose.model('CourseOffering', CourseOfferingSchema);
