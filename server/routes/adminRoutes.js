const express = require('express');
const { protect, allowRoles } = require('../middleware/authMiddleware');
const { listCourses, createCourse, updateCourse, deleteCourse, listTerms, createTerm } = require('../controllers/adminController');

const router = express.Router();
router.use(protect, allowRoles('administrator'));
router.get('/courses', listCourses);
router.post('/courses', createCourse);
router.put('/courses/:id', updateCourse);
router.delete('/courses/:id', deleteCourse);
router.get('/terms', listTerms);
router.post('/terms', createTerm);

module.exports = router;
