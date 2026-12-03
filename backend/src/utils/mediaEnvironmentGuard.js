const AppError = require('./appError');

function assertMediaEnvironment(config) {
  const environment = config.nodeEnv;
  const cloud = config.cloudinary?.cloudName;
  const database = config.db?.database;
  const host = String(config.db?.host || '').toLowerCase();

  const localHosts = [
    'localhost',
    '127.0.0.1',
    '::1'
  ];

  const validDevelopment =
    environment === 'development' &&
    cloud === 'gfpqtstn' &&
    database === 'dgatehomes' &&
    localHosts.includes(host);

  const validProduction =
    environment === 'production' &&
    cloud === 'dgatehomes' &&
    database === 'u162418363_dgatehomes';

  if (!validDevelopment && !validProduction) {
    throw new AppError(
      'Media operations blocked: unsafe environment configuration.',
      503
    );
  }

  return true;
}

module.exports = { assertMediaEnvironment };
