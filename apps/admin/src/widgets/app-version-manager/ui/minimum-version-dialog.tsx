import { useI18n } from "@/src/shared/i18n";
import { useEffect, useRef } from "react";

export function MinimumVersionDialog({
  minimum,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  minimum: string;
  pending: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="app-version-dialog"
      data-testid="app-version-confirm-dialog"
      aria-labelledby="app-version-confirm-title"
      aria-describedby="app-version-confirm-description"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <span className="eyebrow">{i18nText("Обязательное обновление")}</span>
      <h2 id="app-version-confirm-title">{i18nText("Ограничить доступ старым версиям?")}</h2>
      <p id="app-version-confirm-description">
        {i18nText("Пользователи версий ниже")}<strong>{minimum}</strong> {i18nText("не смогут пользоваться приложением, пока не обновятся. Убедитесь, что обновление уже доступно всем в магазине.")}</p>
      {error && (
        <p className="form-error" role="alert">
          {i18nText(error)}
        </p>
      )}
      <div className="modal-actions">
        <button
          autoFocus
          type="button"
          className="secondary-button"
          data-testid="app-version-confirm-cancel"
          disabled={pending}
          onClick={onCancel}
        >
          {i18nText("Отмена")}</button>
        <button
          type="button"
          className="primary-button"
          data-testid="app-version-confirm-save"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? i18nText("Сохраняем…") : i18nText("Подтвердить и сохранить")}
        </button>
      </div>
    </dialog>
  );
}
