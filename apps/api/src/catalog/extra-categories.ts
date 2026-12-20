type CategoryState = {
  id: string;
  isActive: boolean;
  deletedAt: Date | null;
  cafe: { isActive: boolean };
};

/** Links left stale by a later move, hiding or archive are ignored. */
export function shownExtraCategories<TCategory extends CategoryState>(
  product: { category: { id: string }; extraCategories: TCategory[] },
  includeInactive = false,
) {
  return product.extraCategories.filter(
    ({ id, isActive, deletedAt, cafe }) =>
      id !== product.category.id &&
      !deletedAt &&
      (includeInactive || (isActive && cafe.isActive)),
  );
}
