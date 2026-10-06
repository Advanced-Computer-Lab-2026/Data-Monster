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
