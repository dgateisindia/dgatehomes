const { pool } = require('../config/db');
const AppError = require('./appError');
const { executeIdempotentMutation } = require('./adminMutationIdempotency');

function parseMediaId(value) {
  if (!(typeof value === 'string' || Number.isSafeInteger(value)) ||
      !/^[1-9][0-9]*$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value))) {
    throw new AppError('Invalid media identity.', 400);
  }

  return String(value);
}

async function runMediaMutation(spec, work, readCurrent) {
  const context = spec.adminContext;

  if (context?.idempotencyKey == null) {
    return work(undefined);
  }

  const propertyId = parseMediaId(spec.propertyId);

  const targetId = spec.targetId == null
    ? null
    : parseMediaId(spec.targetId);

  const result = await executeIdempotentMutation(pool, {
    actorClerkId: spec.actorClerkId,
    operation: spec.operation,
    idempotencyKey: context.idempotencyKey,
    payload: {
      propertyId,
      targetId,
      body: spec.body
    }
  }, async connection => {

    const [properties] = await connection.query(
      'SELECT id FROM properties ' +
      'WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [propertyId]
    );

    if (!properties.length) {
      throw new AppError('Property not found.', 404);
    }

    await work(connection);

    return {
      entityId: propertyId,
      entityType: spec.entityType
    };
  });

  if (!result.receipt ||
      result.receipt.entityId !== propertyId ||
      result.receipt.entityType !== spec.entityType) {
    throw new Error('Invalid media mutation receipt.');
  }

  return readCurrent(propertyId);
}

module.exports = { parseMediaId, runMediaMutation };
