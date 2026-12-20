import { useI18n } from "@/src/shared/i18n";
import { lazy, Suspense, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import {
  canAddProductImages,
  extraCategoryChoices,
  filterCatalogCategories,
  filterCatalogProducts,
  groupProductsByCategory,
  MAX_PRODUCT_IMAGES,
  useAdminCafes,
  useAdminCategorySummaries,
  useAdminProducts,
  useReceiptPrinters,
  useReceiptPrintSettings,
  type CategoryListItem,
  type Product,
} from "@/src/entities/catalog";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { useCatalogActions } from "@/src/features/catalog-management";
import { resolveApiUrl } from "@/src/shared/api/api-client";
import { useSession } from "@/src/shared/auth";
import { FormFieldError } from "@/src/shared/forms";
import { AsyncPanel, ConfirmDeleteDialog, DataTable } from "@/src/shared/ui";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Delete02Icon,
  FloppyDiskIcon,
  PencilEdit02Icon,
  PrinterOffIcon,
  Refresh01Icon,
  ViewIcon,
  ViewOffIcon,
} from "@hugeicons/core-free-icons";
import {
  categoryFormSchema,
  productFormSchema,
  receiptPrintSettingsFormSchema,
  type CategoryFormValues,
  type ProductFormValues,
  type ReceiptPrintSettingsFormValues,
} from "../model/catalog-forms";
import {
  buildCategoryPrinterUpdate,
  buildCategoryVisibilityUpdate,
} from "../model/category-receipt-route";
import { CafeCatalogSection } from "./cafe-catalog-section";
import { useAdminGifts } from "@/src/entities/loyalty";
import { CategoryReceiptRoutes } from "./category-receipt-routes";
import { ProductReceiptRoute } from "./product-receipt-route";
import { ReceiptPrinterRegistry } from "./receipt-printer-registry";

const GiftManager = lazy(() => import("./gift-manager").then((module) => ({ default: module.GiftManager })));

type CatalogDeleteTarget =
  | {
      kind: "category";
      id: string;
      name: string;
      productCount: number;
    }
  | { kind: "product"; id: string; name: string };

type CatalogTab = "cafes" | "categories" | "products" | "printers" | "gifts";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "";
}

function imageFilesFromDrop(event: { dataTransfer: DataTransfer }) {
  return Array.from(event.dataTransfer.files ?? []).filter((file) =>
    file.type.startsWith("image/"),
  );
}

export function CatalogManager() {
  const { translateMessage: i18nText, t } = useI18n();
  const { session } = useSession();
  const pageAccess = useMyAdminPageAccess();
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("cafes");
  const [catalogCafeFilter, setCatalogCafeFilter] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("");
  const cafes = useAdminCafes();
  const categories = useAdminCategorySummaries();
  const products = useAdminProducts(catalogTab === "products");
  const receiptPrinters = useReceiptPrinters();
  const receiptPrintSettings = useReceiptPrintSettings();
  const actions = useCatalogActions();
  const [categoryEdit, setCategoryEdit] = useState<CategoryListItem | null>(
    null,
  );
  const [productEdit, setProductEdit] = useState<Product | null>(null);
  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [expandedProductGroups, setExpandedProductGroups] = useState<
    Set<string> | "all" | null
  >(null);
  const [storedProductImages, setStoredProductImages] = useState<
    Product["images"]
  >([]);
  const [selectedProductFiles, setSelectedProductFiles] = useState<File[]>([]);
  const [productImageError, setProductImageError] = useState("");
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [catalogDelete, setCatalogDelete] =
    useState<CatalogDeleteTarget | null>(null);
  const {
    register: registerCategory,
    handleSubmit: handleCategorySubmit,
    reset: resetCategory,
    formState: { errors: categoryErrors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    mode: "onBlur",
    defaultValues: {
      cafeId: "",
      name: "",
      receiptPrinterId: "",
      sortOrder: 0,
      isActive: true,
      isOrderable: true,
      image: undefined,
    },
  });
  const {
    register: registerReceiptPrintSettings,
    handleSubmit: handleReceiptPrintSettingsSubmit,
    formState: { errors: receiptPrintSettingsErrors },
  } = useForm<ReceiptPrintSettingsFormValues>({
    resolver: zodResolver(receiptPrintSettingsFormSchema),
    mode: "onBlur",
    values: {
      mainPrinterId: receiptPrintSettings.data?.mainPrinterId ?? "",
      mainCopies: receiptPrintSettings.data?.mainCopies ?? 2,
    },
  });
  const {
    register: registerProduct,
    handleSubmit: handleProductSubmit,
    reset: resetProduct,
    getValues: getProductValues,
    setValue: setProductValue,
    control: productControl,
    formState: { errors: productErrors },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    mode: "onBlur",
    defaultValues: {
      categoryId: "",
      extraCategoryIds: [],
      name: "",
      description: "",
      pricingType: "FIXED",
      price: 0,
      receiptPrinterId: "",
      preparationMinutes: 0,
      loyaltyPoints: 1,
      variantLabel: "",
      variants: [],
      sortOrder: 0,
      isActive: true,
    },
  });
  const {
    fields: productVariantFields,
    append: appendProductVariant,
    remove: removeProductVariant,
    replace: replaceProductVariants,
  } = useFieldArray({
    control: productControl,
    name: "variants",
    keyName: "formKey",
  });
  const watchedProductVariants =
    useWatch({ control: productControl, name: "variants" }) ?? [];
  const watchedPricingType = useWatch({
    control: productControl,
    name: "pricingType",
  });
  const watchedProductCategoryId = useWatch({
    control: productControl,
    name: "categoryId",
  });
  const watchedExtraCategoryIds =
    useWatch({ control: productControl, name: "extraCategoryIds" }) ?? [];
  const extraCategoryOptions = extraCategoryChoices(
    categories.data ?? [],
    watchedProductCategoryId,
  );
  const canEdit = Boolean(
    session &&
    (["ADMIN", "SUPER_ADMIN"].includes(session.user.role) ||
      pageAccess.data?.allowedPages.includes("CATALOG")),
  );
  const hasSearch = Boolean(catalogSearch.trim());
  const filteredCategories = useMemo(
    () =>
      filterCatalogCategories(categories.data ?? [], catalogSearch).filter(
        (category) =>
          !catalogCafeFilter || category.cafeId === catalogCafeFilter,
      ),
    [catalogCafeFilter, catalogSearch, categories.data],
  );
  const filteredProducts = useMemo(
    () =>
      filterCatalogProducts(products.data ?? [], {
        cafeId: catalogCafeFilter,
        categoryId: productCategoryFilter,
        query: catalogSearch,
      }),
    [catalogCafeFilter, catalogSearch, productCategoryFilter, products.data],
  );
  const productGroups = useMemo(
    () => groupProductsByCategory(filteredProducts),
    [filteredProducts],
  );
  const totalProductCount = useMemo(
    () =>
      (categories.data ?? []).reduce(
        (total, category) => total + category.productCount,
        0,
      ),
    [categories.data],
  );

  const expandedProductGroupCount =
    expandedProductGroups === "all"
      ? productGroups.length
      : expandedProductGroups === null
        ? Math.min(1, productGroups.length)
        : productGroups.filter(({ id }) => expandedProductGroups.has(id))
            .length;

  function toggleProductGroup(groupId: string) {
    setExpandedProductGroups((current) => {
      const next =
        current === "all"
          ? new Set(productGroups.map(({ id }) => id))
          : current === null
            ? new Set(productGroups[0] ? [productGroups[0].id] : [])
            : new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  const categoryColumns = useMemo<ColumnDef<CategoryListItem, unknown>[]>(
    () => [
      {
        header: i18nText("Категория"),
        cell: ({ row }) => (
          <div className="media-cell">
            {row.original.imageUrl ? (
              <img
                src={resolveApiUrl(row.original.imageUrl)}
                alt=""
                loading="lazy"
                width={48}
                height={48}
              />
            ) : (
              <span className="media-placeholder">◫</span>
            )}
            <div className="primary-cell">
              <strong>{row.original.name}</strong>
              <small>
                {row.original.cafe.name} · {row.original.productCount} {i18nText("блюд · порядок")}{row.original.sortOrder}
              </small>
              <small
                title={
                  row.original.receiptPrinter
                    ? `${row.original.receiptPrinter.name} · ${row.original.receiptPrinter.ipAddress}:${row.original.receiptPrinter.port}`
                    : undefined
                }
              >
                {i18nText("Кухня:")}{" "}
                {row.original.receiptPrinter
                  ? row.original.receiptPrinter.name
                  : (row.original.receiptPrinterIp ?? i18nText("аппарат не назначен"))}
              </small>
            </div>
          </div>
        ),
      },
      {
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span className={row.original.isActive ? "enabled" : "disabled"}>
            {row.original.isActive ? i18nText("Активна") : i18nText("Скрыта")}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) =>
          canEdit && (
            <div className="row-actions">
              <button
                aria-label={i18nText("Изменить")}
                title={i18nText("Изменить")}
                className="secondary-button compact row-icon-button"
                data-testid={`category-edit-${row.original.id}`}
                onClick={() => {
                  setCategoryEdit(row.original);
                  resetCategory({
                    cafeId: row.original.cafeId,
                    name: row.original.name,
                    receiptPrinterId: row.original.receiptPrinterId ?? "",
                    sortOrder: row.original.sortOrder,
                    isActive: row.original.isActive,
                    isOrderable: row.original.isOrderable,
                    image: undefined,
                  });
                  setShowCategoryForm(true);
                }}
              >
                <HugeiconsIcon
                  icon={PencilEdit02Icon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
              <button
                aria-label={row.original.isActive ? i18nText("Скрыть") : i18nText("Включить")}
                title={row.original.isActive ? i18nText("Скрыть") : i18nText("Включить")}
                className="text-button row-icon-button"
                data-testid={`category-visibility-table-${row.original.id}`}
                disabled={actions.updateCategory.isPending}
                onClick={() =>
                  actions.updateCategory.mutate({
                    id: row.original.id,
                    body: {
                      sortOrder: row.original.sortOrder,
                      isActive: !row.original.isActive,
                    },
                  })
                }
              >
                <HugeiconsIcon
                  icon={row.original.isActive ? ViewOffIcon : ViewIcon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
              <button
                aria-label={i18nText("Удалить")}
                title={i18nText("Удалить")}
                className="text-button danger row-icon-button"
                data-testid={`category-delete-table-open-${row.original.id}`}
                disabled={actions.deleteCategory.isPending}
                type="button"
                onClick={() => {
                  actions.deleteCategory.reset();
                  setCatalogDelete({
                    kind: "category",
                    id: row.original.id,
                    name: row.original.name,
                    productCount: row.original.productCount,
                  });
                }}
              >
                <HugeiconsIcon
                  icon={Delete02Icon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
            </div>
          ),
      },
    ],
    [actions.deleteCategory, actions.updateCategory, canEdit, resetCategory, i18nText],
  );

  const productColumns = useMemo<ColumnDef<Product, unknown>[]>(
    () => [
      {
        header: i18nText("Товар"),
        cell: ({ row }) => {
          const imageCount =
            row.original.images.length +
            row.original.variants.reduce(
              (sum, variant) => sum + variant.images.length,
              0,
            );
          return (
            <div className="media-cell">
              {row.original.displayImageUrl ? (
                <div
                  className="product-image-stack"
                  aria-label={i18nText("Изображений: {p0}", { p0: imageCount })}
                >
                  <img
                    src={resolveApiUrl(row.original.displayImageUrl)}
                    alt=""
                    loading="lazy"
                    width={48}
                    height={48}
                  />
                  {imageCount > 1 && <span>+{imageCount - 1}</span>}
                </div>
              ) : (
                <span className="media-placeholder">◫</span>
              )}
              <div className="primary-cell">
                <strong>{row.original.name}</strong>
                <small>{i18nText(row.original.description)}</small>
              </div>
            </div>
          );
        },
      },
      {
        header: i18nText("Цена"),
        cell: ({ row }) => (
          <div className="primary-cell">
            <strong>
              {row.original.hasVariants ? i18nText("от ") : ""}
              {Number(row.original.minPrice).toFixed(2)} TMT
            </strong>
            {row.original.hasVariants && (
              <small>
                {row.original.variantLabel}: {row.original.variants.length}
              </small>
            )}
          </div>
        ),
      },
      {
        header: i18nText("Чековый аппарат"),
        cell: ({ row }) => (
          <ProductReceiptRoute
            product={row.original}
            printers={receiptPrinters.data ?? []}
            canEdit={canEdit}
            isPending={actions.updateProduct.isPending}
            onSave={async (product, receiptPrinterId) => {
              await actions.updateProduct.mutateAsync({
                id: product.id,
                body: {
                  receiptPrinterId: receiptPrinterId || null,
                  sortOrder: product.sortOrder,
                  isActive: product.isActive,
                },
              });
            }}
          />
        ),
      },
      {
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span className={row.original.isActive ? "enabled" : "disabled"}>
            {row.original.isActive ? i18nText("В продаже") : i18nText("Скрыт")}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) =>
          canEdit && (
            <div className="row-actions">
              <button
                aria-label={i18nText("Изменить")}
                title={i18nText("Изменить")}
                className="secondary-button compact row-icon-button"
                data-testid={`product-edit-${row.original.id}`}
                onClick={() => {
                  setProductEdit(row.original);
                  setStoredProductImages(row.original.images);
                  setSelectedProductFiles([]);
                  setProductImageError("");
                  resetProduct({
                    categoryId: row.original.categoryId,
                    extraCategoryIds: row.original.extraCategories.map(
                      ({ id }) => id,
                    ),
                    name: row.original.name,
                    description: row.original.description,
                    pricingType: row.original.pricingType,
                    price: Number(row.original.price),
                    receiptPrinterId: row.original.receiptPrinterId ?? "",
                    preparationMinutes: row.original.preparationMinutes,
                    loyaltyPoints: row.original.loyaltyPoints,
                    variantLabel: row.original.variantLabel ?? "",
                    variants:
                      row.original.pricingType === "VARIANT"
                        ? row.original.variants.map((variant) => ({
                            id: variant.id,
                            name: variant.name,
                            description: variant.description ?? "",
                            price: Number(variant.price),
                            sortOrder: variant.sortOrder,
                            isActive: variant.isActive,
                            imageUrls: variant.images.map(({ url }) => url),
                            imageFiles: undefined,
                          }))
                        : [],
                    sortOrder: row.original.sortOrder,
                    isActive: row.original.isActive,
                  });
                  setShowProductForm(true);
                }}
              >
                <HugeiconsIcon
                  icon={PencilEdit02Icon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
              <button
                aria-label={row.original.isActive ? i18nText("Скрыть") : i18nText("Включить")}
                title={row.original.isActive ? i18nText("Скрыть") : i18nText("Включить")}
                className="text-button row-icon-button"
                data-testid={`product-visibility-${row.original.id}`}
                disabled={actions.updateProduct.isPending}
                onClick={() =>
                  actions.updateProduct.mutate({
                    id: row.original.id,
                    body: {
                      sortOrder: row.original.sortOrder,
                      isActive: !row.original.isActive,
                    },
                  })
                }
              >
                <HugeiconsIcon
                  icon={row.original.isActive ? ViewOffIcon : ViewIcon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
              <button
                aria-label={i18nText("Удалить")}
                title={i18nText("Удалить")}
                className="text-button danger row-icon-button"
                data-testid={`product-delete-open-${row.original.id}`}
                disabled={actions.deleteProduct.isPending}
                type="button"
                onClick={() => {
                  actions.deleteProduct.reset();
                  setCatalogDelete({
                    kind: "product",
                    id: row.original.id,
                    name: row.original.name,
                  });
                }}
              >
                <HugeiconsIcon
                  icon={Delete02Icon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
            </div>
          ),
      },
    ],
    [
      actions.deleteProduct,
      actions.updateProduct,
      canEdit,
      receiptPrinters.data,
      resetProduct,
      i18nText,
    ],
  );

  async function submitCategory(values: CategoryFormValues) {
    const file = (values.image as FileList | undefined)?.item(0);
    let imageUrl = categoryEdit?.imageUrl ?? undefined;
    if (file?.size) {
      imageUrl = (await actions.uploadImage.mutateAsync(file)).url;
    }
    const body = {
      cafeId: values.cafeId,
      name: values.name,
      receiptPrinterId: values.receiptPrinterId || null,
      sortOrder: values.sortOrder,
      isActive: values.isActive,
      isOrderable: values.isOrderable,
      ...(imageUrl ? { imageUrl } : {}),
    };
    if (categoryEdit) {
      await actions.updateCategory.mutateAsync({
        id: categoryEdit.id,
        body,
      });
    } else {
      await actions.createCategory.mutateAsync(body);
    }
    setCategoryEdit(null);
    setShowCategoryForm(false);
    resetCategory();
  }

  async function submitReceiptPrintSettings(
    values: ReceiptPrintSettingsFormValues,
  ) {
    await actions.updateReceiptPrintSettings.mutateAsync({
      mainPrinterId: values.mainPrinterId || null,
      mainCopies: values.mainCopies,
    });
  }

  async function submitProduct(values: ProductFormValues) {
    setProductImageError("");
    if (
      !canAddProductImages(
        storedProductImages.length,
        selectedProductFiles.length,
      )
    ) {
      setProductImageError(
        i18nText("У блюда может быть не больше {p0} изображений.", { p0: MAX_PRODUCT_IMAGES }),
      );
      return;
    }
    for (const variant of values.variants) {
      const files = Array.from(
        (variant.imageFiles as FileList | undefined) ?? [],
      );
      if (!canAddProductImages(variant.imageUrls.length, files.length)) {
        setProductImageError(
          i18nText("У варианта «{p0}» может быть не больше {p1} изображений.", { p0: variant.name, p1: MAX_PRODUCT_IMAGES }),
        );
        return;
      }
    }
    const uploadedImages = selectedProductFiles.length
      ? await actions.uploadImages.mutateAsync(selectedProductFiles)
      : [];
    const imageUrls = [
      ...storedProductImages.map(({ url }) => url),
      ...uploadedImages.map(({ url }) => url),
    ];
    const variants = await Promise.all(
      values.variants.map(async ({ imageFiles, ...variant }) => {
        const files = Array.from((imageFiles as FileList | undefined) ?? []);
        const uploaded = files.length
          ? await actions.uploadImages.mutateAsync(files)
          : [];
        return {
          ...variant,
          description: variant.description || undefined,
          imageUrls: [...variant.imageUrls, ...uploaded.map(({ url }) => url)],
        };
      }),
    );
    const body = {
      categoryId: values.categoryId,
      extraCategoryIds: extraCategoryChoices(
        categories.data ?? [],
        values.categoryId,
      )
        .map(({ id }) => id)
        .filter((id) => values.extraCategoryIds.includes(id)),
      name: values.name,
      description: values.description,
      pricingType: values.pricingType,
      ...(values.pricingType === "FIXED" ? { price: values.price } : {}),
      receiptPrinterId: values.receiptPrinterId || null,
      preparationMinutes: values.preparationMinutes,
      loyaltyPoints: values.loyaltyPoints,
      variantLabel:
        values.pricingType === "VARIANT"
          ? values.variantLabel || undefined
          : undefined,
      variants: values.pricingType === "VARIANT" ? variants : [],
      sortOrder: values.sortOrder,
      isActive: values.isActive,
      imageUrls,
    };
    if (productEdit) {
      await actions.updateProduct.mutateAsync({
        id: productEdit.id,
        body,
      });
    } else {
      await actions.createProduct.mutateAsync(body);
    }
    setProductEdit(null);
    setStoredProductImages([]);
    setSelectedProductFiles([]);
    setShowProductForm(false);
    resetProduct();
  }

  async function deleteSelectedCatalogItem() {
    if (!catalogDelete) return;
    if (catalogDelete.kind === "category") {
      await actions.deleteCategory.mutateAsync(catalogDelete.id);
    } else {
      await actions.deleteProduct.mutateAsync(catalogDelete.id);
    }
    setCatalogDelete(null);
  }

  const mutationMessage =
    productImageError ||
    errorMessage(
      actions.uploadImage.error ||
        actions.uploadImages.error ||
        actions.createCategory.error ||
        actions.updateCategory.error ||
        actions.deleteCategory.error ||
        actions.updateReceiptPrintSettings.error ||
        actions.createReceiptPrinter.error ||
        actions.updateReceiptPrinter.error ||
        actions.deleteReceiptPrinter.error ||
        actions.createProduct.error ||
        actions.updateProduct.error ||
        actions.deleteProduct.error ||
        receiptPrintSettings.error,
    );

  const gifts = useAdminGifts();
  const catalogTabs: { id: CatalogTab; label: string; count: number }[] = [
    {
      id: "cafes",
      label: t("catalogView.cafes"),
      count: cafes.data?.length ?? 0,
    },
    {
      id: "categories",
      label: t("catalogView.categories"),
      count: categories.data?.length ?? 0,
    },
    { id: "products", label: t("catalogView.products"), count: totalProductCount },
    ...(["ADMIN", "SUPER_ADMIN"].includes(session?.user.role ?? "")
      ? [{ id: "gifts" as const, label: t("catalogView.gifts"), count: gifts.data?.length ?? 0 }]
      : []),
    {
      id: "printers",
      label: t("catalogView.printers"),
      count: receiptPrinters.data?.length ?? 0,
    },
  ];

  return (
    <section className="admin-section" data-testid="catalog-manager">
      <header className="section-head" data-testid="catalog-header">
        <div>
          <h1>{t("nav.catalog")}</h1>
          <p>{t("catalogView.description")}</p>
        </div>
        {canEdit && (
          <div
            className="header-actions section-header-actions"
            data-testid="catalog-header-actions"
          >
            <button
              className="secondary-button"
              data-testid="catalog-category-open"
              onClick={() => {
                setCatalogTab("categories");
                setCategoryEdit(null);
                resetCategory({
                  cafeId: catalogCafeFilter || cafes.data?.[0]?.id || "",
                  name: "",
                  receiptPrinterId: "",
                  sortOrder: 0,
                  isActive: true,
                  isOrderable: true,
                  image: undefined,
                });
                setShowCategoryForm((value) => !value);
              }}
            >
              {i18nText("+ Категория")}</button>
            <button
              className="primary-button"
              data-testid="catalog-product-open"
              onClick={() => {
                setCatalogTab("products");
                setProductEdit(null);
                setStoredProductImages([]);
                setSelectedProductFiles([]);
                setProductImageError("");
                resetProduct({
                  categoryId:
                    (categories.data ?? []).find(
                      ({ cafeId }) =>
                        !catalogCafeFilter || cafeId === catalogCafeFilter,
                    )?.id ?? "",
                  extraCategoryIds: [],
                  name: "",
                  description: "",
                  pricingType: "FIXED",
                  price: 0,
                  receiptPrinterId: "",
                  preparationMinutes: 0,
                  loyaltyPoints: 1,
                  variantLabel: "",
                  variants: [],
                  sortOrder: 0,
                  isActive: true,
                });
                setShowProductForm((value) => !value);
              }}
            >
              {i18nText("+ Блюдо")}</button>
          </div>
        )}
      </header>

      {mutationMessage && <div className="inline-alert">{mutationMessage}</div>}

      {/* Uc blok tek sayfada alt alta uzuyordu; sekmeler her seferinde
          yalnizca ilgili bolumu gosteriyor. */}
      <div className="catalog-toolbar">
        <div
          className="view-tabs catalog-tabs"
          data-testid="catalog-tabs"
          role="tablist"
          aria-label={i18nText("Разделы каталога")}
        >
          {catalogTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={catalogTab === tab.id}
              className={catalogTab === tab.id ? "active" : ""}
              data-testid={`catalog-tab-${tab.id}`}
              onClick={() => setCatalogTab(tab.id)}
            >
              {tab.label}
              <span className="role-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>
        {catalogTab !== "printers" && catalogTab !== "gifts" && (
          <section
            className={
              catalogTab === "cafes"
                ? "catalog-search-panel catalog-search-panel--single"
                : catalogTab === "products"
                  ? "catalog-search-panel catalog-search-panel--triple"
                  : "catalog-search-panel"
            }
            aria-label={i18nText("Поиск по каталогу")}
          >
            <label className="catalog-search-input">
              <span className="visually-hidden">{i18nText("Поиск")}</span>
              <span aria-hidden="true">⌕</span>
              <input
                data-testid="catalog-search-input"
                value={catalogSearch}
                onChange={(event) => {
                  setCatalogSearch(event.target.value);
                  if (event.target.value.trim())
                    setExpandedProductGroups("all");
                }}
                placeholder={i18nText("Название или описание…")}
              />
              {catalogSearch && (
                <button
                  type="button"
                  aria-label={i18nText("Очистить поиск")}
                  data-testid="catalog-search-clear"
                  onClick={() => setCatalogSearch("")}
                >
                  ×
                </button>
              )}
            </label>
            {(catalogTab === "categories" || catalogTab === "products") && (
              <label className="catalog-category-filter">
                <span>{i18nText("Кафе")}</span>
                <select
                  aria-label={i18nText("Фильтр по кафе")}
                  data-testid="catalog-cafe-filter"
                  value={catalogCafeFilter}
                  onChange={(event) => {
                    setCatalogCafeFilter(event.target.value);
                    setProductCategoryFilter("");
                    setExpandedProductGroups(null);
                  }}
                >
                  <option value="">{i18nText("Все кафе")}</option>
                  {(cafes.data ?? []).map((cafe) => (
                    <option key={cafe.id} value={cafe.id}>
                      {cafe.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {catalogTab === "products" && (
              <label className="catalog-category-filter">
                <span>{i18nText("Категория")}</span>
                <select
                  aria-label={i18nText("Фильтр по категории")}
                  data-testid="catalog-product-category-filter"
                  value={productCategoryFilter}
                  onChange={(event) => {
                    setProductCategoryFilter(event.target.value);
                    if (event.target.value) setExpandedProductGroups("all");
                  }}
                >
                  <option value="">{i18nText("Все категории")}</option>
                  {(categories.data ?? [])
                    .filter(
                      (category) =>
                        !catalogCafeFilter ||
                        category.cafeId === catalogCafeFilter,
                    )
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.cafe.name} · {category.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </section>
        )}
      </div>

      {catalogDelete && (
        <ConfirmDeleteDialog
          dialogTestId="catalog-delete-dialog"
          titleId="catalog-delete-title"
          title={
            catalogDelete.kind === "category"
              ? i18nText("Удалить категорию?")
              : i18nText("Удалить блюдо?")
          }
          description={
            catalogDelete.kind === "category"
              ? i18nText("Категория «{p0}» и все её блюда ({p1}) исчезнут из каталога. История заказов сохранится.", { p0: catalogDelete.name, p1: catalogDelete.productCount })
              : i18nText("Блюдо «{p0}» исчезнет из каталога.", { p0: catalogDelete.name })
          }
          note={catalogDelete.kind === "category" ? i18nText("Блюда, история заказов и изображения сохранятся для учёта.") : i18nText("Если блюдо уже есть в истории заказов, API сохранит данные и откажет в удалении. Изображения останутся в приватном хранилище.")}
          error={
            errorMessage(
              actions.deleteCategory.error || actions.deleteProduct.error,
            ) ||
            (actions.deleteCategory.error || actions.deleteProduct.error
              ? i18nText("Не удалось удалить запись")
              : undefined)
          }
          isPending={
            actions.deleteCategory.isPending || actions.deleteProduct.isPending
          }
          cancelTestId="catalog-delete-cancel"
          confirmTestId="catalog-delete-confirm"
          onCancel={() => {
            actions.deleteCategory.reset();
            actions.deleteProduct.reset();
            setCatalogDelete(null);
          }}
          onConfirm={() => void deleteSelectedCatalogItem()}
        />
      )}

      {catalogTab === "cafes" && (
        <CafeCatalogSection canEdit={canEdit} search={catalogSearch} />
      )}

      {catalogTab === "gifts" && <Suspense fallback={<p>{i18nText("Загружаем подарки…")}</p>}><GiftManager canEdit={Boolean(session && ["ADMIN", "SUPER_ADMIN"].includes(session.user.role))} /></Suspense>}

      {catalogTab === "printers" && (
        <>
          <ReceiptPrinterRegistry
            printers={receiptPrinters.data ?? []}
            canEdit={canEdit}
            isLoading={receiptPrinters.isPending}
            isPending={
              actions.createReceiptPrinter.isPending ||
              actions.updateReceiptPrinter.isPending ||
              actions.deleteReceiptPrinter.isPending
            }
            error={errorMessage(
              receiptPrinters.error ||
                actions.createReceiptPrinter.error ||
                actions.updateReceiptPrinter.error ||
                actions.deleteReceiptPrinter.error,
            )}
            onRetry={() => void receiptPrinters.refetch()}
            onCreate={(body) => actions.createReceiptPrinter.mutateAsync(body)}
            onUpdate={(id, body) =>
              actions.updateReceiptPrinter.mutateAsync({ id, body })
            }
            onDelete={(id) => actions.deleteReceiptPrinter.mutateAsync(id)}
          />

          <form
            className="table-card receipt-print-settings-card"
            data-testid="receipt-print-settings-form"
            noValidate
            onSubmit={handleReceiptPrintSettingsSubmit(
              submitReceiptPrintSettings,
            )}
          >
            <div className="receipt-print-settings-copy">
              <h2>{i18nText("Главный чековый аппарат")}</h2>
              <p>
                {i18nText("Получает полные чеки со всеми блюдами. Кухонные копии ниже маршрутизируются отдельно по категориям.")}</p>
            </div>
            <div className="receipt-print-settings-controls">
              <label>
                <span>{i18nText("Главный аппарат")}</span>
                <select
                  data-testid="main-receipt-printer-select"
                  {...registerReceiptPrintSettings("mainPrinterId")}
                  aria-invalid={Boolean(
                    receiptPrintSettingsErrors.mainPrinterId,
                  )}
                  disabled={!canEdit || receiptPrintSettings.isPending}
                >
                  <option value="">{i18nText("Не печатать главный чек")}</option>
                  {(receiptPrinters.data ?? []).map((printer) => (
                    <option
                      key={printer.id}
                      value={printer.id}
                      disabled={
                        !printer.isActive &&
                        printer.id !== receiptPrintSettings.data?.mainPrinterId
                      }
                    >
                      {printer.name} · {printer.ipAddress}:{printer.port}
                      {printer.isActive ? "" : i18nText(" · отключён")}
                    </option>
                  ))}
                </select>
                <FormFieldError
                  message={i18nText(receiptPrintSettingsErrors.mainPrinterId?.message)}
                />
              </label>
              <label>
                <span>{i18nText("Копий на главной кассе")}</span>
                <input
                  data-testid="main-receipt-copies"
                  type="number"
                  min="1"
                  max="3"
                  {...registerReceiptPrintSettings("mainCopies", {
                    valueAsNumber: true,
                  })}
                  disabled={!canEdit || receiptPrintSettings.isPending}
                />
                <FormFieldError
                  message={i18nText(receiptPrintSettingsErrors.mainCopies?.message)}
                />
              </label>
              <div className="receipt-print-settings-actions">
                {receiptPrintSettings.isError && (
                  <button
                    aria-label={i18nText("Повторить загрузку")}
                    title={i18nText("Повторить загрузку")}
                    className="text-button compact icon-action-button"
                    data-testid="main-receipt-printer-retry"
                    type="button"
                    onClick={() => void receiptPrintSettings.refetch()}
                  >
                    <HugeiconsIcon
                      icon={Refresh01Icon}
                      size={16}
                      strokeWidth={1.8}
                    />
                  </button>
                )}
                {canEdit && (
                  <>
                    <button
                      aria-label={i18nText("Убрать аппарат")}
                      title={i18nText("Убрать аппарат")}
                      className="text-button compact icon-action-button"
                      data-testid="main-receipt-printer-clear"
                      disabled={
                        (!receiptPrintSettings.data?.mainPrinterId &&
                          !receiptPrintSettings.data?.mainPrinterIp) ||
                        actions.updateReceiptPrintSettings.isPending
                      }
                      type="button"
                      onClick={() =>
                        actions.updateReceiptPrintSettings.mutate({
                          mainPrinterId: null,
                        })
                      }
                    >
                      <HugeiconsIcon
                        icon={PrinterOffIcon}
                        size={16}
                        strokeWidth={1.8}
                      />
                    </button>
                    <button
                      aria-label={i18nText("Сохранить аппарат")}
                      title={i18nText("Сохранить аппарат")}
                      className="primary-button compact icon-action-button"
                      data-testid="main-receipt-printer-save"
                      disabled={actions.updateReceiptPrintSettings.isPending}
                    >
                      <HugeiconsIcon
                        icon={FloppyDiskIcon}
                        size={16}
                        strokeWidth={1.8}
                      />
                    </button>
                  </>
                )}
              </div>
            </div>
          </form>

          <CategoryReceiptRoutes
            categories={categories.data ?? []}
            printers={receiptPrinters.data ?? []}
            canEdit={canEdit}
            isLoading={categories.isPending}
            isPending={
              actions.updateCategory.isPending ||
              actions.deleteCategory.isPending
            }
            onRetry={() => void categories.refetch()}
            onSave={async (category, values) => {
              await actions.updateCategory.mutateAsync({
                id: category.id,
                body: buildCategoryPrinterUpdate(
                  category,
                  values.receiptPrinterId,
                  values.receiptMode,
                  values.isDrink,
                  values.isOrderable,
                ),
              });
            }}
            onClear={async (category) => {
              await actions.updateCategory.mutateAsync({
                id: category.id,
                body: buildCategoryPrinterUpdate(category, ""),
              });
            }}
            onDelete={(category) => {
              actions.deleteCategory.reset();
              setCatalogDelete({
                kind: "category",
                id: category.id,
                name: category.name,
                productCount: category.productCount,
              });
            }}
            onToggleActive={(category) => {
              actions.updateCategory.mutate({
                id: category.id,
                body: buildCategoryVisibilityUpdate(category),
              });
            }}
          />
        </>
      )}

      {showCategoryForm && (
        <div
          className="modal-backdrop catalog-editor-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) {
              setShowCategoryForm(false);
              setCategoryEdit(null);
              resetCategory();
            }
          }}
        >
          <form
            className="editor-card catalog-editor-modal catalog-category-modal"
            data-testid="category-form"
            noValidate
            onSubmit={handleCategorySubmit(submitCategory)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-editor-title"
          >
            <div className="editor-title catalog-editor-title">
              <div>
                <h2 id="category-editor-title">
                  {categoryEdit ? i18nText("Изменить категорию") : i18nText("Новая категория")}
                </h2>
              </div>
              <button
                className="catalog-editor-close"
                data-testid="category-form-close"
                type="button"
                aria-label={i18nText("Закрыть редактор категории")}
                onClick={() => {
                  setShowCategoryForm(false);
                  setCategoryEdit(null);
                  resetCategory();
                }}
              >
                ×
              </button>
            </div>
            <div className="form-grid">
              <label>
                <span>{i18nText("Кафе")}</span>
                <select
                  data-testid="category-cafe"
                  {...registerCategory("cafeId")}
                  aria-invalid={Boolean(categoryErrors.cafeId)}
                >
                  <option value="">{i18nText("Выберите кафе")}</option>
                  {(cafes.data ?? []).map((cafe) => (
                    <option key={cafe.id} value={cafe.id}>
                      {cafe.name}
                      {cafe.isActive ? "" : i18nText(" · скрыто")}
                    </option>
                  ))}
                </select>
                <small>
                  {i18nText("Смена кафе переносит категорию вместе со всеми блюдами.")}</small>
                <FormFieldError message={i18nText(categoryErrors.cafeId?.message)} />
              </label>
              <label>
                <span>{i18nText("Название")}</span>
                <input
                  data-testid="category-name"
                  {...registerCategory("name")}
                  aria-invalid={Boolean(categoryErrors.name)}
                  maxLength={100}
                />
                <FormFieldError message={i18nText(categoryErrors.name?.message)} />
              </label>
              <label>
                <span>{i18nText("Кухонный аппарат")}</span>
                <select
                  data-testid="category-receipt-printer-select"
                  {...registerCategory("receiptPrinterId")}
                  aria-invalid={Boolean(categoryErrors.receiptPrinterId)}
                >
                  <option value="">{i18nText("Без кухонного аппарата")}</option>
                  {(receiptPrinters.data ?? []).map((printer) => (
                    <option
                      key={printer.id}
                      value={printer.id}
                      disabled={
                        !printer.isActive &&
                        printer.id !== categoryEdit?.receiptPrinterId
                      }
                    >
                      {printer.name} · {printer.ipAddress}:{printer.port}
                      {printer.isActive ? "" : i18nText(" · отключён")}
                    </option>
                  ))}
                </select>
                <FormFieldError
                  message={i18nText(categoryErrors.receiptPrinterId?.message)}
                />
                <small>
                  {i18nText("Все блюда категории наследуют этот аппарат, если у блюда не указан собственный аппарат.")}</small>
              </label>
              <label>
                <span>{i18nText("Порядок")}</span>
                <input
                  data-testid="category-sort-order"
                  {...registerCategory("sortOrder", { valueAsNumber: true })}
                  aria-invalid={Boolean(categoryErrors.sortOrder)}
                  type="number"
                />
                <FormFieldError message={i18nText(categoryErrors.sortOrder?.message)} />
              </label>
              <label>
                <span>{i18nText("Изображение до 5 МБ")}</span>
                <input
                  data-testid="category-image"
                  {...registerCategory("image")}
                  type="file"
                  accept="image/*"
                />
              </label>
              <label className="check-field">
                <input
                  data-testid="category-active"
                  {...registerCategory("isActive")}
                  type="checkbox"
                />
                {i18nText("Активна")}</label>
              <div className="catalog-orderable-field">
                <label className="check-field">
                  <input
                    aria-describedby="category-orderable-hint"
                    data-testid="category-orderable"
                    {...registerCategory("isOrderable")}
                    type="checkbox"
                  />
                  {i18nText("Можно заказать")}</label>
                <small id="category-orderable-hint">
                  {i18nText("Если выключено, клиенты видят блюда в приложении, но не могут их заказать")}
                </small>
              </div>
            </div>
            <button
              className="primary-button"
              data-testid="category-save"
              disabled={
                actions.uploadImage.isPending ||
                actions.createCategory.isPending ||
                actions.updateCategory.isPending
              }
            >
              {i18nText("Сохранить категорию")}</button>
          </form>
        </div>
      )}

      {showProductForm && (
        <div
          className="modal-backdrop catalog-editor-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) {
              setShowProductForm(false);
              setProductEdit(null);
              setStoredProductImages([]);
              setSelectedProductFiles([]);
              setProductImageError("");
              resetProduct();
            }
          }}
        >
          <form
            className="editor-card catalog-editor-modal"
            data-testid="product-form"
            noValidate
            onSubmit={handleProductSubmit(submitProduct)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-editor-title"
          >
            <div className="editor-title catalog-editor-title">
              <div>
                <h2 id="product-editor-title">
                  {productEdit ? i18nText("Изменить блюдо") : i18nText("Новое блюдо")}
                </h2>
              </div>
              <button
                className="catalog-editor-close"
                data-testid="product-form-close"
                type="button"
                aria-label={i18nText("Закрыть редактор блюда")}
                onClick={() => {
                  setShowProductForm(false);
                  setProductEdit(null);
                  setStoredProductImages([]);
                  setSelectedProductFiles([]);
                  setProductImageError("");
                  resetProduct();
                }}
              >
                ×
              </button>
            </div>
            <div className="form-grid">
              <label>
                <span>{i18nText("Категория")}</span>
                <select
                  data-testid="product-category"
                  {...registerProduct("categoryId")}
                  aria-invalid={Boolean(productErrors.categoryId)}
                >
                  {(categories.data ?? []).map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.cafe.name} · {category.name}
                    </option>
                  ))}
                </select>
                <FormFieldError message={i18nText(productErrors.categoryId?.message)} />
              </label>
              <label>
                <span>{i18nText("Название")}</span>
                <input
                  data-testid="product-name"
                  {...registerProduct("name")}
                  aria-invalid={Boolean(productErrors.name)}
                />
                <FormFieldError message={i18nText(productErrors.name?.message)} />
              </label>
              {extraCategoryOptions.length > 0 && (
                <fieldset className="product-extra-categories wide-field">
                  <legend>{i18nText("Показывать также в категориях")}</legend>
                  <small>
                    {i18nText("Чек и отчёты считаются по основной категории. Заказать блюдо можно только из категорий, где включён заказ.")}
                  </small>
                  <div>
                    {extraCategoryOptions.map((category) => (
                      <label key={category.id}>
                        <input
                          type="checkbox"
                          data-testid={`product-extra-category-${category.id}`}
                          checked={watchedExtraCategoryIds.includes(category.id)}
                          onChange={(event) =>
                            setProductValue(
                              "extraCategoryIds",
                              event.target.checked
                                ? [...watchedExtraCategoryIds, category.id]
                                : watchedExtraCategoryIds.filter(
                                    (id) => id !== category.id,
                                  ),
                              { shouldDirty: true },
                            )
                          }
                        />
                        <span>
                          {category.cafe.name} · {category.name}
                          {category.isOrderable
                            ? ""
                            : ` · ${i18nText("только просмотр")}`}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <label>
                <span>{i18nText("Как продаётся блюдо")}</span>
                <select
                  data-testid="product-pricing-type"
                  {...registerProduct("pricingType", {
                    onChange(event) {
                      if (event.target.value === "FIXED") {
                        replaceProductVariants([]);
                        setProductValue("variantLabel", "", {
                          shouldDirty: true,
                        });
                      }
                    },
                  })}
                >
                  <option value="FIXED">{i18nText("Одна цена")}</option>
                  <option value="VARIANT">{i18nText("Несколько вариантов")}</option>
                </select>
                <small>
                  {i18nText("Варианты подходят для размера, начинки или способа нарезки.")}</small>
              </label>
              {watchedPricingType === "FIXED" && (
                <label>
                  <span>{i18nText("Цена TMT")}</span>
                  <input
                    data-testid="product-price"
                    {...registerProduct("price", { valueAsNumber: true })}
                    aria-invalid={Boolean(productErrors.price)}
                    type="number"
                    min="0"
                    step="0.01"
                  />
                  <FormFieldError message={i18nText(productErrors.price?.message)} />
                  <small>{i18nText("Полная цена блюда без вариантов.")}</small>
                </label>
              )}
              <label>
                <span>{i18nText("Время приготовления, минут")}</span>
                <input
                  data-testid="product-preparation-minutes"
                  type="number"
                  min="0"
                  max="1440"
                  {...registerProduct("preparationMinutes", {
                    valueAsNumber: true,
                  })}
                  aria-invalid={Boolean(productErrors.preparationMinutes)}
                />
                <FormFieldError
                  message={i18nText(productErrors.preparationMinutes?.message)}
                />
                <small>
                  {i18nText("Чек для быстрого блюда выйдет позже, чтобы блюда были готовы одновременно.")}</small>
              </label>
              <label>
                <span>{i18nText("Баллы за одно блюдо")}</span>
                <input
                  data-testid="product-loyalty-points"
                  type="text"
                  inputMode="decimal"
                  {...registerProduct("loyaltyPoints", {
                    setValueAs: (value: string | number) => {
                      if (typeof value === "number") return value;
                      return value.trim() ? Number(value.replace(",", ".")) : Number.NaN;
                    },
                  })}
                  aria-invalid={Boolean(productErrors.loyaltyPoints)}
                />
                <small>{i18nText("От 0,01 до 100 000 баллов, например 0,65.")}</small>
                <FormFieldError message={i18nText(productErrors.loyaltyPoints?.message)} />
              </label>
              <label>
                <span>{i18nText("Свой чековый аппарат")}</span>
                <select
                  data-testid="product-receipt-printer-select"
                  {...registerProduct("receiptPrinterId")}
                  aria-invalid={Boolean(productErrors.receiptPrinterId)}
                >
                  <option value="">{i18nText("Наследовать аппарат категории")}</option>
                  {(receiptPrinters.data ?? []).map((printer) => (
                    <option
                      key={printer.id}
                      value={printer.id}
                      disabled={
                        !printer.isActive &&
                        printer.id !== productEdit?.receiptPrinterId
                      }
                    >
                      {printer.name} · {printer.ipAddress}:{printer.port}
                      {printer.isActive ? "" : i18nText(" · отключён")}
                    </option>
                  ))}
                </select>
                <FormFieldError
                  message={i18nText(productErrors.receiptPrinterId?.message)}
                />
                <small>
                  {i18nText("Необязательно. Выбранный аппарат полностью заменяет аппарат категории: блюдо печатается только здесь. Пустой выбор наследует аппарат категории.")}</small>
              </label>
              <label>
                <span>{i18nText("Порядок")}</span>
                <input
                  data-testid="product-sort-order"
                  {...registerProduct("sortOrder", { valueAsNumber: true })}
                  aria-invalid={Boolean(productErrors.sortOrder)}
                  type="number"
                />
                <FormFieldError message={i18nText(productErrors.sortOrder?.message)} />
              </label>
              {watchedPricingType === "VARIANT" && (
                <section
                  className="wide-field product-variants-editor"
                  data-testid="product-variants-editor"
                >
                  <div className="product-variants-heading">
                    <div>
                      <strong>{i18nText("Варианты блюда")}</strong>
                      <small>
                        {i18nText("Размер пиццы, способ нарезки или любой другой выбор с отдельной ценой и фотографиями.")}</small>
                    </div>
                    <button
                      className="secondary-button compact"
                      data-testid="product-variant-add"
                      type="button"
                      onClick={() =>
                        appendProductVariant({
                          name: "",
                          description: "",
                          price: getProductValues("price") || 0,
                          sortOrder: productVariantFields.length,
                          isActive: true,
                          imageUrls: [],
                          imageFiles: undefined,
                        })
                      }
                    >
                      {i18nText("+ Добавить вариант")}</button>
                  </div>
                  {productVariantFields.length > 0 && (
                    <label className="product-variant-label-field">
                      <span>{i18nText("Название выбора для клиента")}</span>
                      <input
                        data-testid="product-variant-label"
                        {...registerProduct("variantLabel")}
                        aria-invalid={Boolean(productErrors.variantLabel)}
                        placeholder={i18nText("Например: Размер или Способ нарезки")}
                        maxLength={80}
                      />
                      <FormFieldError
                        message={i18nText(productErrors.variantLabel?.message)}
                      />
                    </label>
                  )}
                  <div className="product-variant-list">
                    {productVariantFields.map((field, index) => {
                      const variant = watchedProductVariants[index];
                      const storedUrls = variant?.imageUrls ?? [];
                      const selectedFiles = Array.from(
                        (variant?.imageFiles as FileList | undefined) ?? [],
                      );
                      const variantError = productErrors.variants?.[index];
                      const variantTestId = variant?.id ?? field.formKey;
                      return (
                        <article
                          className="product-variant-card"
                          data-testid={`product-variant-card-${variantTestId}`}
                          key={field.formKey}
                        >
                          <header>
                            <strong>{i18nText("Вариант")}{index + 1}</strong>
                            <button
                              className="text-button danger"
                              data-testid={`product-variant-toggle-${variantTestId}`}
                              type="button"
                              onClick={() => {
                                if (variant?.id) {
                                  setProductValue(
                                    `variants.${index}.isActive`,
                                    !variant.isActive,
                                    { shouldDirty: true },
                                  );
                                } else {
                                  removeProductVariant(index);
                                }
                              }}
                            >
                              {variant?.id
                                ? variant.isActive
                                  ? i18nText("Убрать из продажи")
                                  : i18nText("Вернуть в продажу")
                                : i18nText("Удалить")}
                            </button>
                          </header>
                          <div className="product-variant-fields">
                            <label>
                              <span>{i18nText("Название")}</span>
                              <input
                                data-testid={`product-variant-name-${variantTestId}`}
                                {...registerProduct(`variants.${index}.name`)}
                                aria-invalid={Boolean(variantError?.name)}
                                placeholder={i18nText("Маленькая, 25 см")}
                                maxLength={120}
                              />
                              <FormFieldError
                                message={i18nText(variantError?.name?.message)}
                              />
                            </label>
                            <label>
                              <span>{i18nText("Цена TMT")}</span>
                              <input
                                data-testid={`product-variant-price-${variantTestId}`}
                                {...registerProduct(`variants.${index}.price`, {
                                  valueAsNumber: true,
                                })}
                                aria-invalid={Boolean(variantError?.price)}
                                type="number"
                                min="0"
                                step="0.01"
                              />
                              <FormFieldError
                                message={i18nText(variantError?.price?.message)}
                              />
                            </label>
                            <label>
                              <span>{i18nText("Порядок")}</span>
                              <input
                                data-testid={`product-variant-sort-${variantTestId}`}
                                {...registerProduct(
                                  `variants.${index}.sortOrder`,
                                  { valueAsNumber: true },
                                )}
                                aria-invalid={Boolean(variantError?.sortOrder)}
                                type="number"
                              />
                              <FormFieldError
                                message={i18nText(variantError?.sortOrder?.message)}
                              />
                            </label>
                            <label className="check-field">
                              <input
                                data-testid={`product-variant-active-${variantTestId}`}
                                {...registerProduct(
                                  `variants.${index}.isActive`,
                                )}
                                type="checkbox"
                              />
                              {i18nText("В продаже")}</label>
                            <label className="wide-field">
                              <span>{i18nText("Описание варианта (необязательно)")}</span>
                              <input
                                data-testid={`product-variant-description-${variantTestId}`}
                                {...registerProduct(
                                  `variants.${index}.description`,
                                )}
                                aria-invalid={Boolean(
                                  variantError?.description,
                                )}
                                maxLength={300}
                              />
                              <FormFieldError
                                message={i18nText(variantError?.description?.message)}
                              />
                            </label>
                          </div>
                          {storedUrls.length > 0 && (
                            <div className="product-variant-images">
                              {storedUrls.map((url, imageIndex) => (
                                <div key={`${url}-${imageIndex}`}>
                                  <img
                                    src={resolveApiUrl(url)}
                                    alt=""
                                    loading="lazy"
                                    width={88}
                                    height={64}
                                  />
                                  <button
                                    className="text-button"
                                    data-testid={`product-variant-image-remove-${variantTestId}-${imageIndex}`}
                                    type="button"
                                    aria-label={i18nText("Убрать фото варианта {p0}", { p0: imageIndex + 1 })}
                                    onClick={() =>
                                      setProductValue(
                                        `variants.${index}.imageUrls`,
                                        storedUrls.filter(
                                          (_, candidateIndex) =>
                                            candidateIndex !== imageIndex,
                                        ),
                                        { shouldDirty: true },
                                      )
                                    }
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <label
                            className={
                              dragOverKey === `variant-${index}`
                                ? "product-file-picker is-dragging"
                                : "product-file-picker"
                            }
                            onDragOver={(event) => {
                              event.preventDefault();
                              setDragOverKey(`variant-${index}`);
                            }}
                            onDragLeave={(event) => {
                              event.preventDefault();
                              setDragOverKey((key) =>
                                key === `variant-${index}` ? null : key,
                              );
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              setDragOverKey(null);
                              const files = imageFilesFromDrop(event);
                              if (!files.length) return;
                              setProductValue(
                                `variants.${index}.imageFiles`,
                                files,
                                { shouldDirty: true },
                              );
                            }}
                          >
                            <span>
                              {i18nText("Фото варианта:")}{" "}
                              {storedUrls.length + selectedFiles.length}/
                              {MAX_PRODUCT_IMAGES} {i18nText("(или перетащите сюда)")}</span>
                            <input
                              data-testid={`product-variant-images-${variantTestId}`}
                              {...registerProduct(
                                `variants.${index}.imageFiles`,
                              )}
                              type="file"
                              accept="image/*"
                              multiple
                            />
                          </label>
                          {selectedFiles.length > 0 && (
                            <small className="product-variant-file-names">
                              {i18nText("Будут добавлены:")}{" "}
                              {selectedFiles.map(({ name }) => name).join(", ")}
                            </small>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
              <div className="wide-field product-image-editor">
                <div className="product-image-heading">
                  <span>{i18nText("Изображения блюда")}</span>
                  <small>
                    {storedProductImages.length + selectedProductFiles.length}/
                    {MAX_PRODUCT_IMAGES}{i18nText(". Первое изображение будет главным.")}</small>
                </div>
                {storedProductImages.length > 0 && (
                  <div className="product-image-grid">
                    {storedProductImages.map((image, index) => (
                      <article className="product-image-card" key={image.id}>
                        <img
                          src={resolveApiUrl(image.url)}
                          alt={image.alt ?? ""}
                          loading="lazy"
                          width={160}
                          height={110}
                        />
                        <div>
                          <small>
                            {index === 0 ? i18nText("Главное") : i18nText("Фото {p0}", { p0: index + 1 })}
                          </small>
                          <button
                            className="text-button"
                            type="button"
                            aria-label={i18nText("Убрать изображение {p0}", { p0: index + 1 })}
                            onClick={() =>
                              setStoredProductImages((images) =>
                                images.filter(({ id }) => id !== image.id),
                              )
                            }
                          >
                            {i18nText("Убрать")}</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                <label
                  className={
                    dragOverKey === "product"
                      ? "product-file-picker is-dragging"
                      : "product-file-picker"
                  }
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragOverKey("product");
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    setDragOverKey((key) => (key === "product" ? null : key));
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOverKey(null);
                    const files = imageFilesFromDrop(event);
                    if (!files.length) return;
                    if (
                      !canAddProductImages(
                        storedProductImages.length,
                        files.length,
                      )
                    ) {
                      setSelectedProductFiles([]);
                      setProductImageError(
                        i18nText("Можно сохранить не больше {p0} изображений.", { p0: MAX_PRODUCT_IMAGES }),
                      );
                      return;
                    }
                    setSelectedProductFiles(files);
                    setProductImageError("");
                  }}
                >
                  <span>{i18nText("Добавить файлы до 5 МБ каждый или перетащите сюда")}</span>
                  <input
                    data-testid="product-images"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      if (
                        !canAddProductImages(
                          storedProductImages.length,
                          files.length,
                        )
                      ) {
                        setSelectedProductFiles([]);
                        setProductImageError(
                          i18nText("Можно сохранить не больше {p0} изображений.", { p0: MAX_PRODUCT_IMAGES }),
                        );
                        event.currentTarget.value = "";
                        return;
                      }
                      setSelectedProductFiles(files);
                      setProductImageError("");
                    }}
                  />
                </label>
                {selectedProductFiles.length > 0 && (
                  <div className="selected-product-files" aria-live="polite">
                    {selectedProductFiles.map((file, index) => (
                      <span
                        key={`${file.name}-${file.size}-${file.lastModified}`}
                      >
                        {storedProductImages.length === 0 && index === 0
                          ? i18nText("Главное: ")
                          : ""}
                        {file.name}
                        <button
                          className="text-button"
                          type="button"
                          aria-label={i18nText("Убрать выбранный файл {p0}", { p0: file.name })}
                          onClick={() =>
                            setSelectedProductFiles((files) =>
                              files.filter((candidate) => candidate !== file),
                            )
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <label className="wide-field">
                <span>{i18nText("Описание")}</span>
                <textarea
                  data-testid="product-description"
                  {...registerProduct("description")}
                  aria-invalid={Boolean(productErrors.description)}
                  rows={3}
                  maxLength={4000}
                />
                <FormFieldError message={i18nText(productErrors.description?.message)} />
              </label>
              <label className="check-field">
                <input
                  data-testid="product-active"
                  {...registerProduct("isActive")}
                  type="checkbox"
                />
                {i18nText("В продаже")}</label>
            </div>
            <button
              className="primary-button"
              data-testid="product-save"
              disabled={
                actions.uploadImages.isPending ||
                actions.createProduct.isPending ||
                actions.updateProduct.isPending
              }
            >
              {i18nText("Сохранить блюдо")}</button>
          </form>
        </div>
      )}

      <div className="split-tables">
        {catalogTab === "categories" && (
          <article className="table-card">
            <div className="card-title">
              <h2>{i18nText("Категории")}</h2>
              <span>
                {filteredCategories.length}
                {hasSearch ? ` / ${categories.data?.length ?? 0}` : ""}
              </span>
            </div>
            <AsyncPanel
              pending={categories.isPending}
              error={categories.error}
              onRetry={() => void categories.refetch()}
            >
              <DataTable
                columns={categoryColumns}
                data={filteredCategories}
                getRowId={(category) => category.id}
                empty={i18nText("Категорий пока нет")}
                label={i18nText("Категории каталога")}
              />
            </AsyncPanel>
          </article>
        )}
        {catalogTab === "products" && (
          <article className="table-card catalog-products-table">
            <div className="card-title">
              <div>
                <h2>{i18nText("Блюда по категориям")}</h2>
                <small>{productGroups.length} {i18nText("групп")}</small>
              </div>
              <div className="catalog-accordion-actions">
                <span>
                  {filteredProducts.length}
                  {hasSearch || catalogCafeFilter || productCategoryFilter
                    ? ` / ${totalProductCount}`
                    : ""}
                </span>
                <button
                  className="text-button compact"
                  data-testid="catalog-product-groups-collapse"
                  disabled={!expandedProductGroupCount}
                  type="button"
                  onClick={() => setExpandedProductGroups(new Set())}
                >
                  {i18nText("Свернуть все")}</button>
                <button
                  className="text-button compact"
                  data-testid="catalog-product-groups-expand"
                  disabled={
                    !productGroups.length ||
                    expandedProductGroupCount === productGroups.length
                  }
                  type="button"
                  onClick={() => setExpandedProductGroups("all")}
                >
                  {i18nText("Раскрыть все")}</button>
              </div>
            </div>
            <AsyncPanel
              pending={products.isPending}
              error={products.error}
              onRetry={() => void products.refetch()}
            >
              {productGroups.length ? (
                <div
                  className="catalog-product-groups"
                  data-testid="catalog-product-groups"
                >
                  {productGroups.map((group, groupIndex) => {
                    const isExpanded =
                      expandedProductGroups === "all" ||
                      (expandedProductGroups === null
                        ? groupIndex === 0
                        : expandedProductGroups.has(group.id));
                    const panelId = `catalog-product-group-panel-${group.id}`;
                    return (
                      <section
                        className="catalog-product-group"
                        data-testid={`catalog-product-group-${group.id}`}
                        key={group.id}
                      >
                        <header className="catalog-product-group-head">
                          <button
                            aria-controls={panelId}
                            aria-expanded={isExpanded}
                            className="catalog-product-group-toggle"
                            data-testid={`catalog-product-group-toggle-${group.id}`}
                            type="button"
                            onClick={() => toggleProductGroup(group.id)}
                          >
                            <span className="catalog-product-group-title">
                              <strong>{group.name}</strong>
                              <small>
                                {group.products[0]?.category?.cafe.name}
                              </small>
                              {!group.isActive && (
                                <small>{i18nText("Категория скрыта")}</small>
                              )}
                            </span>
                            <span className="catalog-product-group-meta">
                              <span>{group.products.length}</span>
                              <span
                                aria-hidden="true"
                                className="catalog-product-group-chevron"
                              >
                                ⌄
                              </span>
                            </span>
                          </button>
                        </header>
                        {isExpanded && (
                          <div
                            data-testid={`catalog-product-group-panel-${group.id}`}
                            id={panelId}
                          >
                            <DataTable
                              columns={productColumns}
                              data={group.products}
                              getRowId={(product) => product.id}
                              label={i18nText("Блюда категории {p0}", { p0: group.name })}
                            />
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="async-state">{i18nText("Подходящих блюд нет")}</div>
              )}
            </AsyncPanel>
          </article>
        )}
      </div>
    </section>
  );
}
