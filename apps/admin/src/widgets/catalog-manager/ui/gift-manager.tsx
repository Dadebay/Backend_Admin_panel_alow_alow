import { useI18n } from "@/src/shared/i18n";
import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { useAdminGifts, type Gift } from "@/src/entities/loyalty";
import { useLoyaltyActions } from "@/src/features/loyalty-management";
import { resolveApiUrl } from "@/src/shared/api/api-client";
import { FormFieldError } from "@/src/shared/forms";
import { AsyncPanel, DataTable } from "@/src/shared/ui";
import "./gift-manager.css";
import { giftFormSchema, type GiftFormInput, type GiftFormValues } from "../model/gift-form";

export function GiftManager({ canEdit }: { canEdit: boolean }) {
  const { translateMessage: i18nText, t } = useI18n();
  const gifts = useAdminGifts();
  const actions = useLoyaltyActions();
  const [editing, setEditing] = useState<Gift | null>(null);
  const [formOpen, setFormOpen] = useState(false);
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
    { id: "actions", header: t("gift.actions"), cell: ({ row }) => canEdit ? <button type="button" className="secondary-button compact" data-testid={`gift-edit-${row.original.id}`} onClick={() => {
      const gift = row.original;
      setEditing(gift);
      setImageFile(null);
      setMessage("");
      reset({ name: gift.name, description: gift.description, pointsCost: gift.pointsCost, stock: gift.stock?.toString() ?? "", sortOrder: gift.sortOrder, isActive: gift.isActive });
      setFormOpen(true);
    }}>{t("gift.edit")}</button> : null },
  ], [canEdit, reset, t]);
  const pending = actions.createGift.isPending || actions.updateGift.isPending || actions.uploadImage.isPending;
  const error = actions.createGift.error || actions.updateGift.error || actions.uploadImage.error;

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
    {formOpen && canEdit && <form className="editor-card" data-testid="gift-form" noValidate onSubmit={handleSubmit(save)}>
      <div className="editor-title"><h3>{editing ? t("gift.editTitle") : t("gift.newTitle")}</h3></div>
      <div className="form-grid">
        <label><span>{t("gift.name")}</span><input data-testid="gift-name" {...register("name")} aria-invalid={Boolean(errors.name)} /><FormFieldError message={i18nText(errors.name?.message)} /></label>
        <label><span>{t("gift.pointsCost")}</span><input data-testid="gift-points-cost" type="number" min="1" {...register("pointsCost", { valueAsNumber: true })} aria-invalid={Boolean(errors.pointsCost)} /><FormFieldError message={i18nText(errors.pointsCost?.message)} /></label>
        <label><span>{t("gift.stockHint")}</span><input data-testid="gift-stock" inputMode="numeric" {...register("stock")} aria-invalid={Boolean(errors.stock)} /><FormFieldError message={i18nText(errors.stock?.message)} /></label>
        <label><span>{t("gift.order")}</span><input data-testid="gift-sort-order" type="number" {...register("sortOrder", { valueAsNumber: true })} aria-invalid={Boolean(errors.sortOrder)} /><FormFieldError message={i18nText(errors.sortOrder?.message)} /></label>
        <label><span>{t("gift.photo")}</span><input data-testid="gift-image" type="file" accept="image/*" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /></label>
        <label><span>{t("gift.details")}</span><textarea data-testid="gift-description" {...register("description")} aria-invalid={Boolean(errors.description)} /><FormFieldError message={i18nText(errors.description?.message)} /></label>
        <label><input data-testid="gift-active" type="checkbox" {...register("isActive")} /> {t("gift.active")}</label>
      </div>
      {editing && !imageFile && <img src={resolveApiUrl(editing.imageUrl)} alt={t("gift.currentPhoto")} width="96" height="96" loading="lazy" />}
      {error && <p className="inline-alert" role="alert">{i18nText(error.message)}</p>}
      <div className="row-actions"><button type="submit" className="primary-button" disabled={pending}>{pending ? t("gift.saving") : t("gift.save")}</button><button type="button" className="secondary-button" onClick={() => { setFormOpen(false); setImageFile(null); }}>{t("gift.cancel")}</button></div>
    </form>}
  </section>;
}
