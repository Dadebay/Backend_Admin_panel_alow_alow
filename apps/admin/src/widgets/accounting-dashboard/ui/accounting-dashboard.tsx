import { useI18n, presentationLocale } from "@/src/shared/i18n";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { accountingQueryKeys, useAccountingShifts } from "@/src/entities/accounting";
import { useSession } from "@/src/shared/auth";
import { FormFieldError } from "@/src/shared/forms";
import {
  accountingMonthRange,
  accountingMonthSchema,
  accountingRangeSchema,
  type AccountingRangeValues,
} from "../model/accounting-forms";
import { inspectionTime } from "../model/inspection";
import { AccountingInspection } from "./accounting-inspection";
import { AccountingCash } from "./accounting-cash";
import "./inspection.css";

const sections = [
  ["orders", "Заказы"],
  ["shifts", "Выручка за день"],
  ["overview", "Графики"],
] as const;
const dateLabel = (date: string) =>
  new Intl.DateTimeFormat(presentationLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
export function AccountingDashboard() {
  const { translateMessage: i18nText, t } = useI18n();
  const { session } = useSession();
  const canInspect =
    session?.user.role === "ACCOUNTANT" || session?.user.role === "SUPER_ADMIN";
  const [params, setParams] = useSearchParams();
  const [today, setToday] = useState(() =>
    new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10),
  );
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const untilMidnight =
        86_400_000 - ((Date.now() + 5 * 3600000) % 86_400_000);
      timer = setTimeout(() => {
        setToday(new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10));
        schedule();
      }, untilMidnight + 100);
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  const range = {
    fromDate: params.get("fromDate") ?? today,
    toDate: params.get("toDate") ?? today,
  };
  const view = canInspect
    ? sections.some(([key]) => key === params.get("inspection"))
      ? params.get("inspection")!
      : "shifts"
    : "shifts";
  const shiftKey = params.get("shift") ?? "";
  const isSingleDay = range.fromDate === range.toDate;
  const yesterday = new Date(new Date(`${today}T00:00:00Z`).getTime() - 86400000)
    .toISOString()
    .slice(0, 10);
  const shifts = useAccountingShifts(range.fromDate, range.toDate);
  const queryClient = useQueryClient();
  const isRefreshing = useIsFetching({ queryKey: accountingQueryKeys.all }) > 0;
  const monthForm = useForm<{ month: string }>({
    resolver: zodResolver(accountingMonthSchema),
    values: { month: range.fromDate.slice(0, 7) },
  });
  const rangeForm = useForm<AccountingRangeValues>({
    resolver: zodResolver(accountingRangeSchema),
    values: range,
  });
  function setRange(value: AccountingRangeValues, section?: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("fromDate", value.fromDate);
      next.set("toDate", value.toDate);
      if (section) next.set("inspection", section);
      for (const key of [
        "shift",
        "salesShift",
        "salesPage",
        "inspectionPage",
        "order",
        "historyPage",
        "orderNumber",
      ])
        next.delete(key);
      return next;
    });
  }
  function showToday() {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      for (const key of [
        "fromDate",
        "toDate",
        "shift",
        "salesShift",
        "salesPage",
        "inspectionPage",
        "order",
        "historyPage",
        "orderNumber",
      ])
        next.delete(key);
      return next;
    });
  }
  function selectSection(section: string) {
    if (section === "overview" && !params.has("fromDate")) {
      setRange(accountingMonthRange(today.slice(0, 7)), section);
      return;
    }
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("inspection", section);
      for (const key of ["inspectionPage", "order", "historyPage"])
        next.delete(key);
      return next;
    });
  }
  return (
    <section
      className={`admin-section accounting-dashboard${view === "shifts" ? " accounting-dashboard--cash" : ""}`}
      data-testid="accounting-dashboard"
    >
      <header className="accounting-page-head">
        <div className="accounting-page-title">
          <h1>{view === "shifts" ? t("cash.title") : i18nText("Бухгалтерия")}</h1>
          {view === "shifts" && <p>{t("cash.foodOnly")}</p>}
        </div>
        <div
          className="accounting-actions"
          role="group"
          aria-label={i18nText("Период отчёта")}
          data-testid="accounting-period"
        >
          <div className="accounting-presets" role="group">
            <button
              data-testid="accounting-today"
              type="button"
              aria-pressed={isSingleDay && range.fromDate === today}
              onClick={showToday}
            >
              {i18nText("Сегодня")}</button>
            <button
              data-testid="accounting-yesterday"
              type="button"
              aria-pressed={isSingleDay && range.fromDate === yesterday}
              onClick={() => setRange({ fromDate: yesterday, toDate: yesterday })}
            >
              {i18nText("Вчера")}</button>
          </div>
          <form
            className="accounting-month-picker"
            data-testid="accounting-month-form"
            onSubmit={monthForm.handleSubmit(({ month }) =>
              setRange(
                accountingMonthRange(month),
                canInspect ? "overview" : "shifts",
              ),
            )}
          >
            <label>
              <span className="accounting-field-label visually-hidden">{i18nText("Месяц")}</span>
              <input
                type="month"
                data-testid="accounting-month"
                {...monthForm.register("month")}
              />
              <FormFieldError
                message={i18nText(monthForm.formState.errors.month?.message)}
              />
            </label>
            <button
              type="submit"
              className="secondary-button"
              data-testid="accounting-month-apply"
            >
              {view === "shifts" ? t("cash.showMonth") : i18nText("Отчёт за месяц")}</button>
          </form>
          <details className="accounting-custom-period">
            <summary data-testid="accounting-custom-period">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <rect x="3" y="4.5" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M3 8.5h14M7 3v3M13 3v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>{i18nText("Другие даты")}</span>
            </summary>
            <form
              className="accounting-range"
              data-testid="accounting-range-form"
              onSubmit={rangeForm.handleSubmit((value) => setRange(value))}
            >
              <label>
                {i18nText("С даты")}<input
                  type="date"
                  data-testid="accounting-from"
                  {...rangeForm.register("fromDate")}
                />
                <FormFieldError
                  message={i18nText(rangeForm.formState.errors.fromDate?.message)}
                />
              </label>
              <label>
                {i18nText("По дату")}<input
                  type="date"
                  data-testid="accounting-to"
                  {...rangeForm.register("toDate")}
                />
                <FormFieldError
                  message={i18nText(rangeForm.formState.errors.toDate?.message)}
                />
              </label>
              <button
                type="submit"
                className="primary-button"
                data-testid="accounting-range-apply"
              >
                {i18nText("Показать")}</button>
            </form>
          </details>
          <button
            type="button"
            className="accounting-refresh"
            data-testid="cash-refresh"
            disabled={isRefreshing}
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: accountingQueryKeys.all })
            }
          >
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M16 6v4h-4M4 14v-4h4M5 6a6 6 0 0 1 10-1l1 2M4 13l1 2a6 6 0 0 0 10-1"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{t("cash.refresh")}</span>
          </button>
          {canInspect && view !== "shifts" && (
            <label className="accounting-shift-filter">
              <span className="accounting-field-label visually-hidden">{i18nText("Период проверки")}</span>
              <select
                data-testid="inspection-shift"
                value={shiftKey}
                onChange={(event) => {
                  const value = event.target.value;
                  setParams((previous) => {
                    const next = new URLSearchParams(previous);
                    if (value) next.set("shift", value);
                    else next.delete("shift");
                    next.delete("inspectionPage");
                    next.delete("order");
                    return next;
                  });
                }}
              >
                <option value="">
                  {i18nText("Весь выбранный период:")}{range.fromDate} — {range.toDate}
                </option>
                {[...(shifts.data ?? [])].reverse().map((shift) => (
                  <option key={shift.shiftKey} value={shift.shiftKey}>
                    {shift.shiftKey.slice(0, 10)} · {inspectionTime(shift.periodStart)} —{" "}
                    {inspectionTime(shift.periodEnd)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </header>
      <p
        className="accounting-period-summary accounting-period-summary-hidden"
        data-testid="accounting-period-summary"
      >
        <strong>
          {range.fromDate === range.toDate
            ? dateLabel(range.fromDate)
            : `${dateLabel(range.fromDate)} — ${dateLabel(range.toDate)}`}
        </strong>
        <span>{i18nText("Время Ашхабада")}</span>
      </p>
      {canInspect && (
        <nav
          className="accounting-workspace-nav"
          aria-label={i18nText("Разделы бухгалтерии")}
        >
          {sections.filter(([key]) => key !== "orders").map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-current={view === key ? "page" : undefined}
              className={view === key ? "is-active" : ""}
              data-testid={`inspection-tab-${key}`}
              onClick={() => selectSection(key)}
            >
              {key === "shifts" ? t("cash.title") : i18nText(label)}
            </button>
          ))}
        </nav>
      )}
      {view === "shifts" ? (
        <AccountingCash fromDate={range.fromDate} toDate={range.toDate}/>
      ) : (
        <AccountingInspection
          fromDate={range.fromDate}
          toDate={range.toDate}
          shifts={shifts.data ?? []}
          shiftsError={shifts.error}
          onRetryShifts={() => void shifts.refetch()}
        />
      )}
    </section>
  );
}
