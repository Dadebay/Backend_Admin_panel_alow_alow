import { useState } from "react";
import { useI18n } from "@/src/shared/i18n";
import { CourierMapPanel } from "@/src/widgets/courier-map";
import { CourierRanking } from "./courier-ranking";
import "./courier-ranking.css";

export function DispatchMap() {
  const { translateMessage: i18nText, t } = useI18n();
  const [tab, setTab] = useState<"map" | "ranking">("map");
  return (
    <section className="admin-section" data-testid="dispatch-map-page">
      <header className="section-head" data-testid="dispatch-map-header">
        <div>
          <h1>{i18nText("Карта доставки")}</h1>
          <p>{i18nText("Курьеры на смене, их статус и маршруты.")}</p>
        </div>
        <div className="dispatch-tabs" role="group" aria-label={i18nText("Карта доставки")}>
          <button type="button" aria-pressed={tab === "map"} data-testid="dispatch-tab-map" onClick={() => setTab("map")}>
            {t("courierRank.tabMap")}
          </button>
          <button type="button" aria-pressed={tab === "ranking"} data-testid="dispatch-tab-ranking" onClick={() => setTab("ranking")}>
            {t("courierRank.tabRanking")}
          </button>
        </div>
      </header>
      {tab === "map" ? <CourierMapPanel /> : <CourierRanking />}
    </section>
  );
}
