import { useI18n, presentationLocale, type MessageKey } from "@/src/shared/i18n";
import { itemReceiptStatus, type ItemReceiptPrint } from "../model/item-receipt-status";
import "./item-receipt-print-status.css";

export function ItemReceiptPrintStatus({ itemId, evidence }: { itemId: string; evidence: ItemReceiptPrint }) {
  const { t } = useI18n();
  const status = itemReceiptStatus(evidence);
  if (!status || !evidence) return null;
  const description = [
    t(status.key),
    ...evidence.copies.map(copy => `${t(copy.copyType === "MAIN" ? "receipt.item.main" : "receipt.item.kitchen")}: ${t(`receipt.item.copy.${copy.status}` as MessageKey)}`),
    evidence.printedAt ? new Intl.DateTimeFormat(presentationLocale(), { timeZone: "Asia/Ashgabat", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(evidence.printedAt)) : null,
    t("receipt.item.paperNote"),
  ].filter(Boolean).join(" · ");
  return <span role="img" tabIndex={0} aria-label={description} title={description} className={`item-receipt-print ${status.tone}`} data-testid={`item-receipt-print-${itemId}`}>{status.icon}</span>;
}

export function ItemReceiptPrintSummary({ items }: { items: { receiptPrint?: ItemReceiptPrint }[] }) {
  const { t } = useI18n();
  if (!items.some(item => item.receiptPrint)) return null;
  return <p className="item-receipt-summary">{t("receipt.item.summary", { sent: items.filter(item => item.receiptPrint?.printed).length, total: items.length })}</p>;
}
