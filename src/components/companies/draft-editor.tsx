"use client";

import { useT } from "@/lib/i18n/client";
import { useActionState, useTransition } from "react";
import { deleteDraftAction, saveDraftAction } from "@/app/(app)/companies/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface DraftItem {
  id: string;
  companyId: string;
  toEmail: string;
  subject: string;
  body: string;
  status: string;
  generatedBy: string | null;
  savedAt: string | null;
  folder: string | null;
}

export function DraftEditor({ d }: { d: DraftItem }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveDraftAction, null);
  const [deleting, start] = useTransition();
  const inMailbox = d.status === "in_mailbox";
  return (
    <form action={action} className="space-y-3 rounded-2xl p-4 ring-1 ring-border/60">
      <input type="hidden" name="id" value={d.id} />
      <input type="hidden" name="companyId" value={d.companyId} />
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {inMailbox ? (
          <Badge tone="success">{t("Dans ta boîte ({0})", [d.folder])}</Badge>
        ) : (
          <Badge>{t("Brouillon Robin")}</Badge>
        )}
        {d.generatedBy && <span>{t("Rédigé par {0}", [d.generatedBy])}</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
        <div className="space-y-1.5">
          <Label htmlFor={`to-${d.id}`}>{t("Destinataire")}</Label>
          <Input
            id={`to-${d.id}`}
            name="toEmail"
            type="email"
            defaultValue={d.toEmail}
            placeholder={t("email@entreprise.com")}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`subject-${d.id}`}>{t("Objet")}</Label>
          <Input id={`subject-${d.id}`} name="subject" defaultValue={d.subject} />
        </div>
      </div>
      <textarea
        name="body"
        aria-label={t("Texte de l'email")}
        rows={12}
        defaultValue={d.body}
        className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" name="intent" value="mailbox" size="sm" variant="ink" disabled={pending}>
          {inMailbox ? t("Recréer le brouillon dans ma boîte") : t("Créer le brouillon dans ma boîte")}
        </Button>
        <Button type="submit" name="intent" value="save" size="sm" disabled={pending}>
          {t("Enregistrer")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="danger"
          disabled={deleting}
          onClick={() => start(() => deleteDraftAction(d.id, d.companyId))}
        >
          {t("Supprimer")}
        </Button>
        {pending && <span className="text-xs text-muted-foreground">{t("En cours…")}</span>}
        {state && !pending && (
          <span role="status" className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>
            {state.message}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          "Robin n'envoie jamais rien : relis le brouillon dans ta boîte mail, envoie-le, puis passe la candidature en « Envoyée ».",
        )}
      </p>
    </form>
  );
}
