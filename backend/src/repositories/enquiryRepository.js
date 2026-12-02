
const { pool } = require('../config/db');
const AppError = require('../utils/appError');

async function findPublicPropertyById(propertyId) {
  const [rows] = await pool.query(
    "SELECT id FROM properties WHERE id = ? " +
    "AND status = 'published' AND deleted_at IS NULL " +
    "AND (expires_at IS NULL OR expires_at > NOW()) LIMIT 1",
    [propertyId]
  );

  return rows.length > 0;
}

async function findReplay(connection, data) {
  if (!data.idempotency_key) return null;

  const [rows] = await connection.query(
    'SELECT id, property_id, name, phone, email, message, source ' +
    'FROM enquiries WHERE idempotency_key = ? LIMIT 1',
    [data.idempotency_key]
  );

  if (!rows.length) return null;

  const existing = rows[0];

  const sameProperty =
    existing.property_id == null
      ? data.property_id == null
      : data.property_id != null &&
        String(existing.property_id) === String(data.property_id);

  const samePayload =
    sameProperty &&
    ['name', 'phone', 'email', 'message', 'source']
      .every(field =>
        (existing[field] ?? null) === (data[field] ?? null)
      );

  if (!samePayload) {
    throw new AppError(
      'Idempotency key already used with different enquiry data',
      409
    );
  }

  return existing.id;
}

async function createEnquiryWithActivity(data) {
  const connection = await pool.getConnection();

  let transactionActive = false;

  try {
    await connection.beginTransaction();
    transactionActive = true;

    const replayId = await findReplay(connection, data);

    if (replayId !== null) {
      await connection.commit();
      transactionActive = false;
      return replayId;
    }

    if (data.property_id !== null) {
      const [eligible] = await connection.query(
        "SELECT id FROM properties WHERE id = ? " +
        "AND status = 'published' AND deleted_at IS NULL " +
        "AND (expires_at IS NULL OR expires_at > NOW()) " +
        "FOR UPDATE",
        [data.property_id]
      );

      if (!eligible.length) {
        throw new AppError(
          'Property not found or is not available for enquiries',
          404
        );
      }
    }

    const [result] = await connection.query(
      "INSERT INTO enquiries (" +
      "property_id, name, phone, email, message, source, " +
      "idempotency_key, status, last_activity_at" +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, 'new', NOW())",
      [
        data.property_id,
        data.name,
        data.phone,
        data.email,
        data.message,
        data.source,
        data.idempotency_key ?? null
      ]
    );

    await connection.query(
      "INSERT INTO enquiry_activity (" +
      "enquiry_id, actor_clerk_user_id, activity_type, new_status, note" +
      ") VALUES (?, NULL, 'created', 'new', " +
      "'Enquiry submitted from public website.')",
      [result.insertId]
    );

    await connection.commit();
    transactionActive = false;

    return result.insertId;

  } catch (error) {
    if (transactionActive) {
      await connection.rollback();
      transactionActive = false;
    }

    // The UNIQUE index protects concurrent requests.
    // Recover the winning record without creating another activity.

    if (
      error.code === 'ER_DUP_ENTRY' &&
      data.idempotency_key
    ) {
      const replayId = await findReplay(connection, data);

      if (replayId !== null) return replayId;
    }

    throw error;

  } finally {
    connection.release();
  }
}

module.exports = {
  findPublicPropertyById,
  createEnquiryWithActivity
};
