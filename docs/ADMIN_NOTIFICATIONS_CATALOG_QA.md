# Admin notifications and catalog QA — 2026-11-29

The notification page now has a native composer dialog, audience cards, a live
preview and responsive history cards. UI labels support RU/TK/TR. Backend
campaign creation, retry authorization and delivery semantics are unchanged.
The gift table aligns its image/name at the start of the first column; gift
names and descriptions remain server-owned content. The ordering-hours tab
and editor are temporarily absent for every role, including SUPER_ADMIN.
Existing schedules and backend ordering checks remain unchanged.

## Verification

- `npm --prefix apps/admin run lint`: no errors; 13 existing Fast Refresh warnings.
- `npm --prefix apps/admin test`: production build and 221 tests passed.
- Production preview with installed Chrome: eight browser cases passed across
  1440×900 desktop and 390×844 mobile in
  `apps/admin/tests/browser/notifications-gifts.spec.ts`.
- Dependency audit still reports 12 existing vulnerabilities (10 moderate,
  two high). This UI change adds no dependencies or lockfile changes.

The browser cases intercept the API; they never send real broadcasts. They
exercise the generated campaign contract, default/guest audiences, live
preview, Escape/focus restoration, preserved drafts across language switches,
409 feedback, pending controls, keyboard submission and reuse of the same
idempotency key after failure. Successful creation refreshes campaign history.
Customer metrics are distinct from unknown topic delivery counts. Pagination
uses the URL, including browser Back, and refresh makes one list request.

Gift cases cover ADMIN and SUPER_ADMIN, TK/TR labels, RU switching, edit
labels and preservation of server names. Image inset from the first cell's
content edge is under 2 px at both widths, replacing the previous right
alignment. No horizontal document overflow occurs. Locale changes make zero
additional gift-list requests; typing a notification makes zero additional
history requests. The ordering-hours tab/form are absent and no editor
request is made.

## Production bundle observation

The current shared worktree emits a 218.47 KB raw / 68.49 KB gzip entry script.
Notifications and gifts remain lazy route/widget code; the notification CSS
is 13.49 KB raw / 2.69 KB gzip and gift CSS is 0.55 KB raw / 0.29 KB gzip.
These are local build measurements, not production p75 Web Vitals. Other
concurrent work is present, so entry-size changes cannot be attributed to
this UI change alone.

To repeat the browser checks when the standard preview port is available:

```bash
ADMIN_QA_CHANNEL=chrome ADMIN_QA_PRODUCTION=1 npm --prefix apps/admin run test:playwright -- tests/browser/notifications-gifts.spec.ts --project=chromium-desktop --project=chromium-mobile --workers=1
```

QA used an isolated preview port because another chat owned the standard
preview. All processes started for this verification were stopped; the user's
existing development server was left running.
