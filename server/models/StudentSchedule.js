const mongoose = require('mongoose');

const ScheduleEntrySchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  offering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { _id: false });

const StudentScheduleSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  scheduleType: { type: String, enum: ['standard', 'advising'], required: true },
  status: { type: String, enum: ['draft', 'readyForStudentReview', 'processed'], default: 'draft' },
  version: { type: Number, min: 1, default: 1 },
  pendingRequestType: { type: String, trim: true },
  entries: { type: [ScheduleEntrySchema], default: [] },
  blockingIssues: [{ type: String, trim: true }],
  reviewedBy: { type: String, trim: true },
  reviewedAt: Date
}, { timestamps: true });

StudentScheduleSchema.index({ student: 1, term: 1, status: 1 });
module.exports = mongoose.model('StudentSchedule', StudentScheduleSchema);
