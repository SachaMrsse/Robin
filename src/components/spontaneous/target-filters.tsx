"use client";

import { useT } from "@/lib/i18n/client";
import { Search, X } from "lucide-react";
import { PixelRobin } from "@/components/brand/pixel-robin";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface FilterOptions {
  tiers: { id: string; label: string }[];
  countries: string[];
  sectors: string[];
  targets: string[];
  priorities: string[];
}

const KEYS = ["show", "core", "tier", "country", "sector", "target", "priority", "mail", "q"] as const;

const STAGES = [
  { value: "find", label: "Personne à trouver" },
  { value: "people", label: "Email à trouver" },
  { value: "ready", label: "Prêtes à écrire" },
  { value: "sent", label: "Envoyées" },
];

/** Filters live in the URL: a filtered view can be bookmarked and shared with yourself. */
export function TargetFilters({
  options,
  shown,
  total,
  fixedStage = false,
}: {
  options: FilterOptions;
  shown: number;
  total: number;
  /** On a tour page the stage is set by the tour, so its select is hidden. */
  fixedStage?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  function set(key: (typeof KEYS)[number], value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }
  const active = KEYS.some((k) => (k !== "show" || !fixedStage ? params.get(k) : false));

  const select = (key: (typeof KEYS)[number], label: string, items: { value: string; label: string }[]) => (
    <Select
      aria-label={label}
      value={params.get(key) ?? ""}
      onChange={(e) => set(key, e.target.value)}
      className={cn("w-full", params.get(key) && "border-foreground/50 font-medium")}
    >
      <option value="">{label}</option>
      {items.map((i) => (
        <option key={i.value} value={i.value}>
          {t(i.label)}
        </option>
      ))}
    </Select>
  );

  return (
    <div className={cn("mb-4 space-y-2", pending && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="relative min-w-56 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            set("q", String(new FormData(e.currentTarget).get("q") ?? "").trim());
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            key={params.get("q") ?? ""}
            name="q"
            defaultValue={params.get("q") ?? ""}
            placeholder={t("Entreprise, nom, email…")}
            aria-label={t("Rechercher dans la liste")}
            className="h-9 w-full rounded-full bg-muted/70 pr-3 pl-8.5 text-sm placeholder:text-muted-foreground/70 focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
          />
        </form>
        <button
          type="button"
          aria-pressed={params.get("core") === "1"}
          onClick={() => set("core", params.get("core") === "1" ? "" : "1")}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors",
            params.get("core") === "1"
              ? "bg-foreground text-background"
              : "bg-muted/70 text-muted-foreground hover:text-foreground",
          )}
          title={t("Les entreprises Cœur ont droit à Hunter (crédits limités)")}
        >
          <PixelRobin className="h-3.5 w-auto" breast="var(--dot-robin)" /> {t("Cœur")}
        </button>
        {!fixedStage && <div className="w-44">{select("show", t("Étape"), STAGES)}</div>}
        {options.sectors.length > 1 && (
          <div className="w-40">
            {select(
              "sector",
              t("Secteur"),
              options.sectors.map((s) => ({ value: s, label: s })),
            )}
          </div>
        )}
        <div className="w-44">
          {select(
            "tier",
            t("Catégorie"),
            options.tiers.map((item) => ({ value: item.id, label: item.label })),
          )}
        </div>
        {options.priorities.length > 1 && (
          <div className="w-36">
            {select(
              "priority",
              t("Priorité"),
              options.priorities.map((p) => ({ value: p, label: t("Priorité {0}", [p]) })),
            )}
          </div>
        )}
        {options.countries.length > 1 && (
          <div className="w-36">
            {select(
              "country",
              t("Pays"),
              options.countries.map((c) => ({ value: c, label: c })),
            )}
          </div>
        )}
      </div>
      <div className="flex h-6 items-center justify-between">
        {active ? (
          <button
            type="button"
            onClick={() => {
              const keep = new URLSearchParams();
              for (const k of ["view", "step", "scope"]) if (params.get(k)) keep.set(k, params.get(k)!);
              start(() => router.replace(keep.size ? `${pathname}?${keep}` : pathname, { scroll: false }));
            }}
            className="-ml-1 inline-flex h-6 items-center gap-1 rounded px-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3" /> {t("Effacer les filtres")}
          </button>
        ) : (
          <span />
        )}
        <span className="text-[11px] tracking-wider text-muted-foreground uppercase tabular-nums">
          {shown === total ? t("{0} entreprises", [total]) : t("{0} sur {1}", [shown, total])}
        </span>
      </div>
    </div>
  );
}
