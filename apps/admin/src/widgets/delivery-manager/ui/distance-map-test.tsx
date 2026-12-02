import { lazy, Suspense, useMemo, useState } from "react";
import { useBranches } from "@/src/entities/branch";
import { useReverseGeocode } from "@/src/entities/geocoding";
import { useI18n } from "@/src/shared/i18n";
import {
  calculateDistanceFeeBreakdown,
  nearestBranch,
  parseDecimal,
  tariffFromDraft,
  type DraftTier,
  type GeoPoint,
} from "../model/distance-fee";
import { bandLabel, fmt } from "./distance-fee-calculator";

const DistanceTestMap = lazy(() =>
  import("./distance-test-map").then((module) => ({
    default: module.DistanceTestMap,
  })),
);

type Props = {
  dayRate: unknown;
  nightRate: unknown;
  tiers: readonly DraftTier[] | undefined;
};

/** Pick a customer address on the map and see the distance and the fee. */
export function DistanceMapTest({ dayRate, nightRate, tiers }: Props) {
  const { t } = useI18n();
  const branches = useBranches();
  const [point, setPoint] = useState<GeoPoint | null>(null);
  const [period, setPeriod] = useState<"day" | "night">("day");

  const activeBranches = useMemo(
    () =>
      (branches.data ?? [])
        .filter((branch) => branch.isActive)
        .map((branch) => ({
          id: branch.id,
          name: branch.name,
          latitude: branch.latitude,
          longitude: branch.longitude,
        })),
    [branches.data],
  );
  const nearest = point ? nearestBranch(point, activeBranches) : null;
  const address = useReverseGeocode(point?.latitude ?? null, point?.longitude ?? null);
  const km = nearest ? nearest.meters / 1000 : null;
  const tariffs = {
    day: tariffFromDraft("day", dayRate, tiers),
    night: tariffFromDraft("night", nightRate, tiers),
  };
  const bothFees =
    km !== null && tariffs.day && tariffs.night
      ? [
          calculateDistanceFeeBreakdown(km, tariffs.day).fee,
          calculateDistanceFeeBreakdown(km, tariffs.night).fee,
        ]
      : null;
  const sameFee = bothFees !== null && bothFees[0] === bothFees[1];
  const tariff = tariffs[sameFee ? "day" : period];
  const result = km !== null && tariff ? calculateDistanceFeeBreakdown(km, tariff) : null;

  const thresholds: number[] = [];
  for (const tier of tiers ?? []) {
    const after = parseDecimal(tier.afterKilometers);
    if (after === null || after <= (thresholds[thresholds.length - 1] ?? 0)) break;
    thresholds.push(after);
  }

  return (
    <section className="delivery-map-test" data-testid="delivery-map-test">
      <div>
        <h3>{t("d.mapTestTitle")}</h3>
        <p className="delivery-help">{t("d.mapTestHint")}</p>
      </div>
      <div className="delivery-map-test-grid">
        {activeBranches.length === 0 ? (
          <p className="delivery-pricing-hint" data-testid="delivery-map-test-no-branches">
            {branches.isPending ? t("d.mapLoading") : t("d.mapNoBranches")}
          </p>
        ) : (
          <Suspense fallback={<div className="empty-state">{t("d.mapLoading")}</div>}>
            <DistanceTestMap
              branches={activeBranches}
              point={point}
              nearest={nearest?.branch ?? null}
              onPick={setPoint}
            />
          </Suspense>
        )}
        <div className="delivery-map-test-result" aria-live="polite">
          {!point || !nearest ? (
            <p className="delivery-help">{t("d.mapPick")}</p>
          ) : (
            <>
              <dl className="delivery-map-test-facts">
                <div>
                  <dt>{t("d.mapAddress")}</dt>
                  <dd data-testid="delivery-map-test-address">
                    {address.isPending
                      ? "…"
                      : (address.data?.line ?? t("d.mapAddressUnknown"))}
                  </dd>
                </div>
                <div>
                  <dt>{t("d.mapDistance")}</dt>
                  <dd data-testid="delivery-map-test-km">
                    {t("d.mapKm", { km: (nearest.meters / 1000).toFixed(2) })}
                  </dd>
                </div>
                <div>
                  <dt>{t("d.mapPrice")}</dt>
                  <dd className="delivery-map-test-price" data-testid="delivery-map-test-price">
                    {result ? `${result.fee} TMT` : "—"}
                  </dd>
                </div>
              </dl>
              {!sameFee && bothFees && (
                <div className="delivery-segmented" role="group" aria-label={t("d.calcWhen")}>
                  {(["day", "night"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={period === value}
                      className={period === value ? "is-active" : undefined}
                      onClick={() => setPeriod(value)}
                    >
                      {value === "day" ? t("d.calcDay") : t("d.calcNight")}
                    </button>
                  ))}
                </div>
              )}
              {result ? (
                <>
                  <ul className="delivery-map-test-segments">
                    {result.segments.map((segment) => (
                      <li key={segment.band}>
                        <b>{bandLabel(t, thresholds, segment.band)}</b>
                        {" · "}
                        {t("d.calcLine", {
                          km: fmt(Number(segment.km.toFixed(2))),
                          rate: fmt(segment.rate),
                          amount: fmt(Number(segment.amount.toFixed(2))),
                        })}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="delivery-pricing-hint">{t("d.calcInvalid")}</p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
