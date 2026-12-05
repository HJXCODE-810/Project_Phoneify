function errorHandler(err, req, res, next) {
  console.error('Unhandled request error', { name: err.name, code: err.code, status: err.status });
  if (res.headersSent) {
    return next(err);
  }
  return res.status(500).json({ message: 'Internal server error' });
}

module.exports = errorHandler;
