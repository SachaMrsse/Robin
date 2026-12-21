"use client";

import { useT } from "@/lib/i18n/client";
import { ArrowRight, Check, Loader2, Shuffle } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { discoverAction, followManyAction } from "@/app/(app)/spontaneous/actions";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import type { Place } from "@/lib/geo/places";
import { cn } from "@/lib/utils";

export interface DiscoverOptions {
  sectors: string[];
  roles: string[];
  places: Place[];
}

const SIZES = [
  { value: "", label: "Toutes tailles" },
  { value: "startup", label: "Startups" },
  { value: "scaleup", label: "Scale-ups" },
  { value: "large", label: "Grands groupes" },
];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

/**
 * Tour 1: find companies. The filters only offer what the profile lists (sectors, roles,
 * places): "Tous" lets Robin pick another combination at each search.
 */
export function DiscoverPanel({ options }: { options: DiscoverOptions }) {
  // "Chercher encore" starts a fresh round: remounting clears the last results.
  const [round, setRound] = useState(0);
  return <Round key={round} options={options} onAgain={() => setRound((r) => r + 1)} />;
}

function Round({ options, onAgain }: { options: DiscoverOptions; onAgain: () => void }) {
  const t = useT();
  const [source, setSource] = useState<"" | "hiring">("");
  const [state, action, pending] = useActionState(discoverAction, null);
  const [unpicked, setUnpicked] = useState<{ of: unknown; ids: Set<string> }>({ of: null, ids: new Set() });
  const off = unpicked.of === state ? unpicked.ids : new Set<string>();
  const [done, setDone] = useState<{ of: unknown; msg: string } | null>(null);
  const added = done && done.of === state ? done.msg : null;
  const [adding, startAdd] = useTransition();
  const hits = state?.hits ?? [];
  const chosen = hits.filter((h) => !off.has(h.domain || h.name));
  const empty = !options.sectors.length && !options.roles.length && !options.places.length;

  function toggle(domain: string) {
    const ids = new Set(off);
    if (ids.has(domain)) ids.delete(domain);
    else ids.add(domain);
    setUnpicked({ of: state, ids });
  }

  return (
    <div className="space-y-5">
      {empty && (
        <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm">
          {t("Ton profil n'a encore ni secteur, ni poste, ni lieu.")}{" "}
          <Link href="/profile" className="font-medium underline underline-offset-2">
            {t("Complète-le")}
          </Link>{" "}
          {t("pour que Robin sache où chercher.")}
        </p>
      )}
      <form action={action} className="space-y-3">
        <div
          className="inline-flex rounded-full bg-muted/70 p-1 text-sm"
          role="radiogroup"
          aria-label={t("Où chercher")}
        >
          {(
            [
              ["", "Toutes les entreprises"],
              ["hiring", "Celles qui recrutent (LinkedIn Jobs, Seek…)"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={source === v}
              onClick={() => setSource(v)}
              className={cn(
                "rounded-full px-3.5 py-1.5 transition-colors",
                source === v ? "bg-surface font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <input type="hidden" name="source" value={source} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={t("Secteur")}>
            <Select name="sector" defaultValue="" className="w-full">
              <option value="">{t("Tous mes secteurs")}</option>
              {options.sectors.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("Poste visé")}>
            <Select name="role" defaultValue="" className="w-full">
              <option value="">{t("Tous mes postes")}</option>
              {options.roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label={t("Lieu")}>
            <Select name="place" defaultValue="" className="w-full">
              <option value="">{t("Tous mes lieux")}</option>
              {options.places.map((p) => (
                <option key={p.value} value={p.value}>
                  {t(p.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Taille")}>
            <Select name="size" defaultValue="" className="w-full">
              {SIZES.map((s) => (
                <option key={s.value} value={s.value}>
                  {t(s.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Résultats")}>
            <Select name="n" defaultValue="10" className="w-full">
              <option value="10">{t("10 entreprises")}</option>
              <option value="25">{t("25 entreprises")}</option>
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            name="keywords"
            aria-label={t("Mot-clé (facultatif)")}
            placeholder={t("Mot-clé facultatif : climat, B2B, santé…")}
            className="min-w-60 flex-1"
          />
          <Button type="submit" variant="ink" disabled={pending || empty}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Shuffle className="size-4" />}
            {pending ? "Robin cherche…" : state ? "Relancer" : t("Chercher")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {t(
            "Les choix viennent de ton profil. Laisse « Tous » et chaque recherche essaie une autre combinaison. Les entreprises déjà dans ta liste sont écartées.",
          )}
        </p>
      </form>

      {state && !pending && (
        <p role="status" className={cn("text-sm", state.ok ? "text-muted-foreground" : "text-danger")}>
          {state.query && <span className="font-medium text-foreground">{state.query} · </span>}
          {state.message}
        </p>
      )}

      {hits.length > 0 && !added && (
        <>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl bg-surface ring-1 ring-border/60">
            {hits.map((h, i) => {
              const on = !off.has(h.domain || h.name);
              return (
                <li
                  key={h.domain || h.name}
                  className="animate-rise"
                  style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
                >
                  <label className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-muted/40">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(h.domain || h.name)}
                      className="mt-0.5 size-4 accent-foreground"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="text-sm font-medium">{h.name}</span>{" "}
                      <a
                        href={h.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="ml-1 text-xs text-muted-foreground hover:underline"
                      >
                        {h.domain || t("Voir l'offre")} ↗
                      </a>
                      {h.snippet && (
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{h.snippet}</span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="ink"
              disabled={adding || chosen.length === 0}
              onClick={() =>
                startAdd(async () => {
                  const r = await followManyAction(chosen);
                  setDone({ of: state, msg: r.message });
                })
              }
            >
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {t("Ajouter à ma liste ({0})", [chosen.length])}
            </Button>
            <button
              type="button"
              className="text-sm text-muted-foreground hover:text-foreground"
              onClick={() =>
                setUnpicked({ of: state, ids: off.size ? new Set() : new Set(hits.map((h) => h.domain || h.name)) })
              }
            >
              {off.size ? t("Tout cocher") : t("Tout décocher")}
            </button>
          </div>
        </>
      )}

      {added && (
        <div className="animate-pop rounded-2xl bg-primary/10 p-5 ring-1 ring-primary/30">
          <p className="font-medium">{added}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("Et maintenant ?")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/spontaneous?step=2"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background hover:bg-foreground/85"
            >
              {t("Continuer : trouver les personnes")} <ArrowRight className="size-3.5" />
            </Link>
            <Button type="button" onClick={onAgain}>
              {t("Chercher encore")}
            </Button>
            <Link
              href="/spontaneous"
              className="inline-flex h-9 items-center rounded-full px-4 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {t("Terminer")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
