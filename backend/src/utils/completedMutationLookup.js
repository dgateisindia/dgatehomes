const crypto = require('node:crypto');
const AppError = require('./appError');
const { normalizeReceipt } = require('./adminMutationIdempotency');

function conflict(message, code) {
  const error = new AppError(message, 409);
  error.code = code;
  return error;
}

async function findCompletedMutation(executor, identity) {
  const [rows] = await executor.query(
    'SELECT operation, request_fingerprint, state, receipt_json ' +
    'FROM admin_mutation_idempotency WHERE scope_hash = ?',
    [identity.scopeHash]
  );

  if (rows.length === 0) return null;

  if (rows.length !== 1) {
    throw new Error('Invalid mutation registry identity.');
  }

  const row = rows[0];

  if (row.operation !== identity.operation ||
      !Buffer.isBuffer(row.request_fingerprint) ||
      row.request_fingerprint.length !== 32 ||
      !crypto.timingSafeEqual(
        row.request_fingerprint, identity.fingerprint
      )) {
    throw conflict(
      'This idempotency key was used for a different request.',
      'IDEMPOTENCY_CONFLICT'
    );
  }

  if (row.state !== 'completed') {
    throw conflict(
      'This mutation is in progress or requires recovery.',
      'IDEMPOTENCY_IN_PROGRESS'
    );
  }

  return normalizeReceipt(
    typeof row.receipt_json === 'string'
      ? JSON.parse(row.receipt_json)
      : row.receipt_json
  );
}

module.exports = { findCompletedMutation };
