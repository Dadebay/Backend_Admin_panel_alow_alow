import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { useDrinkSales } from "@/src/entities/drink-sales";
import { presentationLocale, useI18n, type MessageKey } from "@/src/shared/i18n";
import {
  activePreset,
  ashgabatToday,
  periodFromParams,
  presetRange,
  validatePeriod,
  type DrinkSalesPeriod,
  type DrinkSalesPreset,
} from "../model/drink-sales-period";
import "./drink-sales-report.css";

const PRESETS: { id: DrinkSalesPreset; key: MessageKey }[] = [
  { id: "today", key: "drinkSales.today" },
  { id: "yesterday", key: "drinkSales.yesterday" },
  { id: "week", key: "drinkSales.week" },
  { id: "month", key: "drinkSales.month" },
];

const money = (value: number) =>
  `${new Intl.NumberFormat(presentationLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)} TMT`;
const count = (value: number) =>
  new Intl.NumberFormat(presentationLocale()).format(value);
const shortDay = (date: string) =>
  new Intl.DateTimeFormat(presentationLocale(), {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

export function DrinkSalesReport() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [today, setToday] = useState(() => ashgabatToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(ashgabatToday()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const period = periodFromParams(params, today);
  const invalid = validatePeriod(period);
  const [draft, setDraft] = useState<DrinkSalesPeriod>(period);
  const [customOpen, setCustomOpen] = useState(false);

  function apply(next: DrinkSalesPeriod) {
    setParams(() => {
      const search = new URLSearchParams({
        fromDate: next.fromDate,
        toDate: next.toDate,
      });
      if (next.fromTime) search.set("fromTime", next.fromTime);
      if (next.toTime) search.set("toTime", next.toTime);
      return search;
    });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!validatePeriod(draft)) {
      apply(draft);
      setCustomOpen(false);
    }
  }

  const report = useDrinkSales(
    {
      fromDate: period.fromDate,
      toDate: period.toDate,
      fromTime: period.fromTime || undefined,
      toTime: period.toTime || undefined,
    },
    !invalid,
  );
  const preset = activePreset(period, today);
  const draftError = validatePeriod(draft);
  const data = report.data;
  const maxDay = Math.max(1, ...(data?.days.map((day) => day.quantity) ?? []));
  const timeLabel =
    period.fromTime || period.toTime
      ? ` · ${period.fromTime || "00:00"}–${period.toTime || "24:00"}`
      : "";

  return (
    <section className="admin-section drink-sales" data-testid="drink-sales-report">
      <header className="drink-sales-head">
        <div className="drink-sales-title">
          <h1>{t("drinkSales.title")}</h1>
          <p>{t("drinkSales.subtitle")}</p>
        </div>
        <div
          className="drink-sales-actions"
          role="group"
          aria-label={t("drinkSales.period")}
          data-testid="drink-sales-period"
        >
          <div className="drink-sales-presets">
            {PRESETS.map(({ id, key }) => (
              <button
                key={id}
                type="button"
                data-testid={`drink-sales-preset-${id}`}
                aria-pressed={preset === id}
                onClick={() => apply({ ...presetRange(id, today), fromTime: "", toTime: "" })}
              >
                {t(key)}
              </button>
            ))}
          </div>
          <details
            className="drink-sales-custom"
            open={customOpen}
            onToggle={(event) => {
              const open = event.currentTarget.open;
              if (open && !customOpen) setDraft(period);
              setCustomOpen(open);
            }}
          >
            <summary data-testid="drink-sales-custom-toggle" aria-pressed={preset === null}>
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <rect x="3" y="4.5" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M3 8.5h14M7 3v3M13 3v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>{t("drinkSales.custom")}</span>
            </summary>
            <form className="drink-sales-form" onSubmit={submit} data-testid="drink-sales-form">
              <label>
                <span>{t("drinkSales.from")}</span>
                <input
                  type="date"
                  required
                  value={draft.fromDate}
                  onChange={(event) => setDraft({ ...draft, fromDate: event.target.value })}
                />
              </label>
              <label>
                <span>{t("drinkSales.to")}</span>
                <input
                  type="date"
                  required
                  value={draft.toDate}
                  onChange={(event) => setDraft({ ...draft, toDate: event.target.value })}
                />
              </label>
              <label>
                <span>{t("drinkSales.fromTime")}</span>
                <input
                  type="time"
                  value={draft.fromTime}
                  onChange={(event) => setDraft({ ...draft, fromTime: event.target.value })}
                />
              </label>
              <label>
                <span>{t("drinkSales.toTime")}</span>
                <input
                  type="time"
                  value={draft.toTime}
                  onChange={(event) => setDraft({ ...draft, toTime: event.target.value })}
                />
              </label>
              <button className="primary-button" type="submit" disabled={Boolean(draftError)} data-testid="drink-sales-apply">
                {t("drinkSales.apply")}
              </button>
              {draftError && <p className="drink-sales-form-error" role="alert">{t(draftError as MessageKey)}</p>}
            </form>
          </details>
        </div>
      </header>

      <p className="drink-sales-scope" data-testid="drink-sales-scope">
        {shortDay(period.fromDate)}
        {period.fromDate !== period.toDate && ` – ${shortDay(period.toDate)}`}
        {timeLabel} · {t("drinkSales.timeZone")}
      </p>

      {invalid ? (
        <div className="async-state error" role="alert">{t("drinkSales.invalidRange")}</div>
      ) : report.isPending ? (
        <div className="async-state" role="status">{t("shell.sectionLoading")}</div>
      ) : report.error || !data ? (
        <div className="async-state error" role="alert" data-testid="drink-sales-error">
          <p>{t("drinkSales.loadError")}</p>
          <button type="button" className="secondary-button" onClick={() => void report.refetch()}>
            {t("drinkSales.retry")}
          </button>
        </div>
      ) : (
        <>
          <div className="drink-sales-kpis" data-testid="drink-sales-kpis">
            <article>
              <span>{t("drinkSales.kpiQuantity")}</span>
              <strong data-testid="drink-sales-quantity">{count(data.totals.quantity)}</strong>
              <small>{t("drinkSales.unit")}</small>
            </article>
            <article>
              <span>{t("drinkSales.kpiAmount")}</span>
              <strong data-testid="drink-sales-amount">{money(data.totals.amount)}</strong>
              <small>{t("drinkSales.amountNote")}</small>
            </article>
            <article>
              <span>{t("drinkSales.kpiOrders")}</span>
              <strong>{count(data.totals.orders)}</strong>
              <small>{t("drinkSales.ordersNote")}</small>
            </article>
          </div>

          {data.products.length === 0 ? (
            <div className="async-state" data-testid="drink-sales-empty">
              <p>{t("drinkSales.empty")}</p>
              <small>{t("drinkSales.emptyHint")}</small>
            </div>
          ) : (
            <div className="drink-sales-grid">
              <section className="table-card drink-sales-table" aria-labelledby="drink-sales-table-title">
                <h2 id="drink-sales-table-title">{t("drinkSales.byDrink")}</h2>
                <div className="drink-sales-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{t("drinkSales.colName")}</th>
                        <th scope="col" className="num">{t("drinkSales.colQuantity")}</th>
                        <th scope="col" className="num">{t("drinkSales.colAmount")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.products.map((product) => (
                        <tr key={product.productId} data-testid="drink-sales-row">
                          <th scope="row">
                            <strong>{product.name}</strong>
                            <small>{product.categoryName}</small>
                          </th>
                          <td className="num">{count(product.quantity)}</td>
                          <td className="num">{money(product.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">{t("drinkSales.total")}</th>
                        <td className="num">{count(data.totals.quantity)}</td>
                        <td className="num">{money(data.totals.amount)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              {data.days.length > 1 && (
                <section className="table-card drink-sales-days" aria-labelledby="drink-sales-days-title" data-testid="drink-sales-days">
                  <h2 id="drink-sales-days-title">{t("drinkSales.byDay")}</h2>
                  <ol className="drink-sales-bars">
                    {data.days.map((day) => (
                      <li key={day.date} title={`${shortDay(day.date)}: ${count(day.quantity)} · ${money(day.amount)}`}>
                        <span className="drink-sales-bar-date">{shortDay(day.date)}</span>
                        <span className="drink-sales-bar-track">
                          <span style={{ width: `${(day.quantity / maxDay) * 100}%` }} />
                        </span>
                        <b>{count(day.quantity)}</b>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
