"use client";

import { useT } from "@/lib/i18n/client";
import { Sparkles } from "lucide-react";
import { useActionState, useRef, useState, useTransition } from "react";
import { suggestPeopleTargetsAction } from "@/app/(app)/actions";
import { saveProspectingAction } from "@/app/(app)/settings/actions";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PEOPLE_TARGETS, type PeopleTarget } from "@/lib/outreach/lookup-plan";
import { cn } from "@/lib/utils";

export function ProspectingForm({
  people,
  calendar,
  mac,
  verify,
}: {
  people: PeopleTarget[];
  calendar: string;
  mac: boolean;
  verify: boolean;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProspectingAction, null);
  const people_ = useRef<HTMLDivElement>(null);
  const [suggesting, startSuggest] = useTransition();
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const suggest = () =>
    startSuggest(async () => {
      const res = await suggestPeopleTargetsAction();
      if (!res.ok) return setSuggestNote(res.message ?? t("L'IA n'a pas répondu."));
      people_.current?.querySelectorAll<HTMLInputElement>('input[name="people"]').forEach((box) => {
        box.checked = res.targets.includes(box.value);
      });
      setSuggestNote(t("Cases cochées selon ton profil. Enregistre pour garder ce choix."));
    });
  return (
    <Card className="p-6">
      <form action={action} className="space-y-8">
        <fieldset>
          <legend className="text-sm font-medium">{t("Qui chercher dans chaque entreprise")}</legend>
          <p className="mt-1 text-xs text-muted-foreground">
            {t(
              "Coche qui Robin doit chercher sur LinkedIn. Il garde jusqu'à 3 personnes par entreprise, le recrutement en premier. Dans un fonds VC, « Partners » et « Équipe d'investissement » ensemble donnent les meilleurs contacts.",
            )}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={suggest}
              disabled={suggesting}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-60"
            >
              <Sparkles className={cn("size-3.5", suggesting && "animate-pulse")} strokeWidth={2} />
              {suggesting ? t("L'IA réfléchit…") : t("Suggérer avec l'IA")}
            </button>
            {suggestNote && <span className="text-muted-foreground">{suggestNote}</span>}
          </div>
          <div ref={people_} className="mt-3 grid gap-2 sm:grid-cols-2">
            {PEOPLE_TARGETS.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-start gap-3 rounded-2xl bg-muted/60 p-4 has-[:checked]:bg-foreground has-[:checked]:text-background"
              >
                <input
                  type="checkbox"
                  name="people"
                  value={item.id}
                  defaultChecked={people.includes(item.id)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="block text-sm font-medium">{t(item.label)}</span>
                  <span className="mt-0.5 block text-xs opacity-70">{t(item.hint)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">{t("Adresses devinées")}</legend>
          <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-2xl bg-muted/60 p-4">
            <input type="checkbox" name="verify" defaultChecked={verify} className="mt-0.5 size-4 accent-primary" />
            <span>
              <span className="block text-sm font-medium">{t("Vérifier avec Hunter juste avant l'envoi")}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {t(
                  "0,5 crédit par adresse devinée. Si elle est refusée, Robin essaie le format suivant (3 essais au plus). 5 crédits restent toujours gardés pour les entreprises Cœur.",
                )}
              </span>
            </span>
          </label>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">{t("Calendrier des relances et des appels")}</legend>
          <p className="mt-1 text-xs text-muted-foreground">
            {mac
              ? t(
                  "Quand tu notes une réponse dans Suivi, l'événement est créé dans l'app Calendrier de ton Mac, dans ce calendrier (créé s'il n'existe pas). La première fois, macOS te demande d'autoriser l'accès.",
                )
              : t(
                  "Robin ne tourne pas sur un Mac : chaque date se télécharge en fichier .ics, à ouvrir dans ton calendrier.",
                )}
          </p>
          <Input
            name="calendar"
            defaultValue={calendar}
            aria-label={t("Nom du calendrier")}
            className="mt-3 max-w-xs"
          />
        </fieldset>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex h-9 items-center rounded-full bg-foreground px-4.5 text-sm font-medium text-background hover:bg-foreground/85 disabled:opacity-50"
          >
            {pending ? "Enregistrement…" : t("Enregistrer")}
          </button>
          {state && (
            <p role="status" className={cn("text-sm", state.ok ? "text-success" : "text-danger")}>
              {state.message}
            </p>
          )}
        </div>
      </form>
    </Card>
  );
}
