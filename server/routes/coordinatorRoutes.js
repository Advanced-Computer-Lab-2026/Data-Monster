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
const { getWorkflowDashboard, listCoordinatorActionRequests, listExtraHoursRequests, getExtraHoursRequest, decideExtraHoursRequest } = require('../controllers/workflowController');
const { decideCoordinatorRequest } = require('../controllers/actionRequestController');
const { listMandatoryRemovalRequests } = require('../controllers/mandatoryRemovalController');
const { listExitExamRequests, decideExitExamRequest, listSubmittedGraduationPlans, getSubmittedGraduationPlan, decideGraduationPlan } = require('../controllers/graduationPlanController');
const { listExtraHoursFinancialRecords, getExtraHoursFinancialRecord, exportExtraHoursFinancialRecords } = require('../controllers/extraHoursFinancialController');

const router = express.Router();

router.use(protect, allowRoles('coordinator'));

router.get('/advisors', listAdvisors);
router.get('/advisors/lookup', lookupAdvisor);
router.post('/advisors', addAdvisor);
router.delete('/advisors/:email', removeAdvisor);
router.get('/advising-students', listAdvisingStudents);
router.put('/students/:studentId/advisor', assignAdvisor);
router.get('/students/:studentId/advisor-history', advisorHistory);
router.get('/workflow-dashboard', getWorkflowDashboard);
router.get('/action-requests', listCoordinatorActionRequests);
router.get('/extra-hours-requests', listExtraHoursRequests);
router.get('/extra-hours-financial-records', listExtraHoursFinancialRecords); // Req 98–100
router.get('/extra-hours-financial-records/export', exportExtraHoursFinancialRecords); // Req 127
router.get('/extra-hours-financial-records/:requestId', getExtraHoursFinancialRecord);
router.get('/extra-hours-requests/:requestId', getExtraHoursRequest);
router.patch('/extra-hours-requests/:requestId/decision', decideExtraHoursRequest); // Req 87
router.patch('/action-requests/:requestId/decision', decideCoordinatorRequest);
router.get('/mandatory-course-removals', listMandatoryRemovalRequests);
router.get('/exit-exam-requests', listExitExamRequests); // Req 109
router.patch('/exit-exam-requests/:requestId/decision', decideExitExamRequest); // Req 109
router.get('/graduation-plans', listSubmittedGraduationPlans); // Req 110 / 111
router.patch('/graduation-plans/:planId/decision', decideGraduationPlan); // Req 113
router.get('/graduation-plans/:planId', getSubmittedGraduationPlan); // Req 110

module.exports = router;
