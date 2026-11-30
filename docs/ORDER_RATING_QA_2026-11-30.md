# Customer five-star rating verification — 2026-11-30

The ordinary backend delivery/rating path stores a real rating. The inspected
Flutter source could nevertheless display a saved rating after a rejected or
failed request. Local fixes now pass a Flutter-widget → real NestJS HTTP →
PostgreSQL → fresh-provider reload proof. These changes have not been deployed
or installed on the customer's phone.

## Confirmed defects and local changes

- `A7-TAGAM-food-delivery/lib/core/data/order_repository.dart`: Dio accepts
  4xx responses, but rating never checked the status. It now requires a 2xx
  response containing a valid rating for the requested order. A retry receiving
  409 clears the pre-rating order cache and reads the existing rating; it never
  replaces it. Confirmed writes evict stale order GETs. Logs contain no bodies.
- `lib/modules/orders/order_provider.dart`: previously marked the order rated
  before sending, retained stars after failures, and could lose them when a
  concurrent tracking refresh replaced the object. Pending sends are now
  guarded per order; only the server-confirmed score updates the current order.
  A late poll/history response cannot erase that immutable confirmed rating.
  Tracking resolves the order's current position after awaiting HTTP, preventing
  a reordered history from overwriting a different order with the rated one.
- `lib/modules/orders/widgets/order_rating_row.dart` and
  `lib/core/localization/app_strings.dart`: show pending progress, prevent
  repeat taps, catch failures, display Russian/Turkmen retry guidance, and show
  the existing thank-you state only after confirmation.
- `apps/api/src/orders/orders.service.ts`: the delivery/ownership read was
  outside the rating transaction. A deterministic PostgreSQL-lock regression
  reproduced a 201 rating after a concurrent cancellation committed. Reading
  eligibility with `SELECT ... FOR UPDATE` inside the rating/audit transaction
  fixes this: the same test now gets 409 with no rating or rating audit.

The first Flutter regression run failed seven cases against the original
source. The backend concurrency case also failed before its fix. No schema,
endpoint, role, score range, duplicate/update policy or generated contract was
changed.

## Real API and database proof

`apps/api/test/order-ratings.e2e.spec.ts` starts the real AppModule, global
validation and authorization guards. Only `alofood_test` and Redis DB 15 are
permitted. All data is synthetic; the normal local snapshot is not mutated.

1. Personal order creation → admin packing → courier assignment → assigned
   courier pickup → `DELIVERED`, all through HTTP.
2. Customer `POST /orders/:id/rating` with score 5 → 201. A separate Prisma read
   confirms the PostgreSQL `Rating` row and exactly one `order.rated` audit.
3. Detail and history GETs contain the persisted five-star rating/comment.
   Identical retries and attempts to change it return 409 without replacement.
4. Guests, other owners, forbidden staff roles, missing/invalid IDs,
   undelivered/cancelled statuses, malformed scores, comments over 1000
   characters and unknown fields are rejected. Valid scores 1–5 and the three
   delivered/accounting statuses are covered. Simultaneous submissions commit
   one rating and one audit.
5. The opt-in Flutter proof uses real ApiClient/Dio/Hive, OrderRepository,
   OrderProvider and the same OrderRatingRow used in detail/tracking screens.
   It creates a synthetic order, performs the real delivery workflow, observes
   `onTheWay → delivered` through `refreshTracking`, taps the fifth star,
   receives 201, displays thank-you, discards/recreates the provider and reloads
   five stars from both history and detail. The parent backend test then checks
   that order's persisted score 5 and exactly one rating audit independently.

Reproduce from the backend repository, with local PostgreSQL/Redis/MinIO running
and the sibling Flutter repository available:

```bash
RATING_FLUTTER_QA_ENABLED=1 npm --prefix apps/api run test:quick -- test/order-ratings.e2e.spec.ts
```

The runner uses an ephemeral loopback HTTP port and temporary mode-600 test
credentials, deletes its fixture and closes the API afterward. The Flutter
proof is skipped by default in ordinary suites; it never uses device-stored
credentials or a production URL.

## Verification and limits

- Focused backend proof including real Flutter/HTTP/PostgreSQL: 6 passed.
- Flutter regression/widget cases: 16 passed. Full Flutter suite: 60 passed,
  one opt-in live test skipped; that live test passed separately above.
- Backend full suite: 517 passed, two opt-in tests skipped, 54 suites passed.
  Coverage: statements 92.56%, branches 82.08%, functions/lines 93.66%.
- Backend lint/build and targeted Flutter analysis passed. Full and
  production-only backend dependency audits each report zero vulnerabilities.

The first full backend run exposed a collision between this new test's phone
fixtures and an existing distance-tier suite; the new fixtures were moved to
an unused range. It also encountered an existing delivery-fee test's transient
`socket hang up`; the complete second coverage run passed with that file
unchanged.

The inspected status parser maps `DELIVERED`, `CASH_RETURNED` and `RECONCILED`
to customer-visible delivered. Detail and tracking screens show the shared
rating widget for that state and poll every 15 seconds; history re-fetches on
load/pull-to-refresh. There is no independent client-side rating persistence.

This is an actual Flutter widget-runner/HTTP/database proof, not a physical
Android/iOS, full-screen navigation or production-account test. No phone
session was reset, no build installed, no production order/rating mutated and
no release made. Production API remains the previously documented `619d184`
release; its admin remains `c55c6c6`. The task-start Docker containers were
stopped; only PostgreSQL, Redis and MinIO were temporarily restarted for tests
and are restored to stopped state without deleting volumes at handoff.
