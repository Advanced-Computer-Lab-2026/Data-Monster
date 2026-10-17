const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const {
  getScheduleOptions, listTemplates, saveTemplate, saveStudentSchedule,
  markReadyForReview, processSchedule, assignStandardTemplate
} = require('../controllers/scheduleController');
const { listEligibleCourses, getCourseSlots, changeAssignedSlot, removeAssignedSlot, getBachelorProjectEligibility, setBachelorProjectSeason } = require('../controllers/advisingScheduleController');

const router = express.Router();
router.use(protect);
router.get('/options', allowRoles('coordinator'), getScheduleOptions);
router.get('/templates', allowRoles('coordinator'), listTemplates);
router.put('/templates', allowRoles('coordinator'), saveTemplate);
router.put('/students/:studentId', allowRoles('advisor', 'coordinator'), saveStudentSchedule);
router.put('/students/:studentId/standard-template', allowRoles('coordinator'), assignStandardTemplate);
router.patch('/students/:studentId/ready-for-review', allowRoles('advisor', 'coordinator'), markReadyForReview);
router.patch('/students/:studentId/process', allowRoles('coordinator'), processSchedule);
router.get('/advising/:studentId/eligible-courses', allowRoles('advisor', 'coordinator'), listEligibleCourses);
router.get('/advising/:studentId/courses/:courseId/slots', allowRoles('advisor', 'coordinator'), getCourseSlots);
router.get('/advising/:studentId/bachelor-project-eligibility', allowRoles('advisor', 'coordinator'), getBachelorProjectEligibility);
router.patch('/advising/:studentId/bachelor-project', allowRoles('advisor', 'coordinator'), setBachelorProjectSeason);
router.put('/advising/:studentId/slot', allowRoles('advisor', 'coordinator'), changeAssignedSlot);
router.delete('/advising/:studentId/slot', allowRoles('advisor', 'coordinator'), removeAssignedSlot);
module.exports = router;
