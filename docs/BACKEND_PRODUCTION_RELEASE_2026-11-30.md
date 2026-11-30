# Backend-only production release — 2026-11-30

The owner authorized publishing the current backend features while retaining
the existing production admin. They explicitly approved the two additive schema
migrations and preservation of all current production data. No local database
or seed is to be imported.

The release includes same-day delivery windows and durable delayed printing,
customer analytics ingestion/reports, audited owner OTP inspection, delivery-fee
correction, and the pending cancellation-print priority backend change. Existing
customer requests without delivery windows remain immediate orders. Existing
print agents retain their protocol. The old admin does not display the new
scheduled-order labels; backend timing guards still apply.

## Preservation and recovery

A consistent PostgreSQL custom-format dump, all 2,602 S3 media objects, current
API/migration/admin images, release manifests and protected runtime/Compose
configuration are archived at the private desktop folder
`/Users/dadebay/Desktop/A7-tagam-Production-Backup_2026-11-30_11-42-00`.
The server copy is under
`/opt/alowalow/production/maintenance/pre-backend-2026-11-30_11-42-00`.
Neither archive nor credentials belong in Git. The database dump was restored
into an isolated temporary database; all 57 table counts, 2,283 users, 1,318
orders and the requested owner's 50.50 balance matched. The temporary database
was removed after verification. Desktop archive transfer/checksum verification
must finish before the production rollout.

Apply only `20261129100000_customer_analytics` and
`20261129180000_scheduled_delivery`. They add tables/enums/indexes and three
nullable order timestamps; historical records remain unchanged.
Do not drop these additions for a code rollback. Before reverting to an API
without delivery timing guards, handle any newly created pending scheduled
bookings through the current API. Database restoration is a separate recovery
operation and must account for orders placed after the snapshot.

## Candidate checks

API lint/build and regenerated OpenAPI/types pass. Both all-dependency and
production-only audits report zero vulnerabilities after exact API dependency
updates. Supported major lines are retained for application dependencies;
transitive glob/minimatch overrides remove their reported vulnerable ranges.
Vitest/coverage move together to 4.1.12. Two test-fixture problems were corrected:
generated phone numbers now always use a valid Turkmen mobile prefix, and the
page-access, inventory and operations suites keep a listening HTTP server
instead of reopening ephemeral listeners around concurrent requests.
The focused scheduling/page-access 11 tests pass. Full coverage,
container checks, artifact checksums and production smoke checks remain required.

Build and transfer only immutable Linux amd64 API and migration images. Preserve
the current admin image and container ID. Use the existing authenticated domestic
SSH/image-archive fallback with checksum, revision, protected manifests and
health-check controls; never build application code on the VDS. Roll out only
the API with `--no-deps`, leaving admin, database and other services in place.
