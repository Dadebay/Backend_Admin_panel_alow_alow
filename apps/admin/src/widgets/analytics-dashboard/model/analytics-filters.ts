import { z } from "zod";

const calendarDate = z.iso.date();
export const analyticsRangeSchema = z
  .object({
    fromDate: calendarDate,
    toDate: calendarDate,
    source: z.enum(["CUSTOMER_APP", "STAFF_PHONE"]),
  })
  .refine(
    ({ fromDate, toDate }) => {
      const days =
        (Date.parse(`${toDate}T00:00:00Z`) -
          Date.parse(`${fromDate}T00:00:00Z`)) /
          86400000 +
        1;
      return days >= 1 && days <= 1096;
    },
    { path: ["toDate"] },
  );
export type AnalyticsRangeValues = z.infer<typeof analyticsRangeSchema>;

export const analyticsEventTypes = [
  "APP_OPEN",
  "SCREEN_VIEW",
  "CAFE_VIEW",
  "CATEGORY_VIEW",
  "PRODUCT_TAP",
  "PRODUCT_VIEW",
  "SEARCH",
  "CART_ADD",
  "CART_REMOVE",
  "CART_VIEW",
  "CART_CLEAR",
  "CHECKOUT_START",
  "CHECKOUT_ERROR",
  "FAVORITE_ADD",
  "FAVORITE_REMOVE",
  "BANNER_TAP",
  "NOTIFICATION_OPEN",
] as const;
export const analyticsEventFilterSchema = z.object({
  userId: z.union([z.literal(""), z.uuid()]),
  installationId: z.union([z.literal(""), z.uuid()]),
  productId: z.union([z.literal(""), z.uuid()]),
  type: z
    .string()
    .refine(
      (value) =>
        value === "" || analyticsEventTypes.some((type) => type === value),
    ),
});
export type AnalyticsEventFilterValues = z.infer<
  typeof analyticsEventFilterSchema
>;

export const analyticsTabs = [
  "overview",
  "users",
  "products",
  "locations",
  "events",
] as const;
export const analyticsSorts = ["taps", "views", "orders", "quantity"] as const;
export function analyticsPreset(
  days: number,
  now = new Date(),
): AnalyticsRangeValues {
  const toDate = new Date(now.getTime() + 5 * 3600000)
    .toISOString()
    .slice(0, 10);
  const fromDate = new Date(
    Date.parse(`${toDate}T00:00:00Z`) - (days - 1) * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  return { fromDate, toDate, source: "CUSTOMER_APP" };
}

export function analyticsPage(value: string | null) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 1;
}

/** Sparse server days are filled for the plot; actual totals stay server-owned. */
export function analyticsTrend<
  T extends { date: string; orders: number; events: number },
>(daily: T[], fromDate: string, toDate: string) {
  const byDate = new Map(daily.map((day) => [day.date, day]));
  const start = Date.parse(`${fromDate}T00:00:00Z`),
    end = Date.parse(`${toDate}T00:00:00Z`);
  const monthly = (end - start) / 86400000 > 90;
  const buckets = new Map<
    string,
    { date: string; orders: number; events: number }
  >();
  for (let date = start; date <= end; date += 86400000) {
    const day = new Date(date).toISOString().slice(0, 10),
      key = monthly ? day.slice(0, 7) : day;
    const bucket = buckets.get(key) ?? { date: key, orders: 0, events: 0 };
    bucket.orders += byDate.get(day)?.orders ?? 0;
    bucket.events += byDate.get(day)?.events ?? 0;
    buckets.set(key, bucket);
  }
  return { monthly, rows: [...buckets.values()] };
}
