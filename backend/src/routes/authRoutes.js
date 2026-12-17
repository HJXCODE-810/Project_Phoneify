const express = require('express');
const rateLimit = require('express-rate-limit');
const { signup, sendOtp, validateLoginInput, verifyOtp } = require('../controllers/authController');

const router = express.Router();

// Strict rate limiting for OTP endpoints to prevent brute force attacks
const otpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minute window
  max: 10, // 10 requests per window
  message: 'Too many OTP requests. Please try again after 5 minutes.',
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false, // Count all requests, even successful ones
});

// Generic auth rate limiter
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 requests per window
  message: 'Too many signup attempts. Please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/signup', authLimiter, signup);
router.post('/send-otp', otpLimiter, sendOtp);
router.post('/verify-otp', otpLimiter, validateLoginInput, verifyOtp);

module.exports = router;
