import type { components } from "@alowalow/api-contract";

export type ItemReceiptPrint = components["schemas"]["OrderItemResponseDto"]["receiptPrint"];

export function itemReceiptStatus(evidence: ItemReceiptPrint) {
  if (!evidence) return null;
  if (evidence.printed) {
    return evidence.copies.some(copy => copy.status !== "SENT" && copy.status !== "SKIPPED_ON_MAIN")
      ? { tone: "partial", icon: "✓!", key: "receipt.item.partial" as const }
      : { tone: "sent", icon: "✓", key: "receipt.item.sent" as const };
  }
  if (evidence.copies.some(copy => copy.status === "UNCERTAIN"))
    return { tone: "uncertain", icon: "?", key: "receipt.item.uncertain" as const };
  if (evidence.copies.some(copy => copy.status === "FAILED"))
    return { tone: "failed", icon: "✕", key: "receipt.item.failed" as const };
  return { tone: "pending", icon: "·", key: "receipt.item.pending" as const };
}
