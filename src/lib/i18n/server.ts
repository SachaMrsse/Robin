import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { defaultLocale, isLocale, LOCALE_COOKIE, translator, type Locale } from "./core";

/** The locale of this request (cookie set in Settings), or the default outside a request (scheduler). */
export const getLocale = cache(async (): Promise<Locale> => {
  try {
    const value = (await cookies()).get(LOCALE_COOKIE)?.value;
    return isLocale(value) ? value : defaultLocale();
  } catch {
    return defaultLocale();
  }
});

export async function getT() {
  return translator(await getLocale());
}
