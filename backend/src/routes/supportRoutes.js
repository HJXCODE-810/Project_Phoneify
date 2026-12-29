const express = require('express');
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { authenticatedIpLimiter, readLimiter, writeLimiter } = require('../middlewares/rateLimits');
const support = require('../controllers/supportController');
const { streamConversation, streamInbox } = require('../services/supportRealtime');

const router = express.Router();
router.post('/conversations', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, authorize('customer'), support.openConversation);
router.get('/conversations', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, support.listConversations);
router.get('/events/inbox', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, authorize('admin'), streamInbox);
router.get('/conversations/:id', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, support.getConversation);
router.get('/conversations/:id/events', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, streamConversation);
router.get('/conversations/:id/messages', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, support.getMessages);
router.post('/conversations/:id/messages', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, support.sendMessage);
router.post('/conversations/:id/close', authenticatedIpLimiter, authenticate, authorize('customer', 'admin'), readLimiter, writeLimiter, authorize('admin'), support.closeConversation);

module.exports = router;
