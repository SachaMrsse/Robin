import { getT } from "@/lib/i18n/server";
import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface RoundData {
  companies: number;
  core: number;
  toFind: number; // companies still missing a person or an email (tour 2)
  people: number;
  emails: number;
  ready: number;
  sent: number;
}

const ROUNDS = [
  { n: 1, title: "Entreprises", hint: "Trouver des entreprises qui collent à ton profil." },
  { n: 2, title: "Personnes et emails", hint: "Recruteurs et associés : LinkedIn, puis email." },
  { n: 3, title: "Écrire", hint: "Mail personnalisé avec ton CV, puis Suivi." },
] as const;

function count(d: RoundData, n: number) {
  return n === 1 ? d.companies : n === 2 ? d.toFind : d.ready;
}

/** The round with work waiting: what the next click should be. */
function nextRound(d: RoundData) {
  return d.companies === 0 ? 1 : d.toFind > 0 ? 2 : 3;
}

/** Overview: three cards, each opens its tour. The one with work waiting is in orange. */
export async function ProspectRounds({ d }: { d: RoundData }) {
  const t = await getT();
  const focus = nextRound(d);
  const units = [
    t("dans ta liste{0}", [d.core ? t(", {0} en Cœur", [d.core]) : ""]),
    t("à compléter · {0} personnes, {1} emails", [d.people, d.emails]),
    t("prêtes à écrire · {0} envoyée{1}", [d.sent, d.sent > 1 ? "s" : ""]),
  ];
  const cta = [t("Chercher des entreprises"), t("Trouver les personnes"), t("Choisir à qui écrire")];
  return (
    <ol className="stagger mb-8 grid gap-3 lg:grid-cols-3">
      {ROUNDS.map((r, i) => {
        const on = focus === r.n;
        return (
          <li key={r.n}>
            <Link
              href={`/spontaneous?step=${r.n}`}
              className={cn(
                "lift group flex h-full flex-col rounded-2xl p-5 transition-colors",
                on ? "bg-primary text-primary-foreground" : "bg-surface ring-1 ring-border/60 hover:ring-border",
              )}
            >
              <p className={cn("text-xs tracking-wider uppercase", on ? "opacity-75" : "text-muted-foreground")}>
                {t("Tour {0} · {1}", [r.n, t(r.title)])}
              </p>
              <p className="mt-3 flex items-baseline gap-2">
                <span className="font-display text-5xl tabular-nums">{count(d, r.n)}</span>
                <span className={cn("text-sm", on ? "opacity-80" : "text-muted-foreground")}>{units[i]}</span>
              </p>
              <p className={cn("mt-2 text-sm", on ? "opacity-85" : "text-muted-foreground")}>{t(r.hint)}</p>
              <span
                className={cn(
                  "mt-5 inline-flex h-9 w-fit items-center gap-1.5 rounded-full px-4 text-sm font-medium",
                  on ? "bg-primary-foreground text-primary" : "bg-foreground text-background",
                )}
              >
                {cta[i]} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Inside a tour: where you are, the other tours one click away, and a way out. */
export async function ProspectStepper({ step, d }: { step: 1 | 2 | 3; d: RoundData }) {
  const t = await getT();
  return (
    <nav aria-label={t("Tours de prospection")} className="mb-6 flex items-center gap-2">
      <ol className="flex flex-1 items-center gap-1.5 overflow-x-auto rounded-full bg-muted/70 p-1">
        {ROUNDS.map((r) => {
          const on = r.n === step;
          const past = r.n < step;
          return (
            <li key={r.n} className="flex-1">
              <Link
                href={`/spontaneous?step=${r.n}`}
                aria-current={on ? "step" : undefined}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm whitespace-nowrap transition-colors",
                  on ? "bg-surface font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-full text-[11px] tabular-nums",
                    on ? "bg-primary text-primary-foreground" : past ? "bg-foreground/80 text-background" : "bg-border",
                  )}
                >
                  {past ? <Check className="size-3" /> : r.n}
                </span>
                {t(r.title)}
                <span className="text-xs text-muted-foreground tabular-nums">{count(d, r.n)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      <Link
        href="/spontaneous"
        title={t("Quitter le parcours")}
        aria-label={t("Quitter le parcours")}
        className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </Link>
    </nav>
  );
}
