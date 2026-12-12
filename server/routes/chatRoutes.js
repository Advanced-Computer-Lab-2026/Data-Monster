const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listMessages, sendMessage, deleteMessage, listAdvisorMessages, sendAdvisorMessage, deleteAdvisorMessage } = require('../controllers/chatController');
const router = express.Router();
router.use(protect);
router.get('/advisor/me', allowRoles('advisingStudent'), listAdvisorMessages);
router.post('/advisor/me', allowRoles('advisingStudent'), sendAdvisorMessage);
router.delete('/advisor/me/:id', allowRoles('advisingStudent'), deleteAdvisorMessage);
router.get('/advisor/:studentId', allowRoles('advisor'), listAdvisorMessages);
router.post('/advisor/:studentId', allowRoles('advisor'), sendAdvisorMessage);
router.delete('/advisor/:studentId/:id', allowRoles('advisor'), deleteAdvisorMessage);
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
