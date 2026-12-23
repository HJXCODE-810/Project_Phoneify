const express = require('express');
const router = express.Router();
const { listPhones } = require('../controllers/phoneController');
const { publicLimiter } = require('../middlewares/rateLimits');

router.get('/', publicLimiter, listPhones);

module.exports = router;
