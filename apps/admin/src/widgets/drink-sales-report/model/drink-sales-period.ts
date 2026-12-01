export type DrinkSalesPreset = "today" | "yesterday" | "week" | "month";

export type DrinkSalesPeriod = {
  fromDate: string;
  toDate: string;
  fromTime: string;
  toTime: string;
};

const ASHGABAT_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Calendar day in Asia/Ashgabat (UTC+5, no DST). */
export function ashgabatToday(now = Date.now()) {
  return new Date(now + ASHGABAT_OFFSET_MS).toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function presetRange(preset: DrinkSalesPreset, today: string) {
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
  }
}

/** Preset whose dates (and no time window) match the period, if any. */
export function activePreset(
  period: DrinkSalesPeriod,
  today: string,
): DrinkSalesPreset | null {
  if (period.fromTime || period.toTime) return null;
  for (const preset of ["today", "yesterday", "week", "month"] as const) {
    const range = presetRange(preset, today);
    if (range.fromDate === period.fromDate && range.toDate === period.toDate)
      return preset;
  }
  return null;
}

function isRealDate(value: string) {
  if (!DATE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/** Returns an error message key, or null when the period can be requested. */
export function validatePeriod(period: DrinkSalesPeriod) {
  if (!isRealDate(period.fromDate) || !isRealDate(period.toDate))
    return "drinkSales.invalidRange";
  if (period.fromTime && !TIME.test(period.fromTime)) return "drinkSales.invalidRange";
  if (period.toTime && !TIME.test(period.toTime)) return "drinkSales.invalidRange";
  const start = Date.parse(`${period.fromDate}T${period.fromTime || "00:00"}:00Z`);
  const end = period.toTime
    ? Date.parse(`${period.toDate}T${period.toTime}:00Z`)
    : Date.parse(`${period.toDate}T00:00:00Z`) + DAY_MS;
  if (end <= start || end - start > 366 * DAY_MS) return "drinkSales.invalidRange";
  return null;
}

export function periodFromParams(params: URLSearchParams, today: string): DrinkSalesPeriod {
  return {
    fromDate: params.get("fromDate") ?? today,
    toDate: params.get("toDate") ?? params.get("fromDate") ?? today,
    fromTime: params.get("fromTime") ?? "",
    toTime: params.get("toTime") ?? "",
  };
}
