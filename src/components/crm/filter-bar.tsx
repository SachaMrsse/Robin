"use client";

import { useT } from "@/lib/i18n/client";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Chip {
  key: string;
  label: string;
  count: number;
}

export interface SelectFilter {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}

/** Instant, client-side filters: a search field, one row of chips with live counts, and optional selects. */
export function FilterBar({
  query,
  onQuery,
  placeholder,
  chips,
  active,
  onChip,
  selects = [],
  shown,
  total,
  onReset,
}: {
  query: string;
  onQuery: (v: string) => void;
  placeholder: string;
  chips: Chip[];
  active: string;
  onChip: (k: string) => void;
  selects?: SelectFilter[];
  shown: number;
  total: number;
  onReset: () => void;
}) {
  const t = useT();
  const filtered = shown !== total;
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-56 flex-1 sm:max-w-sm">
          <span className="sr-only">{t("Rechercher")}</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={placeholder}
            className="h-9 w-full rounded-full bg-surface pr-3 pl-8 text-sm ring-1 ring-border/70 placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none"
          />
        </label>
        {selects.map((s) => (
          <select
            key={s.label}
            aria-label={t(s.label)}
            value={s.value}
            onChange={(e) => s.onChange(e.target.value)}
            className={cn(
              "ui-select h-9 max-w-52 appearance-none rounded-full bg-surface pr-8 pl-3 text-sm ring-1 ring-border/70 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none",
              s.value && "text-primary ring-primary/50",
            )}
          >
            <option value="">{t(s.label)}</option>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </select>
        ))}
        <p className="ml-auto text-xs text-muted-foreground tabular-nums">
          {filtered ? t("{0} sur {1}", [shown, total]) : t("{0} au total", [total])}
          {filtered && (
            <button
              type="button"
              onClick={onReset}
              className="ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-foreground hover:bg-muted"
            >
              <X className="size-3" /> {t("Tout afficher")}
            </button>
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Filtres rapides")}>
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={active === c.key}
            onClick={() => onChip(active === c.key ? "all" : c.key)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors",
              active === c.key
                ? "bg-primary text-primary-foreground"
                : "bg-surface text-muted-foreground ring-1 ring-border/60 hover:text-foreground",
            )}
          >
            {t(c.label)}
            <span className={cn("text-xs tabular-nums", active === c.key ? "opacity-80" : "opacity-60")}>
              {c.count}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Lowercase, accent-free text for forgiving search. */
export const fold = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
