# Admin language verification — 2026-11-29

The admin uses Russian, Turkmen and Turkish catalogs. The extended source
catalogs cover more than 2,000 UI and known public error messages. Catalog
names, addresses, notes, identifiers and API enum values remain data.

## Verification

- `npm --prefix apps/admin test`: production build and 212 tests passed.
- `npm --prefix apps/admin run lint`: no errors; 13 Fast Refresh export warnings.
- `tests/browser/i18n.spec.ts`: three Chromium desktop tests passed against both
  development and the production preview. The local run used installed Chrome
  because the pinned Playwright Chromium executable was unavailable.
- Order headings, filters, status options, table headers, empty states,
  catalog, staff and delivery settings contain no Russian UI text when
  Turkmen/Turkish is selected. The language selector retains native language
  names, including «Русский».
- Language switches preserve the search draft, persist across reload and send
  no additional orders request. Provider changes do not recreate the query
  client or remount open forms.
- Dictionary tests enforce matching keys and placeholders, localize validation
  and API messages, preserve business strings, and reject untranslated JSX.
- Map marker HTML keeps its original role and automation IDs; only its
  accessible label is translated.

## Local production measurements

The entry JavaScript was 216.94 kB / 68.07 kB gzip before this work and
218.40 kB / 68.46 kB gzip after it. The final workspace also includes concurrent
analytics-screen changes, so this is a combined workspace measurement.
The extended Turkmen and Turkish catalogs are separate lazy chunks of
approximately 55.6 kB and 55.5 kB gzip. Only the selected language is requested;
subsequent switches reuse loaded catalogs. These desktop smoke measurements do
not establish production p75 Core Web Vitals.

The required dependency audit reported 12 existing findings (10 moderate,
2 high). No dependency versions or lockfiles were changed by localization.

## Turkmen copy review

The follow-up review covered all 2,203 source messages, the keyed core labels,
and the analytics, catalog and notification dictionaries. More than 1,500
source translations were corrected. The terminology and review boundaries are
recorded in `docs/ADMIN_TURKMEN_COPY.md`.

The seven focused i18n tests pass, including semantic regressions for available
couriers, cash handoffs, receipt printers, stock write-offs and maximum gift
counts. Complete parameterized map sentences avoid Russian word order. The
three Chromium language tests pass against the development server: orders,
catalog, staff and delivery settings, retained search drafts, reload persistence
and no additional order reads on a language switch.

Final verification after the concurrent notification-screen work completed:

- Production build and all 221 frontend tests pass.
- All three Chromium language tests also pass against the production preview.
  They now check the localized browser-tab title in all three languages.
- The real local login screen was visually inspected with Turkmen selected.
- Lint reports no errors and the same 13 Fast Refresh warnings. The dependency
  audit still reports 12 existing findings (10 moderate, 2 high).
- Vite reports 218.47 kB / 68.48 kB gzip for the entry JavaScript, compared with
  the earlier combined-workspace measurement of 218.40 kB / 68.46 kB gzip.
  The extended Turkmen catalog remains a separate lazy chunk (194.54 kB /
  55.38 kB gzip). Copy changes add no queries or polling; the production browser
  check confirms zero additional order requests on a language switch. These
  measurements include concurrent catalog/notification work and are not field
  p75 Core Web Vitals.
