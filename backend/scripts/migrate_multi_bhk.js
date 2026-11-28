const { pool } = require('../src/config/db');

async function runMigration() {
  console.log('Starting migration for property_bhk_configurations...');
  const connection = await pool.getConnection();

  try {
    // 1. Create mapping table with BIGINT UNSIGNED to match properties.id
    await connection.query(`
      CREATE TABLE IF NOT EXISTS property_bhk_configurations (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        property_id BIGINT UNSIGNED NOT NULL,
        bhk_type VARCHAR(20) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_pbc_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
        UNIQUE KEY uq_property_bhk (property_id, bhk_type),
        INDEX idx_pbc_bhk (bhk_type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    console.log('Table property_bhk_configurations created or already exists.');

    // 2. Backfill existing active properties with numeric bedrooms
    const [backfillResult] = await connection.query(`
      INSERT IGNORE INTO property_bhk_configurations (property_id, bhk_type)
      SELECT
        id AS property_id,
        CASE
          WHEN bedrooms = 1 THEN '1 BHK'
          WHEN bedrooms = 2 THEN '2 BHK'
          WHEN bedrooms = 3 THEN '3 BHK'
          WHEN bedrooms = 4 THEN '4 BHK'
          WHEN bedrooms >= 5 THEN '5+ BHK'
          ELSE CONCAT(bedrooms, ' BHK')
        END AS bhk_type
      FROM properties
      WHERE bedrooms IS NOT NULL AND bedrooms > 0 AND deleted_at IS NULL;
    `);
    console.log(`Backfill completed. Rows affected/inserted: ${backfillResult.affectedRows}`);

    // Verify row count and sample rows
    const [countRows] = await connection.query('SELECT COUNT(*) AS total FROM property_bhk_configurations');
    console.log(`Total rows in property_bhk_configurations: ${countRows[0].total}`);

    const [sampleRows] = await connection.query('SELECT * FROM property_bhk_configurations LIMIT 5');
    console.log('Sample rows:', sampleRows);

  } catch (error) {
    console.error('Migration failed:', error);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration();
