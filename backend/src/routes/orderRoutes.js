const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { authenticatedIpLimiter, readLimiter, writeLimiter } = require('../middlewares/rateLimits');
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
router.post('/', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, createOrder);
router.get('/my', authenticatedIpLimiter, authenticate, authorize('customer'), readLimiter, getMyOrders);
router.post('/cancel', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, cancelOrder);

// Negotiation endpoints
router.post('/negotiation/propose', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, proposeNegotiation);
router.get('/negotiation/:orderId', authenticatedIpLimiter, authenticate, authorize('customer'), readLimiter, getNegotiationStatus);
router.post('/negotiation/accept-counter', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, acceptCounterOffer);

// ID verification endpoints
router.post('/id-verification/upload', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, uploadIdDocument);
router.get('/id-verification/status', authenticatedIpLimiter, authenticate, authorize('customer'), readLimiter, getIdVerificationStatus);
router.get('/id-verification/preview', authenticatedIpLimiter, authenticate, authorize('customer'), readLimiter, previewMyIdDocument);
router.delete('/id-verification/delete', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, deleteIdDocument);

// Pickup slot management endpoints
router.post('/:orderId/update-slot', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, updatePickupSlot);

// Cancellation request endpoints
router.post('/:orderId/request-cancellation', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, requestCancellation);

// Immediate cancellation with feedback (customer)
router.post('/:orderId/cancel-by-customer', authenticatedIpLimiter, authenticate, authorize('customer'), writeLimiter, cancelByCustomer);

module.exports = router;
