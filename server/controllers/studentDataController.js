const mongoose = require('mongoose');
const User = require('../models/User');
const Notification = require('../models/Notification');
const StudentActionRequest = require('../models/StudentActionRequest');
const { notifyUser } = require('../services/notifications');
const WalletTransaction = require('../models/WalletTransaction');

const studentRoles = ['normalStudent', 'advisingStudent'];
const findStudent = async (studentId) => {
  if (mongoose.isValidObjectId(studentId)) {
    const byId = await User.findOne({ _id: studentId, role: { $in: studentRoles } });
    if (byId) return byId;
  }
  return User.findOne({ studentId, role: { $in: studentRoles } });
};

exports.updateStudentProfile = async (req, res) => {
  const allowed = ['fullName', 'email', 'studentId', 'studentType', 'faculty', 'major', 'currentSemester', 'studyGroup', 'gpa', 'academicStanding'];
  const body = req.body || {};
  const updates = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key)));
  if (!Object.keys(updates).length || Object.keys(body).some((key) => !allowed.includes(key))) {
    return res.status(400).json({ message: 'Provide only editable student profile fields: ' + allowed.join(', ') });
  }
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (updates.email !== undefined) updates.email = String(updates.email).trim().toLowerCase();
    const uniqueFields = [
      ...(updates.email ? [{ email: updates.email }] : []),
      ...(updates.studentId ? [{ studentId: updates.studentId }] : [])
    ];
    if (uniqueFields.length) {
      const conflicts = await User.findOne({ _id: { $ne: student._id }, $or: uniqueFields });
      if (conflicts) return res.status(409).json({ message: 'Email or studentId is already in use' });
    }
    Object.assign(student, updates);
    await student.save();
    res.status(200).json({ message: 'Student profile updated', profile: {
      id: student._id, fullName: student.fullName, email: student.email, studentId: student.studentId,
      studentType: student.studentType, faculty: student.faculty, major: student.major,
      currentSemester: student.currentSemester, studyGroup: student.studyGroup, gpa: student.gpa,
      academicStanding: student.academicStanding
    } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'Email or studentId is already in use' });
    if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to update student profile' });
  }
};

exports.listStudentWallet = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.role !== 'advisingStudent') return res.status(400).json({ message: 'Wallet is available to advising students only' });
    const transactions = await WalletTransaction.find({ user: student._id }).sort({ createdAt: -1, _id: -1 }).lean();
    res.status(200).json({ balance: transactions[0]?.balanceAfter || 0, transactions });
  } catch { res.status(500).json({ message: 'Unable to retrieve wallet' }); }
};

exports.addStudentWalletTransaction = async (req, res) => {
  const { type, amount, relatedType, relatedId, description } = req.body || {};
  if (!['payment', 'refund'].includes(type) || !Number.isFinite(amount) || amount <= 0 || !['request', 'payment'].includes(relatedType) || !String(relatedId || '').trim()) {
    return res.status(400).json({ message: 'type (payment/refund), positive amount, relatedType (request/payment), and relatedId are required' });
  }
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (student.role !== 'advisingStudent') return res.status(400).json({ message: 'Wallet is available to advising students only' });
    const latest = await WalletTransaction.findOne({ user: student._id }).sort({ createdAt: -1, _id: -1 }).lean();
    const balance = (latest?.balanceAfter || 0) + (type === 'refund' ? amount : -amount);
    if (balance < 0) return res.status(400).json({ message: 'Payment exceeds the current wallet balance' });
    const transaction = await WalletTransaction.create({ user: student._id, type, amount, relatedType, relatedId: String(relatedId).trim(), description, balanceAfter: balance });
    if (relatedType === 'request') {
      const requestType = type === 'payment' ? 'deferredCharge' : 'financialReversal';
      await StudentActionRequest.updateOne({ _id: relatedId, student: student._id, type: requestType, status: 'approved' }, { $set: { status: 'settled' } });
    }
    await notifyUser(student, type === 'payment' ? 'Payment recorded' : 'Refund recorded', `${type === 'payment' ? 'A payment' : 'A refund'} of ${amount} was recorded. Your wallet balance is ${balance}.`);
    res.status(201).json({ message: 'Wallet transaction added', balance, transaction });
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to add wallet transaction' });
  }
};

exports.listStudentNotifications = async (req, res) => {
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    const notifications = await Notification.find({ user: student._id }).sort({ createdAt: -1 }).lean();
    res.status(200).json({ notifications });
  } catch { res.status(500).json({ message: 'Unable to retrieve notifications' }); }
};

exports.addStudentNotification = async (req, res) => {
  const { title, message } = req.body || {};
  if (typeof title !== 'string' || !title.trim() || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ message: 'title and message are required' });
  }
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    const notification = await Notification.create({ user: student._id, title: title.trim(), message: message.trim() });
    res.status(201).json({ message: 'Notification added', notification });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ message: error.message });
    res.status(500).json({ message: 'Unable to add notification' });
  }
};

exports.updateStudentNotification = async (req, res) => {
  const body = req.body || {};
  const updates = {};
  for (const field of ['title', 'message']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string' || !body[field].trim()) return res.status(400).json({ message: field + ' must be a non-empty string' });
      updates[field] = body[field].trim();
    }
  }
  if (body.isRead !== undefined) {
    if (typeof body.isRead !== 'boolean') return res.status(400).json({ message: 'isRead must be a boolean' });
    updates.isRead = body.isRead;
  }
  if (!Object.keys(updates).length || Object.keys(body).some((key) => !['title', 'message', 'isRead'].includes(key))) {
    return res.status(400).json({ message: 'Provide title, message, and/or isRead only' });
  }
  if (!mongoose.isValidObjectId(req.params.notificationId)) return res.status(400).json({ message: 'A valid notification ID is required' });
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, user: student._id }, { $set: updates }, { new: true, runValidators: true }
    ).lean();
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    res.status(200).json({ message: 'Notification updated', notification });
  } catch { res.status(500).json({ message: 'Unable to update notification' }); }
};

exports.deleteStudentNotification = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.notificationId)) {
    return res.status(400).json({ message: 'A valid notification ID is required' });
  }
  try {
    const student = await findStudent(req.params.studentId);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    const notification = await Notification.findOneAndDelete({
      _id: req.params.notificationId,
      user: student._id
    });
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    res.status(200).json({ message: 'Notification deleted', notificationId: notification._id });
  } catch {
    res.status(500).json({ message: 'Unable to delete notification' });
  }
};
