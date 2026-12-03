'use strict';

function assertDatabaseEnvironment(config) {

  const environment = config?.nodeEnv;
  const database = config?.db?.database;
  const host = String(config?.db?.host || '').toLowerCase();

  const localHosts = [
    'localhost',
    '127.0.0.1',
    '::1'
  ];

  const validDevelopment =
    environment === 'development' &&
    database === 'dgatehomes' &&
    localHosts.includes(host);

  const validProduction =
    environment === 'production' &&
    database === 'u162418363_dgatehomes' &&
    host.length > 0 &&
    host === host.trim();

  if (!validDevelopment && !validProduction) {

    const error = new Error(
      'Database access blocked: unsafe environment configuration.'
    );

    error.code = 'UNSAFE_DATABASE_ENVIRONMENT';

    throw error;
  }

  return true;
}

module.exports = {
  assertDatabaseEnvironment
};
