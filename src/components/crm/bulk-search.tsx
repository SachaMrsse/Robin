"use client";

import { useT } from "@/lib/i18n/client";
import { Loader2, Search, Square, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Outcome = { ok: boolean; message: string };

/**
 * Runs a search on the selected rows, one after the other (so the page stays usable and
 * the APIs are not flooded), with live progress and a stop button.
 */
export function useBulkSearch(run: (id: string) => Promise<Outcome>) {
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number; ok: number } | null>(null);
  const [results, setResults] = useState<Record<string, Outcome>>({});
  const stop = useRef(false);

  async function start(ids: string[]) {
    stop.current = false;
    let ok = 0;
    setProgress({ done: 0, total: ids.length, ok: 0 });
    for (const [i, id] of ids.entries()) {
      if (stop.current) break;
      const r = await run(id).catch((e: Error) => ({ ok: false, message: e.message }));
      if (r.ok) ok++;
      setResults((m) => ({ ...m, [id]: r }));
      setProgress({ done: i + 1, total: ids.length, ok });
      // Refresh every few rows so finished ones move up in the list.
      if ((i + 1) % 5 === 0) router.refresh();
    }
    router.refresh();
    setProgress((p) => (p ? { ...p, total: p.done } : p));
  }
  const running = progress !== null && progress.done < progress.total;
  return { start, stop: () => (stop.current = true), reset: () => setProgress(null), progress, running, results };
}

export function BulkBar({
  picked,
  noun,
  hint,
  bulk,
  onClear,
}: {
  picked: string[];
  noun: [string, string];
  hint: string;
  bulk: ReturnType<typeof useBulkSearch>;
  onClear: () => void;
}) {
  const t = useT();
  const { progress, running } = bulk;
  if (picked.length === 0 && !progress) return null;
  const n = running ? progress!.total : picked.length;
  return (
    <div className="animate-pop-up sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-2 rounded-full bg-foreground p-1.5 pl-5 text-background shadow-xl">
      {running ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          <span className="text-sm tabular-nums">
            {t("Recherche {0} / {1} · {2} complété{3}", [
              progress!.done,
              progress!.total,
              progress!.ok,
              progress!.ok > 1 ? "s" : "",
            ])}
          </span>
          <span className="h-1 w-24 overflow-hidden rounded-full bg-background/20">
            <span
              className="block h-full bg-primary transition-all"
              style={{ width: `${(progress!.done / progress!.total) * 100}%` }}
            />
          </span>
          <button
            type="button"
            onClick={bulk.stop}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-background/10 px-3.5 text-sm hover:bg-background/20"
          >
            <Square className="size-3" /> {t("Arrêter")}
          </button>
        </>
      ) : picked.length > 0 ? (
        <>
          <span className="mr-2 text-sm font-medium tabular-nums">
            {n} {n > 1 ? noun[1] : noun[0]}
          </span>
          <button
            type="button"
            title={hint}
            onClick={() => {
              void bulk.start(picked);
              onClear();
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Search className="size-3.5" /> {t("Lancer la recherche")}
          </button>
          <button
            type="button"
            onClick={onClear}
            className="ml-auto rounded-md p-1.5 opacity-70 hover:bg-background/10 hover:opacity-100"
            aria-label={t("Désélectionner")}
          >
            <X className="size-4" />
          </button>
        </>
      ) : (
        <>
          <span className={cn("text-sm", progress!.ok ? "" : "opacity-80")}>
            {t("Terminé : {0} sur {1} complété{2}.", [progress!.ok, progress!.done, progress!.ok > 1 ? "s" : ""])}
          </span>
          <button
            type="button"
            onClick={bulk.reset}
            className="ml-auto rounded-md p-1.5 opacity-70 hover:bg-background/10 hover:opacity-100"
            aria-label={t("Fermer")}
          >
            <X className="size-4" />
          </button>
        </>
      )}
    </div>
  );
}
