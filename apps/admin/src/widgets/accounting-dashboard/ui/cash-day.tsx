import { useState } from "react";
import { useI18n } from "@/src/shared/i18n";
import type { AccountingShift, CashHandoff } from "@/src/entities/accounting";
import { cashActor, cashDate, cashMoney, cashPeriod } from "./cash-format";

function PacketDetails({
  packet,
  canConfirm,
  pendingId,
  onConfirm,
}: {
  packet: CashHandoff;
  canConfirm: boolean;
  pendingId: string | null;
  onConfirm: (packet: CashHandoff) => void;
}) {
  const { t } = useI18n();
  const difference = packet.declaredAmount - packet.expectedAmount;
  return (
    <section className="cash-packet">
      <div className="cash-packet-heading">
        <time>{cashPeriod(packet.periodStart, packet.periodEnd)}</time>
        <span
          className={`cash-state cash-state-${packet.status.toLowerCase()}`}
        >
          {t(
            packet.status === "SUBMITTED"
              ? "cash.state.SUBMITTED"
              : "cash.state.CONFIRMED",
          )}
        </span>
      </div>
      <dl>
        <div>
          <dt>{t("cash.expected")}</dt>
          <dd>{cashMoney(packet.expectedAmount)}</dd>
        </div>
        <div>
          <dt>{t("cash.declared")}</dt>
          <dd>{cashMoney(packet.declaredAmount)}</dd>
        </div>
        <div>
          <dt>{t("cash.submittedBy")}</dt>
          <dd translate="no">{cashActor(packet.submittedBy)}</dd>
        </div>
        {packet.confirmedBy && (
          <div>
            <dt>{t("cash.confirmedBy")}</dt>
            <dd translate="no">{cashActor(packet.confirmedBy)}</dd>
          </div>
        )}
        {difference !== 0 && (
          <div className="cash-packet-difference">
            <dt>{t("cash.difference")}</dt>
            <dd>{cashMoney(difference)}</dd>
          </div>
        )}
      </dl>
      {packet.note && (
        <p>
          <strong>{t("cash.note")}: </strong>
          <span translate="no">{packet.note}</span>
        </p>
      )}
      {packet.confirmationNote && (
        <p>
          <strong>{t("cash.confirmed")}: </strong>
          <span translate="no">{packet.confirmationNote}</span>
        </p>
      )}
      {canConfirm && packet.status === "SUBMITTED" && (
        <button
          className="primary-button compact"
          type="button"
          data-testid={`accounting-confirm-${packet.id}`}
          disabled={pendingId !== null}
          onClick={() => onConfirm(packet)}
        >
          {t(pendingId === packet.id ? "cash.confirming" : "cash.confirm")}
        </button>
      )}
    </section>
  );
}

export function CashDay({
  shift,
  canSubmit,
  canConfirm,
  canInspect,
  canSales,
  pendingId,
  onSubmit,
  onConfirm,
  onInspect,
  onSales,
}: {
  shift: AccountingShift;
  canSubmit: boolean;
  canConfirm: boolean;
  canInspect: boolean;
  canSales: boolean;
  pendingId: string | null;
  onSubmit: (shift: AccountingShift) => void;
  onConfirm: (packet: CashHandoff) => void;
  onInspect: (shift: AccountingShift) => void;
  onSales: (shift: AccountingShift) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const difference = shift.handoff
    ? shift.handoff.declaredAmount - shift.handoff.expectedAmount
    : 0;
  const pendingLegacy = shift.historicalHandoffs.filter(
    ({ status }) => status === "SUBMITTED",
  ).length;
  const detailsId = `cash-day-detail-${shift.shiftKey}`;
  return (
    <article
      className={`accounting-shift-card cash-day state-${shift.state.toLowerCase()}`}
      data-testid={`accounting-shift-${shift.shiftKey}`}
    >
      <div className="cash-day-row">
        <div className="cash-day-date">
          <h3>
            <time dateTime={shift.shiftKey.slice(0, 10)}>
              {cashDate(shift.shiftKey.slice(0, 10))}
            </time>
          </h3>
          <small>{t("cash.orders", { count: shift.settlementCount })}</small>
        </div>
        <div className="cash-day-state">
          <span
            className={`cash-state cash-state-${shift.state.toLowerCase()}`}
          >
            {t(`cash.state.${shift.state}`)}
          </span>
          {pendingLegacy > 0 && (
            <span className="cash-legacy-pending">
              {t("cash.legacyPending", { count: pendingLegacy })}
            </span>
          )}
        </div>
        <dl className="cash-day-amounts">
          <div>
            <dt>{t("cash.expected")}</dt>
            <dd>{cashMoney(shift.expectedAmount)}</dd>
          </div>
          <div>
            <dt>{t("cash.declared")}</dt>
            <dd>
              {shift.handoff ? cashMoney(shift.handoff.declaredAmount) : "—"}
            </dd>
            {difference !== 0 && (
              <small
                className="cash-day-difference"
                data-testid={`cash-discrepancy-${shift.shiftKey}`}
              >
                {t("cash.difference")}: {cashMoney(difference)}
              </small>
            )}
          </div>
        </dl>
        <div className="cash-day-actions">
          {canSubmit && shift.canSubmit && (
            <button
              type="button"
              className="primary-button compact"
              data-testid={`accounting-submit-${shift.shiftKey}`}
              disabled={pendingId !== null}
              onClick={() => onSubmit(shift)}
            >
              {t("cash.submit", { amount: cashMoney(shift.availableAmount) })}
            </button>
          )}
          {canConfirm && shift.handoff?.status === "SUBMITTED" && (
            <button
              type="button"
              className="primary-button compact"
              data-testid={`accounting-confirm-${shift.shiftKey}`}
              disabled={pendingId !== null}
              onClick={() => onConfirm(shift.handoff!)}
            >
              {t(
                pendingId === shift.handoff.id
                  ? "cash.confirming"
                  : "cash.confirm",
              )}
            </button>
          )}
          {canInspect ? (
            <button
              type="button"
              className="secondary-button compact"
              data-testid={`accounting-inspect-${shift.shiftKey}`}
              onClick={() => onInspect(shift)}
            >
              {t("cash.ordersAction")}
            </button>
          ) : canSales ? (
            <button
              type="button"
              className="secondary-button compact"
              data-testid={`accounting-sales-open-${shift.shiftKey}`}
              onClick={() => onSales(shift)}
            >
              {t("cash.salesAction")}
            </button>
          ) : null}
          <button
            type="button"
            className="cash-details-button"
            data-testid={`accounting-details-${shift.shiftKey}`}
            aria-controls={detailsId}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {t("cash.details")}
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="m5 7 5 5 5-5" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </button>
        </div>
      </div>
      <div id={detailsId} className="cash-day-details" hidden={!expanded}>
        <div className="cash-day-details-inner">
          <p className="cash-day-period">
            <span>{t("cash.period")}</span>{" "}
            {cashPeriod(shift.periodStart, shift.periodEnd)}
          </p>
          {shift.handoff && (
            <PacketDetails
              packet={shift.handoff}
              canConfirm={false}
              pendingId={pendingId}
              onConfirm={onConfirm}
            />
          )}
          {shift.historicalHandoffs.length > 0 && (
            <div className="cash-historical">
              <h4>{t("cash.historical")}</h4>
              {shift.historicalHandoffs.map((packet) => (
                <PacketDetails
                  key={packet.id}
                  packet={packet}
                  canConfirm={canConfirm}
                  pendingId={pendingId}
                  onConfirm={onConfirm}
                />
              ))}
            </div>
          )}
          {canSales && canInspect && (
            <button
              className="secondary-button compact"
              type="button"
              data-testid={`accounting-sales-open-${shift.shiftKey}`}
              onClick={() => onSales(shift)}
            >
              {t("cash.salesAction")}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
