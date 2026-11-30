import { useI18n } from "@/src/shared/i18n";
import type { DispatchCourier } from "@/src/entities/courier";
import { orderItemLabel } from "@/src/entities/order";

export function CourierOrderDetails({ courier }: { courier: DispatchCourier }) {
  const { translateMessage: i18nText } = useI18n();
  return (
    <div
      className="dispatch-order-details"
      data-testid={`dispatch-courier-details-${courier.id}`}
    >
      <a
        className="dispatch-courier-phone"
        href={`tel:${courier.phone}`}
        data-testid={`dispatch-call-courier-${courier.id}`}
      >
        {i18nText("Позвонить курьеру ·")}{courier.phone}
      </a>
      {!courier.location && (
        <p className="dispatch-detail-notice">
          {i18nText("Нет GPS — положение курьера пока неизвестно.")}</p>
      )}
      {courier.activeOrders.length === 0 ? (
        <p className="dispatch-detail-notice">
          {i18nText("Нет активных заказов. Курьер свободен.")}</p>
      ) : (
        courier.activeOrders.map((order) => (
          <article
            className="dispatch-order"
            key={order.id}
            data-testid={`dispatch-order-${order.id}`}
          >
            <header>
              <strong>{i18nText("Заказ #")}{order.number}</strong>
              <b>{order.cashToCollect} TMT</b>
            </header>
            <span className="dispatch-order-stage">
              {order.status === "OUT_FOR_DELIVERY"
                ? i18nText("В пути к клиенту")
                : i18nText("Забирает заказ")}
            </span>
            {order.branch && (
              <p>
                <small>
                  {order.status === "OUT_FOR_DELIVERY"
                    ? i18nText("Заказ из филиала")
                    : i18nText("Забрать из филиала")}
                </small>
                {order.branch.name}
                {order.branch.address && ` · ${order.branch.address}`}
              </p>
            )}
            <p>
              <small>{i18nText("Куда доставить")}</small>
              {order.address}
            </p>
            {order.addressLocationStatus === "MANUAL_UNVERIFIED" && (
              <p className="dispatch-detail-notice">{i18nText("Адрес со слов клиента: точка на карте не проверена.")}</p>
            )}
            {order.addressLandmark && (
              <p className="dispatch-address-extra">{i18nText("Ориентир:")}{order.addressLandmark}</p>
            )}
            {(order.entrance || order.floor || order.apartment) && (
              <p className="dispatch-address-extra">
                {[
                  order.entrance && i18nText("Подъезд {p0}", { p0: order.entrance }),
                  order.floor && i18nText("Этаж {p0}", { p0: order.floor }),
                  order.apartment && i18nText("Кв. {p0}", { p0: order.apartment }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            <a
              href={`tel:${order.customer.phone}`}
              data-testid={`dispatch-call-customer-${order.id}`}
            >
              {[order.customer.firstName, order.customer.lastName]
                .filter(Boolean)
                .join(" ") || i18nText("Клиент")}{" "}
              · {order.customer.phone}
            </a>
            <div className="dispatch-order-meals">
              <small>{i18nText("Что в заказе")}</small>
              <ul>
                {order.items.map((item) => (
                  <li key={`${item.productName}:${item.variantName ?? "base"}`}>
                    <span>{orderItemLabel(item)}</span>
                    <b>× {item.quantity}</b>
                  </li>
                ))}
              </ul>
            </div>
            <p
              className={
                order.customerNote
                  ? "dispatch-order-comment"
                  : "dispatch-no-comment"
              }
              data-testid={`dispatch-comment-${order.id}`}
            >
              <small>{i18nText("Комментарий клиента")}</small>
              {order.customerNote || i18nText("Без комментария")}
            </p>
          </article>
        ))
      )}
    </div>
  );
}
