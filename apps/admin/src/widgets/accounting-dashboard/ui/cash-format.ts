import { presentationLocale } from "@/src/shared/i18n";
import type { CashHandoff } from "@/src/entities/accounting";

export const cashMoney = (value: number) =>
  new Intl.NumberFormat(presentationLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value) + " TMT";
export const cashDate = (day: string) =>
  new Intl.DateTimeFormat(presentationLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
export function cashPeriod(start: string, end: string) {
  const format = new Intl.DateTimeFormat(presentationLocale(), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Ashgabat",
  });
  return `${format.format(new Date(start))} — ${format.format(new Date(end))}`;
}
export const cashActor = (actor: CashHandoff["submittedBy"]) =>
  [actor.firstName, actor.lastName].filter(Boolean).join(" ") || "—";
