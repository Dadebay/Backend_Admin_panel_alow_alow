import { useI18n } from "@/src/shared/i18n";
import { useEffect, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ViewIcon } from "@hugeicons/core-free-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { useAdminGifts, type Gift } from "@/src/entities/loyalty";
import { useLoyaltyActions } from "@/src/features/loyalty-management";
import { resolveApiUrl } from "@/src/shared/api/api-client";
import { FormFieldError } from "@/src/shared/forms";
import { AsyncPanel, ConfirmDeleteDialog, DataTable, EditIcon, TrashIcon } from "@/src/shared/ui";
import "./gift-manager.css";
import { giftFormSchema, type GiftFormInput, type GiftFormValues } from "../model/gift-form";

export function GiftManager({ canEdit }: { canEdit: boolean }) {
  const { translateMessage: i18nText, t } = useI18n();
  const gifts = useAdminGifts();
  const actions = useLoyaltyActions();
  const [editing, setEditing] = useState<Gift | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [viewing, setViewing] = useState<Gift | null>(null);
  const [deleting, setDeleting] = useState<Gift | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const { register, handleSubmit, reset, formState: { errors } } = useForm<GiftFormInput, unknown, GiftFormValues>({
    resolver: zodResolver(giftFormSchema),
    mode: "onBlur",
    defaultValues: { name: "", description: "", pointsCost: 1, stock: "", sortOrder: 0, isActive: true },
  });
  const columns = useMemo<ColumnDef<Gift>[]>(() => [
    { accessorKey: "name", header: t("gift.item"), cell: ({ row }) => <div className="gift-product-cell"><img src={resolveApiUrl(row.original.imageUrl)} alt="" width="52" height="52" loading="lazy" /> <span translate="no">{row.original.name}</span></div> },
    { accessorKey: "pointsCost", header: t("gift.points"), meta: { align: "end" } },
    { id: "stock", header: t("gift.stock"), cell: ({ row }) => row.original.stock === null ? t("gift.unlimited") : row.original.stock },
    { id: "status", header: t("gift.status"), cell: ({ row }) => row.original.isActive ? t("gift.visible") : t("gift.hidden") },
    { id: "actions", header: t("gift.actions"), cell: ({ row }) => {
      const gift = row.original;
      return <div className="gift-row-actions">
        <button type="button" className="secondary-button row-icon-button" aria-label={t("gift.view")} title={t("gift.view")} data-testid={`gift-view-${gift.id}`} onClick={() => setViewing(gift)}>
          <HugeiconsIcon icon={ViewIcon} size={15} strokeWidth={1.8} />
        </button>
        {canEdit && <>
          <button type="button" className="secondary-button row-icon-button" aria-label={t("gift.edit")} title={t("gift.edit")} data-testid={`gift-edit-${gift.id}`} onClick={() => {
            setEditing(gift);
            setImageFile(null);
            setMessage("");
            actions.createGift.reset(); actions.updateGift.reset();
            reset({ name: gift.name, description: gift.description, pointsCost: gift.pointsCost, stock: gift.stock?.toString() ?? "", sortOrder: gift.sortOrder, isActive: gift.isActive });
            setFormOpen(true);
          }}><EditIcon /></button>
          <button type="button" className="secondary-button row-icon-button danger-button" aria-label={t("gift.delete")} title={t("gift.delete")} data-testid={`gift-delete-${gift.id}`} onClick={() => { actions.deleteGift.reset(); setDeleting(gift); }}><TrashIcon /></button>
        </>}
      </div>;
    } },
  ], [actions.createGift, actions.deleteGift, actions.updateGift, canEdit, reset, t]);
  const pending = actions.createGift.isPending || actions.updateGift.isPending || actions.uploadImage.isPending;
  const error = actions.createGift.error || actions.updateGift.error || actions.uploadImage.error;

  useEffect(() => {
    if (!formOpen && !viewing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setFormOpen(false);
      setImageFile(null);
      setViewing(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [formOpen, viewing]);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await actions.deleteGift.mutateAsync(deleting.id);
      setDeleting(null);
      setMessage(t("gift.deleted"));
    } catch {
      /* The error is shown in the dialog. */
    }
  }

  async function save(values: GiftFormValues) {
    setMessage("");
    if (!editing && !imageFile) { setMessage(t("gift.uploadRequired")); return; }
    try {
      const imageUrl = imageFile ? (await actions.uploadImage.mutateAsync(imageFile)).url : editing!.imageUrl;
      const payload = { ...values, imageUrl };
      if (editing) await actions.updateGift.mutateAsync({ id: editing.id, body: { ...payload, version: editing.version } });
      else await actions.createGift.mutateAsync(payload);
      setFormOpen(false);
      setImageFile(null);
      setEditing(null);
      setMessage(t("gift.saved"));
    } catch {
      /* Mutation error is shown below the form. */
    }
  }

  return <section className="table-card gift-manager" data-testid="gift-manager">
    <div className="card-title">
      <div><h2>{t("gift.store")}</h2><p>{t("gift.description")}</p></div>
      {canEdit && <button type="button" className="primary-button" data-testid="gift-create-open" onClick={() => {
        setEditing(null); setImageFile(null); setMessage(""); actions.createGift.reset(); actions.updateGift.reset();
        reset({ name: "", description: "", pointsCost: 1, stock: "", sortOrder: 0, isActive: true }); setFormOpen(true);
      }}>{t("gift.add")}</button>}
    </div>
    {message && <p className="inline-alert" role="status">{i18nText(message)}</p>}
    <AsyncPanel pending={gifts.isPending} error={gifts.error} onRetry={() => void gifts.refetch()}>
      <DataTable columns={columns} data={gifts.data ?? []} getRowId={(gift) => gift.id} empty={t("gift.empty")} label={t("catalogView.gifts")} minWidth={560} />
    </AsyncPanel>
    {formOpen && canEdit && <div className="modal-backdrop" data-testid="gift-form-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setFormOpen(false); setImageFile(null); } }}>
      <section className="modal gift-modal" role="dialog" aria-modal="true" aria-labelledby="gift-form-title">
        <form data-testid="gift-form" noValidate onSubmit={handleSubmit(save)}>
          <header className="modal-head">
            <div><h2 id="gift-form-title">{editing ? t("gift.editTitle") : t("gift.newTitle")}</h2></div>
            <button type="button" className="modal-close" aria-label={t("gift.close")} data-testid="gift-form-close" onClick={() => { setFormOpen(false); setImageFile(null); }}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.9" /></svg>
            </button>
          </header>
          <div className="form-grid">
            <label><span>{t("gift.name")}</span><input data-testid="gift-name" {...register("name")} aria-invalid={Boolean(errors.name)} /><FormFieldError message={i18nText(errors.name?.message)} /></label>
            <label><span>{t("gift.pointsCost")}</span><input data-testid="gift-points-cost" type="number" min="1" {...register("pointsCost", { valueAsNumber: true })} aria-invalid={Boolean(errors.pointsCost)} /><FormFieldError message={i18nText(errors.pointsCost?.message)} /></label>
            <label><span>{t("gift.stockHint")}</span><input data-testid="gift-stock" inputMode="numeric" {...register("stock")} aria-invalid={Boolean(errors.stock)} /><FormFieldError message={i18nText(errors.stock?.message)} /></label>
            <label><span>{t("gift.order")}</span><input data-testid="gift-sort-order" type="number" {...register("sortOrder", { valueAsNumber: true })} aria-invalid={Boolean(errors.sortOrder)} /><FormFieldError message={i18nText(errors.sortOrder?.message)} /></label>
            <label><span>{t("gift.photo")}</span><input data-testid="gift-image" type="file" accept="image/*" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /></label>
            <label><span>{t("gift.details")}</span><textarea data-testid="gift-description" {...register("description")} aria-invalid={Boolean(errors.description)} /><FormFieldError message={i18nText(errors.description?.message)} /></label>
            <label className="gift-active-toggle"><input data-testid="gift-active" type="checkbox" {...register("isActive")} /> {t("gift.active")}</label>
          </div>
          {editing && !imageFile && <img className="gift-current-photo" src={resolveApiUrl(editing.imageUrl)} alt={t("gift.currentPhoto")} width="96" height="96" loading="lazy" />}
          {message && !editing && <p className="inline-alert" role="alert">{i18nText(message)}</p>}
          {error && <p className="inline-alert" role="alert">{i18nText(error.message)}</p>}
          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={() => { setFormOpen(false); setImageFile(null); }}>{t("gift.cancel")}</button>
            <button type="submit" className="primary-button" disabled={pending}>{pending ? t("gift.saving") : t("gift.save")}</button>
          </div>
        </form>
      </section>
    </div>}
    {viewing && <div className="modal-backdrop" data-testid="gift-view-dialog" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewing(null); }}>
      <section className="modal gift-modal" role="dialog" aria-modal="true" aria-labelledby="gift-view-title">
        <header className="modal-head">
          <div><h2 id="gift-view-title" translate="no">{viewing.name}</h2></div>
          <button type="button" className="modal-close" aria-label={t("gift.close")} data-testid="gift-view-close" onClick={() => setViewing(null)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.9" /></svg>
          </button>
        </header>
        <div className="gift-view">
          <img src={resolveApiUrl(viewing.imageUrl)} alt="" width="160" height="160" loading="lazy" />
          <dl>
            <div><dt>{t("gift.points")}</dt><dd>{viewing.pointsCost}</dd></div>
            <div><dt>{t("gift.stock")}</dt><dd>{viewing.stock === null ? t("gift.unlimited") : viewing.stock}</dd></div>
            <div><dt>{t("gift.status")}</dt><dd>{viewing.isActive ? t("gift.visible") : t("gift.hidden")}</dd></div>
            <div><dt>{t("gift.order")}</dt><dd>{viewing.sortOrder}</dd></div>
          </dl>
          {viewing.description && <p className="gift-view-description" translate="no">{viewing.description}</p>}
        </div>
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={() => setViewing(null)}>{t("gift.close")}</button>
          {canEdit && <button type="button" className="primary-button" onClick={() => {
            const gift = viewing;
            setViewing(null);
            document.querySelector<HTMLButtonElement>(`[data-testid="gift-edit-${gift.id}"]`)?.click();
          }}>{t("gift.edit")}</button>}
        </div>
      </section>
    </div>}
    {deleting && <ConfirmDeleteDialog
      dialogTestId="gift-delete-dialog"
      titleId="gift-delete-title"
      title={t("gift.deleteTitle")}
      description={t("gift.deleteDescription", { name: deleting.name })}
      note={t("gift.deleteNote")}
      error={actions.deleteGift.error?.message}
      isPending={actions.deleteGift.isPending}
      confirmTestId="gift-delete-confirm"
      cancelTestId="gift-delete-cancel"
      onCancel={() => setDeleting(null)}
      onConfirm={() => void confirmDelete()}
    />}
  </section>;
}
