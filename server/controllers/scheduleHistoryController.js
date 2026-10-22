const mongoose = require('mongoose');
const User = require('../models/User');
const ScheduleHistory = require('../models/ScheduleHistory');

exports.listGlobalScheduleHistory = async (req, res) => {
  try {
    const advisingStudents = await User.find({ role: 'advisingStudent' }).distinct('_id');
    const filter = { student: { $in: advisingStudents } };
    const search = String(req.query.search || '').trim();
    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchableFields = ['studentId', 'staffName', 'staffEmail'];
      if (req.query.searchBy && !searchableFields.includes(req.query.searchBy)) return res.status(400).json({ message: 'Search by must be studentId, staffName or staffEmail' });
      if (req.query.searchBy) filter[req.query.searchBy] = { $regex: escapedSearch, $options: 'i' };
      else filter.$or = searchableFields.map((field) => ({ [field]: { $regex: escapedSearch, $options: 'i' } }));
    }
    if (req.query.action) {
      if (!['processed', 'reopened'].includes(req.query.action)) return res.status(400).json({ message: 'Action must be processed or reopened' });
      filter.action = req.query.action;
    }
    const occurredAt = {};
    if (req.query.startDate) {
      const startDate = new Date(`${req.query.startDate}T00:00:00.000Z`);
      if (Number.isNaN(startDate.getTime()) || startDate.toISOString().slice(0, 10) !== req.query.startDate) return res.status(400).json({ message: 'Start date must be a valid date' });
      occurredAt.$gte = startDate;
    }
    if (req.query.endDate) {
      const endDate = new Date(`${req.query.endDate}T00:00:00.000Z`);
      if (Number.isNaN(endDate.getTime()) || endDate.toISOString().slice(0, 10) !== req.query.endDate) return res.status(400).json({ message: 'End date must be a valid date' });
      endDate.setUTCDate(endDate.getUTCDate() + 1);
      occurredAt.$lt = endDate;
    }
    if (occurredAt.$gte && occurredAt.$lt && occurredAt.$gte >= occurredAt.$lt) return res.status(400).json({ message: 'Start date must be on or before end date' });
    if (Object.keys(occurredAt).length) filter.occurredAt = occurredAt;
    const history = await ScheduleHistory.find(filter).sort({ occurredAt: -1 }).lean();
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
