import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidRankingRange,
  monthsBack,
  rankCouriers,
  rankingRange,
} from "../src/widgets/dispatch-map/model/courier-ranking-period.ts";

test("ranking presets use Ashgabat calendar days", () => {
  assert.deepEqual(rankingRange("today", "2026-12-05"), { fromDate: "2026-12-05", toDate: "2026-12-05" });
  assert.deepEqual(rankingRange("yesterday", "2026-12-05"), { fromDate: "2026-12-04", toDate: "2026-12-04" });
  assert.deepEqual(rankingRange("week", "2026-12-05"), { fromDate: "2026-11-29", toDate: "2026-12-05" });
  assert.deepEqual(rankingRange("month", "2026-12-05"), { fromDate: "2026-12-01", toDate: "2026-12-05" });
});

test("couriers are numbered in server order with order share and a phone fallback name", () => {
  const rows = rankCouriers([
    { courierId: "a", firstName: "Aman", lastName: null, phone: "+99361", orders: 3, deliveryAmount: 45, foodAmount: 100 },
    { courierId: "b", firstName: null, lastName: null, phone: "+99362", orders: 1, deliveryAmount: 15, foodAmount: 40 },
  ]);
  assert.deepEqual(rows.map((r) => [r.rank, r.name, Math.round(r.share)]), [
    [1, "Aman", 75],
    [2, "+99362", 25],
  ]);
});

test("year preset and custom ranges allow long periods but not invalid ones", () => {
  assert.deepEqual(rankingRange("year", "2026-12-05"), { fromDate: "2025-12-05", toDate: "2026-12-05" });
  assert.equal(monthsBack("2026-03-31", 1), "2026-02-28");
  const today = "2026-12-05";
  assert.equal(isValidRankingRange("2024-01-01", today, today), true);
  assert.equal(isValidRankingRange("2020-01-01", today, today), true);
  assert.equal(isValidRankingRange("2010-01-01", today, today), false);
  assert.equal(isValidRankingRange("2026-12-06", "2026-12-06", today), false);
  assert.equal(isValidRankingRange("2026-12-05", "2026-12-01", today), false);
  assert.equal(isValidRankingRange("2026-02-31", today, today), false);
});
