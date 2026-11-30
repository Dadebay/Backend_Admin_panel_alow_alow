import { useI18n } from "@/src/shared/i18n";
import type { ReactNode } from "react";
import type { Order } from "../model/types";
import { orderPaymentBreakdown } from "../model/types";

function money(value: number) {
  return `${value.toFixed(2)} TMT`;
}

export function OrderPaymentBreakdown({
  order,
  className,
  testId,
  deliveryAction,
}: {
  order: Pick<Order, "subtotal" | "discount" | "deliveryFee" | "total">;
  className?: string;
  testId: string;
  deliveryAction?: ReactNode;
}) {
  const { translateMessage: i18nText } = useI18n();
  const payment = orderPaymentBreakdown(order);

  return (
    <dl
      className={["order-payment-breakdown", className]
        .filter(Boolean)
        .join(" ")}
      data-testid={testId}
      aria-label={i18nText("Разбивка оплаты")}
    >
      <div>
        <dt>{i18nText("Еда")}</dt>
        <dd>{money(payment.food)}</dd>
      </div>
      <div>
        <dt>{i18nText("Доставка")}{deliveryAction}</dt>
        <dd>{money(payment.delivery)}</dd>
      </div>
      <div className="order-payment-total">
        <dt>{i18nText("Итого")}</dt>
        <dd>{money(payment.total)}</dd>
      </div>
    </dl>
  );
}
