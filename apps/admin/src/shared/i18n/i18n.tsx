import {
  createContext,
  useRef,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  useState,
  type ReactNode,
} from "react";
import { ru, type MessageKey } from "./messages/ru";
import { tk } from "./messages/tk";
import { tr } from "./messages/tr";

import {
  getLocale,
  setLocale as persistLocale,
  subscribeLocale,
  readStoredLocale,
  isLocale,
  type Locale,
} from "./locale-store";
import {
  ensureLocaleMessages,
  localeMessagesReady,
  translateSourceText,
} from "./source-text";
export { readStoredLocale, isLocale };
export type { Locale };
export const LOCALES: readonly { id: Locale; label: string; short: string }[] =
  [
    { id: "ru", label: "Русский", short: "RU" },
    { id: "tk", label: "Türkmençe", short: "TK" },
    { id: "tr", label: "Türkçe", short: "TR" },
  ];
export type { MessageKey };

const dictionaries: Record<Locale, Record<MessageKey, string>> = {
  ru,
  tk,
  tr,
};
const htmlLang: Record<Locale, string> = { ru: "ru", tk: "tk", tr: "tr" };

export type TranslateParams = Record<
  string,
  string | number | null | undefined
>;
export type Translate = (key: MessageKey, params?: TranslateParams) => string;

/** All selectable locales provide the same typed keys. */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: TranslateParams,
): string {
  const template = dictionaries[locale][key] ?? ru[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Translate UI sources at the point of display; server-owned names are left intact. */
export function translateRussianMessage<T>(
  locale: Locale,
  message: T,
  params?: TranslateParams,
): T {
  return translateSourceText(locale, message, params);
}

export { translateUiText, presentationLocale } from "./text";
import { translateUiText } from "./text";

type I18nValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  translateMessage: typeof translateUiText;
};

const I18nContext = createContext<I18nValue>({
  locale: "ru",
  setLocale: () => undefined,
  t: (key, params) => translate("ru", key, params),
  translateMessage: (message) => message,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore<Locale>(
    subscribeLocale,
    getLocale,
    () => "ru",
  );
  const requestedLocale = useRef(locale);
  const [loaded, setLoaded] = useState(() => localeMessagesReady(locale));
  const [loadFailed, setLoadFailed] = useState(false);
  const loadInitial = () => {
    setLoadFailed(false);
    void ensureLocaleMessages(locale)
      .then(() => setLoaded(true))
      .catch(() => setLoadFailed(true));
  };
  useEffect(() => {
    let active = true;
    void ensureLocaleMessages(locale)
      .then(() => {
        if (active) setLoaded(true);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [locale]);
  useEffect(() => {
    document.documentElement.lang = htmlLang[locale];
    document.title = translate(locale, "shell.pageTitle");
  }, [locale]);
  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale: (next) => {
        requestedLocale.current = next;
        void ensureLocaleMessages(next)
          .then(() => {
            if (requestedLocale.current === next) persistLocale(next);
          })
          .catch(() => setLoadFailed(true));
      },
      t: (key, params) => translate(locale, key, params),
      translateMessage: (message, params) =>
        translateRussianMessage(locale, message, params),
    }),
    [locale],
  );
  if (!loaded)
    return (
      <div className="async-state" role="status">
        {translate(locale, "shell.sectionLoading")}
        {loadFailed && (
          <button type="button" onClick={loadInitial}>
            {translate(locale, "shell.retry")}
          </button>
        )}
      </div>
    );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      className={`language-switcher${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={t("lang.label")}
      data-testid="language-switcher"
    >
      {LOCALES.map((item) => (
        <button
          key={item.id}
          type="button"
          className={item.id === locale ? "is-active" : undefined}
          aria-pressed={item.id === locale}
          title={item.label}
          lang={item.id}
          data-testid={`language-${item.id}`}
          onClick={() => setLocale(item.id)}
        >
          {item.short}
        </button>
      ))}
    </div>
  );
}
