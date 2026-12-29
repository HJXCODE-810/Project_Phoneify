const { verifyToken } = require('../services/tokenService');
const User = require('../models/User');
const { isObjectId } = require('../utils/objectId');
const { authFailureLimiter } = require('./rateLimits');

function rejectAuthentication(req, res, message) {
  return authFailureLimiter(req, res, () => res.status(401).json({ message }));
}

async function isCurrentAccount(id, role) {
  if (!isObjectId(id) || !['customer', 'admin', 'executive'].includes(role)) return false;
  const user = await User.findById(id).select('role isActive').lean();
  return Boolean(user && user.isActive !== false && user.role === role);
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return rejectAuthentication(req, res, 'Unauthorized');
  }

  const token = header.split(' ')[1];
  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    return rejectAuthentication(req, res, 'Invalid token');
  }
  try {
    if (!await isCurrentAccount(decoded.userId, decoded.role)) {
      return rejectAuthentication(req, res, 'Account is no longer authorized');
    }
    req.user = {
      id: decoded.userId,
      role: decoded.role,
      phoneNumber: decoded.phoneNumber,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    return next();
  };
}

module.exports = {
  authenticate,
  isCurrentAccount,
  authorize,
  authMiddleware: authenticate, // Alias for consistency
};
