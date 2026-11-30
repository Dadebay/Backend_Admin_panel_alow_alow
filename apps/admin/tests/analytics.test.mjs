import assert from "node:assert/strict";
import test from "node:test";
import {
  analyticsRangeSchema,
  analyticsEventFilterSchema,
  analyticsPreset,
  analyticsTrend,
} from "../src/widgets/analytics-dashboard/model/analytics-filters.ts";
import { navigationForRole } from "../src/widgets/admin-dashboard/model/admin-navigation.ts";

const allPages = [
  "ORDERS",
  "ACCOUNTING",
  "MARKETING",
  "CATALOG",
  "STAFF",
  "LOGIN_ATTEMPTS",
  "MEAL_CONFIG",
  "COURIER_MAP",
  "COURIER_WORKSPACE",
  "BRANCHES",
  "DELIVERY",
  "NOTIFICATIONS",
  "CONTACTS",
  "APP_VERSIONS",
];
test("only owner receives analytics even when every staff page is granted", () => {
  for (const role of [
    "CUSTOMER",
    "OPERATOR",
    "COOK",
    "COURIER",
    "ACCOUNTANT",
    "ADMIN",
  ]) {
    assert.equal(
      navigationForRole(role, allPages).some((item) => item.id === "analytics"),
      false,
      role,
    );
  }
  assert.equal(
    navigationForRole("SUPER_ADMIN", []).find((item) => item.id === "analytics")
      ?.path,
    "/analytics",
  );
});
test("multi-year calendar filters reject impossible or reversed dates and excessive intervals", () => {
  const valid = {
    fromDate: "2025-01-01",
    toDate: "2026-12-31",
    source: "CUSTOMER_APP",
  };
  assert.equal(analyticsRangeSchema.safeParse(valid).success, true);
  for (const input of [
    { ...valid, fromDate: "2026-02-30" },
    { ...valid, fromDate: "2027-01-01" },
    { ...valid, fromDate: "2020-01-01" },
    { ...valid, source: "ANYTHING" },
  ])
    assert.equal(analyticsRangeSchema.safeParse(input).success, false);
  assert.deepEqual(analyticsPreset(7, new Date("2026-11-28T19:00:00Z")), {
    fromDate: "2026-11-23",
    toDate: "2026-11-29",
    source: "CUSTOMER_APP",
  });
});
test("event filters accept UUIDs and reject unbounded identity text", () => {
  const filters = {
    userId: "",
    installationId: "",
    productId: "",
    type: "PRODUCT_TAP",
  };
  assert.equal(analyticsEventFilterSchema.safeParse(filters).success, true);
  assert.equal(
    analyticsEventFilterSchema.safeParse({ ...filters, userId: "phone number" })
      .success,
    false,
  );
  assert.equal(
    analyticsEventFilterSchema.safeParse({ ...filters, type: "UNKNOWN" })
      .success,
    false,
  );
});
test("sparse trend fills zero days and folds long periods into bounded monthly buckets", () => {
  const days = [{ date: "2025-02-02", orders: 3, events: 7 }];
  assert.deepEqual(
    analyticsTrend(days, "2025-02-01", "2025-02-03").rows.map((d) => d.orders),
    [0, 3, 0],
  );
  const long = analyticsTrend(days, "2025-01-01", "2026-12-31");
  assert.equal(long.monthly, true);
  assert.equal(long.rows.length, 24);
  assert.deepEqual(long.rows[1], { date: "2025-02", orders: 3, events: 7 });
});
