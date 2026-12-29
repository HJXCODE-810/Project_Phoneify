const { rateLimit } = require('express-rate-limit');

const WINDOW_MS = 15 * 60 * 1000;

function limiterOptions(scope, limit, { keyGenerator, skip } = {}) {
  return {
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-6',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    ...(skip ? { skip } : {}),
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
  };
}

function createLimiter(scope, limit, options) {
  return rateLimit(limiterOptions(scope, limit, options));
}

// Use only server-verified account identities after authentication and authorization.
const userKey = req => `${req.user.role}:${req.user.id}`;
const publicLimiter = rateLimit(limiterOptions('public', 120));
const authFailureLimiter = rateLimit(limiterOptions('auth-fail', 100));
// Bound requests before authentication, when only the client IP is available.
const authenticatedIpLimiter = rateLimit(limiterOptions('authenticated-ip', 1200));
const writeLimiter = rateLimit(limiterOptions('write', 120, {
  keyGenerator: userKey,
  skip: req => !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method),
}));
const readLimiter = rateLimit(limiterOptions('read', 600, {
  keyGenerator: userKey,
  skip: req => !['GET', 'HEAD'].includes(req.method),
}));
const queryLimiter = rateLimit(limiterOptions('query', 120, { keyGenerator: userKey }));
const workerLimiter = rateLimit(limiterOptions('aria-worker', 1200));

function limitWrites(req, res, next) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return writeLimiter(req, res, next);
  }
  return next();
}

module.exports = { createLimiter, publicLimiter, authFailureLimiter, authenticatedIpLimiter, writeLimiter, readLimiter, queryLimiter, workerLimiter, limitWrites };
