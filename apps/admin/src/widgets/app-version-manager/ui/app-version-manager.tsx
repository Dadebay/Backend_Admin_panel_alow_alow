import { useI18n } from "@/src/shared/i18n";
import { useState } from "react";
import { useAppVersions } from "@/src/entities/app-version";
import { AppVersionForm } from "./app-version-form";
import "./app-version-manager.css";

export function AppVersionManager() {
  const { translateMessage: i18nText } = useI18n();
  const versions = useAppVersions();
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <section className="app-version-manager" data-testid="app-version-manager">
      <header className="app-version-heading">
        <span className="eyebrow">{i18nText("Настройки")}</span>
        <h1>{i18nText("Версии приложения")}</h1>
        <p>
          {i18nText("Сначала опубликуйте обновление в магазине. Затем укажите последнюю версию. Повышайте минимальную только тогда, когда старые сборки больше не могут работать корректно.")}</p>
      </header>
      {saved && (
        <p
          className="app-version-success"
          role="status"
          data-testid="app-version-save-success"
        >
          {i18nText("Настройки")}{saved} {i18nText("сохранены. Приложение получит их при следующей проверке.")}</p>
      )}
      {versions.isPending && (
        <p role="status" data-testid="app-version-loading">
          {i18nText("Загружаем настройки…")}</p>
      )}
      {versions.isError && (
        <div role="alert" data-testid="app-version-load-error">
          <p>{i18nText("Не удалось загрузить настройки:")}{i18nText(versions.error.message)}</p>
          <button
            type="button"
            className="secondary-button"
            data-testid="app-version-retry"
            onClick={() => void versions.refetch()}
          >
            {i18nText("Повторить")}</button>
        </div>
      )}
      {versions.data && (
        <div className="app-version-grid">
          {(["ANDROID", "IOS"] as const).map((platform) => {
            const current = versions.data.find(
              (record) => record.platform === platform,
            );
            return (
              <AppVersionForm
                key={`${platform}:${current?.version ?? 0}`}
                platform={platform}
                current={current}
                onSaved={() =>
                  setSaved(platform === "ANDROID" ? "Android" : "iOS")
                }
                onReload={() => {
                  setSaved(null);
                  void versions.refetch();
                }}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
