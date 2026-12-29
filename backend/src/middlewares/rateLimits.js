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

// Use only server-verified account identities after authentication and authorization.
const userKey = req => `${req.user.role}:${req.user.id}`;
const publicLimiter = createLimiter('public', 120);
const authFailureLimiter = createLimiter('auth-fail', 100);
const writeLimiter = createLimiter('write', 120, { keyGenerator: userKey });

function limitWrites(req, res, next) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return writeLimiter(req, res, next);
  }
  return next();
}

module.exports = { createLimiter, publicLimiter, authFailureLimiter, writeLimiter, limitWrites };
