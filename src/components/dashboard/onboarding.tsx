import { getT } from "@/lib/i18n/server";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { OnboardingStep } from "@/lib/data/onboarding";
import { DotMeter } from "./stat-row";

/** Setup progress: shows only what is left to do, the finished steps are just counted. */
export async function Onboarding({ steps }: { steps: OnboardingStep[] }) {
  const t = await getT();
  const done = steps.filter((s) => s.done).length;
  const left = steps.filter((s) => !s.done);
  if (left.length === 0) return null;
  return (
    <section className="mb-10 rounded-2xl bg-surface p-5 ring-1 ring-border/60">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-sm font-medium">{t("Bien démarrer")}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{t("{0} / {1} faits", [done, steps.length])}</span>
      </div>
      <div className="mt-3 mb-3">
        <DotMeter share={done / steps.length} tone="primary" />
      </div>
      <ol className="divide-y divide-border">
        {left.map((s) => (
          <li key={s.id}>
            <Link href={s.href} className="group flex items-center gap-3 py-2.5 text-sm">
              <span aria-hidden className="size-1.5 shrink-0 bg-border group-hover:bg-primary" />
              <span className="font-medium">{t(s.label)}</span>
              {s.optional && <span className="text-xs text-muted-foreground">{t("optionnel")}</span>}
              <span className="hidden truncate text-xs text-muted-foreground sm:inline">{t(s.hint)}</span>
              <ArrowRight className="ml-auto size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
