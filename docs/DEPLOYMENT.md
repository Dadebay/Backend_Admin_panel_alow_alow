# Production deployment of A7-tagam

This repository has one active deployment path:

```text
main -> CI quality gates -> immutable GHCR images -> production VDS
```

There is no active DEV branch, GitHub Environment, host directory or Compose
stack. The future DEV design is recorded in `INFRASTRUCTURE.md` and must be
implemented as isolated infrastructure when it is actually needed.

The audited inventory, capacity, ports, services and secret boundaries are in
[`INFRASTRUCTURE.md`](INFRASTRUCTURE.md). This document owns provisioning,
deployment and recovery procedures.

## Production identity

| Resource | Value |
| --- | --- |
| Git branch | `main` |
| GitHub Environment | `production` |
| VDS | `216.250.12.132`, user `ubuntu` |
| Deployment directory | `/opt/alowalow/production` |
| Compose project | `alowalow-production` |
| Runtime env | `.env.production`, mode `600` |
| API loopback | `127.0.0.1:4000` |
| Admin loopback | `127.0.0.1:3000` |
| TileServer loopback | `127.0.0.1:8080` |
| Production origin | `https://a7-tagam.com.tm` |

`NODE_ENV=production` and `DEPLOYMENT_ENVIRONMENT=production` are both
mandatory. Production rejects console SMS, console push and insecure Redis.
A test OTP exception is rejected unless it has a phone allowlist, a four- or
six-digit env-only code, an expiry within 32 days (or `never`, which allows
only one phone and a six-digit code) and an explicit production
acknowledgement. A past expiry no longer stops the API: the phones return to
SMS codes. Twenty wrong codes within 24 hours also return a phone to SMS codes.

## Repository deployment files

- `deploy/compose.production.yml`: hardened API, migration and static admin
  containers.
- `deploy/compose.single-host.yml`: private PostgreSQL, TLS Redis, MinIO,
  TileServer GL, OSRM and Nominatim for the current single VDS.
- `deploy/deploy-production.sh`: pull, migrate, health-check and rollback.
- `deploy/sync-test-otp-env.sh`: validates and atomically installs the optional
  encrypted test-OTP secret bundle without printing its values.
- `deploy/sync-receipt-agent-env.sh`: validates and atomically installs the
  dedicated print-agent key without printing it.
- `deploy/prepare-production-host.sh`: one-time directories, Redis TLS and host
  sysctl preparation.
- `deploy/production.env.example`: key names/placeholders only.
- `deploy/nginx/alowalow-http-temporary.conf`: inactive historical HTTP
  rollback configuration; do not enable in production.
- `deploy/nginx/alowalow-production.conf`: active Telecom TLS origin.
- `.github/workflows/production-ops.yml`: manual read-only bounded API
  diagnostics for incidents where direct bootstrap-password SSH is disabled.

## One-time host preparation

Run only on a new production host after reviewing the target paths:

```bash
sudo sh deploy/prepare-production-host.sh
```

The script creates only `/opt/alowalow/production`, its map/routing directories
and a private Redis CA/key set. It also enables Redis's required
`vm.overcommit_memory=1`. It does not create runtime secrets, download map data
or start the application.

The current Turkmenistan map and routing artifacts live under:

```text
/opt/alowalow/production/maps-runtime
/opt/alowalow/production/routing-runtime/current
```

They are read-only inside application containers. Nominatim, PostgreSQL and
MinIO use explicit external production volumes created by the preparation
script. Never run Compose or Docker cleanup with `--volumes` against this host.

## Runtime environment

Create `/opt/alowalow/production/.env.production` from the example, replace
every placeholder independently, then protect it:

```bash
sudo chown ubuntu:ubuntu /opt/alowalow/production/.env.production
sudo chmod 600 /opt/alowalow/production/.env.production
```

Required categories are PostgreSQL, TLS Redis, JWT/OTP pepper, Android pull SMS,
Firebase FCM, MinIO/S3 and Nominatim. Direct receipt printing additionally uses
`RECEIPT_AGENT_API_TOKEN`; the EXE sends its station UUID automatically. Real
values never enter Git, GitHub build variables, the React bundle or documentation.

The active production settings include:

```env
NODE_ENV=production
DEPLOYMENT_ENVIRONMENT=production
LONG_LIVED_TEST_OTP_ENABLED=false
LONG_LIVED_TEST_OTP_PRODUCTION_ACKNOWLEDGED=false
SMS_PROVIDER=android_pull
SMS_GATEWAY_AUTH_REQUIRED=false
PUSH_PROVIDER=fcm
ACCESS_TOKEN_TTL=365d
REFRESH_TOKEN_TTL_DAYS=365
CORS_ORIGINS=https://a7-tagam.com.tm
```

During the temporary mobile integration window the three Android SMS gateway
endpoints require neither a user JWT nor a device token. The server keeps
`SMS_GATEWAY_DEVICE_ID`, `SMS_GATEWAY_DEVICE_TOKEN` and the encryption key in
its env so authentication can later be enabled with
`SMS_GATEWAY_AUTH_REQUIRED=true` without changing the queue protocol. Normal
OTPs remain random, expire after five minutes and are consumed once.

During the approved customer-testing window, production may configure up to ten
phone numbers in `LONG_LIVED_TEST_OTP_PHONES` and enable the exception with
`LONG_LIVED_TEST_OTP_PRODUCTION_ACKNOWLEDGED=true`. The current window covers
two accounts and ends on 2026-09-17. Phone numbers and the code are never stored
in Git or documentation. The reusable value only replaces SMS delivery: every
login still needs an OTP request, a one-time five-minute Redis challenge
and succeeds once. Expired allowlisted entries automatically fall back to the
Android gateway. Disable and clear all exception fields when testing ends.

## GitHub configuration

Repository variable:

```text
PRODUCTION_DEPLOY_ENABLED=true
```

GitHub Environment `production` variables:

```text
API_PORT=4000
ADMIN_PORT=3000
DEPLOY_SSH_PORT=22
```

Encrypted Environment secrets:

```text
DEPLOY_SSH_HOST
DEPLOY_SSH_USER
DEPLOY_SSH_PRIVATE_KEY
DEPLOY_SSH_KNOWN_HOSTS
RECEIPT_AGENT_API_TOKEN
LONG_LIVED_TEST_OTP_PHONES
LONG_LIVED_TEST_OTP_CODE
LONG_LIVED_TEST_OTP_EXPIRES_AT
```

`RECEIPT_AGENT_API_TOKEN` is atomically copied to the protected VDS env before
deployment and never enters an image. The three `LONG_LIVED_TEST_OTP_*` secrets are temporary and must be supplied as
a complete set. They are copied only to the protected VDS env, never to an
image or frontend artifact. Remove them and clear the corresponding VDS env
fields after the approved test window.

Use a dedicated ED25519 deployment key. The Ubuntu password is not a GitHub
secret. `DEPLOY_SSH_KNOWN_HOSTS` contains verified host keys for the configured
port. The workflow uses the automatically generated job-scoped `GITHUB_TOKEN`
for GHCR login over SSH stdin and logs out after deployment, so the VDS stores
no permanent registry token.

Telecom currently blocks GitHub-hosted runners on SSH port 22. SSH remains on
22 for domestic administration and port 443 belongs exclusively to Nginx. Use
a domestic self-hosted runner or another Telecom-approved authenticated
transport before enabling unattended deployment; never move SSH back to 443.

## Automatic release

Every push to `main` must first pass backend/admin lint, builds, tests, coverage,
dependency audits, Swagger contract verification, receipt-agent Go tests and
Windows/macOS cross-builds, and hardened container checks.
Coverage, admin-build and desktop-agent artifact uploads are convenience
outputs rather than deployment inputs; storage-quota failures do not override
successful quality gates or block immutable image publication.
The isolated amd64 backend job downloads `minio-test-services-amd64.tar.gz`
from the repository's `ci-test-services-20260928` prerelease. It verifies the
archive SHA-256 and both upstream image config digests before Compose starts
them through `MINIO_IMAGE` and `MINIO_MC_IMAGE` overrides. The archive preserves
the pinned MinIO server/client versions and contains no data or credentials.
On 2026-09-28 Quay returned 401 and the hosted runner could not reach Telecom
Nexus; the archive was recovered from the existing Nexus mirror and matched to
the original pinned upstream manifests. Local Compose retains its existing
Quay defaults and cached multi-architecture images. Production retains its
existing digest-pinned Telecom images and volumes. Never replace the prerelease
asset in place; changes require a new archive and reviewed workflow checksums.
The workflow then:

1. Builds API, migration and admin images with provenance and SBOM.
2. Publishes a `production` tag plus immutable commit tags to GHCR.
3. Resolves and transfers immutable digest references only.
4. Copies the Compose/deployment files and, when configured, atomically syncs
   the protected test-OTP values into `.env.production`.
5. Pulls all referenced images before mutating the active release manifest.
6. Runs `prisma migrate deploy` and starts the stack.
7. Waits for service health checks.
8. Restores the previous digest manifest if the new release is unhealthy.

The receipt print agent is not deployed to the VDS. CI uploads platform
artifacts built from `apps/print-agent`. A workstation runs the matching visible
executable, claims directly from `https://a7-tagam.com.tm/api/v1` with the
dedicated user-environment key and sends its persistent station UUID. The
browser may remain closed. Loopback `127.0.0.1:17873` remains for diagnostics. Its
wired adapter must have a persistent address in the same subnet as the private
LAN printers and no gateway. Printer endpoints remain catalog data managed
through the admin registry: name, private IPv4 address, port, transport and
active state, followed by one main selection, a kitchen default per category
and an optional product override. Endpoints are never an agent config file or
frontend constant. The current print-agent artifact supports registered raw
TCP/ESC-POS endpoints as well as legacy J-Speed HTTP and allows the main and
kitchen copies to target the same physical endpoint sequentially. Configurable
main-copy counts and delayed kitchen jobs are scheduled as separate API tasks;
an installed agent already using this queue protocol needs no software update
for those features.

### Temporary domestic fallback record

On 2026-08-19 the quality, contract, container and GHCR publication jobs for
commit `890703c` succeeded, while every hosted-runner SSH deploy failed at the
Telecom boundary (`443` refused; a bounded `22` test timed out). Port 443 now
serves HTTPS and GitHub deployment metadata uses port 22. Production was
updated from the trusted domestic workstation using freshly built `linux/amd64`
images of the same Git commit, verified revision labels, a resumable checksum-verified
archive, the existing ED25519 deploy key and a local `pull_policy: never`
override. The fallback retained `.release.previous.env`, ran migration, waited
for all service health checks and stored no GHCR token on the VDS. The active
release references are temporarily local SHA tags; a later successful standard
deploy replaces them with immutable GHCR digests. Do not repeat this fallback
without the same checksum, revision, rollback and health-check controls.

The active and previous release references are:

```text
/opt/alowalow/production/.release.env
/opt/alowalow/production/.release.previous.env
```

They contain image references and Compose metadata, not application secrets.

## Controlled catalog seed import

Never execute a script received inside a seed archive and never run the general
`db:seed` command against production. The repository-owned importer treats the
archive as untrusted input, rejects unknown fields or an incomplete/extra image
set, fully decodes every WebP, and defaults to a non-mutating dry run:

```bash
npm --prefix apps/api run catalog:seed -- \
  --source /absolute/path/to/seed_package
```

An apply is explicit. It uploads validated objects to the configured private
S3 bucket first and then upserts the database in one serializable transaction:

```bash
npm --prefix apps/api run catalog:seed -- \
  --source /absolute/path/to/seed_package \
  --apply
```

To replace the visible menu rather than only upsert supplied slugs, add the
separate explicit flag below. Product rows may include a nullable
`receiptPrinterIp`; non-private or malformed IPv4 values fail validation.
Products may also provide a selector label and up to 30 explicit sellable
variants. Supplied variants are synchronized by name; omitting the variants
field preserves existing options. The replacement soft-disables omitted
products and categories in the same transaction, preserving historical orders,
and does not replace banners:

```bash
npm --prefix apps/api run catalog:seed -- \
  --source /absolute/path/to/seed_package \
  --apply \
  --replace-catalog
```

For production, first create and verify a timestamped full PostgreSQL backup,
copy only `seed_export.json` plus the canonical `images/` directory into a
private mode-700 directory below `/opt/alowalow/production/imports`, and run
the importer through the immutable migration image with that package mounted
read-only. Do not expose runtime env values or copy the seed into an API/admin
image. After apply, verify catalog counts, every referenced `/api/v1/media/`
URL, public catalog/banner responses, API health, and the audit entry before
removing the private working copy. Retain the database backup according to the
backup policy.

The default import is safe to repeat: categories/products match by slug and
banners by media path. It does not delete unlisted catalog records, variants,
users, orders, or the pre-existing banner set. The optional replacement mode
only soft-disables omitted products/categories; it never deletes them or
touches the pre-existing banner set. Products with no image in the package do
not lose an image later added through the admin. The importer preserves
existing variants and keeps product price at the cheapest active variant.

## Active HTTPS and certificate renewal

Nginx terminates TLS for the admin, API, Swagger and map through one origin.
Port 80 has no application routes and returns a permanent redirect to
`https://a7-tagam.com.tm`.

Current routes:

```text
/                       React admin
/courier                isolated courier shift SPA route
/api/v1/                NestJS API and media
/docs, /docs-json       Swagger
/tile/{z}/{x}/{y}.png   admin/mobile raster map of Turkmenistan
/tiles/                 TileServer GL
```

OSRM and Nominatim are never public. NestJS is the authorized route/geocoding
boundary.

The active certificate was issued by Sectigo through Turkmen Telecom for
`a7-tagam.com.tm` and `www.a7-tagam.com.tm`. It is valid from 2026-08-19 through
2027-03-05. Files are installed as:

```text
/etc/nginx/ssl/a7-tagam.com.tm/fullchain.pem  root:root 0644
/etc/nginx/ssl/a7-tagam.com.tm/privkey.pem    root:root 0600
```

Turkmen Telecom owns issuance and renewal; A7-tagam operations installs each
renewal. The private key is never committed, printed, put in a container image,
or stored as a GitHub secret. For renewal:

1. Verify SANs, validity and issuer with `openssl x509`; verify the leaf against
   the supplied CA bundle with `openssl verify`.
2. Compare SHA-256 hashes of the certificate public key and the public key
   derived from the private key. Stop if they differ.
3. Build `fullchain.pem` in leaf-first order, back up the current root-only TLS
   directory and stage the new files outside any served path.
4. Install the full chain at mode `0644` and private key at `0600` using
   `sudo install`; keep SSH on port 22.
5. Run `sudo nginx -t`. Reload Nginx only after it succeeds; restore the backup
   immediately if validation or reload fails.
6. Verify the external SNI chain, hostname, expiry, HTTP redirect, API health,
   Swagger and one map tile. `openssl s_client` must report
   `Verify return code: 0 (ok)`.

The old external ACME workflow is intentionally absent.

## Verification

Public HTTPS checks:

```bash
curl --fail https://a7-tagam.com.tm/
curl --fail https://a7-tagam.com.tm/api/v1/health
curl --fail https://a7-tagam.com.tm/docs-json
curl --fail --output /tmp/a7-tagam-map-tile.png \
  https://a7-tagam.com.tm/tile/10/677/395.png
printf '' | openssl s_client \
  -connect a7-tagam.com.tm:443 \
  -servername a7-tagam.com.tm \
  -verify_return_error
```

Server checks:

```bash
cd /opt/alowalow/production
docker compose \
  --env-file .release.env \
  --file docker-compose.production.yml \
  --file docker-compose.single-host.yml \
  ps
docker stats --no-stream
sudo nginx -t
df -h /
free -h
```

Do not use `docker compose down --volumes`, `docker system prune --volumes` or
delete `.env.production`, `redis-tls`, `maps-runtime`, `routing-runtime` or
named volumes. PostgreSQL and MinIO still need encrypted off-host backups and a
tested restore procedure; Docker volumes alone are not backups.

## Future DEV, deliberately not implemented

Future DEV must have separate infrastructure: GitHub Environment and enable
variable, host/directory, Compose project, ports, databases, volumes, bucket,
secrets, Android gateway identity and monitoring. It must never reuse
production data or convert `/opt/alowalow/production` back to development.
Branch policy will be selected when that infrastructure is approved. Until
then, `main → production` is the only deployment path.

## Receipt queue release coordination

### Preparation and loyalty compatibility rollout — 2026-09-26

The user authorized merging the preparation/loyalty/delivery feature branch and
its compatibility fixes into `main`, then deploying over workstation SSH using
the existing checksum-verified local image fallback. Apply the three additive
map-zone, preparation/receipt/hours and loyalty/distance migrations after a
verified PostgreSQL backup. Existing queue-capable print agents need no update.
Keep kilometer pricing and ordering hours disabled until configured; the admin
can return to street pricing by setting `distancePricingEnabled` to false.
Order creation temporarily accepts null coordinates from older mobile clients
and resolves the selected/active saved address in either pricing mode.

Do not blindly restore old API images after new loyalty orders/ledger entries,
gift orders or `CANCELLED` receipt tasks exist. Old code cannot maintain loyalty
balances/gift stock and its Prisma client does not know the new receipt status.
Preserve the database and fix forward after these writes. An immediate failed
rollout may restore the previous images only before incompatible data exists.

The 2026-09-04 receipt queue migration/API/admin and updated workstation agent
form one coordinated release authorized by the user. Close old frontend tabs,
preserve agent journals and use the new Windows/Mac build. No historical orders
are backfilled. See [RECEIPT_QUEUE.md](RECEIPT_QUEUE.md) for failure semantics and
rollout/rollback.

## Inventory rollout and rollback

The inventory release adds three migrations: `20260911120000_add_recipe_inventory`,
`20260913080000_inventory_order_consumption`, and
`20260913100000_inventory_adjustment_idempotency`. Apply them after a verified
PostgreSQL backup, before replacing API and admin. Existing products and orders
are not seeded or backfilled; configure ingredients, branch balances and recipes
through the administrator UI. Check authenticated inventory role gates and the
public `/meal-config` bundle after deployment.

The 2026-09-30 lot-flow release adds four further additive migrations:
`20260930070000_inventory_flow`, `20260930080000_order_inventory_snapshots`,
`20260930090000_lot_code_per_item`, and `20260930100000_stocktake_facts`.
Apply them after a verified PostgreSQL backup through the normal migration
container. Verify receipt, location transfer, processing yield and waste,
spoilage, stocktake facts, and physical order issue in the administrator UI.
Existing branch balances receive clearly labeled estimated legacy lots on
first physical operation; confirm those balances with a physical stocktake.
Once new inventory documents or order requirement snapshots exist, keep the
new API and fix forward so reservations and physical issues remain coherent.

After any `InventoryAllocatedProduct`, `InventoryMovement`, or `Recipe` row
exists, do not roll back to an API without inventory integration: it would omit
reservation updates on order creation, editing or cancellation. Keep the new API
and fix forward. Before any of those rows exist, an immediate health-check
failure may restore the previous image manifest while retaining additive tables.
The fallback uses the existing deployment lock, immutable revision labels,
archive/image/file checksums, backup and `.release.previous.env`; it preserves
runtime secrets and the supporting database, Redis, storage and map containers.

## Daily accounting and receipt numbering rollout — 2026-10-05

Migration `20261005120000_daily_order_numbers_and_category_archive` is applied
by the normal migration container before the API is replaced. Take and verify
the production PostgreSQL backup first. It adds a nullable `Order.numberDate`,
an atomic `OrderDailyCounter`, and `Category.deletedAt`. It removes only the
global unique index on `Order.number`, replacing it with a unique pair of
`numberDate` and `number`; the existing serial default remains for old clients
and operational imports. The migration does not update existing order numbers,
cash packets, settlements or product rows. Existing orders have a NULL
`numberDate` and remain identifiable by UUID.

After release, create two ordinary test orders and confirm their receipt-print
plans show consecutive daily numbers. At the next Ashgabat midnight, verify the
first new order has number 1. Check `/api/v1/accounting/days` for one card per
day, the daily revenue report, and confirmation of any pending historical cash
packets. Delete a test category containing a previously ordered product and
confirm it disappears from the catalog while the old order detail remains.
The application health check and these business checks both matter: a healthy
process alone does not prove numbering or accounting behavior.

If a release fails before new daily orders or category archives, the previous
API/admin images can be restored while retaining the additive schema. After
new daily orders exist, old code does not understand repeated visible numbers;
after archives exist, it may expose archived categories. Preserve the database
and fix forward rather than using the old application images. Never restore a
database backup over live orders merely to reverse this migration.

## Staff removal and cash-day sales rollout — 2026-10-08

Apply additive migration `20261008090000_staff_soft_delete` after a verified
full PostgreSQL backup and before replacing the API. It adds nullable
`User.deletedAt`; no staff, orders, settlements or cash packets are deleted or
rewritten by the migration. Deploy the matching API, migration and admin images
from the same quality-gated `main` revision through the existing flow.

Verify that the staff page has a separate removal confirmation and that
administrators can open daily sales from the cash cards. Returned-cash totals
for a `:day` key include legacy packets and must equal the card's food amount;
historical `:first`/`:second` keys retain frozen packet membership. Both creation
and cash-return timestamps are visible. See `docs/STAFF_SALES_QA.md` for isolated
real-API verification; do not delete real employees as a production smoke test.

If health checks fail before any staff removal, previous application images may
be restored while retaining the additive column. After a removal, old code does
not filter `deletedAt` and could expose removed identities or reactivate them.
Preserve the database and fix forward; never restore the backup over live orders
to reverse a staff removal.

## Backend-only rollout record — 2026-11-30

The owner explicitly retained the current production admin while approving API
features and additive migrations. After lint/build/contract, 512 passing tests,
coverage and zero-vulnerability full/production audits, immutable Linux amd64
API/migration images for `619d184` were transferred by the documented domestic
SSH archive fallback. Archive SHA-256, revision/native-runtime probes and loaded
image contents were checked before the switch; the VDS did not build code.

A full Desktop backup and restore test preceded publication. With the old API
stopped, a fresh dump and all original-column row fingerprints were captured.
Only `20261129100000_customer_analytics` and
`20261129180000_scheduled_delivery` were applied. All existing rows matched
before/after (57 tables, 2,283 users, 1,321 orders); owner balance 50.50 remained.
Only the API was replaced with Compose `--no-deps`; the admin's exact container,
all supporting services, environment and volumes remained unchanged.
Health, TLS and public/authorization validation smoke passed before atomic
`.release.env` promotion at 12:28 Asia/Ashgabat. No production test order was
created. Authenticated feature flows were exercised on a restored local copy;
owner-authenticated production HTTP checks were unavailable after the phone
was disconnected. No `main` push or admin release was performed.

`.release.previous.env` and backed-up old images support guarded code recovery.
Do not downgrade past scheduled-delivery guards while new pending bookings need
their delivery times enforced. Keep additive columns; do not restore a database
over new live orders to reverse code. See
`BACKEND_PRODUCTION_RELEASE_2026-11-30.md` and the Desktop `GERI-YUKLEME.md`
for exact references, verified snapshots and evidence locations.

## Admin-only rollout record — 2026-11-30

At the owner's subsequent request, the updated operations admin was published
at 14:15 Asia/Ashgabat as
`alowalow-local-admin:sha-2dd0cc5d017a5a9d44c703691cbf4f28a5a65931`.
The existing documented workstation archive fallback was used because hosted
runner deployment remains blocked at the domestic SSH boundary. An isolated
source snapshot, passing admin quality gates, immutable Linux amd64 image,
archive checksum, loaded-image fingerprint and all 68 static-file hashes
preceded the switch. Only `admin` was replaced with Compose `--no-deps`.

The API and migration references remain `619d184`; all non-admin container IDs
and the runtime env hash are unchanged. No migration, database write, seed,
backend restart or mobile installation was performed. Public HTTPS index/asset
checks, SPA routes and API/admin health passed before the release manifest was
promoted. `.release.previous.env` retains the previous working API `619d184` /
admin `c55c6c6` combination. The deployment guard can restore only admin without
touching backend or data.

Recovery artifacts are under
`/opt/alowalow/production/maintenance/admin-release-20261130-2dd0cc5`.
Use the saved previous release with the same Compose files and
`up -d --no-deps --no-build --pull never --wait admin` for an administrator-only
rollback; verify health and public assets before promoting that manifest.
No `main` push or full-stack deployment was used. Details and observed QA limits:
`ADMIN_PRODUCTION_RELEASE_2026-11-30.md`.

## Immediate scheduled receipts — 2026-11-30 16:59

The owner separately authorized publishing this backend amendment. An isolated
`codex/scheduled-immediate-production-20261130` worktree based on the released
backend excluded the unrelated pending rating change and all admin changes.
API lint/build, generated contract and 516 tests/coverage passed; both dependency
audits report zero findings. The immutable Linux amd64 API image is `e22097c`.

The existing domestic-workstation archive fallback was used with the same
revision/checksum/fingerprint, exclusive lock, backup, health and rollback
controls. Only the API image was promoted; migration/admin references and all
non-API containers remain unchanged. No schema change, migration, seed or
synthetic production order was executed. The fresh PostgreSQL archive passed a
full read, the previous image archive checksum was verified, and the immediately
preceding manifest is retained as `.release.previous.env`.

At 16:59:36 Asia/Ashgabat, valid TLS ingress, API health and the live exact-time/
legacy Swagger contract passed. A saved authorized phone session then verified
five offered exact hours, equivalent exact/legacy quotes and mixed-payload
rejection through the actual production API, with no order creation. Existing
delivered task IDs/attempts remained unchanged. Physical paper output remains
for the owner's real-order test; automated HTTP tests prove immediate eligibility
and protected queue replay behavior.

Rollback to `619d184` preserves the existing schema/order instants and delivered
journals, but restores delayed eligibility for old pending future tasks. Updated
clients can use the legacy pair after fetching old-server slots; a cached new
slot can require a refresh. Never reset delivered/uncertain task identities or
restore the database over newer orders to roll back this code release. The old
API archive, fresh dump and per-release evidence remain in the protected
maintenance/Desktop folders recorded in `INFRASTRUCTURE.md`.

## Selected delivery hour admin release — 2026-11-30 17:18

The owner requested correcting the live admin's 22:00–23:00 display to the
selected 22:00 and removing its preparation/printing-start caption. Source was
isolated from the dirty worktree, based on the deployed admin plus its prior
verification-only corrections. The generated contract was taken unchanged from
the already released API `e22097c`; no backend source was deployed here.

Typecheck/build, 223 Node checks, lint (zero errors; 13 existing warnings), zero-
finding full/production audits and six browser cases passed. Browser cases ran
against the exact immutable Linux amd64 Nginx image under its 64 MB bound;
its complete static-file inventory, revision and loaded-image fingerprint were
verified after authenticated transfer. The existing documented domestic archive
fallback replaced only admin, with the shared deployment lock, compare-before-
switch guard, previous-image/release backup and automatic admin-only rollback.

At 17:18:19 Asia/Ashgabat, all 68 static files, three public entry assets,
HTTPS and API health checks passed before atomic release-manifest promotion.
API `e22097c`, migration `619d184`, every non-admin container ID, runtime env,
ports and volumes were preserved. No production order/cancellation/retry/reprint,
migration or seed was created. Order #15's existing two ORDER tasks were read
only and were already DELIVERED at 17:07:32.603 and 17:07:36.087.

For an admin rollback, `.release.previous.env` retains API `e22097c` and admin
`2dd0cc5`; replace admin alone with `--no-deps` after reviewing the manifest.
No database restore is required. The rollback restores the former range/caption
presentation while leaving the immediate-printing API behavior intact. Recovery
records are in the per-release maintenance folder recorded in INFRASTRUCTURE.md.

## Reviewed admin/backend release — 2026-12-02 12:54

The owner explicitly authorized review, full verification, server-side backups
and production deployment of the pending Claude changes. The established
workstation fallback published API/admin revision `ad027e0` from
`codex/production-20261202-claude-review`; CI/CD's `main` branch is unchanged.
Full-image filesystem comparisons verified the 2.66 MiB compiled-code delta.
The deployment lock, current-release/runtime guards, fresh database/media/image
backups and API/admin-only automatic rollback were retained. No migration ran.

The dump passed a restore into a separate temporary database on the server;
media passed object checksums, and old image blobs/manifests were verified.
All eight services, public HTTPS, exact admin index and authenticated read-only
reports passed before atomic release-manifest promotion. All 1,370 existing
order identities and financial snapshots matched after the switch. Recovery
artifacts remain under `releases/code-20261202-ad027e0/backup/` on the server;
`.release.previous.env` retains `20a931e`. Roll back the two application images
only; never restore a dump over newer orders. See
`ADMIN_BACKEND_RELEASE_2026-12-02.md` for full proof and limitations.

## Weekly backup service installation — 2026-12-02

The owner-authorized host-only installation added `a7-tagam-backup.service` and
`.timer` from `deploy/systemd/`, with `deploy/production_backup.py` installed
root-owned under `/usr/local/lib/a7-tagam/`. No application image, migration,
runtime secret, container or public route was changed. Six focused filesystem/
failure/retention/lock tests and systemd unit verification passed. A real first
run then restored its dump into a temporary server database, verified all 2,602
media objects and current image archives, and removed the restore clone. Eight
container identities, runtime env and release hashes remained unchanged; both
API/admin returned 200. The timer was enabled only after that successful proof.

Schedule: Sunday 04:00 Asia/Ashgabat; keep four verified weekly copies. Existing
manual/release backup folders are untouched. Disable future runs with
`sudo systemctl disable --now a7-tagam-backup.timer`, preserving all data.
See `WEEKLY_PRODUCTION_BACKUPS.md` for storage, checks, retries and recovery.
