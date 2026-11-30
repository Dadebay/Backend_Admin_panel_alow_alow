import { useId, type CSSProperties } from "react";
import type { AnalyticsOverview } from "@/src/entities/analytics";
import {
  presentationLocale,
  useI18n,
  type MessageKey,
} from "@/src/shared/i18n";
import { analyticsTrend } from "../model/analytics-filters";
import { eventLabelKeys, money, number } from "../model/presentation";

function Ranking({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; name: string; value: number }[];
}) {
  const { t } = useI18n(),
    locale = presentationLocale();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="analytics-panel">
      <h3>{title}</h3>
      {!rows.length ? (
        <p className="analytics-empty">{t("analytics.empty")}</p>
      ) : (
        <ol className="analytics-ranking">
          {rows.map((row, index) => (
            <li key={row.id}>
              <div>
                <span className="analytics-rank" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="analytics-ranking-name" translate="no">
                  {row.name}
                </span>
                <strong>{number(row.value, locale)}</strong>
              </div>
              <meter
                min={0}
                max={max}
                value={row.value}
                aria-label={`${row.name}: ${number(row.value, locale)}`}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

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
  const { t, locale: language } = useI18n(),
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
  const hours = new Map(
    data.orderHours.map((r) => [`${r.weekday}-${r.hour}`, r.orders]),
  );
  const maxHour = Math.max(1, ...data.orderHours.map((r) => r.orders));
  const maxStage = Math.max(1, ...data.eventTypes.map((e) => e.count));
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, {
      weekday: "short",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2026, 10, 23 + i))),
  );
  const noEvents = !data.engagement.events;
  return (
    <div className="analytics-overview" data-testid="analytics-overview">
      <div className="analytics-top">
        <section className="analytics-panel">
          <h3>{t("analytics.orders")}</h3>
          <dl className="analytics-kpis">
            {kpi("analytics.created", data.orders.created, "primary")}
            {kpi("analytics.accepted", data.orders.accepted)}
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
          <p className="analytics-note">{t("analytics.orderNote")}</p>
        </section>
        <section className="analytics-panel">
          <h3>{t("analytics.engagement")}</h3>
          {noEvents && (
            <p className="analytics-empty-note">{t("analytics.emptyEvents")}</p>
          )}
          <dl
            className={`analytics-kpis analytics-kpis--compact${noEvents ? " is-empty" : ""}`}
          >
            {kpi("analytics.actions", data.engagement.events)}
            {kpi("analytics.installations", data.engagement.installations)}
            {kpi("analytics.users", data.engagement.signedInUsers)}
            {kpi("analytics.sessions", data.engagement.sessions)}
          </dl>
          <p className="analytics-note">{t("analytics.engagementNote")}</p>
        </section>
      </div>
      <div className="analytics-grid">
        <Trend
          rows={trend.rows}
          field="orders"
          title={t("analytics.dailyOrders")}
          monthly={trend.monthly}
        />
        <Trend
          rows={trend.rows}
          field="events"
          title={t("analytics.dailyEvents")}
          monthly={trend.monthly}
        />
      </div>
      <section className="analytics-panel">
        <div className="analytics-panel-heading">
          <div>
            <h3>{t("analytics.hourly")}</h3>
          </div>
          <div className="analytics-legend" aria-hidden="true">
            <span>0</span>
            <i />
            <span>{number(maxHour, locale)}</span>
          </div>
        </div>
        <p className="analytics-note">{t("analytics.hourlyNote")}</p>
        <div className="analytics-hours-scroll">
          <table className="analytics-hours" aria-label={t("analytics.hourly")}>
            <thead>
              <tr>
                <th scope="col" aria-label={t("analytics.time")} />
                {Array.from({ length: 24 }, (_, h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weekdays.map((day, i) => (
                <tr key={i}>
                  <th scope="row">{day}</th>
                  {Array.from({ length: 24 }, (_, h) => {
                    const count = hours.get(`${i + 1}-${h}`) ?? 0;
                    return (
                      <td
                        key={h}
                        className={count ? undefined : "is-zero"}
                        title={`${day} ${h}:00 — ${count}`}
                        style={
                          {
                            "--heat": `${count ? 12 + (count / maxHour) * 78 : 0}%`,
                          } as CSSProperties
                        }
                      >
                        <span>{number(count, locale)}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="analytics-panel">
        <h3>{t("analytics.stages")}</h3>
        <p className="analytics-note">{t("analytics.stageNote")}</p>
        {!data.eventTypes.length ? (
          <p className="analytics-empty">{t("analytics.empty")}</p>
        ) : (
          <div className="analytics-stages">
            {data.eventTypes.map((event) => (
              <div
                key={event.type}
                className="analytics-stage"
                style={
                  {
                    "--pct": `${(event.count / maxStage) * 100}%`,
                  } as CSSProperties
                }
              >
                <span>{t(eventLabelKeys[event.type])}</span>
                <strong>{number(event.count, locale)}</strong>
                <i className="analytics-stage-bar" aria-hidden="true" />
                <small>
                  {t("analytics.sessions")}: {number(event.sessions, locale)}
                </small>
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="analytics-grid">
        <Ranking
          title={t("analytics.searches")}
          rows={data.searches.map((r) => ({
            id: r.query,
            name: r.query,
            value: r.count,
          }))}
        />
        <Ranking
          title={t("analytics.screens")}
          rows={data.screens.map((r) => ({
            id: r.screen,
            name: r.screen,
            value: r.views,
          }))}
        />
      </div>
      <section className="analytics-panel">
        <h3>{t("analytics.versions")}</h3>
        <ul className="analytics-versions">
          {data.appVersions.map((row) => (
            <li key={`${row.platform}-${row.appVersion}-${row.locale}`}>
              <strong>
                {row.platform} · {row.appVersion}
              </strong>
              <span className="analytics-chip" lang={row.locale}>
                {row.locale}
              </span>
              <span className="analytics-versions-count">
                {number(row.installations, locale)}{" "}
                {t("analytics.installations").toLocaleLowerCase(language)}
              </span>
            </li>
          ))}
        </ul>
        {!data.appVersions.length && (
          <p className="analytics-empty">{t("analytics.empty")}</p>
        )}
      </section>
    </div>
  );
}
