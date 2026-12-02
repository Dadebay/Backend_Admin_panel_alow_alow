import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useSearchParams } from "react-router";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { useDrinkSales } from "@/src/entities/drink-sales";
import { presentationLocale, useI18n, type MessageKey } from "@/src/shared/i18n";
import {
  activePreset,
  ashgabatToday,
  dayCount,
  drinkSalesPeriodSchema,
  periodFromParams,
  presetRange,
  rankDrinks,
  validatePeriod,
  type DrinkSalesPeriod,
  type DrinkSalesPreset,
  type DrinkSort,
} from "../model/drink-sales-period";
import "./drink-sales-report.css";

const PRESETS: { id: DrinkSalesPreset; key: MessageKey }[] = [
  { id: "today", key: "drinkSales.today" },
  { id: "yesterday", key: "drinkSales.yesterday" },
  { id: "week", key: "drinkSales.week" },
  { id: "month", key: "drinkSales.month" },
  { id: "prevMonth", key: "drinkSales.prevMonth" },
];

const money = (value: number) =>
  `${new Intl.NumberFormat(presentationLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)} TMT`;
const count = (value: number) =>
  new Intl.NumberFormat(presentationLocale()).format(value);
const percent = (value: number) =>
  new Intl.NumberFormat(presentationLocale(), { maximumFractionDigits: 1 }).format(value);
const dayFormat = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(presentationLocale(), { ...options, timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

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

  const [open, setOpen] = useState<"dates" | "time" | null>(null);
  const { register, handleSubmit, reset, setValue, watch } = useForm<DrinkSalesPeriod>({
    resolver: zodResolver(drinkSalesPeriodSchema),
    mode: "onChange",
    defaultValues: period,
  });
  const draft = watch();
  const actionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function toggle(panel: "dates" | "time") {
    if (open === panel) return setOpen(null);
    reset(period);
    setOpen(panel);
  }
  function apply(next: DrinkSalesPeriod) {
    setParams(() => {
      const search = new URLSearchParams({ fromDate: next.fromDate, toDate: next.toDate });
      if (next.fromTime) search.set("fromTime", next.fromTime);
      if (next.toTime) search.set("toTime", next.toTime);
      return search;
    });
  }
  function submit(values: DrinkSalesPeriod) {
    apply(values);
    setOpen(null);
  }

  const toQuery = (value: DrinkSalesPeriod) => ({
    fromDate: value.fromDate,
    toDate: value.toDate,
    fromTime: value.fromTime || undefined,
    toTime: value.toTime || undefined,
  });
  const report = useDrinkSales(toQuery(period), !invalid);
  const preset = activePreset(period, today);
  const draftError = validatePeriod(draft);
  const data = report.data;
  const hasTime = Boolean(period.fromTime || period.toTime);

  const [sort, setSort] = useState<DrinkSort>("quantity");
  const [search, setSearch] = useState("");
  const ranked = useMemo(
    () => rankDrinks(data?.products ?? [], sort, search),
    [data?.products, sort, search],
  );
  const best = useMemo(() => rankDrinks(data?.products ?? [], "quantity", "")[0], [data?.products]);
  const maxQuantity = Math.max(1, ...(data?.products.map((row) => row.quantity) ?? []));
  const maxDay = Math.max(1, ...(data?.days.map((day) => day.quantity) ?? []));

  const { data: access } = useMyAdminPageAccess();
  const canOpenCatalog = access?.allowedPages.includes("CATALOG") ?? false;

  const sameYear = period.fromDate.slice(0, 4) === period.toDate.slice(0, 4);
  const rangeText =
    period.fromDate === period.toDate
      ? dayFormat(period.fromDate, { day: "numeric", month: "long", year: "numeric" })
      : `${dayFormat(period.fromDate, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" })} – ${dayFormat(period.toDate, { day: "numeric", month: "short", year: "numeric" })}`;
  const dayCountShown = data?.days.length ?? 0;
  const labelStep = dayCountShown <= 31 ? 1 : Math.ceil(dayCountShown / 20);
  const spansMonths = data ? new Set(data.days.map((day) => day.date.slice(0, 7))).size > 1 : false;
  const dayLabel = (date: string, index: number) => {
    const dayNumber = String(Number(date.slice(8, 10)));
    return spansMonths && (index === 0 || dayNumber === "1")
      ? dayFormat(date, { day: "numeric", month: "short" })
      : dayNumber;
  };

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
          ref={actionsRef}
        >
          <div className="drink-sales-presets">
            {PRESETS.map(({ id, key }) => (
              <button
                key={id}
                type="button"
                data-testid={`drink-sales-preset-${id}`}
                aria-pressed={preset === id}
                onClick={() => {
                  setOpen(null);
                  apply({ ...presetRange(id, today), fromTime: "", toTime: "" });
                }}
              >
                {t(key)}
              </button>
            ))}
          </div>
          <div className="drink-sales-pop">
            <button
              type="button"
              className="drink-sales-chip"
              data-testid="drink-sales-custom-toggle"
              aria-expanded={open === "dates"}
              data-active={preset === null && !hasTime}
              onClick={() => toggle("dates")}
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <rect x="3" y="4.5" width="14" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M3 8.5h14M7 3v3M13 3v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>{t("drinkSales.custom")}</span>
            </button>
            {open === "dates" && (
              <form className="drink-sales-panel" noValidate onSubmit={handleSubmit(submit)} data-testid="drink-sales-form">
                <label>
                  <span>{t("drinkSales.from")}</span>
                  <input type="date" required {...register("fromDate")} />
                </label>
                <label>
                  <span>{t("drinkSales.to")}</span>
                  <input type="date" required {...register("toDate")} />
                </label>
                {draftError && <p className="drink-sales-form-error" role="alert">{t(draftError as MessageKey)}</p>}
                <button className="primary-button" type="submit" disabled={Boolean(draftError)} data-testid="drink-sales-apply">
                  {t("drinkSales.apply")}
                </button>
              </form>
            )}
          </div>
          <div className="drink-sales-pop">
            <button
              type="button"
              className="drink-sales-chip"
              data-testid="drink-sales-time-toggle"
              aria-expanded={open === "time"}
              data-active={hasTime}
              onClick={() => toggle("time")}
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
                <path d="M10 6v4l2.5 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              <span>{hasTime ? `${period.fromTime || "00:00"}–${period.toTime || "24:00"}` : t("drinkSales.time")}</span>
            </button>
            {open === "time" && (
              <form className="drink-sales-panel" noValidate onSubmit={handleSubmit(submit)} data-testid="drink-sales-time-form">
                <strong className="drink-sales-panel-title">{t("drinkSales.timeTitle")}</strong>
                <label>
                  <span>{t("drinkSales.fromTime")}</span>
                  <input type="time" {...register("fromTime")} />
                </label>
                <label>
                  <span>{t("drinkSales.toTime")}</span>
                  <input type="time" {...register("toTime")} />
                </label>
                <small className="drink-sales-panel-hint">{t("drinkSales.timeHint")}</small>
                {draftError && <p className="drink-sales-form-error" role="alert">{t(draftError as MessageKey)}</p>}
                <div className="drink-sales-panel-actions">
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => {
                      setValue("fromTime", "", { shouldDirty: true, shouldValidate: true });
                      setValue("toTime", "", { shouldDirty: true, shouldValidate: true });
                    }}
                  >
                    {t("drinkSales.reset")}
                  </button>
                  <button className="primary-button" type="submit" disabled={Boolean(draftError)}>
                    {t("drinkSales.apply")}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </header>

      <p className="drink-sales-scope" data-testid="drink-sales-scope">
        <strong>{rangeText}</strong>
        <span>
          {!invalid && !hasTime && `, ${t("drinkSales.days", { count: dayCount(period) })}`}
          {hasTime && ` · ${period.fromTime || "00:00"}–${period.toTime || "24:00"}`}
        </span>
      </p>

      {invalid ? (
        <div className="async-state error" role="alert">{t("drinkSales.invalidRange")}</div>
      ) : report.isPending ? (
        <div className="drink-sales-skeleton" role="status" aria-label={t("shell.sectionLoading")}>
          <div /><div /><div />
        </div>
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
              <strong data-testid="drink-sales-quantity">
                {count(data.totals.quantity)} <em>{t("drinkSales.unit")}</em>
              </strong>
            </article>
            <article>
              <span>{t("drinkSales.kpiAmount")}</span>
              <strong data-testid="drink-sales-amount">{money(data.totals.amount)}</strong>
            </article>
            <article>
              <span>{t("drinkSales.bestSeller")}</span>
              <strong className="drink-sales-best" title={best?.name}>{best ? best.name : t("drinkSales.noBestSeller")}</strong>
            </article>
          </div>

          {data.products.length === 0 ? (
            <div className="drink-sales-empty" data-testid="drink-sales-empty">
              <p>{t("drinkSales.empty")}</p>
              <small>{t("drinkSales.noCategoryHint")}</small>
              {canOpenCatalog ? (
                <Link className="secondary-button" to="/catalog">{t("drinkSales.openCatalog")}</Link>
              ) : (
                <small>{t("drinkSales.askAdmin")}</small>
              )}
            </div>
          ) : (
            <div className="drink-sales-grid">
              <section className="table-card drink-sales-table" aria-labelledby="drink-sales-table-title">
                <div className="drink-sales-toolbar">
                  <h2 id="drink-sales-table-title">{t("drinkSales.byDrink")}</h2>
                  <label className="drink-sales-search">
                    <span className="visually-hidden">{t("drinkSales.searchLabel")}</span>
                    <input
                      type="search"
                      value={search}
                      placeholder={t("drinkSales.searchPlaceholder")}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </label>
                  <div className="drink-sales-sort" role="group" aria-label={t("drinkSales.sortBy")}>
                    {(["quantity", "amount"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={sort === mode}
                        data-testid={`drink-sales-sort-${mode}`}
                        onClick={() => setSort(mode)}
                      >
                        {t(mode === "quantity" ? "drinkSales.sortQuantity" : "drinkSales.sortAmount")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="drink-sales-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col" className="rank">{t("drinkSales.colRank")}</th>
                        <th scope="col">{t("drinkSales.colName")}</th>
                        <th scope="col">{t("drinkSales.colQuantity")}</th>
                        <th scope="col" className="num">{t("drinkSales.colAmount")}</th>
                        <th scope="col" className="num">{t("drinkSales.colShare")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranked.map((row) => (
                        <tr key={row.productId} data-testid="drink-sales-row">
                          <td className="rank">{row.rank}</td>
                          <th scope="row">
                            <strong>{row.name}</strong>
                            <small>{row.categoryName}</small>
                          </th>
                          <td className="qty">
                            <span className="drink-sales-qty-bar" aria-hidden="true">
                              <span style={{ width: `${(row.quantity / maxQuantity) * 100}%` }} />
                            </span>
                            <b>{count(row.quantity)}</b>
                          </td>
                          <td className="num">{money(row.amount)}</td>
                          <td className="num">{percent(row.share)}%</td>
                        </tr>
                      ))}
                      {ranked.length === 0 && (
                        <tr><td colSpan={5} className="drink-sales-no-match">{t("drinkSales.noMatches")}</td></tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td />
                        <th scope="row">{t("drinkSales.total")}</th>
                        <td className="qty"><b>{count(data.totals.quantity)}</b></td>
                        <td className="num">{money(data.totals.amount)}</td>
                        <td className="num">100%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>

              <section className="table-card drink-sales-days" aria-labelledby="drink-sales-days-title" data-testid="drink-sales-days">
                <h2 id="drink-sales-days-title">{t("drinkSales.byDay")}</h2>
                <ol className="drink-sales-columns">
                  {data.days.map((day, index) => {
                    const tip = t("drinkSales.dayTooltip", {
                      date: dayFormat(day.date, { day: "numeric", month: "long" }),
                      count: count(day.quantity),
                      amount: money(day.amount),
                    });
                    return (
                      <li key={day.date} title={tip} aria-label={tip} data-zero={day.quantity === 0}>
                        <b>{day.quantity > 0 ? count(day.quantity) : ""}</b>
                        <span className="drink-sales-column">
                          <span style={{ height: `${Math.max(day.quantity ? 4 : 2, (day.quantity / maxDay) * 100)}%` }} />
                        </span>
                        <small>{index % labelStep === 0 ? dayLabel(day.date, index) : ""}</small>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </div>
          )}
        </>
      )}
    </section>
  );
}
