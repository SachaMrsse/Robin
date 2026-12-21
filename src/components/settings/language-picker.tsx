"use client";

import { useTransition } from "react";
import { setLocaleAction } from "@/app/(app)/settings/actions";
import { useLocale } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/core";
import { cn } from "@/lib/utils";

const OPTIONS: { key: Locale; label: string }[] = [
  { key: "en", label: "English" },
  { key: "fr", label: "Français" },
];

/** Language names stay in their own language, so anyone can find theirs. */
export function LanguagePicker({ className }: { className?: string }) {
  const locale = useLocale();
  const [pending, start] = useTransition();
  return (
    <div className={cn("flex w-fit rounded-md border border-border bg-surface p-0.5", className)}>
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          lang={o.key}
          disabled={pending}
          aria-pressed={locale === o.key}
          onClick={() => start(() => setLocaleAction(o.key))}
          className={cn(
            "rounded px-3 py-1 text-sm transition-colors",
            locale === o.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
