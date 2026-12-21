"use client";

import { intlLocale } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n/client";
import { ArrowUpRight, CalendarDays, Check, Mail, MessageSquareReply, Trash2, X } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { FilterBar, fold } from "@/components/crm/filter-bar";
import {
  deleteApplicationAction,
  dismissOfferAction,
  readReplyAction,
  setStatusAction,
} from "@/app/(app)/applications/actions";
import type { Status } from "@/lib/stats/funnel";
import { LANES, LANE_PRIORITY, laneOf, type LaneId } from "@/lib/stats/pipeline";
import { NO_RESPONSE_DAYS, RELANCE_DAYS } from "@/lib/outreach/targets";
import { cn } from "@/lib/utils";
import { LANE_TONE } from "./lane-tone";
import { ApplicationSheet, CardMeta, type SheetItem } from "./application-sheet";
import { hasTitle, JobTitle } from "./job-title";
import { STATUS_LABELS } from "@/lib/stats/labels";
import { NextStepDialog, type StepKind } from "./next-step-dialog";

/** "1 déc." or "12 janv. · 14:30" (a time only when one was given). */
function stepWhen(d: Date, dl: string) {
  const dayLabel = new Intl.DateTimeFormat(dl, { day: "numeric", month: "short" });
  const timeLabel = new Intl.DateTimeFormat(dl, { hour: "2-digit", minute: "2-digit" });
  const timed = d.getHours() !== 0 || d.getMinutes() !== 0;
  return timed ? `${dayLabel.format(d)} · ${timeLabel.format(d)}` : dayLabel.format(d);
}

export interface BoardItem extends SheetItem {
  appliedAt: Date | null;
  /** Gmail id of a mail the company sent after this application, when the Mailbox can read it. */
  replyMailId?: string;
  nextStepAt?: Date | null;
  nextStepNote?: string | null;
  matchScore?: number | null;
}

/** How many other offers at the same company were merged into this card (listed in its notes). */
function otherOffers(notes: string | null) {
  const list = notes?.split("Autres offres dans cette entreprise :")[1];
  return list ? list.split("\n").filter((l) => l.startsWith("- ")).length : 0;
}

/** 82 % in robin orange when it fits well, muted below. */
function ScoreChip({ score }: { score: number }) {
  const t = useT();
  return (
    <span
      title={t("Pertinence avec ton profil, notée par l'IA")}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
        score >= 75 ? "bg-[var(--dot-robin)]/15 text-[var(--dot-robin)]" : "bg-muted text-muted-foreground",
      )}
    >
      {score} %
    </span>
  );
}

/** Status given to a card dropped in a lane. The select on the card refines it. */
const DROP_STATUS: Record<LaneId, Status> = {
  interesting: "saved",
  todo: "to_apply",
  waiting: "applied",
  reply: "screening",
  talks: "interview",
  offers: "offer",
  closed: "rejected",
};

/** What each lane means, in a few words. */
const LANE_HINT: Record<LaneId, string> = {
  interesting: "Offres repérées, à trier",
  todo: "Pas encore parti",
  waiting: "En attente de réponse",
  reply: "À reprendre à une date",
  talks: "En process",
  offers: "Une offre sur la table",
  closed: "Refus ou silence",
};
/** Lanes that hold several statuses: the exact one is worth showing on the card. */
const FINE_LANES: LaneId[] = ["talks", "offers", "closed"];
const daysSince = (d: Date | null, now: Date) => (d ? Math.floor((now.getTime() - d.getTime()) / 864e5) : 0);

/** Sent long enough ago, and no mail from the company since. */
const toFollowUp = (a: BoardItem, now: Date) =>
  a.status === "applied" && !a.replyMailId && daysSince(a.appliedAt, now) >= RELANCE_DAYS;

function sortCards<T extends BoardItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const la = LANE_PRIORITY[laneOf(a.status)];
    const lb = LANE_PRIORITY[laneOf(b.status)];
    if (la !== lb) return la - lb;
    // Offers found: best fit first.
    if (laneOf(a.status) === "interesting") return (b.matchScore ?? 0) - (a.matchScore ?? 0);
    // Waiting: the oldest first, they are the ones to follow up on.
    if (laneOf(a.status) === "waiting") return (a.appliedAt?.getTime() ?? 0) - (b.appliedAt?.getTime() ?? 0);
    return (b.appliedAt?.getTime() ?? 0) - (a.appliedAt?.getTime() ?? 0);
  });
}

/** Kanban: drag a card to another lane to change its status. Saved at once, shown before the server answers. */
export function PipelineBoard({ apps, now }: { apps: BoardItem[]; now: Date }) {
  const t = useT();
  const dl = intlLocale(useLocale());
  // A status change moves the card; status null removes it (deleted).
  const [items, move] = useOptimistic(apps, (state, { id, status }: { id: string; status: Status | null }) =>
    status === null
      ? state.filter((a) => a.id !== id)
      : state.map((a) =>
          a.id === id ? { ...a, status, appliedAt: a.appliedAt ?? (status === "applied" ? now : null) } : a,
        ),
  );
  const [confirming, setConfirming] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  function remove(id: string) {
    setConfirming(null);
    start(async () => {
      move({ id, status: null });
      await deleteApplicationAction(id);
    });
  }
  const [, start] = useTransition();
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<LaneId | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("all");
  function dismiss(id: string) {
    start(async () => {
      move({ id, status: null });
      await dismissOfferAction(id);
    });
  }
  const CHIPS: { key: string; label: string; test: (a: BoardItem) => boolean }[] = [
    { key: "all", label: t("Tout"), test: () => true },
    ...(items.some((a) => (a.matchScore ?? 0) >= 75)
      ? [{ key: "fit", label: t("Offres à 75 % et plus"), test: (a: BoardItem) => (a.matchScore ?? 0) >= 75 }]
      : []),
    {
      key: "relance",
      label: t("À relancer"),
      test: (a) => toFollowUp(a, now),
    },
    { key: "date", label: t("Avec une date"), test: (a) => Boolean(a.nextStepAt) },
    {
      key: "recent",
      label: t("Envoyées cette semaine"),
      test: (a) => a.status === "applied" && daysSince(a.appliedAt, now) < 7,
    },
    { key: "notes", label: t("Avec des notes"), test: (a) => Boolean(a.notes) },
  ];
  const q = fold(query.trim());
  const searched = items.filter((a) => !q || fold(`${a.company ?? ""} ${a.title}`).includes(q));
  const visible = searched.filter(CHIPS.find((c) => c.key === chip)?.test ?? (() => true));
  // The card whose answer is being recorded (and what it answered, when dropped in a lane).
  const [answering, setAnswering] = useState<{
    id: string;
    company: string;
    kind?: StepKind;
    suggestion?: { day: string; time: string; note: string };
  } | null>(null);
  const [reading, setReading] = useState<string | null>(null);

  /** The AI reads the company's mail, then the "They replied" dialog opens prefilled. */
  async function readReply(card: BoardItem) {
    setReading(card.id);
    const r = await readReplyAction(card.id, card.replyMailId!);
    setReading(null);
    if (!r.ok) return setRefused(r.message);
    const { kind, ...suggestion } = r.judgement;
    if (kind === "none")
      return setRefused(
        t("Ce mail n'est pas une réponse à ta candidature ({0}).", [suggestion.note || t("newsletter")]),
      );
    setAnswering({ id: card.id, company: card.company ?? card.title, kind, suggestion });
  }

  function drop(lane: LaneId) {
    setOver(null);
    const card = items.find((a) => a.id === dragged);
    setDragged(null);
    if (!card || laneOf(card.status) === lane) return;
    // Dropped in Réponse or Appel: ask when, so it lands in the calendar.
    if (lane === "reply" || lane === "talks") {
      setAnswering({ id: card.id, company: card.company ?? card.title, kind: lane === "talks" ? "call" : "reply" });
      return;
    }
    const status = DROP_STATUS[lane];
    start(async () => {
      move({ id: card.id, status });
      setRefused(await setStatusAction(card.id, status));
    });
  }

  // "À envoyer" and "Offre" only show when a card is there: the board stays readable.
  const lanes = LANES.filter(
    (l) => !["interesting", "todo", "offers"].includes(l.id) || visible.some((a) => laneOf(a.status) === l.id),
  );

  return (
    <>
      {answering && (
        <NextStepDialog
          key={answering.id + (answering.kind ?? "")}
          id={answering.id}
          company={answering.company}
          initial={answering.kind}
          suggestion={answering.suggestion}
          open
          onClose={() => setAnswering(null)}
        />
      )}
      {refused && (
        <p
          role="alert"
          className="mb-3 flex items-center justify-between rounded-xl bg-danger/8 px-4 py-2.5 text-sm text-danger"
        >
          {refused}
          <button type="button" onClick={() => setRefused(null)} className="text-xs underline">
            {t("OK")}
          </button>
        </p>
      )}
      <FilterBar
        query={query}
        onQuery={setQuery}
        placeholder={t("Entreprise ou poste")}
        chips={CHIPS.map((c) => ({ key: c.key, label: c.label, count: searched.filter(c.test).length }))}
        active={chip}
        onChip={setChip}
        shown={visible.length}
        total={items.length}
        onReset={() => {
          setQuery("");
          setChip("all");
        }}
      />
      <div
        className="grid gap-3 overflow-x-auto pb-2"
        style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(11.5rem, 1fr))` }}
      >
        {lanes.map((l) => {
          const lane = l.id as LaneId;
          const cards = sortCards(visible.filter((a) => laneOf(a.status) === lane));
          const tone = LANE_TONE[lane];
          return (
            <section
              key={lane}
              aria-label={t(l.label)}
              onDragOver={(e) => {
                if (!dragged) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== lane) setOver(lane);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(lane);
              }}
              className={cn(
                "min-h-40 rounded-2xl bg-muted/50 p-2 transition-colors",
                over === lane && "bg-muted ring-2 ring-foreground/15",
              )}
            >
              <div className="px-1.5 pt-1 pb-3">
                <h3 className="flex items-center justify-between text-sm font-medium">
                  <span className="flex items-center gap-1.5">
                    <span className={cn("size-2 rounded-full", tone.dot)} />
                    {t(l.label)}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{cards.length}</span>
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{t(LANE_HINT[lane])}</p>
                {lane === "waiting" && cards.some((a) => toFollowUp(a, now)) && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--dot-robin)]/12 px-2.5 py-1 text-xs font-medium text-[var(--dot-robin)]">
                    {t("{0} à relancer", [cards.filter((a) => toFollowUp(a, now)).length])}
                  </p>
                )}
              </div>
              {lane === "closed" && !showClosed && !q && chip === "all" && cards.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowClosed(true)}
                  className="w-full rounded-xl px-2 py-6 text-center text-xs text-muted-foreground border border-dashed border-border hover:bg-muted hover:text-foreground"
                >
                  {t("Afficher les {0} réponses négatives", [cards.length])}
                </button>
              ) : (
                <div className="space-y-2">
                  {cards.map((a) => {
                    const days = a.appliedAt ? Math.floor((now.getTime() - a.appliedAt.getTime()) / 864e5) : null;
                    return (
                      <article
                        key={a.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", a.id);
                          setDragged(a.id);
                        }}
                        onDragEnd={() => {
                          setDragged(null);
                          setOver(null);
                        }}
                        className={cn(
                          "group cursor-grab space-y-2 rounded-xl bg-surface p-3 ring-1 ring-border/50 active:cursor-grabbing",
                          dragged === a.id && "opacity-40",
                        )}
                      >
                        <div className="flex items-start gap-1.5">
                          <div className="min-w-0 flex-1">
                            <ApplicationSheet
                              item={a}
                              trigger={
                                <span className="block min-w-0">
                                  <span className="block truncate text-sm leading-snug font-medium group-hover:underline">
                                    {a.company ?? a.title}
                                  </span>
                                  {a.company && hasTitle(a.title) && (
                                    <span className="block truncate text-xs text-muted-foreground">
                                      <JobTitle title={a.title} />
                                    </span>
                                  )}
                                </span>
                              }
                            />
                          </div>
                          <button
                            type="button"
                            draggable={false}
                            onClick={() => setConfirming(a.id)}
                            aria-label={t("Supprimer la candidature {0}", [a.company ?? a.title])}
                            className="shrink-0 rounded-md p-1 text-muted-foreground/60 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-danger focus-visible:opacity-100"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                        {confirming === a.id && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-danger/8 px-2.5 py-1.5 text-xs">
                            <span>{t("Supprimer cette carte ?")}</span>
                            <span className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => remove(a.id)}
                                className="rounded-full bg-danger px-2 py-0.5 font-medium text-white"
                              >
                                {t("Oui")}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirming(null)}
                                className="rounded-full px-2 py-0.5 text-muted-foreground hover:bg-muted"
                              >
                                {t("Non")}
                              </button>
                            </span>
                          </div>
                        )}
                        {(a.matchScore != null || otherOffers(a.notes) > 0) && (
                          <p className="flex flex-wrap items-center gap-1.5">
                            {a.matchScore != null && <ScoreChip score={a.matchScore} />}
                            {otherOffers(a.notes) > 0 && (
                              <span
                                title={t(
                                  "Les autres offres de cette entreprise sont listées dans les notes de la carte.",
                                )}
                                className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                              >
                                {t("+{0} offre{1}", [otherOffers(a.notes), otherOffers(a.notes) > 1 ? "s" : ""])}
                              </span>
                            )}
                          </p>
                        )}
                        {lane === "interesting" && (
                          <div className="flex items-center gap-0.5">
                            {a.sourceUrl && (
                              <a
                                href={a.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                draggable={false}
                                className="inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-xs text-background hover:bg-primary"
                              >
                                {t("Postuler")} <ArrowUpRight className="size-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              draggable={false}
                              onClick={() =>
                                start(async () => {
                                  move({ id: a.id, status: "applied" });
                                  setRefused(await setStatusAction(a.id, "applied"));
                                })
                              }
                              title={t("J'ai postulé : la carte passe dans Envoyé")}
                              aria-label={t("J'ai postulé chez {0}", [a.company ?? a.title])}
                              className="rounded-full p-1.5 text-muted-foreground hover:bg-success/10 hover:text-success"
                            >
                              <Check className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              draggable={false}
                              onClick={() => dismiss(a.id)}
                              title={t("Pas pour moi : rangée dans les archives, pas supprimée")}
                              aria-label={t("Pas pour moi : {0}", [a.company ?? a.title])}
                              className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        )}
                        <CardMeta item={a} />
                        {a.replyMailId && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href={`https://mail.google.com/mail/#all/${a.replyMailId}`}
                              target="_blank"
                              rel="noreferrer"
                              draggable={false}
                              className="inline-flex items-center gap-1.5 rounded-full bg-success/12 px-2.5 py-1 text-xs font-medium text-success hover:bg-success/20"
                            >
                              <Mail className="size-3.5" />
                              {t("Nouveau mail de l'entreprise")}
                            </a>
                            <button
                              type="button"
                              draggable={false}
                              disabled={reading === a.id}
                              onClick={() => readReply(a)}
                              className="inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-xs font-medium text-background hover:bg-foreground/85 disabled:opacity-60"
                            >
                              {reading === a.id ? t("Lecture…") : t("Classer avec l'IA")}
                            </button>
                          </div>
                        )}
                        {a.status === "applied" && days !== null && !a.replyMailId && (
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {days === 0
                              ? t("Envoyée aujourd'hui")
                              : days === 1
                                ? t("Envoyée hier")
                                : t("Envoyée il y a {0} jours", [days])}
                            {days >= RELANCE_DAYS && (
                              <span
                                title={t("Sans réponse après {0} jours, elle passe dans Non.", [NO_RESPONSE_DAYS])}
                                className="rounded-full bg-[var(--dot-robin)]/12 px-2 py-0.5 font-medium text-[var(--dot-robin)]"
                              >
                                {t("À relancer")}
                              </span>
                            )}
                          </p>
                        )}
                        {a.nextStepAt && (
                          <div className="space-y-1">
                            <p className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-primary">
                              <CalendarDays className="size-3.5 shrink-0" />
                              {stepWhen(new Date(a.nextStepAt), dl)}
                            </p>
                            {a.nextStepNote &&
                              (/^https?:\/\//.test(a.nextStepNote.trim()) ? (
                                <a
                                  href={a.nextStepNote.trim()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  draggable={false}
                                  className="block truncate text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                >
                                  {
                                    a.nextStepNote
                                      .trim()
                                      .replace(/^https?:\/\/(www\.)?/, "")
                                      .split("/")[0]
                                  }{" "}
                                  ↗
                                </a>
                              ) : (
                                <p className="line-clamp-2 text-xs text-muted-foreground">{a.nextStepNote}</p>
                              ))}
                          </div>
                        )}
                        {(lane === "waiting" || lane === "reply" || lane === "talks" || lane === "offers") && (
                          <button
                            type="button"
                            draggable={false}
                            onClick={() => setAnswering({ id: a.id, company: a.company ?? a.title })}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors",
                              lane === "waiting"
                                ? "bg-foreground text-background hover:bg-primary"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                          >
                            <MessageSquareReply className="size-3.5" />
                            {a.nextStepAt ? t("Mettre à jour") : t("On m'a répondu")}
                          </button>
                        )}
                        {/* Fine status (Entretien final, Refus…): shown as text, changed in the card's sheet. */}
                        {FINE_LANES.includes(lane) && (
                          <p className="text-xs text-muted-foreground">{t(STATUS_LABELS[a.status] ?? "")}</p>
                        )}
                      </article>
                    );
                  })}
                  {cards.length === 0 && (
                    <p className="rounded-xl border border-dashed border-border px-2 py-6 text-center text-xs text-muted-foreground/70">
                      {t("Glisse une carte ici")}
                    </p>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
