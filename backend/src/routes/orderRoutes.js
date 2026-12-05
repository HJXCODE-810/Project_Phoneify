const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const {
	createOrder,
	getMyOrders,
	getTradeInQuote,
	acceptTradeInDeal,
	cancelOrder,
	proposeNegotiation,
	getNegotiationStatus,
	acceptCounterOffer,
	uploadIdDocument,
	getIdVerificationStatus,
	deleteIdDocument,
	updatePickupSlot,
	requestCancellation,
	cancelByCustomer,
} = require('../controllers/orderController');

router.post('/', authenticate, authorize('customer'), createOrder);
router.get('/my', authenticate, authorize('customer'), getMyOrders);
router.post('/trade-in/quote', authenticate, authorize('customer'), getTradeInQuote);
router.post('/trade-in/accept', authenticate, authorize('customer'), acceptTradeInDeal);
router.post('/cancel', authenticate, authorize('customer'), cancelOrder);

// Negotiation endpoints
router.post('/negotiation/propose', authenticate, authorize('customer'), proposeNegotiation);
router.get('/negotiation/:orderId', authenticate, authorize('customer'), getNegotiationStatus);
router.post('/negotiation/accept-counter', authenticate, authorize('customer'), acceptCounterOffer);

// ID verification endpoints
router.post('/id-verification/upload', authenticate, authorize('customer'), uploadIdDocument);
router.get('/id-verification/status', authenticate, authorize('customer'), getIdVerificationStatus);
router.delete('/id-verification/delete', authenticate, authorize('customer'), deleteIdDocument);

// Pickup slot management endpoints
router.post('/:orderId/update-slot', authenticate, authorize('customer'), updatePickupSlot);

// Cancellation request endpoints
router.post('/:orderId/request-cancellation', authenticate, authorize('customer'), requestCancellation);

// Immediate cancellation with feedback (customer)
router.post('/:orderId/cancel-by-customer', authenticate, authorize('customer'), cancelByCustomer);

module.exports = router;
