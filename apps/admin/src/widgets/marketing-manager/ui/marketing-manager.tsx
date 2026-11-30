import { useI18n, presentationLocale } from "@/src/shared/i18n";
import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import {
  useAdminBanners,
  useAdminPromos,
  type Banner,
  type Promo,
} from "@/src/entities/marketing";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { useAdminCategories, useAdminProducts } from "@/src/entities/catalog";
import { useCatalogActions } from "@/src/features/catalog-management";
import { useMarketingActions } from "@/src/features/marketing-management";
import { resolveApiUrl } from "@/src/shared/api/api-client";
import { useSession } from "@/src/shared/auth";
import { FormFieldError, toIsoDateTime } from "@/src/shared/forms";
import {
  AsyncPanel,
  ConfirmDeleteDialog,
  DataTable,
  EditIcon,
  PowerIcon,
  TrashIcon,
} from "@/src/shared/ui";
import {
  bannerFormSchema,
  promoFormSchema,
  type BannerFormInput,
  type BannerFormValues,
  type PromoFormInput,
  type PromoFormValues,
} from "../model/marketing-forms";

function parseBannerTarget(link: string | null) {
  const match = link?.match(/^app:\/\/(product|category)\/([^/]+)$/);
  return match
    ? { type: match[1] as "product" | "category", id: match[2] }
    : { type: "external" as const, id: "" };
}

function imageFileFromDrop(event: { dataTransfer: DataTransfer }) {
  return Array.from(event.dataTransfer.files ?? []).find((file) =>
    file.type.startsWith("image/"),
  );
}

export function MarketingManager() {
  const { translateMessage: i18nText } = useI18n();
  const { session } = useSession();
  const pageAccess = useMyAdminPageAccess();
  const banners = useAdminBanners();
  const promos = useAdminPromos();
  const marketing = useMarketingActions();
  const media = useCatalogActions();
  const categories = useAdminCategories();
  const products = useAdminProducts();
  const [bannerEdit, setBannerEdit] = useState<Banner | null>(null);
  const [bannerDelete, setBannerDelete] = useState<Banner | null>(null);
  const [promoEdit, setPromoEdit] = useState<Promo | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showPromo, setShowPromo] = useState(false);
  const [bannerTargetType, setBannerTargetType] = useState<"external" | "product" | "category">("external");
  const [bannerTargetId, setBannerTargetId] = useState("");
  const [selectedBannerFile, setSelectedBannerFile] = useState<File | null>(null);
  const [bannerDragOver, setBannerDragOver] = useState(false);
  const {
    register: registerBanner,
    handleSubmit: handleBannerSubmit,
    reset: resetBanner,
    setError: setBannerError,
    formState: { errors: bannerErrors },
  } = useForm<BannerFormInput, unknown, BannerFormValues>({
    resolver: zodResolver(bannerFormSchema),
    mode: "onBlur",
    defaultValues: {
      title: "",
      subtitle: "",
      link: "",
      sortOrder: 0,
      startsAt: "",
      endsAt: "",
      isActive: true,
    },
  });
  const {
    register: registerPromo,
    handleSubmit: handlePromoSubmit,
    reset: resetPromo,
    formState: { errors: promoErrors },
  } = useForm<PromoFormInput, unknown, PromoFormValues>({
    resolver: zodResolver(promoFormSchema),
    mode: "onBlur",
    defaultValues: {
      code: "",
      type: "PERCENT",
      value: 0,
      minOrderAmount: undefined,
      maxDiscountAmount: undefined,
      totalUsageLimit: undefined,
      perUserLimit: 1,
      startsAt: "",
      endsAt: "",
      isActive: true,
    },
  });
  const canEdit = Boolean(
    session &&
      (["ADMIN", "SUPER_ADMIN"].includes(session.user.role) ||
        pageAccess.data?.allowedPages.includes("MARKETING")),
  );

  const bannerColumns = useMemo<ColumnDef<Banner, unknown>[]>(
    () => [
      {
        header: i18nText("Баннер"),
        cell: ({ row }) => (
          <div className="media-cell">
            <img
              src={resolveApiUrl(row.original.imageUrl)}
              alt=""
              loading="lazy"
              width={72}
              height={48}
            />
            <div className="primary-cell">
              <strong>{i18nText(row.original.title)}</strong>
              <small>{row.original.subtitle || i18nText("Без подзаголовка")}</small>
            </div>
          </div>
        ),
      },
      { header: i18nText("Порядок"), accessorKey: "sortOrder" },
      {
        header: i18nText("Период"),
        cell: ({ row }) => (
          <span className="muted">
            {row.original.startsAt
              ? new Date(row.original.startsAt).toLocaleDateString(presentationLocale())
              : i18nText("сейчас")}{" "}
            —{" "}
            {row.original.endsAt
              ? new Date(row.original.endsAt).toLocaleDateString(presentationLocale())
              : i18nText("без срока")}
          </span>
        ),
      },
      {
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span className={row.original.isActive ? "enabled" : "disabled"}>
            {row.original.isActive ? i18nText("Показывается") : i18nText("Выключен")}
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
                onClick={() => {
                  setBannerEdit(row.original);
                  const target = parseBannerTarget(row.original.link);
                  setBannerTargetType(target.type);
                  setBannerTargetId(target.id);
                  setSelectedBannerFile(null);
                  resetBanner({
                    title: row.original.title,
                    subtitle: row.original.subtitle ?? "",
                    link: row.original.link ?? "",
                    sortOrder: row.original.sortOrder,
                    startsAt: row.original.startsAt?.slice(0, 16) ?? "",
                    endsAt: row.original.endsAt?.slice(0, 16) ?? "",
                    isActive: row.original.isActive,
                  });
                  setShowBanner(true);
                }}
              >
                <EditIcon />
              </button>
              <button
                aria-label={row.original.isActive ? i18nText("Выключить") : i18nText("Включить")}
                title={row.original.isActive ? i18nText("Выключить") : i18nText("Включить")}
                className="text-button row-icon-button"
                data-testid={`banner-toggle-${row.original.id}`}
                disabled={marketing.updateBanner.isPending}
                type="button"
                onClick={() =>
                  marketing.updateBanner.mutate({
                    id: row.original.id,
                    body: { isActive: !row.original.isActive },
                  })
                }
              >
                <PowerIcon />
              </button>
              <button
                aria-label={i18nText("Удалить")}
                title={i18nText("Удалить")}
                className="danger-button compact row-icon-button"
                data-testid={`banner-delete-open-${row.original.id}`}
                disabled={marketing.deleteBanner.isPending}
                type="button"
                onClick={() => {
                  marketing.deleteBanner.reset();
                  setBannerDelete(row.original);
                }}
              >
                <TrashIcon />
              </button>
            </div>
          ),
      },
    ],
    [
      canEdit,
      marketing.deleteBanner,
      marketing.updateBanner,
      resetBanner,
      i18nText,
    ],
  );

  const promoColumns = useMemo<ColumnDef<Promo, unknown>[]>(
    () => [
      {
        header: i18nText("Промокод"),
        cell: ({ row }) => (
          <div className="primary-cell">
            <strong className="code-value">{row.original.code}</strong>
            <small>
              {i18nText("использован")}{row.original.usedCount}
              {row.original.totalUsageLimit
                ? ` / ${row.original.totalUsageLimit}`
                : i18nText(" раз")}
            </small>
          </div>
        ),
      },
      {
        header: i18nText("Скидка"),
        cell: ({ row }) =>
          row.original.type === "PERCENT"
            ? `${row.original.value}%`
            : `${row.original.value} TMT`,
      },
      {
        header: i18nText("Минимум"),
        cell: ({ row }) =>
          row.original.minOrderAmount
            ? `${row.original.minOrderAmount} TMT`
            : i18nText("Нет"),
      },
      {
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span className={row.original.isActive ? "enabled" : "disabled"}>
            {row.original.isActive ? i18nText("Активен") : i18nText("Выключен")}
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
                onClick={() => {
                  setPromoEdit(row.original);
                  resetPromo({
                    code: row.original.code,
                    type: row.original.type,
                    value: Number(row.original.value),
                    minOrderAmount:
                      row.original.minOrderAmount === null
                        ? undefined
                        : Number(row.original.minOrderAmount),
                    maxDiscountAmount:
                      row.original.maxDiscountAmount === null
                        ? undefined
                        : Number(row.original.maxDiscountAmount),
                    totalUsageLimit: row.original.totalUsageLimit ?? undefined,
                    perUserLimit: row.original.perUserLimit,
                    startsAt: row.original.startsAt?.slice(0, 16) ?? "",
                    endsAt: row.original.endsAt?.slice(0, 16) ?? "",
                    isActive: row.original.isActive,
                  });
                  setShowPromo(true);
                }}
              >
                <EditIcon />
              </button>
              <button
                aria-label={row.original.isActive ? i18nText("Выключить") : i18nText("Включить")}
                title={row.original.isActive ? i18nText("Выключить") : i18nText("Включить")}
                className="text-button row-icon-button"
                onClick={() =>
                  marketing.updatePromo.mutate({
                    id: row.original.id,
                    body: {
                      perUserLimit: row.original.perUserLimit,
                      isActive: !row.original.isActive,
                    },
                  })
                }
              >
                <PowerIcon />
              </button>
            </div>
          ),
      },
    ],
    [canEdit, marketing.updatePromo, resetPromo, i18nText],
  );

  async function submitBanner(values: BannerFormValues) {
    let imageUrl = bannerEdit?.imageUrl;
    if (selectedBannerFile) {
      imageUrl = (await media.uploadImage.mutateAsync(selectedBannerFile)).url;
    }
    if (!imageUrl) {
      setBannerError("image", { message: i18nText("Выберите изображение баннера") });
      return;
    }
    const body = {
      title: values.title,
      subtitle: values.subtitle,
      imageUrl,
      link: bannerTargetType === "external"
          ? values.link
          : bannerTargetId
          ? `app://${bannerTargetType}/${bannerTargetId}`
          : "",
      sortOrder: values.sortOrder,
      isActive: values.isActive,
      startsAt: toIsoDateTime(values.startsAt),
      endsAt: toIsoDateTime(values.endsAt),
    };
    if (bannerEdit) {
      await marketing.updateBanner.mutateAsync({
        id: bannerEdit.id,
        body,
      });
    } else {
      await marketing.createBanner.mutateAsync(body);
    }
    closeBannerEditor();
  }

  async function submitPromo(values: PromoFormValues) {
    const body = {
      ...values,
      startsAt: toIsoDateTime(values.startsAt),
      endsAt: toIsoDateTime(values.endsAt),
    };
    if (promoEdit) {
      await marketing.updatePromo.mutateAsync({
        id: promoEdit.id,
        body,
      });
    } else {
      await marketing.createPromo.mutateAsync(body);
    }
    closePromoEditor();
  }

  function closeBannerEditor() {
    setShowBanner(false);
    setBannerEdit(null);
    setSelectedBannerFile(null);
    setBannerDragOver(false);
    resetBanner();
  }

  function closePromoEditor() {
    setShowPromo(false);
    setPromoEdit(null);
    resetPromo();
  }

  async function deleteSelectedBanner() {
    if (!bannerDelete) return;
    try {
      await marketing.deleteBanner.mutateAsync(bannerDelete.id);
      if (bannerEdit?.id === bannerDelete.id) {
        setBannerEdit(null);
        setShowBanner(false);
        resetBanner();
      }
      setBannerDelete(null);
    } catch {
      // TanStack Mutation exposes the normalized API error in the dialog.
    }
  }

  const mutationError =
    marketing.createBanner.error ||
    marketing.updateBanner.error ||
    marketing.deleteBanner.error ||
    marketing.createPromo.error ||
    marketing.updatePromo.error ||
    media.uploadImage.error;

  return (
    <section
      className="admin-section marketing-section"
      data-testid="marketing-manager"
    >
      {mutationError && (
        <div className="inline-alert">
          {mutationError instanceof Error ? mutationError.message : ""}
        </div>
      )}

      {bannerDelete && (
        <ConfirmDeleteDialog
          className="marketing-delete-modal"
          dialogTestId="banner-delete-dialog"
          titleId="banner-delete-title"
          title={i18nText("Удалить баннер?")}
          description={i18nText("Баннер «{p0}» исчезнет из админки и клиентских приложений.", { p0: bannerDelete.title })}
          note={i18nText("Запись удаляется навсегда. Файл изображения останется в приватном хранилище и не удалит другие материалы.")}
          error={
            marketing.deleteBanner.error
              ? marketing.deleteBanner.error instanceof Error
                ? marketing.deleteBanner.error.message
                : i18nText("Не удалось удалить баннер")
              : undefined
          }
          isPending={marketing.deleteBanner.isPending}
          cancelTestId="banner-delete-cancel"
          confirmTestId="banner-delete-confirm"
          onCancel={() => {
            marketing.deleteBanner.reset();
            setBannerDelete(null);
          }}
          onConfirm={() => void deleteSelectedBanner()}
        />
      )}

      {showBanner && (
        <div
          className="modal-backdrop marketing-editor-backdrop"
          data-testid="banner-form-backdrop"
          onMouseDown={(event) => {
            if (
              !media.uploadImage.isPending &&
              !marketing.createBanner.isPending &&
              !marketing.updateBanner.isPending &&
              event.target === event.currentTarget
            ) {
              closeBannerEditor();
            }
          }}
        >
          <section
            aria-labelledby="banner-form-title"
            aria-modal="true"
            className="modal marketing-editor-modal"
            role="dialog"
          >
            <form
              className="marketing-editor"
              data-testid="banner-form"
              noValidate
              onSubmit={handleBannerSubmit(submitBanner)}
            >
              <header className="modal-head editor-title marketing-editor-title">
                <div>
                  <h2 id="banner-form-title">
                    {bannerEdit ? i18nText("Изменить баннер") : i18nText("Новый баннер")}
                  </h2>
                  <p>
                    {i18nText("Укажите текст, изображение и переход, который увидит клиент в приложении.")}</p>
                </div>
                <button
                  aria-label={i18nText("Закрыть")}
                  className="modal-close"
                  data-testid="banner-form-close"
                  disabled={
                    media.uploadImage.isPending ||
                    marketing.createBanner.isPending ||
                    marketing.updateBanner.isPending
                  }
                  type="button"
                  onClick={closeBannerEditor}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M6 6l8 8M14 6l-8 8"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.9"
                    />
                  </svg>
                </button>
              </header>
              <div className="form-grid marketing-form-grid">
            <label>
              <span>{i18nText("Заголовок")}</span>
              <input
                data-testid="banner-title"
                {...registerBanner("title")}
                aria-invalid={Boolean(bannerErrors.title)}
                maxLength={160}
              />
              <FormFieldError message={i18nText(bannerErrors.title?.message)} />
            </label>
            <label>
              <span>{i18nText("Подзаголовок")}</span>
              <input
                data-testid="banner-subtitle"
                {...registerBanner("subtitle")}
                aria-invalid={Boolean(bannerErrors.subtitle)}
              />
              <FormFieldError message={i18nText(bannerErrors.subtitle?.message)} />
            </label>
            <label>
              <span>{i18nText("Переход")}</span>
              <select value={bannerTargetType} onChange={(event) => {
                setBannerTargetType(event.target.value as "external" | "product" | "category");
                setBannerTargetId("");
              }}>
                <option value="external">{i18nText("Внешняя ссылка")}</option>
                <option value="product">{i18nText("Открыть блюдо")}</option>
                <option value="category">{i18nText("Открыть категорию")}</option>
              </select>
            </label>
            {bannerTargetType === "external" ? <label>
              <span>{i18nText("Ссылка")}</span>
              <input
                data-testid="banner-link"
                {...registerBanner("link")}
                aria-invalid={Boolean(bannerErrors.link)}
              />
              <FormFieldError message={i18nText(bannerErrors.link?.message)} />
            </label> : <label className="wide-field">
              <span>{bannerTargetType === "product" ? i18nText("Блюдо") : i18nText("Категория")}</span>
              <select value={bannerTargetId} onChange={(event) => setBannerTargetId(event.target.value)}>
                <option value="">{i18nText("Выберите…")}</option>
                {bannerTargetType === "product"
                    ? (products.data ?? []).map((product) => <option key={product.id} value={product.id}>{product.name}</option>)
                    : (categories.data ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>}
            <label>
              <span>{i18nText("Порядок")}</span>
              <input
                data-testid="banner-sort-order"
                {...registerBanner("sortOrder", { valueAsNumber: true })}
                aria-invalid={Boolean(bannerErrors.sortOrder)}
                type="number"
              />
              <FormFieldError message={i18nText(bannerErrors.sortOrder?.message)} />
            </label>
            <label>
              <span>{i18nText("Начало")}</span>
              <input
                data-testid="banner-starts-at"
                {...registerBanner("startsAt")}
                aria-invalid={Boolean(bannerErrors.startsAt)}
                type="datetime-local"
              />
              <FormFieldError message={i18nText(bannerErrors.startsAt?.message)} />
            </label>
            <label>
              <span>{i18nText("Окончание")}</span>
              <input
                data-testid="banner-ends-at"
                {...registerBanner("endsAt")}
                aria-invalid={Boolean(bannerErrors.endsAt)}
                type="datetime-local"
              />
              <FormFieldError message={i18nText(bannerErrors.endsAt?.message)} />
            </label>
            <label className="wide-field">
              <span>{i18nText("Изображение до 5 МБ")}</span>
              <div
                className={
                  bannerDragOver
                    ? "product-file-picker is-dragging"
                    : "product-file-picker"
                }
                onDragOver={(event) => {
                  event.preventDefault();
                  setBannerDragOver(true);
                }}
                onDragLeave={(event) => {
                  event.preventDefault();
                  setBannerDragOver(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setBannerDragOver(false);
                  const file = imageFileFromDrop(event);
                  if (!file) return;
                  setSelectedBannerFile(file);
                }}
              >
                <span>
                  {selectedBannerFile
                    ? selectedBannerFile.name
                    : i18nText("Выберите файл или перетащите сюда")}
                </span>
                <input
                  data-testid="banner-image"
                  aria-invalid={Boolean(bannerErrors.image)}
                  type="file"
                  accept="image/*"
                  onChange={(event) =>
                    setSelectedBannerFile(event.currentTarget.files?.item(0) ?? null)
                  }
                />
              </div>
              <FormFieldError message={i18nText(bannerErrors.image?.message)} />
            </label>
            <label className="check-field">
              <input
                data-testid="banner-active"
                {...registerBanner("isActive")}
                type="checkbox"
              />
              {i18nText("Показывать")}</label>
              </div>
              <footer className="marketing-form-actions">
                <p>{i18nText("Изменения сразу появятся у клиентов.")}</p>
                <div>
                  <button
                    className="secondary-button"
                    disabled={
                      media.uploadImage.isPending ||
                      marketing.createBanner.isPending ||
                      marketing.updateBanner.isPending
                    }
                    type="button"
                    onClick={closeBannerEditor}
                  >
                    {i18nText("Отмена")}</button>
                  <button
                    className="primary-button"
                    data-testid="banner-save"
                    disabled={
                      media.uploadImage.isPending ||
                      marketing.createBanner.isPending ||
                      marketing.updateBanner.isPending
                    }
                  >
                    {i18nText("Сохранить баннер")}</button>
                </div>
              </footer>
            </form>
          </section>
        </div>
      )}

      {showPromo && (
        <div
          className="modal-backdrop marketing-editor-backdrop"
          data-testid="promo-form-backdrop"
          onMouseDown={(event) => {
            if (
              !marketing.createPromo.isPending &&
              !marketing.updatePromo.isPending &&
              event.target === event.currentTarget
            ) {
              closePromoEditor();
            }
          }}
        >
          <section
            aria-labelledby="promo-form-title"
            aria-modal="true"
            className="modal marketing-editor-modal"
            role="dialog"
          >
            <form
              className="marketing-editor"
              data-testid="promo-form"
              noValidate
              onSubmit={handlePromoSubmit(submitPromo)}
            >
              <header className="modal-head editor-title marketing-editor-title">
                <div>
                  <h2 id="promo-form-title">
                    {promoEdit ? i18nText("Изменить промокод") : i18nText("Новый промокод")}
                  </h2>
                  <p>
                    {i18nText("Настройте скидку, лимиты и период действия промокода.")}</p>
                </div>
                <button
                  aria-label={i18nText("Закрыть")}
                  className="modal-close"
                  data-testid="promo-form-close"
                  disabled={
                    marketing.createPromo.isPending ||
                    marketing.updatePromo.isPending
                  }
                  type="button"
                  onClick={closePromoEditor}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M6 6l8 8M14 6l-8 8"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.9"
                    />
                  </svg>
                </button>
              </header>
              <div className="form-grid marketing-form-grid">
            <label>
              <span>{i18nText("Код")}</span>
              <input
                data-testid="promo-code"
                {...registerPromo("code")}
                aria-invalid={Boolean(promoErrors.code)}
                maxLength={40}
              />
              <FormFieldError message={i18nText(promoErrors.code?.message)} />
            </label>
            <label>
              <span>{i18nText("Тип скидки")}</span>
              <select data-testid="promo-type" {...registerPromo("type")}>
                <option value="PERCENT">{i18nText("Процент")}</option>
                <option value="FIXED">{i18nText("Сумма TMT")}</option>
              </select>
              <FormFieldError message={i18nText(promoErrors.type?.message)} />
            </label>
            <label>
              <span>{i18nText("Значение")}</span>
              <input
                data-testid="promo-value"
                {...registerPromo("value", { valueAsNumber: true })}
                aria-invalid={Boolean(promoErrors.value)}
                type="number"
                min="0"
                step="0.01"
              />
              <FormFieldError message={i18nText(promoErrors.value?.message)} />
            </label>
            <label>
              <span>{i18nText("Минимум заказа")}</span>
              <input
                data-testid="promo-min-order"
                {...registerPromo("minOrderAmount", {
                  setValueAs: (value) =>
                    value === "" ? undefined : Number(value),
                })}
                aria-invalid={Boolean(promoErrors.minOrderAmount)}
                type="number"
                min="0"
                step="0.01"
              />
              <FormFieldError message={i18nText(promoErrors.minOrderAmount?.message)} />
            </label>
            <label>
              <span>{i18nText("Максимум скидки")}</span>
              <input
                data-testid="promo-max-discount"
                {...registerPromo("maxDiscountAmount", {
                  setValueAs: (value) =>
                    value === "" ? undefined : Number(value),
                })}
                aria-invalid={Boolean(promoErrors.maxDiscountAmount)}
                type="number"
                min="0"
                step="0.01"
              />
              <FormFieldError
                message={i18nText(promoErrors.maxDiscountAmount?.message)}
              />
            </label>
            <label>
              <span>{i18nText("Общий лимит")}</span>
              <input
                data-testid="promo-total-limit"
                {...registerPromo("totalUsageLimit", {
                  setValueAs: (value) =>
                    value === "" ? undefined : Number(value),
                })}
                aria-invalid={Boolean(promoErrors.totalUsageLimit)}
                type="number"
                min="1"
              />
              <FormFieldError message={i18nText(promoErrors.totalUsageLimit?.message)} />
            </label>
            <label>
              <span>{i18nText("На пользователя")}</span>
              <input
                data-testid="promo-user-limit"
                {...registerPromo("perUserLimit", { valueAsNumber: true })}
                aria-invalid={Boolean(promoErrors.perUserLimit)}
                type="number"
                min="1"
              />
              <FormFieldError message={i18nText(promoErrors.perUserLimit?.message)} />
            </label>
            <label>
              <span>{i18nText("Начало")}</span>
              <input
                data-testid="promo-starts-at"
                {...registerPromo("startsAt")}
                aria-invalid={Boolean(promoErrors.startsAt)}
                type="datetime-local"
              />
              <FormFieldError message={i18nText(promoErrors.startsAt?.message)} />
            </label>
            <label>
              <span>{i18nText("Окончание")}</span>
              <input
                data-testid="promo-ends-at"
                {...registerPromo("endsAt")}
                aria-invalid={Boolean(promoErrors.endsAt)}
                type="datetime-local"
              />
              <FormFieldError message={i18nText(promoErrors.endsAt?.message)} />
            </label>
            <label className="check-field">
              <input
                data-testid="promo-active"
                {...registerPromo("isActive")}
                type="checkbox"
              />
              {i18nText("Активен")}</label>
              </div>
              <footer className="marketing-form-actions">
                <p>{i18nText("Промокод можно отключить в любой момент.")}</p>
                <div>
                  <button
                    className="secondary-button"
                    disabled={
                      marketing.createPromo.isPending ||
                      marketing.updatePromo.isPending
                    }
                    type="button"
                    onClick={closePromoEditor}
                  >
                    {i18nText("Отмена")}</button>
                  <button
                    className="primary-button"
                    data-testid="promo-save"
                    disabled={
                      marketing.createPromo.isPending ||
                      marketing.updatePromo.isPending
                    }
                  >
                    {i18nText("Сохранить промокод")}</button>
                </div>
              </footer>
            </form>
          </section>
        </div>
      )}

      <div className="split-tables marketing-workspace">
        <article className="table-card marketing-panel">
          <div className="card-title">
            <div>
              <h2>{i18nText("Баннеры")}</h2>
              <small>{i18nText("Главные предложения и переходы в приложении.")}</small>
            </div>
            <div className="marketing-panel-actions">
              <span className="marketing-panel-count">
                {banners.data?.length ?? 0}
              </span>
              {canEdit && (
                <button
                  className="secondary-button compact"
                  data-testid="banner-form-open"
                  type="button"
                  onClick={() => {
                    setBannerEdit(null);
                    setBannerTargetType("external");
                    setBannerTargetId("");
                    setSelectedBannerFile(null);
                    resetBanner();
                    setShowBanner(true);
                  }}
                >
                  {i18nText("+ Баннер")}</button>
              )}
            </div>
          </div>
          <AsyncPanel
            pending={banners.isPending}
            error={banners.error}
            onRetry={() => void banners.refetch()}
          >
            <DataTable
              columns={bannerColumns}
              data={banners.data ?? []}
              getRowId={(banner) => banner.id}
              empty={i18nText("Баннеров пока нет")}
              label={i18nText("Баннеры")}
            />
          </AsyncPanel>
        </article>
        <article className="table-card marketing-panel promo-panel-hidden">
          <div className="card-title">
            <div>
              <h2>{i18nText("Промокоды")}</h2>
              <small>{i18nText("Скидки и лимиты использования для заказов.")}</small>
            </div>
            <div className="marketing-panel-actions">
              <span className="marketing-panel-count">
                {promos.data?.length ?? 0}
              </span>
              {canEdit && (
                <button
                  className="primary-button compact"
                  data-testid="promo-form-open"
                  type="button"
                  onClick={() => {
                    setPromoEdit(null);
                    resetPromo();
                    setShowPromo(true);
                  }}
                >
                  {i18nText("+ Промокод")}</button>
              )}
            </div>
          </div>
          <AsyncPanel
            pending={promos.isPending}
            error={promos.error}
            onRetry={() => void promos.refetch()}
          >
            <DataTable
              columns={promoColumns}
              data={promos.data ?? []}
              getRowId={(promo) => promo.id}
              empty={i18nText("Промокодов пока нет")}
              label={i18nText("Промокоды")}
            />
          </AsyncPanel>
        </article>
      </div>
    </section>
  );
}
