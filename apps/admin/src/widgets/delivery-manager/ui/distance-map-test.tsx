import { lazy, Suspense, useMemo, useState } from "react";
import { useBranches } from "@/src/entities/branch";
import { useI18n } from "@/src/shared/i18n";
import {
  adviseRateChange,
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
  const [expected, setExpected] = useState("");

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
  const expectedNumber = parseDecimal(expected);
  const advice = result && expectedNumber !== null ? adviseRateChange(result, expectedNumber) : null;

  const thresholds: number[] = [];
  for (const tier of tiers ?? []) {
    const after = parseDecimal(tier.afterKilometers);
    if (after === null || after <= (thresholds[thresholds.length - 1] ?? 0)) break;
    thresholds.push(after);
  }
  const main = result?.segments.reduce((best, segment) =>
    segment.amount > best.amount ? segment : best,
  );
  const when = (sameFee ? "day" : period) === "day" ? t("d.calcDay") : t("d.calcNight");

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
                  <dt>{t("d.mapNearest")}</dt>
                  <dd>{nearest.branch.name}</dd>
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
                  <label className="form-grid delivery-map-test-expected">
                    <span>{t("d.mapExpected")}</span>
                    <input
                      data-testid="delivery-map-test-expected"
                      inputMode="decimal"
                      value={expected}
                      onChange={(event) => setExpected(event.target.value)}
                      placeholder="35"
                    />
                  </label>
                  <div className="delivery-map-test-advice" data-testid="delivery-map-test-advice">
                    <strong>{t("d.mapAdviceTitle")}</strong>
                    {advice === null && main && (
                      <p>
                        {t("d.mapAdviceGeneral", {
                          range: bandLabel(t, thresholds, main.band),
                        })}
                      </p>
                    )}
                    {advice?.kind === "ok" && <p>{t("d.mapAdviceOk")}</p>}
                    {advice?.kind === "minimum" && <p>{t("d.mapAdviceMinimum")}</p>}
                    {(advice?.kind === "low" || advice?.kind === "high") && (
                      <p>
                        {t(advice.kind === "low" ? "d.mapAdviceLow" : "d.mapAdviceHigh", {
                          fee: result.fee,
                          expected: expectedNumber ?? 0,
                          range: bandLabel(t, thresholds, advice.band),
                          when,
                          delta: fmt(advice.delta),
                          newRate: fmt(advice.newRate),
                        })}
                      </p>
                    )}
                  </div>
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
