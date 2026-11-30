import { useI18n, presentationLocale } from "@/src/shared/i18n";
import { useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  inventoryMovementLabels,
  type StockItem,
} from "@/src/entities/inventory";
import {
  InventoryDialog,
  inventoryPurchaseUnits,
  stockEntrySchema,
  stockDelta,
  useInventoryActions,
  type StockEntryInput,
  type StockAdjustmentFormValues,
} from "@/src/features/inventory-management";
import { FormFieldError } from "@/src/shared/forms";

export function StockAdjustment({
  item,
  initialType,
  onClose,
  onSaved,
}: {
  item: StockItem;
  initialType: "RECEIPT" | "WASTE";
  onClose: () => void;
  onSaved: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  const { adjustStock } = useInventoryActions();
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const schema = stockEntrySchema(item.unit);
  const form = useForm<StockEntryInput, unknown, StockAdjustmentFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { amount: "", type: initialType, reason: "" },
  });
  const values = useWatch({ control: form.control });
  const purchase = inventoryPurchaseUnits[item.unit];
  const parsed = schema.safeParse({
    ...values,
    reason: values.reason || i18nText("Предпросмотр"),
  });
  const next = parsed.success ? item.quantity + stockDelta(parsed.data) : null;
  const format = (value: number) =>
    `${(value / purchase.factor).toLocaleString(presentationLocale(), { maximumFractionDigits: 6 })} ${purchase.label}`;
  async function submit(data: StockAdjustmentFormValues) {
    const payload = {
      branchId: item.branchId,
      quantityDelta: stockDelta(data),
      type: data.type,
      reason: data.reason,
    };
    const signature = JSON.stringify({
      ingredientId: item.ingredientId,
      ...payload,
    });
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    try {
      await adjustStock.mutateAsync({
        ingredientId: item.ingredientId,
        payload: { ...payload, idempotencyKey: attempt.current.key },
      });
      onSaved();
    } catch {
      /* Retain input and the idempotency key for safe retry. */
    }
  }
  return (
    <InventoryDialog
      title={
        initialType === "RECEIPT" ? i18nText("Приход на склад") : i18nText("Списание со склада")
      }
      description={`${item.ingredientName} · ${item.branchName}`}
      testId="inventory-adjustment-dialog"
      returnFocusTestId={`inventory-${initialType === "RECEIPT" ? "receive" : "writeoff"}-${item.branchId}:${item.ingredientId}`}
      onClose={onClose}
      busy={adjustStock.isPending}
    >
      <form
        className="inventory-form"
        data-testid="inventory-adjustment-form"
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        noValidate
      >
        <fieldset disabled={adjustStock.isPending}>
          <div className="inventory-balance-preview">
            <div>
              <span>{i18nText("Сейчас на складе")}</span>
              <strong>{format(item.quantity)}</strong>
            </div>
            <b aria-hidden="true">→</b>
            <div>
              <span>{i18nText("После операции")}</span>
              <strong
                className={next !== null && next < 0 ? "error-text" : ""}
                data-testid="inventory-adjustment-preview"
              >
                {next === null ? "—" : format(next)}
              </strong>
            </div>
          </div>
          <label>
            {i18nText("Операция")}<select
              data-testid="inventory-adjustment-type"
              {...form.register("type")}
            >
              {Object.entries(inventoryMovementLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {i18nText(label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {i18nText("Количество,")}{i18nText(purchase.label)}
            <input
              inputMode="decimal"
              placeholder={
                purchase.factor === 1000 ? i18nText("Например, 2,5") : i18nText("Например, 10")
              }
              data-testid="inventory-adjustment-amount"
              {...form.register("amount")}
              aria-invalid={Boolean(form.formState.errors.amount)}
            />
            <FormFieldError message={i18nText(form.formState.errors.amount?.message)} />
          </label>
          {values.type === "ADJUSTMENT" && (
            <p className="inventory-hint">
              {i18nText("Введите изменение со знаком: +2 добавит две единицы, −2 уберёт две.")}</p>
          )}
          {next !== null && next < 0 && (
            <p role="status" className="error-text">
              {i18nText("Остатка недостаточно. Проверьте количество.")}</p>
          )}
          <label>
            {i18nText("Основание операции")}<input
              placeholder={
                values.type === "RECEIPT"
                  ? i18nText("Например, накладная № 123")
                  : i18nText("Например, испорчено при хранении")
              }
              data-testid="inventory-adjustment-reason"
              {...form.register("reason")}
              aria-invalid={Boolean(form.formState.errors.reason)}
            />
            <FormFieldError message={i18nText(form.formState.errors.reason?.message)} />
          </label>
          <p className="inventory-hint">
            {i18nText("Операция, причина и автор сохраняются в журнале учёта.")}</p>
          {adjustStock.error && (
            <p className="error-text" role="alert">
              {i18nText(adjustStock.error.message)}
            </p>
          )}
          <div className="inventory-form-actions">
            <button
              className="secondary-button"
              type="button"
              data-testid="inventory-adjustment-cancel"
              onClick={onClose}
            >
              {i18nText("Отмена")}</button>
            <button
              className="primary-button"
              type="submit"
              data-testid="inventory-adjustment-save"
              disabled={next !== null && next < 0}
            >
              {adjustStock.isPending ? i18nText("Сохраняем…") : i18nText("Подтвердить операцию")}
            </button>
          </div>
        </fieldset>
      </form>
    </InventoryDialog>
  );
}
