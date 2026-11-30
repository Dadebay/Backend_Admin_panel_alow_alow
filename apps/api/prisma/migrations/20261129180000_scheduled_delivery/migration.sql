ALTER TABLE "Order"
  ADD COLUMN "deliveryWindowStartAt" TIMESTAMP(3),
  ADD COLUMN "deliveryWindowEndAt" TIMESTAMP(3),
  ADD COLUMN "preparationStartsAt" TIMESTAMP(3);

ALTER TABLE "Order" ADD CONSTRAINT "Order_delivery_window_check" CHECK (
  ("deliveryWindowStartAt" IS NULL AND "deliveryWindowEndAt" IS NULL AND "preparationStartsAt" IS NULL)
  OR ("deliveryWindowStartAt" IS NOT NULL AND "deliveryWindowEndAt" IS NOT NULL
      AND "preparationStartsAt" IS NOT NULL AND "deliveryWindowEndAt" > "deliveryWindowStartAt"
      AND "preparationStartsAt" <= "deliveryWindowStartAt")
);
CREATE INDEX "Order_status_preparationStartsAt_idx" ON "Order"("status", "preparationStartsAt");
