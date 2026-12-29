const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { authenticatedIpLimiter, readLimiter, writeLimiter } = require('../middlewares/rateLimits');
const { 
  getTasks, 
  updateTaskStatus,
  reportUnavailableToday,
  schedulePurchaseDelivery,
  getVerificationOrders,
  submitVerification
} = require('../controllers/executiveController');

router.use(authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter);

router.get('/tasks', getTasks);
router.post('/update-task-status', updateTaskStatus);
router.post('/tasks/:taskId/unavailable-today', reportUnavailableToday);
router.post('/tasks/:taskId/delivery-schedule', schedulePurchaseDelivery);
router.get('/verification-orders', getVerificationOrders);
router.post('/submit-verification', submitVerification);

module.exports = router;
