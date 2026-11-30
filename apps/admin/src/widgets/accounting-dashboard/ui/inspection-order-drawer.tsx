import { useI18n } from "@/src/shared/i18n";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  useAccountingOrder,
  useAccountingOrderAudit,
} from "@/src/entities/accounting";
import { roleLabels, statusLabels } from "@/src/entities/order";
import { AsyncPanel } from "@/src/shared/ui";
import {
  actionLabel,
  inspectionMoney,
  inspectionTime,
  personName,
} from "../model/inspection";
import { InspectionAuditList } from "./inspection-audit";

export function InspectionOrderDrawer({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"detail" | "history">("detail");
  const [page, setPage] = useState(1);
  const detail = useAccountingOrder(id);
  const history = useAccountingOrderAudit(tab === "history" ? id : null, page);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    return () => { element?.close(); requestAnimationFrame(() => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }); }); };
  }, []);
  const order = detail.data;
  return createPortal(
    <dialog
      ref={dialog}
      className="inspection-drawer"
      data-testid="inspection-order-detail"
      aria-labelledby="inspection-order-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="inspection-drawer-header">
        <div>
          <span className="inspection-eyebrow">{i18nText("Карточка заказа")}</span>
          <h2 id="inspection-order-title">
            {order ? i18nText("Заказ №{p0}", { p0: order.number }) : i18nText("Загрузка заказа…")}
          </h2>
        </div>
        <button
          autoFocus
          type="button"
          className="secondary-button"
          data-testid="inspection-order-close"
          onClick={onClose}
          aria-label={i18nText("Закрыть заказ")}
        >
          {i18nText("Закрыть ✕")}</button>
      </header>
      <div className="inspection-detail-tabs">
        <button
          type="button"
          aria-pressed={tab === "detail"}
          data-testid="inspection-detail-tab"
          onClick={() => setTab("detail")}
        >
          {i18nText("Заказ и участники")}</button>
        <button
          type="button"
          aria-pressed={tab === "history"}
          data-testid="inspection-history-tab"
          onClick={() => setTab("history")}
        >
          {i18nText("История действий")}</button>
      </div>
      <div className="inspection-drawer-content">
        <AsyncPanel
          pending={detail.isPending}
          error={detail.error}
          onRetry={() => void detail.refetch()}
        >
          {order && tab === "detail" && (
            <>
              <div className="inspection-detail-status">
                <span
                  className={`inspection-status status-${order.status.toLowerCase()}`}
                >
                  {i18nText(statusLabels[order.status])}
                </span>
                <span>{inspectionTime(order.createdAt)}</span>
                <span>
                  {order.source === "STAFF_PHONE"
                    ? i18nText("По телефону")
                    : i18nText("Из приложения")}
                </span>
              </div>
              {order.cancellationReason && (
                <div className="inspection-notice">
                  <strong>{i18nText("Причина отмены")}</strong>
                  <p>{order.cancellationReason}</p>
                </div>
              )}
              <section className="inspection-detail-section">
                <h3>{i18nText("Кто участвовал")}</h3>
                <div
                  className="inspection-people"
                  data-testid="inspection-participants"
                >
                  <article>
                    <span>{i18nText("Курьер заказа")}</span>
                    <strong>
                      {order.courier
                        ? personName(order.courier)
                        : i18nText("Не назначен")}
                    </strong>
                    <small>
                      {order.actualCourierUnknown
                        ? i18nText("Назначен технически. Кто доставил фактически — неизвестно.")
                        : order.deliveredAt
                          ? i18nText("Доставка отмечена {p0}", { p0: inspectionTime(order.deliveredAt) })
                          : ["DELIVERED","CASH_RETURNED","RECONCILED"].includes(order.status) ? i18nText("Время доставки не сохранено") : i18nText("Доставка ещё не отмечена")}
                    </small>
                  </article>
                  <article>
                    <span>{i18nText("Повар")}</span>
                    <strong>
                      {order.cook
                        ? personName(order.cook)
                        : i18nText("В заказе не указан")}
                    </strong>
                    <small>{order.branchName ?? i18nText("Кухня не указана")}</small>
                  </article>
                  {order.participants?.map((person) => (
                    <article key={person.actor.id}>
                      <span>{i18nText(roleLabels[person.actor.role])}</span>
                      <strong>{personName(person.actor)}</strong>
                      <small>
                        {[
                          ...new Set(
                            person.actions.map((action) =>
                              action.startsWith("transition:")
                                ? i18nText("Отметил: {p0}", { p0: statusLabels[action.slice(11) as keyof typeof statusLabels] ?? "изменение статуса" })
                                : actionLabel(action),
                            ),
                          ),
                        ].join(" · ")}
                      </small>
                    </article>
                  ))}
                </div>
              </section>
              <section className="inspection-detail-section">
                <h3>{i18nText("Клиент и доставка")}</h3>
                <div className="inspection-address-card">
                  <strong>
                    {order.customerName || i18nText("Имя клиента не заполнено")}
                  </strong>
                  <a href={`tel:${order.customerPhone}`}>
                    {order.customerPhone}
                  </a>
                  <p>{order.address}</p>
                  <span>{order.deliveryEtrapName ?? i18nText("Район не указан")}</span>
                  <p>
                    {[
                      order.entrance && i18nText("Подъезд {p0}", { p0: order.entrance }),
                      order.floor && i18nText("Этаж {p0}", { p0: order.floor }),
                      order.apartment && i18nText("Квартира {p0}", { p0: order.apartment }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {order.customerNote && (
                    <p>
                      <strong>{i18nText("Пожелание клиента:")}</strong> {order.customerNote}
                    </p>
                  )}
                </div>
              </section>
              <section className="inspection-detail-section">
                <h3>
                  {i18nText("Состав заказа")}<small>{order.items.length} {i18nText("поз.")}</small>
                </h3>
                <ul className="inspection-item-list">
                  {order.items.map((item) => (
                    <li key={item.id}>
                      <div>
                        <strong>{item.productName}</strong>
                        {item.variantName && <span>{item.variantName}</span>}
                        <small>
                          {item.quantity} × {inspectionMoney(item.unitPrice)} {i18nText("· готовка")}{" "}{item.preparationMinutes} {i18nText("мин.")}</small>
                      </div>
                      <b>{inspectionMoney(item.lineTotal)}</b>
                    </li>
                  ))}
                </ul>
                {!!order.gifts?.length && (
                  <>
                    <h4>{i18nText("Подарки")}</h4>
                    <ul className="inspection-item-list">
                      {order.gifts.map((gift) => (
                        <li key={gift.id}>
                          {gift.name} × {gift.quantity}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <dl className="inspection-totals">
                  <div>
                    <dt>{i18nText("Еда до скидки")}</dt>
                    <dd>{inspectionMoney(order.subtotal)}</dd>
                  </div>
                  <div>
                    <dt>{i18nText("Скидка")}</dt>
                    <dd>−{inspectionMoney(order.discount)}</dd>
                  </div>
                  <div className="inspection-food-total">
                    <dt>{i18nText("За еду")}</dt>
                    <dd>{inspectionMoney(order.foodAmount)}</dd>
                  </div>
                  <div>
                    <dt>{i18nText("Доставка отдельно")}</dt>
                    <dd>{inspectionMoney(order.deliveryFee)}</dd>
                  </div>
                  <div>
                    <dt>{i18nText("Всего с клиента")}</dt>
                    <dd>{inspectionMoney(order.total)}</dd>
                  </div>
                </dl>
              </section>
              <section
                className="inspection-detail-section"
                data-testid="inspection-cash-detail"
              >
                <h3>{i18nText("Деньги по заказу")}</h3>
                {order.settlement ? (
                  <>
                    <div className="inspection-notice">
                      <strong>
                        {order.settlement.status === "RECONCILED"
                          ? i18nText("Деньги сверены")
                          : order.settlement.status === "CONFIRMED"
                            ? i18nText("Деньги возвращены")
                            : i18nText("Возврат денег записан")}{" "}
                        · {inspectionMoney(order.settlement.amount)}
                      </strong>
                      {!order.settlement.operatorTakenAt &&
                        order.settlement.status === "RECONCILED" && (
                          <p>
                            {i18nText("Сдано ранее. Точная дата приёма денег не сохранена.")}</p>
                        )}
                    </div>
                    <dl className="inspection-totals">
                      <div>
                        <dt>{i18nText("Принял деньги")}</dt>
                        <dd>{personName(order.settlement.operator)}</dd>
                      </div>
                      <div>
                        <dt>{i18nText("Сверил")}</dt>
                        <dd>{personName(order.settlement.accountant)}</dd>
                      </div>
                      {order.settlement.operatorTakenAt && (
                        <div>
                          <dt>{i18nText("Приём денег")}</dt>
                          <dd>
                            {inspectionTime(order.settlement.operatorTakenAt)}
                          </dd>
                        </div>
                      )}
                      {order.settlement.reconciledAt && (
                        <div>
                          <dt>{i18nText("Отметка о сверке")}</dt>
                          <dd>
                            {inspectionTime(order.settlement.reconciledAt)}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </>
                ) : (
                  <p className="muted-text">{i18nText("Возврат денег ещё не записан.")}</p>
                )}
              </section>
              <button
                type="button"
                className="primary-button"
                data-testid="inspection-view-history"
                onClick={() => setTab("history")}
              >
                {i18nText("Кто и что менял в заказе →")}</button>
            </>
          )}
          {order && tab === "history" && (
            <>
              <section className="inspection-detail-section">
                <h3>{i18nText("Этапы заказа")}</h3>
                {!order.transitions.length && (
                  <p className="muted-text">{i18nText("Изменений статуса ещё нет.")}</p>
                )}
                <ol className="inspection-timeline">
                  {order.transitions.map((event) => (
                    <li key={event.id}>
                      <strong>
                        {i18nText(statusLabels[event.fromStatus])} →{" "}
                        {i18nText(statusLabels[event.toStatus])}
                      </strong>
                      <span>
                        {personName(event.actor)} ·{" "}
                        {inspectionTime(event.createdAt)}
                      </span>
                      {event.note && <p>{event.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
              <section className="inspection-detail-section">
                <h3>{i18nText("Все действия и изменения")}</h3>
                <AsyncPanel
                  pending={history.isPending}
                  error={history.error}
                  onRetry={() => void history.refetch()}
                >
                  {history.data && (
                    <InspectionAuditList data={history.data} onPage={setPage} />
                  )}
                </AsyncPanel>
              </section>
            </>
          )}
        </AsyncPanel>
      </div>
    </dialog>,
    document.body,
  );
}
