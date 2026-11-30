import { useI18n } from "@/src/shared/i18n";
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { AppPlatform, AppVersion } from "@/src/entities/app-version";
import { useSaveAppVersion } from "@/src/features/app-version-management";
import { ApiError } from "@/src/shared/api/api-client";
import { FormFieldError } from "@/src/shared/forms";
import {
  appVersionFormSchema,
  compareVersions,
  versionTestId,
  type AppVersionFormValues,
} from "../model/app-version-form";
import { MinimumVersionDialog } from "./minimum-version-dialog";

export function AppVersionForm({
  platform,
  current,
  onSaved,
  onReload,
}: {
  platform: AppPlatform;
  current?: AppVersion;
  onSaved: () => void;
  onReload: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  const action = useSaveAppVersion();
  const [confirmation, setConfirmation] = useState<AppVersionFormValues | null>(
    null,
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AppVersionFormValues>({
    resolver: zodResolver(appVersionFormSchema),
    mode: "onSubmit",
    defaultValues: {
      platform,
      latestVersion: current?.latestVersion ?? "",
      minSupportedVersion: current?.minSupportedVersion ?? "",
      storeUrl:
        current?.storeUrl ??
        (platform === "ANDROID"
          ? "https://play.google.com/store/apps/details?id=com.gurbanov.alowalow"
          : ""),
      releaseNotesRu: current?.releaseNotesRu ?? "",
      releaseNotesTk: current?.releaseNotesTk ?? "",
      publishedConfirmed: false,
    },
  });
  const id = (name: string) => versionTestId(platform, name);
  const conflict =
    action.error instanceof ApiError && action.error.status === 409;
  const save = (values: AppVersionFormValues, confirmed: boolean) => {
    action.mutate(
      {
        platform,
        body: {
          latestVersion: values.latestVersion,
          minSupportedVersion: values.minSupportedVersion,
          storeUrl: values.storeUrl,
          publishedConfirmed: true,
          version: current?.version ?? 0,
          confirmMinimumIncrease: confirmed,
          releaseNotesRu: values.releaseNotesRu || null,
          releaseNotesTk: values.releaseNotesTk || null,
        },
      },
      {
        onSuccess: () => {
          setConfirmation(null);
          onSaved();
        },
      },
    );
  };
  const submit = (values: AppVersionFormValues) => {
    action.reset();
    if (
      compareVersions(
        values.minSupportedVersion,
        current?.minSupportedVersion ?? "0.0.0",
      ) > 0
    )
      setConfirmation(values);
    else save(values, false);
  };
  return (
    <section className="app-version-card" data-testid={id("card")}>
      <header className="app-version-card-head">
        <h2>{platform === "ANDROID" ? "Android" : "iOS"}</h2>
        <span
          className={`app-version-status ${current ? "is-configured" : ""}`}
        >
          {current ? i18nText("Настроено") : i18nText("Не настроено")}
        </span>
      </header>
      <p className="app-version-help">
        {current
          ? i18nText("Сейчас: последняя {p0}, минимальная {p1}.", { p0: current.latestVersion, p1: current.minSupportedVersion })
          : i18nText("Проверка обновления пока не ограничивает запуск приложения.")}
      </p>
      <form noValidate data-testid={id("form")} onSubmit={handleSubmit(submit)}>
        <input
          type="hidden"
          data-testid={id("platform")}
          {...register("platform")}
        />
        <fieldset disabled={action.isPending || Boolean(confirmation)}>
          <div className="app-version-fields">
            <label>
              {i18nText("Последняя версия")}<input
                data-testid={id("latest")}
                autoComplete="off"
                placeholder="1.4.0"
                aria-invalid={Boolean(errors.latestVersion)}
                {...register("latestVersion")}
              />
              <FormFieldError message={i18nText(errors.latestVersion?.message)} />
            </label>
            <label>
              {i18nText("Минимальная версия")}<input
                data-testid={id("minimum")}
                autoComplete="off"
                placeholder="1.2.0"
                aria-invalid={Boolean(errors.minSupportedVersion)}
                {...register("minSupportedVersion")}
              />
              <FormFieldError message={i18nText(errors.minSupportedVersion?.message)} />
            </label>
          </div>
          <p className="app-version-help">
            {i18nText("Версия без номера сборки: 1.4.0. Повышение минимальной версии блокирует старые сборки.")}</p>
          <label>
            {i18nText("Ссылка на")}{platform === "ANDROID" ? "Google Play" : "App Store"}
            <input
              type="url"
              data-testid={id("store")}
              autoComplete="off"
              placeholder={
                platform === "IOS"
                  ? "https://apps.apple.com/app/id…"
                  : "https://play.google.com/…"
              }
              aria-invalid={Boolean(errors.storeUrl)}
              {...register("storeUrl")}
            />
            <FormFieldError message={i18nText(errors.storeUrl?.message)} />
          </label>
          <label>
            {i18nText("Что нового — RU")}<textarea
              rows={3}
              data-testid={id("notes-ru")}
              maxLength={5000}
              {...register("releaseNotesRu")}
            />
            <FormFieldError message={i18nText(errors.releaseNotesRu?.message)} />
          </label>
          <label>
            {i18nText("Что нового — TK")}<textarea
              rows={3}
              data-testid={id("notes-tk")}
              maxLength={5000}
              {...register("releaseNotesTk")}
            />
            <FormFieldError message={i18nText(errors.releaseNotesTk?.message)} />
          </label>
          <label className="app-version-publication">
            <input
              type="checkbox"
              data-testid={id("published")}
              {...register("publishedConfirmed")}
            />
            <span>
              {i18nText("Проверено: указанная последняя версия доступна всем пользователям в магазине, публикация и поэтапная раскатка завершены.")}</span>
          </label>
          <FormFieldError message={i18nText(errors.publishedConfirmed?.message)} />
          <button
            className="primary-button"
            type="submit"
            data-testid={id("save")}
            disabled={action.isPending || conflict}
          >
            {action.isPending ? i18nText("Сохраняем…") : i18nText("Сохранить")}
          </button>
        </fieldset>
        {action.error && !confirmation && (
          <p className="form-error" role="alert" data-testid={id("error")}>
            {i18nText(conflict
              ? i18nText("Настройки изменились. Обновите данные и повторите изменения.")
              : action.error.message)}
          </p>
        )}
        {conflict && !confirmation && (
          <button
            type="button"
            className="secondary-button"
            data-testid={id("reload")}
            onClick={onReload}
          >
            {i18nText("Обновить данные")}</button>
        )}
      </form>
      {confirmation && (
        <MinimumVersionDialog
          minimum={confirmation.minSupportedVersion}
          pending={action.isPending}
          error={i18nText(action.error?.message)}
          onCancel={() => {
            setConfirmation(null);
            if (!conflict) action.reset();
          }}
          onConfirm={() => save(confirmation, true)}
        />
      )}
    </section>
  );
}
