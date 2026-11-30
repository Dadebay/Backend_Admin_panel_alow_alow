# Delivery fee correction QA — 2026-11-29

The order board and table expose a pencil beside delivery for OPERATOR, ADMIN and
SUPER_ADMIN before courier pickup. The separate editor accepts a corrected
fee and reason without loading the full catalog or requiring map coordinates.
The existing full order editor retains automatic delivery repricing.

`PATCH /orders/:id/delivery-fee` validates a 0–10,000 TMT fee with at most two
decimal places, a trimmed 5–200 character reason and an optimistic-lock version.
Only deliveryFee, total and version change; decimal arithmetic on the backend
calculates the total. Food, discount, loyalty, address, packing and assignment
stay intact. The existing order.admin-edited audit has before/after evidence,
reason and actor, preserving accounting history reconstruction.

Unattempted receipt plans receive the corrected summary. A failed main-only
copy is cancelled and replaced; its frozen original remains intact. A main
receipt still processing, uncertain, previously attempted while pending, or a
legacy failed combined ticket must be resolved first. Printed history stays
immutable and future print plans use the corrected fee.

## Verification

- API lint, production build and generated OpenAPI/client succeeded.
- API: 51 suites / 499 tests passed; statements 91.65%, branches 80.74%,
  functions 92.86%, lines 92.83%.
- Real NestJS/PostgreSQL HTTP cases cover all roles and statuses,
  expanded page grants, zero/decimal fees, invalid/forged input, stale and
  simultaneous requests, unchanged business fields, audit and receipt behavior.
- Admin lint: no errors; 13 existing Fast Refresh warnings.
- Admin production build and 223 tests passed.
- Ten production-preview browser cases passed in Chrome at 1440×900 and
  390×844: board/table editing, manual address, decimal-comma input, validation,
  authoritative refresh, pending controls, focus, conflict/reopen and operator corrections and hidden
  actions after pickup. Screenshots were inspected.
- Browser writes are intercepted; no real customer orders were changed.

The operator follow-up verifies all role/status combinations for the dedicated
fee permission, successful HTTP corrections by OPERATOR/ADMIN/SUPER_ADMIN in
each allowed status, the operator audit actor, and denial of full content
editing to OPERATOR. An initial unrelated /users/me burst test hit a socket
hang-up; a full retry passed all 499 tests without code changes.

Dependency audits remain blocked by pre-existing lockfile findings: API full
34 (1 low, 26 moderate, 7 high), API production 15 (1 low, 8 moderate, 6 high),
admin 12 (10 moderate, 2 high). No dependencies or lockfiles were changed.

## Local performance observation

The current entry script is 218.51 KB raw. The editor remains lazy: its new JS
chunk is 4,174 bytes (1,571 gzip) and CSS is 2,401 bytes (811 gzip), measured
with Node zlib. The shared worktree includes unrelated concurrent work.
Typing a fee/reason adds zero order reads. Successful correction invalidates
orders, courier amounts, accounting and receipt queries; browser checks confirm
one refresh per active order-list URL, without duplicate list requests.

Cold click-event-to-input-focus measured 304 ms desktop / 310 ms mobile;
Playwright's total click/readiness time was about 850 ms, including scrolling
and actionability waits. These local cold-load focus measurements are not
production p75 INP. Field Web Vitals remain the production performance gate;
measure the first editor opening on supported devices if a delay is reported.
The editor owns its form state, so keystrokes do not update the board state.

All preview processes started for QA were stopped. Existing user development
and Docker services were left running.
