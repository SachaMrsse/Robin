"use client";

import { useT } from "@/lib/i18n/client";
import { ExternalLink, Paperclip, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  finishOutreachAction,
  prepareOutreachAction,
  skipOutreachAction,
  verifyOutreachAddressAction,
  type PreparedEmail,
} from "@/app/(app)/spontaneous/actions";
import { EmailStatus } from "@/components/crm/email-status";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { tierLabel } from "@/lib/outreach/tiers";
import { cn } from "@/lib/utils";

export interface QueueItem {
  companyId: string;
  name: string;
  tier: string | null;
  priority: string | null;
  contactId: string;
  fullName: string;
  title: string | null;
  email: string;
  emailStatus: string;
  linkedinUrl: string | null;
}

/** Addresses worth a check before sending: built from the company's pattern, not seen anywhere. */
const UNSURE = ["guessed", "unknown"];

/**
 * One company at a time: prepare the email (template + hook from the company's news),
 * read it, then send it now, put it in the mailbox drafts, or skip.
 */
export function OutreachQueue({ items }: { items: QueueItem[] }) {
  const t = useT();
  const router = useRouter();
  const [done, setDone] = useState<string[]>([]);
  const [opened, setMail] = useState<(PreparedEmail & { companyId: string }) | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const left = items.filter((i) => !done.includes(i.companyId));
  const current = left[0];

  function next(companyId: string, text: string) {
    setDone((d) => [...d, companyId]);
    setMail(null);
    setNotice({ ok: true, text });
    router.refresh();
  }

  function run(fn: () => Promise<{ ok: boolean; message?: string } | PreparedEmail>, onOk?: (r: never) => void) {
    const forCompany = current!.companyId;
    setNotice(null);
    start(async () => {
      const r = await fn();
      if ("draftId" in r) setMail({ ...r, companyId: forCompany });
      else if (!r.ok) setNotice({ ok: false, text: r.message ?? t("Erreur.") });
      else onOk?.(r as never);
    });
  }

  if (!current)
    return (
      <EmptyState
        title={items.length ? t("Tout est traité pour ces filtres") : t("Personne à qui écrire pour l'instant")}
      >
        {t(
          "Une entreprise arrive ici quand Robin connaît l'adresse d'un décideur (Talent Acquisition ou RH d'abord). Lance « Trouver les décideurs » pour en ajouter.",
        )}
      </EmptyState>
    );

  // A draft only shows under the company it was written for (the list can change after a refresh).
  const mail = opened?.companyId === current.companyId ? opened : null;
  const unsure = UNSURE.includes(current.emailStatus);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
      <section className="rounded-2xl bg-surface ring-1 ring-border/60 p-6 shadow-paper">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-display text-3xl leading-none">{current.name}</h2>
              <p className="mt-1.5 text-[11px] tracking-wider text-muted-foreground uppercase">
                {[current.tier && t(tierLabel(current.tier)), current.priority && t("Priorité {0}", [current.priority])]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {done.length + 1} / {items.length}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-muted/60 px-4 py-3 text-sm">
          <span className="font-medium">{current.fullName}</span>
          {current.title && <span className="text-muted-foreground">{t(current.title)}</span>}
          <span className="text-xs">{current.email}</span>
          <EmailStatus status={current.emailStatus} />
          {current.linkedinUrl && (
            <a
              href={current.linkedinUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {t("LinkedIn")} <ExternalLink className="size-3" />
            </a>
          )}
        </div>
        {unsure && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-warning">
            {t("Adresse supposée d'après le format de l'entreprise : vérifie-la avant d'envoyer.")}
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              disabled={pending}
              onClick={() =>
                run(
                  () => verifyOutreachAddressAction(current.contactId),
                  (r: { message: string }) => {
                    setNotice({ ok: true, text: r.message });
                    router.refresh();
                  },
                )
              }
            >
              {t("Vérifier avec Hunter (0,5 crédit)")}
            </Button>
          </p>
        )}

        {!mail ? (
          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              variant="ink"
              disabled={pending}
              onClick={() => run(() => prepareOutreachAction(current.companyId))}
            >
              {pending ? t("Préparation…") : t("Préparer le message")}
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () => skipOutreachAction(current.companyId),
                  () => next(current.companyId, t("{0} passée.", [current.name])),
                )
              }
            >
              {t("Passer")}
            </Button>
          </div>
        ) : (
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const intent = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") as "send" | "draft";
              const f = new FormData(e.currentTarget);
              run(
                () =>
                  finishOutreachAction({
                    draftId: mail.draftId,
                    to: String(f.get("to")),
                    subject: String(f.get("subject")),
                    body: String(f.get("body")),
                    intent,
                  }),
                (r: { message: string }) => next(current.companyId, r.message),
              );
            }}
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
              <div className="space-y-1.5">
                <Label htmlFor="to">À</Label>
                <Input id="to" name="to" type="email" defaultValue={mail.to} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="subject">{t("Objet")}</Label>
                <Input id="subject" name="subject" defaultValue={mail.subject} required />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="body">{t("Message")}</Label>
              <Textarea id="body" name="body" defaultValue={mail.body} rows={14} required className="leading-relaxed" />
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              {mail.attachments.length === 0 ? (
                <span className="text-warning">{t("Aucune pièce jointe : ajoute ton CV dans Profil.")}</span>
              ) : (
                mail.attachments.map((a) => (
                  <span key={a} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1">
                    <Paperclip className="size-3" /> {a}
                  </span>
                ))
              )}
            </div>
            {mail.news.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("Accroche écrite à partir de :")}{" "}
                {mail.news.map((n, i) => (
                  <a key={n.url} href={n.url} target="_blank" rel="noreferrer" className="underline">
                    {i > 0 && ", "}
                    {t(n.title)}
                  </a>
                ))}
                {t(". Relis-la : c'est la partie à vérifier.")}
              </p>
            )}
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <Button type="submit" value="send" variant="ink" disabled={pending}>
                <Send className="size-4" /> {pending ? "Envoi…" : t("Envoyer")}
              </Button>
              <Button type="submit" value="draft" disabled={pending}>
                {t("Mettre en brouillon")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() =>
                  run(
                    () => skipOutreachAction(current.companyId),
                    () => next(current.companyId, t("{0} passée.", [current.name])),
                  )
                }
              >
                {t("Passer")}
              </Button>
            </div>
          </form>
        )}
        {notice && (
          <p role="status" className={cn("mt-4 text-sm", notice.ok ? "text-success" : "text-danger")}>
            {notice.text}
          </p>
        )}
      </section>

      <aside>
        <p className="eyebrow mb-3">{t("Ensuite")}</p>
        <ol className="space-y-1.5">
          {left.slice(1, 9).map((i) => (
            <li key={i.companyId} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{i.name}</span>
              <span className="shrink-0 text-[10.5px] text-muted-foreground">{i.priority ?? ""}</span>
            </li>
          ))}
          {left.length > 9 && (
            <li className="text-xs text-muted-foreground">{t("et {0} autres", [left.length - 9])}</li>
          )}
        </ol>
      </aside>
    </div>
  );
}
