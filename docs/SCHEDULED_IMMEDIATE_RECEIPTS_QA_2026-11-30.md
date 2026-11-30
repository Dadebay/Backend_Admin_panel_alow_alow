# Exact delivery hours and immediate scheduled receipts — 2026-11-30

The owner requested immediate receipts for planned orders and separate delivery
hours (17:00, 18:00) rather than hour ranges. The customer debug app was then
explicitly requested on the connected Android, using production instead of a
local backend. The owner subsequently authorized the backend production rollout.
Admin source changes are prepared locally; this rollout targets only the API.

## Behavior and compatibility

`scheduledDeliveryAt` is an additive request/response field. It maps to the
existing persisted delivery start; the legacy pair remains available. New mobile
and admin code use the new request only when slots advertise it; otherwise they
send the old pair. Both generations display one selected hour. Existing
same-day, opening-hour and preparation-lead availability is preserved.

Every scheduled main/kitchen task is immediately due, including shorter dishes.
Never-attempted scheduled tasks from the old server also become claimable without
a backfill. Attempted retries retain backoff; uncertain/delivered tasks, original
stations, dispatch journals and active leases are not replayed. ASAP per-dish
delays are unchanged. Authorized reprints/retries may run before preparation.
Packing, cook visibility and delivery/completion guards retain their timing.
Edits use normal kitchen-quantity reconciliation even before preparation: only
removed printed portions are cancelled and added portions are printed.

## Verification

- Main working copy: 521 API tests pass, two opt-in cases skipped. Coverage is
  92.53% statements, 82.06% branches, 93.48% functions, 93.62% lines.
- Isolated production source, excluding the unrelated pending rating fix:
  **516 API tests pass**, one opt-in real-agent case skipped. Coverage is 92.46%
  statements, 81.92% branches, 93.39% functions, 93.56% lines. Lint, build and
  generated OpenAPI/TypeScript checks pass. Full/production audits both show zero
  findings; no package or lockfile changed in this amendment.
- Real Nest HTTP/PostgreSQL tests cover new/legacy selections, quote/customer/
  assisted creation, invalid/mixed/past times, idempotency, authorization,
  immediate task due times, old future tasks claimed once, retry/uncertain/
  delivered preservation, printed-quantity edits and retained timing guards.
- Admin production build and all 223 Node tests pass. Lint has zero errors and
  the 13 existing Fast Refresh warnings. Audit has zero findings. Six installed
  Chrome desktop/390px browser cases pass: single-hour cards/tables, immediate
  print action, preparation guard, exact requests, old-server fallback, server
  clock expiry and unchanged slot-fetch/hidden-form polling checks.
- Flutter: 63 tests pass, one explicit local integration case skipped. Analysis
  reports only four existing brace-style infos in `cart_provider.dart`. Tests
  cover single-hour selection/detail display, both API generations, exact quote/
  creation payloads, ASAP and the existing server-clock/pricing behavior.
- `flutter run --no-resident` successfully built/installed/launched the debug
  app on the connected Samsung SM-A346E with production API defines and mocks
  disabled. The Android process and foreground activity were verified. Saved
  preferences were retained; no production order was created by the agent.

The updated opt-in real Go/TCP-emulator proof is not counted as executed in this
amendment. No physical paper output is claimed from these automated checks.

## Admin performance

Final single-worker production-preview samples in installed Chrome:

| Measurement | Desktop | 390px mobile |
| --- | ---: | ---: |
| LCP | 420 ms | 416 ms |
| CLS | 0 | 0 |
| Maximum observed Event Timing | 168 ms | 160 ms |
| Expand handler to second animation frame | 22.7 ms | 23.3 ms |

An earlier concurrent sample observed 256 ms Event Timing. The sequential probe
was repeated after concurrent build work ended; both final samples meet the
local interaction target. These are lab observations, not production p75 INP.
Existing parent-driven row rendering still lacks an established unrelated-row
isolation proof for a large queue. This amendment adds no clock/polling loop;
that earlier performance limitation remains documented in SCHEDULED_DELIVERY.md.

## Production rollout

The backend was deployed at **16:59:36 Asia/Ashgabat** as revision
`e22097cf45a81f84b05600c7f87861e92cce58b3`, from the isolated production worktree.
API only: admin remains `2dd0cc5`, migration remains `619d184`; every non-API
container ID and runtime env hash remained unchanged. No migration/seed ran.

The 225,043,069-byte image archive SHA-256 is
`31ad1b3476e2dc23538aa24e04cdc491a1e4f7b1f808ada3a96cda5941ed7142`.
Revision, architecture, non-root runtime, loaded-image fingerprint and native
Argon2/Sharp probes passed. The source-lock CycloneDX SBOM and build provenance
are retained. The workstation symlinked dependency tree could not supply a valid
SBOM; generation from the exact production lock succeeded (218 components).

The existing protected archive for API `619d184` was checksum-verified before
the switch. A fresh 9,823,864-byte consistent PostgreSQL dump passed a full
archive read and is retained on the VDS and in the Desktop recovery folder.
`.release.previous.env` is API `619d184` / admin `2dd0cc5`; no data restore is
required for code rollback. Such rollback restores the prior waiting policy.

Live checks passed for health, valid HTTPS ingress, Swagger's single-time and
legacy fields and protected-route authentication. Using the saved Android
session, read-only production calls returned **five exact-hour options**,
accepted an exact-time quote, returned identical legacy-pair totals, and rejected
a mixed representation with 400. No synthetic production order was created.
All four previously delivered scheduled tasks retained IDs/status/attempts; no
future scheduled task was pending at the after-check, so no new physical print
is claimed from the live smoke. The owner can now place a real planned order on
the already running production-connected Android app. At that API-only rollout,
production admin retained the prior range/preparation caption. The subsequent `b5a5a4a` UI release at 17:18:19 removes both; see
`SCHEDULED_LABELS_QA_2026-11-30.md`.

Protected server records:
`/opt/alowalow/production/maintenance/scheduled-immediate-20261130-e22097c`.
Desktop recovery subfolder: `Planli-Cek_2026-11-30_16-59` beneath the existing
`A7-tagam-Production-Backup_2026-11-30_11-42-00` folder. Workstation artifacts,
HTTP/browser proof and execution records remain ignored under
`work/scheduled-immediate-release-20261130/`.
