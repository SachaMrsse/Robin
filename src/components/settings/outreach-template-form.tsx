"use client";

import { useT } from "@/lib/i18n/client";
import { Paperclip, Upload, X } from "lucide-react";
import { useActionState, useRef, useState, useTransition } from "react";
import {
  addAttachmentAction,
  removeAttachmentAction,
  saveOutreachSettingsAction,
  type ActionResult,
} from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { AIImprove } from "@/components/ui/ai-improve";
import type { Lang, OutreachSettings } from "@/lib/outreach/template";
import { cn } from "@/lib/utils";

const LANGS: { id: Lang; label: string }[] = [
  { id: "fr", label: "Français" },
  { id: "en", label: "English" },
];

/** The outreach template: one message per language, a signature, and a hidden copy for every email. */
export function OutreachTemplateForm({ settings }: { settings: OutreachSettings }) {
  const t = useT();
  const [state, action, saving] = useActionState<ActionResult | null, FormData>(saveOutreachSettingsAction, null);
  const [lang, setLang] = useState<Lang>("fr");
  return (
    <Card className="p-6">
      <form action={action} className="space-y-5">
        <div>
          <p className="eyebrow">{t("Candidatures spontanées")}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t(
              "Un message de base, le même pour tous. Robin ajoute seulement l'objet et l'accroche, écrits à partir de l'actualité de chaque entreprise. Français pour une entreprise en France, anglais sinon.",
            )}
          </p>
        </div>
        <div className="inline-flex rounded-lg bg-muted p-1">
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLang(l.id)}
              className={cn(
                "rounded-md px-3 py-1 text-sm transition-colors",
                lang === l.id ? "bg-surface font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(l.label)}
            </button>
          ))}
        </div>
        {LANGS.map((l) => (
          // Both languages stay in the form (hidden) so one save keeps both.
          <div key={l.id} className={cn("space-y-4", lang !== l.id && "hidden")}>
            <div className="space-y-1.5">
              <Label htmlFor={`${l.id}.subject`}>{t("Objet")}</Label>
              <Input id={`${l.id}.subject`} name={`${l.id}.subject`} defaultValue={settings[l.id].subject} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${l.id}.body`}>{t("Message")}</Label>
              <Textarea
                id={`${l.id}.body`}
                name={`${l.id}.body`}
                defaultValue={settings[l.id].body}
                rows={14}
                required
                className="leading-relaxed"
              />
              <AIImprove kind={l.id === "en" ? "message_en" : "message_fr"} target={`${l.id}.body`} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${l.id}.signature`}>{t("Signature")}</Label>
              <Textarea
                id={`${l.id}.signature`}
                name={`${l.id}.signature`}
                defaultValue={settings[l.id].signature}
                rows={4}
                className="font-mono text-[13px]"
              />
              <AIImprove kind="signature" target={`${l.id}.signature`} />
            </div>
          </div>
        ))}
        <div className="space-y-1.5">
          <Label htmlFor="bcc">{t("Copie cachée de chaque mail")}</Label>
          <Input id="bcc" name="bcc" type="email" defaultValue={settings.bcc} placeholder={t("toi@gmail.com")} />
          <p className="text-xs text-muted-foreground">
            {t("Pour voir de ton côté ce qui est parti. Laisse vide si inutile.")}
          </p>
        </div>
        <div className="flex items-center gap-3 border-t border-border pt-4">
          <Button type="submit" variant="ink" disabled={saving}>
            {saving ? "Enregistrement…" : t("Enregistrer le modèle")}
          </Button>
          {state && <p className={cn("text-sm", state.ok ? "text-success" : "text-danger")}>{state.message}</p>}
        </div>
      </form>
    </Card>
  );
}

/** Documents joined to every outreach email, besides the CV. */
export function AttachmentList({ docs }: { docs: { id: string; fileName: string }[] }) {
  const t = useT();
  const [state, action, adding] = useActionState<ActionResult | null, FormData>(addAttachmentAction, null);
  const [removing, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-1 space-y-2">
      <ul className="space-y-1 text-sm">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{d.fileName}</span>
            </span>
            <button
              type="button"
              aria-label={t("Retirer {0}", [d.fileName])}
              disabled={removing}
              onClick={() => start(() => removeAttachmentAction(d.id))}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-danger"
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form action={action}>
        <input
          ref={input}
          type="file"
          name="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        />
        <Button type="button" size="sm" disabled={adding} onClick={() => input.current?.click()}>
          <Upload className="size-3.5" /> {adding ? "Ajout…" : t("Ajouter un PDF")}
        </Button>
      </form>
      {state && <p className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>{state.message}</p>}
    </div>
  );
}
