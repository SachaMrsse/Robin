"use client";

import { intlLocale } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n/client";
import { CalendarClock, ExternalLink, StickyNote, X } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { saveApplicationDetailsAction, setStatusAction } from "@/app/(app)/applications/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import type { Status } from "@/lib/stats/funnel";
import { cn } from "@/lib/utils";
import { JobTitle } from "./job-title";
import { StatusSelect } from "./status-select";

export interface SheetItem {
  id: string;
  title: string;
  status: Status;
  company: string | null;
  companyId: string | null;
  sourceUrl: string | null;
  notes: string | null;
  salaryOffered: number | null;
  salaryTarget: number | null;
  deadline: string | null;
}

const euros = (n: number, dl: string) => `${n.toLocaleString(dl)} €`;

/** "1 200 → 1 500 €": what was offered and what to negotiate for. */
function salaryLabel(a: Pick<SheetItem, "salaryOffered" | "salaryTarget">, dl: string) {
  if (a.salaryOffered && a.salaryTarget && a.salaryTarget !== a.salaryOffered)
    return `${a.salaryOffered.toLocaleString(dl)} → ${euros(a.salaryTarget, dl)}`;
  const one = a.salaryOffered ?? a.salaryTarget;
  return one ? euros(one, dl) : null;
}

/** Days left before the deadline (negative once passed), counted on calendar days. */
function daysLeft(deadline: string, now = new Date()) {
  const end = new Date(`${deadline}T00:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end.getTime() - today.getTime()) / 864e5);
}

function DeadlineChip({ deadline }: { deadline: string }) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const left = daysLeft(deadline);
  const date = new Date(`${deadline}T00:00:00`).toLocaleDateString(dl, { day: "numeric", month: "short" });
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        left < 0 ? "text-muted-foreground line-through" : left <= 7 ? "text-danger" : "text-warning",
      )}
    >
      <CalendarClock className="size-3" />
      {left < 0 ? t("clôturée {0}", [date]) : left === 0 ? t("dernier jour") : `limite ${date} · J-${left}`}
    </span>
  );
}

/**
 * The application's file: status, link, salary negotiation, deadline and notes.
 * A native <dialog> handles focus, Escape and the backdrop.
 */
export function ApplicationSheet({ item, trigger }: { item: SheetItem; trigger: React.ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const dl = intlLocale(useLocale());
  const salary = salaryLabel(item, dl);
  return (
    <>
      <button
        type="button"
        draggable={false}
        onClick={() => ref.current?.showModal()}
        className="block w-full min-w-0 text-left"
        aria-haspopup="dialog"
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        aria-label={t("Fiche : {0}", [item.company ?? item.title])}
        onClick={(e) => e.target === ref.current && ref.current?.close()}
        className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-2xl bg-surface ring-1 ring-border/60 p-0 text-foreground shadow-[0_24px_80px_-24px_rgba(0,0,0,0.5)] backdrop:bg-black/50"
      >
        <div className="space-y-5 p-6">
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10.5px] tracking-[0.16em] text-muted-foreground uppercase">{t("Candidature")}</p>
              <h2 className="mt-1 truncate font-display text-2xl leading-tight">
                {item.company ?? t("Sans entreprise")}
              </h2>
              <p className="truncate text-sm text-muted-foreground">
                <JobTitle title={item.title} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t("Fermer")}
            >
              <X className="size-4" />
            </button>
          </header>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <StatusSelect key={item.status} id={item.id} status={item.status} action={setStatusAction} />
            {salary && <span className="text-foreground">{t("{0}/mois", [salary])}</span>}
            {item.deadline && <DeadlineChip deadline={item.deadline} />}
            {item.sourceUrl && (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              >
                {t("Voir l'offre")} <ExternalLink className="size-3" />
              </a>
            )}
            {item.companyId && (
              <Link href={`/companies/${item.companyId}`} className="text-muted-foreground hover:text-foreground">
                {t("Fiche entreprise")}
              </Link>
            )}
          </div>

          <ActionForm
            action={saveApplicationDetailsAction}
            hidden={{ id: item.id }}
            submit={t("Enregistrer")}
            variant="ink"
          >
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-muted-foreground">
                {t("Salaire proposé (€/mois)")}
                <Input name="salaryOffered" inputMode="numeric" defaultValue={item.salaryOffered ?? ""} />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                {t("Salaire visé (€/mois)")}
                <Input name="salaryTarget" inputMode="numeric" defaultValue={item.salaryTarget ?? ""} />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                {t("Date limite")}
                <Input name="deadline" type="date" defaultValue={item.deadline ?? ""} />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                {t("Lien de l'offre")}
                <Input name="sourceUrl" type="url" placeholder={t("https://…")} defaultValue={item.sourceUrl ?? ""} />
              </label>
            </div>
            <label className="block space-y-1 text-xs text-muted-foreground">
              {t("Notes : entretiens, négociation, contacts")}
              <textarea
                name="notes"
                rows={8}
                defaultValue={item.notes ?? ""}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
              />
            </label>
          </ActionForm>
        </div>
      </dialog>
    </>
  );
}

/** Small markers on a card: salary, deadline, notes. */
export function CardMeta({ item }: { item: SheetItem }) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const salary = salaryLabel(item, dl);
  if (!salary && !item.deadline && !item.notes) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
      {salary && <span className="text-foreground/80 tabular-nums">{salary}</span>}
      {item.deadline && <DeadlineChip deadline={item.deadline} />}
      {item.notes && (
        <span className="inline-flex items-center gap-1">
          <StickyNote className="size-3" aria-hidden="true" /> {t("Notes")}
        </span>
      )}
    </div>
  );
}
