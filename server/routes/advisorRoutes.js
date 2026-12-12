const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listAdvisingStudents, getAdvisingStudent } = require('../controllers/advisorController');
const { listAdvisorSlotChanges, decideSlotChange } = require('../controllers/workflowController');
const { getGraduationPlanOptions, saveGraduationPlan, deleteGraduationPlan, submitGraduationPlan, createExitExamRequest, listSubmittedGraduationPlans, getSubmittedGraduationPlan } = require('../controllers/graduationPlanController');
const { createMandatoryRemovalRequest, listMandatoryRemovalRequests } = require('../controllers/mandatoryRemovalController');
const { getExtraHoursOptions, createExtraHoursRequest, listAdvisorExtraHoursRequests, withdrawExtraHoursRequest } = require('../controllers/extraHoursRequestController');
const { listWindows, createWindow, deleteWindow, listAdvisorBookings, decideBooking, deleteAdvisorBooking } = require('../controllers/officeHoursController');

const router = express.Router();

router.use(protect, allowRoles('advisor'));
router.get('/advising-students', listAdvisingStudents);
router.get('/students', listAdvisingStudents);
router.get('/students/:id', getAdvisingStudent);
// Req 110: plans this Advisor submitted. Must stay above '/graduation-plans/:studentId'.
router.get('/graduation-plans/submitted', listSubmittedGraduationPlans);
router.get('/graduation-plans/submitted/:planId', getSubmittedGraduationPlan);
router.get('/graduation-plans/:studentId', getGraduationPlanOptions);
router.put('/graduation-plans/:studentId', saveGraduationPlan);
router.delete('/graduation-plans/:studentId', deleteGraduationPlan);
router.post('/graduation-plans/:studentId/submit', submitGraduationPlan);
router.post('/advising-students/:studentId/exit-exam-requests', createExitExamRequest);
router.get('/slot-change-requests', listAdvisorSlotChanges);
router.patch('/slot-change-requests/:requestId/decision', decideSlotChange);
router.post('/advising-students/:studentId/mandatory-course-removals', createMandatoryRemovalRequest);
router.get('/mandatory-course-removals', listMandatoryRemovalRequests);
router.get('/advising-students/:studentId/extra-hours-options', getExtraHoursOptions);
router.post('/advising-students/:studentId/extra-hours-requests', createExtraHoursRequest);
router.get('/extra-hours-requests', listAdvisorExtraHoursRequests); // Req 96
router.patch('/extra-hours-requests/:requestId/withdraw', withdrawExtraHoursRequest); // Req 96
router.get('/office-hours/windows', listWindows);
router.post('/office-hours/windows', createWindow);
router.delete('/office-hours/windows/:windowId', deleteWindow);
router.get('/office-hours/bookings', listAdvisorBookings);
router.patch('/office-hours/bookings/:bookingId/decision', decideBooking);
router.delete('/office-hours/bookings/:bookingId', deleteAdvisorBooking);

module.exports = router;
