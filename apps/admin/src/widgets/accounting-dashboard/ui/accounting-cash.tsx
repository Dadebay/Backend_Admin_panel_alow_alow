import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import {
  type AccountingShift,
  type CashHandoff,
  useAccountingReport,
  useAccountingShifts,
} from "@/src/entities/accounting";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { useAccountingActions } from "@/src/features/accounting-management";
import { useSession } from "@/src/shared/auth";
import { useI18n } from "@/src/shared/i18n";
import { AsyncPanel } from "@/src/shared/ui";
import { CashDay } from "./cash-day";
import { CashHandoffDialog } from "./cash-handoff-dialog";
import { CashReportDetails, CashSummary } from "./cash-report";
import "./accounting-cash.css";

const AccountingSales = lazy(() =>
  import("./accounting-sales").then((module) => ({
    default: module.AccountingSales,
  })),
);

export function AccountingCash({
  fromDate,
  toDate,
}: {
  fromDate: string;
  toDate: string;
}) {
  const { t, translateMessage } = useI18n();
  const { session } = useSession();
  const pageAccess = useMyAdminPageAccess();
  const role = session?.user.role;
  const hasExpandedAccess = Boolean(
    pageAccess.data?.expandedPages.includes("ACCOUNTING"),
  );
  const isAdmin =
    role === "ADMIN" || role === "SUPER_ADMIN" || hasExpandedAccess;
  const canSeeReport =
    role === "ACCOUNTANT" || role === "SUPER_ADMIN" || hasExpandedAccess;
  const isSuperAdmin = role === "SUPER_ADMIN";
  const [params, setParams] = useSearchParams();
  const range = { fromDate, toDate };
  const shifts = useAccountingShifts(range.fromDate, range.toDate);
  const report = useAccountingReport(
    range.fromDate,
    range.toDate,
    hasExpandedAccess,
  );
  const actions = useAccountingActions();
  const [selectedShift, setSelectedShift] = useState<AccountingShift | null>(
    null,
  );
  const [reportOpen, setReportOpen] = useState(false);
  const [notice, setNotice] = useState<
    "cash.submittedNotice" | "cash.confirmedNotice" | null
  >(null);
  const canSales = role === "ADMIN" || isSuperAdmin;
  const canInspect = role === "ACCOUNTANT" || isSuperAdmin;
  const salesShift = params.get("salesShift");
  // Open sales on request; saved day links retain their selected cohort.
  const salesRequested =
    params.get("cashPanel") === "sales" ||
    Boolean(salesShift && !params.has("cashPanel"));
  const showSales = canSales && salesRequested;
  const salesPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showSales && salesRequested)
      salesPanel.current?.scrollIntoView({ block: "start" });
  }, [showSales, salesRequested, salesShift]);

  function inspect(shift: AccountingShift) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("shift", shift.shiftKey);
      next.set("inspection", "orders");
      next.set("orderBasis", "cashReturned");
      for (const key of [
        "inspectionPage",
        "order",
        "historyPage",
        "inspectionStatus",
        "orderNumber",
        "auditActor",
        "auditAction",
        "auditEntity",
      ])
        next.delete(key);
      return next;
    });
  }
  function showSalesFor(shift?: AccountingShift) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set("cashPanel", "sales");
        next.set("salesBasis", "cashReturned");
        next.delete("salesPage");
        if (shift) next.set("salesShift", shift.shiftKey);
        else next.delete("salesShift");
        return next;
      },
      { preventScrollReset: true },
    );
  }
  function closeSales() {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const key of [
          "cashPanel",
          "salesShift",
          "salesPage",
          "salesBasis",
        ])
          next.delete(key);
        return next;
      },
      { preventScrollReset: true },
    );
  }
  function confirm(packet: CashHandoff) {
    if (actions.confirmHandoff.isPending) return;
    actions.confirmHandoff.mutate(
      { id: packet.id, body: {} },
      { onSuccess: () => setNotice("cash.confirmedNotice") },
    );
  }
  const pendingId = actions.confirmHandoff.isPending
    ? actions.confirmHandoff.variables.id
    : null;
  const refresh = () => {
    void shifts.refetch();
    if (canSeeReport) void report.refetch();
  };

  return (
    <section
      className="accounting-cash cash-workspace"
      data-testid="accounting-cash"
    >
      {notice && (
        <p
          className="inline-success cash-notice"
          role="status"
          data-testid="cash-success"
        >
          {t(notice)}
        </p>
      )}
      {actions.confirmHandoff.error && (
        <p className="inline-alert" role="alert">
          {translateMessage(actions.confirmHandoff.error.message)}
        </p>
      )}
      {canSeeReport && (
        <div className="cash-financial">
          <AsyncPanel
            pending={report.isPending}
            error={report.error}
            onRetry={() => void report.refetch()}
          >
            {report.data && <CashSummary report={report.data} />}
          </AsyncPanel>
        </div>
      )}
      <section className="cash-ledger" data-testid="accounting-shifts">
        <header className="cash-ledger-heading">
          <div className="cash-ledger-title">
            <h2>{t("cash.days")}</h2>
            <span>
              {t("cash.daysCount", { count: shifts.data?.length ?? 0 })}
            </span>
          </div>
          <button
            type="button"
            className="secondary-button compact"
            disabled={shifts.isFetching || (canSeeReport && report.isFetching)}
            onClick={refresh}
            data-testid="cash-refresh"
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
            {t("cash.refresh")}
          </button>
        </header>
        <AsyncPanel
          pending={shifts.isPending}
          error={shifts.error}
          onRetry={() => void shifts.refetch()}
        >
          {shifts.data?.length ? (
            <div className="cash-days">
              {[...shifts.data].reverse().map((shift) => (
                <CashDay
                  key={shift.shiftKey}
                  shift={shift}
                  canSubmit={isAdmin}
                  canConfirm={canSeeReport}
                  canInspect={canInspect}
                  canSales={canSales}
                  pendingId={pendingId}
                  onSubmit={(day) => {
                    actions.submitHandoff.reset();
                    setSelectedShift(day);
                  }}
                  onConfirm={confirm}
                  onInspect={inspect}
                  onSales={showSalesFor}
                />
              ))}
            </div>
          ) : (
            <div className="cash-empty">
              <h3>{t("cash.empty")}</h3>
              <p>{t("cash.emptyHint")}</p>
            </div>
          )}
        </AsyncPanel>
      </section>
      <div className="cash-secondary-actions">
        {canSales && (
          <button
            type="button"
            className={`cash-panel-toggle${showSales ? " is-open" : ""}`}
            aria-expanded={showSales}
            aria-controls="cash-sales-panel"
            data-testid="cash-sales-toggle"
            onClick={() => (showSales ? closeSales() : showSalesFor())}
          >
            <span>{t(showSales ? "cash.hideSales" : "cash.sales")}</span>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="m5 7 5 5 5-5" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        )}
        {canSeeReport && (
          <button
            type="button"
            className={`cash-panel-toggle${reportOpen ? " is-open" : ""}`}
            aria-expanded={reportOpen}
            aria-controls="cash-report-panel"
            data-testid="cash-report-toggle"
            onClick={() => setReportOpen(!reportOpen)}
          >
            <span>{t("cash.reportDetails")}</span>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="m5 7 5 5 5-5" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        )}
      </div>
      <div
        id="cash-sales-panel"
        ref={salesPanel}
        className="cash-sales-panel"
        hidden={!showSales || !canSales}
      >
        {showSales && canSales && (
          <Suspense fallback={<p className="async-state">{t("cash.sales")}</p>}>
            <AccountingSales
              fromDate={range.fromDate}
              toDate={range.toDate}
              shifts={shifts.data ?? []}
            />
          </Suspense>
        )}
      </div>
      <div id="cash-report-panel" hidden={!reportOpen}>
        {reportOpen && canSeeReport && (
          <AsyncPanel
            pending={report.isPending}
            error={report.error}
            onRetry={() => void report.refetch()}
          >
            {report.data && <CashReportDetails report={report.data} />}
          </AsyncPanel>
        )}
      </div>
      <details className="cash-help">
        <summary>{t("cash.how")}</summary>
        <p>{t("cash.howText")}</p>
      </details>
      {selectedShift && (
        <CashHandoffDialog
          shift={selectedShift}
          action={actions.submitHandoff}
          onClose={() => setSelectedShift(null)}
          onSaved={() => setNotice("cash.submittedNotice")}
        />
      )}
    </section>
  );
}
