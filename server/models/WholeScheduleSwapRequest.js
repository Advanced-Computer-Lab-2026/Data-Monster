const mongoose = require('mongoose');

const ScheduleEntrySnapshotSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  offering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { _id: false });

const WholeScheduleSwapRequestSchema = new mongoose.Schema({
  requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  currentGroup: { type: String, required: true, trim: true },
  desiredGroups: { type: [String], required: true, validate: (groups) => groups.length > 0 },
  currentSchedule: { type: [ScheduleEntrySnapshotSchema], required: true },
  subjectCodes: { type: [String], required: true },
  status: { type: String, enum: ['Open', 'Completed', 'Withdrawn', 'Expired'], default: 'Open', index: true },
  completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  completedGroup: { type: String, trim: true },
  completedAt: Date,
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

WholeScheduleSwapRequestSchema.index({ requester: 1, term: 1, status: 1 });

module.exports = mongoose.model('WholeScheduleSwapRequest', WholeScheduleSwapRequestSchema);
