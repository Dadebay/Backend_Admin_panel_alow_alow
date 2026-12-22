import { useI18n } from "@/src/shared/i18n";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@alowalow/api-contract";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useSession } from "@/src/shared/auth";
import { FormFieldError } from "@/src/shared/forms";
import { orderingHoursFormSchema } from "../model/ordering-hours-form";

type Hours = components["schemas"]["OrderingHoursResponseDto"];
type Values = z.infer<typeof orderingHoursFormSchema>;

export function OrderingHoursSettings({ canEdit }: { canEdit: boolean }) {
  const { translateMessage: i18nText } = useI18n();
  const { authorizedRequest, session } = useSession();
  const queryClient = useQueryClient();
  const key = ["ordering-hours", session?.user.id];
  const hours = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      authorizedRequest<Hours>("/ordering-hours", { signal }),
    enabled: Boolean(session),
    staleTime: 30_000,
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(orderingHoursFormSchema),
    values: {
      enabled: hours.data?.enabled ?? false,
      opensAt: hours.data?.opensAt ?? "09:00",
      closesAt: hours.data?.closesAt ?? "22:00",
      version: hours.data?.version ?? 0,
    },
  });
  const update = useMutation({
    mutationFn: (body: Values) =>
      authorizedRequest<Hours>("/ordering-hours", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
  return (
    <details className="table-card ordering-hours" data-testid="ordering-hours">
      <summary data-testid="ordering-hours-summary">
        <span>{i18nText("Время работы")}</span>
        {hours.data && (
          <b>
            {hours.data.enabled
              ? `${hours.data.opensAt} – ${hours.data.closesAt}`
              : "24/7"}
          </b>
        )}
      </summary>
    <form
      data-testid="ordering-hours-form"
      noValidate
      onSubmit={handleSubmit((value) => update.mutate(value))}
    >
      <h2>{i18nText("Время приёма заказов")}</h2>
      <p>
        {i18nText("Часовой пояс: Ашхабад. Приложение получает статус из API, а сервер проверяет время при создании заказа.")}</p>
      {hours.isPending && <p>{i18nText("Загружаем расписание…")}</p>}
      {hours.isError && (
        <p role="alert">
          {i18nText("Не удалось загрузить расписание.")}{" "}
          <button
            type="button"
            data-testid="ordering-hours-retry"
            onClick={() => void hours.refetch()}
          >
            {i18nText("Повторить")}</button>
        </p>
      )}
      {hours.data && (
        <>
          <label>
            <input
              type="checkbox"
              data-testid="ordering-hours-enabled"
              {...register("enabled")}
              disabled={!canEdit}
            />{" "}
            {i18nText("Ограничить время приёма заказов")}</label>
          <div className="form-grid">
            <label>
              <span>{i18nText("Открытие")}</span>
              <input
                type="time"
                data-testid="ordering-hours-open"
                {...register("opensAt")}
                disabled={!canEdit}
              />
              <FormFieldError message={i18nText(errors.opensAt?.message)} />
            </label>
            <label>
              <span>{i18nText("Закрытие")}</span>
              <input
                type="time"
                data-testid="ordering-hours-close"
                {...register("closesAt")}
                disabled={!canEdit}
              />
              <FormFieldError message={i18nText(errors.closesAt?.message)} />
            </label>
          </div>
          <p>
            {i18nText("Сейчас заказ")}{" "}{hours.data.isOpen ? i18nText("доступен") : i18nText("недоступен")}{i18nText(". Интервал через полночь поддерживается.")}</p>
          {canEdit && (
            <button
              className="primary-button"
              type="submit"
              data-testid="ordering-hours-submit"
              disabled={update.isPending}
            >
              {i18nText("Сохранить время работы")}</button>
          )}
          {update.isSuccess && <p role="status">{i18nText("Расписание сохранено.")}</p>}
          {update.isError && <p role="alert">{i18nText(update.error.message)}</p>}
        </>
      )}
    </form>
    </details>
  );
}
