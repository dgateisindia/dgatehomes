const { mapDatabaseError } = require('../utils/databaseErrorMapper');
'use strict';

const AppError = require('../utils/appError');

const {
  logFailure,
  safeRequestId
} = require('../utils/safeServerLogger');

function resolveStatus(error) {
  if (error?.type === 'entity.parse.failed') {
    return 400;
  }

  if (error?.type === 'entity.too.large') {
    return 413;
  }

  const status = error?.statusCode ?? error?.status;

  return Number.isInteger(status) &&
    status >= 400 &&
    status <= 599
    ? status
    : 500;
}

function resolveMessage(error, status) {
  if (error?.type === 'entity.parse.failed') {
    return 'Invalid JSON request body.';
  }

  if (status === 413) {
    return 'Request payload is too large.';
  }

  if (
    status < 500 &&
    error instanceof AppError &&
    error.isOperational === true &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  const messages = {
    400: 'Invalid request.',
    401: 'Authentication required.',
    403: 'Access denied.',
    404: 'Resource not found.',
    405: 'Method not allowed.',
    409: 'Request conflict.',
    415: 'Unsupported media type.',
    422: 'Request validation failed.',
    429: 'Too many requests.',
    503: 'Service temporarily unavailable.'
  };

  return messages[status] ||
    (status < 500
      ? 'Request could not be completed.'
      : 'An unexpected server error occurred.');
}

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    status: 'error',
    message: 'Resource not found.',
    request_id: safeRequestId(req.id)
  });
}

function errorHandler(error, req, res, next) {
  error = mapDatabaseError(error);

  const statusCode = resolveStatus(error);

  logFailure(
    'http_error',
    error,
    req,
    statusCode
  );

  if (res.headersSent) {
    return next(error);
  }

  return res.status(statusCode).json({
    success: false,
    status: 'error',
    message: resolveMessage(error, statusCode),
    request_id: safeRequestId(req.id)
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
