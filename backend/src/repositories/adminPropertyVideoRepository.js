const { propertyMediaFolder, assertMediaPublicId } = require('../utils/mediaEnvironmentGuard');
const { executeIdempotentMutation, createMutationIdentity } = require('../utils/adminMutationIdempotency');
const { findCompletedMutation } = require('../utils/completedMutationLookup');
const { getAuditRequestId } = require('../utils/requestAuditContext');
const { pool } = require('../config/db');
const config = require('../config/env');
const AppError = require('../utils/appError');
const { attachVideoReservation } = require('./videoUploadRegistryRepository');

/**
 * Formats a property_videos row for safe API output.
 */
function sanitizeVideoRow(row) {
  return {
    id: Number(row.id),
    property_id: Number(row.property_id),
    title: row.title || null,
    video_url: row.video_url,
    thumbnail_url: row.thumbnail_url || null,
    duration_seconds: row.duration_seconds != null ? Number(row.duration_seconds) : null,
    file_size_bytes: row.file_size_bytes != null ? Number(row.file_size_bytes) : null,
    width_px: row.width_px != null ? Number(row.width_px) : null,
    height_px: row.height_px != null ? Number(row.height_px) : null,
    format: row.format || null,
    sort_order: Number(row.sort_order),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Retrieves all videos for a property ordered by sort_order ASC, id ASC.
 */
async function findVideosByPropertyId(propertyId, executor = pool) {
  const [rows] = await executor.query(
    `
      SELECT
        id,
        property_id,
        title,
        video_url,
        thumbnail_url,
        duration_seconds,
        file_size_bytes,
        width_px,
        height_px,
        format,
        sort_order,
        created_at,
        updated_at
      FROM property_videos
      WHERE property_id = ?
      ORDER BY sort_order ASC, id ASC
    `,
    [propertyId]
  );
  return rows.map(sanitizeVideoRow);
}

/**
 * Retrieves a single video record (including internal cloudinary_public_id).
 */
async function findVideoByIdAndPropertyId(videoId, propertyId, executor = pool) {
  const [rows] = await executor.query(
    `
      SELECT
        id,
        property_id,
        title,
        video_url,
        cloudinary_public_id,
        thumbnail_url,
        duration_seconds,
        file_size_bytes,
        width_px,
        height_px,
        format,
        sort_order,
        created_at,
        updated_at
      FROM property_videos
      WHERE id = ? AND property_id = ?
      LIMIT 1
    `,
    [videoId, propertyId]
  );
  return rows[0] || null;
}

/**
 * Counts total existing videos for a property.
 */
async function countVideosByPropertyId(propertyId) {
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS total FROM property_videos WHERE property_id = ?',
    [propertyId]
  );
  return Number(rows[0]?.total || 0);
}

/**
 * Inserts a verified Cloudinary video asset into property_videos within a transaction.
 */
async function insertPropertyVideoTransaction(propertyId, assetData, adminContext = {}, callerConnection = null) {
  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {
    if (ownsTransaction) await connection.beginTransaction();
    const [propertyRows] = await connection.query(
      'SELECT id FROM properties WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [propertyId]
    );

    if (!propertyRows.length) {
      throw new AppError('Property not found', 404);
    }


    // Lock existing property videos to compute sort_order
    const [statsRows] = await connection.query(
      `
        SELECT
          COUNT(*) AS totalCount,
          COALESCE(MAX(sort_order), 0) AS maxSortOrder
        FROM property_videos
        WHERE property_id = ?
        FOR UPDATE
      `,
      [propertyId]
    );

    const stats = statsRows[0] || { totalCount: 0, maxSortOrder: 0 };
    if (
      Number(stats.totalCount) >=
      (config.media?.maxVideosPerProperty || 3)
    ) {
      throw new AppError(
        'Maximum videos per property exceeded',
        409
      );
    }

    const sortOrder = Number(stats.maxSortOrder) + 1;

    const [res] = await connection.query(
      `
        INSERT INTO property_videos (
          property_id,
          title,
          video_url,
          cloudinary_public_id,
          thumbnail_url,
          duration_seconds,
          file_size_bytes,
          width_px,
          height_px,
          format,
          sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        propertyId,
        assetData.title || null,
        assetData.video_url,
        assetData.cloudinary_public_id,
        assetData.thumbnail_url || null,
        assetData.duration_seconds || null,
        assetData.file_size_bytes || null,
        assetData.width_px || null,
        assetData.height_px || null,
        assetData.format || null,
        sortOrder,
      ]
    );

    const videoId = res.insertId;

    await attachVideoReservation(
      connection,
      propertyId,
      assetData,
      adminContext.actorClerkId
    );

    // Write the upload audit within the same transaction.

    await connection.query(
      'INSERT INTO admin_activity_logs ' +
      '(request_id, clerk_user_id, action, entity_type, entity_id, ' +
      'old_values, new_values, ip_address, user_agent) ' +
      "VALUES (?, ?, 'VIDEO_UPLOAD', 'property_videos', ?, NULL, ?, ?, ?)",
      [
        getAuditRequestId(),
        adminContext.actorClerkId,
        videoId,
        JSON.stringify({
          property_id: propertyId,
          title: assetData.title
        }),
        adminContext.ipAddress || null,
        adminContext.userAgent || null
      ]
    );

    if (ownsTransaction) await connection.commit();
    return videoId;
  } catch (error) {
    if (ownsTransaction) await connection.rollback();
    throw error;
  } finally {
    if (ownsTransaction) connection.release();
  }
}

/**
 * Updates video title within a transaction.
 */

async function lockVideoProperty(connection, propertyId) {

  const [rows] = await connection.query(
    'SELECT id FROM properties ' +
    'WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
    [propertyId]
  );

  if (!rows.length) {
    throw new AppError('Property not found', 404);
  }
}

async function findLockedVideo(
  connection,
  propertyId,
  videoId
) {

  const [rows] = await connection.query(
    'SELECT id, title, video_url, cloudinary_public_id, sort_order ' +
    'FROM property_videos WHERE id = ? AND property_id = ? FOR UPDATE',
    [videoId, propertyId]
  );

  if (!rows.length) {
    throw new AppError('Video not found', 404);
  }

  return rows[0];
}

async function writeVideoAudit(
  connection,
  adminContext,
  action,
  entityId,
  oldValues,
  newValues
) {

  if (!adminContext?.actorClerkId) {
    throw new AppError('Administrator identity required', 403);
  }

  await connection.query(
    'INSERT INTO admin_activity_logs ' +
    '(clerk_user_id, action, entity_type, entity_id, ' +
    'old_values, new_values, ip_address, user_agent, request_id) ' +
    "VALUES (?, ?, 'property_videos', ?, ?, ?, ?, ?, ?)",
    [
      adminContext.actorClerkId,
      action,
      entityId,
      oldValues == null
        ? null
        : JSON.stringify(oldValues),
      newValues == null
        ? null
        : JSON.stringify(newValues),
      adminContext.ipAddress || null,
      adminContext.userAgent || null,
      getAuditRequestId()
    ]
  );
}

function normalizeVideoOrder(items, existingRows) {

  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length !== existingRows.length
  ) {
    throw new AppError(
      'Video reorder must include every current video',
      409
    );
  }

  const existingIds =
    new Set(existingRows.map(row => String(row.id)));

  const seenIds = new Set();
  const seenOrders = new Set();

  const normalized = items.map(item => {

    const rawId = item?.id;
    const order = item?.sort_order;

    if (
      !['string', 'number'].includes(typeof rawId) ||
      !/^[1-9][0-9]*$/.test(String(rawId)) ||
      !Number.isSafeInteger(Number(rawId)) ||
      !Number.isSafeInteger(order) ||
      order < 0 ||
      order > 4294967295
    ) {
      throw new AppError('Invalid video reorder values', 400);
    }

    const id = String(rawId);

    if (
      !existingIds.has(id) ||
      seenIds.has(id) ||
      seenOrders.has(order)
    ) {
      throw new AppError(
        'Duplicate or unavailable video reorder entry',
        409
      );
    }

    seenIds.add(id);
    seenOrders.add(order);

    return {
      id,
      sort_order: order
    };
  });

  normalized.sort(
    (a, b) => a.sort_order - b.sort_order
  );

  return normalized.map((item, index) => ({
    id: item.id,
    sort_order: index + 1
  }));
}

async function enqueueVideoDeletion(
  connection,
  propertyId,
  video
) {

  const cloudName = config.cloudinary.cloudName;

  const publicId = Buffer.isBuffer(video.cloudinary_public_id) ? video.cloudinary_public_id.toString('utf8') : video.cloudinary_public_id;

  const prefix =
    propertyMediaFolder(config, propertyId, 'video') + '/';

  assertMediaPublicId(config, publicId, 'video', propertyId);

  let deliveryUrl;

  try {
    deliveryUrl = new URL(video.video_url);
  } catch {
    throw new AppError('Invalid stored video URL', 409);
  }

  if (
    !cloudName ||
    deliveryUrl.protocol !== 'https:' ||
    deliveryUrl.hostname !== 'res.cloudinary.com' ||
    !deliveryUrl.pathname.startsWith(
      '/' + cloudName + '/video/upload/'
    ) ||
    typeof publicId !== 'string' ||
    !publicId.startsWith(prefix) ||
    publicId.length <= prefix.length ||
    publicId.length > 255 ||
    !/^[A-Za-z0-9_/-]+$/.test(publicId)
  ) {
    throw new AppError(
      'Stored video identity requires review',
      409
    );
  }

  const [rows] = await connection.query(
    'SELECT id, property_id, status ' +
    'FROM media_upload_registry ' +
    'WHERE cloud_name = ? ' +
    "AND resource_type = 'video' " +
    'AND cloudinary_public_id = ? FOR UPDATE',
    [cloudName, publicId]
  );

  const registered = rows[0] || null;

  if (registered) {

    if (
      registered.status !== 'attached' ||
      String(registered.property_id) !== String(propertyId)
    ) {
      throw new AppError(
        'Video registry ownership or state mismatch',
        409
      );
    }

    const [result] = await connection.query(
      "UPDATE media_upload_registry SET status = 'cleanup_pending' " +
      "WHERE id = ? AND status = 'attached'",
      [registered.id]
    );

    if (result.affectedRows !== 1) {
      throw new AppError('Video registry state changed', 409);
    }
  }

  await connection.query(
    'INSERT INTO media_cleanup_jobs ' +
    '(registry_id, property_id, resource_type, cloud_name, ' +
    'cloudinary_public_id, reason, status, next_retry_at) ' +
    "VALUES (?, ?, 'video', ?, ?, 'admin_deleted_media', 'pending', " +
    'DATE_ADD(NOW(), INTERVAL 24 HOUR))',
    [
      registered ? registered.id : null,
      propertyId,
      cloudName,
      publicId
    ]
  );
}

async function updateVideoTitleTransaction(
  videoId,
  propertyId,
  title,
  adminContext = {}, callerConnection = null
) {

  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {

    if (ownsTransaction) await connection.beginTransaction();

    await lockVideoProperty(connection, propertyId);

    const current = await findLockedVideo(
      connection,
      propertyId,
      videoId
    );

    await connection.query(
      'UPDATE property_videos SET title = ? ' +
      'WHERE id = ? AND property_id = ?',
      [title, videoId, propertyId]
    );

    await writeVideoAudit(
      connection,
      adminContext,
      'VIDEO_UPDATE',
      videoId,
      { title: current.title },
      { title, property_id: propertyId }
    );

    if (ownsTransaction) await connection.commit();

  } catch (error) {

    if (ownsTransaction) await connection.rollback();
    throw error;

  } finally {

    if (ownsTransaction) connection.release();
  }
}

async function reorderVideosTransaction(
  propertyId,
  videosOrder,
  adminContext = {}, callerConnection = null
) {

  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {

    if (ownsTransaction) await connection.beginTransaction();

    await lockVideoProperty(connection, propertyId);

    const [existingRows] = await connection.query(
      'SELECT id, sort_order FROM property_videos ' +
      'WHERE property_id = ? FOR UPDATE',
      [propertyId]
    );

    const normalized =
      normalizeVideoOrder(videosOrder, existingRows);

    for (const item of normalized) {

      await connection.query(
        'UPDATE property_videos SET sort_order = ? ' +
        'WHERE id = ? AND property_id = ?',
        [item.sort_order, item.id, propertyId]
      );
    }

    await writeVideoAudit(
      connection,
      adminContext,
      'VIDEO_REORDER',
      propertyId,
      { videos: existingRows },
      { videos: normalized }
    );

    if (ownsTransaction) await connection.commit();

  } catch (error) {

    if (ownsTransaction) await connection.rollback();
    throw error;

  } finally {

    if (ownsTransaction) connection.release();
  }
}

async function deleteVideoTransaction(
  videoId,
  propertyId,
  adminContext = {}, callerConnection = null
) {

  const ownsTransaction = callerConnection == null;
  const connection = callerConnection || await pool.getConnection();

  try {

    if (ownsTransaction) await connection.beginTransaction();

    await lockVideoProperty(connection, propertyId);

    const video = await findLockedVideo(
      connection,
      propertyId,
      videoId
    );

    await connection.query(
      'DELETE FROM property_videos ' +
      'WHERE id = ? AND property_id = ?',
      [videoId, propertyId]
    );

    await enqueueVideoDeletion(
      connection,
      propertyId,
      video
    );

    const [remaining] = await connection.query(
      'SELECT id FROM property_videos ' +
      'WHERE property_id = ? ' +
      'ORDER BY sort_order ASC, id ASC FOR UPDATE',
      [propertyId]
    );

    for (let i = 0; i < remaining.length; i++) {

      await connection.query(
        'UPDATE property_videos SET sort_order = ? ' +
        'WHERE id = ? AND property_id = ?',
        [i + 1, remaining[i].id, propertyId]
      );
    }

    await writeVideoAudit(
      connection,
      adminContext,
      'VIDEO_DELETE',
      videoId,
      {
        property_id: propertyId,
        title: video.title
      },
      {
        cleanup_queued: true
      }
    );

    if (ownsTransaction) await connection.commit();

  } catch (error) {

    if (ownsTransaction) await connection.rollback();

    throw error;

  } finally {

    if (ownsTransaction) connection.release();
  }
}

function verifyAttachmentReceipt(receipt, propertyId) {
  if (!receipt ||
      receipt.entityType !== "property_video" ||
      receipt.entityId !== String(propertyId)) {
    throw new Error("Invalid video attachment receipt.");
  }
}

async function findCompletedVideoAttachment(input, propertyId) {
  const identity = createMutationIdentity(input);
  const receipt = await findCompletedMutation(pool, identity);

  if (receipt) {
    verifyAttachmentReceipt(receipt, propertyId);
  }

  return receipt;
}

async function insertIdempotentPropertyVideo(
  propertyId, assetData, adminContext, input
) {
  const result = await executeIdempotentMutation(
    pool, input, async connection => {
      await insertPropertyVideoTransaction(
        propertyId, assetData, adminContext, connection
      );

      return {
        entityId: String(propertyId),
        entityType: "property_video"
      };
    }
  );

  verifyAttachmentReceipt(result.receipt, propertyId);

  return result.receipt;
}

module.exports = {
  findCompletedVideoAttachment,
  insertIdempotentPropertyVideo,
  sanitizeVideoRow,
  findVideosByPropertyId,
  findVideoByIdAndPropertyId,
  countVideosByPropertyId,
  insertPropertyVideoTransaction,
  updateVideoTitleTransaction,
  reorderVideosTransaction,
  deleteVideoTransaction,
};
