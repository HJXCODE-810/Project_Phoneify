const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { 
  getTasks, 
  updateTaskStatus,
  getVerificationOrders,
  submitVerification,
  updateCustomerResponse,
  submitFinalNegotiatedPrice,
  updateAfterVisitPrice
} = require('../controllers/executiveController');

router.use(authenticate, authorize('executive'));

router.get('/tasks', getTasks);
router.post('/update-task-status', updateTaskStatus);
router.get('/verification-orders', getVerificationOrders);
router.post('/submit-verification', submitVerification);
router.post('/customer-response', updateCustomerResponse);
router.post('/submit-negotiated-price', submitFinalNegotiatedPrice);
router.post('/update-after-visit-price', updateAfterVisitPrice);

module.exports = router;
