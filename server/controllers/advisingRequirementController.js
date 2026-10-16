const mongoose = require('mongoose');
const User = require('../models/User');
const AcademicTerm = require('../models/AcademicTerm');
const { sendMail } = require('../services/mailer');

exports.recordAcademicStanding = async (req, res) => {
  const { termId, academicStanding } = req.body || {};
  if (!mongoose.isValidObjectId(termId)) return res.status(400).json({ message: 'A valid termId is required' });
  if (!['Good Academic Standing', 'Probation'].includes(academicStanding)) {
    return res.status(400).json({ message: 'academicStanding must be Good Academic Standing or Probation' });
  }
  try {
    const student = await User.findOne({
      $or: [{ _id: mongoose.isValidObjectId(req.params.studentId) ? req.params.studentId : null }, { studentId: req.params.studentId }],
      role: { $in: ['normalStudent', 'advisingStudent'] }
    });
    if (!student) return res.status(404).json({ message: 'Student not found' });
    const term = await AcademicTerm.findById(termId).lean();
    if (!term) return res.status(404).json({ message: 'Academic term not found' });

    const history = student.academicStandingHistory || [];
    let record = history.find((item) => String(item.term) === String(term._id));
    if (record) record.standing = academicStanding;
    else {
      student.academicStandingHistory.push({ term: term._id, standing: academicStanding });
      record = student.academicStandingHistory[student.academicStandingHistory.length - 1];
    }
    student.academicStanding = academicStanding;

    let warningEmailStatus = null;
    if (academicStanding === 'Probation' && !record.warningSentAt) {
      const previousTerm = await AcademicTerm.findOne({ termStart: { $lt: term.termStart } }).sort({ termStart: -1 }).select('_id').lean();
      const previousRecord = previousTerm && history.find((item) => String(item.term) === String(previousTerm._id));
      if (previousRecord?.standing === 'Probation') {
        warningEmailStatus = await sendMail({
          to: student.email,
          subject: 'Academic probation warning',
          text: `Dear ${student.fullName},\n\nYou have remained on probation for two consecutive semesters. If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your advisor for support.\n\nGUC Advising`
        });
        if (warningEmailStatus !== 'failed') record.warningSentAt = new Date();
      }
    }
    await student.save();
    res.json({ message: 'Academic standing recorded for the term', studentId: student.studentId, termId: term._id, academicStanding, warningEmailStatus });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to record academic standing' });
  }
};
