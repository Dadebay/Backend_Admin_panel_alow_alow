# Receipt and reporting production release — 2026-12-02

The owner-authorized release completed at 09:50:06 Asia/Ashgabat (04:50:06 UTC).
Runtime revision: `20a931e2e9425ca6a456e0373f9bac93ec69da19`, from the isolated
`codex/receipt-item-release-20261201` branch pushed to the owner's GitHub fork.

## Delivered behavior

- Receipt plans expose optional nullable `metadata.scheduledDeliveryAt` in UTC.
  The selected delivery hour is display metadata; it never delays printing.
- Agent outcomes accept validated optional copy/item evidence, including
  `groupKey` at both copy levels. Valid SENT evidence is monotonic, partial
  results persist and repeated outcomes are idempotent. Old agents remain
  compatible, with unknown item evidence rather than fabricated ticks.
- Admin order views show item send/partial/uncertain/failed states and refresh
  the open detail through its existing query every 30 seconds while visible.
  A successful socket send does not prove that paper physically came out.
- Category GROUPED/SEPARATE/NONE receipt routing and the drink-sales report are
  included. The report's product/quantity/revenue columns were checked at
  1440px and 834px after fixing their layout.

## Validation before release

- API integration run: 59 files, 554 tests passed, zero skipped. This includes
  the real Flutter-to-NestJS/PostgreSQL test and real native Go-agent/TCP
  emulator/admin-browser proof. Run with
  `npm --prefix apps/api run test:integration`; the runner serializes shared
  `alofood_test`/Redis DB 15 access with the local lock file.
- Admin: 237 tests passed, zero skipped; typecheck, lint and production build
  passed. The existing 13 Fast Refresh lint warnings remain non-blocking.
- API build, lint, generated contract and coverage gates passed. Coverage:
  92.77% statements, 82.22% branches, 94.02% functions, 93.90% lines.
- API/admin development and production dependency audits each reported zero
  vulnerabilities.
- Updated Windows v13 EXE journal compatibility and real physical printers
  were not available locally. The native-agent proof used the existing Mac
  binary and a TCP printer emulator; it does not certify that Windows EXE.

## Deployment and preserved production data

Only a 7,056,910-byte compiled-code delta was transferred. Server-side assembly
used the existing image layers without network access or application builds.
Complete filesystem comparisons matched the tested images: API 39,943 entries,
migration 59,319 and admin 2,192. Image names use
`alowalow-local-{api,migration,admin}:files-sha-20a931e2e9425ca6a456e0373f9bac93ec69da19`.

The fresh server-side PostgreSQL dump
`database-switch-20261202T044945Z.dump` is 10,333,606 bytes and passed an archive
read check. SHA-256:
`64e3bc6e45f417b46e3fc6272e7a19cabbcffd4acbd8c727e4cd2142aa91d58f`.
An earlier pre-switch backup was restored into a separate temporary local
candidate database; the four migrations preserved existing columns across 56
tables except the intended additive DRINK_SALES role grants. The temporary
candidate was then removed. Production was never restored from local data.

Applied migrations:

1. `20261201100000_category_receipt_mode`
2. `20261201120000_drink_sales_report`
3. `20261201120100_drink_sales_default_access`
4. `20261201180000_order_item_receipt_results`

Before and after counts matched: 2,298 users, 1,365 orders and 4,014 order items.
All 22 December order IDs and financial snapshots matched. Migration count
changed from 53 to 57. No seed, synthetic production order, receipt reset or
automatic historical reprint was performed. Product media stayed on the server.
The runtime environment hash and all six supporting container IDs were
unchanged. All eight services were healthy after the switch; public TLS, API
contracts and the tested admin index matched.

Private deployment evidence and the fresh backup remain under
`/opt/alowalow/production/releases/receipt-20261201`. `.release.previous.env`
retains API `e22097cf45a81f84b05600c7f87861e92cce58b3`, migration
`619d184ce7ced635cef77f51c33c78cbec7a8cee`, and admin
`b5a5a4afdc5e6661ee12e41dd4bade5e63f9cdfd`. Retain the additive schema on an
application rollback; never restore a dump over subsequently created orders.
Older API whitelist validation rejects new item-report fields, so agent report
support must be coordinated with rollback or corrected forward.

## Remaining operator/print-agent checks

The owner should flag actual production drink categories using the admin
"Напиток" checkbox. Only local candidate categories were marked during QA;
production flags were not copied from the local database.

Agent obligations: preserve copy indices/order, same-printer separate jobs,
per-copy journal state and partial SENT results; do not retry an uncertain copy
without inspecting paper. Check compatibility using a real pre-upgrade journal
fixture. `groupKey` is opaque; the backend currently supplies no category-name
display field. Format `scheduledDeliveryAt` as one Asia/Ashgabat hour and allow
null/omitted values from old frozen plans. See `RECEIPT_ITEM_DELIVERY.md` for the
complete HTTP contract. Physical printer verification remains an operator test.

## Local admin startup follow-up — 2026-12-02

After Docker was restarted, the API process left running overnight returned
503 when creating an OTP challenge. A fresh client could PING and EVAL against
the configured local Redis DB 1; restarting only the stale local API process
restored authentication. The actual browser login form then returned HTTP 200
for both OTP request and verification, opened the SUPER_ADMIN dashboard and
reported no page errors. No authentication policy or production process was
changed. Local admin/API remain running at the owner's request on 5173/4000.
