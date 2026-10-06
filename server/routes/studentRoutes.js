const express = require('express');
const {
  listStudents,
  getStudentDetails,
  getAcademicHistory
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

router.get(
  '/:studentId/history',
  protect,
  allowRoles('coordinator', 'administrator', 'advisingStudent', 'normalStudent'),
  getAcademicHistory
);

module.exports = router;