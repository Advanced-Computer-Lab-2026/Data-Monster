const express = require('express');
const {
  listStudents,
  getStudentDetails
} = require('../controllers/studentController');
const {
  protect,
  allowRoles
} = require('../middleware/authMiddleware');

const router = express.Router();

router.get(
  '/',
  protect,
  allowRoles('coordinator', 'administrator'),
  listStudents
);

router.get(
  '/:studentId',
  protect,
  allowRoles('coordinator', 'administrator'),
  getStudentDetails
);

module.exports = router;