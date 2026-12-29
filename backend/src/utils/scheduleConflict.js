// Only application-authored scheduling messages may be returned by the error handler.
class ScheduleConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ScheduleConflictError';
    this.statusCode = 409;
  }
}

module.exports = { ScheduleConflictError };
