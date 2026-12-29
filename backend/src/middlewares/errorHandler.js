const { randomUUID } = require('node:crypto');
const { ScheduleConflictError } = require('../utils/scheduleConflict');

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ScheduleConflictError) {
    return res.status(409).json({ code: 'SCHEDULE_CONFLICT', message: err.message });
  }
  if (err.name === 'VersionError') {
    return res.status(409).json({ message: 'This order changed while you were reviewing it. Refresh and review the latest details before trying again.' });
  }

  // Route templates are defined in code. Never log raw URLs, parameters,
  // request bodies, database error messages, tokens, or document details.
  const requestId = randomUUID();
  const route = typeof req.route?.path === 'string' ? req.route.path : undefined;
  console.error('Unhandled request error', {
    requestId, method: req.method, route,
    name: err.name, code: err.code, status: err.statusCode ?? err.status
  });
  return res.status(500).json({ message: 'Internal server error', requestId });
}

module.exports = errorHandler;
