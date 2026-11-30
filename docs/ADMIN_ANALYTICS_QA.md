# Owner analytics workspace QA — 2026-11-29

## Accepted behavior

- `/analytics` and its sidebar item belong only to the `SUPER_ADMIN` role,
  including when another role receives every assignable admin page.
- Route navigation, the screen component and query hooks all close access to
  other roles. Existing backend controller and service owner checks remain final.
- Four views consume the real analytics APIs: overview, dishes, locations and
  client observation history. No local sample arrays are used in product code.
- Date range, order source, tab, product ranking, page, event UUID filters and
  timeline cursor are URL state. Dates follow Asia/Ashgabat and support up to
  1096 days; Zod validates real calendar dates, ranges and UUID inputs.
- Overview exposes order counts/food/delivery separately from client activity,
  trends, weekday/hour demand, searches, screens, stages, versions and languages.
- Location rows are district plus approximate cell center, with missing
  coordinates retained. Product order counts and quantities exclude cancelled
  orders. Timeline details distinguish guests/accounts and occurrence/receipt
  time. Server-owned names/search text remain unchanged across UI languages.
- Visible tables use TanStack Table with manual filtering/sorting/pagination,
  bounded API pages, backend IDs and responsive phone cards. The activity
  timeline uses the API's forward cursor and an explicit first-page action.
- TanStack Query keys include account, endpoint and full filters. Inactive tabs
  do not fetch; abort signals reach the shared authenticated HTTP client.
  Fresh data is reused for 60 seconds, focus does not refetch, and there is no
  analytics polling loop. Refresh invalidates only the active report resource.
- Russian/Turkmen/Turkish labels reuse the existing locale provider. Switching
  language preserves unsaved form inputs and does not cause API requests.

## Verification

Production build and TypeScript check pass. Admin lint has zero errors and 13
pre-existing Fast Refresh export warnings. All 216 Node checks pass, including
new owner navigation, multi-year calendar validation, UUID validation and sparse
chart bucket checks. No dependency was added or changed by analytics.

18 browser scenarios passed using installed Chrome against the production
bundle at desktop 1440×900 and mobile 390×844:

- Six forbidden roles, even with every page grant: no analytics navigation,
  no report screen and zero analytics requests. A CUSTOMER session becomes the
  existing staff login screen; forbidden staff direct URLs redirect to their
  allowed workspace.
- Owner rankings, server sort/page parameters, location rows, event filters,
  cursor navigation, expandable identifiers, invalid UUID rejection, cache reuse,
  language switching with unsaved input, refresh, source/date URLs and no
  horizontal document overflow.
- Explicit 403/404 feedback, no automatic 4xx retry, manual retry, empty mobile
  telemetry and invalid date URLs.
- Two real API scenarios (desktop/mobile) against the isolated `alofood_test`
  database and Redis DB 15, with no mocked report data. Real authenticated
  event ingestion precedes reads. The fixture has 3 actual orders (2 accepted,
  1 cancelled), 120 TMT food, 3 accepted units, 5 product taps, approximate
  location demand and raw events. A real ADMIN JWT receives HTTP 403.

A later full backend test run from concurrent work removed the shared isolated
QA database during an additional measurement. The fixture was recreated and
both real-API scenarios passed again after the final responsive adjustment.
Never run this fixture alongside the backend suite, which owns/recreates
`alofood_test` during global setup.

Screenshots were inspected in desktop and mobile layouts. Reports isolate their
column sizes/row heights from legacy global order table selectors; mobile tabs
use two columns and chart axis labels stay readable outside the scaled SVG.

## Production bundle and performance evidence

The report screen is loaded with React.lazy. Its JS is approximately 23.4 kB
raw / 6.5 kB gzip; charts use SVG and a bounded 7×24 grid, adding no chart/map
library. The initial eager module closure contains no analytics report UI.

Workspace snapshot comparison (includes concurrent admin translation edits):
entry JS 217.21 → 218.40 kB raw, 68.06 → 68.44 kB gzip. The inspected eager
static closure grew by approximately 37 kB raw / 11 kB gzip; all three language
catalogs contribute. This is recorded as an initial-JavaScript increase rather
than a claim of no regression.

Final local production-build probes against the real API, without CPU/network
throttling (one sample per viewport):

| Viewport | LCP | CLS | Max observed Event Timing duration | Cold product-tab click to data |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 556 ms | 0 | 192 ms | 270 ms |
| Mobile | 512 ms | 0 | 224 ms | 277 ms |

Cold click-to-data includes Playwright action scheduling, forwarded HTTP and
rendering; it is not INP. Event Timing includes input/presentation delay and is
reported separately. The mobile sample exceeds the 200 ms interaction target
by 24 ms. Follow-up: profile the first report-tab interaction on a supported
physical phone and reduce its cold render/style work if the overrun repeats.
These are local lab observations, not a measured production p75 Web Vitals
claim. Production/device measurements remain necessary for the field contract.

The browser spec writes `performance.json` and screenshots under the ignored
admin `test-results/` directory. Cache checks show one request per report/filter
and no second overview request when returning within its freshness window.
No order-row rendering logic or operational query/polling policy was changed.

## Reproduce real API QA

Use an empty **local `alofood_test`** database, Redis DB 15, and local MinIO.
The helper refuses non-loopback services, other database names, nonempty user
fixtures and a session file inside the repository. It never clears data.

1. Build API and apply migrations to the empty isolated database.
2. From `apps/api`, start:

```bash
TEST_DATABASE_URL=postgresql://alofood:alofood@localhost:5432/alofood_test \
TEST_REDIS_URL=redis://localhost:6379/15 \
node scripts/analytics-qa.mjs
```

3. Build the admin; from `apps/admin`, run:

```bash
ANALYTICS_QA_CHANNEL=chrome \
ANALYTICS_QA_SESSION=/tmp/a7-analytics-qa/session.json \
ADMIN_QA_PRODUCTION=1 \
npm exec playwright test -- tests/browser/analytics.spec.ts \
  tests/browser/analytics-real-api.spec.ts \
  --project=chromium-desktop --project=chromium-mobile
```

Omit `ANALYTICS_QA_CHANNEL` when the pinned Playwright Chromium is installed.
The fixture listens on loopback 4017; browser preview uses 4174 and forwards
requests to it. Session tokens stay in a private temporary file, outside Git.
Stop the fixture and remove its session file/test database after QA. Production
rollout and mobile distribution are separate actions, not performed here.

## Existing verification limitation

`npm --prefix apps/admin audit --audit-level=low` reports 12 existing
vulnerabilities (10 moderate, 2 high). Analytics adds no dependencies. Dependency
remediation remains a release gate; no broad package upgrade was mixed into the
concurrent UI work.
