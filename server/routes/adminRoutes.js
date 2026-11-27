const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listCourses, createCourse, updateCourse, deleteCourse, listTerms, createTerm, updateTerm, updateUserAccountStatus } = require('../controllers/adminController');
const { listOfferings, createOffering, updateOffering, deleteOffering, updateSlot, deleteSlot, duplicateOfferings } = require('../controllers/offeringController');
const { importCourses } = require('../controllers/courseImportController');
const {
  updateStudentProfile,
  listStudentWallet,
  addStudentWalletTransaction,
  listStudentNotifications,
  addStudentNotification,
  updateStudentNotification,
  deleteStudentNotification
} = require('../controllers/studentDataController');
const { recordAcademicStanding } = require('../controllers/advisingRequirementController');
const { listExtraHoursFinancialRecords, getExtraHoursFinancialRecord, exportExtraHoursFinancialRecords } = require('../controllers/extraHoursFinancialController');
const { decideCoordinatorRequest } = require('../controllers/actionRequestController');

const router = express.Router();
router.use(protect);
router.patch('/users/:userId/status', allowRoles('administrator', 'coordinator'), updateUserAccountStatus);
router.use(allowRoles('administrator'));
router.patch('/students/:studentId/profile', updateStudentProfile);
router.put('/students/:studentId/academic-standing', recordAcademicStanding);
router.get('/students/:studentId/wallet', listStudentWallet);
router.post('/students/:studentId/wallet/transactions', addStudentWalletTransaction);
router.get('/students/:studentId/notifications', listStudentNotifications);
router.post('/students/:studentId/notifications', addStudentNotification);
router.patch('/students/:studentId/notifications/:notificationId', updateStudentNotification);
router.delete('/students/:studentId/notifications/:notificationId', deleteStudentNotification);
router.get('/courses', listCourses);
router.post('/courses', createCourse);
router.put('/courses/:id', updateCourse);
router.delete('/courses/:id', deleteCourse);
router.post('/courses/import', express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' }), importCourses);
router.get('/terms', listTerms);
router.post('/terms', createTerm);
router.patch('/terms/:id', updateTerm);
router.get('/offerings', listOfferings);
router.get('/extra-hours-financial-records', listExtraHoursFinancialRecords); // Req 101
router.get('/extra-hours-financial-records/export', exportExtraHoursFinancialRecords); // Req 127
router.get('/extra-hours-financial-records/:requestId', getExtraHoursFinancialRecord); // Req 101
router.patch('/action-requests/:requestId/decision', decideCoordinatorRequest); // Req 102 financial reversals and admin decisions
router.post('/offerings/duplicate', duplicateOfferings);
router.post('/offerings', createOffering);
router.patch('/offerings/:offeringId', updateOffering);
router.delete('/offerings/:offeringId', deleteOffering);
router.put('/offerings/:offeringId/slots/:slotId', updateSlot);
router.delete('/offerings/:offeringId/slots/:slotId', deleteSlot);

module.exports = router;
