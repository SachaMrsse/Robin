"use client";

import { useT } from "@/lib/i18n/client";
import { Check, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { batchStatusAction, dismissBatchAction, stopBatchAction } from "@/app/(app)/spontaneous/actions";
import { Button } from "@/components/ui/button";
import type { BatchKind, BatchProgress } from "@/lib/outreach/batch";
import { cn } from "@/lib/utils";

export interface BatchView {
  id: string;
  kind: BatchKind;
  status: "running" | "done" | "stopped" | "failed";
  error: string | null;
  progress: BatchProgress;
}

const TITLE: Record<BatchKind, string> = {
  contacts: "Recherche des contacts",
  draft: "Préparation des brouillons",
  send: "Envoi des candidatures",
  schedule: "Programmation des envois",
};

/** Progress of the background batch. Polls while it runs and refreshes the page as companies move. */
export function BatchPanel({ initial }: { initial: BatchView | null }) {
  const t = useT();
  const router = useRouter();
  const [run, setRun] = useState(initial);
  const [, start] = useTransition();
  const lastDone = useRef(initial?.progress.done ?? 0);

  useEffect(() => {
    if (run?.status !== "running") return;
    const timer = setInterval(async () => {
      const next = (await batchStatusAction()) as BatchView | null;
      setRun(next);
      if (!next || next.progress.done !== lastDone.current || next.status !== "running") {
        lastDone.current = next?.progress.done ?? 0;
        router.refresh();
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [run?.status, router]);

  if (!run) return null;
  const { progress: p } = run;
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const running = run.status === "running";

  return (
    <section
      aria-live="polite"
      className="mb-6 rounded-2xl bg-surface ring-1 ring-border/60 p-5 shadow-paper"
      aria-label={t("Tâche en arrière-plan")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {running ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : run.status === "done" ? (
            <Check className="size-4 text-success" />
          ) : (
            <X className="size-4 text-danger" />
          )}
          <h2 className="text-sm font-medium">
            {t(TITLE[run.kind])}
            {!running &&
              (run.status === "done" ? t(" · terminé") : run.status === "stopped" ? t(" · arrêté") : " · interrompu")}
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {t("{0} / {1} · {2} avec email", [p.done, p.total, p.ok])}
            {p.partial ? ` · ${p.partial} avec LinkedIn, email à trouver` : ""}
            {p.failed ? ` · ${p.failed} sans résultat` : ""}
          </span>
        </div>
        {running ? (
          <Button size="sm" variant="ghost" onClick={() => start(() => stopBatchAction(run.id))}>
            {t("Arrêter")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setRun(null);
              start(() => dismissBatchAction(run.id));
            }}
          >
            {t("Fermer")}
          </Button>
        )}
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full transition-all duration-500", running ? "bg-foreground" : "bg-success")}
          style={{ width: `${pct}%` }}
        />
      </div>
      {running && p.current && (
        <p className="mt-2 text-xs text-muted-foreground">{t("En cours : {0}…", [p.current])}</p>
      )}
      {run.error && <p className="mt-2 text-sm text-danger">{t("Arrêt : {0}", [run.error])}</p>}
      {p.log.length > 0 && (
        <ul className="mt-3 max-h-44 space-y-1 overflow-y-auto text-xs">
          {p.log.map((l, i) => (
            <li key={i} className="flex gap-2">
              <span
                className={cn(
                  "shrink-0",
                  l.ok ? "text-success" : l.partial ? "text-[var(--dot-robin)]" : "text-muted-foreground",
                )}
              >
                {l.ok ? "✓" : l.partial ? "◐" : "·"}
              </span>
              <span className="font-medium">{l.company}</span>
              <span className="text-muted-foreground">{l.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
