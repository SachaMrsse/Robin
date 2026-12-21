import { after } from "next/server";
import { repairBounces } from "@/lib/outreach/bounces";
import { intlLocale } from "@/lib/i18n/core";
import { getLocale, getT } from "@/lib/i18n/server";
import Link from "next/link";
import { WhatWorks } from "@/components/dashboard/what-works";
import { sentEmails } from "@/lib/data/insights";
import { FlowDiagram } from "@/components/dashboard/flow-diagram";
import { DashboardFilters } from "@/components/dashboard/filters";
import { JobTitle } from "@/components/applications/job-title";
import { Onboarding } from "@/components/dashboard/onboarding";
import { Today } from "@/components/dashboard/today";
import { StatRow } from "@/components/dashboard/stat-row";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireUser } from "@/lib/auth/session";
import { sweepNoResponse } from "@/lib/data/applications";
import { getOnboarding } from "@/lib/data/onboarding";
import { todayActions } from "@/lib/data/today";
import { loadApplications, PERIODS, type KindFilter, type PeriodKey } from "@/lib/data/dashboard";
import { getHiddenWidgets } from "@/lib/data/settings";
import { hasDemoData } from "@/lib/demo/seed";
import { buildFlow, computeStats, PRE_APPLY } from "@/lib/stats/funnel";
import { STATUS_LABELS } from "@/lib/stats/labels";
import { formatDate } from "@/lib/utils";
import { clearDemoAction, loadDemoAction } from "./actions";

const KINDS: KindFilter[] = ["all", "job", "spontaneous"];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; kind?: string }>;
}) {
  const t = await getT();
  const dl = intlLocale(await getLocale());
  const user = await requireUser();
  after(() => repairBounces(user.id));
  const sp = await searchParams;
  await sweepNoResponse(user.id);
  const period = (PERIODS.some((p) => p.key === sp.period) ? sp.period : "90d") as PeriodKey;
  const kind = (KINDS.includes(sp.kind as KindFilter) ? sp.kind : "all") as KindFilter;

  const [apps, hidden, demo, steps, today, sent] = await Promise.all([
    loadApplications(user.id, period, kind),
    getHiddenWidgets(user.id),
    hasDemoData(user.id),
    getOnboarding(user.id),
    todayActions(user.id, new Date()),
    sentEmails(user.id),
  ]);
  const onboardingDone = steps.filter((s) => !s.optional).every((s) => s.done);
  const stats = computeStats(apps);
  const graph = buildFlow(apps);
  const show = (id: string) => !hidden.includes(id);
  const toFinish = apps.filter((a) => PRE_APPLY.includes(a.status)).slice(0, 6);

  return (
    <>
      {!demo && <Today a={today} name={user.name || "toi"} />}
      {!onboardingDone && <Onboarding steps={steps} />}

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-1.5">{t("Tableau de bord")}</p>
          <h2 className="font-display text-3xl">{t("Ta recherche en chiffres")}</h2>
        </div>
        <DashboardFilters period={period} kind={kind} />
      </div>

      {demo && (
        <div className="mb-8 flex items-center justify-between rounded-md bg-warning/10 px-4 py-2.5 text-sm">
          <span className="text-warning">
            {t("Données de démonstration affichées. Elles ne correspondent à aucune vraie candidature.")}
          </span>
          <form action={clearDemoAction}>
            <SubmitButton size="sm" variant="ghost" pendingLabel={t("Suppression…")}>
              {t("Supprimer la démo")}
            </SubmitButton>
          </form>
        </div>
      )}

      {apps.length === 0 ? (
        <EmptyState hasDemo={demo} />
      ) : (
        <div className="space-y-12">
          {show("stats") && <StatRow stats={stats} />}

          <div className="grid gap-12 lg:grid-cols-2">
            {show("todo") && (
              <section>
                <h2 className="mb-3 text-sm font-medium">{t("Candidatures à finaliser")}</h2>
                <List
                  rows={toFinish.map((a) => ({
                    id: a.id,
                    main: <JobTitle title={a.title} />,
                    sub: a.company,
                    meta: t(STATUS_LABELS[a.status]),
                  }))}
                  empty={t("Rien à finaliser.")}
                />
              </section>
            )}
            {show("recent") && (
              <section>
                <h2 className="mb-3 text-sm font-medium">{t("Activité récente")}</h2>
                <List
                  rows={apps.slice(0, 6).map((a) => ({
                    id: a.id,
                    main: <JobTitle title={a.title} />,
                    sub: a.company,
                    meta: `${t(STATUS_LABELS[a.status])} · ${formatDate(a.date, dl)}`,
                  }))}
                  empty={t("Aucune activité.")}
                />
              </section>
            )}
          </div>

          {show("works") && !demo && <WhatWorks rows={sent} />}

          {show("flow") && (
            <section>
              <div className="mb-4 flex items-baseline justify-between">
                <h2 className="text-sm font-medium">{t("Flux des candidatures")}</h2>
                <p className="text-xs text-muted-foreground">
                  {t("Survole pour suivre un parcours · clique pour segmenter")}
                </p>
              </div>
              {graph.nodes.length > 0 ? (
                <FlowDiagram
                  key={`${period}-${kind}`}
                  graph={graph}
                  period={period}
                  applications={apps.map(({ id, title, company, status, date, kind }) => ({
                    id,
                    title,
                    company,
                    status,
                    date,
                    kind,
                  }))}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{t("Aucune candidature envoyée sur cette période.")}</p>
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}

function List({
  rows,
  empty,
}: {
  rows: { id: string; main: React.ReactNode; sub: string | null; meta: string }[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-dotted divide-border">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-4 py-2 text-sm">
          <span className="min-w-0 truncate">
            {r.main}
            {r.sub && <span className="text-muted-foreground"> · {r.sub}</span>}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">{r.meta}</span>
        </li>
      ))}
    </ul>
  );
}

async function EmptyState({ hasDemo }: { hasDemo: boolean }) {
  const t = await getT();
  return (
    <div className="flex flex-col items-start gap-4 rounded-3xl bg-muted/50 p-8">
      <div>
        <p className="text-sm font-medium">{t("Aucune candidature sur cette période")}</p>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          {t(
            "Les statistiques et le diagramme se construisent uniquement à partir de tes vraies données. Ajoute ou importe tes candidatures, ou charge un jeu de démonstration clairement identifié pour voir le rendu.",
          )}
        </p>
      </div>
      <div className="flex gap-2">
        {!hasDemo && (
          <form action={loadDemoAction}>
            <SubmitButton pendingLabel={t("Chargement…")}>{t("Charger des données de démonstration")}</SubmitButton>
          </form>
        )}
        <Link
          href="/settings"
          className="inline-flex h-9 items-center px-3 text-sm text-muted-foreground hover:text-foreground"
        >
          {t("Configurer les intégrations")}
        </Link>
      </div>
    </div>
  );
}
