import { useI18n } from "@/src/shared/i18n";
import type { Order } from "../model/types";

import { deliveryTime } from "../model/delivery-window";

export function OrderDeliveryWindow({ order }: { order: Order }) {
  const { t } = useI18n();
  const scheduledAt = order.scheduledDeliveryAt ?? order.deliveryWindowStartAt;
  if (!scheduledAt) return null;
  return <div className="order-delivery-window" data-testid={`order-delivery-window-${order.id}`}>
    <strong>{t("schedule.title")}: {deliveryTime(scheduledAt)}</strong>
  </div>;
}
