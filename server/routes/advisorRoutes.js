const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listAdvisingStudents, getAdvisingStudent } = require('../controllers/advisorController');

const router = express.Router();

router.use(protect, allowRoles('advisor'));
router.get('/advising-students', listAdvisingStudents);
router.get('/students', listAdvisingStudents);
router.get('/students/:id', getAdvisingStudent);

module.exports = router;
