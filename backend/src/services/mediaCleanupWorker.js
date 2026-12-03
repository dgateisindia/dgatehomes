const { pool } = require('../config/db');
const config = require('../config/env');
const { assertMediaEnvironment } = require('../utils/mediaEnvironmentGuard');
// ENV-R04A: fail closed before cleanup access
const { deleteFromCloudinary, deleteVideoFromCloudinary } = require('../config/cloudinary');

function safePublicId(job) {

  const id = Buffer.isBuffer(job.cloudinary_public_id)
    ? job.cloudinary_public_id.toString('utf8')
    : String(job.cloudinary_public_id || '');

  const propertyId = String(job.property_id || '');

  if (!/^[1-9][0-9]*$/.test(propertyId)) {
    return null;
  }

  const prefix =
    'dgate-homes/properties/' + propertyId + '/' +
    (job.resource_type === 'video' ? 'videos/' : '');

  if (
    !['image', 'video'].includes(job.resource_type) ||
    job.cloud_name !== config.cloudinary.cloudName ||
    !id.startsWith(prefix) ||
    !/^[A-Za-z0-9_/-]+$/.test(id) ||
    id.length > 255 ||
    id.length <= prefix.length
  ) {
    return null;
  }

  return id;
}


async function previewMutationRecovery() {

  const [mutations] = await pool.query(
    'SELECT operation, state, COUNT(*) AS total, ' +
    'SUM(CASE WHEN state = ? AND created_at < ' +
    'DATE_SUB(NOW(), INTERVAL 24 HOUR) ' +
    'THEN 1 ELSE 0 END) AS stale_pending ' +
    'FROM admin_mutation_idempotency ' +
    'GROUP BY operation, state ' +
    'ORDER BY operation ASC, state ASC',
    ['pending']
  );

  const [reservations] = await pool.query(
    'SELECT resource_type, status, COUNT(*) AS total ' +
    'FROM media_upload_registry ' +
    "WHERE status IN ('pending', 'uploaded', 'cleanup_pending') " +
    'GROUP BY resource_type, status ' +
    'ORDER BY resource_type ASC, status ASC'
  );

  const [cleanupFailures] = await pool.query(
    'SELECT resource_type, status, COUNT(*) AS total ' +
    'FROM media_cleanup_jobs ' +
    "WHERE status IN ('retry', 'dead_letter') " +
    'GROUP BY resource_type, status ' +
    'ORDER BY resource_type ASC, status ASC'
  );

  return {
    mutations,
    reservations,
    cleanupFailures,
    automaticResolution: false,
    directMutationLinkAvailable: false
  };
}

async function previewCleanup() {

  assertMediaEnvironment(config);

  const [jobs] = await pool.query(
    'SELECT resource_type, status, COUNT(*) AS total ' +
    'FROM media_cleanup_jobs ' +
    'GROUP BY resource_type, status'
  );

  const [interrupted] = await pool.query(
    'SELECT resource_type, status, COUNT(*) AS total ' +
    'FROM media_upload_registry ' +
    "WHERE status IN ('pending', 'uploaded') " +
    'AND updated_at < DATE_SUB(NOW(), INTERVAL 24 HOUR) ' +
    'GROUP BY resource_type, status'
  );

  const mutationRecovery = await previewMutationRecovery();

  return {
    jobs,
    interrupted,
    mutationRecovery
  };
}

async function updateJobStatus(
  connection,
  job,
  status,
  attemptCount,
  message = null,
  delaySeconds = 0
) {

  const [result] = await connection.query(
    'UPDATE media_cleanup_jobs ' +
    'SET status = ?, attempt_count = ?, last_error = ?, ' +
    'locked_at = NULL, locked_by = NULL, ' +
    'next_retry_at = TIMESTAMPADD(SECOND, ?, NOW()), ' +
    "completed_at = CASE WHEN ? = 'completed' THEN NOW() ELSE NULL END " +
    'WHERE id = ?',
    [
      status,
      attemptCount,
      message,
      delaySeconds,
      status,
      job.id
    ]
  );

  if (result.affectedRows !== 1) {
    throw new Error('Cleanup job update failed');
  }
}

async function processOneImageCleanup() {

  assertMediaEnvironment(config);

  const connection = await pool.getConnection();

  try {

    await connection.beginTransaction();

    // The job row stays locked until the final result commits.

    const [jobs] = await connection.query(
      'SELECT id, registry_id, property_id, ' +
      'resource_type, cloud_name, cloudinary_public_id, ' +
      'attempt_count, max_attempts ' +
      'FROM media_cleanup_jobs ' +
      "WHERE resource_type IN ('image', 'video') " +
      "AND status IN ('pending', 'retry') " +
      'AND next_retry_at <= NOW() ' +
      'ORDER BY next_retry_at ASC, id ASC ' +
      'LIMIT 1 FOR UPDATE'
    );

    if (!jobs.length) {

      await connection.commit();

      return 'idle';
    }

    const job = jobs[0];

    const publicId = safePublicId(job);

    const previousAttempts =
      Number(job.attempt_count);

    const maxAttempts =
      Number(job.max_attempts);

    if (!publicId) {

      await updateJobStatus(
        connection,
        job,
        'dead_letter',
        previousAttempts,
        'Asset identity or cloud account requires review'
      );

      await connection.commit();

      return 'dead_letter';
    }

    if (previousAttempts >= maxAttempts) {

      await updateJobStatus(
        connection,
        job,
        'dead_letter',
        previousAttempts,
        'Maximum cleanup attempts exceeded'
      );

      await connection.commit();

      return 'dead_letter';
    }

    // Never delete a media asset that is still referenced.

    const [references] = await connection.query(
      (
        job.resource_type === 'video'
          ? 'SELECT id FROM property_videos '
          : 'SELECT id FROM property_images '
      ) +
      'WHERE asset_identity_key = ? ' +
      'LIMIT 1 FOR UPDATE',
      [publicId]
    );

    if (references.length) {

      await updateJobStatus(
        connection,
        job,
        'cancelled',
        previousAttempts,
        'Asset still has a database reference'
      );

      await connection.commit();

      return 'cancelled';
    }

    // Registry records must agree with the queued asset.

    const [registryRows] = await connection.query(
      'SELECT id, status, property_id ' +
      'FROM media_upload_registry ' +
      'WHERE cloud_name = ? ' +
      'AND resource_type = ? ' +
      'AND cloudinary_public_id = ? FOR UPDATE',
      [
        job.cloud_name,
        job.resource_type,
        publicId
      ]
    );

    const registry = registryRows[0] || null;

    const invalidRegistry =
      (
        job.registry_id != null &&
        !registry
      ) ||
      (
        registry &&
        (
          job.registry_id == null ||
          String(registry.id) !== String(job.registry_id) ||
          registry.status !== 'cleanup_pending' ||
          String(registry.property_id) !== String(job.property_id)
        )
      );

    if (invalidRegistry) {

      await updateJobStatus(
        connection,
        job,
        'dead_letter',
        previousAttempts,
        'Registry identity or state requires review'
      );

      await connection.commit();

      return 'dead_letter';
    }

    const attemptCount = previousAttempts + 1;

    let deleted = false;
    let failureMessage = null;

    try {

      const result = await (
        job.resource_type === 'video'
          ? deleteVideoFromCloudinary(publicId)
          : deleteFromCloudinary(publicId)
      );

      deleted =
        result &&
        ['ok', 'not_found', 'not found'].includes(result.result);

      if (!deleted) {
        failureMessage = 'Unexpected media storage response';
      }

    } catch {

      failureMessage = 'Temporary media storage failure';
    }

    if (deleted) {

      if (registry) {

        const [result] = await connection.query(
          "UPDATE media_upload_registry SET status = 'cleaned', " +
          'last_error = NULL ' +
          "WHERE id = ? AND status = 'cleanup_pending'",
          [registry.id]
        );

        if (result.affectedRows !== 1) {
          throw new Error('Registry cleanup state update failed');
        }
      }

      await updateJobStatus(
        connection,
        job,
        'completed',
        attemptCount
      );

      await connection.commit();

      return 'completed';
    }

    const exhausted =
      attemptCount >= maxAttempts;

    const status =
      exhausted ? 'dead_letter' : 'retry';

    // Exponential backoff, up to one hour.

    const delaySeconds = Math.min(
      3600,
      60 * Math.pow(2, Math.min(attemptCount, 10))
    );

    await updateJobStatus(
      connection,
      job,
      status,
      attemptCount,
      failureMessage,
      exhausted ? 0 : delaySeconds
    );

    await connection.commit();

    return status;

  } catch (error) {

    await connection.rollback();

    throw error;

  } finally {

    connection.release();
  }
}

module.exports = {
  safePublicId,
  previewCleanup,
  previewMutationRecovery,
  processOneImageCleanup
};
