import { useId } from "react";
import type { AnalyticsOverview } from "@/src/entities/analytics";
import {
  presentationLocale,
  useI18n,
  type MessageKey,
} from "@/src/shared/i18n";
import { analyticsTrend } from "../model/analytics-filters";
import { money, number } from "../model/presentation";

const CHART_BASELINE = 160;
const CHART_HEIGHT = 140;
const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 175;

function Trend({
  rows,
  field,
  title,
  monthly,
}: {
  rows: { date: string; orders: number; events: number }[];
  field: "orders" | "events";
  title: string;
  monthly: boolean;
}) {
  const { t } = useI18n(),
    locale = presentationLocale(),
    id = useId();
  const max = Math.max(1, ...rows.map((r) => r[field]));
  const empty = rows.every((r) => !r[field]);
  const top = empty ? 0 : max;
  const total = rows.reduce((sum, row) => sum + row[field], 0);
  const coords = rows.map((row, i) => {
    const x = rows.length === 1 ? 450 : 20 + (i / (rows.length - 1)) * 860;
    const y = CHART_BASELINE - (row[field] / max) * CHART_HEIGHT;
    return [x, y] as const;
  });
  const points = coords.map(([x, y]) => `${x},${y}`).join(" ");
  const area =
    coords.length > 1
      ? `M${coords[0]![0]},${CHART_BASELINE} ${coords
          .map(([x, y]) => `L${x},${y}`)
          .join(" ")} L${coords.at(-1)![0]},${CHART_BASELINE} Z`
      : "";
  const peakIndex = rows.reduce(
    (best, row, i) => (row[field] > rows[best]![field] ? i : best),
    0,
  );
  const peak = empty ? undefined : coords[peakIndex];
  return (
    <section className="analytics-panel analytics-trend">
      <div className="analytics-panel-heading">
        <div>
          <h3 id={id}>{title}</h3>
          <span>{t(monthly ? "analytics.byMonth" : "analytics.byDay")}</span>
        </div>
        <strong className={`analytics-total analytics-total--${field}`}>
          {number(total, locale)}
        </strong>
      </div>
      <div className="analytics-chart">
        <div className="analytics-chart-y" aria-hidden="true">
          <span>{number(top, locale)}</span>
          <span>{number(top / 2, locale)}</span>
          <span>0</span>
        </div>
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-labelledby={`${id} ${id}-description`}
        >
          <desc id={`${id}-description`}>
            {title}, {rows[0]?.date} – {rows.at(-1)?.date},{" "}
            {t(field === "orders" ? "analytics.orders" : "analytics.actions")}:{" "}
            {number(total, locale)}
          </desc>
          <path
            d="M20 20H880M20 90H880M20 160H880"
            className="analytics-gridline"
          />
          {area && (
            <path d={area} className={`analytics-area analytics-area--${field}`} />
          )}
          <polyline
            points={points}
            className={`analytics-line analytics-line--${field}`}
          />
        </svg>
        {peak && (
          <span
            className={`analytics-peak analytics-peak--${field}`}
            aria-hidden="true"
            title={`${rows[peakIndex]?.date}: ${number(rows[peakIndex]![field], locale)}`}
            style={{
              left: `calc(38px + (100% - 38px) * ${peak[0] / VIEW_WIDTH})`,
              top: `${(peak[1] / VIEW_HEIGHT) * 100}%`,
            }}
          />
        )}
      </div>
      <div className="analytics-axis">
        <span>{rows[0]?.date}</span>
        <span>{rows.at(-1)?.date}</span>
      </div>
    </section>
  );
}

export function AnalyticsOverviewPanel({
  data,
  fromDate,
  toDate,
}: {
  data: AnalyticsOverview;
  fromDate: string;
  toDate: string;
}) {
  const { t } = useI18n(),
    locale = presentationLocale();
  const trend = analyticsTrend(data.daily, fromDate, toDate);
  const kpi = (
    key: MessageKey,
    value: number,
    tone: "primary" | "plain" | "alert" | "money" = "plain",
    amount = false,
  ) => (
    <div key={key} className={`analytics-kpi analytics-kpi--${tone}`}>
      <dt>{t(key)}</dt>
      <dd>{amount ? money(value, locale) : number(value, locale)}</dd>
    </div>
  );
  return (
    <div className="analytics-overview" data-testid="analytics-overview">
      <div className="analytics-top">
        <section className="analytics-panel">
          <h3>{t("analytics.orders")}</h3>
          <dl className="analytics-kpis">
            {kpi("analytics.created", data.orders.created, "primary")}
            {kpi("analytics.cancelled", data.orders.cancelled, "alert")}
            {kpi("analytics.customers", data.orders.customers)}
            {kpi(
              "analytics.food",
              data.orders.orderedFoodAmount,
              "money",
              true,
            )}
            {kpi(
              "analytics.delivery",
              data.orders.orderedDeliveryAmount,
              "money",
              true,
            )}
          </dl>
        </section>
      </div>
      <div className="analytics-grid">
        <Trend
          rows={trend.rows}
          field="orders"
          title={t("analytics.dailyOrders")}
          monthly={trend.monthly}
        />
      </div>
    </div>
  );
}
