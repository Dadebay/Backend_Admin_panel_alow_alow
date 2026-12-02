# Admin and backend production release — 2026-12-02

The owner-authorized release completed at **12:54:17 Asia/Ashgabat**
(07:54:17 UTC). Runtime revision:
`ad027e054732d0a11ef537d17fac50505c9ac9db`, pushed to the owner's GitHub fork on
`codex/production-20261202-claude-review`.

## Reviewed behavior and corrections

- Analytics includes account/platform counts and custom activity periods,
  plus the latest address for each approximate location cell. Selecting a row
  beyond the first 100 map points now retains that selected point.
- Courier ranking uses delivered timestamps and Ashgabat calendar boundaries.
  Its delivery-fee amount is collected delivery revenue, not courier pay.
- Gift details/editing and deletion of unused gifts are included. Two real
  PostgreSQL concurrency regressions reproduced HTTP 500 before the fix.
  Deletion now locks the gift row inside its transaction: a concurrent
  redemption preserves history and returns 409; duplicate deletion produces
  one success and one 404, with one audit record.
- New date/time forms use the existing React Hook Form/Zod validation.
  Simplified delivery pricing explicitly persists distance pricing when saved;
  production already had distance pricing enabled, and its settings were not
  rewritten during release.
- Drink-sales filters, accounting defaults/charts/detail views and simplified
  navigation are included. Retired navigation does not delete backend history.
  New test fixtures use separate phone namespaces to avoid suite collisions.

## Verification

- API: 62 files, **566 tests passed, zero skipped**, including the real
  Flutter/API/PostgreSQL rating check and native Go-agent/TCP-printer-emulator/
  admin-browser proof through the serialized integration runner.
- Admin: **242 tests passed, zero skipped**; **36 browser tests passed** against
  the production build, including new features, permissions, responsive layouts
  and query visibility/focus behavior.
- API/admin lint, build/typecheck and generated-contract checks passed.
  Admin retains 13 existing non-blocking Fast Refresh warnings.
- API coverage: 92.88% statements, 82.09% branches, 94.13% functions and
  93.93% lines. Full and production-only dependency audits reported zero findings.
- Active source and the isolated reviewed release matched before publication.
  Evidence remains in ignored `work/qa/` in the release checkout.

## Publication and preserved data

The existing documented workstation fallback transferred only a 2,788,645-byte
compiled-code delta. SHA-256:
`23fbeebb95614591153a1d9fc0341a9f1f8a5877d36769b7437b798fdbb9d7ff`.
Offline server image assembly matched every file, mode, owner and link against
the tested Linux amd64 images: 39,954 API entries and 2,195 admin entries.
No local database or product media was uploaded, and no application compilation
ran on the production server.

API/admin use `alowalow-local-{api,admin}:files-sha-ad027e054732d0a11ef537d17fac50505c9ac9db`.
Migration remains `20a931e2e9425ca6a456e0373f9bac93ec69da19`;
**no migrations, seeds or synthetic production orders were run**.

All eight services are healthy. Public HTTPS/API health, the exact served admin
index, Swagger compatibility and authenticated read-only users/custom-period,
courier-ranking and gift reports passed. The report snapshot contained 2,228
eligible customer accounts: Android 1,809, iOS 374 and unknown platform 45;
active today was 28. These are account/activity statistics, not installation
counts or simultaneous online users.

Before/after totals matched: **2,299 users, 1,370 orders and 4,029 order items**.
All 1,370 existing order identities and financial snapshots matched, including
December orders. Migration count stayed 57. Runtime environment hash and all
six supporting container identities were unchanged.

The first postflight probe omitted required JWT issuer/audience claims and got
401. Automatic application rollback succeeded. The probe was corrected and the
same reviewed images passed the subsequent release; application auth was
unchanged. Private evidence retains both attempts.

## Server-side recovery copies

Protected folder:
`/opt/alowalow/production/releases/code-20261202-ad027e0/backup/`.

- `database.dump`: 10,412,208 bytes, restored successfully into a separate
  temporary server database, then dropped. SHA-256:
  `d7380f6d8b6a33621b389011f43be77f7651bc17fafd8c8df35ebf220c8dab95`.
- `media.tar.gz`: 383,043,228 bytes; all 2,602 objects passed size/ETag checks,
  covering all 1,327 stored database media references. SHA-256:
  `5b05ad171a73d2bccae30b70461ec74bae5ebb7ae329d4f4b1f72d986e4484ec`.
- `images-before.tar.gz`: 476,651,136 bytes; old API/admin/migration manifests,
  configs, layers and compressed-archive integrity verified. SHA-256:
  `f427ffe40837b1ecdab6d60dcca7e71a879c3c6825e3c237aca7cd9f32839146`.
- Runtime config, Compose files and current/previous release manifests were
  saved with private permissions. `backup/verified.json`,
  `assembled-images.json` and `deployment-result.json` record verification.

Backups remain on the server. `.release.previous.env` retains the preceding
`20a931e` application release. Roll back application images only, under the
deployment lock and with `--no-deps`; retain the existing schema and never
restore a dump over subsequently created production orders.

Physical printers and the Windows v13 EXE were not exercised in this release.
The workstation's separate public-domain request failed during TLS negotiation
on its current network. The production server's HTTPS ingress probe passed
using the real hostname and certificate through its loopback ingress; this does
not verify connectivity from every external network.
Local API/admin remain running at the owner's request on 4000/5173.
