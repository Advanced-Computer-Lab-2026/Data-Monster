const mongoose = require('mongoose');
const User = require('../models/User');
const Notification = require('../models/Notification');
const WalletTransaction = require('../models/WalletTransaction');

const STUDENT_ROLES = ['normalStudent', 'advisingStudent'];

exports.getMyProfile = async (req, res) => {
  try {
    const user = req.user;
    const profile = { fullName: user.fullName, email: user.email, role: user.role };

    if (STUDENT_ROLES.includes(user.role)) {
      const advisor = user.assignedAdvisorEmail
        ? await User.findOne({ email: user.assignedAdvisorEmail, role: 'advisor' }).select('fullName email').lean()
        : null;
      Object.assign(profile, {
        studentId: user.studentId,
        studentType: user.studentType,
        faculty: user.faculty,
        major: user.major,
        currentSemester: user.currentSemester,
        studyGroup: user.studyGroup,
        gpa: user.gpa,
        academicStanding: user.academicStanding,
        assignedAdvisor: advisor ? { fullName: advisor.fullName, email: advisor.email } : null,
        scheduleStatus: user.workflowStatus || null
      });
    }

    res.status(200).json({ profile });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve profile' });
  }
};

exports.listMyNotifications = async (req, res) => {
  try {
    const notifications = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
    res.status(200).json({ notifications });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve notifications' });
  }
};

exports.markMyNotificationRead = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.notificationId)) {
      return res.status(400).json({ message: 'A valid notification ID is required' });
    }
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, user: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    ).lean();
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    res.status(200).json({ notification });
  } catch {
    res.status(500).json({ message: 'Unable to update notification' });
  }
};

exports.getMyWallet = async (req, res) => {
  if (req.user.role !== 'advisingStudent') {
    return res.status(403).json({ message: 'Wallet access is available to advising students only' });
  }
  try {
    const transactions = await WalletTransaction.find({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).lean();
    res.status(200).json({
      balance: transactions[0]?.balanceAfter || 0,
      transactions: transactions.map((transaction) => ({
        id: transaction._id,
        type: transaction.type,
        amount: transaction.amount,
        date: transaction.createdAt,
        relatedType: transaction.relatedType,
        relatedId: transaction.relatedId,
        description: transaction.description || '',
        resultingBalance: transaction.balanceAfter
      }))
    });
  } catch {
    res.status(500).json({ message: 'Unable to retrieve wallet' });
  }
};
