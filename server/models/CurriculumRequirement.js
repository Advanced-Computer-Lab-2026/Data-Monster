const mongoose = require('mongoose');

const CurriculumRequirementSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    major: { type: String, enum: ['ALL', 'CS', 'DMET'], required: true },
    semester: { type: Number, required: true, min: 1, max: 10 },
    kind: { type: String, enum: ['course', 'elective', 'seminar', 'bachelorProject'], required: true },
    label: { type: String, required: true, trim: true },
    courseCode: { type: String, trim: true, uppercase: true },
    creditHours: { type: Number, min: 0 },
    appliesTo: { type: String, enum: ['all', 'normalStudent', 'advisingStudent'], default: 'all' },
    sourceNote: { type: String, trim: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('CurriculumRequirement', CurriculumRequirementSchema);
