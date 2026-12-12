const express = require('express');
const {
  listStudents,
  getStudentDetails,
  getAcademicHistory
} = require('../controllers/studentController');
const { getStudentSchedule, getMyStudentSchedule, getScheduleExport, getWholeScheduleSwapOptions } = require('../controllers/scheduleController');
const { submitSlotChangeRequest, listMySlotChangeRequests, withdrawMySlotChangeRequest } = require('../controllers/advisingScheduleController');
const { createSwapRequest, listOpenSwapRequests, completeSwapRequest, listMySwapRequests, withdrawSwapRequest } = require('../controllers/swapRequestController');
const { submitActionRequest, listMyActionRequests, withdrawSlotChangeRequest } = require('../controllers/actionRequestController');
const { listMySchedulingRequests } = require('../controllers/studentSchedulingRequestController');
const { getPaymentOptions, payExtraHours, deferExtraHours, retryGatewayPayment, getExtraHoursHistory, listMyApprovedExtraHours, getApprovedExtraHours, downloadSettlementDocument, confirmStripeCheckoutReturn } = require('../controllers/extraHoursPaymentController');
const { listStudentScheduleHistory } = require('../controllers/scheduleHistoryController');
const { getMyAcceptedGraduationPlan } = require('../controllers/graduationPlanController');
const { listAvailability, createBooking, listStudentBookings, chooseAlternative, deleteStudentBooking } = require('../controllers/officeHoursController');
const {
  getTranscript,
  downloadTranscriptPdf,
  listAdvisingRoster
} = require('../controllers/transcriptController');
const { getMyGpa, getStudentGpa, getGpaOverview } = require('../controllers/gpaController');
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

// Req 88: Coordinator-approved extra-hours requests with their itemized cost.
// Must stay above '/:studentId' so "extra-hours" is not read as a student ID.
router.get('/extra-hours/approved', protect, allowRoles('advisingStudent'), listMyApprovedExtraHours);
router.get('/me/graduation-plan', protect, allowRoles('advisingStudent'), getMyAcceptedGraduationPlan);
router.get('/me/office-hours/availability', protect, allowRoles('advisingStudent'), listAvailability);
router.post('/me/office-hours/bookings', protect, allowRoles('advisingStudent'), createBooking);
router.get('/me/office-hours/bookings', protect, allowRoles('advisingStudent'), listStudentBookings);
router.patch('/me/office-hours/bookings/:bookingId/alternative', protect, allowRoles('advisingStudent'), chooseAlternative);
router.delete('/me/office-hours/bookings/:bookingId', protect, allowRoles('advisingStudent'), deleteStudentBooking);
router.get('/extra-hours/:requestId', protect, allowRoles('advisingStudent'), getApprovedExtraHours);

// GPA calculator. These must stay above '/:studentId' so "me" and "gpa-overview" are not read as student IDs.
router.get('/me/gpa', protect, allowRoles('normalStudent', 'advisingStudent'), getMyGpa);
router.get('/gpa-overview', protect, allowRoles('advisor', 'coordinator', 'administrator'), getGpaOverview);

// Must stay above '/:studentId' so "advising-roster" is not read as a student ID.
router.get(
  '/advising-roster',
  protect,
  allowRoles('advisor', 'coordinator'),
  listAdvisingRoster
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

router.get('/:studentId/schedule-history', protect, allowRoles('coordinator', 'administrator'), listStudentScheduleHistory);
router.post('/action-requests/me', protect, allowRoles('normalStudent', 'advisingStudent'), submitActionRequest);
router.get('/action-requests/me', protect, allowRoles('normalStudent', 'advisingStudent'), listMyActionRequests);
router.get('/scheduling-requests/me', protect, allowRoles('normalStudent', 'advisingStudent'), listMySchedulingRequests);
router.patch('/action-requests/me/:requestId/withdraw', protect, allowRoles('advisingStudent'), withdrawSlotChangeRequest);
router.get('/extra-hours/:requestId/payment-options', protect, allowRoles('advisingStudent'), getPaymentOptions);
router.get('/extra-hours/:requestId/settlement-document', protect, allowRoles('advisingStudent'), downloadSettlementDocument);
router.post('/extra-hours/:requestId/pay', protect, allowRoles('advisingStudent'), payExtraHours);
router.get('/extra-hours/:requestId/checkout-return', protect, allowRoles('advisingStudent'), confirmStripeCheckoutReturn);
router.post('/extra-hours/:requestId/defer', protect, allowRoles('advisingStudent'), deferExtraHours);
router.post('/extra-hours/:requestId/retry-gateway', protect, allowRoles('advisingStudent'), retryGatewayPayment);
router.get('/extra-hours/:requestId/history', protect, allowRoles('advisingStudent', 'advisor', 'coordinator', 'administrator'), getExtraHoursHistory);

// GPA calculator: calculated GPA, per-term GPA, probation target and honors progress
router.get('/:studentId/gpa', protect, allowRoles('normalStudent', 'advisingStudent', 'advisor', 'coordinator', 'administrator'), getStudentGpa);

// Req 55 - view the transcript for an attended academic year
router.get(
  '/:studentId/transcript',
  protect,
  allowRoles('normalStudent', 'advisingStudent', 'advisor', 'coordinator'),
  getTranscript
);

// Req 56 - download that transcript as a PDF
router.get(
  '/:studentId/transcript/pdf',
  protect,
  allowRoles('normalStudent', 'advisingStudent', 'advisor', 'coordinator'),
  downloadTranscriptPdf
);

router.get(
  '/me/schedule',
  protect,
  allowRoles('advisingStudent', 'normalStudent'),
  getMyStudentSchedule
);

router.get(
  '/:studentId/schedule',
  protect,
  allowRoles('coordinator', 'administrator', 'advisor', 'advisingStudent', 'normalStudent'),
  getStudentSchedule
);

router.get('/:studentId/schedule/export', protect, allowRoles('normalStudent', 'advisingStudent'), getScheduleExport);
router.get('/:studentId/schedule/swap-options', protect, allowRoles('normalStudent'), getWholeScheduleSwapOptions);
router.post('/:studentId/schedule/slot-change-requests', protect, allowRoles('advisingStudent'), submitSlotChangeRequest);
router.get('/:studentId/schedule/slot-change-requests', protect, allowRoles('advisingStudent'), listMySlotChangeRequests); // Req 41
router.patch('/:studentId/schedule/slot-change-requests/:requestId/withdraw', protect, allowRoles('advisingStudent'), withdrawMySlotChangeRequest); // Req 42
router.post('/:studentId/schedule/swap-requests', protect, allowRoles('normalStudent'), createSwapRequest);
router.get('/:studentId/schedule/swap-requests/open', protect, allowRoles('normalStudent'), listOpenSwapRequests);
router.post('/:studentId/schedule/swap-requests/:requestId/complete', protect, allowRoles('normalStudent'), completeSwapRequest);
router.get('/:studentId/schedule/swap-requests', protect, allowRoles('normalStudent'), listMySwapRequests);
router.patch('/:studentId/schedule/swap-requests/:requestId/withdraw', protect, allowRoles('normalStudent'), withdrawSwapRequest);

module.exports = router;