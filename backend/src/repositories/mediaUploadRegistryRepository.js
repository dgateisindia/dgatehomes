const { propertyMediaFolder, assertMediaPublicId } = require('../utils/mediaEnvironmentGuard');
const { randomUUID } = require('node:crypto');
const { pool } = require('../config/db');
const config = require('../config/env');
const AppError = require('../utils/appError');

async function reserveImageUpload(
  propertyId,
  adminContext,
  mutationIdentity = null
) {

  const cloudName = config.cloudinary.cloudName;

  if (!cloudName) {
    throw new AppError('Media storage is unavailable', 503);
  }

  if (
    mutationIdentity !== null &&
    (
      !Buffer.isBuffer(mutationIdentity.scopeHash) ||
      mutationIdentity.scopeHash.length !== 32 ||
      !Buffer.isBuffer(mutationIdentity.fingerprint) ||
      mutationIdentity.fingerprint.length !== 32 ||
      mutationIdentity.operation !== 'image.upload'
    )
  ) {
    throw new AppError(
      'Invalid image mutation reservation identity.',
      409
    );
  }

  const token = randomUUID();

  const publicId =
    propertyMediaFolder(config, propertyId) + '/' +
    token;

  const values = [
    token,
    propertyId,
    cloudName,
    publicId,
    adminContext.clerkUserId
  ];

  if (mutationIdentity === null) {

    // Backward compatibility for legacy requests.
    await pool.query(
      'INSERT INTO media_upload_registry ' +
      '(upload_token, property_id, resource_type, cloud_name, ' +
      'cloudinary_public_id, status, requested_by_clerk_user_id, ' +
      'mutation_scope_hash) ' +
      "VALUES (?, ?, 'image', ?, ?, 'pending', ?, NULL)",
      values
    );

  } else {

    // Link only an existing matching pending mutation.
    // The reservation and its scope are inserted together.
    const [result] = await pool.query(
      'INSERT INTO media_upload_registry ' +
      '(upload_token, property_id, resource_type, cloud_name, ' +
      'cloudinary_public_id, status, requested_by_clerk_user_id, ' +
      'mutation_scope_hash) ' +
      "SELECT ?, ?, 'image', ?, ?, 'pending', ?, scope_hash " +
      'FROM admin_mutation_idempotency ' +
      'WHERE scope_hash = ? AND request_fingerprint = ? ' +
      "AND operation = 'image.upload' AND state = 'pending'",
      [
        ...values,
        mutationIdentity.scopeHash,
        mutationIdentity.fingerprint
      ]
    );

    if (result.affectedRows !== 1) {
      throw new AppError(
        'Image mutation reservation is unavailable or no longer pending.',
        409
      );
    }
  }

  return {
    token,
    publicId,
    cloudName,
    propertyId
  };
}

async function markImageUploaded(reservation, uploaded) {
  assertMediaPublicId(config, reservation.publicId, 'image', reservation.propertyId);

  if (
    !uploaded ||
    uploaded.public_id !== reservation.publicId ||
    typeof uploaded.secure_url !== 'string' ||
    !uploaded.secure_url.startsWith('https://') ||
    uploaded.secure_url.length > 1000
  ) {
    throw new AppError(
      'Media storage returned an invalid asset identity',
      502
    );
  }

  const [result] = await pool.query(
    "UPDATE media_upload_registry SET status = 'uploaded', " +
    'secure_url = ?, uploaded_at = NOW() ' +
    "WHERE upload_token = ? AND status = 'pending'",
    [
      uploaded.secure_url,
      reservation.token
    ]
  );

  if (result.affectedRows !== 1) {
    throw new AppError(
      'Upload registry state changed unexpectedly',
      409
    );
  }
}

async function attachImageUpload(connection, propertyId, asset) {
  assertMediaPublicId(config, asset.public_id, 'image', propertyId);

  if (!asset.upload_token) {
    throw new AppError('Upload reservation is required', 500);
  }

  const [result] = await connection.query(
    "UPDATE media_upload_registry SET status = 'attached', " +
    'attached_at = NOW() ' +
    'WHERE upload_token = ? AND property_id = ? ' +
    "AND resource_type = 'image' AND status = 'uploaded' " +
    'AND cloudinary_public_id = ? AND cloud_name = ?',
    [
      asset.upload_token,
      propertyId,
      asset.public_id,
      config.cloudinary.cloudName
    ]
  );

  if (result.affectedRows !== 1) {
    throw new AppError(
      'Image upload reservation could not be attached',
      409
    );
  }
}

async function queueFailedImageUpload(reservation, reason) {

  if (
    !['upload_failed', 'database_write_failed'].includes(reason)
  ) {
    throw new Error('Invalid cleanup reason');
  }

  const connection = await pool.getConnection();

  try {

    await connection.beginTransaction();

    const [result] = await connection.query(
      "UPDATE media_upload_registry SET status = 'cleanup_pending', " +
      'last_error = ? WHERE upload_token = ? ' +
      "AND status IN ('pending', 'uploaded')",
      [
        reason,
        reservation.token
      ]
    );

    // Do not queue cleanup for attached or previously queued assets

    if (result.affectedRows === 0) {
      await connection.commit();
      return false;
    }

    await connection.query(
      'INSERT INTO media_cleanup_jobs ' +
      '(registry_id, property_id, resource_type, cloud_name, ' +
      'cloudinary_public_id, reason, status, next_retry_at) ' +
      'SELECT id, property_id, resource_type, cloud_name, ' +
      "cloudinary_public_id, ?, 'pending', " +
      'DATE_ADD(NOW(), INTERVAL 15 MINUTE) ' +
      'FROM media_upload_registry WHERE upload_token = ?',
      [
        reason,
        reservation.token
      ]
    );

    await connection.commit();

    return true;

  } catch (error) {

    await connection.rollback();

    throw error;

  } finally {

    connection.release();
  }
}

module.exports = {
  reserveImageUpload,
  markImageUploaded,
  attachImageUpload,
  queueFailedImageUpload
};
