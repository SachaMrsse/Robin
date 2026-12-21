import { getT } from "@/lib/i18n/server";
import { intelLines } from "@/lib/text/clean";

// Older briefs were written in English: show them with the same French labels.
const LABELS: [RegExp, string][] = [
  [/what it does|ce qu.ils font/i, "Ce qu'ils font"],
  [/stage|size|taille/i, "Taille"],
  [/news|projects|actualit/i, "Actualité"],
  [/why|junior|aider/i, "Où tu peux aider"],
];
const frLabel = (l: string) => LABELS.find(([re]) => re.test(l))?.[1] ?? l;

/** A company brief as a calm fact sheet: one line per point, label on the left. */
export async function IntelBrief({ intel }: { intel: string }) {
  const t = await getT();
  const lines = intelLines(intel);
  return (
    <dl className="divide-y divide-dotted divide-border overflow-hidden rounded-2xl bg-surface ring-1 ring-border/60">
      {lines.map((l, i) => (
        <div key={i} className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
          <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span aria-hidden="true" className="inline-flex gap-0.5">
              {[0, 1, 2].map((d) => (
                <span
                  key={d}
                  className="rounded-full bg-[var(--dot-robin)]"
                  style={{ width: 3 + d * 1.5, height: 3 + d * 1.5, opacity: d <= i % 3 ? 1 : 0.35 }}
                />
              ))}
            </span>
            {l.label ? frLabel(l.label) : t("À savoir")}
          </dt>
          <dd className="text-sm leading-relaxed">{l.text}</dd>
        </div>
      ))}
    </dl>
  );
}
