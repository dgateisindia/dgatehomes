const { propertyMediaFolder } = require('../utils/mediaEnvironmentGuard');
const { executeIdempotentMutation } = require('../utils/adminMutationIdempotency');
const { randomUUID } = require('node:crypto');
const { pool } = require('../config/db');
const config = require('../config/env');
const AppError = require('../utils/appError');

async function reserveVideoUpload(propertyId, actor, callerConnection = null) {

  if (!actor || !config.cloudinary.cloudName) {
    throw new AppError(
      'Video upload authorization unavailable',
      403
    );
  }

  const token = randomUUID();

  const publicId =
    propertyMediaFolder(config, propertyId, 'video') + '/' +
    token;

  const cloudName = config.cloudinary.cloudName;

  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {

    if (ownsTransaction) await connection.beginTransaction();

    const [properties] = await connection.query(
      'SELECT id FROM properties ' +
      'WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [propertyId]
    );

    if (!properties.length) {
      throw new AppError('Property not found', 404);
    }

    const [videoRows] = await connection.query(
      'SELECT COUNT(*) AS total FROM property_videos ' +
      'WHERE property_id = ?',
      [propertyId]
    );

    const [pendingRows] = await connection.query(
      'SELECT COUNT(*) AS total FROM media_upload_registry ' +
      'WHERE property_id = ? AND cloud_name = ? ' +
      "AND resource_type = 'video' " +
      "AND status IN ('pending', 'uploaded') " +
      'AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)',
      [propertyId, cloudName]
    );

    const maxVideos =
      config.media?.maxVideosPerProperty || 3;

    if (
      Number(videoRows[0].total) +
      Number(pendingRows[0].total) >= maxVideos
    ) {
      throw new AppError(
        'Maximum video capacity or pending uploads reached',
        409
      );
    }

    await connection.query(
      'INSERT INTO media_upload_registry ' +
      '(upload_token, property_id, resource_type, cloud_name, ' +
      'cloudinary_public_id, status, requested_by_clerk_user_id) ' +
      "VALUES (?, ?, 'video', ?, ?, 'pending', ?)",
      [token, propertyId, cloudName, publicId, actor]
    );

    const [reservedRows] = await connection.query(
      'SELECT CAST(id AS CHAR) AS id FROM media_upload_registry ' +
      'WHERE upload_token = ? AND property_id = ? ' +
      'AND cloud_name = ? AND cloudinary_public_id = ? ' +
      "AND resource_type = 'video' " +
      'AND BINARY requested_by_clerk_user_id = BINARY ?',
      [token, propertyId, cloudName, publicId, actor]
    );

    if (reservedRows.length !== 1) {
      throw new Error("Video reservation identity unavailable.");
    }

    if (ownsTransaction) await connection.commit();

    return {
      id: reservedRows[0].id,
      token,
      publicId
    };

  } catch (error) {

    if (ownsTransaction) await connection.rollback();
    throw error;

  } finally {

    if (ownsTransaction) connection.release();
  }
}

async function verifyVideoReservation(
  propertyId,
  actor,
  token,
  publicId
) {

  if (
    typeof token !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token) ||
    !actor ||
    publicId !==
      propertyMediaFolder(config, propertyId, 'video') + '/' +
      token
  ) {
    throw new AppError(
      'Valid video upload reservation required',
      400
    );
  }

  const [rows] = await pool.query(
    'SELECT id FROM media_upload_registry ' +
    'WHERE upload_token = ? AND property_id = ? ' +
    'AND cloud_name = ? AND cloudinary_public_id = ? ' +
    "AND resource_type = 'video' AND status = 'pending' " +
    'AND BINARY requested_by_clerk_user_id = BINARY ? ' +
    'AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)',
    [
      token,
      propertyId,
      config.cloudinary.cloudName,
      publicId,
      actor
    ]
  );

  if (rows.length !== 1) {
    throw new AppError(
      'Video reservation is invalid, expired or already used',
      409
    );
  }

  return true;
}

async function attachVideoReservation(
  connection,
  propertyId,
  asset,
  actor
) {

  if (!actor || !asset.upload_token) {
    throw new AppError(
      'Video reservation required',
      400
    );
  }

  const [result] = await connection.query(
    "UPDATE media_upload_registry SET status = 'attached', " +
    'secure_url = ?, uploaded_at = NOW(), attached_at = NOW() ' +
    'WHERE upload_token = ? AND property_id = ? ' +
    'AND cloud_name = ? AND cloudinary_public_id = ? ' +
    "AND resource_type = 'video' AND status = 'pending' " +
    'AND BINARY requested_by_clerk_user_id = BINARY ? ' +
    'AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)',
    [
      asset.secure_url,
      asset.upload_token,
      propertyId,
      config.cloudinary.cloudName,
      asset.cloudinary_public_id,
      actor
    ]
  );

  if (result.affectedRows !== 1) {
    throw new AppError(
      'Video reservation attachment rejected',
      409
    );
  }
}

async function reserveIdempotentVideoUpload(propertyId, actor, key) {
  const result = await executeIdempotentMutation(pool, {
    actorClerkId: actor,
    operation: "video.sign_upload",
    idempotencyKey: key,
    payload: { propertyId: String(propertyId) }
  }, async connection => {
    const reservation = await reserveVideoUpload(
      propertyId, actor, connection
    );

    return {
      entityId: reservation.id,
      entityType: "video_upload_reservation"
    };
  });

  const receipt = result.receipt;

  if (!receipt || receipt.entityType !== "video_upload_reservation") {
    throw new Error("Invalid video reservation receipt.");
  }

  return findReusableVideoReservation(
    receipt.entityId, propertyId, actor
  );
}

async function findReusableVideoReservation(id, propertyId, actor) {
  const [rows] = await pool.query(
    'SELECT upload_token AS token, CAST(cloudinary_public_id AS CHAR CHARACTER SET utf8mb4) AS publicId ' +
    'FROM media_upload_registry ' +
    'WHERE id = ? AND property_id = ? AND cloud_name = ? ' +
    "AND resource_type = 'video' AND status = 'pending' " +
    'AND BINARY requested_by_clerk_user_id = BINARY ? ' +
    'AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)',
    [id, propertyId, config.cloudinary.cloudName, actor]
  );

  if (rows.length !== 1) {
    throw new AppError(
      "Video reservation expired or already used. Start a new upload.",
      409
    );
  }

  const reservation = rows[0];

  if (typeof reservation.token !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(reservation.token) ||
      reservation.publicId !==
      propertyMediaFolder(config, propertyId, 'video') + '/' + reservation.token) {
    throw new Error("Invalid stored video reservation identity.");
  }

  return reservation;
}

module.exports = {
  reserveIdempotentVideoUpload,
  reserveVideoUpload,
  verifyVideoReservation,
  attachVideoReservation
};
