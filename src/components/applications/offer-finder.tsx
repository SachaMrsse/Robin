"use client";

import { useT } from "@/lib/i18n/client";
import { Loader2, Sparkles } from "lucide-react";
import { useActionState } from "react";
import { findOffersAction } from "@/app/(app)/applications/actions";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import type { Place } from "@/lib/geo/places";
import { cn } from "@/lib/utils";

/** The job round: one click, Robin looks for offers and files the good ones in Intéressant. */
export function OfferFinder({ roles, places }: { roles: string[]; places: Place[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(findOffersAction, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
        <Select name="role" aria-label={t("Poste")} defaultValue="" className="w-full">
          <option value="">{t("Tous mes postes")}</option>
          {roles.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </Select>
        <Select name="place" aria-label={t("Lieu")} defaultValue="" className="w-full">
          <option value="">{t("Tous mes lieux")}</option>
          {places.map((p) => (
            <option key={p.value} value={p.value}>
              {t(p.label)}
            </option>
          ))}
        </Select>
        <Input
          name="query"
          aria-label={t("Mot-clé (facultatif)")}
          placeholder={t("Mot-clé facultatif : fintech, seed…")}
        />
        <Button type="submit" variant="ink" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {pending ? "Robin cherche…" : t("Scoop des offres")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("Les choix viennent de ton profil. Laisse « Tous » et chaque Scoop essaie une autre combinaison.")}
      </p>
      {pending && (
        <p className="text-xs text-muted-foreground">
          {t(
            "LinkedIn Jobs, Welcome to the Jungle, les sites carrières de tes entreprises suivies… puis l'IA note chaque offre. Compte 20 à 60 secondes.",
          )}
        </p>
      )}
      {state && !pending && (
        <div role="status" className={cn("text-sm", state.ok ? "text-foreground" : "text-danger")}>
          <p>{state.message}</p>
          {state.result?.top.length ? (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {state.result.top.map((item) => (
                <li key={item.company + item.title}>
                  <span className="font-medium text-foreground tabular-nums">{Math.round(item.score)} %</span> ·{" "}
                  {item.company} · {t(item.title)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </form>
  );
}
