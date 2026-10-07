const mongoose = require('mongoose');

const ScheduleEntrySchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  offering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, required: true }
}, { _id: false });

const StandardScheduleTemplateSchema = new mongoose.Schema({
  major: { type: String, required: true, enum: ['CS', 'DMET'] },
  semester: { type: Number, required: true, min: 1, max: 10 },
  studyGroup: { type: String, required: true, trim: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  entries: { type: [ScheduleEntrySchema], default: [] }
}, { timestamps: true });

StandardScheduleTemplateSchema.index({ major: 1, semester: 1, studyGroup: 1, term: 1 }, { unique: true });
module.exports = mongoose.model('StandardScheduleTemplate', StandardScheduleTemplateSchema);
