const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { 
  getTasks, 
  updateTaskStatus,
  getVerificationOrders,
  submitVerification
} = require('../controllers/executiveController');

router.use(authenticate, authorize('executive'));

router.get('/tasks', getTasks);
router.post('/update-task-status', updateTaskStatus);
router.get('/verification-orders', getVerificationOrders);
router.post('/submit-verification', submitVerification);

module.exports = router;
