"use client";

import { CalendarClock, ChevronDown, Reply, X } from "lucide-react";
import { useState, useTransition } from "react";
import {
  dropFollowUpAction,
  prepareFollowUpsAction,
  saveFollowUpAction,
  scheduleFollowUpsAction,
} from "@/app/(app)/spontaneous/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { useLocale, useT } from "@/lib/i18n/client";
import { intlLocale } from "@/lib/i18n/core";

export interface FollowUpItem {
  id: string;
  company: string;
  contactName: string | null;
  toEmail: string | null;
  subject: string;
  body: string;
  status: string;
  scheduledAt: Date | null;
  lastError: string | null;
}

/**
 * Round 3, the follow-ups: one short reminder in the same Gmail thread, for emails left without
 * an answer. Prepared as drafts, read here, then scheduled together at the best time.
 */
export function FollowUpPanel({ due, items }: { due: number; items: FollowUpItem[] }) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const drafts = items.filter((i) => i.status === "draft");
  const run = (fn: () => Promise<{ message: string }>) => start(async () => setMessage((await fn()).message));

  if (due === 0 && items.length === 0) return null;
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card/60 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Reply className="size-4 text-primary" />
            {t("Relances")}
          </h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            {t(
              "Une seule relance, courte, dans le même fil Gmail que ton premier mail, pour les entreprises sans réponse. Annulée d'office si elles répondent avant.",
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {due > 0 && (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(prepareFollowUpsAction)}>
              {t("Préparer {0} relance{1}", [due, due > 1 ? "s" : ""])}
            </Button>
          )}
          {drafts.length > 0 && (
            <Button size="sm" variant="ink" disabled={pending} onClick={() => run(scheduleFollowUpsAction)}>
              <CalendarClock className="size-4" />
              {t("Programmer les {0} au meilleur moment", [drafts.length])}
            </Button>
          )}
        </div>
      </div>
      {message && <p className="mt-3 text-sm text-muted-foreground">{message}</p>}
      {items.length > 0 && (
        <ul className="mt-4 divide-y divide-dashed divide-border">
          {items.map((i) => (
            <li key={i.id} className="py-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setOpen(open === i.id ? null : i.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  aria-expanded={open === i.id}
                >
                  <ChevronDown
                    className={`size-4 shrink-0 transition-transform ${open === i.id ? "" : "-rotate-90"}`}
                  />
                  <span className="truncate text-sm font-medium">{i.company}</span>
                  <span className="truncate text-xs text-muted-foreground">{i.contactName ?? i.toEmail}</span>
                </button>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {i.status === "scheduled" && i.scheduledAt
                    ? t("Programmée {0}", [
                        new Date(i.scheduledAt).toLocaleString(dl, {
                          weekday: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                      ])
                    : t("À relire")}
                </span>
                <button
                  type="button"
                  title={t("Ne pas relancer")}
                  aria-label={t("Ne pas relancer")}
                  disabled={pending}
                  onClick={() => start(() => dropFollowUpAction(i.id))}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>
              {i.lastError && <p className="mt-1 pl-6 text-xs text-danger">{i.lastError}</p>}
              {open === i.id && <FollowUpEditor item={i} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FollowUpEditor({ item }: { item: FollowUpItem }) {
  const t = useT();
  const [body, setBody] = useState(item.body);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-3 space-y-2 pl-6">
      <p className="text-xs text-muted-foreground">
        {t("À : {0}", [item.toEmail ?? ""])} · {item.subject}
      </p>
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} className="text-sm" />
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant="secondary"
          disabled={pending || body === item.body}
          onClick={() => start(async () => setNote((await saveFollowUpAction(item.id, body)).message))}
        >
          {t("Enregistrer")}
        </Button>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
    </div>
  );
}
