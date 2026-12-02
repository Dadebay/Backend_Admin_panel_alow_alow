import { z } from "zod";

export type UsersPreset = "month" | "sixMonths" | "year" | "twoYears";

const MONTHS: Record<UsersPreset, number> = {
  month: 1,
  sixMonths: 6,
  year: 12,
  twoYears: 24,
};

/** Calendar day in Asia/Ashgabat (UTC+5, no DST). */
export function ashgabatToday(now = Date.now()) {
  return new Date(now + 5 * 3_600_000).toISOString().slice(0, 10);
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

export function usersPresetStart(preset: UsersPreset, today: string) {
  return monthsBack(today, MONTHS[preset]);
}

export function activePreset(fromDate: string, today: string): UsersPreset | null {
  for (const preset of Object.keys(MONTHS) as UsersPreset[])
    if (usersPresetStart(preset, today) === fromDate) return preset;
  return null;
}

export function isValidFromDate(value: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed)) return false;
  return new Date(parsed).toISOString().slice(0, 10) === value && value <= today;
}

export function appUsersPeriodSchema(today: string) {
  return z.object({ fromDate: z.string() }).refine(
    ({ fromDate }) => isValidFromDate(fromDate, today),
    { path: ["fromDate"], message: "analytics.invalidRange" },
  );
}
