# Delivery-hour presentation and order #15 receipt — 2026-11-30

The owner requested showing only the selected delivery hour in customer order
history and the production admin: 22:00, not 22:00–23:00, with no preparation/
printing-start timestamp. Backend scheduling and preparation guards stay intact.

## Changes and proof

- Removed the preparation caption from the shared Flutter order widget used in
  history, detail and tracking. Nine scheduling tests pass, including pending
  orders with preparation timestamps in both API response generations. Analysis
  of the changed widget/test files has no issues. The debug app was rebuilt,
  installed and launched on the connected Samsung against production, retaining
  preferences. No new store artifact/upload was produced.
- The admin's shared delivery-time block displays the selected instant (or the
  legacy start) alone. Assisted-order options/summaries use individual hours;
  quote/creation use the server's advertised exact-time capability with legacy
  fallback. The normal manual print action is available before preparation.
  Packing and completion guards are unchanged.
- Release source is isolated from the dirty working copy on
  `codex/scheduled-labels-production-20261130`, based on the deployed admin source
  plus its two existing test/documentation corrections. Generated contracts are
  the exact previously generated snapshot from production API `e22097c`.
- Typecheck/production build and all 223 Node tests pass. Lint has zero errors
  and the same 13 Fast Refresh warnings; full/production audits have zero
  findings. No package or lockfile changed.
- Six desktop/390px browser cases pass against the actual immutable Linux amd64
  Nginx image. They prove one hour, no preparation timestamp, retained action
  guards, exact/legacy requests and server-clock expiry/cache behavior. The host
  build uses a symlinked dependency tree and has different chunk names; it is not
  treated as byte-identical to the Linux bundle. The Linux image itself was the
  browser-test target and its complete file inventory is the release authority.

Final single-worker local image measurements (not production p75):

| Metric | Desktop | 390px mobile |
| --- | ---: | ---: |
| LCP | 436 ms | 420 ms |
| CLS | 0 | 0 |
| Maximum observed Event Timing | 176 ms | 152 ms |
| Expand handler to second frame | 21.1 ms | 18.5 ms |

The previously documented large-queue unrelated-row isolation limitation remains;
this change adds no timer, polling loop or shared state.

## Read-only production receipt verification

Order **#15** was created at **17:07:30.240 Asia/Ashgabat** for delivery at 22:00.
Two ORDER print tasks were both `DELIVERED`, each with one attempt and no error.
The first was acknowledged at **17:07:32.603** (one main job and one kitchen job),
the second at **17:07:36.087** (one main job). Thus all automatic main/kitchen
work was transport-confirmed immediately, long before preparation at 21:30.
These are agent/server acknowledgments; physical paper was not observed remotely.
No production order, cancellation, retry or reprint was created by this task.

## Production rollout

The owner-requested admin UI is live at **17:18:19 Asia/Ashgabat** as
`b5a5a4afdc5e6661ee12e41dd4bade5e63f9cdfd`. The existing authenticated domestic
workstation archive fallback replaced only admin. API `e22097c`, migration
`619d184`, every non-admin container ID and the runtime env hash were unchanged.
No migration/seed or production-data mutation ran.

The 24,660,105-byte archive SHA-256 is
`c8fe37bce06de5816378286a08a1fe4bf506ccd4c5fc899e7147b7843f30d8a0`.
The Linux amd64 image runs as UID 101 with read-only storage and dropped
capabilities. Archive digest, revision and loaded-image fingerprint passed.
Every one of its 68 static files matched direct HTTP SHA-256 checks; public
HTTPS matched the index and its three entry assets. API and admin health passed
before release-manifest promotion. An existing open browser tab needs a refresh
to load the new JavaScript.

The previous admin image and original/previous release manifests are retained in
`/opt/alowalow/production/maintenance/scheduled-labels-20261130-b5a5a4a`.
`.release.previous.env` preserves API `e22097c` / admin `2dd0cc5`; rollback requires
only the admin image and no data restore. Private workstation evidence remains
in `work/scheduled-label-cleanup-20261130/`.

The previous admin archive and rollback manifest were also copied to the existing
Desktop recovery folder under `Admin_Saat_2026-11-30_17-18`. Its size, SHA-256 and
full gzip read passed. Source and credentials are not embedded in the static
bundle, and no application build ran on the VDS.
