
const AppError = require('./appError');

function mappedError(status, code, message) {
  const error = new AppError(message, status);

  error.code = code;

  return error;
}

function providerStatus(error) {
  if (!error || typeof error !== 'object') {
    return null;
  }

  const raw =
    error.http_code ??
    error.statusCode ??
    error.status ??
    error.error?.http_code ??
    error.response?.status;

  if (
    typeof raw !== 'number' &&
    typeof raw !== 'string'
  ) {
    return null;
  }

  if (!/^[1-5][0-9]{2}$/.test(String(raw))) {
    return null;
  }

  return Number(raw);
}

function mapCloudinaryError(error, operation) {
  if (error instanceof AppError) {
    return error;
  }

  const status = providerStatus(error);

  const code = typeof error?.code === 'string'
    ? error.code
    : '';

  if (
    status === 408 ||
    status === 504 ||
    [
      'ETIMEDOUT',
      'ESOCKETTIMEDOUT',
      'ECONNABORTED'
    ].includes(code) ||
    error?.name === 'TimeoutError'
  ) {
    return mappedError(
      504,
      'MEDIA_SERVICE_TIMEOUT',
      'Media storage did not respond in time. Check the current media state before retrying.'
    );
  }

  if (status === 401 || status === 403) {
    return mappedError(
      503,
      'MEDIA_SERVICE_UNAVAILABLE',
      'Media storage is currently unavailable. Contact the administrator.'
    );
  }

  if (status === 420 || status === 429) {
    return mappedError(
      503,
      'MEDIA_SERVICE_BUSY',
      'Media storage is temporarily busy. Please try again later.'
    );
  }

  if (
    [
      'ECONNREFUSED',
      'ECONNRESET',
      'EHOSTUNREACH',
      'ENETUNREACH',
      'EPIPE',
      'ENOTFOUND',
      'EAI_AGAIN'
    ].includes(code)
  ) {
    return mappedError(
      503,
      'MEDIA_SERVICE_UNAVAILABLE',
      'Media storage is temporarily unavailable.'
    );
  }

  if (status === 413 && operation === 'upload') {
    return mappedError(
      413,
      'MEDIA_FILE_TOO_LARGE',
      'The selected media exceeds the permitted file size.'
    );
  }

  if (status === 409 && operation === 'upload') {
    return mappedError(
      409,
      'MEDIA_ASSET_CONFLICT',
      'A media asset with this upload identity already exists.'
    );
  }

  if (status === 404 && operation === 'verify') {
    return mappedError(
      404,
      'MEDIA_ASSET_NOT_FOUND',
      'The uploaded media asset could not be found.'
    );
  }

  if (
    (status === 400 || status === 422) &&
    operation === 'upload'
  ) {
    return mappedError(
      400,
      'MEDIA_UPLOAD_REJECTED',
      'Media storage rejected the file. Check its format and size.'
    );
  }

  if (status === 503) {
    return mappedError(
      503,
      'MEDIA_SERVICE_UNAVAILABLE',
      'Media storage is temporarily unavailable.'
    );
  }

  return mappedError(
    502,
    'MEDIA_PROVIDER_ERROR',
    'The media storage operation could not be completed.'
  );
}

module.exports = {
  mapCloudinaryError
};
