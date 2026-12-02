const AppError = require('./appError');

function readMutationKey(req) {
  const matches = [];

  if (Array.isArray(req.rawHeaders)) {
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      if (String(req.rawHeaders[i]).toLowerCase() === 'idempotency-key') {
        matches.push(req.rawHeaders[i + 1]);
      }
    }
  }

  const value = req.headers?.['idempotency-key'];

  if (matches.length > 1) {
    throw new AppError('Duplicate idempotency headers.', 400);
  }

  if (value === undefined && matches.length === 0) {
    return null;
  }

  const key = matches.length === 1 ? matches[0] : value;

  if (typeof key !== 'string' ||
      !/^[A-Za-z0-9_-]{16,100}$/.test(key) ||
      (value !== undefined && value !== key)) {
    throw new AppError('Invalid idempotency key.', 400);
  }

  return key;
}

module.exports = { readMutationKey };
