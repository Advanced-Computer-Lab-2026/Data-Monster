const mongoose = require('mongoose');

const CourseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: ['core', 'elective', 'huma'], default: 'core' },
    faculty: { type: String, required: true, trim: true, uppercase: true, default: 'MET' },
    major: { type: String, required: true, trim: true, uppercase: true, default: 'MET' },
    recommendedSemester: { type: Number, min: 1, max: 10 },
    offeringSeasons: [{ type: String, enum: ['Winter', 'Spring', 'Summer'] }],
    contactHours: {
      lecture: { type: Number, default: 0, min: 0 },
      tutorial: { type: Number, default: 0, min: 0 },
      lab: { type: Number, default: 0, min: 0 }
    },
    creditHours: { type: Number, required: true, min: 0 },
    prerequisiteCodes: [{ type: String, trim: true, uppercase: true }],
    sourceNote: { type: String, trim: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Course', CourseSchema);
