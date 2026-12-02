import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  activePreset,
  ashgabatToday,
  changePercent,
  dayCount,
  previousPeriod,
  rankDrinks,
  periodFromParams,
  presetRange,
  validatePeriod,
} from "../src/widgets/drink-sales-report/model/drink-sales-period.ts";
import { drinkSalesSearch } from "../src/entities/drink-sales/model/drink-sales-search.ts";
import { navigationForRole } from "../src/widgets/admin-dashboard/model/admin-navigation.ts";
import { drinkSalesRu, drinkSalesTk, drinkSalesTr } from "../src/shared/i18n/messages/drink-sales.ts";

test("Ashgabat calendar day rolls over at 19:00 UTC", () => {
  assert.equal(ashgabatToday(Date.parse("2026-12-01T18:59:59Z")), "2026-12-01");
  assert.equal(ashgabatToday(Date.parse("2026-12-01T19:00:00Z")), "2026-12-02");
});

test("presets cover today, yesterday, 7 days and the current month", () => {
  const today = "2026-12-05";
  assert.deepEqual(presetRange("today", today), { fromDate: today, toDate: today });
  assert.deepEqual(presetRange("yesterday", today), { fromDate: "2026-12-04", toDate: "2026-12-04" });
  assert.deepEqual(presetRange("week", today), { fromDate: "2026-11-29", toDate: today });
  assert.deepEqual(presetRange("month", today), { fromDate: "2026-12-01", toDate: today });
  assert.deepEqual(presetRange("prevMonth", today), { fromDate: "2026-11-01", toDate: "2026-11-30" });
  assert.deepEqual(presetRange("prevMonth", "2026-01-15"), { fromDate: "2025-12-01", toDate: "2025-12-31" });
  for (const preset of ["today", "yesterday", "week", "month", "prevMonth"]) {
    const range = presetRange(preset, today);
    assert.equal(activePreset({ ...range, fromTime: "", toTime: "" }, today), preset === "today" ? "today" : preset);
  }
  assert.equal(activePreset({ fromDate: today, toDate: today, fromTime: "10:00", toTime: "" }, today), null);
});

test("period comes from the URL and defaults to today", () => {
  assert.deepEqual(periodFromParams(new URLSearchParams(), "2026-12-05"), {
    fromDate: "2026-12-05", toDate: "2026-12-05", fromTime: "", toTime: "",
  });
  assert.equal(periodFromParams(new URLSearchParams("fromDate=2026-12-01"), "2026-12-05").toDate, "2026-12-01");
});

test("period validation mirrors the API limits", () => {
  const base = { fromDate: "2026-12-01", toDate: "2026-12-01", fromTime: "", toTime: "" };
  assert.equal(validatePeriod(base), null);
  assert.equal(validatePeriod({ ...base, toDate: "2026-11-30" }) !== null, true);
  assert.equal(validatePeriod({ ...base, fromDate: "2025-01-01", toDate: "2026-12-01" }) !== null, true);
  assert.equal(validatePeriod({ ...base, fromTime: "12:00", toTime: "11:00" }) !== null, true);
  assert.equal(validatePeriod({ ...base, fromTime: "25:00" }) !== null, true);
  assert.equal(validatePeriod({ ...base, fromDate: "2026-02-31" }) !== null, true);
});

test("request search carries the optional time window", () => {
  assert.equal(drinkSalesSearch({ fromDate: "2026-12-01", toDate: "2026-12-02" }), "fromDate=2026-12-01&toDate=2026-12-02");
  assert.equal(
    drinkSalesSearch({ fromDate: "2026-12-01", toDate: "2026-12-01", fromTime: "10:00", toTime: "22:00" }),
    "fromDate=2026-12-01&toDate=2026-12-01&fromTime=10%3A00&toTime=22%3A00",
  );
});

test("operators, admins and super admins see the entry; others do not", () => {
  for (const role of ["OPERATOR", "ADMIN", "SUPER_ADMIN"])
    assert.equal(navigationForRole(role).some(({ id }) => id === "drink-sales"), true, role);
  for (const role of ["COOK", "ACCOUNTANT", "COURIER"])
    assert.equal(navigationForRole(role).some(({ id }) => id === "drink-sales"), false, role);
  assert.equal(navigationForRole("OPERATOR", ["ORDERS"]).some(({ id }) => id === "drink-sales"), false);
  assert.equal(navigationForRole("OPERATOR", ["DRINK_SALES"]).some(({ id }) => id === "drink-sales"), true);
});

test("Turkmen and Turkish dictionaries cover every Russian key", () => {
  assert.deepEqual(Object.keys(drinkSalesTk).sort(), Object.keys(drinkSalesRu).sort());
  assert.deepEqual(Object.keys(drinkSalesTr).sort(), Object.keys(drinkSalesRu).sort());
});

test("page is routed, hits the drink-sales endpoint and the sidebar does not hide it", async () => {
  const [app, query, dashboard] = await Promise.all([
    readFile(new URL("../src/app/ui/app.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/entities/drink-sales/api/drink-sales-queries.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/widgets/admin-dashboard/ui/admin-dashboard.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(app, /"drink-sales": lazy/);
  assert.match(query, /\/accounting\/drink-sales\?/);
  assert.doesNotMatch(dashboard, /item\.id !== "drink-sales"/);
});

test("previous period is the equal span right before, and absent with a time window", () => {
  const week = { fromDate: "2026-11-26", toDate: "2026-12-02", fromTime: "", toTime: "" };
  assert.equal(dayCount(week), 7);
  assert.deepEqual(previousPeriod(week), { fromDate: "2026-11-19", toDate: "2026-11-25", fromTime: "", toTime: "" });
  assert.equal(previousPeriod({ ...week, fromTime: "10:00" }), null);
  assert.equal(changePercent(15, 10), 50);
  assert.equal(changePercent(5, 10), -50);
  assert.equal(changePercent(5, 0), null);
});

test("drinks are ranked, shared and searchable", () => {
  const rows = [
    { productId: "a", name: "Çaý", categoryName: "Gyzgyn", quantity: 3, amount: 30 },
    { productId: "b", name: "Kola", categoryName: "Sowuk", quantity: 3, amount: 45 },
    { productId: "c", name: "Suw", categoryName: "Sowuk", quantity: 4, amount: 20 },
  ];
  const byQty = rankDrinks(rows, "quantity", "");
  assert.deepEqual(byQty.map((r) => r.name), ["Suw", "Kola", "Çaý"]);
  assert.equal(Math.round(byQty.reduce((sum, r) => sum + r.share, 0)), 100);
  assert.deepEqual(rankDrinks(rows, "amount", "").map((r) => r.name), ["Kola", "Çaý", "Suw"]);
  assert.deepEqual(rankDrinks(rows, "quantity", " kol ").map((r) => r.name), ["Kola"]);
  assert.deepEqual(rankDrinks(rows, "quantity", "gyzgyn").map((r) => r.rank), [3]);
});
