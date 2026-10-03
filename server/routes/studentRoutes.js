const express = require('express');
const { listStudents } = require('../controllers/studentController');
const { protect, allowRoles } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', protect, allowRoles('coordinator', 'administrator'), listStudents);

module.exports = router;
