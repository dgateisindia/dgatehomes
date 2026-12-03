// ENV-R04A: fail closed before cleanup access
const cleanupConfig = require('../src/config/env');
const { assertMediaEnvironment } = require('../src/utils/mediaEnvironmentGuard');
assertMediaEnvironment(cleanupConfig);

const { pool } = require('../src/config/db');

const {
  previewCleanup,
  processOneImageCleanup
} = require('../src/services/mediaCleanupWorker');

const { setTimeout: sleep } =
  require('node:timers/promises');

let stopping = false;

process.on('SIGINT', () => {
  stopping = true;
});

process.on('SIGTERM', () => {
  stopping = true;
});

async function main() {

  const mode = process.argv[2] || '--preview';

  if (mode === '--preview') {

    const report = await previewCleanup();

    const { readMediaMutationReconciliation } =
      require('../src/utils/mediaMutationReconciliation');

    const linkedMutationReport =
      await readMediaMutationReconciliation(pool);

    console.log('===== READ-ONLY CLEANUP PREVIEW =====');

    console.table(report.jobs);

    console.log('Interrupted uploads requiring reconciliation:');

    console.table(report.interrupted);

    console.log('===== MUTATION RECOVERY INVENTORY =====');
    console.table(report.mutationRecovery.mutations);

    console.log('===== OUTSTANDING MEDIA RESERVATIONS =====');
    console.table(report.mutationRecovery.reservations);

    console.log('===== CLEANUP FAILURES =====');
    console.table(report.mutationRecovery.cleanupFailures);

    console.log(
      'NOTICE: Pending mutations require reconciliation; ' +
      'no receipt has been automatically reset or completed.'
    );

    console.log(
      'NOTICE: Migration 034 directly links eligible image reservations to mutation receipts; legacy and unlinked reservations require separate review.'
    );

    console.log('===== LINKED IMAGE MUTATION RECOVERY =====');
    console.table(linkedMutationReport.pendingMutations);

    console.log('===== LINKED RESERVATION INVENTORY =====');
    console.table(linkedMutationReport.linkedReservations);

    console.log('===== UNLINKED MEDIA RESERVATIONS =====');
    console.table(linkedMutationReport.unlinkedReservations);

    console.log('NOTICE: Recovery classifications are informational only.');
    console.log('NOTICE: NULL linkage does not establish an association with any mutation.');
    console.log('NOTICE: Linked reservations do not prove the complete intended image batch.');
    console.log('NOTICE: No mutation was reset, replayed or completed.');
    console.log('No Cloudinary asset deleted.');

    return;
  }

  if (mode !== '--run') {
    throw new Error('Use --preview or --run');
  }

  console.log('[Cleanup Worker] Image cleanup worker started');

  while (!stopping) {

    try {

      const result = await processOneImageCleanup();

      if (result !== 'idle') {

        console.log(
          '[Cleanup Worker] Job result:',
          result
        );
      }

      await sleep(result === 'idle' ? 5000 : 1000);

    } catch {

      console.error(
        '[Cleanup Worker] Processing failed. Retrying later.'
      );

      await sleep(5000);
    }
  }
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
