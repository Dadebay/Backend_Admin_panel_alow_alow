import { describe, expect, it } from "vitest";
import { mergeReceiptItemResults, receiptItemPrintView } from "../src/orders/receipt-item-results";

describe("item receipt delivery evidence", () => {
  it("keeps old orders unknown and derives sent status instead of assuming success", () => {
    expect(receiptItemPrintView(null)).toBeNull();
    const failed = mergeReceiptItemResults(null, [{ copyType: "MAIN", status: "FAILED" }], "2026-12-01T17:00:00.000Z");
    expect(receiptItemPrintView(failed)).toMatchObject({ printed: false, printedAt: null });
  });
  it("retains the first SENT evidence across replay, failures and partial retries", () => {
    const first = mergeReceiptItemResults(null, [{ copyType: "MAIN", status: "SENT" }, { copyType: "KITCHEN", status: "UNCERTAIN" }], "2026-12-01T17:00:00.000Z");
    const later = mergeReceiptItemResults(first, [{ copyType: "MAIN", status: "FAILED" }, { copyType: "KITCHEN", status: "SENT" }], "2026-12-01T17:01:00.000Z");
    expect(later.copies).toHaveLength(2);
    expect(receiptItemPrintView(later)).toEqual({ printed: true, printedAt: "2026-12-01T17:00:00.000Z", copies: [{ copyType: "MAIN", status: "SENT" }, { copyType: "KITCHEN", status: "SENT" }] });
    expect(mergeReceiptItemResults(later, [{ copyType: "MAIN", status: "NOT_ATTEMPTED" }], "2026-12-01T17:02:00.000Z")).toEqual(later);
  });
});
