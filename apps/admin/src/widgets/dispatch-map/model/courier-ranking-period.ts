import { z } from "zod";

export type RankingPreset = "today" | "yesterday" | "week" | "month" | "year";

const DAY_MS = 86_400_000;

/** Calendar day in Asia/Ashgabat (UTC+5, no DST). */
export function ashgabatToday(now = Date.now()) {
  return new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function rankingRange(preset: RankingPreset, today: string) {
  switch (preset) {
    case "today":
      return { fromDate: today, toDate: today };
    case "yesterday": {
      const day = shiftDate(today, -1);
      return { fromDate: day, toDate: day };
    }
    case "week":
      return { fromDate: shiftDate(today, -6), toDate: today };
    case "month":
      return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
    case "year":
      return { fromDate: monthsBack(today, 12), toDate: today };
  }
}

/** Same day N calendar months earlier, clamped to the shorter month. */
export function monthsBack(today: string, months: number) {
  const [year, month, day] = today.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

const MAX_DAYS = 3650;

function isRealDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/** Same limits as the API: real dates in order, not in the future, up to 10 years. */
export function isValidRankingRange(fromDate: string, toDate: string, today: string) {
  if (!isRealDate(fromDate) || !isRealDate(toDate)) return false;
  if (fromDate > toDate || toDate > today) return false;
  return (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / DAY_MS < MAX_DAYS;
}

export function courierRankingFormSchema(today: string) {
  return z.object({ fromDate: z.string(), toDate: z.string() }).refine(
    ({ fromDate, toDate }) => isValidRankingRange(fromDate, toDate, today),
    { path: ["toDate"], message: "courierRank.invalidRange" },
  );
}

export type RankedCourier = {
  courierId: string;
  name: string;
  phone: string;
  orders: number;
  deliveryAmount: number;
  foodAmount: number;
  rank: number;
  share: number;
};

export function rankCouriers(
  rows: {
    courierId: string;
    firstName: string | null;
    lastName: string | null;
    phone: string;
    orders: number;
    deliveryAmount: number;
    foodAmount: number;
  }[],
): RankedCourier[] {
  const total = rows.reduce((sum, row) => sum + row.orders, 0);
  return rows.map((row, index) => ({
    courierId: row.courierId,
    name: [row.firstName, row.lastName].filter(Boolean).join(" ") || row.phone,
    phone: row.phone,
    orders: row.orders,
    deliveryAmount: row.deliveryAmount,
    foodAmount: row.foodAmount,
    rank: index + 1,
    share: total > 0 ? (row.orders / total) * 100 : 0,
  }));
}
