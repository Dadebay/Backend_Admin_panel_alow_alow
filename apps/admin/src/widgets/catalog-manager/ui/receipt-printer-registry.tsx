import { useI18n } from "@/src/shared/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type {
  CreateReceiptPrinter,
  ReceiptPrinter,
  UpdateReceiptPrinter,
} from "@/src/entities/catalog";
import { FormFieldError } from "@/src/shared/forms";
import { CheckIcon, EditIcon, PowerIcon, TrashIcon } from "@/src/shared/ui";
import {
  receiptPrinterFormSchema,
  type ReceiptPrinterFormValues,
} from "../model/catalog-forms";

const emptyPrinter: ReceiptPrinterFormValues = {
  name: "",
  ipAddress: "",
  port: 9100,
  transport: "RAW_TCP",
  isActive: true,
};

export function ReceiptPrinterRegistry({
  printers,
  canEdit,
  isLoading,
  isPending,
  error,
  onRetry,
  onCreate,
  onUpdate,
  onDelete,
}: {
  printers: ReceiptPrinter[];
  canEdit: boolean;
  isLoading: boolean;
  isPending: boolean;
  error: string;
  onRetry: () => void;
  onCreate: (body: CreateReceiptPrinter) => Promise<unknown>;
  onUpdate: (id: string, body: UpdateReceiptPrinter) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}) {
  const { translateMessage: i18nText } = useI18n();
  const [editing, setEditing] = useState<ReceiptPrinter | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReceiptPrinterFormValues>({
    resolver: zodResolver(receiptPrinterFormSchema),
    mode: "onBlur",
    defaultValues: emptyPrinter,
  });

  const formRef = useRef<HTMLFormElement>(null);

  const closeForm = useCallback(() => {
    setShowForm(false);
    setEditing(null);
    reset(emptyPrinter);
  }, [reset]);

  // Dialog acilinca ilk alan odaklansin, Esc kapatsin.
  useEffect(() => {
    if (!showForm) return;
    formRef.current?.querySelector<HTMLElement>("input, select")?.focus();
  }, [showForm]);

  useEffect(() => {
    if (!showForm) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeForm();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showForm, closeForm]);

  function openCreate() {
    setEditing(null);
    reset(emptyPrinter);
    setShowForm(true);
  }

  function openEdit(printer: ReceiptPrinter) {
    setEditing(printer);
    reset({
      name: printer.name,
      ipAddress: printer.ipAddress,
      port: printer.port,
      transport: printer.transport,
      isActive: printer.isActive,
    });
    setShowForm(true);
  }

  async function submit(values: ReceiptPrinterFormValues) {
    try {
      if (editing) {
        await onUpdate(editing.id, values);
      } else {
        await onCreate(values);
      }
    } catch {
      return;
    }
    setEditing(null);
    setShowForm(false);
    reset(emptyPrinter);
  }

  async function togglePrinter(printer: ReceiptPrinter) {
    try {
      await onUpdate(printer.id, {
        name: printer.name,
        ipAddress: printer.ipAddress,
        port: printer.port,
        transport: printer.transport,
        isActive: !printer.isActive,
      });
    } catch {
      // The mutation exposes its API error through the inline alert.
    }
  }

  async function deletePrinter(id: string) {
    try {
      await onDelete(id);
      setDeleteId(null);
    } catch {
      // Referenced printers remain visible and the inline alert explains why.
    }
  }

  return (
    <section
      className="table-card receipt-printer-registry"
      data-testid="receipt-printer-registry"
      aria-labelledby="receipt-printer-registry-title"
    >
      <header>
        <div>
          <span className="eyebrow">{i18nText("ЛОКАЛЬНАЯ СЕТЬ")}</span>
          <h2 id="receipt-printer-registry-title">{i18nText("Чековые аппараты")}</h2>
          <p>
            {i18nText("Добавьте аппарат один раз, затем выбирайте его для главного чека, категории или отдельного блюда.")}</p>
        </div>
        {canEdit && (
          <button
            className="secondary-button"
            data-testid="receipt-printer-create-open"
            type="button"
            onClick={openCreate}
          >
            {i18nText("+ Добавить аппарат")}</button>
        )}
      </header>

      {showForm && canEdit && (
        <div
          className="modal-backdrop"
          data-testid="receipt-printer-form-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section
            aria-labelledby="receipt-printer-form-title"
            aria-modal="true"
            className="modal receipt-printer-modal"
            role="dialog"
          >
            <form
              className="receipt-printer-editor"
              data-testid="receipt-printer-form"
              noValidate
              onSubmit={handleSubmit(submit)}
              ref={formRef}
            >
              <header className="modal-head">
                <div>
                  <h2 id="receipt-printer-form-title">
                    {editing ? i18nText("Изменить аппарат") : i18nText("Новый аппарат")}
                  </h2>
                  <p>{i18nText("Локальный IP и порт X-принтера в сети кафе.")}</p>
                </div>
                <button
                  aria-label={i18nText("Закрыть")}
                  className="modal-close"
                  data-testid="receipt-printer-form-close"
                  type="button"
                  onClick={closeForm}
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
              <div className="receipt-printer-editor-fields">
              <label>
                <span>{i18nText("Название")}</span>
                <input
                  data-testid="receipt-printer-name"
                  {...register("name")}
                  aria-invalid={Boolean(errors.name)}
                  placeholder={i18nText("Пицца — кухня")}
                />
                <FormFieldError message={i18nText(errors.name?.message)} />
              </label>
              <label>
                <span>{i18nText("Локальный IP")}</span>
                <input
                  data-testid="receipt-printer-ip"
                  {...register("ipAddress")}
                  aria-invalid={Boolean(errors.ipAddress)}
                  inputMode="decimal"
                  placeholder="192.168.123.100"
                />
                <FormFieldError message={i18nText(errors.ipAddress?.message)} />
              </label>
              <label>
                <span>{i18nText("Порт")}</span>
                <input
                  data-testid="receipt-printer-port"
                  {...register("port", { valueAsNumber: true })}
                  aria-invalid={Boolean(errors.port)}
                  min="1"
                  max="65535"
                  type="number"
                />
                <FormFieldError message={i18nText(errors.port?.message)} />
              </label>
              <label>
                <span>{i18nText("Протокол")}</span>
                <select
                  data-testid="receipt-printer-transport"
                  {...register("transport")}
                >
                  <option value="RAW_TCP">{i18nText("RAW TCP / ESC-POS")}</option>
                  <option value="JSPEED_HTTP">{i18nText("J-Speed HTTP")}</option>
                </select>
                <small>
                  {i18nText("Для обычных LAN X-принтеров обычно RAW TCP, порт 9100.")}</small>
              </label>
              <label className="check-field">
                <input
                  data-testid="receipt-printer-active"
                  {...register("isActive")}
                  type="checkbox"
                />
                {i18nText("Аппарат активен")}</label>
              </div>
              <div className="receipt-printer-editor-actions modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeForm}
                >
                  {i18nText("Отмена")}</button>
                <button
                  className="primary-button"
                  data-testid="receipt-printer-save"
                  disabled={isPending}
                >
                  {isPending
                    ? i18nText("Сохраняем…")
                    : editing
                      ? i18nText("Сохранить изменения")
                      : i18nText("Добавить аппарат")}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {error && (
        <div className="inline-alert" role="alert">
          {i18nText(error)}
        </div>
      )}
      {isLoading ? (
        <div className="receipt-printer-empty">{i18nText("Загружаем аппараты…")}</div>
      ) : printers.length ? (
        <div className="receipt-printer-list">
          {printers.map((printer) => (
            <article
              className="receipt-printer-row"
              data-testid={`receipt-printer-${printer.id}`}
              key={printer.id}
            >
              <div>
                <strong>{printer.name}</strong>
                <span>
                  {printer.ipAddress}:{printer.port} ·{" "}
                  {printer.transport === "RAW_TCP"
                    ? "RAW TCP / ESC-POS"
                    : "J-Speed HTTP"}
                </span>
              </div>
              <span className={printer.isActive ? "enabled" : "disabled"}>
                {printer.isActive ? i18nText("Активен") : i18nText("Отключён")}
              </span>
              {canEdit && (
                <div className="row-actions">
                  <button
                    aria-label={i18nText("Изменить")}
                    title={i18nText("Изменить")}
                    className="secondary-button compact row-icon-button"
                    data-testid={`receipt-printer-edit-${printer.id}`}
                    disabled={isPending}
                    type="button"
                    onClick={() => openEdit(printer)}
                  >
                    <EditIcon />
                  </button>
                  <button
                    aria-label={printer.isActive ? i18nText("Отключить") : i18nText("Включить")}
                    title={printer.isActive ? i18nText("Отключить") : i18nText("Включить")}
                    className="text-button row-icon-button"
                    data-testid={`receipt-printer-toggle-${printer.id}`}
                    disabled={isPending}
                    type="button"
                    onClick={() => void togglePrinter(printer)}
                  >
                    <PowerIcon />
                  </button>
                  <button
                    aria-label={
                      deleteId === printer.id
                        ? i18nText("Подтвердить удаление")
                        : i18nText("Удалить")
                    }
                    title={
                      deleteId === printer.id
                        ? i18nText("Подтвердить удаление")
                        : i18nText("Удалить")
                    }
                    className={
                      deleteId === printer.id
                        ? "danger-button compact row-icon-button is-armed"
                        : "danger-button compact row-icon-button"
                    }
                    data-testid={`receipt-printer-delete-${printer.id}`}
                    disabled={isPending}
                    type="button"
                    onClick={() => {
                      if (deleteId !== printer.id) {
                        setDeleteId(printer.id);
                        return;
                      }
                      void deletePrinter(printer.id);
                    }}
                  >
                    {deleteId === printer.id ? <CheckIcon /> : <TrashIcon />}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="receipt-printer-empty">
          <span>{i18nText("Аппараты ещё не добавлены.")}</span>
          <button
            className="text-button compact"
            type="button"
            onClick={onRetry}
          >
            {i18nText("Обновить")}</button>
        </div>
      )}
      <small className="receipt-printer-note">
        {i18nText("IP должен быть адресом локальной сети. Отключённый аппарат нельзя назначить новому маршруту; существующий маршрут перестаёт печатать до повторного включения.")}</small>
    </section>
  );
}
