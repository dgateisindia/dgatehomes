'use strict';

const REPORT_SQL = [
  'SELECT age_group, recovery_state,',
  'COUNT(*) AS mutation_count,',
  'SUM(reservation_count) AS reservation_count,',
  'SUM(pending_count) AS pending_reservations,',
  'SUM(uploaded_count) AS uploaded_reservations,',
  'SUM(attached_count) AS attached_reservations,',
  'SUM(cleanup_count) AS cleanup_pending_reservations,',
  'SUM(terminal_count) AS cleaned_or_failed_reservations',
  'FROM (',
  'SELECT',
  'CASE WHEN m.created_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)',
  "THEN 'stale' ELSE 'recent' END AS age_group,",
  'COUNT(r.id) AS reservation_count,',
  "SUM(CASE WHEN r.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,",
  "SUM(CASE WHEN r.status = 'uploaded' THEN 1 ELSE 0 END) AS uploaded_count,",
  "SUM(CASE WHEN r.status = 'attached' THEN 1 ELSE 0 END) AS attached_count,",
  "SUM(CASE WHEN r.status = 'cleanup_pending' THEN 1 ELSE 0 END) AS cleanup_count,",
  "SUM(CASE WHEN r.status IN ('cleaned', 'failed') THEN 1 ELSE 0 END) AS terminal_count,",
  'CASE',
  "WHEN COUNT(r.id) = 0 THEN 'no_linked_reservation'",
  "WHEN SUM(CASE WHEN r.status = 'attached' THEN 1 ELSE 0 END) > 0 THEN 'attachment_requires_review'",
  "WHEN SUM(CASE WHEN r.status = 'uploaded' THEN 1 ELSE 0 END) > 0 THEN 'uploaded_requires_review'",
  "WHEN SUM(CASE WHEN r.status = 'pending' THEN 1 ELSE 0 END) > 0 THEN 'upload_outcome_unknown'",
  "WHEN SUM(CASE WHEN r.status = 'cleanup_pending' THEN 1 ELSE 0 END) > 0 THEN 'cleanup_pending'",
  "ELSE 'terminal_reservations_require_review' END AS recovery_state",
  'FROM admin_mutation_idempotency m',
  'LEFT JOIN media_upload_registry r',
  'ON r.mutation_scope_hash = m.scope_hash',
  "AND r.resource_type = 'image'",
  "WHERE m.operation = 'image.upload' AND m.state = 'pending'",
  'GROUP BY m.scope_hash, m.created_at',
  ') AS recovery_inventory',
  'GROUP BY age_group, recovery_state',
  'ORDER BY age_group, recovery_state'
].join(' ');

const LEGACY_SQL = [
  'SELECT resource_type, status, COUNT(*) AS reservation_count',
  'FROM media_upload_registry',
  'WHERE mutation_scope_hash IS NULL',
  "AND status IN ('pending', 'uploaded', 'cleanup_pending', 'failed')",
  'GROUP BY resource_type, status',
  'ORDER BY resource_type, status'
].join(' ');

const LINKAGE_SQL = [
  'SELECT m.state AS mutation_state, r.status AS reservation_status,',
  'COUNT(*) AS reservation_count',
  'FROM media_upload_registry r',
  'INNER JOIN admin_mutation_idempotency m',
  'ON m.scope_hash = r.mutation_scope_hash',
  "WHERE m.operation = 'image.upload' AND r.resource_type = 'image'",
  'GROUP BY m.state, r.status',
  'ORDER BY m.state, r.status'
].join(' ');

async function readMediaMutationReconciliation(queryable) {
  if (!queryable || typeof queryable.query !== 'function') {
    throw new TypeError('Database query interface required');
  }

  const [pendingMutations] = await queryable.query(REPORT_SQL);
  const [unlinkedReservations] = await queryable.query(LEGACY_SQL);
  const [linkedReservations] = await queryable.query(LINKAGE_SQL);

  return {
    pendingMutations,
    unlinkedReservations,
    linkedReservations
  };
}

module.exports = { readMediaMutationReconciliation };
