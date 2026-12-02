# Item-level receipt delivery evidence

Implemented 2026-12-01; deployed with the owner's authorization on 2026-12-02
in release `20a931e`. See `RECEIPT_PRODUCTION_RELEASE_2026-12-02.md` for the
deployment evidence and retained production-data checks. This is delivery of
bytes to a printer, never confirmation that paper physically came out.

`POST /api/v1/receipt-agent/tasks/:id/outcome` keeps its existing agent bearer
token, station header and claim-token checks. It additionally accepts optional
`reportedAt` (ISO timestamp), `copies` and `items` using the print-agent handoff:

```json
{
  "claimToken": "<current lease UUID>",
  "outcome": "RETRY",
  "reportedAt": "2026-12-01T17:05:12Z",
  "copies": [
    { "index": 0, "copyType": "MAIN", "printerIp": "192.168.10.10", "printerPort": 9100, "status": "SENT" },
    { "index": 1, "copyType": "KITCHEN", "printerIp": "192.168.10.11", "printerPort": 9100, "status": "FAILED" }
  ],
  "items": [
    {
      "itemId": "<OrderItem UUID>",
      "printed": true,
      "copies": [
        { "copyIndex": 0, "copyType": "MAIN", "status": "SENT" },
        { "copyIndex": 1, "copyType": "KITCHEN", "status": "FAILED" }
      ]
    }
  ]
}
```

Nested objects are validated with the existing strict whitelist. Arrays have a
maximum of 200 entries; copy indices are 0–199. Statuses are `SENT`, `FAILED`,
`UNCERTAIN`, `NOT_ATTEMPTED`, and `SKIPPED_ON_MAIN`. `printed` is only an agent
hint: the server computes it from valid `SENT` copy evidence.

Both `copies[].groupKey` and `items[].copies[].groupKey` are optional strings
of at most 80 characters, accepted for the updated agent. They are opaque plan
labels; they do not replace the copy-index/item-membership checks or change
stored send evidence. Old agents may omit them.

Copy indices match the frozen plan: optional main job first, then kitchen jobs
in their stored order. An item copy must belong to that exact job and to the
task's order. Gifts, unknown/foreign IDs and unrelated copy indices cannot mark
an order item. Cancellation tasks never update item evidence.

Separate-category jobs may share one printer endpoint and must remain separate
jobs in the agent. `NONE` lines do not enter kitchen jobs (unless an explicit
dish-level printer override selected GROUPED when the order was created); they
still appear on the main receipt. An all-NONE order with a main printer has an
empty kitchen `jobs` array and a populated `mainJob`.

`jobs[].groupKey` currently identifies a category as `category:<id>`; it is not
a category name. No `jobs[].categoryName` is currently supplied. A category-name
header would need a separate agreed display field and corresponding agent
support; clients must not treat the UUID as a display name.

The additive migration adds nullable `OrderItem.receiptPrint` JSONB. Evidence is
merged in the same transaction as the task outcome and audit. It is compacted
per item and copy type (`MAIN` / `KITCHEN`); once a type is `SENT`, later failures
or journal replay cannot downgrade it or change its first send time. Partial
`RETRY`, `UNCERTAIN` and `FAILED` outcomes are stored too. Matching outcome
replays are idempotent, including retries, while a replaced claim token cannot
write. The frozen task plan and order version remain unchanged.

Order list/detail responses expose:

```json
{
  "receiptPrint": {
    "printed": true,
    "printedAt": "2026-12-01T17:05:12.000Z",
    "copies": [
      { "copyType": "MAIN", "status": "SENT" },
      { "copyType": "KITCHEN", "status": "FAILED" }
    ]
  }
}
```

No report means `null`, including old orders and old agents. Older APIs may
omit the response field. Main-only, kitchen-only and skipped-on-main results
remain valid. Existing task status alone never fabricates an item tick.

Admin order details and kanban product lines show a green send tick, yellow
partial tick, orange uncertain mark, red failed mark or neutral waiting mark.
Descriptions are accessible in Russian, Turkmen and Turkish, identify copy
types, warn that paper output is unconfirmed, and format time in Asia/Ashgabat.
The detail summary counts lines with at least one sent copy. The opened detail
shares one order query, refreshed every 30 seconds only while visible, alongside
the existing board polling. There are no requests per product.

Rollout: apply the additive migration, deploy API/contract/admin together, then
use the agent version that sends item reports. No backfill, reprint or rewrite
of old snapshots is performed. Rolling back application code can leave the
nullable column in place without deleting evidence.

Automated proof: `receipt-item-results.spec.ts`,
`receipt-item-results.e2e.spec.ts`, and `item-receipt-status.test.mjs`.
Physical paper/printer cable verification requires the actual printer setup;
HTTP tests simulate agent outcomes and do not claim physical confirmation.
