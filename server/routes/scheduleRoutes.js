const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const {
  getScheduleOptions, listTemplates, saveTemplate, saveStudentSchedule,
  markReadyForReview, processSchedule, assignStandardTemplate, getAdvisingDraftOptions, saveAdvisingDraft
} = require('../controllers/scheduleController');
const { listGlobalScheduleHistory } = require('../controllers/scheduleHistoryController');

const router = express.Router();
router.use(protect);
router.get('/options', allowRoles('coordinator'), getScheduleOptions);
router.get('/history', allowRoles('coordinator', 'administrator'), listGlobalScheduleHistory);
router.get('/templates', allowRoles('coordinator'), listTemplates);
router.put('/templates', allowRoles('coordinator'), saveTemplate);
router.put('/students/:studentId', allowRoles('advisor', 'coordinator'), saveStudentSchedule);
router.get('/advising/:studentId/options', allowRoles('advisor', 'coordinator'), getAdvisingDraftOptions);
router.put('/advising/:studentId/draft', allowRoles('advisor', 'coordinator'), saveAdvisingDraft);
router.put('/students/:studentId/standard-template', allowRoles('coordinator'), assignStandardTemplate);
router.patch('/students/:studentId/ready-for-review', allowRoles('advisor', 'coordinator'), markReadyForReview);
router.patch('/students/:studentId/process', allowRoles('coordinator'), processSchedule);
module.exports = router;
