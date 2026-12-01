# Receipt print agent contract

Audience: developers of the external receipt-printing application (the Go
`apps/print-agent` EXE, or any replacement that talks to the API directly).
This document is intended to be sufficient on its own. Last updated 2026-12-01
(adds per-category receipt modes, plan field `groupKey`).

Background reading (not required): [RECEIPT_QUEUE.md](RECEIPT_QUEUE.md).

## TL;DR — what changed, what the agent must do

| Item | Answer |
| --- | --- |
| New plan field | Optional `groupKey` (string) on **kitchen** jobs in `plan.jobs[]`. |
| Does the agent have to change? | **No**, if it already prints `plan.jobs[]` as one paper receipt **per array entry** and parses JSON leniently (ignores unknown fields). The bundled Go agent's direct-API worker does exactly that. |
| What is new in practice? | Several entries of `plan.jobs[]` may now have the **same** `printerIp`/`printerPort`/`transport`. They are intentionally different receipts. Never merge, dedupe or reorder them by endpoint. |
| Strict decoders | The browser→local-agent `POST /print` endpoint of the Go agent rejects unknown fields. The admin web app strips `groupKey` before calling it. If you write your own strict decoder, add `groupKey?: string` to the job type. |
| Idempotency | Journal/fingerprint **per job index** (or include `groupKey`), not per printer endpoint. |
| Nothing printed for a category | A category set to "do not print" produces no job at all, so a plan can legitimately have `jobs: []` with a main receipt only. |

## Transport and lifecycle

The agent pulls work from the API; the API never calls the agent.

Authentication: `Authorization: Bearer <RECEIPT_AGENT_API_TOKEN>` and
`X-Receipt-Agent-Id: <station UUID v4>` (persistent, stored in the agent's
journal directory). Base path `/api/v1/receipt-agent`.

| Call | Purpose |
| --- | --- |
| `POST /tasks/claim` | Atomically claim at most one eligible task. Returns `{ "task": null }` when idle. Poll about every 3 s. |
| `POST /tasks/:id/heartbeat` `{ claimToken }` | Renew the 180 s lease (send every ~30 s while printing). |
| `POST /tasks/:id/outcome` `{ claimToken, outcome, errorCode? }` | Report the result. |

Claim response (`task`):

```json
{
  "id": "task-uuid",
  "orderId": "order-uuid",
  "orderNumber": 412,
  "documentType": "ORDER",
  "status": "PROCESSING",
  "attempts": 1,
  "dispatchId": "uuid — idempotency identity of this task, stable across retries",
  "claimToken": "random lease token",
  "stationId": "your station uuid",
  "leaseExpiresAt": "2026-12-01T10:00:00.000Z",
  "plan": { "...": "see below" }
}
```

### Task statuses

| Status | Meaning |
| --- | --- |
| `PENDING` | Waiting (possibly for `nextAttemptAt`, e.g. delayed kitchen tickets). |
| `PROCESSING` | Claimed; lease active. |
| `DELIVERED` | Agent reported every copy of this task as sent over the transport. (This is *not* proof that paper came out: audit metadata says `paperConfirmed: false`.) |
| `FAILED` | Definitively not printed (e.g. `INVALID_PLAN`, `NO_PRINTERS`); needs staff action. |
| `UNCERTAIN` | Some copy may or may not have printed (partial write, unknown HTTP result, lost journal). Automatic retries stop; staff inspect the paper and reprint deliberately. |
| `CANCELLED` | Removed by the API/staff (order cancelled/edited/superseded). Never claimable. |

### Outcomes the agent reports

| `outcome` | When | Effect |
| --- | --- | --- |
| `DELIVERED` | **All** copies of the task were sent. | Task `DELIVERED`. |
| `RETRY` | Nothing was definitively sent / printer unreachable (`errorCode`: `AGENT_UNAVAILABLE`, `PRINTER_UNAVAILABLE`, `NO_PRINTERS`, `JOURNAL_UNAVAILABLE`). | Back to `PENDING` with exponential backoff (max 60 s). |
| `UNCERTAIN` | Any copy may have been partially/unknowingly sent (`DELIVERY_UNCERTAIN`). | Task `UNCERTAIN`; no automatic retry. |
| `FAILED` | Plan unusable (`INVALID_PLAN`). | Task `FAILED`. |

Rules: a task is bound to the first station that claims it. If a lease expires
the same station re-claims it; the agent must replay from its local journal
(copies already marked sent are **not** printed again). Never report
`DELIVERED` unless every copy in the task was sent.

## The plan

```ts
type Plan = {
  orderId: string;
  orderNumber: number;
  documentType: "ORDER" | "CANCELLATION";
  cancellationReason: string | null;      // only for CANCELLATION
  metadata: { createdAt; businessPhone; branchName; customerName; customerPhone;
              address; addressDetails; customerNote } | null;
  summary: { subtotal; discount; deliveryFee; total; deliveryAreaName };
  mainJob: Job | null;       // the cash-register receipt (all dishes + gifts)
  mainCopies: 1;             // always 1 inside a task: extra main copies are separate tasks
  jobs: Job[];               // kitchen receipts — print ONE receipt per entry
  unassignedItems: Item[];   // dishes without any kitchen route (print as a warning block on the main receipt)
};
type Job = {
  printerIp: string; printerPort: number;
  transport: "RAW_TCP" | "JSPEED_HTTP";
  groupKey?: string;         // NEW, kitchen jobs of SEPARATE categories only
  items: { id: string; name: string; quantity: number; unitPrice: number }[];
};
```

Printing a task = print `mainJob` (if not null) as `MAIN`, then each entry of
`jobs` as `KITCHEN`, in array order. The bundled agent does this in
`directReceiptPlan.printRequest` (`apps/print-agent/direct_api.go`). Keep a
~1.5 s pause between consecutive RAW_TCP writes to the same IP:port (printers
drop back-to-back jobs); that already applies to main + kitchen on one device.

### How kitchen receipts are formed

For every order line the API snapshots, at order time, the printer route and
the category receipt mode (`OrderItem.receiptPrinter*`, `receiptMode`,
`receiptGroupKey`). Admin changes to categories never alter existing orders'
plans (frozen payloads are never rewritten).

Resolution per dish:

1. **Dish override wins.** If the dish (product) has its own printer, it prints
   there as an ordinary **GROUPED** line — the category's mode (`SEPARATE` or
   `NONE`) is ignored for that dish. (A dish-level printer is an explicit,
   more specific instruction; `NONE` on a category with one special dish still
   prints that dish.)
2. Otherwise the category's printer applies and the category's
   `receiptMode` decides grouping:

| Category `receiptMode` | Admin label (RU) | Kitchen output |
| --- | --- | --- |
| `GROUPED` (default) | С остальными | All GROUPED lines resolving to the same endpoint share **one** job — the pre-existing behaviour. No `groupKey`. |
| `SEPARATE` | Отдельным чеком | All lines of that category (same endpoint) form their **own** job with `groupKey = "category:<categoryId>"`, even when other categories use the same printer. |
| `NONE` | Не печатать | **No** kitchen job and **not** listed in `unassignedItems`. The dishes still appear on the main receipt (`mainJob.items`). |

A `SEPARATE` category without a usable printer behaves like any unrouted dish:
its lines go to `unassignedItems`.

Job ordering: sorted by `transport:ip:port[#groupKey]` (deterministic). Delayed
kitchen tickets (preparation-time offsets) are separate tasks, each built with
the same rules.

### Example — categories sharing one printer

Order #412: Garnirler (SEPARATE) ×2, Pizzalar we pideler (SEPARATE) ×1,
Salatlar (GROUPED) and Çorbalar (GROUPED) one each, a cola from a NONE
category, all category printers = Han tagam `192.168.0.86:9100`.

```json
{
  "orderId": "…", "orderNumber": 412, "documentType": "ORDER",
  "cancellationReason": null,
  "summary": { "subtotal": 96, "discount": 0, "deliveryFee": 15, "total": 111, "deliveryAreaName": null },
  "mainJob": {
    "printerIp": "192.168.123.101", "printerPort": 9100, "transport": "RAW_TCP",
    "items": [ "…all 6 dish lines incl. cola…" ]
  },
  "mainCopies": 1,
  "jobs": [
    { "printerIp": "192.168.0.86", "printerPort": 9100, "transport": "RAW_TCP",
      "items": [ { "id": "i3", "name": "Salat", "quantity": 1, "unitPrice": 18 },
                 { "id": "i4", "name": "Çorba", "quantity": 1, "unitPrice": 22 } ] },
    { "printerIp": "192.168.0.86", "printerPort": 9100, "transport": "RAW_TCP",
      "groupKey": "category:6f1c…garnir",
      "items": [ { "id": "i1", "name": "Pilaw garnir", "quantity": 2, "unitPrice": 10 } ] },
    { "printerIp": "192.168.0.86", "printerPort": 9100, "transport": "RAW_TCP",
      "groupKey": "category:a02b…pizza",
      "items": [ { "id": "i2", "name": "Margarita", "quantity": 1, "unitPrice": 30 } ] }
  ],
  "unassignedItems": []
}
```

Result: 1 main receipt + 3 kitchen receipts (grouped, garnir, pizza). Before this
feature the same order yielded one combined kitchen receipt. The cola is on the
main receipt only. (Jobs are ordered by key: the ungrouped job sorts before the
`#category:…` ones.)

## Cancellations, edits and reprints

All of these use the same plan shape; they are separate tasks with their own
`dispatchId`.

* **Full order cancellation** → task `documentType: "CANCELLATION"`, one main
  cancellation receipt plus kitchen cancellation jobs for **portions that were
  actually delivered**, grouped exactly as they were sent — a separate category
  that printed on its own receipt is cancelled on its own receipt (same
  `groupKey`). Never-printed (pending/delayed) dishes produce no cancellation.
  Cancellation tasks are served ahead of waiting ORDER tasks (the kitchen must
  stop work immediately).
* **Admin food edit**: removed/reduced delivered portions → one
  `CANCELLATION` task (`eventKey` `ORDER_EDITED:<id>:VERSION:n:CANCELLATION`)
  listing only the removed portions per original group; increased/new portions
  → a new `ORDER` task containing only the *additional* portions, grouped by the
  current routing rules. Pending (unprinted) tasks are adjusted in place, without paper.
  Edits are refused while a receipt of the order is `PROCESSING` or `UNCERTAIN`.
* **Late acknowledgement after cancellation**: a successful `DELIVERED` outcome
  for an ORDER task of an already cancelled order makes the API queue the
  remaining kitchen cancellation (no main copy).
* **Manual reprint** (staff, admin UI): a new task with a manual event key.
  Dishes keep their original grouping unless staff assign another printer for
  that dish (then it prints as a normal grouped line on the chosen printer).
  Dishes of `NONE` categories are not reported as unrouted unless staff route them.
  It may intentionally duplicate earlier paper.
* Kitchen-history accounting identifies a receipt by `transport:ip:port` **plus
  `groupKey`**. A mode change on a category after an order was placed does not
  affect that order's already-snapshotted lines.

## Idempotency and event keys

* `dispatchId` (UUID) identifies one task. Use it as the root of your journal.
  Within a task, copies are identified by their position in
  `[mainJob?, ...jobs]`. Same `dispatchId` + different payload = conflict.
* Server-side `eventKey`s (unique per task): `ORDER_CREATED:<orderId>`,
  `…:MAIN_COPY:<n>`, `…:DELAY:<minutes>`, `ORDER_CANCELLED:<orderId>`,
  `ORDER_EDITED:<orderId>:VERSION:<n>[:CANCELLATION|:KITCHEN:DELAY:<m>|:MAIN_COPY:<n>]`,
  `MANUAL:<actor>:<key>`. Separate kitchen receipts live inside one task, so
  `groupKey` is **not** part of any event key and no key format changed.
* Fingerprint copies by `(index, printerIp, printerPort, transport, items)`
  (or include `groupKey`), never by endpoint alone — two receipts on the same
  endpoint in one task are distinct on purpose.
* Journal discipline is unchanged: write `started` before the first byte of a
  copy, `sent`/`retryable` after; unfinished `started` ⇒ `UNCERTAIN`.

## Backward/forward compatibility

* Old agents (before this release) that iterate `plan.jobs` still print one
  receipt per entry and ignore `groupKey` (lenient JSON). Only agents with a
  strict decoder on the *plan* need the one-field addition.
* Old plans (already queued/stored) have no `groupKey` and no behaviour change.
* Contract: `ReceiptPrinterJobResponseDto.groupKey?: string` in
  `packages/api-contract` / `apps/api/openapi.json`. Admin catalog API:
  `receiptMode` (`GROUPED | SEPARATE | NONE`) on admin category responses and
  on `POST/PATCH /catalog/categories`; defaults to `GROUPED`.
* Database: migration `20261201100000_category_receipt_mode`
  (`Category.receiptMode`, `OrderItem.receiptMode`, `OrderItem.receiptGroupKey`).
  Existing data is `GROUPED` ⇒ unchanged output.

## Agent checklist

1. Iterate `plan.jobs` and print one receipt per entry (do not group by endpoint).
2. Ignore/accept the optional `groupKey` string on jobs.
3. Accept `jobs: []` together with a non-null `mainJob` (e.g. all dishes in "do not print" categories).
4. Keep the per-endpoint cooldown between consecutive copies, including between two kitchen receipts to one printer.
5. Journal by copy index within `dispatchId`.
6. Report `DELIVERED` only when every copy of the task was sent.
