import { useI18n } from "@/src/shared/i18n";
import type { Order } from "../model/types";

import { deliveryTime } from "../model/delivery-window";

export function OrderDeliveryWindow({ order }: { order: Order }) {
  const { t } = useI18n();
  if (!order.deliveryWindowStartAt || !order.deliveryWindowEndAt) return null;
  return <div className="order-delivery-window" data-testid={`order-delivery-window-${order.id}`}>
    <strong>{t("schedule.title")}: {deliveryTime(order.deliveryWindowStartAt)}–{deliveryTime(order.deliveryWindowEndAt)}</strong>
    {order.isPreparationPending && order.preparationStartsAt && <small>{t("schedule.preparation", { time: deliveryTime(order.preparationStartsAt) })}</small>}
  </div>;
}
