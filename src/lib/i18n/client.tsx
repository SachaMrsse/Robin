"use client";

import { createContext, useContext, useMemo } from "react";
import { translator, type Locale, type Values } from "./core";

const LocaleContext = createContext<Locale>("en");

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);

export function useT() {
  const locale = useLocale();
  return useMemo(() => translator(locale), [locale]);
}

/** Translated text for components that also render on the server without `getT()` (shared UI). */
export function T({ children, values }: { children: string; values?: Values }) {
  return useT()(children, values);
}
