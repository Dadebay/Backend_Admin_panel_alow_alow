import type { Locale } from "./locale-store";
import { sourceRu } from "./messages/source-ru.ts";

const catalogs: Partial<Record<Locale, Record<string, string>>> = {
  ru: sourceRu,
};
const pending = new Map<Locale, Promise<void>>();
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const reverse = new Map<string, string>();
type Pattern = { regex: RegExp; names: string[]; target: string };
const patterns = new Map<Locale, Pattern[]>();
const translatedPatterns: Pattern[] = [];
const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function localeMessagesReady(locale: Locale) {
  return Boolean(catalogs[locale]);
}

export function ensureLocaleMessages(locale: Locale): Promise<void> {
  if (catalogs[locale]) return Promise.resolve();
  const existing = pending.get(locale);
  if (existing) return existing;
  const promise = (
    locale === "tk"
      ? import("./messages/source-tk.ts").then((module) => module.sourceTk)
      : import("./messages/source-tr.ts").then((module) => module.sourceTr)
  )
    .then((catalog) => {
      catalogs[locale] = catalog;
      for (const [source, target] of Object.entries(catalog)) {
        reverse.set(normalize(target), source);
        if (
          /\{\w+\}/.test(target) &&
          (target.replace(/\{\w+\}/g, "").match(/\p{L}/gu)?.length ?? 0) >= 3
        )
          translatedPatterns.push(compilePattern(target, source));
      }
    })
    .finally(() => pending.delete(locale));
  pending.set(locale, promise);
  return promise;
}

function compilePattern(source: string, target: string): Pattern {
  const names: string[] = [];
  const parts = source.split(/(\{\w+\})/g).map((part) => {
    if (/^\{\w+\}$/.test(part)) {
      names.push(part.slice(1, -1));
      return "(.+?)";
    }
    return escapeRegex(part);
  });
  return { regex: new RegExp("^" + parts.join("") + "$"), names, target };
}

function interpolate(
  template: string,
  params?: Record<string, string | number | null | undefined>,
) {
  return params
    ? template.replace(/\{(\w+)\}/g, (match, key: string) =>
        key in params ? String(params[key]) : match,
      )
    : template;
}

/** Only known UI sources are translated. User-entered and catalog data stays intact. */
export function translateSourceText<T>(
  locale: Locale,
  value: T,
  params?: Record<string, string | number | null | undefined>,
): T {
  if (typeof value !== "string") return value;
  const source = normalize(value);
  let canonical = reverse.get(source) ?? source;
  if (
    !params &&
    !Object.hasOwn(catalogs[locale] ?? {}, canonical) &&
    !reverse.has(source)
  ) {
    for (const pattern of translatedPatterns) {
      const match = pattern.regex.exec(source);
      if (match) {
        canonical = pattern.target;
        params = Object.fromEntries(
          pattern.names.map((name, i) => [name, match[i + 1]]),
        );
        break;
      }
    }
  }
  const catalog = catalogs[locale] ?? {};
  const direct = Object.hasOwn(catalog, canonical)
    ? catalog[canonical]
    : undefined;
  if (
    direct !== undefined ||
    params ||
    (locale === "ru" && reverse.has(source))
  ) {
    const template = direct ?? canonical;
    const result = interpolate(template, params);
    return ((value.startsWith(" ") ? " " + result : result) +
      (value.endsWith(" ") ? " " : "")) as T;
  }
  // Messages from validation schemas and presentation helpers may already contain values.
  let compiled = patterns.get(locale);
  if (!compiled) {
    compiled = Object.entries(catalog)
      .filter(([key]) => /\{\w+\}/.test(key))
      .map(([key, target]) => compilePattern(key, target));
    patterns.set(locale, compiled);
  }
  for (const pattern of compiled) {
    const match = pattern.regex.exec(source);
    if (match)
      return interpolate(
        pattern.target,
        Object.fromEntries(
          pattern.names.map((name, i) => [name, match[i + 1]]),
        ),
      ) as T;
  }
  return value;
}
