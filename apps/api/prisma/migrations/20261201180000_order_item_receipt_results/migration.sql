-- Additive: old orders/agents retain NULL (no item-level delivery evidence).
ALTER TABLE "OrderItem" ADD COLUMN "receiptPrint" JSONB;
