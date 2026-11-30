import { useI18n } from "@/src/shared/i18n";
import { CourierMapPanel } from "@/src/widgets/courier-map";

export function DispatchMap() {
  const { translateMessage: i18nText } = useI18n();
  return (
    <section className="admin-section" data-testid="dispatch-map-page">
      <header className="section-head" data-testid="dispatch-map-header">
        <div>
          <h1>{i18nText("Карта доставки")}</h1>
          <p>{i18nText("Курьеры на смене, их статус и маршруты.")}</p>
        </div>
      </header>
      <CourierMapPanel />
    </section>
  );
}
