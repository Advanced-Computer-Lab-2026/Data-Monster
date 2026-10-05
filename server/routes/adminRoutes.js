const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listCourses, createCourse, listTerms, createTerm } = require('../controllers/adminController');
const { listOfferings, createOffering } = require('../controllers/offeringController');
const { importCourses } = require('../controllers/courseImportController');

const router = express.Router();
router.use(protect, allowRoles('administrator'));
router.get('/courses', listCourses);
router.post('/courses', createCourse);
router.post('/courses/import', express.text({ type: ['text/csv', 'text/plain'], limit: '2mb' }), importCourses);
router.get('/terms', listTerms);
router.post('/terms', createTerm);
router.get('/offerings', listOfferings);
router.post('/offerings', createOffering);

module.exports = router;
