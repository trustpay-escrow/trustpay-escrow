'use client';

import { useState, useEffect, useCallback } from 'react';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import pt from '@/locales/pt.json';
import fr from '@/locales/fr.json';

export type SupportedLocale = 'en' | 'es' | 'pt' | 'fr';

export const SUPPORTED_LOCALES: { code: SupportedLocale; label: string; flag: string }[] = [
  { code: 'en', label: 'English', flag: '🇺🇸' },
  { code: 'es', label: 'Español', flag: '🇪🇸' },
  { code: 'pt', label: 'Português', flag: '🇧🇷' },
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
];

const VALID_LOCALE_CODES: SupportedLocale[] = ['en', 'es', 'pt', 'fr'];

const dictionaries: Record<SupportedLocale, any> = {
  en,
  es,
  pt,
  fr,
};

export const STORAGE_KEY_LOCALE = 'trustpay_locale';

// In-memory pub/sub guarantees instant synchronous cross-component sync across the entire app
const localeListeners = new Set<(locale: SupportedLocale) => void>();

export function detectBrowserLocale(): SupportedLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = localStorage.getItem(STORAGE_KEY_LOCALE) as SupportedLocale | null;
    if (saved && VALID_LOCALE_CODES.includes(saved)) {
      return saved;
    }
    const navLang = (navigator.language || (navigator as any).userLanguage || 'en').toLowerCase();
    if (navLang.startsWith('es')) return 'es';
    if (navLang.startsWith('pt')) return 'pt';
    if (navLang.startsWith('fr')) return 'fr';
    return 'en';
  } catch {
    return 'en';
  }
}

export function getNestedValue(obj: any, path: string): string | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = path.split('.');
  let current = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = current[part];
  }
  return typeof current === 'string' ? current : undefined;
}

export function translate(
  key: string,
  locale: SupportedLocale = 'en',
  params?: Record<string, string | number>
): string {
  const currentDict = dictionaries[locale] || dictionaries.en;
  let text = getNestedValue(currentDict, key);

  // Fallback to English if not found
  if (text === undefined && locale !== 'en') {
    text = getNestedValue(dictionaries.en, key);
  }

  // Fallback to key itself if not found anywhere
  if (text === undefined) {
    return key;
  }

  if (params) {
    Object.entries(params).forEach(([paramKey, val]) => {
      text = text!.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(val));
    });
  }

  return text;
}

const INTL_LOCALE_MAP: Record<SupportedLocale, string> = {
  en: 'en-US',
  es: 'es-ES',
  pt: 'pt-BR',
  fr: 'fr-FR',
};

export function formatTokenAmount(
  amount: number | bigint | string,
  locale: SupportedLocale = 'en',
  tokenSymbol?: string
): string {
  const num = typeof amount === 'string' ? parseFloat(amount) : Number(amount);
  if (isNaN(num)) return `0 ${tokenSymbol || ''}`.trim();

  const formatted = new Intl.NumberFormat(INTL_LOCALE_MAP[locale] || 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 7,
  }).format(num);

  return tokenSymbol ? `${formatted} ${tokenSymbol}` : formatted;
}

export function formatDate(
  dateInput: string | number | Date,
  locale: SupportedLocale = 'en',
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const defaultOptions: Intl.DateTimeFormatOptions = options || {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    };

    return new Intl.DateTimeFormat(INTL_LOCALE_MAP[locale] || 'en-US', defaultOptions).format(d);
  } catch {
    return String(dateInput);
  }
}

export function setGlobalLocale(newLocale: SupportedLocale): void {
  if (!VALID_LOCALE_CODES.includes(newLocale)) return;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = newLocale;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_LOCALE, newLocale);
    }
  } catch {}
  localeListeners.forEach((listener) => listener(newLocale));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('trustpay-locale-change', { detail: newLocale }));
  }
}

// React Hook for application-wide reactive internationalization
export function useI18n() {
  const [locale, setLocaleState] = useState<SupportedLocale>('en');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const initial = detectBrowserLocale();
    setLocaleState(initial);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = initial;
    }

    const handleDirectListener = (next: SupportedLocale) => {
      setLocaleState(next);
    };
    const handleStorageChange = () => {
      const next = detectBrowserLocale();
      setLocaleState(next);
      if (typeof document !== 'undefined') {
        document.documentElement.lang = next;
      }
    };

    localeListeners.add(handleDirectListener);
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('trustpay-locale-change', handleStorageChange);

    return () => {
      localeListeners.delete(handleDirectListener);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('trustpay-locale-change', handleStorageChange);
    };
  }, []);

  const setLocale = useCallback((newLocale: SupportedLocale) => {
    setLocaleState(newLocale);
    setGlobalLocale(newLocale);
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(key, locale, params),
    [locale]
  );

  return {
    locale,
    setLocale,
    t,
    formatAmount: (amount: number | string, token?: string) => formatTokenAmount(amount, locale, token),
    formatDate: (date: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
      formatDate(date, locale, options),
    isMounted: mounted,
    supportedLocales: SUPPORTED_LOCALES,
  };
}
