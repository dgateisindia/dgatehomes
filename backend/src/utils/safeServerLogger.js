'use strict';

function safeComponent(value) {
  return typeof value === 'string' &&
    /^[A-Za-z0-9_.-]{1,80}$/.test(value)
    ? value
    : 'application';
}

function safeRequestId(value) {
  return typeof value === 'string' &&
    /^[A-Za-z0-9_-]{1,100}$/.test(value)
    ? value
    : null;
}

function safeMethod(value) {
  return typeof value === 'string' &&
    /^[A-Z]{1,12}$/.test(value)
    ? value
    : 'UNKNOWN';
}

function safeRoute(req) {
  const route = req?.route?.path;

  if (
    typeof route === 'string' &&
    route.length <= 200 &&
    !/[\r\n\x00-\x1f]/.test(route)
  ) {
    return route;
  }

  return 'unmatched';
}

function safeErrorCode(error) {
  const code = error?.code;

  return typeof code === 'string' &&
    /^[A-Z][A-Z0-9_]{0,63}$/.test(code)
    ? code
    : 'APPLICATION_ERROR';
}

function logFailure(component, error, req, statusCode) {
  console.error(JSON.stringify({
    level: 'error',
    component: safeComponent(component),
    request_id: safeRequestId(req?.id),
    method: safeMethod(req?.method),
    route: req ? safeRoute(req) : null,
    status: Number.isInteger(statusCode)
      ? statusCode
      : null,
    code: safeErrorCode(error)
  }));
}

function createAccessEntry(req, res, durationMs) {
  return {
    level: 'info',
    component: 'http_access',
    request_id: safeRequestId(req?.id),
    method: safeMethod(req?.method),
    route: safeRoute(req),
    status: res?.statusCode ?? null,
    duration_ms: Number.isFinite(durationMs)
      ? Math.max(0, durationMs)
      : null
  };
}

module.exports = {
  logFailure,
  safeRequestId,
  createAccessEntry
};
