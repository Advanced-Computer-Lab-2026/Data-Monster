const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listAdvisingStudents } = require('../controllers/advisorController');

const router = express.Router();

router.use(protect, allowRoles('advisor'));
router.get('/advising-students', listAdvisingStudents);

module.exports = router;