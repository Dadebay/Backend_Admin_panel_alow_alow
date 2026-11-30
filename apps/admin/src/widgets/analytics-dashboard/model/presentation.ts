import type { AnalyticsEventType } from "@/src/entities/analytics";
import type { MessageKey } from "@/src/shared/i18n";

export const eventLabelKeys = {
  APP_OPEN: "analytics.event.APP_OPEN",
  SCREEN_VIEW: "analytics.event.SCREEN_VIEW",
  CAFE_VIEW: "analytics.event.CAFE_VIEW",
  CATEGORY_VIEW: "analytics.event.CATEGORY_VIEW",
  PRODUCT_TAP: "analytics.event.PRODUCT_TAP",
  PRODUCT_VIEW: "analytics.event.PRODUCT_VIEW",
  SEARCH: "analytics.event.SEARCH",
  CART_ADD: "analytics.event.CART_ADD",
  CART_REMOVE: "analytics.event.CART_REMOVE",
  CART_VIEW: "analytics.event.CART_VIEW",
  CART_CLEAR: "analytics.event.CART_CLEAR",
  CHECKOUT_START: "analytics.event.CHECKOUT_START",
  CHECKOUT_ERROR: "analytics.event.CHECKOUT_ERROR",
  FAVORITE_ADD: "analytics.event.FAVORITE_ADD",
  FAVORITE_REMOVE: "analytics.event.FAVORITE_REMOVE",
  BANNER_TAP: "analytics.event.BANNER_TAP",
  NOTIFICATION_OPEN: "analytics.event.NOTIFICATION_OPEN",
} as const satisfies Record<AnalyticsEventType, MessageKey>;

export function number(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value);
}
export function money(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "TMT",
    maximumFractionDigits: 2,
  }).format(value);
}
export function instant(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Ashgabat",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
