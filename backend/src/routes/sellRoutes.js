const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { publicLimiter, writeLimiter, queryLimiter } = require('../middlewares/rateLimits');
const {
  getSellCatalog,
  getSellQuestions,
  getAvailableSlots,
  getSellQuote,
  submitSellRequest,
} = require('../controllers/sellController');

router.get('/catalog', publicLimiter, getSellCatalog);
router.get('/questions', publicLimiter, getSellQuestions);
router.get('/available-slots', publicLimiter, getAvailableSlots);
router.post('/quote', authenticate, authorize('customer'), queryLimiter, getSellQuote);
router.post('/submit', authenticate, authorize('customer'), writeLimiter, submitSellRequest);

module.exports = router;
