import type { UpdateCategory } from "@/src/entities/catalog";

type CategoryReceiptMode = NonNullable<UpdateCategory["receiptMode"]>;

type CategoryRouteSource = {
  isActive: boolean;
  receiptPrinterId: string | null;
  sortOrder: number;
};

/** The mode is sent only when given, so clearing a printer never rewrites it. */
export function buildCategoryPrinterUpdate(
  category: CategoryRouteSource,
  receiptPrinterId: string,
  receiptMode?: CategoryReceiptMode,
  isDrink?: boolean,
  isOrderable?: boolean,
): UpdateCategory {
  return {
    receiptPrinterId: receiptPrinterId || null,
    ...(receiptMode ? { receiptMode } : {}),
    ...(isDrink === undefined ? {} : { isDrink }),
    ...(isOrderable === undefined ? {} : { isOrderable }),
    sortOrder: category.sortOrder,
    isActive: category.isActive,
  };
}

export function buildCategoryVisibilityUpdate(
  category: CategoryRouteSource,
): UpdateCategory {
  return {
    receiptPrinterId: category.receiptPrinterId,
    sortOrder: category.sortOrder,
    isActive: !category.isActive,
  };
}
