const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { customerLimiter } = require('../middlewares/rateLimits');
const {
	createOrder,
	getMyOrders,
	cancelOrder,
	proposeNegotiation,
	getNegotiationStatus,
	acceptCounterOffer,
	uploadIdDocument,
	getIdVerificationStatus,
	previewMyIdDocument,
	deleteIdDocument,
	updatePickupSlot,
	requestCancellation,
	cancelByCustomer,
} = require('../controllers/orderController');

router.post('/', authenticate, authorize('customer'), customerLimiter, createOrder);
router.get('/my', authenticate, authorize('customer'), customerLimiter, getMyOrders);
router.post('/cancel', authenticate, authorize('customer'), customerLimiter, cancelOrder);

// Negotiation endpoints
router.post('/negotiation/propose', authenticate, authorize('customer'), customerLimiter, proposeNegotiation);
router.get('/negotiation/:orderId', authenticate, authorize('customer'), customerLimiter, getNegotiationStatus);
router.post('/negotiation/accept-counter', authenticate, authorize('customer'), customerLimiter, acceptCounterOffer);

// ID verification endpoints
router.post('/id-verification/upload', authenticate, authorize('customer'), customerLimiter, uploadIdDocument);
router.get('/id-verification/status', authenticate, authorize('customer'), customerLimiter, getIdVerificationStatus);
router.get('/id-verification/preview', authenticate, authorize('customer'), customerLimiter, previewMyIdDocument);
router.delete('/id-verification/delete', authenticate, authorize('customer'), customerLimiter, deleteIdDocument);

// Pickup slot management endpoints
router.post('/:orderId/update-slot', authenticate, authorize('customer'), customerLimiter, updatePickupSlot);

// Cancellation request endpoints
router.post('/:orderId/request-cancellation', authenticate, authorize('customer'), customerLimiter, requestCancellation);

// Immediate cancellation with feedback (customer)
router.post('/:orderId/cancel-by-customer', authenticate, authorize('customer'), customerLimiter, cancelByCustomer);

module.exports = router;
