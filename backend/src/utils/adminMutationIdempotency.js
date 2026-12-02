
const crypto = require('node:crypto');
const AppError = require('./appError');

const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;

function invalid(message) {
  return new AppError(message, 400);
}

function conflict(message, code) {
  const error = new AppError(message, 409);
  error.code = code;
  return error;
}

function canonicalJson(value, depth = 0) {
  if (depth > 40) {
    throw invalid('Mutation payload is too deeply nested.');
  }

  if (value === null) {
    return 'null';
  }

  if (
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return JSON.stringify(value);
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw invalid('Invalid mutation numeric value.');
    }

    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return '[' + value.map(
      item => canonicalJson(item, depth + 1)
    ).join(',') + ']';
  }

  if (
    typeof value !== 'object' ||
    (
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
  ) {
    throw invalid('Invalid mutation payload value.');
  }

  return '{' + Object.keys(value)
    .sort()
    .map(key =>
      JSON.stringify(key) + ':' +
      canonicalJson(value[key], depth + 1)
    )
    .join(',') + '}';
}

function hash(value) {
  return crypto
    .createHash('sha256')
    .update(value, 'utf8')
    .digest();
}

function createMutationIdentity({
  actorClerkId,
  operation,
  idempotencyKey,
  payload
}) {
  if (
    typeof actorClerkId !== 'string' ||
    !/^user_[A-Za-z0-9]+$/.test(actorClerkId) ||
    actorClerkId.length > 255
  ) {
    throw new AppError(
      'Authenticated administrator required.',
      403
    );
  }

  if (
    typeof operation !== 'string' ||
    !/^[a-z][a-z0-9_.:-]{0,99}$/.test(operation)
  ) {
    throw invalid('Invalid mutation operation.');
  }

  if (
    typeof idempotencyKey !== 'string' ||
    !/^[A-Za-z0-9_-]{16,100}$/.test(idempotencyKey)
  ) {
    throw invalid('Invalid idempotency key.');
  }

  const canonical = canonicalJson(payload);

  if (
    Buffer.byteLength(canonical, 'utf8') >
    MAX_PAYLOAD_BYTES
  ) {
    throw new AppError(
      'Mutation payload exceeds the permitted size.',
      413
    );
  }

  return {
    operation,

    scopeHash: hash(
      canonicalJson([
        actorClerkId,
        operation,
        idempotencyKey
      ])
    ),

    fingerprint: hash(canonical)
  };
}

// Store only a minimal receipt, not the complete
// customer payload or application response.
function normalizeReceipt(receipt) {
  if (
    !receipt ||
    typeof receipt !== 'object' ||
    Array.isArray(receipt)
  ) {
    throw new Error('Invalid mutation receipt.');
  }

  const keys = Object.keys(receipt).sort();

  if (
    keys.some(
      key => ![
        'entityId',
        'entityType',
        'version'
      ].includes(key)
    )
  ) {
    throw new Error(
      'Unexpected mutation receipt field.'
    );
  }

  const entityId =
    typeof receipt.entityId === 'number' &&
    Number.isSafeInteger(receipt.entityId)
      ? String(receipt.entityId)
      : receipt.entityId;

  if (
    typeof entityId !== 'string' ||
    !/^[1-9][0-9]{0,19}$/.test(entityId) ||
    BigInt(entityId) > 18446744073709551615n
  ) {
    throw new Error('Invalid receipt entity identity.');
  }

  if (
    typeof receipt.entityType !== 'string' ||
    !/^[a-z][a-z0-9_]{0,63}$/.test(
      receipt.entityType
    )
  ) {
    throw new Error('Invalid receipt entity type.');
  }

  const normalized = {
    entityId,
    entityType: receipt.entityType
  };

  if (receipt.version !== undefined) {
    const version =
      typeof receipt.version === 'number' &&
      Number.isSafeInteger(receipt.version)
        ? String(receipt.version)
        : receipt.version;

    if (
      typeof version !== 'string' ||
      !/^[1-9][0-9]{0,19}$/.test(version) ||
      BigInt(version) > 18446744073709551615n
    ) {
      throw new Error('Invalid receipt version.');
    }

    normalized.version = version;
  }

  return normalized;
}

async function claimMutation(connection, identity) {
  try {
    await connection.query(
      'INSERT INTO admin_mutation_idempotency ' +
      '(scope_hash, request_fingerprint, operation, state) ' +
      "VALUES (?, ?, ?, 'pending')",
      [
        identity.scopeHash,
        identity.fingerprint,
        identity.operation
      ]
    );

    return {
      replayed: false,
      receipt: null
    };

  } catch (error) {
    if (
      error.code !== 'ER_DUP_ENTRY' &&
      error.errno !== 1062
    ) {
      throw error;
    }
  }

  const [rows] = await connection.query(
    'SELECT request_fingerprint, operation, state, receipt_json ' +
    'FROM admin_mutation_idempotency ' +
    'WHERE scope_hash = ? FOR UPDATE',
    [identity.scopeHash]
  );

  if (rows.length !== 1) {
    throw new Error(
      'Mutation registry identity unavailable.'
    );
  }

  const existing = rows[0];

  if (
    existing.operation !== identity.operation ||
    !Buffer.isBuffer(existing.request_fingerprint) ||
    existing.request_fingerprint.length !== 32 ||
    !crypto.timingSafeEqual(
      existing.request_fingerprint,
      identity.fingerprint
    )
  ) {
    throw conflict(
      'This idempotency key was used for a different request.',
      'IDEMPOTENCY_CONFLICT'
    );
  }

  if (existing.state !== 'completed') {
    throw conflict(
      'This mutation is already in progress or requires recovery.',
      'IDEMPOTENCY_IN_PROGRESS'
    );
  }

  const receipt = normalizeReceipt(
    typeof existing.receipt_json === 'string'
      ? JSON.parse(existing.receipt_json)
      : existing.receipt_json
  );

  return {
    replayed: true,
    receipt
  };
}

async function completeMutation(
  connection,
  identity,
  rawReceipt
) {
  const receipt = normalizeReceipt(rawReceipt);

  const [result] = await connection.query(
    'UPDATE admin_mutation_idempotency ' +
    "SET state = 'completed', receipt_json = ?, " +
    'completed_at = CURRENT_TIMESTAMP ' +
    "WHERE scope_hash = ? AND state = 'pending' " +
    'AND request_fingerprint = ?',
    [
      JSON.stringify(receipt),
      identity.scopeHash,
      identity.fingerprint
    ]
  );

  if (result.affectedRows !== 1) {
    throw new Error(
      'Unable to complete mutation receipt.'
    );
  }

  return receipt;
}

// Caller supplies database-only business logic.
// All writes, including audit writes, MUST use this connection.
// Do not use this wrapper for direct third-party uploads.
async function executeIdempotentMutation(
  pool,
  input,
  perform
) {
  const identity = createMutationIdentity(input);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const claim = await claimMutation(
      connection,
      identity
    );

    if (claim.replayed) {
      await connection.commit();

      return claim;
    }

    const rawReceipt = await perform(connection);

    const receipt = await completeMutation(
      connection,
      identity,
      rawReceipt
    );

    await connection.commit();

    return {
      replayed: false,
      receipt
    };

  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;

  } finally {
    connection.release();
  }
}

module.exports = {
  canonicalJson,
  createMutationIdentity,
  normalizeReceipt,
  claimMutation,
  completeMutation,
  executeIdempotentMutation
};
