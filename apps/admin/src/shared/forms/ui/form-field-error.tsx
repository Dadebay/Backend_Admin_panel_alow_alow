import { useI18n } from "@/src/shared/i18n";

export function FormFieldError({ message }: { message?: string }) {
  const { translateMessage } = useI18n();
  if (!message) return null;
  return (
    <small className="form-field-error" role="alert">
      {translateMessage(message)}
    </small>
  );
}
