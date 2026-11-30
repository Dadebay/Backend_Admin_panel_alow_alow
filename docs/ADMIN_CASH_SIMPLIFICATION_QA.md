# Daily cash simplification and notification reuse

Date: 2026-11-29.

## Accepted behavior

- `/accounting?inspection=shifts` starts with collected, submitted, confirmed
  and outstanding food amounts, followed by daily cash rows. Delivery remains
  excluded. Explanations, sales, product rankings and packet history open on
  request. Nonzero cash discrepancies remain visible before opening details.
- Handover opens a focused amount/note dialog. Its default is the API's
  available amount, which can differ from the whole day's food amount when
  historical packets already contain some settlements. Packet discrepancy is
  calculated against that packet's expected amount. Existing historical
  packets remain visible and confirmable under the existing permissions.
- A stale handover (`409`) refreshes accounting queries, retains the draft and
  asks the user to close and reopen against the refreshed day.
- Completed notification cards offer a new send using the saved title, body,
  audience and internal link. The form requires its normal Send action and
  creates a new campaign with a fresh idempotency key. Existing failed-delivery
  retry remains a separate action. Pending/sending campaigns cannot be reused.
- The warehouse/recipes sidebar entry is temporarily hidden for all roles.
  Its authorized route, functions, alerts and backend behavior remain intact.

## Verification

Production build and 223 admin tests passed. Admin lint completed with zero
errors and 13 pre-existing warnings. Dependency audit still reports the
existing 12 findings (10 moderate, 2 high); no dependencies were changed.

The following Playwright suites passed together in desktop and mobile Chrome:

```sh
ADMIN_QA_CHANNEL=chrome ADMIN_QA_PRODUCTION=1 \
npm --prefix apps/admin run test:playwright -- \
  --config=playwright.cash-qa.config.ts \
  tests/browser/accounting-cash.spec.ts \
  tests/browser/accounting-inspection.spec.ts \
  tests/browser/notifications-gifts.spec.ts \
  --project=chromium-desktop --project=chromium-mobile --workers=1
```

The temporary config uses the repository Playwright config and a dedicated
production preview on `127.0.0.1:4178`, with output in
`/tmp/alowalow-cash-qa-results`. It is removed after QA. All financial and
notification writes in these browser cases are intercepted fixtures; no real
cash packet or broadcast is created by this verification.

Coverage includes:

- Four summary amounts, compact day actions, on-demand sales/report sections,
  visible aggregate and per-packet discrepancies, and hidden warehouse entry.
- ADMIN handover, ACCOUNTANT current and historical confirmation, forbidden
  report/sales actions remaining absent, pending duplicate prevention and
  conflict refresh with retained draft.
- RU/TK/TR switching, narrow-screen controls, order inspection and preserved
  history, charts and drill-down links.
- Notification copy/review/send with the original audience/link, original
  history retained, empty composer after success, draft retry and pagination.
- Gift translations/alignment and existing accounting inspection regressions.

Desktop and mobile screenshots were inspected. A mobile tab-label overlap
found during that review was fixed with two columns and wrapping labels; the
suite also checks that button content fits its width.

## Performance observations

- Parent and cash panel share one initial `/accounting/days` request.
- Default cash view sends zero `/accounting/sales` requests; opening Sales
  mounts its lazy component and sends one request. Closing unmounts it.
- Opening report details reuses the existing report cache; changing language
  and typing in the handover dialog send no financial reads.
- A successful handover refreshes the visible days once. A conflict uses the
  same centralized accounting query invalidation.
- Production initial entry: 218.56 kB raw / 68.53 kB gzip. Accounting CSS is
  route-split (31.01 kB raw / 5.82 kB gzip). No dependency was added. The
  worktree was shared with another active task, so this is a build snapshot,
  not an isolated attribution of bundle-size changes.

These local request counts and layout checks do not measure field p75 Web
Vitals. Production LCP/INP/CLS targets still require real-device telemetry.
