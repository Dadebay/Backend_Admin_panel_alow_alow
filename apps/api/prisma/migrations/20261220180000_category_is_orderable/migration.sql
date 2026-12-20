-- View-only categories: visible to customers, not orderable from the app.
ALTER TABLE "Category" ADD COLUMN "isOrderable" BOOLEAN NOT NULL DEFAULT true;
