import { useEffect, useId, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Order } from "@/src/entities/order";
import { ApiError } from "@/src/shared/api/api-client";
import { FormFieldError } from "@/src/shared/forms";
import { useI18n } from "@/src/shared/i18n";
import { useOrderActions } from "../api/use-order-actions";
import {
  orderDeliveryFeeFormSchema,
  type OrderDeliveryFeeFormInput,
  type OrderDeliveryFeeFormValues,
} from "../model/order-delivery-fee-form";
import "./order-delivery-fee-dialog.css";

export function OrderDeliveryFeeDialog({
  order,
  onClose,
  onSaved,
}: {
  order: Order;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, translateMessage } = useI18n();
  const { updateDeliveryFee } = useOrderActions();
  const ref = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const titleId = useId();
  const reasonHintId = useId();
  const schema = orderDeliveryFeeFormSchema(t);
  const form = useForm<
    OrderDeliveryFeeFormInput,
    unknown,
    OrderDeliveryFeeFormValues
  >({
    resolver: zodResolver(schema),
    mode: "onBlur",
    defaultValues: { deliveryFee: String(order.deliveryFee), reason: "" },
  });
  const value = useWatch({ control: form.control, name: "deliveryFee" });
  const amount = schema.shape.deliveryFee.safeParse(value);
  const conflict =
    updateDeliveryFee.error instanceof ApiError &&
    updateDeliveryFee.error.status === 409;
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    dialog?.querySelector<HTMLInputElement>("input")?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      queueMicrotask(() => {
        if (previous instanceof HTMLElement && previous.isConnected)
          previous.focus();
      });
    };
  }, []);

  async function submit(values: OrderDeliveryFeeFormValues) {
    if (submitting.current || updateDeliveryFee.isPending || conflict) return;
    submitting.current = true;
    try {
      await updateDeliveryFee.mutateAsync({
        orderId: order.id,
        body: { ...values, version: order.version },
      });
      onSaved();
      onClose();
    } catch {
      /* Keep the correction draft visible alongside the server error. */
    } finally {
      submitting.current = false;
    }
  }

  return (
    <dialog
      ref={ref}
      className="order-delivery-fee-dialog"
      data-testid="order-delivery-fee-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!updateDeliveryFee.isPending) onClose();
      }}
    >
      <header>
        <div>
          <h2 id={titleId}>
            {t("deliveryFee.title", { number: order.number })}
          </h2>
          <p>{t("deliveryFee.description")}</p>
        </div>
        <button
          type="button"
          className="order-delivery-fee-close"
          data-testid="order-delivery-fee-close"
          aria-label={t("deliveryFee.close")}
          disabled={updateDeliveryFee.isPending}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <form noValidate onSubmit={(event) => void form.handleSubmit(submit)(event)}>
        <fieldset disabled={updateDeliveryFee.isPending || conflict}>
          <label>
            <span>{t("deliveryFee.amount")}</span>
            <div className="order-delivery-fee-input">
              <input
                {...form.register("deliveryFee")}
                data-testid="order-delivery-fee-amount"
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={Boolean(form.formState.errors.deliveryFee)}
              />
              <span aria-hidden="true">TMT</span>
            </div>
            <FormFieldError
              message={form.formState.errors.deliveryFee?.message}
            />
          </label>
          <dl className="order-delivery-fee-preview">
            <div>
              <dt>{t("deliveryFee.current")}</dt>
              <dd>{order.deliveryFee.toFixed(2)} TMT</dd>
            </div>
            <div>
              <dt>{t("deliveryFee.total")}</dt>
              <dd data-testid="order-delivery-fee-total">
                {amount.success
                  ? `${(order.subtotal - order.discount + amount.data).toFixed(2)} TMT`
                  : "—"}
              </dd>
            </div>
          </dl>
          <label>
            <span>{t("deliveryFee.reason")}</span>
            <textarea
              {...form.register("reason")}
              data-testid="order-delivery-fee-reason"
              rows={3}
              maxLength={200}
              aria-invalid={Boolean(form.formState.errors.reason)}
              aria-describedby={reasonHintId}
              placeholder={t("deliveryFee.reasonPlaceholder")}
            />
            <FormFieldError message={form.formState.errors.reason?.message} />
            <small id={reasonHintId}>{t("deliveryFee.reasonHint")}</small>
          </label>
        </fieldset>
        {updateDeliveryFee.error && (
          <p
            role="alert"
            className="inline-alert"
            data-testid="order-delivery-fee-error"
          >
            {conflict
              ? t("deliveryFee.conflict")
              : translateMessage(updateDeliveryFee.error.message)}
          </p>
        )}
        <footer>
          <button
            className="secondary-button"
            type="button"
            disabled={updateDeliveryFee.isPending}
            onClick={onClose}
          >
            {t("deliveryFee.cancel")}
          </button>
          <button
            className="primary-button"
            type="submit"
            data-testid="order-delivery-fee-save"
            disabled={
              updateDeliveryFee.isPending ||
              conflict ||
              (amount.success && amount.data === order.deliveryFee)
            }
          >
            {t(
              updateDeliveryFee.isPending
                ? "deliveryFee.saving"
                : "deliveryFee.save",
            )}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
