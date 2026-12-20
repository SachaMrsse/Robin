import { after } from "next/server";
import { repairBounces } from "@/lib/outreach/bounces";
import { intlLocale } from "@/lib/i18n/core";
import { getLocale, getT } from "@/lib/i18n/server";
import { eq } from "drizzle-orm";
import { Archive, CalendarDays, Plus, Sparkles, Upload } from "lucide-react";
import Link from "next/link";
import { Segmented } from "@/components/ui/segmented";
import { PanelToolbar } from "@/components/ui/panel-toolbar";
import { OfferFinder } from "@/components/applications/offer-finder";
import { profilePlaces } from "@/lib/geo/places";
import { ArchiveList } from "@/components/applications/archive-list";
import { ApplicationTable, PipelineBoard } from "@/components/applications/pipeline-views";
import { ExportLink } from "@/components/crm/export-link";
import { PageHeader } from "@/components/layout/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { FileInput } from "@/components/ui/file-input";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth/session";
import {
  listApplications,
  mergeAllDuplicates,
  RETENTION,
  sweepNoResponse,
  sweepRetention,
} from "@/lib/data/applications";
import { db, schema } from "@/lib/db";
import { repliesByCompany } from "@/lib/email/gmail-inbox";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/stats/labels";
import { LANES, laneOf, pipelineCounts, type LaneId } from "@/lib/stats/pipeline";

const pct = (x: number | null) => (x === null ? "0 %" : `${Math.round(x * 100)} %`);
import { createApplicationAction, importApplicationsAction } from "./actions";

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; lane?: string; kind?: string }>;
}) {
  const t = await getT();
  const dl = intlLocale(await getLocale());
  const user = await requireUser();
  await sweepRetention(user.id);
  await mergeAllDuplicates(user.id);
  const { view, lane: laneParam, kind: kindParam } = await searchParams;
  const archives = view === "archives";
  const board = view !== "table" && !archives;
  const kind = kindParam === "job" || kindParam === "spontaneous" ? kindParam : "all";
  const lane = LANES.some((l) => l.id === laneParam) ? (laneParam as LaneId) : null;
  const href = (o: { lane?: LaneId | null; kind?: string; view?: string }) => {
    const q = new URLSearchParams();
    const v = o.view ?? (archives ? "archives" : board ? "" : "table");
    if (v) q.set("view", v);
    const k = o.kind ?? kind;
    if (k !== "all") q.set("kind", k);
    const l = o.lane === undefined ? lane : o.lane;
    if (l) q.set("lane", l);
    return `/applications${q.size ? `?${q}` : ""}`;
  };
  const [loaded, [profile]] = await Promise.all([
    listApplications(user.id),
    db
      .select({ roles: schema.profiles.targetRoles, places: schema.profiles.targetLocations })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, user.id)),
  ]);
  // Bounced addresses are repaired in the background; the result shows on the next visit.
  after(() => repairBounces(user.id));
  const now = new Date();
  // A sent application whose company wrote back since: flagged on its card, read in the Mailbox.
  const waiting = loaded.filter((a) => a.status === "applied" && a.companyId && a.appliedAt);
  const oldest = Math.min(...waiting.map((a) => new Date(a.appliedAt!).getTime()));
  const replies = waiting.length
    ? await Promise.race([
        repliesByCompany(user.id, new Date(Math.max(oldest, now.getTime() - 60 * 86_400_000))),
        new Promise<Map<string, { mailId: string; at: Date }>>((done) => setTimeout(() => done(new Map()), 4000)),
      ])
    : new Map<string, { mailId: string; at: Date }>();
  const replyTo = (a: (typeof loaded)[number]) => {
    const r = a.status === "applied" && a.companyId ? replies.get(a.companyId) : undefined;
    return r && a.appliedAt && r.at > new Date(a.appliedAt) ? r.mailId : undefined;
  };
  // A company that wrote back is never counted as "no reply", even before the user clicks "They replied".
  const moved = await sweepNoResponse(
    user.id,
    waiting.filter((a) => replyTo(a)).map((a) => a.id),
  );
  const withArchived = moved ? await listApplications(user.id) : loaded;
  // Suivi shows what is alive; the archived stay one click away (and in the stats).
  const all = withArchived.filter((a) => !a.archivedAt);
  const archived = withArchived.filter((a) => a.archivedAt);
  const withReplies = all.map((a) => ({ ...a, replyMailId: replyTo(a) }));
  const apps = kind === "all" ? withReplies : withReplies.filter((a) => a.kind === kind);
  const shown = lane ? apps.filter((a) => laneOf(a.status) === lane) : apps;
  // What comes next, soonest first: the same dates as in the calendar.
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const upcoming = all
    .filter((a) => a.nextStepAt && a.nextStepAt >= today && laneOf(a.status) !== "closed")
    .sort((a, b) => a.nextStepAt!.getTime() - b.nextStepAt!.getTime())
    .slice(0, 3);
  const counts = pipelineCounts(kind === "all" ? withArchived : withArchived.filter((a) => a.kind === kind));

  return (
    <>
      <PageHeader
        eyebrow={t("Suivi")}
        title={t("Qui t'a répondu, et quand")}
        description={t(
          "Quand on te répond, clique « On m'a répondu » : Réponse, Appel ou Non. La date part dans ton Calendrier.",
        )}
        actions={
          <div className="text-right">
            <p className="eyebrow">{t("Taux de réponse")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              <span className="font-display text-3xl text-foreground tabular-nums">{pct(counts.responseRate)}</span>{" "}
              {t("{0} / {1} envois", [counts.answered, counts.sent])}
            </p>
          </div>
        }
      />

      {upcoming.length > 0 && (
        <section aria-label={t("À venir")} className="mb-8">
          <p className="eyebrow mb-3">{t("À venir")}</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((a) => {
              const d = a.nextStepAt!;
              const timed = d.getHours() !== 0 || d.getMinutes() !== 0;
              const call = laneOf(a.status) === "talks";
              return (
                <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-muted/50 p-3">
                  <div
                    className={`grid size-12 shrink-0 place-items-center rounded-xl text-center leading-none ${call ? "bg-primary text-primary-foreground" : "bg-surface ring-1 ring-border/60"}`}
                  >
                    <span>
                      <span className="block font-display text-lg">{d.getDate()}</span>
                      <span className="block text-[10px] uppercase">
                        {d.toLocaleDateString(dl, { month: "short" })}
                      </span>
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.company ?? a.title}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {call ? t("Appel") : "Relancer"}
                      {timed && ` · ${d.toLocaleTimeString(dl, { hour: "2-digit", minute: "2-digit" })}`}
                      {a.nextStepNote &&
                        ` · ${
                          /^https?:\/\//.test(a.nextStepNote.trim())
                            ? a.nextStepNote
                                .trim()
                                .replace(/^https?:\/\/(www\.)?/, "")
                                .split("/")[0]
                            : a.nextStepNote
                        }`}
                    </p>
                  </div>
                  <Link
                    href={`/api/calendar/${a.id}`}
                    prefetch={false}
                    title={t("Ajouter à mon calendrier")}
                    className="ml-auto rounded-full p-2 text-muted-foreground hover:bg-surface hover:text-foreground"
                  >
                    <CalendarDays className="size-4" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <PanelToolbar
        initial={apps.length === 0 ? "search" : undefined}
        aside={<ExportLink type="applications" />}
        panels={[
          {
            id: "search",
            label: t("Scoop des offres"),
            icon: <Sparkles className="size-4" />,
            primary: true,
            hint: t(
              "Robin cherche sur LinkedIn Jobs, les job boards et les sites carrières des entreprises que tu suis. L'IA note chaque offre selon ton profil : les plus pertinentes arrivent dans « Intéressant », avec le lien pour postuler.",
            ),
            content: <OfferFinder roles={profile?.roles ?? []} places={profilePlaces(profile?.places ?? [])} />,
          },
          {
            id: "add",
            label: t("Ajouter une candidature"),
            icon: <Plus className="size-4" />,
            hint: t(
              "Une offre où tu as postulé ou que tu veux garder. Si l'entreprise a déjà une carte, l'offre s'y ajoute.",
            ),
            content: (
              <ActionForm action={createApplicationAction} submit={t("Ajouter")} hidden={{ kind: "job" }}>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input name="title" placeholder={t("Intitulé du poste")} aria-label={t("Intitulé")} required />
                  <Input name="companyName" placeholder={t("Entreprise")} aria-label={t("Entreprise")} />
                  <Select name="status" defaultValue="applied" aria-label={t("Statut")}>
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {t(STATUS_LABELS[s] ?? "")}
                      </option>
                    ))}
                  </Select>
                  <Input
                    name="sourceUrl"
                    placeholder={t("Lien de l'offre (https://…)")}
                    aria-label={t("Lien de l'offre")}
                  />
                  <Input name="source" placeholder={t("Plateforme (LinkedIn, WTTJ…)")} aria-label={t("Plateforme")} />
                  <Input
                    name="companyWebsite"
                    placeholder={t("Site de l'entreprise")}
                    aria-label={t("Site de l'entreprise")}
                  />
                </div>
              </ActionForm>
            ),
          },
          {
            id: "import",
            label: t("Importer"),
            icon: <Upload className="size-4" />,
            hint: t(
              "Excel ou CSV. Colonnes reconnues : Entreprise, Poste, Type, Statut, Date d'envoi, Lien, Notes. Les doublons sont ignorés.",
            ),
            content: (
              <ActionForm action={importApplicationsAction} submit={t("Importer")} pendingLabel={t("Import…")}>
                <FileInput name="file" accept=".xlsx,.csv" label={t("Choisir le fichier")} required />
              </ActionForm>
            ),
          },
        ]}
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          className="mb-0"
          items={[
            { href: href({ view: "" }), label: t("Tableau de bord"), count: apps.length, active: board },
            { href: href({ view: "table" }), label: "Liste", count: shown.length, active: !board && !archives },
            { href: href({ view: "archives" }), label: "Archives", count: archived.length, active: archives },
          ]}
        />
        <Segmented
          label={t("Type")}
          active={kind}
          href={(k) => href({ kind: k })}
          options={[
            { key: "all", label: t("Tout"), count: all.length },
            { key: "spontaneous", label: t("Spontanées"), count: all.filter((a) => a.kind === "spontaneous").length },
            { key: "job", label: t("Offres"), count: all.filter((a) => a.kind === "job").length },
          ]}
        />
      </div>

      {archives ? (
        <>
          <p className="mb-4 flex max-w-2xl items-start gap-2 text-sm text-muted-foreground">
            <Archive className="mt-0.5 size-4 shrink-0" />
            {t(
              "Sorties du Suivi, jamais effacées : offres non retenues et réponses closes après {0} mois sans nouvelles, {1} mois si tu es allé loin dans le process. Les personnes rencontrées restent en « Piste » dans leurs notes de contact.",
              [RETENTION.early / 30, RETENTION.late / 30],
            )}
          </p>
          <ArchiveList apps={archived} />
        </>
      ) : apps.length === 0 ? (
        <EmptyState title={t("Aucune candidature pour l'instant")}>
          {t("Cherche des offres avec Exa, ajoute-en une, ou importe ton fichier de suivi Excel.")}
        </EmptyState>
      ) : board ? (
        <PipelineBoard apps={shown} now={now} />
      ) : shown.length === 0 ? (
        <EmptyState title={t("Aucune candidature à ce stade")} />
      ) : (
        <ApplicationTable apps={shown} />
      )}
    </>
  );
}
