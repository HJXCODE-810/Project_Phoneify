const { rateLimit } = require('express-rate-limit');

const WINDOW_MS = 15 * 60 * 1000;

function createLimiter(scope, limit, { keyGenerator } = {}) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-6',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler(req, res) {
      const retryAfterSeconds = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000));
      res.locals.rateLimitScope = scope;
      res.set('Retry-After', String(retryAfterSeconds));
      res.set('Cache-Control', 'no-store');
      return res.status(429).json({
        code: 'API_RATE_LIMIT', scope, retryAfterSeconds,
        message: 'Request limit reached. Please wait before trying again.',
      });
    },
  });
}

// Only mounted after JWT authentication and role authorization. Never key on a client-supplied ID.
const userKey = (req) => `${req.user.role}:${req.user.id}`;
const publicLimiter = createLimiter('public', 120);
const customerLimiter = createLimiter('customer', 300, { keyGenerator: userKey });
const executiveLimiter = createLimiter('executive', 300, { keyGenerator: userKey });
const adminLimiter = createLimiter('admin', 500, { keyGenerator: userKey });
// Runs before authentication on normal API routes, including invalid tokens.
const apiIpLimiter = createLimiter('ip', 1000);

module.exports = { createLimiter, publicLimiter, customerLimiter, executiveLimiter, adminLimiter, apiIpLimiter };
