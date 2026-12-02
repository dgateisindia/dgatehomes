# DgateHomes API Versioning and Compatibility Policy

Issue reference: API-07
Related issue: API-08
Implementation phase: BE-11D

## 1. Current compatibility baseline

- Current API base: /api
- OpenAPI document: docs/openapi.json
- OpenAPI format: 3.0.3
- Documentation version at policy creation: 1.0.1
- Total HTTP operations: 57
- Public operations: 7
- Administrator operations: 50
- Administrator mutation operations: 31

The existing unversioned /api namespace is the first-generation
compatibility baseline.

No /api/v1 alias or /api/v2 routes are introduced by this policy.

## 2. Documentation version versus API version

The OpenAPI document version describes documentation and contract
revisions. It does not automatically change the runtime URL.

Documentation-only corrections may increment the patch version.
Backward-compatible API capabilities may increment the minor version.
Breaking contract changes require a new major compatibility version.

## 3. Backward-compatible changes

The following may be introduced within the existing compatibility
namespace after regression verification:

- Additional optional response fields.
- Additional optional request parameters.
- New independently authorized endpoints.
- Performance improvements that preserve observable contracts.
- Internal implementation changes preserving existing behavior.
- Security corrections reviewed for client compatibility.

Existing clients must continue to receive supported field types,
status codes and documented response structures.

## 4. Breaking changes

The following require compatibility review:

- Removing or renaming existing endpoints.
- Removing or renaming existing response fields.
- Changing previously supported field types.
- Making an optional field mandatory.
- Changing documented request interpretation.
- Changing authentication or authorization contracts.
- Changing pagination or filter semantics.
- Changing mutation receipt or retry behavior.
- Changing media upload or attachment identity contracts.

Breaking API changes must not silently replace supported behavior
under the existing API namespace.

## 5. Future major API version

Introduce /api/v2 only when an approved breaking change requires
a separate compatibility namespace.

A future version must have:

1. An approved contract and implementation plan.
2. Separate versioned route registration.
3. Explicit authentication and role protection.
4. Independent contract documentation.
5. Regression and authorization tests.
6. Frontend migration instructions.
7. Operational monitoring and rollback instructions.

Shared services and repositories may be reused when their behavior
remains compatible with both API versions.

## 6. Deprecation policy

A supported endpoint must not be removed without an approved
consumer migration plan.

The proposed normal deprecation period is at least 90 days,
subject to release-owner approval and verified client migration.

Urgent security containment may require an exception.
Such exceptions must be documented and reviewed.

When deprecation is activated:

- Update the OpenAPI operation deprecation flag.
- Publish the replacement operation and migration guidance.
- Document the planned retirement date.
- Communicate changes to affected consumers.
- Monitor remaining use before retirement.

This document does not activate deprecation for any current route.

## 7. Authentication compatibility

Existing Clerk-based authentication must remain protected.
Administrator roles must be checked on the server.

Public clients cannot authorize administrator operations.
Super Admin restrictions must not be weakened between versions.

A new API version must not trust client-supplied role or identity
headers as authorization evidence.

## 8. Mutation idempotency compatibility

Preserve administrator and operation identity isolation.
Preserve original mutation-key semantics for uncertain retries.

During version transitions, an operation exposed through multiple
API namespaces must have a reviewed shared or explicitly migrated
mutation identity policy.

A changed URL alone must not accidentally permit duplicate
business activity for an existing mutation.

Pending external operations must not be replayed automatically.
Do not delete or reset existing mutation receipts during migration.

## 9. Database migration compatibility

Prefer additive and backward-compatible schema changes.
Apply migrations only through the authorized migration account.

Preserve foreign keys, audit history, business records and
existing mutation reservations.

Destructive schema changes require separate approval and a
verified rollback or recovery plan.

## 10. Error and response contracts

Preserve supported success envelopes, pagination structures,
error responses and request correlation headers.

Avoid exposing database errors, provider secrets or stack traces.
Preserve retry and rate-limit response semantics.

Document new error behavior before client rollout.

## 11. Release acceptance checklist

- All existing route methods and paths accounted for.
- Authentication and role compatibility verified.
- Public listing and filtering regression verified.
- Existing success and error contracts reviewed.
- Idempotency and concurrency behavior verified.
- Database migrations tested in isolation.
- Frontend production build successful.
- Existing consumers migrated when necessary.
- OpenAPI documentation updated and validated.
- Real provider and browser acceptance completed where required.
- Rollback procedure and release approval recorded.

## 12. Rollback policy

Retain the existing API namespace until a compatible replacement
has passed its release checks and consumer migration is complete.

Application rollback must account for database compatibility.
Do not drop migration tables or remove business records solely
to roll back application code.

Pending upload and idempotency recovery evidence must be preserved.

## 13. Current verification limitations

The current OpenAPI document has all 57 operations and dedicated
canonical mutation payload schemas.

Complete conditional business validation, detailed entity response
contracts, independent OpenAPI conformance validation and live
authenticated acceptance remain separately tracked.

## 14. Policy scope

This document establishes a versioning and compatibility strategy.
It does not modify the running API, introduce new URLs, activate
deprecations or authorize a production deployment.

Final principle: preserve existing consumer contracts and business
data while introducing explicitly reviewed API evolution.
