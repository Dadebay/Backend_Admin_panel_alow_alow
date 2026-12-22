export type OrderPeriod = "today" | "yesterday" | "date" | "all";

export type OrderDateRange = {
  createdFrom?: string;
  createdTo?: string;
};

function localDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateFromValue(value: string, fallback: Date) {
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

// Half-hour steps as fractional hours: 9.5 is 09:30, 24 is the end of the day.
export const hourOptions = Array.from({ length: 49 }, (_, index) => index / 2);

export function hourLabel(hour: number) {
  const minutes = hour % 1 ? "30" : "00";
  return `${String(Math.floor(hour)).padStart(2, "0")}:${minutes}`;
}

const savedHoursKey = "alowalow.orders.hours.v1";

export function parseSavedHours(raw: string | null): [number, number] {
  try {
    const [start, end] = JSON.parse(raw ?? "") as number[];
    if (hourOptions.includes(start) && hourOptions.includes(end) && start < end)
      return [start, end];
  } catch {
    // Missing or damaged value: show the whole day.
  }
  return [0, 24];
}

export function readSavedHours() {
  try {
    return parseSavedHours(localStorage.getItem(savedHoursKey));
  } catch {
    return parseSavedHours(null);
  }
}

export function saveHours(startHour: number, endHour: number) {
  try {
    localStorage.setItem(savedHoursKey, JSON.stringify([startHour, endHour]));
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

export function todayDateValue(now = new Date()) {
  return localDateValue(now);
}

export function orderPeriodRange({
  period,
  selectedDate,
  startHour,
  endHour,
  now = new Date(),
}: {
  period: OrderPeriod;
  selectedDate: string;
  startHour: number;
  endHour: number;
  now?: Date;
}): OrderDateRange {
  if (period === "all") return {};

  const day =
    period === "date"
      ? dateFromValue(
          selectedDate,
          new Date(now.getFullYear(), now.getMonth(), now.getDate()),
        )
      : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "yesterday") day.setDate(day.getDate() - 1);

  const from = new Date(day);
  const safeStartHour = Math.max(0, Math.min(23.5, startHour));
  const safeEndHour = Math.max(
    safeStartHour + 0.5,
    Math.min(24, endHour),
  );
  from.setHours(0, safeStartHour * 60, 0, 0);
  const to = new Date(day);
  to.setHours(0, safeEndHour * 60, 0, 0);

  return {
    createdFrom: from.toISOString(),
    createdTo: to.toISOString(),
  };
}
