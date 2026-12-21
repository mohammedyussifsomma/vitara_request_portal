'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Globe } from 'lucide-react';
import {
  detectBrowserLocale,
  formatPortalDate,
  getBaseLanguage,
  getLocaleMeta,
  isValidPortalLocale,
  PORTAL_LOCALES,
  UI_STRINGS,
  type PortalLang,
  type PortalLocale,
  type PortalLocaleMeta,
  type UiStringKey,
} from '@/domain/i18n';

const STORAGE_KEY = 'vitara_portal_locale_v1';

interface LanguageContextValue {
  locale: PortalLocale;
  lang: PortalLang;
  localeMeta: PortalLocaleMeta;
  setLocale: (next: PortalLocale) => void;
  t: (key: UiStringKey) => string;
  formatDate: (iso: string, withTime?: boolean) => string;
  formatDateTime: (iso: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  locale: 'en',
  lang: 'en',
  localeMeta: PORTAL_LOCALES[0],
  setLocale: () => {},
  t: (key) => UI_STRINGS.en[key],
  formatDate: (iso, withTime) => formatPortalDate(iso, 'en', withTime),
  formatDateTime: (iso) => formatPortalDate(iso, 'en', true),
});

export function LanguageProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState<PortalLocale>('en');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const initial = isValidPortalLocale(saved)
        ? saved
        : detectBrowserLocale(
            typeof navigator !== 'undefined' ? navigator.languages : undefined
          );
      setLocaleState(initial);
      document.documentElement.lang = initial;
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setLocale = useCallback((next: PortalLocale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // Ignore storage errors
    }
  }, []);

  const lang = getBaseLanguage(locale);
  const localeMeta = useMemo(() => getLocaleMeta(locale), [locale]);

  const t = useCallback(
    (key: UiStringKey) => UI_STRINGS[lang][key] ?? UI_STRINGS.en[key],
    [lang]
  );

  const formatDate = useCallback(
    (iso: string, withTime = false) => formatPortalDate(iso, locale, withTime),
    [locale]
  );

  const formatDateTime = useCallback(
    (iso: string) => formatPortalDate(iso, locale, true),
    [locale]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale,
      lang,
      localeMeta,
      setLocale,
      t,
      formatDate,
      formatDateTime,
    }),
    [locale, lang, localeMeta, setLocale, t, formatDate, formatDateTime]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function LanguageSelect({
  variant = 'surface',
  className = '',
}: {
  variant?: 'surface' | 'header';
  className?: string;
}) {
  const { locale, setLocale, t } = useLanguage();

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <Globe
        className="h-3.5 w-3.5 shrink-0"
        style={{
          color:
            variant === 'header' ? 'var(--header-accent)' : 'var(--accent)',
        }}
      />
      <select
        aria-label={t('languageLabel')}
        value={locale}
        onChange={(e) => {
          const val = e.target.value;
          if (isValidPortalLocale(val)) setLocale(val);
        }}
        className={`w-full rounded-xl border px-2.5 py-1.5 text-xs font-medium outline-none cursor-pointer ${
          variant === 'header'
            ? 'bg-[var(--header-surface)] border-[var(--header-border)] text-[var(--header-text)]'
            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]'
        }`}
      >
        {PORTAL_LOCALES.map((loc) => (
          <option
            key={loc.code}
            value={loc.code}
            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            {loc.flag} {loc.label}
          </option>
        ))}
      </select>
    </div>
  );
}
