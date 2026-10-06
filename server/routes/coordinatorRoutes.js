const express = require('express');
const {
  protect,
  allowRoles
} = require('../middleware/authMiddleware');
const {
  lookupAdvisor,
  addAdvisor
} = require('../controllers/coordinatorController');

const router = express.Router();

router.use(protect, allowRoles('coordinator'));
router.get('/advisors/lookup', lookupAdvisor);
router.post('/advisors', addAdvisor);

module.exports = router;
const { protect, allowRoles } = require('../middleware/authMiddleware');
const {
  lookupAdvisor, listAdvisors, addAdvisor, removeAdvisor,
  assignAdvisor, advisorHistory, listAdvisingStudents
} = require('../controllers/advisorController');

const router = express.Router();
router.use(protect, allowRoles('coordinator'));

router.get('/advisors', listAdvisors);
router.get('/advisors/lookup', lookupAdvisor);
router.post('/advisors', addAdvisor);
router.delete('/advisors/:email', removeAdvisor);

router.get('/advising-students', listAdvisingStudents);
router.put('/students/:studentId/advisor', assignAdvisor);
router.get('/students/:studentId/advisor-history', advisorHistory);

module.exports = router;
