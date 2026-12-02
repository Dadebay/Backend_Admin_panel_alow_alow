# Durable customer analytics

Accepted 2026-11-29. Customer interactions are collected by the Flutter customer
app and stored in the existing PostgreSQL database. Firebase analytics remains
secondary; it is not the durable business reporting source.

## What is recorded

| Event | Trigger / required event fields |
| --- | --- |
| `APP_OPEN` | App startup or foreground resume |
| `SCREEN_VIEW` | Screen entry / tab selection; `screen` stable key |
| `CAFE_VIEW` | Explicit cafe selection; `cafeId` |
| `CATEGORY_VIEW` | Category filter or category screen; `categoryId` |
| `PRODUCT_TAP` | Product card or product banner target opened; `productId` |
| `PRODUCT_VIEW` | Dish detail entry; `productId` |
| `SEARCH` | Nonempty search after 700ms idle; `searchQuery`, optional `resultCount` |
| `CART_ADD` / `CART_REMOVE` | Successful cart mutation; `productId`, changed `quantity`, optional `variantId` |
| `CART_VIEW` | Cart tab selected |
| `CART_CLEAR` | Customer clears a nonempty basket; successful checkout clearing is excluded |
| `CHECKOUT_START` | Checkout entry |
| `CHECKOUT_ERROR` | Submit failure; bounded `errorCode` (`NETWORK`, `VALIDATION`, `UNAVAILABLE`, `UNKNOWN`) |
| `FAVORITE_ADD` / `FAVORITE_REMOVE` | Successful favorite change; `productId` |
| `BANNER_TAP` | Actionable banner tapped; `bannerId` |
| `NOTIFICATION_OPEN` | Remote notification opened |

Each event retains its original UUID, installation/session UUIDs, schema version,
platform, app build, locale, occurrence time and server receipt time. Signed-in
observations receive the current server-verified account ID and role. Product,
variant, category and cafe names/relationships are resolved and snapshotted by
the server on receipt. Their IDs deliberately have no catalog foreign keys,
so catalog deletion cannot erase accepted interaction history. An unknown or
inconsistent catalog reference is rejected, not silently mapped to another item.
Names on late offline events reflect receipt-time catalog metadata.

Order creation/status, ordered lines/variants, discounts, delivery fees, delivery
location, cancellation history, ratings and cash remain in their existing
backend records. No client event can claim a successful order, mutate an order,
or write authoritative financial totals. Reports use actual orders automatically,
including historical orders; these counts need no mobile telemetry.

No automatic expiry/delete job is added for accepted PostgreSQL events. Keep the
full database in the normal backup/restore process and monitor its growth.
Two-year analysis can be requested directly (maximum one query: 1096 days).
Taps before installation of the instrumented app cannot be reconstructed.

## Mobile transport

The implementation lives in the customer repository
`A7-TAGAM-food-delivery/lib/core/services/backend_analytics.dart`, behind the
existing `AnalyticsService`. It reuses the existing `ApiClient`; no second API
client or analytics provider is introduced.

- Installation is an app-generated random UUID in preferences, unrelated to the
  existing push registration token or Firebase ID. Reinstall/cleared app data
  creates a different installation. Installations are not a count of people.
- Sessions rotate after 30 minutes without a recorded interaction; foreground
  resumes also record `APP_OPEN`. Session keys include installation ID in reports.
- Hive stores unsent events before sending. Background passes run every 30s,
  at startup/resume and on backgrounding, with at most four 50-event batches per
  pass. UI actions do not wait for network delivery.
- Event UUIDs survive HTTP retries and app restarts. The server deduplicates by
  `(installationId,eventId)`, including concurrent/repeated sends. First write
  wins; a guest event is never rewritten as a signed-in event.
- Each queued event snapshots its account partition. Guest observations always
  use the public endpoint. A signed-in observation waits for the same account;
  it is never reassigned to a different login or sent as anonymous on logout.
  The HTTP interceptor rechecks the expected account before attaching a bearer,
  including network retries. Analytics 401 does not refresh or clear login.
- Local storage is bounded to 5,000 pending events and 30 days. Overflow evicts
  oldest pending events. Permanent per-event 400 failures (for example a removed
  catalog reference) are isolated and discarded, without dropping other valid
  events. A local dropped-events counter is available for debugging. Offline
  loss, reinstall and disk failure therefore prevent claims of perfect coverage.
- 401, 404 (backend not yet released), network and 5xx failures retain the queue.
  A non-200 response is never treated as an acknowledgement.
- Passwords, OTPs, tokens, exact device GPS, order notes, address form text,
  arbitrary properties, raw exception messages and hardware identifiers are not
  accepted in telemetry. Only the explicit menu search text is recorded (100
  characters maximum). Search terms are trimmed/space-normalized/lowercased.

## Ingestion API

Paths below are relative to `/api/v1`.

`POST /analytics/guest-events` is public and always stores `userId=null`, even
when a bearer header happens to be present. Anonymous events are unverified
client observations. `POST /analytics/events` requires a valid active user JWT;
all current roles may report their personal customer-app activity. The client
cannot submit `userId`, role, receipt time, names, order IDs or prices.

```json
{
  "schemaVersion": 1,
  "installationId": "f76fdc36-5c98-4b73-9a61-3f11274cc891",
  "platform": "ANDROID",
  "appVersion": "2.0.1+21",
  "locale": "ru",
  "events": [{
    "eventId": "0a3dd2f5-9c74-4c72-88e8-8e64f0a00471",
    "sessionId": "55d086e9-cb43-43ed-927a-cb187a5945c7",
    "type": "PRODUCT_TAP",
    "productId": "<catalog-product-uuid>",
    "occurredAt": "<current-UTC-ISO8601-time>"
  }]
}
```

Schema version 1, 1–50 unique event IDs per request, explicit UTC/offset
timestamps, up to 30 days late and 5 minutes ahead. Unknown properties, malformed
UUIDs, invalid enum values, required event-field omissions and mismatched
references return 400. New events commit atomically per batch. Duplicates are
acknowledged before business/reference validation; the accepted first payload
and identity are immutable. Acknowledgement is HTTP 200:

```json
{"acceptedEventIds":["0a3dd2f5-9c74-4c72-88e8-8e64f0a00471"],"inserted":1,"duplicates":0}
```

## Owner reports and future admin UI

All read endpoints require `SUPER_ADMIN` at both controller and service layers.
Other roles and expanded admin page grants do not grant access. The admin exposes the owner-only `/analytics` workspace with overview, product,
location and event-history tabs. Its navigation item is not an assignable page
grant. All other roles are rejected before mounting report queries. URL filters,
server pagination and the existing three interface languages are supported.
See ADMIN_ANALYTICS_QA.md for browser and real-API verification.

| GET endpoint | Result |
| --- | --- |
| `/analytics/overview` | Events, installations, signed-in users, distinct sessions, event-stage/session counts, screens, searches, app versions/languages, actual orders/cancellations, food/delivery amounts, sparse daily series and weekday/hour demand |
| `/analytics/products?sort=taps` | Product tap/view/cart/favorite counts with actual distinct orders, units and line amount; sort also supports `views`, `orders`, `quantity` |
| `/analytics/locations` | Actual orders/customers and food/delivery amounts grouped by snapshotted welayat/district and 0.01-degree map cell (roughly 1 km); coordinates are cell centers, missing coordinates remain null |
| `/analytics/events` | Raw append-only event timeline, for later analysis or export; filters by `userId`, `installationId`, `productId`, `type` |

All accept inclusive `fromDate` / `toDate` in `YYYY-MM-DD` using Asia/Ashgabat
calendar days. Default: last 30 calendar days including today; reversed/invalid
or >1096-day ranges return 400. SQL aggregates stay in PostgreSQL; application
memory never loads the complete event/order history.

`source=CUSTOMER_APP` is the default order cohort; `source=STAFF_PHONE` selects
assisted orders. Source affects order metrics only. Client engagement reports
include anonymous and `CUSTOMER` observations, excluding staff-role telemetry.
The raw owner timeline can inspect all roles. Guest observations cannot be
retroactively identified reliably. Anonymous events and all client-observed
stages remain unverified and are not audited transaction facts.

Cancelled orders are excluded from product/location demand and ordered amounts,
while overview shows them explicitly. Multiple variants/lines of a product in
one order count as one order, with all units summed. Food amounts are after
order discounts, delivery is separate; product `orderedLineAmount` is before
order-level discounts. These are creation-cohort order amounts, not cash
received, and reflect current persisted order state/explicit administrator edits.
Existing accounting APIs remain the cash reporting authority. Stage session
counts are independent counts, not a claimed attributed purchase-conversion
rate. Full retention/cohort models can be built from raw events and orders later.

Products/locations use `page` (default 1), `limit` (default 25, maximum 100) and
return `items`, `page`, `hasMore`. Events use `limit` (default 50, max 100) and
`cursor=<previous-nextCursor>`; order is server receipt time plus server event
ID. Continue until `nextCursor=null`, keeping the same date/filter parameters.
Late offline events can change earlier occurrence-date reports.

## Registered app users and activity — 2026-12-02

The owner requested these metrics in the existing analytics tab bar:
`/analytics?tab=users`. The tab hides historical order-source/date controls
because its counts describe the current snapshot, not an order date cohort.
`GET /api/v1/analytics/users` requires SUPER_ADMIN; service authorization is also
enforced. Other roles cannot gain access through a page grant.

Response fields: `asOf`, `timeZone`, `todayStart`, `last7DaysStart`,
`last30DaysStart`, `totals`, and `platforms`. Totals and each platform row expose
`registered`, `activeToday`, `active7Days`, `active30Days`. Platform rows are
always ANDROID, IOS and UNKNOWN, including zero rows; their sum equals totals.
No phone, account ID, installation ID or token is returned.

- Registered: non-deleted CUSTOMER accounts with `lastLoginAt` present. Guests,
  staff and assisted-only accounts are excluded. Disabled accounts remain
  registered but cannot contribute to active counts.
- Platform: one latest known mobile platform per account, from customer mobile
  events, push registration or verified OTP metadata. Devices and repeated
  events never multiply people. On a timestamp tie, mobile events take priority,
  then push registration, then OTP metadata. Missing data remains UNKNOWN.
- Active: latest observed login/mobile event/push registration in the period.
  Future observations do not make a user active or change their platform yet.
  Today and the last 7/30 calendar days use Asia/Ashgabat, including today.
  This is observed usage, not a promise that the customer is online now.
- Existing Flutter startup/resume APP_OPEN events, interaction batches and
  device/login metadata already supply these signals. No new mobile permission,
  endpoint heartbeat, schema migration or permission grant is required. Older
  installed versions may lack activity/platform data. Store download statistics
  and anonymous installations are separate concepts and are not fabricated.

The aggregate SQL reuses indexed per-user latest-event/device lookups and one
verified-login projection. The API returns one compact snapshot. The existing
analytics entity owns its generated response type and single TanStack query,
scoped by user, with AbortSignal, 15-second stale time, 30-second visible-only
polling, focus recovery and the shared analytics refresh button. Other tabs do
not poll this resource. At the owner's request the RU/TK/TR panel shows only
headings, counts, platform rows and the server's as-of time; explanatory
subtitles and paragraphs are omitted. Counting and coverage definitions remain
available through metric/row tooltips and this document.

Proof: `apps/api/test/analytics-users.e2e.spec.ts` exercises the real NestJS API
and PostgreSQL, including all-role denial, account/device deduplication,
calendar boundaries, excluded/deactivated accounts, future signals and actual
APP_OPEN ingestion/retry. `apps/admin/tests/browser/app-users.spec.ts` covers
the tab, shared refresh, errors/zero counts, role gating and responsive layout.

## Rollout and verification

Apply additive migration `20261129100000_customer_analytics` before the API
release, then distribute the instrumented mobile build. No secret, service,
host, port, external provider or runtime environment setting is added. OpenAPI
and shared TypeScript types are generated with `npm run api:client`.

E2E coverage exercises all role denials, identity injection, inactive users,
validation, atomic batches, concurrent retry deduplication, immutable snapshots,
all event types, local date boundaries, two-year reporting, cancelled/phone
orders, duplicate product lines and raw cursor export. Flutter tests cover disk
reopen, retries, expiry, queue bounds, account changes (including the HTTP
interceptor), acknowledgement loss and concurrent flushes. Mock/demo mode does
not send backend analytics.

Production status — 2026-11-30: the analytics migration and backend are live in
API revision `619d184`. The existing production admin is retained by request;
its new analytics workspace remains local. See
`BACKEND_PRODUCTION_RELEASE_2026-11-30.md` for verification and recovery evidence.
