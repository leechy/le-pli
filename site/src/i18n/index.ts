import table from './locales.json';
import { en, type Key } from './en';
import { ru } from './ru';

export interface LocaleInfo {
  code: string;
  /** The language's name in that language. */
  name: string;
  dir: 'ltr' | 'rtl';
}

/** The one list of languages. A language is an entry here plus a strings file below. */
export const localeTable = table as LocaleInfo[];
export type Locale = 'en' | 'ru';
export const locales = localeTable.map((l) => l.code) as Locale[];
export const defaultLocale: Locale = 'en';
export const LANG_KEY = 'le-pli-lang';

const strings: Record<Locale, Partial<Record<Key, string>>> = { en, ru };

/** The string for a key; English where the language has none yet. */
export function t(locale: Locale, key: Key): string {
  return strings[locale]?.[key] ?? en[key];
}

export function localeInfo(locale: Locale): LocaleInfo {
  return localeTable.find((l) => l.code === locale) ?? localeTable[0];
}

/** '/examples/' in a language: unchanged for the default one, '/ru/examples/' for Russian. */
export function localePath(locale: Locale, path: string): string {
  return locale === defaultLocale ? path : `/${locale}${path}`;
}

/** Splits a pathname into its language and the path without the language prefix. */
export function splitPath(pathname: string): { locale: Locale; path: string } {
  const first = pathname.split('/')[1] as Locale;
  if (first !== defaultLocale && locales.includes(first)) {
    return { locale: first, path: pathname.slice(first.length + 1) || '/' };
  }
  return { locale: defaultLocale, path: pathname };
}
