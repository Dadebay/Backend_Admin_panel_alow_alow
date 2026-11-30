import { useId, useState } from "react";
import { useI18n } from "@/src/shared/i18n";
import {
  MIN_DISTANCE_FEE,
  calculateDistanceFeeBreakdown,
  parseDecimal,
  tariffFromDraft,
  type DraftTier,
} from "../model/distance-fee";

type Props = {
  dayRate: unknown;
  nightRate: unknown;
  tiers: readonly DraftTier[] | undefined;
  /** False while the district tariff is the selected mode. */
  active: boolean;
};

const QUICK_DISTANCES = [1, 3, 5, 10, 15, 20];

export function fmt(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function bandLabel(
  t: ReturnType<typeof useI18n>["t"],
  thresholds: readonly number[],
  index: number,
) {
  const count = thresholds.length;
  if (count === 0) return t("d.timelineAll");
  if (index >= count) return t("d.timelineLast", { from: fmt(thresholds[count - 1]!) });
  if (index === 0) return t("d.timelineFirst", { to: fmt(thresholds[0]!) });
  return t("d.timelineMid", {
    from: fmt(thresholds[index - 1]!),
    to: fmt(thresholds[index]!),
  });
}

/** Readable "0–4 km / 4–10 km / after 10 km" table built from the draft. */
export function DistanceTariffTimeline({ dayRate, nightRate, tiers }: Omit<Props, "active">) {
  const { t } = useI18n();
  const rows: { range: string; day: string; night: string }[] = [];
  const list = tiers ?? [];
  const thresholds: number[] = [];
  for (const tier of list) {
    const after = parseDecimal(tier.afterKilometers);
    const previous = thresholds[thresholds.length - 1] ?? 0;
    if (after === null || after <= previous) break;
    thresholds.push(after);
  }
  const price = (value: unknown) => {
    const parsed = parseDecimal(value);
    return parsed === null ? "—" : fmt(parsed);
  };
  const count = thresholds.length;
  for (let index = 0; index <= count; index += 1) {
    const range =
      count === 0
        ? t("d.timelineAll")
        : index === count
          ? t("d.timelineLast", { from: fmt(thresholds[index - 1]) })
          : index === 0
            ? t("d.timelineFirst", { to: fmt(thresholds[0]) })
            : t("d.timelineMid", {
                from: fmt(thresholds[index - 1]),
                to: fmt(thresholds[index]),
              });
    rows.push({
      range,
      day: price(index === 0 ? dayRate : list[index - 1]?.dayPricePerKilometer),
      night: price(
        index === 0 ? nightRate : list[index - 1]?.nightPricePerKilometer,
      ),
    });
  }
  return (
    <div className="delivery-timeline" data-testid="delivery-tariff-timeline">
      <h4>{t("d.timelineTitle")}</h4>
      <table>
        <thead>
          <tr>
            <th scope="col">{t("d.timelineRange")}</th>
            <th scope="col">{t("d.timelineDay")}</th>
            <th scope="col">{t("d.timelineNight")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.range}>
              <th scope="row">{row.range}</th>
              <td>{row.day} TMT</td>
              <td>{row.night} TMT</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DistanceFeeCalculator({ dayRate, nightRate, tiers, active }: Props) {
  const { t } = useI18n();
  const inputId = useId();
  const [distance, setDistance] = useState("5");
  const [period, setPeriod] = useState<"day" | "night">("day");
  const tariffs = {
    day: tariffFromDraft("day", dayRate, tiers),
    night: tariffFromDraft("night", nightRate, tiers),
  };
  // Day and night often match; then one price column is clearer than two.
  const sameFees =
    tariffs.day !== null &&
    tariffs.night !== null &&
    [...QUICK_DISTANCES, 25, 50, parseDecimal(distance) ?? 0].every(
      (value) =>
        calculateDistanceFeeBreakdown(value, tariffs.day!).fee ===
        calculateDistanceFeeBreakdown(value, tariffs.night!).fee,
    );
  const km = parseDecimal(distance);
  const tariff = tariffs[sameFees ? "day" : period];
  const result = km !== null && tariff ? calculateDistanceFeeBreakdown(km, tariff) : null;

  return (
    <section
      className="delivery-calculator"
      data-testid="delivery-fee-calculator"
      aria-labelledby={`${inputId}-title`}
    >
      <h3 id={`${inputId}-title`}>{t("d.calcTitle")}</h3>
      <p className="delivery-help">{t("d.calcHint")}</p>
      {!active && <p className="delivery-pricing-hint">{t("d.calcDisabled")}</p>}
      <div className="form-grid delivery-calculator-inputs">
        <label htmlFor={inputId}>
          <span>{t("d.calcDistance")}</span>
          <input
            id={inputId}
            data-testid="delivery-calc-distance"
            inputMode="decimal"
            value={distance}
            onChange={(event) => setDistance(event.target.value)}
          />
        </label>
        {!sameFees && (
        <div className="delivery-segmented" role="group" aria-label={t("d.calcWhen")}>
          {(["day", "night"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={period === value}
              className={period === value ? "is-active" : undefined}
              data-testid={`delivery-calc-${value}`}
              onClick={() => setPeriod(value)}
            >
              {value === "day" ? t("d.calcDay") : t("d.calcNight")}
            </button>
          ))}
        </div>
        )}
      </div>
      {result ? (
        <div className="delivery-calculator-result" data-testid="delivery-calc-result" aria-live="polite">
          <ul>
            {result.segments.map((segment) => (
              <li key={segment.fromKm}>
                {t("d.calcLine", {
                  km: fmt(Number(segment.km.toFixed(2))),
                  rate: fmt(segment.rate),
                  amount: fmt(Number(segment.amount.toFixed(2))),
                })}
              </li>
            ))}
          </ul>
          <p>{t("d.calcRaw", { raw: fmt(Number(result.raw.toFixed(2))) })}</p>
          {result.minimumApplied && <p>{t("d.calcMin", { min: MIN_DISTANCE_FEE })}</p>}
          {result.roundedFrom !== null && (
            <p>{t("d.calcRound", { whole: result.roundedFrom, fee: result.fee })}</p>
          )}
          <p className="delivery-calculator-total">
            <span>{t("d.calcResult")}</span>
            <strong data-testid="delivery-calc-total">{result.fee} TMT</strong>
          </p>
        </div>
      ) : (
        <p className="delivery-pricing-hint" data-testid="delivery-calc-invalid">
          {t("d.calcInvalid")}
        </p>
      )}
      <div className="delivery-quick">
        <h4>{t("d.calcQuick")}</h4>
        <table>
          <thead>
            <tr>
              <th scope="col" />
              {sameFees ? (
                <th scope="col">{t("d.calcPrice")}</th>
              ) : (
                <>
                  <th scope="col">{t("d.calcDay")}</th>
                  <th scope="col">{t("d.calcNight")}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {QUICK_DISTANCES.map((value) => (
              <tr key={value}>
                <th scope="row">{t("d.calcQuickKm", { km: value })}</th>
                {(sameFees ? (["day"] as const) : (["day", "night"] as const)).map((p) => {
                  const item = tariffs[p];
                  return (
                    <td key={p}>
                      {item ? `${calculateDistanceFeeBreakdown(value, item).fee} TMT` : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
