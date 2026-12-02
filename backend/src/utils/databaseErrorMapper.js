
const AppError = require('./appError');

const definitions = Object.freeze({
  ER_DUP_ENTRY: [
    409,
    'A record with the same unique value already exists.',
    'DATABASE_DUPLICATE'
  ],

  ER_DUP_ENTRY_WITH_KEY_NAME: [
    409,
    'A record with the same unique value already exists.',
    'DATABASE_DUPLICATE'
  ],

  ER_NO_REFERENCED_ROW_2: [
    409,
    'A required related record is unavailable.',
    'DATABASE_RELATIONSHIP_CONFLICT'
  ],

  ER_ROW_IS_REFERENCED_2: [
    409,
    'This record is still referenced by other records.',
    'DATABASE_RELATIONSHIP_CONFLICT'
  ],

  ER_NO_REFERENCED_ROW: [
    409,
    'A required related record is unavailable.',
    'DATABASE_RELATIONSHIP_CONFLICT'
  ],

  ER_ROW_IS_REFERENCED: [
    409,
    'This record is still referenced by other records.',
    'DATABASE_RELATIONSHIP_CONFLICT'
  ],

  ER_CHECK_CONSTRAINT_VIOLATED: [
    400,
    'The supplied values violate a database constraint.',
    'DATABASE_CONSTRAINT'
  ],

  ER_CONSTRAINT_FAILED: [
    400,
    'The supplied values violate a database constraint.',
    'DATABASE_CONSTRAINT'
  ],

  ER_LOCK_DEADLOCK: [
    503,
    'The database operation could not be completed.',
    'DATABASE_TEMPORARILY_UNAVAILABLE'
  ],

  ER_LOCK_WAIT_TIMEOUT: [
    503,
    'The database operation could not be completed.',
    'DATABASE_TEMPORARILY_UNAVAILABLE'
  ],

  ER_CON_COUNT_ERROR: [
    503,
    'The database is temporarily unavailable.',
    'DATABASE_UNAVAILABLE'
  ],

  ER_SERVER_SHUTDOWN: [
    503,
    'The database is temporarily unavailable.',
    'DATABASE_UNAVAILABLE'
  ],

  ER_ACCESS_DENIED_ERROR: [
    503,
    'The database is temporarily unavailable.',
    'DATABASE_UNAVAILABLE'
  ],

  ER_DBACCESS_DENIED_ERROR: [
    503,
    'The database is temporarily unavailable.',
    'DATABASE_UNAVAILABLE'
  ],

  PROTOCOL_CONNECTION_LOST: [
    503,
    'The database connection was interrupted.',
    'DATABASE_UNAVAILABLE'
  ],

  PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR: [
    503,
    'The database connection was interrupted.',
    'DATABASE_UNAVAILABLE'
  ],

  PROTOCOL_ENQUEUE_AFTER_QUIT: [
    503,
    'The database connection was interrupted.',
    'DATABASE_UNAVAILABLE'
  ],

  ER_GET_CONNECTION_TIMEOUT: [
    503,
    'The database is temporarily unavailable.',
    'DATABASE_UNAVAILABLE'
  ]
});

const errnoCodes = Object.freeze({
  1062: 'ER_DUP_ENTRY',
  1216: 'ER_NO_REFERENCED_ROW',
  1217: 'ER_ROW_IS_REFERENCED',
  1451: 'ER_ROW_IS_REFERENCED_2',
  1452: 'ER_NO_REFERENCED_ROW_2',
  4025: 'ER_CONSTRAINT_FAILED',
  3819: 'ER_CHECK_CONSTRAINT_VIOLATED',
  1205: 'ER_LOCK_WAIT_TIMEOUT',
  1213: 'ER_LOCK_DEADLOCK',
  1040: 'ER_CON_COUNT_ERROR',
  1044: 'ER_DBACCESS_DENIED_ERROR',
  1045: 'ER_ACCESS_DENIED_ERROR',
  1053: 'ER_SERVER_SHUTDOWN'
});

const connectionCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN'
]);

function hasDatabaseOrigin(error) {
  if (!error || typeof error !== 'object') {
    return false;
  }

  if (error.databaseError === true) {
    return true;
  }

  const stack = typeof error.stack === 'string'
    ? error.stack
    : '';

  return /node_modules[\\/]mysql2[\\/]/i.test(stack);
}

function makeMappedError(definition) {
  const [status, message, code] = definition;

  const mapped = new AppError(message, status);

  mapped.code = code;

  return mapped;
}

function mapDatabaseError(error) {
  if (!error || typeof error !== 'object') {
    return error;
  }

  if (error.isOperational === true) {
    return error;
  }

  const code = typeof error.code === 'string'
    ? error.code
    : '';

  if (
    Object.prototype.hasOwnProperty.call(
      definitions,
      code
    )
  ) {
    return makeMappedError(definitions[code]);
  }

  const mysqlError =
    typeof error.sqlState === 'string' ||
    typeof error.sqlMessage === 'string' ||
    hasDatabaseOrigin(error);

  if (
    mysqlError &&
    Number.isInteger(error.errno) &&
    Object.prototype.hasOwnProperty.call(
      errnoCodes,
      error.errno
    )
  ) {
    return makeMappedError(
      definitions[errnoCodes[error.errno]]
    );
  }

  if (
    connectionCodes.has(code) &&
    hasDatabaseOrigin(error)
  ) {
    return makeMappedError([
      503,
      'The database is temporarily unavailable.',
      'DATABASE_UNAVAILABLE'
    ]);
  }

  return error;
}

module.exports = {
  mapDatabaseError
};
