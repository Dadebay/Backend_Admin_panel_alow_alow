import { useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { useNotificationActions } from "@/src/features/notification-management";
import { FormFieldError } from "@/src/shared/forms";
import { useI18n } from "@/src/shared/i18n";
import { notificationFormSchema, type NotificationFormInput, type NotificationFormValues } from "../model/notification-form";
import { NotificationIcon } from "./notification-icons";

type CreateAction = ReturnType<typeof useNotificationActions>["create"];

export function NotificationComposer({ open, create, onClose, onCreated, initialValues }: {
  open: boolean; create: CreateAction; onClose: () => void; onCreated: () => void; initialValues?: NotificationFormInput;
}) {
  const { t, translateMessage } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const submitting = useRef(false);
  const form = useForm<NotificationFormInput, unknown, NotificationFormValues>({
    resolver: zodResolver(notificationFormSchema), mode: "onBlur",
    defaultValues: initialValues ?? { title: "", body: "", deepLink: "", audience: "ALL_CUSTOMERS" },
  });
  const [audience, title = "", body = ""] = useWatch({ control: form.control, name: ["audience", "title", "body"] });
  const topic = audience === "ALL_APP_INSTALLATIONS";
  const { errors } = form.formState;

  useEffect(() => {
    const element = dialog.current;
    if (!open) { element?.close(); return; }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    element?.querySelector<HTMLInputElement>('[data-testid="notification-title"]')?.focus();
    return () => { document.body.style.overflow = overflow; element?.close(); };
  }, [open]);

  async function submit(values: NotificationFormValues) {
    if (submitting.current || create.isPending) return;
    submitting.current = true;
    const fingerprint = JSON.stringify(values);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    try {
      await create.mutateAsync({ ...values, idempotencyKey: request.current.key });
      request.current = null;
      form.reset();
      onCreated();
    } catch { /* Keep both draft and idempotency key for a safe retry. */ }
    finally { submitting.current = false; }
  }

  return <dialog ref={dialog} className="notification-compose-modal notification-dialog" data-testid="notification-form-backdrop" role="dialog" aria-modal="true" aria-labelledby="notification-form-title" aria-describedby="notification-form-description"
    onCancel={(event) => { event.preventDefault(); if (!create.isPending) onClose(); }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
      if (outside && !create.isPending) onClose();
    }}>
    <form data-testid="notification-form" noValidate onSubmit={(event) => void form.handleSubmit(submit)(event)}>
      <header className="notification-composer-header">
        <div className="notification-composer-title"><span className="notification-composer-icon"><NotificationIcon/></span><div><h2 id="notification-form-title">{t("notification.composerTitle")}</h2><p id="notification-form-description">{t("notification.composerSubtitle")}</p></div></div>
        <button type="button" className="notification-close" aria-label={t("notification.close")} data-testid="notification-form-close" disabled={create.isPending} onClick={onClose}><NotificationIcon kind="close"/></button>
      </header>
      <div className="notification-compose-content">
        <fieldset className="notification-compose-fields" disabled={create.isPending}>
          <fieldset className="notification-recipient-field"><legend>{t("notification.recipients")}</legend>
            <div className="notification-audience-options">
              {(["ALL_CUSTOMERS", "ALL_APP_INSTALLATIONS"] as const).map((value) => <label key={value} className="notification-audience-option">
                <input type="radio" value={value} {...form.register("audience")} data-testid={value === "ALL_CUSTOMERS" ? "notification-audience-customers" : "notification-audience-everyone"}/>
                <NotificationIcon kind={value === "ALL_CUSTOMERS" ? "people" : "devices"}/><span><strong>{t(value === "ALL_CUSTOMERS" ? "notification.customers" : "notification.everyone")}</strong><small>{t(value === "ALL_CUSTOMERS" ? "notification.customersDetail" : "notification.everyoneDetail")}</small></span><i aria-hidden="true"/>
              </label>)}
            </div>
            <p className="notification-audience-help" data-testid="notification-audience-description">{t(topic ? "notification.topicNote" : "notification.customerNote")}</p>
            <FormFieldError message={errors.audience?.message}/>
          </fieldset>
          <label className="notification-input"><span>{t("notification.subject")}<small aria-hidden="true">{title.length}/160</small></span><input {...form.register("title")} data-testid="notification-title" aria-invalid={Boolean(errors.title)} maxLength={160} placeholder={t("notification.titlePlaceholder")}/><FormFieldError message={errors.title?.message}/></label>
          <label className="notification-input"><span>{t("notification.message")}<small aria-hidden="true">{body.length}/1000</small></span><textarea {...form.register("body")} data-testid="notification-body" aria-invalid={Boolean(errors.body)} maxLength={1000} rows={5} placeholder={t("notification.bodyPlaceholder")}/><FormFieldError message={errors.body?.message}/></label>
          <label className="notification-input notification-link-field"><span>{t("notification.optionalLink")}<small>{t("notification.optional")}</small></span><input {...form.register("deepLink")} data-testid="notification-deep-link" aria-invalid={Boolean(errors.deepLink)} maxLength={500} placeholder="/orders"/><small>{t("notification.linkHint")}</small><FormFieldError message={errors.deepLink?.message}/></label>
        </fieldset>
        <aside className="notification-preview" aria-label={t("notification.preview")}>
          <div className="notification-preview-label"><NotificationIcon/>{t("notification.preview")}</div>
          <div className="notification-preview-surface"><div className="notification-push-preview" data-testid="notification-preview">
            <div className="notification-push-top"><img src="/a7-tagam-logo.webp" width={28} height={28} alt=""/><strong>A7-tagam</strong><span>{t("notification.now")}</span></div>
            <h3 translate="no" className={!title.trim() ? "is-placeholder" : undefined}>{title.trim() || t("notification.previewTitle")}</h3><p translate="no" className={!body.trim() ? "is-placeholder" : undefined}>{body.trim() || t("notification.previewBody")}</p>
          </div></div>
          <p className="notification-preview-note">{t("notification.previewNote")}</p>
          <div className="notification-preview-audience"><NotificationIcon kind={topic ? "devices" : "people"}/><span>{t(topic ? "notification.everyoneDetail" : "notification.customers")}</span></div>
        </aside>
      </div>
      {create.error && <div className="notification-compose-error inline-alert" role="alert" data-testid="notification-create-error">{translateMessage(create.error.message)}</div>}
      <footer className="notification-send-row"><div className="notification-send-note"><strong>{t("notification.immediate")}</strong><span>{t("notification.sendNote")}</span></div><div className="notification-send-actions"><button className="secondary-button" type="button" disabled={create.isPending} onClick={onClose}>{t("notification.cancel")}</button><button className="primary-button" data-testid="notification-send" disabled={create.isPending} type="submit"><NotificationIcon kind="send"/>{t(create.isPending ? "notification.sending" : "notification.send")}</button></div></footer>
    </form>
  </dialog>;
}
