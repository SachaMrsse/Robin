import { getT } from "@/lib/i18n/server";
import { Check } from "lucide-react";
import type { ProfileCheck } from "@/lib/data/profile-score";
import { cn } from "@/lib/utils";

/** How ready the profile is, and what to fill next, each item a link to its field. */
export async function ProfileScoreCard({ score, checks }: { score: number; checks: ProfileCheck[] }) {
  const t = await getT();
  const todo = checks.filter((c) => !c.done);
  return (
    <section
      className="mb-8 max-w-4xl rounded-2xl bg-surface ring-1 ring-border/60 p-5 shadow-paper"
      aria-label={t("Complétude du profil")}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{t("Profil prêt à")}</p>
          <p className="mt-1 font-display text-5xl leading-none tabular-nums">{score} %</p>
        </div>
        <p className="max-w-sm text-sm text-muted-foreground">
          {todo.length === 0
            ? t("Tout est là. Robin a ce qu'il faut pour écrire des mails qui te ressemblent.")
            : t(
                "Plus ton profil est complet, plus les mails sont précis. Robin n'invente rien : il n'utilise que ce qui est ici.",
              )}
        </p>
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", score >= 80 ? "bg-success" : score >= 50 ? "bg-warning" : "bg-danger")}
          style={{ width: `${score}%` }}
        />
      </div>
      <ul className="mt-4 grid gap-1.5 sm:grid-cols-2">
        {checks.map((c) => (
          <li key={c.id}>
            <a
              href={`#${c.anchor}`}
              className={cn(
                "flex items-start gap-2 rounded-md px-2 py-1.5 text-sm",
                c.done ? "text-muted-foreground" : "hover:bg-muted",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  c.done ? "border-success bg-success text-background" : "border-border",
                )}
              >
                {c.done && <Check className="size-3" />}
              </span>
              <span>
                <span
                  className={cn("font-medium", c.done && "font-normal line-through decoration-muted-foreground/40")}
                >
                  {t(c.label)}
                </span>
                {!c.done && <span className="block text-xs text-muted-foreground">{t(c.why)}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
