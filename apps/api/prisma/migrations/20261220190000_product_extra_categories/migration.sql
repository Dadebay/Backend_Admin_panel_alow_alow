-- Additional categories a product is shown in besides its main "categoryId".
CREATE TABLE "_ProductExtraCategories" (
  "A" UUID NOT NULL,
  "B" UUID NOT NULL,
  CONSTRAINT "_ProductExtraCategories_AB_pkey" PRIMARY KEY ("A", "B")
);
CREATE INDEX "_ProductExtraCategories_B_index" ON "_ProductExtraCategories"("B");
ALTER TABLE "_ProductExtraCategories" ADD CONSTRAINT "_ProductExtraCategories_A_fkey" FOREIGN KEY ("A") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ProductExtraCategories" ADD CONSTRAINT "_ProductExtraCategories_B_fkey" FOREIGN KEY ("B") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
