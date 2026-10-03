const mongoose = require('mongoose');

const AcademicTermSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  academicYear: { type: String, required: true, trim: true },
  season: { type: String, enum: ['Winter', 'Spring', 'Summer'], required: true },
  termStart: { type: Date, required: true },
  termEnd: { type: Date, required: true },
  teachingStart: { type: Date, required: true },
  teachingEnd: { type: Date, required: true },
  advisingDeadline: { type: Date, required: true },
  wholeScheduleSwapDeadline: { type: Date, required: true }
}, { timestamps: true });

AcademicTermSchema.pre('validate', function validateTermDates() {
  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, wholeScheduleSwapDeadline } = this;
  if (termStart && termEnd && termStart > termEnd) this.invalidate('termEnd', 'Term end must be on or after term start');
  if (termStart && teachingStart && teachingStart < termStart) this.invalidate('teachingStart', 'Teaching cannot start before the term');
  if (termEnd && teachingEnd && teachingEnd > termEnd) this.invalidate('teachingEnd', 'Teaching cannot end after the term');
  if (teachingStart && teachingEnd && teachingStart > teachingEnd) this.invalidate('teachingEnd', 'Teaching end must be on or after teaching start');
  if (termStart && advisingDeadline && advisingDeadline < termStart) this.invalidate('advisingDeadline', 'Advising deadline cannot be before the term');
  if (termEnd && advisingDeadline && advisingDeadline > termEnd) this.invalidate('advisingDeadline', 'Advising deadline cannot be after the term');
  if (termStart && wholeScheduleSwapDeadline && wholeScheduleSwapDeadline < termStart) this.invalidate('wholeScheduleSwapDeadline', 'Swap deadline cannot be before the term');
  if (termEnd && wholeScheduleSwapDeadline && wholeScheduleSwapDeadline > termEnd) this.invalidate('wholeScheduleSwapDeadline', 'Swap deadline cannot be after the term');
});

module.exports = mongoose.model('AcademicTerm', AcademicTermSchema);
