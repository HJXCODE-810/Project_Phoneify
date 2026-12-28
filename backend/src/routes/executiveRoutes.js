const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { executiveLimiter } = require('../middlewares/rateLimits');
const { 
  getTasks, 
  updateTaskStatus,
  reportUnavailableToday,
  getVerificationOrders,
  submitVerification
} = require('../controllers/executiveController');

router.use(authenticate, authorize('executive'), executiveLimiter);

router.get('/tasks', getTasks);
router.post('/update-task-status', updateTaskStatus);
router.post('/tasks/:taskId/unavailable-today', reportUnavailableToday);
router.get('/verification-orders', getVerificationOrders);
router.post('/submit-verification', submitVerification);

module.exports = router;
