/**
 * Client-side mirror of the backend kilometer pricing
 * (apps/api/src/delivery/delivery-pricing.ts). It exists only so the admin can
 * show a live example while editing; the API stays the source of truth.
 */
export const MIN_DISTANCE_FEE = 15;

export type FeeSegment = {
  /** 0 = base rate, n = rate of tier n. */
  band: number;
  fromKm: number;
  toKm: number;
  km: number;
  rate: number;
  amount: number;
};

export type DistanceFeeBreakdown = {
  segments: FeeSegment[];
  raw: number;
  wholeManat: number;
  fee: number;
  minimumApplied: boolean;
  roundedFrom: number | null;
};

export type TariffInput = {
  baseRate: number;
  tiers: readonly { afterKilometers: number; rate: number }[];
};

export function roundDistanceFee(raw: number) {
  const wholeManat = Math.ceil(raw - 1e-9);
  return Math.max(MIN_DISTANCE_FEE, Math.floor((wholeManat + 3) / 5) * 5);
}

export function calculateDistanceFeeBreakdown(
  distanceKm: number,
  { baseRate, tiers }: TariffInput,
): DistanceFeeBreakdown {
  const segments: FeeSegment[] = [];
  let previous = 0;
  let rate = baseRate;
  let raw = 0;
  let band = 0;
  const push = (to: number) => {
    const km = Math.max(0, Math.min(distanceKm, to) - previous);
    if (km > 0) {
      segments.push({
        band,
        fromKm: previous,
        toKm: previous + km,
        km,
        rate,
        amount: km * rate,
      });
      raw += km * rate;
    }
  };
  for (const tier of tiers) {
    push(tier.afterKilometers);
    previous = tier.afterKilometers;
    rate = tier.rate;
    band += 1;
  }
  push(Number.POSITIVE_INFINITY);
  const wholeManat = Math.ceil(raw - 1e-9);
  const fee = roundDistanceFee(raw);
  return {
    segments,
    raw,
    wholeManat,
    fee,
    minimumApplied: wholeManat < MIN_DISTANCE_FEE && fee === MIN_DISTANCE_FEE,
    roundedFrom: fee !== wholeManat && wholeManat >= MIN_DISTANCE_FEE ? wholeManat : null,
  };
}

/** Parses "4,20" / "4.20"; returns null for anything the form would reject. */
export function parseDecimal(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null;
  const number = Number(text.replace(",", "."));
  return Number.isFinite(number) && number > 0 ? number : null;
}

export type DraftTier = {
  afterKilometers?: unknown;
  dayPricePerKilometer?: unknown;
  nightPricePerKilometer?: unknown;
};

/**
 * Builds a tariff from raw form strings. Returns null when the draft is not
 * valid yet (empty or malformed prices, thresholds not ascending).
 */
export function tariffFromDraft(
  period: "day" | "night",
  baseRate: unknown,
  tiers: readonly DraftTier[] | undefined,
): TariffInput | null {
  const base = parseDecimal(baseRate);
  if (base === null) return null;
  const parsed: TariffInput["tiers"][number][] = [];
  let previous = 0;
  for (const tier of tiers ?? []) {
    const after = parseDecimal(tier.afterKilometers);
    const rate = parseDecimal(
      period === "day" ? tier.dayPricePerKilometer : tier.nightPricePerKilometer,
    );
    if (after === null || rate === null || after <= previous) return null;
    previous = after;
    parsed.push({ afterKilometers: after, rate });
  }
  return { baseRate: base, tiers: parsed };
}

const EARTH_RADIUS_METERS = 6_371_000;

export type GeoPoint = { latitude: number; longitude: number };

/** Same great-circle formula the API uses for branch distances (metres). */
export function haversineMeters(from: GeoPoint, to: GeoPoint) {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLon = rad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(from.latitude)) *
      Math.cos(rad(to.latitude)) *
      Math.sin(dLon / 2) ** 2;
  const bounded = Math.min(1, Math.max(0, a));
  return Math.round(
    EARTH_RADIUS_METERS *
      2 *
      Math.atan2(Math.sqrt(bounded), Math.sqrt(1 - bounded)),
  );
}

export function nearestBranch<T extends GeoPoint>(
  point: GeoPoint,
  branches: readonly T[],
): { branch: T; meters: number } | null {
  let best: { branch: T; meters: number } | null = null;
  for (const branch of branches) {
    const meters = haversineMeters(point, branch);
    if (!best || meters < best.meters) best = { branch, meters };
  }
  return best;
}

export type PriceAdvice =
  | { kind: "ok" }
  | { kind: "minimum" }
  | {
      kind: "low" | "high";
      band: number;
      /** New rate per km for that band so the fee lands on the target. */
      newRate: number;
      delta: number;
    };

/**
 * Suggests which rate to move when the computed fee differs from the fee the
 * staff expects. The band that contributes the most to the total is changed.
 */
export function adviseRateChange(
  breakdown: DistanceFeeBreakdown,
  expected: number,
): PriceAdvice {
  const target = roundDistanceFee(expected);
  if (target === breakdown.fee) return { kind: "ok" };
  const main = breakdown.segments.reduce<FeeSegment | null>(
    (best, segment) => (!best || segment.amount > best.amount ? segment : best),
    null,
  );
  if (!main || main.km <= 0) return { kind: "ok" };
  const kind = target > breakdown.fee ? "low" : "high";
  // A fee of `target` needs the raw sum to land inside (target - 4, target + 1];
  // aim for the middle so the result is not on a rounding edge.
  const targetRaw = target - 1.5;
  const rawDelta = targetRaw - breakdown.raw;
  const newRate = Math.max(0.01, main.rate + rawDelta / main.km);
  if (kind === "high" && breakdown.minimumApplied && target <= 15) {
    return { kind: "minimum" };
  }
  return {
    kind,
    band: main.band,
    newRate: Math.round(newRate * 100) / 100,
    delta: Math.abs(Math.round((newRate - main.rate) * 100) / 100),
  };
}
