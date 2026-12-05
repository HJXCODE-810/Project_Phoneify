const jwt = require('jsonwebtoken');

// CRITICAL: JWT_SECRET must be set in production
if (!process.env.JWT_SECRET) {
  console.error('❌ FATAL ERROR: JWT_SECRET is not defined in environment variables');
  console.error('Set JWT_SECRET in your .env file for security');
  if (process.env.NODE_ENV === 'production') {
    process.exit(1); // Exit in production if JWT_SECRET is missing
  }
  console.warn('⚠️  Using fallback secret for development only');
}

const JWT_SECRET = process.env.JWT_SECRET;

// JWT Token Expiration Configuration
// Set JWT_EXPIRES_IN=30m for 30 minutes, or JWT_EXPIRES_IN=1d for 1 day
// Note: Frontend implements a 30-minute inactivity timeout regardless of JWT expiration
// This means users will be logged out after 30 minutes of inactivity even if JWT is valid for 1 day
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30m';

function generateAccessToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

module.exports = {
  generateAccessToken,
  verifyToken,
};
