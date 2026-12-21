"use client";

import { useT } from "@/lib/i18n/client";
import { Sparkles, Undo2 } from "lucide-react";
import { useState, useTransition } from "react";
import { improveTextAction } from "@/app/(app)/actions";
import type { ImproveKind } from "@/lib/ai/improve";
import { cn } from "@/lib/utils";

/**
 * "Améliorer avec l'IA" for one field (input or textarea, by id). The field stays uncontrolled:
 * the new text is written into it, nothing is saved until the form is. "Annuler" puts it back.
 */
export function AIImprove({ kind, target, className }: { kind: ImproveKind; target: string; className?: string }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [before, setBefore] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const field = () => document.getElementById(target) as HTMLInputElement | HTMLTextAreaElement | null;
  const write = (value: string) => {
    const el = field();
    if (!el) return;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.classList.remove("animate-rise");
    void el.offsetWidth; // restart the animation
    el.classList.add("animate-rise");
  };

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-2 text-xs", className)}>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const current = field()?.value ?? "";
            const res = await improveTextAction(kind, current);
            if (!res.ok) return setError(res.message);
            setBefore(current);
            write(res.text);
          })
        }
        className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-60"
      >
        <Sparkles className={cn("size-3.5", pending && "animate-pulse")} strokeWidth={2} />
        {pending ? t("L'IA réécrit…") : t("Améliorer avec l'IA")}
      </button>
      {before !== null && !pending && (
        <button
          type="button"
          onClick={() => {
            write(before);
            setBefore(null);
          }}
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          <Undo2 className="size-3.5" /> {t("Annuler")}
        </button>
      )}
      {before !== null && !pending && <span className="text-muted-foreground">{t("Pense à enregistrer.")}</span>}
      {error && <span className="text-danger">{error}</span>}
    </span>
  );
}
