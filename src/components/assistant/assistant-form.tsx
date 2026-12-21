"use client";

import { useT } from "@/lib/i18n/client";
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  ListChecks,
  Mail,
  MessageSquare,
  PenLine,
  RotateCcw,
  UserPlus,
} from "lucide-react";
import { useActionState, useState } from "react";
import { askAssistantAction, type AssistantState } from "@/app/(app)/assistant/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { TASKS, type Task } from "@/lib/assistant/prompt";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";

const ICONS: Record<Task, typeof FileText> = {
  cv: FileText,
  letter: PenLine,
  answer: ListChecks,
  email: Mail,
  linkedin: UserPlus,
  ask: MessageSquare,
};

const GROUPS = [
  { id: "offer", label: "Pour une offre publiée" },
  { id: "direct", label: "Pour une candidature spontanée" },
  { id: "other", label: "Autre" },
] as const;

const EXAMPLES: Partial<Record<Task, string[]>> = {
  ask: [
    "Est-ce que cette offre me correspond ? Qu'est-ce qui me manque ?",
    "Prépare-moi 8 questions d'entretien probables avec mes réponses.",
    "Résume ce que fait cette entreprise et pourquoi elle recrute.",
  ],
};

const STEPS = ["Choisir", "Contexte", "Résultat"] as const;

/** Three segments with labels: where you are in the wizard. */
function Progress({ step }: { step: number }) {
  const t = useT();
  return (
    <ol className="mb-8 grid grid-cols-3 gap-2" aria-label={t("Étapes")}>
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i + 1 === step ? "step" : undefined}>
          <span className={cn("block h-1 rounded-full", i + 1 <= step ? "bg-foreground" : "bg-border")} />
          <span
            className={cn(
              "mt-2 block text-[10px] tracking-widest uppercase",
              i + 1 === step ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {String(i + 1).padStart(2, "0")} · {t(label)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function AssistantForm({ companies, aiReady }: { companies: string[]; aiReady: boolean }) {
  const t = useT();
  const [step, setStep] = useState(1);
  const [task, setTask] = useState<Task>("cv");
  const [language, setLanguage] = useState<"fr" | "en">("fr");
  const [question, setQuestion] = useState("");
  const [state, action, pending] = useActionState<AssistantState, FormData>(askAssistantAction, null);
  const item = TASKS[task];
  const direct = task === "email" || task === "linkedin";

  return (
    <div className="mx-auto max-w-3xl">
      <Progress step={step} />
      <form action={action} onSubmit={() => setStep(3)}>
        <input type="hidden" name="task" value={task} />
        <input type="hidden" name="language" value={language} />

        {/* Step 1: one click on a card moves on. */}
        <section hidden={step !== 1} className="space-y-6">
          <h2 className="font-display text-3xl tracking-tight">{t("Que veux-tu préparer ?")}</h2>
          {GROUPS.map((g) => (
            <div key={g.id}>
              <p className="eyebrow mb-2">{t(g.label)}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {(Object.keys(TASKS) as Task[])
                  .filter((k) => TASKS[k].group === g.id)
                  .map((k) => {
                    const Icon = ICONS[k];
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={task === k}
                        onClick={() => {
                          setTask(k);
                          setStep(2);
                        }}
                        className={cn(
                          "group rounded-xl border bg-surface p-4 text-left shadow-paper transition-all hover:-translate-y-0.5",
                          task === k ? "border-foreground/60" : "border-border hover:border-foreground/30",
                        )}
                      >
                        <Icon className="mb-3 size-5 text-muted-foreground" strokeWidth={1.75} />
                        <span className="block text-sm font-medium">{t(TASKS[k].label)}</span>
                        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                          {t(TASKS[k].gets)}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </section>

        {/* Step 2: only what this document needs. Kept mounted so going back keeps the values. */}
        <section hidden={step !== 2} className="space-y-5">
          <div>
            <p className="eyebrow mb-2">{t(item.label)}</p>
            <h2 className="font-display text-3xl tracking-tight">{t("Le contexte")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("Tu donnes : {0}.", [t(item.gives)])}</p>
          </div>
          <Card className="space-y-4 p-5">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="space-y-1.5">
                <Label htmlFor="company">{t("Entreprise {0}", [direct ? "" : "(facultatif)"])}</Label>
                <Input
                  id="company"
                  name="company"
                  list="assistant-companies"
                  placeholder={t("Ex. Qonto")}
                  required={direct && step === 2}
                />
                <datalist id="assistant-companies">
                  {companies.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">{t("Langue")}</span>
                <div
                  role="radiogroup"
                  aria-label={t("Langue")}
                  className="flex h-9 rounded-md border border-border p-0.5"
                >
                  {(["fr", "en"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={language === l}
                      onClick={() => setLanguage(l)}
                      className={cn(
                        "rounded px-3 text-xs transition-colors",
                        language === l
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {l === "fr" ? t("Français") : "English"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {companies.length > 0 && (
              <p className="-mt-1 text-xs text-muted-foreground">
                {t("Si l'entreprise est dans tes contacts, Robin réutilise ce qu'il sait déjà d'elle.")}
              </p>
            )}

            {direct && (
              <div className="space-y-1.5">
                <Label htmlFor="recipient">{t("Destinataire (facultatif)")}</Label>
                <Input id="recipient" name="recipient" placeholder={t("Ex. Bradley Lafond, CEO")} />
              </div>
            )}

            {(task === "answer" || task === "ask" || direct) && (
              <div className="space-y-1.5">
                <Label htmlFor="question">
                  {task === "answer"
                    ? t("Question du formulaire")
                    : task === "ask"
                      ? t("Ta demande")
                      : t("Un détail à utiliser (facultatif)")}
                </Label>
                <Textarea
                  id="question"
                  name="question"
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={
                    direct
                      ? t("Ex. Ils viennent de lever 5 M€. On a un contact en commun : Camille Martin.")
                      : undefined
                  }
                />
                {EXAMPLES[task] && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {EXAMPLES[task]!.map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => setQuestion(e)}
                        className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {item.needsOffer || task === "ask" ? (
              <div className="space-y-1.5">
                <Label htmlFor="offer">{t("Texte de l'offre {0}", [item.needsOffer ? "" : t("(facultatif)")])}</Label>
                <Textarea
                  id="offer"
                  name="offer"
                  rows={10}
                  required={item.needsOffer && step === 2}
                  placeholder={t("Colle ici tout le texte de l'offre : missions, profil recherché, lieu, dates.")}
                />
              </div>
            ) : null}
          </Card>
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              <ArrowLeft className="size-4" /> {t("Retour")}
            </Button>
            <div className="flex items-center gap-3">
              {!aiReady && <span className="text-xs text-warning">{t("Connecte une IA dans Key & Connect.")}</span>}
              <Button type="submit" variant="ink" className="h-10 px-5" disabled={pending || !aiReady}>
                {t("Préparer {0}", [t(item.label).toLowerCase()])} <ArrowRight className="size-4" />
              </Button>
            </div>
          </div>
        </section>
      </form>

      {/* Step 3: the result, and the two ways out. */}
      {step === 3 && (
        <section className="space-y-5">
          <div>
            <p className="eyebrow mb-2">{t(item.label)}</p>
            <h2 className="font-display text-3xl tracking-tight">{t("Le résultat")}</h2>
          </div>
          <Card aria-live="polite" className="min-h-72">
            {pending ? (
              <div className="flex min-h-72 flex-col items-center justify-center gap-3 p-8 text-sm text-muted-foreground">
                <span className="size-4 animate-spin rounded-full border-2 border-border border-t-foreground" />
                {t("Robin rédige, 15 à 40 secondes.")}
              </div>
            ) : state?.ok ? (
              <>
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
                  <span className="truncate text-[11px] text-muted-foreground">{state.model}</span>
                  <CopyButton text={state.text} />
                </div>
                <pre className="max-h-[65vh] overflow-auto px-5 py-5 font-sans text-sm leading-relaxed whitespace-pre-wrap">
                  {state.text}
                </pre>
              </>
            ) : (
              <div className="flex min-h-72 items-center justify-center p-8 text-center text-sm text-danger">
                {state && !state.ok ? state.message : t("Rien à afficher.")}
              </div>
            )}
          </Card>
          <p className="text-xs text-muted-foreground">
            {t(
              "Robin n'utilise que ton profil et ton CV : rien n'est inventé, rien n'est envoyé. Relis avant de copier.",
            )}
          </p>
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setStep(2)}>
              <ArrowLeft className="size-4" /> {t("Modifier le contexte")}
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setStep(1)}>
              <RotateCcw className="size-3.5" /> {t("Nouveau document")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
