import { useI18n, translateUiText as i18nText, presentationLocale } from "@/src/shared/i18n";
import { useEffect } from "react";
import { formatBranchDistance } from "@/src/entities/branch";
import {
  OrderPaymentBreakdown,
  orderItemLabel,
  ratingStars,
  roleLabels,
  statusLabels,
  OrderDeliveryWindow,
  useOrder,
  type Order,
} from "@/src/entities/order";
import { AsyncPanel } from "@/src/shared/ui";
import { ItemReceiptPrintStatus, ItemReceiptPrintSummary } from "@/src/features/receipt-printing";

function formatDate(value: string) {
  return new Intl.DateTimeFormat(presentationLocale(), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function staffName(
  person: Pick<Order["transitions"][number]["actor"], "firstName" | "lastName">,
) {
  return [person.firstName, person.lastName].filter(Boolean).join(" ");
}

function eventCountLabel(count: number) {
  const lastTwo = count % 100;
  const last = count % 10;
  const word =
    last === 1 && lastTwo !== 11
      ? i18nText("событие")
      : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)
        ? i18nText("события")
        : i18nText("событий");
  return `${count} ${word}`;
}

function deliveryDetails(order: Order) {
  return [
    order.entrance && i18nText("Подъезд {p0}", { p0: order.entrance }),
    order.floor && i18nText("этаж {p0}", { p0: order.floor }),
    order.apartment && i18nText("кв. {p0}", { p0: order.apartment }),
  ]
    .filter(Boolean)
    .join(" · ");
}

function RatingStars({ score }: { score: number }) {
  const { translateMessage: i18nText } = useI18n();
  return (
    <span
      className="rating-stars"
      aria-label={i18nText("Оценка {p0} из 5", { p0: score })}
      title={i18nText("{p0} из 5", { p0: score })}
    >
      <span aria-hidden="true">{ratingStars(score)}</span>
    </span>
  );
}

function OrderDetails({ order }: { order: Order }) {
  const { translateMessage: i18nText, t } = useI18n();
  const initialStatus = order.transitions[0]?.fromStatus ?? order.status;
  return (
    <div className="order-detail-content">
      <div className="order-detail-summary">
        <article>
          <span>{i18nText("Статус")}</span>
          <strong>{order.isPreparationPending ? t("schedule.planned") : i18nText(statusLabels[order.status])}</strong>
          <OrderDeliveryWindow order={order} />
        </article>
        <article data-testid={`order-detail-payment-${order.id}`}>
          <span>{i18nText("Оплата")}</span>
          <OrderPaymentBreakdown
            className="order-detail-payment-breakdown"
            order={order}
            testId={`order-detail-payment-breakdown-${order.id}`}
          />
          <small>{i18nText("Наличными")}</small>
        </article>
        <article>
          <span>{i18nText("Клиент")}</span>
          <strong>
            {[order.customer.firstName, order.customer.lastName]
              .filter(Boolean)
              .join(" ") || i18nText("Без имени")}
          </strong>
          <a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a>
        </article>
        <article>
          <span>{i18nText("Адрес")}</span>
          <strong>{order.address}</strong>
          {order.deliveryEtrapName && (
            <small>
              {order.deliveryWelayatName
                ? `${order.deliveryWelayatName} · `
                : ""}
              {order.deliveryEtrapName}
            </small>
          )}
          {deliveryDetails(order) && <small>{deliveryDetails(order)}</small>}
        </article>
        <article>
          <span>{i18nText("Филиал")}</span>
          <strong>{order.branchName ?? i18nText("Не назначен")}</strong>
          {order.branchAddress && <small>{order.branchAddress}</small>}
          {order.branchDistanceMeters !== null && (
            <small>
              {formatBranchDistance(order.branchDistanceMeters)} {i18nText("до клиента")}</small>
          )}
        </article>
        <article>
          <span>{i18nText("Сборка")}</span>
          <strong>
            {order.packingConfirmedAt ? i18nText("Проверена ✓") : i18nText("Не подтверждена")}
          </strong>
          {order.packingConfirmedAt && (
            <small>{formatDate(order.packingConfirmedAt)}</small>
          )}
        </article>
      </div>

      <section className="order-detail-section" aria-labelledby="items-title">
        <div className="order-detail-section-head">
          <div>
            <span className="eyebrow">{i18nText("СОСТАВ ЗАКАЗА")}</span>
            <h3 id="items-title">{order.items.length} {i18nText("позиций")}</h3>
          </div>
          <OrderPaymentBreakdown
            className="order-detail-section-payment"
            order={order}
            testId={`order-detail-items-payment-${order.id}`}
          />
        </div>
        <ItemReceiptPrintSummary items={order.items} />
        <ul className="order-detail-items">
          {order.items.map((item) => (
            <li key={item.id}>
              <span>{orderItemLabel(item)}<ItemReceiptPrintStatus itemId={item.id} evidence={item.receiptPrint} /></span>
              <strong>× {item.quantity}</strong>
            </li>
          ))}
          {order.gifts.map((gift) => (
            <li key={gift.id}>
              <span>{i18nText("Подарок:")}{gift.name} · {gift.totalPoints} {i18nText("баллов")}</span>
              <strong>× {gift.quantity}</strong>
            </li>
          ))}
        </ul>
        {order.customerNote && (
          <aside className="order-note" data-testid="order-detail-note">
            <strong>{i18nText("Комментарий к заказу")}</strong>
            <p>{order.customerNote}</p>
          </aside>
        )}
      </section>

      <section className="order-detail-section" aria-labelledby="review-title">
        <div className="order-detail-section-head">
          <div>
            <span className="eyebrow">{i18nText("ОТЗЫВ КЛИЕНТА")}</span>
            <h3 id="review-title">{i18nText("Оценка и комментарий")}</h3>
          </div>
          {order.rating && <RatingStars score={order.rating.score} />}
        </div>
        {order.rating ? (
          <div className="review-card">
            <div>
              <strong>{order.rating.score} {i18nText("из 5")}</strong>
              <time dateTime={order.rating.createdAt}>
                {formatDate(order.rating.createdAt)}
              </time>
            </div>
            <p>{order.rating.comment?.trim() || i18nText("Комментарий не оставлен")}</p>
          </div>
        ) : (
          <div className="empty-detail-state">
            {i18nText("Клиент пока не оставил оценку и комментарий.")}</div>
        )}
      </section>

      <section className="order-detail-section" aria-labelledby="history-title">
        <div className="order-detail-section-head">
          <div>
            <span className="eyebrow">{i18nText("ИСТОРИЯ ЗАКАЗА")}</span>
            <h3 id="history-title">{i18nText("Хронология статусов")}</h3>
          </div>
          <span className="history-count">
            {eventCountLabel(order.transitions.length + 1)}
          </span>
        </div>
        <ol className="order-timeline">
          <li>
            <i aria-hidden="true" />
            <div>
              <strong>{i18nText("Заказ создан")}</strong>
              <p>{i18nText("Начальный статус:")}{i18nText(statusLabels[initialStatus])}</p>
              <time dateTime={order.createdAt}>
                {formatDate(order.createdAt)}
              </time>
            </div>
          </li>
          {order.transitions.map((transition) => {
            const actorName = staffName(transition.actor);
            return (
              <li key={transition.id}>
                <i aria-hidden="true" />
                <div>
                  <strong>
                    {i18nText(statusLabels[transition.fromStatus])} →{" "}
                    {i18nText(statusLabels[transition.toStatus])}
                  </strong>
                  <p>
                    {i18nText(actorName || roleLabels[transition.actor.role])} ·{" "}
                    {i18nText(roleLabels[transition.actor.role])}
                  </p>
                  {transition.note && (
                    <blockquote style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{transition.note}</blockquote>
                  )}
                  <time dateTime={transition.createdAt}>
                    {formatDate(transition.createdAt)}
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

export function OrderDetailDialog({
  orderId,
  onClose,
}: {
  orderId: string;
  onClose: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  const order = useOrder(orderId);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop order-detail-backdrop"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        className="modal order-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-detail-title"
      >
        <header className="modal-head">
          <div>
            <span className="eyebrow">{i18nText("ЗАКАЗ")}</span>
            <h2 id="order-detail-title">
              {order.data ? `#${order.data.number}` : i18nText("Загрузка…")}
            </h2>
          </div>
          <button
            type="button"
            aria-label={i18nText("Закрыть детали заказа")}
            onClick={onClose}
            autoFocus
          >
            ×
          </button>
        </header>
        <AsyncPanel
          pending={order.isPending}
          error={order.error}
          onRetry={() => void order.refetch()}
        >
          {order.data && <OrderDetails order={order.data} />}
        </AsyncPanel>
      </section>
    </div>
  );
}
