CREATE TYPE "CategoryReceiptMode" AS ENUM ('GROUPED', 'SEPARATE', 'NONE');

ALTER TABLE "Category"
  ADD COLUMN "receiptMode" "CategoryReceiptMode" NOT NULL DEFAULT 'GROUPED';

ALTER TABLE "OrderItem"
  ADD COLUMN "receiptMode" "CategoryReceiptMode" NOT NULL DEFAULT 'GROUPED',
  ADD COLUMN "receiptGroupKey" VARCHAR(80);
