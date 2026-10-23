const express = require('express');
const {
  protect,
  allowRoles
} = require('../middleware/authMiddleware');
const {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
  assignAdvisor,
  advisorHistory,
  listAdvisingStudents
} = require('../controllers/advisorController');
const { listCoordinatorExitExamRequests, decideExitExamRequest } = require('../controllers/studentActionRequestController');
const { getWorkflowDashboard } = require('../controllers/workflowController');

const router = express.Router();

router.use(protect, allowRoles('coordinator'));

router.get('/advisors', listAdvisors);
router.get('/workflow-dashboard', getWorkflowDashboard);
router.get('/exit-exam-requests', listCoordinatorExitExamRequests);
router.patch('/exit-exam-requests/:requestId/decision', decideExitExamRequest);
router.get('/advisors/lookup', lookupAdvisor);
router.post('/advisors', addAdvisor);
router.delete('/advisors/:email', removeAdvisor);
router.get('/advising-students', listAdvisingStudents);
router.put('/students/:studentId/advisor', assignAdvisor);
router.get('/students/:studentId/advisor-history', advisorHistory);

module.exports = router;
