const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { connect, callback, disconnect, sync } = require('../controllers/calendarController');
const router = express.Router();
router.get('/google/connect', protect, allowRoles('normalStudent', 'advisingStudent'), connect);
router.get('/google/callback', callback);
router.delete('/google', protect, allowRoles('normalStudent', 'advisingStudent'), disconnect);
router.post('/google/sync', protect, allowRoles('normalStudent', 'advisingStudent'), sync);
module.exports = router;
