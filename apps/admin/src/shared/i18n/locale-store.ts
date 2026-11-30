export type Locale = "ru" | "tk" | "tr";
const STORAGE_KEY = "alowalow.admin.locale";

export function isLocale(value: unknown): value is Locale {
  return value === "ru" || value === "tk" || value === "tr";
}

export function readStoredLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // Storage is optional, including in private mode and non-browser tests.
  }
  return "ru";
}

let locale = readStoredLocale();
const listeners = new Set<() => void>();
export const getLocale = () => locale;
export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function setLocale(next: Locale) {
  if (next === locale) return;
  locale = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* optional */
  }
  listeners.forEach((listener) => listener());
}
