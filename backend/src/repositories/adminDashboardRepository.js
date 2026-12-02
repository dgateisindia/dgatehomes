const { pool } = require('../config/db');

/**
 * Retrieves aggregate summary metrics for properties.
 * Excludes soft-deleted properties (deleted_at IS NULL).
 *
 * @returns {Promise<{
 *   totalProperties: number,
 *   publishedProperties: number,
 *   draftProperties: number,
 *   archivedProperties: number,
 *   featuredProperties: number,
 *   propertiesPublishedThisMonth: number
 * }>}
 */
async function getPropertySummaryMetrics(connection = pool) {
  const query = `
SELECT
  COUNT(*) AS totalProperties,
  DATE_FORMAT(CURRENT_TIMESTAMP, '%Y-%m-%d %H:%i:%s') AS asOf,

  COALESCE(SUM(
    CASE WHEN visible.id IS NOT NULL
      THEN 1 ELSE 0 END
  ), 0) AS publishedProperties,

  COALESCE(SUM(
    CASE WHEN p.status = 'published'
      THEN 1 ELSE 0 END
  ), 0) AS publishedStatusProperties,

  COALESCE(SUM(
    CASE
      WHEN p.status = 'published'
        AND p.expires_at IS NOT NULL
        AND p.expires_at <= CURRENT_TIMESTAMP
      THEN 1 ELSE 0
    END
  ), 0) AS expiredPublishedProperties,

  COALESCE(SUM(
    CASE WHEN p.status = 'draft'
      THEN 1 ELSE 0 END
  ), 0) AS draftProperties,

  COALESCE(SUM(
    CASE WHEN p.status = 'archived'
      THEN 1 ELSE 0 END
  ), 0) AS archivedProperties,

  COALESCE(SUM(
    CASE
      WHEN visible.id IS NOT NULL
        AND p.is_featured = 1
      THEN 1 ELSE 0
    END
  ), 0) AS featuredProperties,

  (
    SELECT COUNT(DISTINCT h.property_id)
    FROM property_status_history h
    INNER JOIN properties hp
      ON hp.id = h.property_id
      AND hp.deleted_at IS NULL
    WHERE h.new_status = 'published'
      AND (
        h.old_status IS NULL OR
        h.old_status <> 'published'
      )
      AND h.created_at >=
        DATE_FORMAT(CURRENT_TIMESTAMP, '%Y-%m-01 00:00:00')
      AND h.created_at <= CURRENT_TIMESTAMP
  ) AS propertiesPublishedThisMonth

FROM properties p

LEFT JOIN vw_public_properties visible
  ON visible.id = p.id

WHERE p.deleted_at IS NULL
  `;
  const [rows] = await connection.query(query);
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error('Invalid property dashboard metrics response');
  }
  const row = rows[0];
  const metrics = {};
  for (const key of ["totalProperties","publishedProperties","publishedStatusProperties","expiredPublishedProperties","draftProperties","archivedProperties","featuredProperties","propertiesPublishedThisMonth"]) {
    const raw = row[key];
    if (raw === null || raw === undefined || raw === "") {
      throw new Error('Missing property dashboard metric: ' + key);
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error('Invalid property dashboard metric: ' + key);
    }
    metrics[key] = value;
  }
  if (typeof row.asOf !== "string" ||
      !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.asOf)) {
    throw new Error("Invalid dashboard reporting timestamp");
  }
  
  return { ...metrics, asOf: row.asOf };
}

/**
 * Retrieves aggregate summary metrics for enquiries.
 *
 * @returns {Promise<{
 *   totalEnquiries: number,
 *   newEnquiries: number,
 *   contactedEnquiries: number,
 *   inProgressEnquiries: number,
 *   closedEnquiries: number,
 *   overdueFollowUps: number,
 *   enquiriesToday: number,
 *   enquiriesThisWeek: number
 * }>}
 */
async function getEnquirySummaryMetrics(connection, asOf) {
  const query = `
    SELECT
      COUNT(*) AS totalEnquiries,
      COALESCE(SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END), 0) AS newEnquiries,
      COALESCE(SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END), 0) AS contactedEnquiries,
      COALESCE(SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END), 0) AS inProgressEnquiries,
      COALESCE(SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END), 0) AS closedEnquiries,
      COALESCE(SUM(CASE
        WHEN status != 'closed' AND next_follow_up_at IS NOT NULL AND next_follow_up_at < clock.as_of
        THEN 1 ELSE 0 END
      ), 0) AS overdueFollowUps,
      COALESCE(SUM(CASE WHEN created_at >= DATE(clock.as_of) AND created_at <= clock.as_of THEN 1 ELSE 0 END), 0) AS enquiriesToday,
      COALESCE(SUM(CASE
        WHEN created_at >= DATE_SUB(
          DATE(clock.as_of),
          INTERVAL WEEKDAY(clock.as_of) DAY
        ) AND created_at <= clock.as_of
        THEN 1 ELSE 0 END
      ), 0) AS enquiriesThisWeek
    FROM enquiries
    CROSS JOIN (
      SELECT CAST(? AS DATETIME) AS as_of
    ) clock
  `;

  const [rows] = await connection.query(query, [asOf]);
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Invalid enquiry dashboard metrics response");
  }
  const metrics = {};
  for (const key of ["totalEnquiries","newEnquiries","contactedEnquiries","inProgressEnquiries","closedEnquiries","overdueFollowUps","enquiriesToday","enquiriesThisWeek"]) {
    const raw = rows[0][key];
    if (raw === null || raw === undefined || raw === "") {
      throw new Error("Missing enquiry dashboard metric: " + key);
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error("Invalid enquiry dashboard metric: " + key);
    }
    metrics[key] = value;
  }
  return metrics;
}

/**
 * Retrieves the latest properties ordered by creation date descending.
 * Does not expose internal creator Clerk IDs or soft-deleted records.
 *
 * @param {number} limit - Maximum number of properties to return (defaults to 5)
 * @returns {Promise<Array>}
 */
async function getRecentProperties(limit = 5, connection = pool, asOf = null) {
  const query = `
    SELECT
      p.id,
      p.title,
      p.slug,
      p.price,
      p.location,
      p.property_type,
      p.listing_type,
      p.status,
      p.expires_at,
      CASE
        WHEN p.status = 'published'
          AND p.expires_at IS NOT NULL
          AND p.expires_at <= COALESCE(CAST(? AS DATETIME), CURRENT_TIMESTAMP)
        THEN 1 ELSE 0
      END AS is_expired,
      p.bedrooms,
      p.bathrooms,
      p.area,
      p.area_unit,
      p.is_featured,
      p.created_at,
      pt.name AS property_type_name
    FROM properties p
    LEFT JOIN property_types pt ON p.property_type_id = pt.id
    WHERE p.deleted_at IS NULL
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT ?
  `;

  const [rows] = await connection.query(query, [asOf, Math.min(50, Math.max(1, parseInt(limit, 10) || 5))]);
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    price: Number(row.price),
    location: row.location,
    propertyType: row.property_type_name || row.property_type || 'Property',
    listingType: row.listing_type,
    status: row.status,
    expiresAt: row.expires_at || null,
    isExpired: Number(row.is_expired) === 1,
    isPubliclyVisible: row.status === 'published' && Number(row.is_expired) === 0,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    area: Number(row.area),
    areaUnit: row.area_unit,
    isFeatured: Boolean(row.is_featured),
    createdAt: row.created_at,
  }));
}

/**
 * Retrieves the latest enquiries ordered by creation date descending.
 * Joins property details where available.
 *
 * @param {number} limit - Maximum number of enquiries to return (defaults to 5)
 * @returns {Promise<Array>}
 */
async function getRecentEnquiries(limit = 5, connection = pool) {
  const query = `
    SELECT
      e.id,
      e.property_id,
      e.name,
      e.phone,
      e.email,
      e.message,
      e.source,
      e.status,
      e.created_at,
      p.title AS property_title,
      p.slug AS property_slug
    FROM enquiries e
    LEFT JOIN properties p ON e.property_id = p.id
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT ?
  `;

  const [rows] = await connection.query(query, [Math.min(50, Math.max(1, parseInt(limit, 10) || 5))]);
  return rows.map((row) => ({
    id: row.id,
    propertyId: row.property_id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    message: row.message,
    source: row.source,
    status: row.status,
    createdAt: row.created_at,
    propertyTitle: row.property_title || null,
    propertySlug: row.property_slug || null,
  }));
}

/**
 * Retrieves upcoming follow-up schedules that are not closed.
 * Ordered by next_follow_up_at ascending.
 *
 * @param {number} limit - Maximum number of follow-ups to return (defaults to 5)
 * @returns {Promise<Array>}
 */
async function getUpcomingFollowUps(limit, connection, asOf) {
  const query = `
    SELECT
      e.id,
      e.property_id,
      e.name,
      e.phone,
      e.email,
      e.status,
      e.next_follow_up_at,
      e.assigned_to_clerk_user_id,
      p.title AS property_title,
      p.slug AS property_slug,
      ap.display_name AS assigned_admin_name,
      CASE WHEN e.next_follow_up_at < CAST(? AS DATETIME)
        THEN 1 ELSE 0 END AS is_overdue
    FROM enquiries e
    LEFT JOIN properties p ON e.property_id = p.id
    LEFT JOIN admin_profiles ap ON BINARY e.assigned_to_clerk_user_id = BINARY ap.clerk_user_id
    WHERE e.status != 'closed' AND e.next_follow_up_at IS NOT NULL
    ORDER BY e.next_follow_up_at ASC, e.id ASC
    LIMIT ?
  `;

  const [rows] = await connection.query(query, [asOf, Math.min(50, Math.max(1, parseInt(limit, 10) || 5))]);
  return rows.map((row) => ({
    id: row.id,
    propertyId: row.property_id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    status: row.status,
    nextFollowUpAt: row.next_follow_up_at,
    assignedToClerkUserId: row.assigned_to_clerk_user_id,
    assignedAdminName: row.assigned_admin_name || null,
    propertyTitle: row.property_title || null,
    propertySlug: row.property_slug || null,
    isOverdue: Number(row.is_overdue) === 1,
  }));
}


async function withDashboardSnapshot(work) {

  const connection = await pool.getConnection();

  let started = false;
  let completed = false;
  let destroyConnection = false;

  try {

    await connection.query(
      'SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'
    );

    await connection.query(
      'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY'
    );

    started = true;

    const result = await work(connection);

    await connection.commit();

    completed = true;

    return result;

  } catch (error) {

    try {
      await connection.rollback();
    } catch (rollbackError) {
      destroyConnection = true;
    }

    if (!started) {
      destroyConnection = true;
    }

    throw error;

  } finally {

    if (destroyConnection && typeof connection.destroy === 'function') {
      await connection.destroy();
    } else {
      await connection.release();
    }
  }
}

module.exports = {
  withDashboardSnapshot,
  getPropertySummaryMetrics,
  getEnquirySummaryMetrics,
  getRecentProperties,
  getRecentEnquiries,
  getUpcomingFollowUps,
};
