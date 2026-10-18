const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listAdvisingStudents, getAdvisingStudent } = require('../controllers/advisorController');
const { listAdvisorSlotChanges, decideSlotChange } = require('../controllers/workflowController');
const { getGraduationPlanOptions, saveGraduationPlan, createExitExamRequest } = require('../controllers/graduationPlanController');
const { createMandatoryRemovalRequest, listMandatoryRemovalRequests } = require('../controllers/mandatoryRemovalController');

const router = express.Router();

router.use(protect, allowRoles('advisor'));
router.get('/advising-students', listAdvisingStudents);
router.get('/students', listAdvisingStudents);
router.get('/students/:id', getAdvisingStudent);
router.get('/graduation-plans/:studentId', getGraduationPlanOptions);
router.put('/graduation-plans/:studentId', saveGraduationPlan);
router.post('/advising-students/:studentId/exit-exam-requests', createExitExamRequest);
router.get('/slot-change-requests', listAdvisorSlotChanges);
router.patch('/slot-change-requests/:requestId/decision', decideSlotChange);
router.post('/advising-students/:studentId/mandatory-course-removals', createMandatoryRemovalRequest);
router.get('/mandatory-course-removals', listMandatoryRemovalRequests);

module.exports = router;
