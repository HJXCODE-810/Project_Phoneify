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

router.get('/tasks', authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter, getTasks);
router.post('/update-task-status', authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter, updateTaskStatus);
router.post('/tasks/:taskId/unavailable-today', authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter, reportUnavailableToday);
router.post('/tasks/:taskId/delivery-schedule', authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter, schedulePurchaseDelivery);
router.get('/verification-orders', authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter, getVerificationOrders);
router.post('/submit-verification', authenticatedIpLimiter, authenticate, authorize('executive'), readLimiter, writeLimiter, submitVerification);

module.exports = router;
