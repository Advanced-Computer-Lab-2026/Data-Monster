const mongoose = require('mongoose');

// Audit trail of advisors being added to / removed from the advising system.
const AdvisorRosterEventSchema = new mongoose.Schema({
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  advisorEmail: { type: String, required: true, trim: true, lowercase: true },
  advisorName: { type: String, required: true, trim: true },
  action: { type: String, enum: ['added', 'removed'], required: true },
  unassignedStudentCount: { type: Number, default: 0 },
  emailStatus: { type: String, enum: ['sent', 'logged', 'failed'], required: true },
  performedByEmail: { type: String, trim: true, lowercase: true },
  performedByName: { type: String, trim: true }
}, { timestamps: { createdAt: true, updatedAt: false } });

module.exports = mongoose.model('AdvisorRosterEvent', AdvisorRosterEventSchema);
