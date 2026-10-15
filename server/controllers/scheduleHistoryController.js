const mongoose = require('mongoose');
const User = require('../models/User');
const ScheduleHistory = require('../models/ScheduleHistory');

exports.listGlobalScheduleHistory = async (_req, res) => {
  try {
    const advisingStudents = await User.find({ role: 'advisingStudent' }).distinct('_id');
    const history = await ScheduleHistory.find({ student: { $in: advisingStudents } }).sort({ occurredAt: -1 }).lean();
    res.json({ count: history.length, history });
  } catch { res.status(500).json({ message: 'Unable to retrieve schedule history' }); }
};

exports.listStudentScheduleHistory = async (req, res) => {
  try {
    const student = await User.findOne({
      ...(mongoose.isValidObjectId(req.params.studentId) ? { _id: req.params.studentId } : { studentId: req.params.studentId }),
      role: 'advisingStudent'
    }).select('_id studentId fullName');
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    const history = await ScheduleHistory.find({ student: student._id }).sort({ occurredAt: -1 }).lean();
    res.json({ student: { id: student._id, studentId: student.studentId, fullName: student.fullName }, count: history.length, history });
  } catch { res.status(500).json({ message: 'Unable to retrieve student schedule history' }); }
};
