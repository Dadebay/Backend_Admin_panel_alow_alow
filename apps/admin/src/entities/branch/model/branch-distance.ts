import { translateUiText as i18nText } from "../../../shared/i18n/text.ts";
export function formatBranchDistance(distanceMeters: number | null) {
  if (distanceMeters === null) return null;
  if (distanceMeters < 1_000) return i18nText("{p0} м", { p0: Math.round(distanceMeters) });
  return i18nText("{p0} км", { p0: (distanceMeters / 1_000).toFixed(distanceMeters < 10_000 ? 1 : 0) });
}
