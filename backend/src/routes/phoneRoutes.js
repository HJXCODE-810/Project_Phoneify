const express = require('express');
const router = express.Router();
const { listPhones } = require('../controllers/phoneController');

router.get('/', listPhones);

module.exports = router;
