import { en } from "./en";

export const LOCALES = ["en", "fr"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = "robin-locale";

export const isLocale = (x: unknown): x is Locale => LOCALES.includes(x as Locale);

/** The locale of a new browser: DEFAULT_LOCALE from the environment, English otherwise. */
export function defaultLocale(): Locale {
  const env = process.env.NEXT_PUBLIC_DEFAULT_LOCALE;
  return isLocale(env) ? env : "en";
}

export type Values = readonly (string | number | null | undefined)[];
export type Translate = (text: string, values?: Values) => string;

/**
 * The French source text is the message key (gettext style): French is shown as written, other
 * locales look it up in their catalog and fall back to French. `{0}`, `{1}`… are replaced by `values`;
 * `{0|item|items}` picks a form from the number in `{0}` (French plural suffixes are plain values).
 */
export function translate(locale: Locale, text: string, values?: Values): string {
  const message = locale === "fr" ? text : (en[text] ?? text);
  if (!values?.length) return message;
  return message
    .replace(/\{(\d+)\|([^|}]*)\|([^}]*)\}/g, (m, i: string, one: string, many: string) =>
      Number(values[Number(i)]) === 1 ? one : many,
    )
    .replace(/\{(\d+)\}/g, (m, i: string) => {
      const v = values[Number(i)];
      return v === undefined || v === null ? "" : String(v);
    });
}

export const translator =
  (locale: Locale): Translate =>
  (text, values) =>
    translate(locale, text, values);

/** BCP 47 tag for dates and numbers. */
export const intlLocale = (locale: Locale) => (locale === "fr" ? "fr-FR" : "en-GB");
