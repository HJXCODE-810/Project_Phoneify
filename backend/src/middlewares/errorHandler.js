function errorHandler(err, req, res, next) {
  if (err.name === 'VersionError') {
    return res.status(409).json({ message: 'This order changed while you were reviewing it. Refresh and review the latest details before trying again.' });
  }
  console.error('Unhandled request error', { name: err.name, code: err.code, status: err.status });
  if (res.headersSent) {
    return next(err);
  }
  return res.status(500).json({ message: 'Internal server error' });
}

module.exports = errorHandler;
