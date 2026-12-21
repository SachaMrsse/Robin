"use client";

import { intlLocale } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n/client";
import { CalendarPlus, Phone, Reply, X, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { recordNextStepAction, type StepResult } from "@/app/(app)/applications/actions";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type StepKind = "reply" | "call" | "no";

const CHOICES: { kind: StepKind; label: string; hint: string; icon: typeof Reply }[] = [
  { kind: "reply", label: "Réponse", hint: "« Revenez vers nous en décembre »", icon: Reply },
  { kind: "call", label: "Appel", hint: "Un appel ou un entretien est prévu", icon: Phone },
  { kind: "no", label: "Non", hint: "C'est non : on passe à la suite", icon: XCircle },
];

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Quick dates for "come back later": the first day of the next three months. */
function monthStarts(dl: string, now = new Date()) {
  return [1, 2, 3].map((k) => {
    const d = new Date(now.getFullYear(), now.getMonth() + k, 1);
    return { value: isoDay(d), label: d.toLocaleDateString(dl, { month: "long" }) };
  });
}

/**
 * "They answered": what they said, and when the next step is. The date goes into the user's
 * own calendar (the Mac's Calendar app, or an .ics file elsewhere). Opened from a card, or
 * right after dropping a card in the Réponse or Appel lane.
 */
export function NextStepDialog({
  id,
  company,
  open,
  initial,
  suggestion,
  onClose,
}: {
  id: string;
  company: string;
  open: boolean;
  initial?: StepKind;
  /** What Robin read in the company's mail: prefills the date, time and note. */
  suggestion?: { day: string; time: string; note: string };
  onClose: () => void;
}) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [kind, setKind] = useState<StepKind>(initial ?? "reply");
  const [day, setDay] = useState(suggestion?.day ?? "");
  const [state, action, pending] = useActionState<StepResult, FormData>(recordNextStepAction, null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (state?.ok) router.refresh();
    // Saved to the Mac's calendar: nothing more to do here.
    if (state?.ok && !state.ics) {
      const timer = setTimeout(onClose, 900);
      return () => clearTimeout(timer);
    }
  }, [state, router, onClose]);

  return (
    <dialog
      ref={ref}
      aria-label={t("Réponse de {0}", [company])}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(480px,calc(100vw-2rem))] rounded-3xl bg-surface p-0 text-foreground shadow-[0_24px_80px_-24px_rgba(0,0,0,0.45)] ring-1 ring-border/60 backdrop:bg-black/40"
    >
      <form action={action} className="space-y-5 p-6">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="kind" value={kind} />
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">{t("On m'a répondu")}</p>
            <h2 className="mt-1 font-display text-2xl">{company}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t("Fermer")}
          >
            <X className="size-4" />
          </button>
        </header>

        <div role="radiogroup" aria-label={t("Réponse")} className="grid grid-cols-3 gap-2">
          {CHOICES.map((c) => (
            <button
              key={c.kind}
              type="button"
              role="radio"
              aria-checked={kind === c.kind}
              onClick={() => setKind(c.kind)}
              className={cn(
                "rounded-2xl p-3 text-left transition-colors",
                kind === c.kind ? "bg-foreground text-background" : "bg-muted/70 hover:bg-muted",
              )}
            >
              <c.icon className="size-4" />
              <span className="mt-2 block text-sm font-medium">{t(c.label)}</span>
            </button>
          ))}
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">{t(CHOICES.find((c) => c.kind === kind)!.hint)}</p>

        {kind !== "no" && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium">
              {kind === "call" ? t("Quand a lieu l'appel ?") : t("Quand reprendre contact ?")}
            </legend>
            {kind === "reply" && (
              <div className="flex flex-wrap gap-1.5">
                {monthStarts(dl).map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setDay(m.value)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs capitalize transition-colors",
                      day === m.value ? "bg-primary text-primary-foreground" : "bg-muted/70 hover:bg-muted",
                    )}
                  >
                    {t(m.label)}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                type="date"
                name="when"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                aria-label={t("Date")}
                className="flex-1"
              />
              {kind === "call" && (
                <Input
                  type="time"
                  name="time"
                  defaultValue={suggestion?.time}
                  aria-label={t("Heure")}
                  className="w-32"
                />
              )}
            </div>
          </fieldset>
        )}

        {suggestion && (
          <p className="rounded-lg bg-primary/8 px-3 py-2 text-xs text-primary">
            {t("Robin a lu leur mail et prérempli : vérifie avant d'enregistrer.")}
          </p>
        )}
        <Input
          name="note"
          defaultValue={suggestion?.note}
          placeholder={t("Note (facultatif) : ce qu'ils ont dit, avec qui…")}
          aria-label={t("Note")}
        />

        {state && (
          <p role="status" className={cn("text-sm", state.ok ? "text-success" : "text-danger")}>
            {state.message}{" "}
            {state.ics && (
              <a href={state.ics} className="font-medium text-primary underline underline-offset-2">
                {t("Ajouter à mon calendrier (fichier)")}
              </a>
            )}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-foreground text-sm font-medium text-background hover:bg-foreground/85 disabled:opacity-50"
        >
          {kind !== "no" && <CalendarPlus className="size-4" />}
          {pending ? "Enregistrement…" : kind === "no" ? t("Noter le refus") : t("Noter et ajouter au calendrier")}
        </button>
      </form>
    </dialog>
  );
}
