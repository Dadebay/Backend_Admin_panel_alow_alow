-- Drink sales report: admin page entry plus an explicit category flag.
ALTER TYPE "AdminPage" ADD VALUE 'DRINK_SALES';

ALTER TABLE "Category" ADD COLUMN "isDrink" BOOLEAN NOT NULL DEFAULT false;
