"use client";

import { useT } from "@/lib/i18n/client";
import { X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ToolbarPanel {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Short line under the panel title. */
  hint?: string;
  content: ReactNode;
  primary?: boolean;
}

/** A row of buttons; each one opens its panel below, one at a time. Replaces stacked <details>. */
export function PanelToolbar({
  panels,
  initial,
  aside,
}: {
  panels: ToolbarPanel[];
  initial?: string;
  /** Right side of the bar: search, filters, export. */
  aside?: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(initial ?? null);
  const current = panels.find((p) => p.id === open);
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center gap-2" role="toolbar">
        {panels.map((p) => {
          const active = open === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-expanded={active}
              onClick={() => setOpen(active ? null : p.id)}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors",
                active
                  ? "border-foreground bg-foreground text-background"
                  : p.primary
                    ? "border-foreground bg-foreground text-background hover:opacity-90"
                    : "border-border bg-surface hover:bg-muted",
              )}
            >
              {p.icon}
              {t(p.label)}
            </button>
          );
        })}
        {aside && <div className="ml-auto flex flex-wrap items-center gap-2">{aside}</div>}
      </div>
      {current && (
        <section
          className="mt-3 rounded-2xl bg-surface ring-1 ring-border/60 p-5 shadow-paper"
          aria-label={t(current.label)}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-medium">{t(current.label)}</h2>
              {current.hint && <p className="mt-0.5 text-xs text-muted-foreground">{t(current.hint)}</p>}
            </div>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t("Fermer")}
            >
              <X className="size-4" />
            </button>
          </div>
          {current.content}
        </section>
      )}
    </div>
  );
}
