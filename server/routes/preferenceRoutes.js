const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listTerms, getMyPreferences, saveMyPreferences, getStudentPreferences } = require('../controllers/preferenceController');

const router = express.Router();
router.use(protect);

router.get('/terms', allowRoles('advisingStudent', 'advisor', 'coordinator'), listTerms);
router.get('/me', allowRoles('advisingStudent'), getMyPreferences);
router.put('/me', allowRoles('advisingStudent'), saveMyPreferences);
router.get('/students/:studentId', allowRoles('advisor', 'coordinator'), getStudentPreferences);

module.exports = router;