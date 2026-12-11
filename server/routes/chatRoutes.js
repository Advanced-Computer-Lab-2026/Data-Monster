const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listMessages, sendMessage, deleteMessage } = require('../controllers/chatController');
const router = express.Router();
router.use(protect);
router.get('/:room', (req, res, next) => {
  if (!['students', 'staff'].includes(req.params.room)) return res.status(404).json({ message: 'Chat room not found.' });
  return allowRoles(...(req.params.room === 'students' ? ['normalStudent', 'advisingStudent'] : ['advisor', 'coordinator', 'administrator']))(req, res, next);
}, listMessages);
router.post('/:room', (req, res, next) => {
  if (!['students', 'staff'].includes(req.params.room)) return res.status(404).json({ message: 'Chat room not found.' });
  return allowRoles(...(req.params.room === 'students' ? ['normalStudent', 'advisingStudent'] : ['advisor', 'coordinator', 'administrator']))(req, res, next);
}, sendMessage);
router.delete('/:room/:id', (req, res, next) => {
  if (!['students', 'staff'].includes(req.params.room)) return res.status(404).json({ message: 'Chat room not found.' });
  return allowRoles(...(req.params.room === 'students' ? ['normalStudent', 'advisingStudent'] : ['advisor', 'coordinator', 'administrator']))(req, res, next);
}, deleteMessage);
module.exports = router;
