const { pool } = require('../src/config/db');

async function runMigration() {
  console.log('Starting migration to add specification columns to property_bhk_configurations...');
  const connection = await pool.getConnection();

  try {
    // 1. Inspect existing columns to ensure idempotency
    const [existingCols] = await connection.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'property_bhk_configurations'
    `);
    const colNames = new Set(existingCols.map((c) => c.COLUMN_NAME));

    const alterStatements = [];
    if (!colNames.has('bathrooms')) {
      alterStatements.push('ADD COLUMN bathrooms SMALLINT UNSIGNED NULL AFTER bhk_type');
    }
    if (!colNames.has('min_area')) {
      alterStatements.push('ADD COLUMN min_area DECIMAL(12,2) NULL AFTER bathrooms');
    }
    if (!colNames.has('max_area')) {
      alterStatements.push('ADD COLUMN max_area DECIMAL(12,2) NULL AFTER min_area');
    }
    if (!colNames.has('area_unit')) {
      alterStatements.push("ADD COLUMN area_unit ENUM('sqft','sqm','acre','gunta') NOT NULL DEFAULT 'sqft' AFTER max_area");
    }
    if (!colNames.has('price')) {
      alterStatements.push('ADD COLUMN price DECIMAL(15,2) NULL AFTER area_unit');
    }
    if (!colNames.has('max_price')) {
      alterStatements.push('ADD COLUMN max_price DECIMAL(15,2) NULL AFTER price');
    }
    if (!colNames.has('units_available')) {
      alterStatements.push('ADD COLUMN units_available INT UNSIGNED NULL AFTER max_price');
    }
    if (!colNames.has('variant_name')) {
      alterStatements.push('ADD COLUMN variant_name VARCHAR(100) NULL AFTER units_available');
    }
    if (!colNames.has('sort_order')) {
      alterStatements.push('ADD COLUMN sort_order INT NOT NULL DEFAULT 0 AFTER variant_name');
    }
    if (!colNames.has('updated_at')) {
      alterStatements.push('ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at');
    }

    if (alterStatements.length > 0) {
      console.log(`Executing ALTER TABLE with ${alterStatements.length} new columns...`);
      await connection.query(`ALTER TABLE property_bhk_configurations ${alterStatements.join(', ')}`);
      console.log('Columns added successfully.');
    } else {
      console.log('All specification columns already exist.');
    }

    // 2. Add indexes if missing
    const [indexes] = await connection.query(`
      SELECT INDEX_NAME
      FROM INFORMATION_SCHEMA.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'property_bhk_configurations'
    `);
    const indexNames = new Set(indexes.map((i) => i.INDEX_NAME));

    if (!indexNames.has('idx_pbc_price')) {
      await connection.query('ALTER TABLE property_bhk_configurations ADD INDEX idx_pbc_price (price)');
      console.log('Added index idx_pbc_price.');
    }
    if (!indexNames.has('idx_pbc_area')) {
      await connection.query('ALTER TABLE property_bhk_configurations ADD INDEX idx_pbc_area (min_area)');
      console.log('Added index idx_pbc_area.');
    }

    // Verify final schema
    const [finalCols] = await connection.query('DESCRIBE property_bhk_configurations');
    console.log('--- Final property_bhk_configurations schema ---');
    console.table(finalCols.map((c) => ({ Field: c.Field, Type: c.Type, Null: c.Null })));

  } catch (error) {
    console.error('Migration failed:', error);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration();
