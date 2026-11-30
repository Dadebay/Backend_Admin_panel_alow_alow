# Login journal verification — 2026-11-29

- API: lint/build and 491 tests passed, including the owner-only automatic OTP
  response, omitted fields for administrators, audit contents, no-store headers,
  expiry, replacement, one-time use, lockout, cancellation and fail-closed reads.
- Admin: lint completed without errors (13 existing Fast Refresh warnings);
  production build and 218 tests passed.
- Four installed-Chrome desktop tests passed against development and production
  preview. They verify six metrics in one row at 1440/1920 widths, single-line
  sidebar labels with ellipsis and full titles, no mobile document overflow,
  automatic owner OTP badges with no reveal buttons or per-row requests,
  expiry without browser-storage persistence, no administrator OTP controls,
  and Ashgabat timestamps/filter conversion on an America/New_York device.
- The journal uses its existing single visible-page query every 15 seconds.
  Its cache has zero retention after detachment and is scoped to user, role,
  filters and visibility. A single timer handles the next displayed-code expiry.
- Initial entry JS: 218.42 kB / 68.46 kB gzip, compared with 218.40 kB /
  68.46 kB before this journal change. This is a local production-build
  measurement, not a production p75 Core Web Vitals claim.
- Existing dependency audit findings remain: API 34 total (15 with development
  dependencies omitted), admin 12. This work adds no dependencies or lockfile
  changes.

Local admin and API health checks returned 200 and remain running as requested.
Historical OTP values cannot be reconstructed; only new, still-active encrypted
challenges can appear in the owner journal.
