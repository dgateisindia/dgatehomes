const { pool } = require('../config/db');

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
async function findVideosByPropertyId(propertyId) {
  const [rows] = await pool.query(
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
async function findVideoByIdAndPropertyId(videoId, propertyId) {
  const [rows] = await pool.query(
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
async function insertPropertyVideoTransaction(propertyId, assetData, adminContext = {}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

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

    // Optional audit log if adminContext has actor
    if (adminContext.actorClerkId) {
      await connection.query(
        `
          INSERT INTO admin_audit_logs (
            actor_clerk_id,
            action,
            target_entity,
            target_id,
            details_json,
            ip_address,
            user_agent
          ) VALUES (?, 'VIDEO_UPLOAD', 'property_videos', ?, ?, ?, ?)
        `,
        [
          adminContext.actorClerkId,
          String(videoId),
          JSON.stringify({
            property_id: propertyId,
            cloudinary_public_id: assetData.cloudinary_public_id,
            title: assetData.title,
            duration: assetData.duration_seconds,
            bytes: assetData.file_size_bytes,
          }),
          adminContext.ipAddress || null,
          adminContext.userAgent || null,
        ]
      ).catch((err) => console.warn('[Audit Log Warning]', err.message));
    }

    await connection.commit();
    return videoId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Updates video title within a transaction.
 */
async function updateVideoTitleTransaction(videoId, propertyId, title, adminContext = {}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await connection.query(
      'UPDATE property_videos SET title = ? WHERE id = ? AND property_id = ?',
      [title, videoId, propertyId]
    );

    if (adminContext.actorClerkId) {
      await connection.query(
        `
          INSERT INTO admin_audit_logs (
            actor_clerk_id,
            action,
            target_entity,
            target_id,
            details_json,
            ip_address,
            user_agent
          ) VALUES (?, 'VIDEO_UPDATE', 'property_videos', ?, ?, ?, ?)
        `,
        [
          adminContext.actorClerkId,
          String(videoId),
          JSON.stringify({ property_id: propertyId, title }),
          adminContext.ipAddress || null,
          adminContext.userAgent || null,
        ]
      ).catch((err) => console.warn('[Audit Log Warning]', err.message));
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Reorders videos atomically for a property.
 */
async function reorderVideosTransaction(propertyId, videosOrder, adminContext = {}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.query(
      'SELECT id FROM property_videos WHERE property_id = ? FOR UPDATE',
      [propertyId]
    );

    const existingIdSet = new Set(existingRows.map((r) => Number(r.id)));

    for (const item of videosOrder) {
      const vidId = Number(item.id);
      const newOrder = Number(item.sort_order);
      if (existingIdSet.has(vidId) && Number.isInteger(newOrder)) {
        await connection.query(
          'UPDATE property_videos SET sort_order = ? WHERE id = ? AND property_id = ?',
          [newOrder, vidId, propertyId]
        );
      }
    }

    if (adminContext.actorClerkId) {
      await connection.query(
        `
          INSERT INTO admin_audit_logs (
            actor_clerk_id,
            action,
            target_entity,
            target_id,
            details_json,
            ip_address,
            user_agent
          ) VALUES (?, 'VIDEO_REORDER', 'property_videos', ?, ?, ?, ?)
        `,
        [
          adminContext.actorClerkId,
          String(propertyId),
          JSON.stringify({ reorderedCount: videosOrder.length }),
          adminContext.ipAddress || null,
          adminContext.userAgent || null,
        ]
      ).catch((err) => console.warn('[Audit Log Warning]', err.message));
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Deletes a video record and repacks sort_order.
 */
async function deleteVideoTransaction(videoId, propertyId, adminContext = {}) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    await connection.query(
      'DELETE FROM property_videos WHERE id = ? AND property_id = ?',
      [videoId, propertyId]
    );

    // Re-pack remaining sort orders sequentially
    const [remaining] = await connection.query(
      'SELECT id FROM property_videos WHERE property_id = ? ORDER BY sort_order ASC, id ASC FOR UPDATE',
      [propertyId]
    );

    for (let i = 0; i < remaining.length; i += 1) {
      await connection.query(
        'UPDATE property_videos SET sort_order = ? WHERE id = ?',
        [i + 1, remaining[i].id]
      );
    }

    if (adminContext.actorClerkId) {
      await connection.query(
        `
          INSERT INTO admin_audit_logs (
            actor_clerk_id,
            action,
            target_entity,
            target_id,
            details_json,
            ip_address,
            user_agent
          ) VALUES (?, 'VIDEO_DELETE', 'property_videos', ?, ?, ?, ?)
        `,
        [
          adminContext.actorClerkId,
          String(videoId),
          JSON.stringify({ property_id: propertyId }),
          adminContext.ipAddress || null,
          adminContext.userAgent || null,
        ]
      ).catch((err) => console.warn('[Audit Log Warning]', err.message));
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  sanitizeVideoRow,
  findVideosByPropertyId,
  findVideoByIdAndPropertyId,
  countVideosByPropertyId,
  insertPropertyVideoTransaction,
  updateVideoTitleTransaction,
  reorderVideosTransaction,
  deleteVideoTransaction,
};
