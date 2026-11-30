# Backend-only production release — 2026-11-30

Production API and migration images were published successfully at 12:28
Asia/Ashgabat from code revision
`619d184ce7ced635cef77f51c33c78cbec7a8cee` on
`codex/backend-production-20261130`. The owner authorized backend features and
additive schema changes while preserving all current data and retaining the
existing admin. No local database, seed or admin source was deployed.

The backend now supports same-day one-hour delivery windows with durable delayed
receipt printing, customer analytics, audited owner OTP inspection, versioned
delivery-fee correction, cancellation-print priority and Redis connection
robustness. Requests without delivery windows retain immediate delivery.
Existing print agents retain their protocol. The old production admin does not
show the new planned labels; the new API still enforces preparation and delivery
timing. The updated admin remains local pending the owner's later release.

## Production state and preservation

- API: `alowalow-local-api:sha-619d184ce7ced635cef77f51c33c78cbec7a8cee`.
- Migration: `alowalow-local-migration:sha-619d184ce7ced635cef77f51c33c78cbec7a8cee`.
- Admin remains `alowalow-local-admin:sha-c55c6c6f608f17d8c35239551ffd809bf5a82e8d`,
  with the exact same container ID.
- Only `20261129100000_customer_analytics` and
  `20261129180000_scheduled_delivery` were pending and applied (51 to 53).
  New analytics storage and nullable order timestamps preserve older clients.
- Every row's original columns in all 57 existing tables were compared by
  content fingerprints before and after migration, including original migration
  history. All matched: 2,283 users, 1,321 orders and owner balance 50.50.
- Admin, PostgreSQL, Redis, MinIO, routing, tiles and geocoding container IDs
  remained unchanged. Runtime configuration, secrets, ports and volumes were
  preserved. Only the API container was replaced.

## Verified recovery copies

The protected Desktop folder is
`/Users/dadebay/Desktop/A7-tagam-Production-Backup_2026-11-30_11-42-00`.
The server full-backup copy is
`/opt/alowalow/production/maintenance/pre-backend-2026-11-30_11-42-00`.
The original complete archive set is 934,340,619 bytes: consistent PostgreSQL
custom dump, all 2,602 S3 objects, the previously working API/migration/admin
images, release manifests and private runtime/Compose configuration. Transfer
SHA-256 and full archive-read checks passed. Its 11:42 snapshot (1,318 orders)
was restored and verified in an isolated temporary database.

`Son-Veriler_Backend-Gecisi-Oncesi` contains an additional fresh 9,735,308-byte
production dump taken immediately before migration at 12:27:59 Asia/Ashgabat,
plus before/after fingerprints and release evidence. That newer snapshot was
also restored successfully: all 57 table counts, 2,283 users, 1,321 orders and
balance 50.50 matched; the temporary database was removed. A fresh S3 listing
confirmed all current 2,602 objects are covered by the Desktop media archive.
No backup, runtime credential or customer payload is committed to Git.

For code recovery, `.release.previous.env` retains the prior working images.
Keep the additive schema. Before reverting to an API without timing guards,
handle new pending scheduled bookings through the current API without losing
promised delivery times; fix forward when an old API cannot preserve them.
Database restoration is a separate recovery operation and must account for
orders placed after the snapshot. Do not overwrite live data to undo a code
release.

## Verification

API lint, build, regenerated OpenAPI/types and full coverage checks passed:
512 tests passed, one explicit opt-in live proof skipped; 53 suites passed and
one skipped. Coverage: 92.48% statements, 81.86% branches, 93.48% functions and
93.60% lines. Full and production-only dependency audits both report zero
vulnerabilities. Exact dependency/security overrides are pinned in the API's
independent lockfile. Vitest and coverage use matching 4.1.12 versions.
Valid Turkmen phone fixtures and persistent HTTP test listeners remove existing
fixture failures without changing application behavior. Existing print-agent
Go tests passed.

Linux amd64 API/migration images passed revision, checksum and loaded-content
checks; Argon2 and Sharp native operations passed in the runtime image.
A restored production-data copy was upgraded from 51 to 53 migrations and
exercised through the actual candidate API: legacy wallet/admin endpoints,
scheduled quotes and idempotent creation, two delayed receipt tasks, early-print
rejection, cancellation, versioned fee correction, owner analytics and no-store
login inspection. All 57 original table counts and historical immediate orders
were preserved. The candidate container and temporary database were removed.

Production smoke checks passed for health, valid TLS ingress, three cafes and
473 products, protected new-route authentication and guest request validation.
No synthetic production order was created. Owner-authenticated production HTTP
checks were not run because the phone was disconnected; the authenticated
flows above were verified on the restored local copy, and the owner continues
mobile testing against the live API.

## Delivery method and evidence

The existing documented domestic-workstation archive fallback built images
from the isolated backend source and transferred them over authenticated SSH.
No application build ran on the VDS and no registry token was stored there.
Only migration and API were invoked with `--no-deps`; no push to `main` or
full-stack/admin deployment was performed. An exclusive deployment lock,
pre-switch dump, fingerprints, bounded health checks, rollback guard and atomic
release-manifest promotion protected the switch.

The 449,882,669-byte backend image archive SHA-256 is
`68b4ff5f741f985293d73fc66abf9616f4cfafe359c47821cf0352dcb0385a70`.
Protected execution records are under
`/opt/alowalow/production/maintenance/backend-release-20261130-619d184`
and the workstation's ignored `work/backend-release-20261130` directory.
The Desktop recovery folder also contains the release result, source revision,
artifact manifest and restore/media verification reports.
