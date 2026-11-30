import { useEffect, useId, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { AccountingShift } from "@/src/entities/accounting";
import type { useAccountingActions } from "@/src/features/accounting-management";
import { useI18n } from "@/src/shared/i18n";
import { FormFieldError } from "@/src/shared/forms";
import { ApiError } from "@/src/shared/api/api-client";
import {
  cashHandoffSchema,
  type CashHandoffValues,
} from "../model/accounting-forms";
import { cashDate, cashMoney } from "./cash-format";

type SubmitAction = ReturnType<typeof useAccountingActions>["submitHandoff"];
export function CashHandoffDialog({
  shift,
  action,
  onClose,
  onSaved,
}: {
  shift: AccountingShift;
  action: SubmitAction;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, translateMessage } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const title = useId();
  const hint = useId();
  const conflict =
    action.error instanceof ApiError && action.error.status === 409;
  const form = useForm<CashHandoffValues>({
    resolver: zodResolver(cashHandoffSchema),
    mode: "onBlur",
    defaultValues: { declaredAmount: shift.availableAmount, note: "" },
  });
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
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
        else
          document
            .querySelector<HTMLElement>(
              `[data-testid="accounting-details-${shift.shiftKey}"]`,
            )
            ?.focus();
      });
    };
  }, [shift.shiftKey]);
  async function submit(values: CashHandoffValues) {
    if (submitting.current || action.isPending || conflict) return;
    submitting.current = true;
    try {
      await action.mutateAsync({
        shiftKey: shift.shiftKey,
        declaredAmount: values.declaredAmount,
        note: values.note || undefined,
      });
      onSaved();
      onClose();
    } catch {
      /* Preserve the entered cash amount and show the server response. */
    } finally {
      submitting.current = false;
    }
  }
  return (
    <dialog
      ref={ref}
      className="cash-handoff-dialog"
      aria-labelledby={title}
      data-testid="cash-handoff-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!action.isPending) onClose();
      }}
    >
      <header>
        <h2 id={title}>
          {t("cash.submitTitle", {
            date: cashDate(shift.shiftKey.slice(0, 10)),
          })}
        </h2>
        <button
          type="button"
          className="cash-dialog-close"
          disabled={action.isPending}
          aria-label={t("cash.close")}
          onClick={onClose}
        >
          ×
        </button>
      </header>
      <p className="cash-dialog-expected">
        <span>{t("cash.available")}</span>
        <strong>{cashMoney(shift.availableAmount)}</strong>
      </p>
      <form
        noValidate
        data-testid="accounting-handoff-form"
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
      >
        <fieldset disabled={action.isPending || conflict}>
          <label>
            <span>{t("cash.submitAmount")}</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="99999999"
              data-testid="cash-handoff-amount"
              {...form.register("declaredAmount", { valueAsNumber: true })}
              aria-invalid={Boolean(form.formState.errors.declaredAmount)}
            />
            <FormFieldError
              message={form.formState.errors.declaredAmount?.message}
            />
          </label>
          <label>
            <span>{t("cash.optionalNote")}</span>
            <textarea
              rows={3}
              maxLength={500}
              data-testid="cash-handoff-note"
              {...form.register("note")}
              aria-invalid={Boolean(form.formState.errors.note)}
              aria-describedby={hint}
            />
            <FormFieldError message={form.formState.errors.note?.message} />
            <small id={hint}>{t("cash.noteHint")}</small>
          </label>
        </fieldset>
        {action.error && (
          <p className="inline-alert" role="alert">
            {conflict
              ? t("cash.conflict")
              : translateMessage(action.error.message)}
          </p>
        )}
        <footer>
          <button
            type="button"
            className="secondary-button"
            disabled={action.isPending}
            onClick={onClose}
          >
            {t("cash.cancel")}
          </button>
          <button
            type="submit"
            className="primary-button"
            data-testid="cash-handoff-submit"
            disabled={action.isPending || conflict}
          >
            {t(action.isPending ? "cash.sending" : "cash.send")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
