import { useI18n } from "@/src/shared/i18n";
import {
  useAccountingReport,
  type InspectionOverview,
} from "@/src/entities/accounting";
import { AsyncPanel } from "@/src/shared/ui";
import { DailyChart } from "./inspection-daily-chart";
import { inspectionMoney } from "../model/inspection";

function Ranking({
  title,
  rows,
  money = false,
}: {
  title: string;
  rows: { name: string; count: number; foodAmount?: number }[];
  money?: boolean;
}) {
  const { translateMessage: i18nText } = useI18n();
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="inspection-chart">
      <h3>{i18nText(title)}</h3>
      {!rows.length && <p>{i18nText("Нет данных за период.")}</p>}
      <ol>
        {rows.map((row, index) => (
          <li key={`${row.name}-${index}`}>
            <div>
              <span>{row.name}</span>
              <strong>{row.count}</strong>
            </div>
            <meter
              min={0}
              max={max}
              value={row.count}
              aria-label={`${row.name}: ${row.count}`}
            />
            {money && (
              <small>{i18nText("Еда:")}{inspectionMoney(row.foodAmount ?? 0)}</small>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function InspectionOverviewPanel({
  data,
  onSelectDay,
  fromDate,
  toDate,
  showRevenue,
}: {
  data: InspectionOverview;
  onSelectDay: (date: string, basis?: "created" | "cashReturned") => void;
  fromDate: string;
  toDate: string;
  showRevenue: boolean;
}) {
  const { translateMessage: i18nText } = useI18n();
  const { summary } = data;
  const report = useAccountingReport(fromDate, toDate, false, showRevenue);
  const amounts = new Map(
    report.data?.daily.map((day) => [day.date, day.amount]) ?? [],
  );
  return (
    <div data-testid="inspection-overview">
      <div className="accounting-metrics inspection-metrics">
        <article>
          <small>{i18nText("Создано заказов")}</small>
          <strong>{summary.createdOrders}</strong>
        </article>
        <article>
          <small>{i18nText("Отменено из этих заказов")}</small>
          <strong>
            {summary.cancelledOrders} · {summary.cancellationRate}%
          </strong>
        </article>
        <article>
          <small>{i18nText("Еда по неотменённым заказам")}</small>
          <strong>{inspectionMoney(summary.orderedFoodAmount)}</strong>
        </article>
        <article>
          <small>{i18nText("Доставлено, деньги ещё не вернули")}</small>
          <strong>{inspectionMoney(summary.deliveredUnreturnedAmount)}</strong>
        </article>
      </div>
      <div className="inspection-chart-grid">
        <DailyChart
          title={i18nText("Заказы по дням")}
          unit={i18nText("заказов")}
          rows={data.daily.map((day) => ({
            date: day.date,
            value: day.orders,
            secondary: day.cancelled,
          }))}
          onSelectDay={onSelectDay}
        />
        {showRevenue && (
          <AsyncPanel
            pending={report.isPending}
            error={report.error}
            onRetry={() => void report.refetch()}
          >
            {report.data && (
              <DailyChart
                title={i18nText("Получено денег за еду")}
                unit="TMT"
                rows={data.daily.map((day) => ({
                  date: day.date,
                  value: amounts.get(day.date) ?? 0,
                }))}
                onSelectDay={(date) => onSelectDay(date, "cashReturned")}
              />
            )}
          </AsyncPanel>
        )}
      </div>
      <p className="muted-text">
        {i18nText("Заказы — по дате создания. Деньги — по фактическому возврату, без доставки. Для просмотра заказов выберите день под графиком.")}</p>
      <div className="inspection-chart-grid">
        <Ranking title={i18nText("Районы доставки")} rows={data.districts} money />
        <Ranking title={i18nText("Филиалы приготовления")} rows={data.branches} money />
        <Ranking
          title={i18nText("Заказывают чаще")}
          rows={data.mostOrderedProducts.map((item) => ({
            name: item.name,
            count: item.quantity,
          }))}
        />
        <Ranking
          title={i18nText("Заказывают реже")}
          rows={data.leastOrderedProducts.map((item) => ({
            name: item.name,
            count: item.quantity,
          }))}
        />
        <Ranking
          title={i18nText("Причины отмен заказов периода")}
          rows={data.cancellationReasons}
          money
        />
      </div>
      <p className="muted-text">
        {i18nText("За период:")}{summary.editEvents} {i18nText("редактирований и")}{" "}
        {summary.cancellationEvents} {i18nText("действий отмены.")}</p>
      <p className="muted-text">
        {i18nText("Популярность — количество порций в неотменённых заказах. В «реже» входят блюда, которые хотя бы раз заказали за период. Переименование блюда сохраняется отдельной исторической строкой.")}</p>
    </div>
  );
}
