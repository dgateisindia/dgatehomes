# DgateHomes - Mutation Recovery and Idempotency Runbook

Issue reference: API-10
Implementation phase: BE-10F
Baseline migrations: 033 and 034

## 1. Purpose

Protect business data from duplicate administrator submissions,
network interruptions, concurrent requests and uncertain external
media upload outcomes.

## 2. Mutation protection coverage

| Mutation category | Endpoints |
| --- | ---: |
| Property creation, update and status | 3 |
| Enquiry management | 4 |
| Master data management | 14 |
| Database media mutations | 7 |
| Video reservation and signing | 1 |
| Video attachment | 1 |
| Image batch upload | 1 |
| Total | 31 |

The frontend integrates mutation keys for all 31 endpoints.
Twenty-eight administrator UI handlers have double-submit protection.

## 3. Idempotency rules

- Mutation identity is isolated by administrator and operation.
- Equivalent unconfirmed retries retain the original key.
- A changed payload must not reuse an existing mutation key.
- A completed receipt must not execute the mutation again.
- Conflicting payloads are rejected.
- Business writes and database mutation receipts commit atomically.
- Pending external operations must not be automatically replayed.
- Never store or disclose authentication or provider signing secrets.

## 4. Database mutation recovery

For a timed-out property, enquiry, master data or database media
mutation, retry only through the original frontend operation
with its original mutation identity and equivalent payload.

A completed receipt returns the original result.
An uncommitted transaction may safely execute again using the
same identity after rollback.

Do not create a new mutation key merely to bypass an uncertain outcome.

## 5. Image upload recovery

Image mutations use binary content fingerprints and durable claims.
Migration 034 adds an exact nullable mutation scope relationship
to eligible image upload reservations.

Multiple image reservations may belong to one mutation.
Legacy reservations retain NULL linkage.

Never infer an association from property identifiers, filenames,
timestamps or administrator identity alone.

A linked reservation does not prove that the complete intended
image batch has been uploaded or attached.

An interrupted pending image mutation requires operator review.
Do not automatically restart provider upload or reset the receipt.

## 6. Video upload recovery

If the provider upload succeeded but database attachment failed,
use the existing pending video attachment retry action.

Do not start a new provider upload when a recoverable attachment
identity is available.

The backend must verify the reservation and provider asset before
attachment. A completed attachment must not be inserted again.

An uncertain provider outcome requires verification rather than
assuming success or uploading a duplicate asset.

## 7. Read-only recovery preview

From the backend directory, execute:

```powershell
node scripts/runMediaCleanup.js --preview
```

Inspect these report sections:

- Cleanup job inventory.
- Interrupted uploads.
- Mutation recovery inventory.
- Outstanding media reservations.
- Cleanup failures.
- Linked image mutation recovery.
- Linked reservation inventory.
- Unlinked media reservations.

The preview performs read-only queries and does not delete assets.
Its sections are informational and are not a single atomic snapshot.

## 8. Recovery classifications

| Classification | Required action |
| --- | --- |
| no_linked_reservation | Review request history; absence of reservations does not establish that replay is safe. |
| attachment_requires_review | Verify attachment records and receipt consistency. Never delete an attached asset based on this classification. |
| uploaded_requires_review | Verify provider asset, database references and intended batch before deciding recovery. |
| upload_outcome_unknown | Verify provider outcome; do not automatically upload again. |
| cleanup_pending | Inspect existing cleanup job, references and worker eligibility. |
| terminal_reservations_require_review | Verify terminal reservation states; do not assume that the mutation succeeded. |

Pending mutations older than 24 hours appear as stale.
The age threshold is for reporting only.
It does not authorize replay, deletion or receipt modification.

## 9. Operator incident procedure

1. Record the incident time and safe request correlation ID.
2. Run the read-only cleanup preview.
3. Determine the affected operation and receipt state.
4. If intervention is required, pause affected writers and cleanup workers.
5. Confirm no matching operation is still in flight.
6. Preserve relevant audit and recovery evidence.
7. Verify actual database references and provider state.
8. Obtain explicit authorization for any corrective mutation.
9. Use a reviewed, supported recovery procedure.
10. Re-run the preview and verify database health.

A pending receipt may remain unresolved when outcome evidence
is insufficient. Do not fabricate a successful receipt.

## 10. Prohibited recovery actions

- Do not delete pending receipts to bypass duplicate protection.
- Do not reset pending mutations based only on age.
- Do not manually mark a mutation completed without verified outcomes.
- Do not delete provider assets based only on aggregate reporting.
- Do not automatically delete legacy or unlinked reservations.
- Do not force a new upload to bypass a pending operation.
- Do not execute cleanup workers merely to test the preview.
- Do not broaden production database privileges for troubleshooting.
- Do not expose tokens, mutation hashes, fingerprints or credentials.

## 11. Cleanup execution safety

An expressly authorized cleanup worker run may perform external
asset deletion for eligible jobs.

Preview does not authorize execution.
Never execute the worker against production resources as part
of a read-only verification or synthetic test.

## 12. Known limitations

- Frontend retry storage uses browser sessionStorage.
- Closing a browser tab or clearing storage can remove the retry identity.
- Interrupted external operations may require manual reconciliation.
- Image linkage does not reconstruct the original image batch payload.
- Historical and unlinked reservations cannot be linked by assumption.
- Automated recovery does not resolve ambiguous pending receipts.
- Synthetic tests do not establish real provider availability.
- Live authenticated browser mutation and provider acceptance testing
  require separately authorized non-production fixtures.

## 13. Verification evidence

- Actual MariaDB generic concurrency testing: PASS.
- Property mutation concurrency: PASS.
- Master data and enquiry concurrency: PASS.
- Seven database media mutation operations: PASS.
- Frontend JSON, image and video recovery module tests: PASS.
- Migration 033 idempotency registry: PASS.
- Migration 034 reservation linkage: PASS.
- Actual MariaDB linked image reservation integration: PASS.
- Actual MariaDB six recovery classifications: PASS.
- Recovery fixtures: 12 synthetic reservations reconciled.
- Temporary test database cleanup: PASS.
- Live read-only reconciliation preview: PASS.
- Real provider end-to-end acceptance: NOT VERIFIED.
- Final BE-10 regression verification: PENDING.

## 14. Database health verification

```powershell
Invoke-RestMethod -Uri "http://localhost:5001/api/health" -Method Get
```

Expected status: ok.
Expected database: connected.

## 15. Final safety policy

When the outcome of an external operation is uncertain,
preserve the pending claim and investigate.

Preventing duplicate business activity is more important
than forcibly clearing an unresolved recovery record.
