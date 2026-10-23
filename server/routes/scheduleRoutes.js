const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const {
  getScheduleOptions, getAdvisingAssignmentOptions, listTemplates, saveTemplate, saveStudentSchedule,
  markReadyForReview, processSchedule, assignStandardTemplate, getAdvisingDraftOptions, saveAdvisingDraft,
  getAdvisingDraft, removeAdvisingDraftCourse
} = require('../controllers/scheduleController');
const { listEligibleCourses, getCourseSlots, changeAssignedSlot, removeAssignedSlot, getBachelorProjectEligibility, setBachelorProjectSeason } = require('../controllers/advisingScheduleController');
const { listGlobalScheduleHistory } = require('../controllers/scheduleHistoryController');
const { getProcessedAdvisingSchedule, reopenAdvisingSchedule } = require('../controllers/scheduleReopenController');

const router = express.Router();
router.use(protect);
router.get('/options', allowRoles('coordinator'), getScheduleOptions);
router.get('/history', allowRoles('coordinator', 'administrator'), listGlobalScheduleHistory);
router.get('/advising-assignment-options', allowRoles('advisor', 'coordinator'), getAdvisingAssignmentOptions);
router.get('/templates', allowRoles('coordinator'), listTemplates);
router.put('/templates', allowRoles('coordinator'), saveTemplate);
router.put('/students/:studentId', allowRoles('advisor', 'coordinator'), saveStudentSchedule);
router.get('/advising/:studentId/options', allowRoles('advisor', 'coordinator'), getAdvisingDraftOptions);
router.put('/advising/:studentId/draft', allowRoles('advisor', 'coordinator'), saveAdvisingDraft);
router.get('/advising/:studentId/draft', allowRoles('advisor', 'coordinator'), getAdvisingDraft);
router.delete('/advising/:studentId/draft/courses/:courseId', allowRoles('advisor', 'coordinator'), removeAdvisingDraftCourse);
router.put('/students/:studentId/standard-template', allowRoles('coordinator'), assignStandardTemplate);
router.patch('/students/:studentId/ready-for-review', allowRoles('advisor', 'coordinator'), markReadyForReview);
router.patch('/students/:studentId/process', allowRoles('advisor', 'coordinator'), processSchedule);
router.get('/advising/:studentId/processed', allowRoles('advisor', 'coordinator'), getProcessedAdvisingSchedule);
router.patch('/advising/:studentId/reopen', allowRoles('advisor', 'coordinator'), reopenAdvisingSchedule);
router.get('/advising/:studentId/eligible-courses', allowRoles('advisor', 'coordinator'), listEligibleCourses);
router.get('/advising/:studentId/courses/:courseId/slots', allowRoles('advisor', 'coordinator'), getCourseSlots);
router.get('/advising/:studentId/bachelor-project-eligibility', allowRoles('advisor', 'coordinator'), getBachelorProjectEligibility);
router.patch('/advising/:studentId/bachelor-project', allowRoles('advisor', 'coordinator'), setBachelorProjectSeason);
router.put('/advising/:studentId/slot', allowRoles('advisor', 'coordinator'), changeAssignedSlot);
router.delete('/advising/:studentId/slot', allowRoles('advisor', 'coordinator'), removeAssignedSlot);
module.exports = router;
