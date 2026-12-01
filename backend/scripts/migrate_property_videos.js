const { pool } = require('../src/config/db');

async function runMigration() {
  console.log('Starting migration for property_videos...');
  const connection = await pool.getConnection();

  try {
    // 1. Create property_videos table with BIGINT UNSIGNED foreign key
    await connection.query(`
      CREATE TABLE IF NOT EXISTS property_videos (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        property_id BIGINT UNSIGNED NOT NULL,
        title VARCHAR(255) NULL,
        video_url VARCHAR(1000) NOT NULL,
        cloudinary_public_id VARCHAR(255) NOT NULL,
        thumbnail_url VARCHAR(1000) NULL,
        duration_seconds DECIMAL(8,2) NULL,
        file_size_bytes BIGINT UNSIGNED NULL,
        width_px INT UNSIGNED NULL,
        height_px INT UNSIGNED NULL,
        format VARCHAR(20) NULL,
        sort_order INT UNSIGNED NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_pv_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
        INDEX idx_pv_property_sort (property_id, sort_order),
        INDEX idx_pv_public_id (cloudinary_public_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    console.log('Table property_videos created or already exists.');

    // 2. Verify schema
    const [cols] = await connection.query('DESCRIBE property_videos');
    console.log('--- property_videos schema ---');
    console.table(cols.map((c) => ({ Field: c.Field, Type: c.Type, Null: c.Null, Key: c.Key })));

    console.log('Migration completed successfully.');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration();
