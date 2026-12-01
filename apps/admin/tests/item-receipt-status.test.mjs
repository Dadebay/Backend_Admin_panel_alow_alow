import assert from "node:assert/strict";
import test from "node:test";
import { itemReceiptStatus } from "../src/features/receipt-printing/model/item-receipt-status.ts";
import { receiptItemsRu, receiptItemsTk, receiptItemsTr } from "../src/shared/i18n/messages/receipt-items.ts";
const evidence=(printed,...statuses)=>({printed,printedAt:printed ? "2026-12-01T17:00:00Z" : null,copies:statuses.map((status,index)=>({copyType:index ? "KITCHEN":"MAIN",status}))});
test("old payloads have no tick",()=>{
  assert.equal(itemReceiptStatus(null),null);
  assert.equal(itemReceiptStatus(undefined),null);
});
test("only confirmed sends are green; skipped-on-main does not warn",()=>{
  assert.equal(itemReceiptStatus(evidence(true,"SENT","SENT")).tone,"sent");
  assert.equal(itemReceiptStatus(evidence(true,"SENT","SKIPPED_ON_MAIN")).tone,"sent");
});
test("partial, uncertain, failed and not-attempted copies have distinct accessible states",()=>{
  for (const status of ["FAILED","UNCERTAIN","NOT_ATTEMPTED"])
    assert.equal(itemReceiptStatus(evidence(true,"SENT",status)).tone,"partial");
  assert.equal(itemReceiptStatus(evidence(false,"UNCERTAIN")).icon,"?");
  assert.equal(itemReceiptStatus(evidence(false,"FAILED")).icon,"✕");
  assert.equal(itemReceiptStatus(evidence(false,"NOT_ATTEMPTED")).tone,"pending");
});
test("all three languages explain that paper output is unconfirmed",()=>{
  assert.deepEqual(Object.keys(receiptItemsRu).sort(),Object.keys(receiptItemsTk).sort());
  assert.deepEqual(Object.keys(receiptItemsRu).sort(),Object.keys(receiptItemsTr).sort());
  assert.match(receiptItemsTr["receipt.item.paperNote"],/doğrulanmadı/);
});
