# Admin production release — 2026-11-30

The updated operations admin is live at `https://a7-tagam.com.tm` as of
14:15:35 Asia/Ashgabat. The owner authorized this admin-only release after the
earlier backend release. The running image is
`alowalow-local-admin:sha-2dd0cc5d017a5a9d44c703691cbf4f28a5a65931`.

## Source and release scope

An isolated `codex/admin-production-20261130` worktree was created from the
documented backend release. Current admin source, tests and generated contract
were snapshotted without disturbing the original dirty worktree. The contract
already matches the deployed backend; it did not change in this release.
Runtime source is commit `2dd0cc5`; two subsequent test-only commits align the
reviewed Turkmen analytics title and open the mobile drawer before switching
languages. The application code was unchanged by those test corrections.

The release includes the accepted white admin surfaces, Russian/Turkmen/Turkish
labels, planned delivery windows, fee editing, owner analytics and login journal,
daily cash simplification and notification/catalog presentation updates.
The admin's existing audited owner-only OTP behavior remains the accepted
backend policy. No role or business rule was introduced by deployment.

The required audit initially reported 12 findings. Exact compatible security
updates are pinned in the admin's independent package/lockfile: Zod 4.6.7,
Vite 8.4.0, TypeScript ESLint 8.74.0 and minimatch override 11.0.9. API and root
lockfiles are unchanged. Advisory references include
[Zod collection validation](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
and [Vite filesystem access](https://github.com/advisories/GHSA-rq7h-c2jc-7f22).

## Verification

- Production build/typecheck and all 223 Node checks passed with the patched
  dependencies. Lint has zero errors and 13 existing Fast Refresh warnings.
  Full and production-only dependency audits both report zero vulnerabilities.
- The broad production-preview browser run passed 61 of 64 desktop/mobile
  scenarios initially. Its three failures were the stale analytics title
  expectation on both viewports and the desktop-only language-switch test
  clicking a hidden mobile drawer control. Both test issues were corrected.
- Eight final scenarios passed against the actual immutable Nginx image:
  desktop/mobile analytics exploration, language changes preserving the order
  search, planned-order preparation gating, and real persisted analytics.
  This includes all three previously failing cases.
- The real API proof used compiled code extracted from the exact production
  `619d184` image, with a new local `alofood_test` database and Redis DB 15.
  Authenticated events/orders were read through the actual API; owner access
  and administrator denial were verified on both viewports. Production orders
  and authentication sessions were not used.
- The Linux amd64 image runs as UID 101 with read-only storage, dropped
  capabilities and no-new-privileges. Local candidate checks used the same
  64 MB memory bound. The loaded server image fingerprint and every static
  file match the tested artifact. All 68 files passed direct HTTP checksum
  checks, and public HTTPS matched the index and three entry assets.
- `/orders`, `/analytics`, `/login-attempts`, `/catalog` and app-version deep
  links return the SPA index. Admin health, public HTTPS and API health passed
  from the VDS. A fresh installed-Chrome context also rendered the actual
  production login through a temporary authenticated SSH tunnel, with no
  JavaScript errors; no existing browser session was used or changed.

Direct workstation HTTPS attempts closed during the TLS handshake, before any
HTTP response, in both curl and Chrome. DNS on both machines resolves the same
VDS address. The VDS verified the domain's certificate, TLS 1.3, HTTPS 200 and
the unchanged public IPv4/IPv6 port-443 listeners. The cause of the external
path's connection closure was not established; it is not counted as a passing
direct workstation HTTPS check. The temporary verification tunnel was removed.

Local production-image performance probes, without CPU/network throttling:

| View | LCP | CLS | Maximum observed Event Timing | Interaction |
| --- | ---: | ---: | ---: | ---: |
| Analytics desktop, real API | 488 ms | 0 | 144 ms | Product tab 193 ms |
| Analytics mobile, real API | 428 ms | 0 | 136 ms | Product tab 203 ms |
| Planned-order board desktop | 400 ms | 0 | 48 ms | Expand 28 ms / painted 39 ms |
| Planned-order board mobile | 412 ms | 0 | 40 ms | Expand 32 ms / painted 35 ms |

These are lab observations, not production p75 Web Vitals. Initial eager JS
changed from 616,093 raw / 190,637 gzip bytes across 20 files with the old
toolchain/current UI to 629,210 raw / 188,705 gzip bytes across two files in the
candidate. The security update changed chunk grouping; comparing the entry file
alone would overstate growth. Maps, reports and other route UIs remain lazy.
Existing checks verify no extra API requests during locale changes, analytics
cache reuse, and preparation-state refresh behavior. Screenshots were inspected
at desktop and mobile sizes.

## Production preservation and recovery

Only `admin` was replaced. API/migration references remain `619d184`; every
non-admin container ID and runtime env hash matched before/after. There was no
migration, seed, production database mutation, backend restart or mobile install.
The previous five-star API/Flutter fixes remain local, outside this admin release.

The existing documented domestic-workstation archive fallback transferred a
24,654,332-byte Docker archive with SHA-256
`45b20d7bc2920562f891ce60b58aadad653b57b258d94f87e4922286b63dbb0c`.
An exclusive deployment lock, pre-switch admin-image/release backup,
compare-before-switch guards and an admin-only rollback protected the change.
No application build ran on the VDS; no registry credentials were stored there.
The source branch was not pushed to `main`.

`.release.previous.env` now retains the preceding API `619d184` / admin
`c55c6c6` combination. The old admin image archive, release manifests,
checksums, static-file inventory and deployment result remain under
`/opt/alowalow/production/maintenance/admin-release-20261130-2dd0cc5`.
The existing private Desktop backup additionally contains release metadata in
`Admin-Guncellemesi_2026-11-30_14-15`. The original backend rollback manifest is
also retained; no data restore is needed for an admin rollback.

Workstation evidence is ignored under `work/admin-release-20261130/`: build
metadata/provenance, npm SBOM, browser results/screenshots, image/static-file
manifests, server preflight and deployment result. All task-owned preview/API
processes and the candidate container are stopped; the isolated database is
removed and PostgreSQL/Redis/MinIO are restored to their initial stopped state.
Persistent volumes and the user's pre-existing processes are preserved.
