const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ashgabat",
  calendar: "gregory",
  numberingSystem: "latn",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function parts(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
}

export function formatAshgabatDateTime(value: string) {
  const date = parts(value);
  return date
    ? `${date.day}.${date.month}.${date.year}, ${date.hour}:${date.minute}`
    : "—";
}

export function ashgabatDateTimeInput(value?: string) {
  const date = value ? parts(value) : null;
  return date
    ? `${date.year}-${date.month}-${date.day}T${date.hour}:${date.minute}`
    : "";
}

export function ashgabatInputToIso(value: string) {
  if (!value) return undefined;
  const date = new Date(`${value}+05:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
