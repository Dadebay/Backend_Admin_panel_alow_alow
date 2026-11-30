import { getLocale } from "./locale-store.ts";
import { translateSourceText } from "./source-text.ts";

/** For event handlers, validation and presentation helpers outside React. */
export function translateUiText<T>(
  message: T,
  params?: Record<string, string | number | null | undefined>,
): T {
  return translateSourceText(getLocale(), message, params);
}

export function presentationLocale() {
  return { ru: "ru-RU", tk: "tk-TM", tr: "tr-TR" }[getLocale()];
}
