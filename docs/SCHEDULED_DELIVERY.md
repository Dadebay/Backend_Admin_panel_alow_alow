# Same-day scheduled delivery

Accepted 2026-11-29: the customer selects one-hour windows today; operations see
bookings immediately, and preparation plus receipt printing starts when due.
The backend and additive migration were published with owner authorization on
2026-11-30 (code revision `619d184`). The existing production admin remains at
`c55c6c6` by request; its new planned labels are still local. Mobile clients can
use the live scheduling API. Backend preparation/delivery guards also protect
older clients. See `BACKEND_PRODUCTION_RELEASE_2026-11-30.md`.

## Policy and API

- `POST /orders/delivery-slots` accepts the basket's `items`, requires an active
  authenticated account, and returns `serverTime`, `timezone: Asia/Ashgabat`,
  `slotMinutes: 60`, `preparationLeadMinutes`, and `slots`.
- Windows start on the hour, end one hour later, and belong to the current
  Ashgabat day. Each complete window must fit the configured ordering hours;
  overnight and unrestricted settings work too. Capacity quotas are not added.
- Lead time is the basket's longest product preparation time plus a 30-minute
  delivery buffer. A slot disappears once its preparation deadline arrives.
  Clients measure elapsed time from the server response, independently of the
  browser or phone clock. No slots means an explicit empty state.
- Quote, customer creation and assisted creation accept optional paired
  `deliveryWindowStartAt` / `deliveryWindowEndAt` ISO instants with timezone.
  Omitting both preserves ASAP behavior for older clients. The server rejects
  unpaired, past, next-day, arbitrary, closed-hour and insufficient-lead-time
  windows. A booking may be made before opening if its window is valid.
- Delivery and night pricing use the selected start instant. Promotions remain
  evaluated at creation, using the actual customer's existing eligibility.
  The staff time-selection preview requests delivery pricing without applying
  promotions against the employee's personal account.
- Creation idempotency includes the selected window and is checked before time
  validation. A retry after the window has passed still returns the same order;
  changing the request under the same key conflicts.

## Operations

The existing `COOKING` status and transition matrix are preserved. Nullable
`deliveryWindowStartAt`, `deliveryWindowEndAt`, `preparationStartsAt` persist on
`Order`; read responses also compute `isPreparationPending` and
`isDeliveryWindowPending`. Admins/operators immediately see the planned label,
24-hour Ashgabat delivery time and preparation time. Cook queues exclude the
booking until preparation is due.

Preparation starts without another status or scheduler. Durable receipt tasks
use `nextAttemptAt = preparationStartsAt`; shorter dishes retain the existing
preparation-time difference. Main copies wait until preparation too. Packing,
manual ORDER printing, and task retries are rejected before preparation.
Completion/delivery/cash transitions are rejected before the delivery window.
Cancellation receipts keep their existing behavior.

An administrator's item edit before preparation recalculates the deadline,
cancels unprinted pending/failed ORDER tasks and queues corrected snapshots in
the same transaction. An edit requiring preparation in the past conflicts.
Address-only edits keep the deadline. Once preparation has begun, edits cannot
postpone it again. All existing authorization, versions, inventory reservations,
audits and the customer's 15-minute cancellation rule remain applicable.

## Local verification

- Migration `20261129180000_scheduled_delivery` applied to the imported local
  PostgreSQL snapshot and the isolated test database. Existing rows stay ASAP.
- Policy and HTTP tests cover one-hour/day boundaries, overnight hours, no
  available time, malformed/expired selection, role denials, staff bookings,
  cooking visibility, delayed receipts, edit rescheduling, completion timing and
  idempotency. Test clock overrides are isolated to the test process.
- Flutter tests cover UTC+5 display, server-time expiry, time payload round trips,
  scheduled night/distance pricing and out-of-order basket responses.
- A gated Android integration test runs the actual checkout screen with the
  real local API and memory-only preferences. It created customer-app order
  **#16**, verified again through admin API and the real browser queue. Because
  the real local clock was past closing, local hours were temporarily disabled
  through the audited settings API and restored immediately after the test.
  Production settings and the phone's saved account/cart were untouched.
- Browser tests cover planned cards/tables, action gating, wrong client clocks,
  expiring selections, assisted request payloads and stopping hidden-form polls.
  Desktop and 390px mobile use a production build. Map resources use the
  repository's `/tile/` contract; no live map service is needed by these tests.

Private fixtures, sessions and database artifacts stay ignored under
`work/scheduled-delivery/`. Logs and screenshots stay under `/tmp/a7-scheduled-*`.
The integration test refuses production hosts and runs only with explicit local
QA defines; do not include QA session defines in a normal APK.

## Compatibility and rollback

The migration is additive: nullable columns, an all-or-none consistency check,
and a `(status, preparationStartsAt)` index. No existing order is rewritten;
no print-agent protocol change or new dependency is required by the API/admin.
The Flutter SDK integration-test dependency is development-only.

Older customer clients continue placing ASAP orders. Older admin clients may
show COOKING for a booking, while the updated API still enforces timing. Keep the
migration columns during rollback. Before downgrading the API to a version
without timing guards, finish or cancel pending scheduled bookings through the
current API; an old API cannot enforce their timing. Do not drop populated
columns or reset a database as a rollback shortcut.

## Recorded checks and performance

Final checks: API lint/build/OpenAPI generation and **512 tests** pass; coverage
is 92.50% statements, 81.89% branches, 93.66% functions and 93.62% lines. Admin
lint has no errors (13 existing Fast Refresh warnings), production build and
**223 tests** pass. Flutter analysis has no issues, **33 tests** pass, and the
physical Android checkout integration test passes. The normal local debug APK
was rebuilt and reinstalled after the test. Fourteen desktop/mobile browser
cases passed, followed by six focused checks after the final cache changes and
four final performance/expiry checks. Local API/admin return 200 and Docker
PostgreSQL, Redis and MinIO remain running as requested.

On the final production build, desktop/mobile single-run measurements were:

| Measurement | Desktop | 390px mobile |
| --- | --- | --- |
| Largest Contentful Paint | 428 ms | 420 ms |
| Layout shift | 0 | 0 |
| Longest observed Event Timing interaction | 160 ms | 152 ms |
| Expand click handler to second animation frame | 21.7 ms | 21.5 ms |

These are local samples, not production p75 estimates. The initial JS chunk is
218.56 kB / 68.52 kB gzip versus 218.51 / 68.51 before the feature; the scheduling
form remains in the existing lazy assisted-order flow. Slot keys include the
account and basket, quotes include their entire body, and neither is invalidated
by an unrelated order-list refresh. The browser test proves a single slot fetch
for the unchanged basket and zero hidden-form polling after success.

Source inspection also identifies an existing limitation: DataTable/OrderCard
rendering is driven by parent updates and has no per-row memo boundary. This
change does not add a global clock to those rows. The measured interactions stay
within the 200 ms target, but unrelated-row render isolation for a representative
large queue is not established. Follow-up before large-queue performance work:
record React commit counts, then introduce stable row boundaries where measured.

Dependency audits still report the existing baseline findings: API 34 total
(7 high; production-only 15 total / 6 high), admin 12 total (2 high). No API/admin
dependency or lockfile was changed. Audit gates therefore remain non-green;
these findings were not silently treated as a passed gate or fixed through
unrelated dependency upgrades in this feature.

## Real-clock print-agent proof — 2026-11-30

A separate acceptance run used a future booking, the real Go worker and a local
TCP printer emulator. Before 07:23 Ashgabat there were 69 idle claim polls and no
printer bytes. The first copy arrived at 07:23:00.747; two main copies and one
kitchen copy completed, and the real admin changed from planned to preparing.
No system-clock override or product-code change was used. See
`docs/SCHEDULED_DELIVERY_QA_2026-11-30.md` for exact observations and limitations.
