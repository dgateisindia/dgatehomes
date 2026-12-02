const { pool } = require('../config/db');

async function findByClerkUserId(clerkUserId) {
  if (
    typeof clerkUserId !== 'string' ||
    !clerkUserId ||
    clerkUserId !== clerkUserId.trim() ||
    clerkUserId.length > 255
  ) {
    return null;
  }

  const [rows] = await pool.execute(`
    SELECT
      id,
      clerk_user_id,
      display_name,
      role,
      is_active
    FROM admin_profiles
    WHERE clerk_user_id = ?
      AND BINARY clerk_user_id = BINARY ?
    LIMIT 1
  `, [
    clerkUserId,
    clerkUserId,
  ]);

  return rows[0] || null;
}

module.exports = {
  findByClerkUserId,
};