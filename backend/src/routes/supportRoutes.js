const express = require('express');
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { createLimiter } = require('../middlewares/rateLimits');
const support = require('../controllers/supportController');
const { streamConversation, streamInbox } = require('../services/supportRealtime');

const router = express.Router();
const supportLimiter = createLimiter('support', 120, { keyGenerator: req => `${req.user.role}:${req.user.id}` });
const sendLimiter = createLimiter('support-send', 30, { keyGenerator: req => `${req.user.role}:${req.user.id}` });

router.use(authenticate, authorize('customer', 'admin'), supportLimiter);
router.post('/conversations', authorize('customer'), support.openConversation);
router.get('/conversations', support.listConversations);
router.get('/events/inbox', authorize('admin'), streamInbox);
router.get('/conversations/:id', support.getConversation);
router.get('/conversations/:id/events', streamConversation);
router.get('/conversations/:id/messages', support.getMessages);
router.post('/conversations/:id/messages', sendLimiter, support.sendMessage);
router.post('/conversations/:id/close', authorize('admin'), support.closeConversation);

module.exports = router;
