import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCourierStats } from "@/src/entities/courier";
import { presentationLocale, useI18n, type MessageKey } from "@/src/shared/i18n";
import {
  ashgabatToday,
  courierRankingFormSchema,
  isValidRankingRange,
  rankCouriers,
  rankingRange,
  type RankingPreset,
} from "../model/courier-ranking-period";
import "./courier-ranking.css";

const PRESETS: { id: RankingPreset; key: MessageKey }[] = [
  { id: "today", key: "courierRank.today" },
  { id: "yesterday", key: "courierRank.yesterday" },
  { id: "week", key: "courierRank.week" },
  { id: "month", key: "courierRank.month" },
  { id: "year", key: "courierRank.year" },
];

const money = (value: number) =>
  `${new Intl.NumberFormat(presentationLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} TMT`;
const count = (value: number) => new Intl.NumberFormat(presentationLocale()).format(value);

export function CourierRanking() {
  const { t } = useI18n();
  const [today, setToday] = useState(() => ashgabatToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(ashgabatToday()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [preset, setPreset] = useState<RankingPreset | null>("today");
  const [custom, setCustom] = useState(() => {
    const day = ashgabatToday();
    return { fromDate: day, toDate: day };
  });
  const { register, handleSubmit, reset, watch } = useForm({
    resolver: zodResolver(courierRankingFormSchema(today)),
    mode: "onChange",
    defaultValues: custom,
  });
  const draft = watch();
  const [customOpen, setCustomOpen] = useState(false);
  const range = preset ? rankingRange(preset, today) : custom;
  const draftValid = isValidRankingRange(draft.fromDate, draft.toDate, today);
  const stats = useCourierStats(range.fromDate, range.toDate);
  const ranked = useMemo(() => rankCouriers(stats.data?.couriers ?? []), [stats.data]);
  const maxOrders = Math.max(1, ...ranked.map((row) => row.orders));
  const best = ranked[0];

  return (
    <section className="courier-ranking" data-testid="courier-ranking">
      <div className="courier-ranking-bar">
        <div className="courier-ranking-presets" role="group" aria-label={t("courierRank.period")}>
          {PRESETS.map(({ id, key }) => (
            <button
              key={id}
              type="button"
              aria-pressed={preset === id}
              data-testid={`courier-ranking-preset-${id}`}
              onClick={() => {
                setPreset(id);
                setCustomOpen(false);
              }}
            >
              {t(key)}
            </button>
          ))}
        </div>
        <div className="courier-ranking-custom">
          <button
            type="button"
            className="courier-ranking-chip"
            aria-expanded={customOpen}
            data-active={preset === null}
            data-testid="courier-ranking-custom-toggle"
            onClick={() => {
              reset(range);
              setCustomOpen((open) => !open);
            }}
          >
            {t("courierRank.custom")}
          </button>
          {customOpen && (
            <form
              className="courier-ranking-panel"
              data-testid="courier-ranking-custom-form"
              noValidate
              onSubmit={handleSubmit((values) => {
                setCustom(values);
                setPreset(null);
                setCustomOpen(false);
              })}
            >
              <label>
                <span>{t("courierRank.from")}</span>
                <input type="date" max={today} {...register("fromDate")} />
              </label>
              <label>
                <span>{t("courierRank.to")}</span>
                <input type="date" max={today} {...register("toDate")} />
              </label>
              {!draftValid && <p className="courier-ranking-error" role="alert">{t("courierRank.invalidRange")}</p>}
              <button type="submit" className="primary-button" disabled={!draftValid}>{t("courierRank.apply")}</button>
            </form>
          )}
        </div>
        <span className="courier-ranking-range">
          {range.fromDate === range.toDate ? range.fromDate : `${range.fromDate} – ${range.toDate}`}
        </span>
      </div>

      {stats.isPending ? (
        <div className="async-state" role="status">{t("shell.sectionLoading")}</div>
      ) : stats.error || !stats.data ? (
        <div className="async-state error" role="alert" data-testid="courier-ranking-error">
          <p>{t("courierRank.loadError")}</p>
          <button type="button" className="secondary-button" onClick={() => void stats.refetch()}>
            {t("courierRank.retry")}
          </button>
        </div>
      ) : (
        <>
          <div className="courier-ranking-kpis">
            <article>
              <span>{t("courierRank.kpiBest")}</span>
              <strong className="courier-ranking-best" title={best?.name}>{best ? best.name : t("courierRank.none")}</strong>
              {best && <small>{count(best.orders)} {t("courierRank.ordersUnit")}</small>}
            </article>
            <article>
              <span>{t("courierRank.kpiOrders")}</span>
              <strong data-testid="courier-ranking-orders">{count(stats.data.totalOrders)}</strong>
            </article>
            <article>
              <span>{t("courierRank.kpiDelivery")}</span>
              <strong data-testid="courier-ranking-delivery">{money(stats.data.totalDeliveryAmount)}</strong>
            </article>
          </div>

          {ranked.length === 0 ? (
            <div className="courier-ranking-empty" data-testid="courier-ranking-empty">
              {t("courierRank.empty")}
            </div>
          ) : (
            <div className="courier-ranking-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col" className="rank">{t("courierRank.colRank")}</th>
                    <th scope="col">{t("courierRank.colCourier")}</th>
                    <th scope="col">{t("courierRank.colOrders")}</th>
                    <th scope="col" className="num">{t("courierRank.colEarned")}</th>
                    <th scope="col" className="num">{t("courierRank.colFood")}</th>
                    <th scope="col" className="num">{t("courierRank.colShare")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((row) => (
                    <tr key={row.courierId} data-testid="courier-ranking-row">
                      <td className="rank">{row.rank}</td>
                      <th scope="row">
                        <strong translate="no">{row.name}</strong>
                        <small dir="ltr">{row.phone}</small>
                      </th>
                      <td className="qty">
                        <span className="courier-ranking-bar-track" aria-hidden="true">
                          <span style={{ width: `${(row.orders / maxOrders) * 100}%` }} />
                        </span>
                        <b>{count(row.orders)}</b>
                      </td>
                      <td className="num">{money(row.deliveryAmount)}</td>
                      <td className="num">{money(row.foodAmount)}</td>
                      <td className="num">{new Intl.NumberFormat(presentationLocale(), { maximumFractionDigits: 1 }).format(row.share)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <small className="courier-ranking-note">{t("courierRank.note")}</small>
        </>
      )}
    </section>
  );
}
