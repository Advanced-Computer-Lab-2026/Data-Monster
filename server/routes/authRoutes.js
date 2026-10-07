const express = require('express');
const router = express.Router();
const { login, forgotPassword, resetPassword, logout } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const {
  getMyProfile,
  listMyNotifications,
  markMyNotificationRead,
  getMyWallet
} = require('../controllers/selfServiceController');

router.post('/login', login);
router.get('/me', protect, getMyProfile);
router.get('/notifications', protect, listMyNotifications);
router.patch('/notifications/:notificationId/read', protect, markMyNotificationRead);
router.get('/wallet', protect, getMyWallet);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/logout', logout);

module.exports = router;
