'use strict';

const { AsyncLocalStorage } = require('node:async_hooks');
const storage = new AsyncLocalStorage();

function normalizeAuditRequestId(value) {
  return typeof value === 'string'
    && /^[A-Za-z0-9_-]{1,100}$/.test(value)
    ? value : null;
}

function requestAuditContext(req, res, next) {
  const requestId = normalizeAuditRequestId(req.id);
  return storage.run(Object.freeze({ requestId }), next);
}

function getAuditRequestId() {
  return storage.getStore()?.requestId ?? null;
}

module.exports = {
  normalizeAuditRequestId,
  requestAuditContext,
  getAuditRequestId,
};
