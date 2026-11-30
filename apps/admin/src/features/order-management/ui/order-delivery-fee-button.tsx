import {
  canEditOrderDeliveryFee,
  type Order,
  type Role,
} from "@/src/entities/order";
import { useI18n } from "@/src/shared/i18n";

import "./order-delivery-fee-button.css";

export function OrderDeliveryFeeButton({
  order,
  role,
  disabled,
  onClick,
}: {
  order: Order;
  role: Role;
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();
  if (!canEditOrderDeliveryFee(role, order.status)) return null;
  return (
    <button
      type="button"
      className="text-button order-delivery-fee-edit"
      disabled={disabled}
      onClick={onClick}
      data-testid={`order-delivery-fee-edit-${order.id}`}
      aria-label={t("deliveryFee.edit")}
      title={t("deliveryFee.edit")}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z" />
      </svg>
    </button>
  );
}
