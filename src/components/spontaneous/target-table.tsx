"use client";

import { intlLocale, type Translate } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n/client";
import { CalendarClock, ExternalLink, Mail, Search, Send, Users, X } from "lucide-react";
import { PixelRobin } from "@/components/brand/pixel-robin";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { startBatchAction } from "@/app/(app)/spontaneous/actions";
import { toggleCoreAction } from "@/app/(app)/companies/actions";
import { EmailStatus } from "@/components/crm/email-status";
import { PhoneLink } from "@/components/crm/phone-link";
import type { BatchKind } from "@/lib/outreach/batch";
import type { SpontaneousTarget } from "@/lib/data/companies";
import { STATUS_LABELS } from "@/lib/stats/labels";
import { TIERS, tierLabel } from "@/lib/outreach/tiers";
import { cn } from "@/lib/utils";
import { TABLE, TABLE_SHELL, TBODY, TH, THEAD } from "@/components/ui/table";

const day = (dl: string) => new Intl.DateTimeFormat(dl, { day: "numeric", month: "short" });

/** LinkedIn people search for that person: free, opens in the user's own session. */
function linkedinSearch(name: string | undefined, company: string) {
  const q = [name, company].filter(Boolean).join(" ");
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
}

type Step = { label: string; tone: "muted" | "ready" | "draft" | "sent" | "talk" | "warn" };

/** Where the company stands, in one word: what the next click will do. */
function stepOf(r: SpontaneousTarget, dl: string, t: Translate): Step {
  const s = r.application?.status;
  if (s && !["discovered", "saved", "to_apply", "preparing"].includes(s))
    return { label: t(s === "applied" ? "Envoyée" : STATUS_LABELS[s]), tone: s === "applied" ? "sent" : "talk" };
  if (r.scheduledAt)
    return {
      label: t("Programmé {0}", [
        new Intl.DateTimeFormat(dl, { weekday: "short", hour: "numeric", minute: "2-digit" }).format(r.scheduledAt),
      ]),
      tone: "sent",
    };
  if (s === "preparing") return { label: t("Brouillon prêt"), tone: "draft" };
  if (r.contact?.email && r.contact.emailStatus !== "invalid") return { label: t("Prête à écrire"), tone: "ready" };
  if (r.people > 0) return { label: t("Email à trouver"), tone: "draft" };
  if (r.tags.includes("enrich-tried")) return { label: t("Aucune personne trouvée"), tone: "warn" };
  return { label: t("Personnes à trouver"), tone: "muted" };
}

const STEP_TONE: Record<Step["tone"], string> = {
  muted: "bg-muted text-muted-foreground",
  ready: "bg-success/12 text-success",
  draft: "bg-warning/15 text-warning",
  sent: "bg-primary/10 text-primary",
  talk: "bg-foreground text-background",
  warn: "bg-danger/10 text-danger",
};

function TierDot({ tier }: { tier: string | null }) {
  const t = useT();
  const i = TIERS.findIndex((item) => item.id === tier);
  return (
    <span
      title={t(tierLabel(tier))}
      className="inline-block size-2 shrink-0 rounded-full ring-1 ring-black/10"
      style={{ background: i >= 0 ? `var(--track-${i + 1}-ink)` : "var(--neutral)" }}
    />
  );
}

const ACTIONS: { kind: BatchKind; label: string; icon: typeof Send; hint: string }[] = [
  {
    kind: "contacts",
    label: "Trouver les personnes",
    icon: Users,
    hint: "Robin trouve recruteurs et associés sur LinkedIn, puis leur email : gratuit si le format est connu, Hunter si l'entreprise est Cœur.",
  },
  {
    kind: "schedule",
    label: "Programmer au meilleur moment",
    icon: CalendarClock,
    hint: "Robin écrit chaque mail et l'envoie lui-même au meilleur créneau, à l'heure de l'entreprise : mardi à jeudi 8 h-10 h, ou vendredi 16 h 30. Jamais le lundi, le soir ni le week-end.",
  },
  {
    kind: "draft",
    label: "Préparer en brouillon",
    icon: Mail,
    hint: "Trouve la personne si besoin, écrit le mail (accroche, intérêt, ce que tu cherches, CV + recommandation), le dépose dans tes brouillons.",
  },
  {
    kind: "send",
    label: "Envoyer maintenant",
    icon: Send,
    hint: "Comme Brouillon, mais l'envoie depuis ta boîte (20 s entre deux mails).",
  },
];

export function TargetTable({
  rows,
  now,
  busy,
  only,
  remember,
  preselect,
}: {
  rows: SpontaneousTarget[];
  now: Date;
  busy: boolean;
  /** Bulk actions offered for the selection (a tour shows only its own). */
  only?: BatchKind[];
  /** Keeps the selection while you change page or filters (saved for this browser tab). */
  remember?: string;
  /** Ticked on arrival when nothing was saved yet: the companies of the last search. */
  preselect?: string[];
}) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preselect));
  // Restore once after mount (sessionStorage only exists in the browser), then save every change.
  const [restored, setRestored] = useState(!remember);
  useEffect(() => {
    if (!remember) return;
    const saved = sessionStorage.getItem(remember);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser storage
    if (saved) setPicked(new Set(JSON.parse(saved) as string[]));
    setRestored(true);
  }, [remember]);
  useEffect(() => {
    if (remember && restored) sessionStorage.setItem(remember, JSON.stringify([...picked]));
  }, [picked, remember, restored]);
  const hidden = [...picked].filter((id) => !rows.some((r) => r.id === id)).length;
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  // "Cœur" toggles show at once; the server confirms in the background.
  const [core, setCore] = useState<Record<string, boolean>>({});
  const isCore = (r: SpontaneousTarget) => core[r.id] ?? r.isCore;
  function toggleCore(r: SpontaneousTarget) {
    const next = !isCore(r);
    setCore((c) => ({ ...c, [r.id]: next }));
    void toggleCoreAction(r.id, next).catch(() => setCore((c) => ({ ...c, [r.id]: !next })));
  }

  const steps = useMemo(() => new Map(rows.map((r) => [r.id, stepOf(r, dl, t)])), [rows, dl, t]);
  const selectable = rows.filter((r) => !["sent", "talk"].includes(steps.get(r.id)!.tone));
  const allPicked = selectable.length > 0 && selectable.every((r) => picked.has(r.id));

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function launch(kind: BatchKind) {
    const ids = [...picked];
    if (
      kind === "send" &&
      !confirm(
        t("Envoyer {0} mail{1} maintenant ? Ils partent de ta boîte, avec ton CV.", [
          ids.length,
          ids.length > 1 ? "s" : "",
        ]),
      )
    )
      return;
    setNotice(null);
    start(async () => {
      const r = await startBatchAction(kind, ids);
      setNotice({ ok: r.ok, text: r.message });
      if (r.ok) {
        setPicked(new Set());
        router.refresh();
      }
    });
  }

  return (
    <>
      <div className={TABLE_SHELL}>
        <table className={TABLE}>
          <thead className={THEAD}>
            <tr>
              <th className="w-10 px-3 py-2.5">
                <input
                  type="checkbox"
                  aria-label={t("Tout sélectionner")}
                  checked={allPicked}
                  onChange={() => setPicked(allPicked ? new Set() : new Set(selectable.map((r) => r.id)))}
                  className="size-4 accent-foreground"
                />
              </th>
              <th className={TH}>{t("Entreprise")}</th>
              <th className={TH}>{t("Contact")}</th>
              <th className={TH}>{t("Email")}</th>
              <th className={TH}>{t("Où en est-on")}</th>
              <th className={TH}>{t("Relance")}</th>
            </tr>
          </thead>
          <tbody className={TBODY}>
            {rows.map((r) => {
              const step = steps.get(r.id)!;
              const locked = step.tone === "sent" || step.tone === "talk";
              const due = r.followUp && r.followUp <= now;
              const on = picked.has(r.id);
              return (
                <tr
                  key={r.id}
                  onClick={(e) => {
                    if (locked || (e.target as HTMLElement).closest("a,button,input")) return;
                    toggle(r.id);
                  }}
                  className={cn("align-top", !locked && "cursor-pointer hover:bg-muted/40", on && "bg-muted/70")}
                >
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label={t("Sélectionner {0}", [r.name])}
                      checked={on}
                      disabled={locked}
                      onChange={() => toggle(r.id)}
                      className="size-4 accent-foreground disabled:opacity-30"
                    />
                  </td>
                  <td className="max-w-64 px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleCore(r)}
                        aria-pressed={isCore(r)}
                        aria-label={isCore(r) ? t("Retirer {0} du Cœur", [r.name]) : t("Mettre {0} au Cœur", [r.name])}
                        title={isCore(r) ? t("Cœur : Hunter autorisé") : t("Mettre au Cœur (autorise Hunter)")}
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-full transition-colors",
                          "text-primary hover:opacity-80",
                        )}
                      >
                        <PixelRobin className="h-4 w-auto" filled={isCore(r)} breast="#f7c9a3" />
                      </button>
                      <Link
                        href={`/companies/${r.id}`}
                        className="flex min-w-0 items-center gap-2.5 font-medium hover:underline"
                      >
                        <span className="truncate">{r.name}</span>
                      </Link>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate pl-[4.25rem] text-xs text-muted-foreground">
                      <TierDot tier={r.tier} />
                      {[t(tierLabel(r.tier)), r.priority && t("Priorité {0}", [r.priority]), r.location]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </td>
                  <td className="max-w-56 px-3 py-3">
                    {r.contact ? (
                      <>
                        <p className="flex items-center gap-1.5 truncate">
                          {r.contact.fullName}
                          {r.contact.linkedinUrl ? (
                            <a
                              href={r.contact.linkedinUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={t("Profil LinkedIn")}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <ExternalLink className="size-3" />
                            </a>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{r.contact.title ?? "—"}</p>
                        {r.contact.phone && (
                          <PhoneLink phone={r.contact.phone} kind={r.contact.phoneKind} className="mt-1" />
                        )}
                      </>
                    ) : (
                      <a
                        href={linkedinSearch(undefined, r.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                        title={t("Recherche LinkedIn, sans crédit")}
                      >
                        <Search className="size-3" /> {t("Chercher sur LinkedIn")}
                      </a>
                    )}
                  </td>
                  <td className="max-w-64 px-3 py-3">
                    {r.contact?.email ? (
                      <div className="space-y-1">
                        <p className="truncate text-xs">{r.contact.email}</p>
                        <EmailStatus status={r.contact.emailStatus} />
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground/70">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                        STEP_TONE[step.tone],
                      )}
                    >
                      {t(step.label)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs whitespace-nowrap tabular-nums">
                    {r.followUp ? (
                      <span className={cn(due ? "font-medium text-danger" : "text-muted-foreground")}>
                        {due ? t("À relancer") : day(dl).format(r.followUp)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {notice && (
        <p role="status" className={cn("mt-3 text-sm", notice.ok ? "text-success" : "text-danger")}>
          {notice.text}
        </p>
      )}

      {picked.size > 0 && (
        <div className="sticky bottom-4 z-20 mt-4 flex flex-wrap items-center gap-2 rounded-full bg-foreground p-1.5 pl-5 text-background shadow-xl">
          <span className="mr-2 text-sm font-medium tabular-nums">
            {t("{0} sélectionnée{1}", [picked.size, picked.size > 1 ? "s" : ""])}
            {hidden > 0 && (
              <span className="ml-1 font-normal opacity-70">
                {t("(dont {0} hors filtre{1})", [hidden, hidden > 1 ? "s" : ""])}
              </span>
            )}
          </span>
          {ACTIONS.filter((a) => !only || only.includes(a.kind)).map((a) => (
            <button
              key={a.kind}
              type="button"
              title={t(a.hint)}
              disabled={pending || busy}
              onClick={() => launch(a.kind)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors disabled:opacity-40",
                a.kind === (only?.includes("schedule") ? "schedule" : "send")
                  ? "bg-primary text-primary-foreground hover:opacity-90"
                  : "bg-background/10 hover:bg-background/20",
              )}
            >
              <a.icon className="size-3.5" />
              {t(a.label)}
            </button>
          ))}
          {busy && <span className="text-xs opacity-70">{t("Une tâche tourne déjà.")}</span>}
          <button
            type="button"
            onClick={() => setPicked(new Set())}
            className="ml-auto rounded-md p-1.5 opacity-70 hover:bg-background/10 hover:opacity-100"
            aria-label={t("Désélectionner")}
          >
            <X className="size-4" />
          </button>
        </div>
      )}
    </>
  );
}
