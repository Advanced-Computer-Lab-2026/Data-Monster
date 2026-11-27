const express = require('express');
const router = express.Router();
const { login, forgotPassword, resetPassword, logout } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authRateLimit } = require('../middleware/requestProtection');
const {
  getMyProfile,
  listMyNotifications,
  markMyNotificationRead,
  getMyWallet
} = require('../controllers/selfServiceController');

router.post('/login', authRateLimit, login);
router.get('/me', protect, getMyProfile);
router.get('/notifications', protect, listMyNotifications);
router.patch('/notifications/:notificationId/read', protect, markMyNotificationRead);
router.get('/wallet', protect, getMyWallet);
router.post('/forgot-password', authRateLimit, forgotPassword);
router.post('/reset-password', authRateLimit, resetPassword);
router.post('/logout', logout);

module.exports = router;
