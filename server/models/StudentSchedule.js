const mongoose = require('mongoose');

const ScheduleEntrySchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  offering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { _id: false });

const SlotChangeRequestSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
  preferenceNote: { type: String, trim: true, maxlength: 500, default: '' },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  decisionNote: { type: String, trim: true, maxlength: 1000, default: '' },
  decidedByName: { type: String, trim: true },
  decidedByEmail: { type: String, trim: true, lowercase: true },
  decidedAt: Date,
  requestedAt: { type: Date, default: Date.now }
}, { timestamps: true });

const StudentScheduleSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  scheduleType: { type: String, enum: ['standard', 'advising'], required: true },
  status: { type: String, enum: ['draft', 'readyForStudentReview', 'processed'], default: 'draft' },
  additionalCoursesApprovalStatus: { type: String, enum: ['notRequired', 'pending', 'approved', 'rejected'], default: 'notRequired' },
  pendingRequestType: { type: String, trim: true },
  entries: { type: [ScheduleEntrySchema], default: [] },
  slotChangeRequests: { type: [SlotChangeRequestSchema], default: [] },
  additionalCourseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
  blockingIssues: [{ type: String, trim: true }],
  reviewedBy: { type: String, trim: true },
  reviewedAt: Date
}, { timestamps: true });

StudentScheduleSchema.index({ student: 1, term: 1, status: 1 });
module.exports = mongoose.model('StudentSchedule', StudentScheduleSchema);
