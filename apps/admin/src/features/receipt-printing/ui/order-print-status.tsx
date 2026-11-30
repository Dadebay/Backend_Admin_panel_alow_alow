import { useI18n, presentationLocale } from "@/src/shared/i18n";
import { useOrderPrintStatus } from "../api/use-order-print-status";

const labels = {
  PENDING: { text: "Чек ждёт отправки на принтер", tone: "wait" },
  PROCESSING: { text: "Чек отправляется на принтер", tone: "wait" },
  DELIVERED: { text: "Чек отправлен на принтер", tone: "ok" },
  FAILED: { text: "Чек не напечатан — нужна проверка", tone: "bad" },
  UNCERTAIN: { text: "Проверьте бумажный чек", tone: "bad" },
  CANCELLED: { text: "Печать чека отменена", tone: "wait" },
} as const;

export function OrderPrintStatus({ orderId }: { orderId: string }) {
  const { translateMessage: i18nText } = useI18n();
  const { status, isError } = useOrderPrintStatus(orderId);
  if (isError) return null;
  if (!status)
    return (
      <p className="order-print-status wait" data-testid={`order-print-status-${orderId}`}>
        {i18nText("Чек: нет данных о печати")}</p>
    );
  const label = labels[status.status];
  const kind = status.documentType === "CANCELLATION" ? i18nText("отмена") : i18nText("заказ");
  return (
    <p
      className={`order-print-status ${label.tone}`}
      role="status"
      data-testid={`order-print-status-${orderId}`}
    >
      <strong>{i18nText(label.text)}</strong>
      <small>
        {kind}
        {status.status === "DELIVERED" && status.deliveredAt
          ? ` · ${new Date(status.deliveredAt).toLocaleTimeString(presentationLocale(), { hour: "2-digit", minute: "2-digit" })}`
          : ""}
        {status.attempts > 0 ? i18nText(" · попыток: {p0}", { p0: status.attempts }) : ""}
        {status.lastError ? i18nText(" · код: {p0}", { p0: status.lastError }) : ""}
      </small>
    </p>
  );
}
