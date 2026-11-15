const mongoose = require('mongoose');
const { validateDailyPeriodLimit } = require('../utils/schedulePeriods');

const ScheduleEntrySchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  offering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { _id: false });

const SlotChangeRequestSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  offering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, required: true },
  componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
  preferenceNote: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'withdrawn'], default: 'pending' },
  requestedAt: { type: Date, default: Date.now },
  // Req 41: the Advisor or Coordinator response, including any approved replacement slot.
  responseNote: { type: String, trim: true, maxlength: 1000 },
  respondedBy: {
    name: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, enum: ['advisor', 'coordinator'] }
  },
  respondedAt: Date,
  replacementOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering' },
  replacementSlot: { type: mongoose.Schema.Types.ObjectId },
  // Req 42: when the student withdrew the pending request.
  withdrawnAt: Date
}, { timestamps: true });

const StudentScheduleSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  scheduleType: { type: String, enum: ['standard', 'advising'], required: true },
  bachelorProjectSeason: { type: String, enum: ['Winter', 'Spring'] },
  bachelorProjectEligibilityCheckedAt: Date,
  status: { type: String, enum: ['draft', 'readyForStudentReview', 'processed'], default: 'draft' },
  version: { type: Number, min: 1, default: 1 },
  pendingRequestType: { type: String, trim: true },
  entries: {
    type: [ScheduleEntrySchema], default: [],
    validate: { validator: async (entries) => { try { await validateDailyPeriodLimit(entries); return true; } catch { return false; } }, message: 'A schedule may contain at most 5 periods per day' }
  },
  slotChangeRequests: { type: [SlotChangeRequestSchema], default: [] },
  mandatoryCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
  additionalCourseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
  additionalCoursesApprovalStatus: { type: String, enum: ['notRequired', 'pending', 'approved', 'rejected'], default: 'notRequired' },
  // Req 74: courses added to an unfinished draft whose teaching groups are not assigned yet.
  pendingCourseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
  blockingIssues: [{ type: String, trim: true }],
  lastSavedBy: { type: String, trim: true },
  lastSavedAt: Date,
  reviewedBy: { type: String, trim: true },
  reviewedAt: Date
}, { timestamps: true });

StudentScheduleSchema.index({ student: 1, term: 1, status: 1 });
module.exports = mongoose.model('StudentSchedule', StudentScheduleSchema);
