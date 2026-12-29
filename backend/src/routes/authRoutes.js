const express = require('express');
const { createLimiter } = require('../middlewares/rateLimits');
const { signup, sendOtp, validateLoginInput, verifyOtp } = require('../controllers/authController');

const router = express.Router();

// Independent budgets allow a user to verify a code after the send limit is reached.
const signupLimiter = createLimiter('auth-signup', 10);
const sendOtpLimiter = createLimiter('auth-send', 10);
const verifyOtpLimiter = createLimiter('auth-verify', 20);

router.post('/signup', signupLimiter, signup);
router.post('/send-otp', sendOtpLimiter, sendOtp);
router.post('/verify-otp', verifyOtpLimiter, validateLoginInput, verifyOtp);

module.exports = router;
