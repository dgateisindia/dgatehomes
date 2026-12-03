const mysql = require('mysql2/promise');
const config = require('./env');

if (!config.db.user || !config.db.database) {
  throw new Error('Database username and database name are required.');
}

if (config.db.user === 'root') {
  throw new Error(
    'Root database access is not permitted for the DgateHomes application.'
  );
}

if (!config.db.password) {
  throw new Error('A database application password is required.');
}

// ENV-R04B: validate before creating database pool
const { assertDatabaseEnvironment } = require('../utils/databaseEnvironmentGuard');
assertDatabaseEnvironment(config);

const rawPool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,

  charset: 'utf8mb4',

  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: config.db.queueLimit,

  enableKeepAlive: true,
  keepAliveInitialDelay: 0,

  multipleStatements: false,
  connectTimeout: 10000,
});

async function initializeConnection(connection) {
  await connection.query(`
    SET SESSION sql_mode = IF(
      FIND_IN_SET(
        'STRICT_TRANS_TABLES',
        @@SESSION.sql_mode
      ) > 0,

      @@SESSION.sql_mode,

      CONCAT_WS(
        ',',
        NULLIF(@@SESSION.sql_mode, ''),
        'STRICT_TRANS_TABLES'
      )
    )
  `);

  await connection.query(
    'SET SESSION foreign_key_checks = 1'
  );

  await connection.query(
    'SET SESSION check_constraint_checks = 1'
  );
}

async function getConnection() {
  const connection = await rawPool.getConnection();

  try {
    await initializeConnection(connection);
    return connection;
  } catch (error) {
    connection.destroy();
    throw error;
  }
}

async function query(...args) {
  const connection = await getConnection();

  try {
    return await connection.query(...args);
  } finally {
    connection.release();
  }
}

async function execute(...args) {
  const connection = await getConnection();

  try {
    return await connection.execute(...args);
  } finally {
    connection.release();
  }
}

const pool = {
  getConnection,
  query,
  execute,
  end: () => rawPool.end(),
};

async function testConnection() {
  const connection = await pool.getConnection();

  try {
    const [rows] = await connection.query(`
      SELECT
        DATABASE() AS database_name,
        CURRENT_USER() AS database_account,
        FIND_IN_SET(
          'STRICT_TRANS_TABLES',
          @@SESSION.sql_mode
        ) AS strict_mode,
        @@SESSION.foreign_key_checks AS fk_checks,
        @@SESSION.check_constraint_checks AS check_constraints
    `);

    const state = rows[0];

    if (
      state.database_name !== config.db.database ||
      !state.strict_mode ||
      Number(state.fk_checks) !== 1 ||
      Number(state.check_constraints) !== 1
    ) {
      throw new Error(
        'Database session configuration verification failed.'
      );
    }

    return true;
  } finally {
    connection.release();
  }
}

module.exports = {
  pool,
  testConnection,
};