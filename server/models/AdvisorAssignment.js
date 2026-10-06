const mongoose = require('mongoose');

// One row per advisor-assignment change for an advising student. Rows are never
// deleted or edited, so a student's advisor history survives reassignment and
// advisor removal (Req 14). Advisor name/email are snapshotted for the same reason.
const AdvisorAssignmentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  studentId: { type: String, required: true, trim: true },
  action: { type: String, enum: ['assigned', 'reassigned', 'unassigned'], required: true },
  advisorEmail: { type: String, trim: true, lowercase: true },
  advisorName: { type: String, trim: true },
  previousAdvisorEmail: { type: String, trim: true, lowercase: true },
  previousAdvisorName: { type: String, trim: true },
  reason: { type: String, trim: true },
  performedByEmail: { type: String, trim: true, lowercase: true },
  performedByName: { type: String, trim: true }
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = mongoose.model('AdvisorAssignment', AdvisorAssignmentSchema);
