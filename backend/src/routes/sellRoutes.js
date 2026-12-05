const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const {
  getSellCatalog,
  getSellQuestions,
  getAvailableSlots,
  getSellQuote,
  submitSellRequest,
} = require('../controllers/sellController');

router.get('/catalog', getSellCatalog);
router.get('/questions', getSellQuestions);
router.get('/available-slots', getAvailableSlots);
router.post('/quote', authenticate, authorize('customer'), getSellQuote);
router.post('/submit', authenticate, authorize('customer'), submitSellRequest);

module.exports = router;
