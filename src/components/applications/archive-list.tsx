"use client";

import { intlLocale } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n/client";
import { ArrowUpRight, RotateCcw } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { unarchiveApplicationAction } from "@/app/(app)/applications/actions";
import { EmptyState } from "@/components/ui/card";
import type { Status } from "@/lib/stats/funnel";
import { STATUS_LABELS } from "@/lib/stats/labels";

interface ArchivedItem {
  id: string;
  title: string;
  company: string | null;
  status: Status;
  sourceUrl: string | null;
  notes: string | null;
  archivedAt: Date | null;
  matchScore: number | null;
}

const fmt = (d: Date | null, dl: string) =>
  d ? d.toLocaleDateString(dl, { day: "numeric", month: "short", year: "numeric" }) : "";

/** Archived applications: readable, and one click puts one back in Suivi. */
export function ArchiveList({ apps }: { apps: ArchivedItem[] }) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const [items, drop] = useOptimistic(apps, (state, id: string) => state.filter((a) => a.id !== id));
  const [, start] = useTransition();
  if (items.length === 0) return <EmptyState title={t("Rien aux archives pour l'instant")} />;
  return (
    <ul className="stagger divide-y divide-border/70 rounded-2xl bg-surface ring-1 ring-border/60">
      {[...items]
        .sort((a, b) => (b.archivedAt?.getTime() ?? 0) - (a.archivedAt?.getTime() ?? 0))
        .map((a) => (
          <li key={a.id} className="flex items-start gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {a.company ?? a.title}
                {a.company && <span className="font-normal text-muted-foreground"> · {t(a.title)}</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(STATUS_LABELS[a.status])}
                {a.matchScore != null && ` · ${a.matchScore} %`}
                {` · ${t("archivée le {0}", [fmt(a.archivedAt, dl)])}`}
              </p>
              {a.notes && (
                <p className="mt-1 line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{a.notes}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {a.sourceUrl && (
                <a
                  href={a.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("Voir l'offre")}
                  className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ArrowUpRight className="size-4" />
                </a>
              )}
              <button
                type="button"
                onClick={() =>
                  start(async () => {
                    drop(a.id);
                    await unarchiveApplicationAction(a.id);
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
              >
                <RotateCcw className="size-3.5" /> {t("Remettre dans le Suivi")}
              </button>
            </div>
          </li>
        ))}
    </ul>
  );
}
