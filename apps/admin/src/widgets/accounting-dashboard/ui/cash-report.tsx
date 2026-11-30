import { useI18n } from "@/src/shared/i18n";
import type { AccountingReport } from "@/src/entities/accounting";
import { cashDate, cashMoney } from "./cash-format";

export function CashSummary({ report }: { report: AccountingReport }) {
  const { t } = useI18n();
  const { summary } = report;
  return (
    <>
      <dl className="cash-summary" data-testid="accounting-summary">
        <div>
          <dt>{t("cash.collected")}</dt>
          <dd>{cashMoney(summary.collectedAmount)}</dd>
        </div>
        <div>
          <dt>{t("cash.submitted")}</dt>
          <dd>{cashMoney(summary.submittedAmount)}</dd>
        </div>
        <div>
          <dt>{t("cash.confirmed")}</dt>
          <dd>{cashMoney(summary.confirmedAmount)}</dd>
        </div>
        <div
          className={
            summary.outstandingAmount ? "cash-summary-outstanding" : undefined
          }
        >
          <dt>{t("cash.outstanding")}</dt>
          <dd>{cashMoney(summary.outstandingAmount)}</dd>
        </div>
      </dl>
      {summary.handoffDiscrepancy !== 0 && (
        <p className="cash-discrepancy" data-testid="cash-total-discrepancy">
          <strong>
            {t("cash.difference")}: {cashMoney(summary.handoffDiscrepancy)}
          </strong>
          <span>{t("cash.differenceHelp")}</span>
        </p>
      )}
    </>
  );
}

export function CashReportDetails({ report }: { report: AccountingReport }) {
  const { t } = useI18n();
  const maximum = Math.max(1, ...report.daily.map(({ amount }) => amount));
  return (
    <div className="cash-report-content">
      <dl className="cash-report-numbers">
        <div>
          <dt>{t("cash.ordersLabel")}</dt>
          <dd>{report.summary.completedOrders}</dd>
        </div>
        <div>
          <dt>{t("cash.average")}</dt>
          <dd>{cashMoney(report.summary.averageOrderAmount)}</dd>
        </div>
        <div>
          <dt>{t("cash.cancelled")}</dt>
          <dd>
            {report.summary.cancelledOrders}{" "}
            <small>({report.summary.cancellationRate}%)</small>
          </dd>
        </div>
        <div>
          <dt>{t("cash.declared")}</dt>
          <dd>{cashMoney(report.summary.declaredHandoffAmount)}</dd>
        </div>
      </dl>
      <section
        className="cash-daily-chart"
        data-testid="accounting-daily-report"
      >
        <h3>{t("cash.dailyRevenue")}</h3>
        <ol>
          {report.daily.map((day) => (
            <li key={day.date}>
              <time dateTime={day.date}>{cashDate(day.date)}</time>
              <meter
                min={0}
                max={maximum}
                value={day.amount}
                aria-label={`${cashDate(day.date)}: ${cashMoney(day.amount)}`}
              />
              <strong>{cashMoney(day.amount)}</strong>
              <small>{t("cash.orders", { count: day.orderCount })}</small>
            </li>
          ))}
        </ol>
      </section>
      <section className="cash-products" data-testid="accounting-products">
        <h3>{t("cash.popular")}</h3>
        <p>{t("cash.beforeDiscount")}</p>
        {report.popularProducts.length ? (
          <ol>
            {report.popularProducts.map((product) => (
              <li key={product.productId}>
                <span translate="no">{product.productName}</span>
                <b>×{product.quantity}</b>
                <span>{cashMoney(product.revenue)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>{t("cash.noSales")}</p>
        )}
      </section>
    </div>
  );
}
