const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const {
  getScheduleOptions, getAdvisingAssignmentOptions, listTemplates, saveTemplate, saveStudentSchedule,
  markReadyForReview, processSchedule, decideSlotChangeRequest, assignStandardTemplate
} = require('../controllers/scheduleController');

const router = express.Router();
router.use(protect);
router.get('/options', allowRoles('coordinator'), getScheduleOptions);
router.get('/advising-assignment-options', allowRoles('advisor', 'coordinator'), getAdvisingAssignmentOptions);
router.get('/templates', allowRoles('coordinator'), listTemplates);
router.put('/templates', allowRoles('coordinator'), saveTemplate);
router.put('/students/:studentId', allowRoles('advisor', 'coordinator'), saveStudentSchedule);
router.put('/students/:studentId/standard-template', allowRoles('coordinator'), assignStandardTemplate);
router.patch('/students/:studentId/ready-for-review', allowRoles('advisor', 'coordinator'), markReadyForReview);
router.patch('/students/:studentId/process', allowRoles('coordinator'), processSchedule);
router.patch('/:scheduleId/slot-change-requests/:requestId/decision', allowRoles('advisor', 'coordinator'), decideSlotChangeRequest);
module.exports = router;
