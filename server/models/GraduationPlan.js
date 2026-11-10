const mongoose = require('mongoose');

const GraduationPlanSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // 'accepted' is reserved for the Coordinator's decision (Req 113).
  status: { type: String, enum: ['draft', 'submitted', 'accepted'], default: 'draft', index: true },
  submittedAt: { type: Date, default: null },
  decisionNote: { type: String, trim: true, maxlength: 1000, default: '' },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  decidedAt: { type: Date, default: null },
  // Req 110: the Advisor who submitted the plan.
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignments: [{
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true }
  }],
  waivedCourseCodes: [{ type: String, uppercase: true, trim: true }],
  approvedExitExam: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentActionRequest' },
  allowedCreditHours: { type: Number, required: true, min: 0 }
}, { timestamps: true });

module.exports = mongoose.model('GraduationPlan', GraduationPlanSchema);
