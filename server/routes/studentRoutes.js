const express = require('express');
const {
  listStudents,
  getStudentDetails,
  getAcademicHistory
} = require('../controllers/studentController');
const { getStudentSchedule, getScheduleExport, getWholeScheduleSwapOptions } = require('../controllers/scheduleController');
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

router.get(
  '/:studentId/schedule',
  protect,
  allowRoles('coordinator', 'administrator', 'advisor', 'advisingStudent', 'normalStudent'),
  getStudentSchedule
);

router.get('/:studentId/schedule/export', protect, allowRoles('normalStudent', 'advisingStudent'), getScheduleExport);
router.get('/:studentId/schedule/swap-options', protect, allowRoles('normalStudent'), getWholeScheduleSwapOptions);

module.exports = router;
