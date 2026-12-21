import { intlLocale } from "@/lib/i18n/core";
import { getLocale, getT } from "@/lib/i18n/server";
import { eq } from "drizzle-orm";
import { ArrowRight, ClipboardList, Plus, Upload } from "lucide-react";
import { addCompanyAction } from "@/app/(app)/companies/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/input";
import { pasteCompaniesAction } from "./actions";
import Link from "next/link";
import { PanelToolbar } from "@/components/ui/panel-toolbar";
import { latestBatch } from "@/lib/outreach/batch";
import { DiscoverPanel } from "@/components/companies/discover-panel";
import { ExportLink } from "@/components/crm/export-link";
import { FollowUpPanel } from "@/components/spontaneous/follow-up-panel";
import { dueFollowUps, pendingFollowUps } from "@/lib/outreach/follow-ups";
import { PageHeader } from "@/components/layout/page-header";
import { BatchPanel, type BatchView } from "@/components/spontaneous/batch-panel";
import { ImportList } from "@/components/spontaneous/import-list";
import { TargetFilters } from "@/components/spontaneous/target-filters";
import { OutreachQueue } from "@/components/spontaneous/outreach-queue";
import { TargetTable } from "@/components/spontaneous/target-table";
import { EmptyState } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { requireUser } from "@/lib/auth/session";
import { sweepNoResponse } from "@/lib/data/applications";
import { isSendable, spontaneousTargets } from "@/lib/data/companies";
import { db, schema } from "@/lib/db";
import { matchesFilters, stageOf, type TargetFilters as Filters } from "@/lib/outreach/targets";
import { ProspectRounds, ProspectStepper, type RoundData } from "@/components/spontaneous/prospect-rounds";
import { profilePlaces } from "@/lib/geo/places";
import { COUNTRIES } from "@/lib/geo/countries";
import { hunterBudget } from "@/lib/outreach/contacts";
import { TIERS } from "@/lib/outreach/tiers";

const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => Boolean(x)))].sort();

type Search = Omit<Filters, "show" | "core"> & {
  view?: string;
  show?: string;
  core?: string;
  panel?: string;
  step?: string;
  scope?: string;
};

const SHOWS = ["find", "people", "ready", "sent"] as const;

export default async function SpontaneousPage({ searchParams }: { searchParams: Promise<Search> }) {
  const t = await getT();
  const dl = intlLocale(await getLocale());
  const user = await requireUser();
  const sp = await searchParams;
  await sweepNoResponse(user.id);
  const view = sp.view === "envoi" ? sp.view : "cibles";
  const [[profile], targets, batch, hunter] = await Promise.all([
    db
      .select({
        targetRoles: schema.profiles.targetRoles,
        targetSectors: schema.profiles.targetSectors,
        targetLocations: schema.profiles.targetLocations,
        searchType: schema.profiles.searchType,
      })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, user.id)),
    spontaneousTargets(user.id),
    latestBatch(user.id) as Promise<BatchView | null>,
    hunterBudget(user.id),
  ]);
  // Pasted lists only take a country of the profile, like every other search.
  const profileCountries = COUNTRIES.filter((c) =>
    profilePlaces(profile?.targetLocations ?? []).some((p) => p.value === `country:${c.id}`),
  );

  const filters: Filters = {
    show: (SHOWS as readonly string[]).includes(sp.show ?? "") ? (sp.show as Filters["show"]) : undefined,
    core: sp.core === "1" || sp.show === "core",
    tier: sp.tier,
    country: sp.country,
    sector: sp.sector,
    target: sp.target,
    priority: sp.priority,
    mail: sp.mail === "with" || sp.mail === "without" ? sp.mail : undefined,
    q: sp.q,
  };
  const shown = targets.filter((item) => matchesFilters(item, filters));
  // Ready to write to: someone with a usable address, nothing sent or drafted yet, not skipped.
  const sendable = shown.filter(isSendable).map((entry) => ({
    companyId: entry.id,
    name: entry.name,
    tier: entry.tier,
    priority: entry.priority,
    contactId: entry.contact!.id,
    fullName: entry.contact!.fullName,
    title: entry.contact!.title,
    email: entry.contact!.email!,
    emailStatus: entry.contact!.emailStatus,
    linkedinUrl: entry.contact!.linkedinUrl,
  }));

  const counts = { find: 0, people: 0, ready: 0, sent: 0 };
  for (const entry of targets) counts[stageOf(entry)]++;
  const coreCount = targets.filter((entry) => entry.isCore).length;
  const now = new Date();
  const rounds: RoundData = {
    companies: targets.length,
    core: coreCount,
    toFind: counts.find + counts.people,
    people: targets.reduce((n, entry) => n + entry.people, 0),
    emails: targets.reduce((n, entry) => n + entry.emails, 0),
    ready: counts.ready,
    sent: counts.sent,
  };
  const step = sp.step === "1" ? 1 : sp.step === "2" ? 2 : sp.step === "3" ? 3 : null;
  const busy = batch?.status === "running";
  const filterOptions = {
    tiers: [
      ...TIERS.map((entry) => ({ id: entry.id, label: entry.label })),
      ...(targets.some((entry) => !entry.tier) ? [{ id: "none", label: t("Sans catégorie") }] : []),
    ],
    countries: uniq(targets.map((entry) => entry.country)),
    sectors: uniq(targets.map((entry) => entry.sector)),
    targets: uniq(targets.map((entry) => entry.target)),
    priorities: uniq(targets.map((entry) => entry.priority)),
  };

  const hunterBox = (
    <div className="text-right text-xs text-muted-foreground">
      <p className="tracking-wider uppercase">{t("Hunter ce mois")}</p>
      {hunter ? (
        <p className="mt-1">
          <span className="font-display text-2xl text-foreground tabular-nums">{hunter.left}</span> / {hunter.available}{" "}
          {t("crédits · {0} entreprise{1} Cœur", [coreCount, coreCount > 1 ? "s" : ""])}
        </p>
      ) : (
        <p className="mt-1">
          <Link href="/settings" className="underline underline-offset-2 hover:text-foreground">
            {t("Connecter Hunter")}
          </Link>
        </p>
      )}
    </div>
  );

  if (step === 1)
    return (
      <div>
        <PageHeader
          eyebrow={t("Prospection · Tour 1")}
          title={t("Trouver des entreprises")}
          description={t(
            "Choisis un secteur, un poste et un lieu de ton profil. Robin cherche des entreprises que tu n'as pas encore, tu coches celles qui te plaisent.",
          )}
        />
        <ProspectStepper step={1} d={rounds} />
        <DiscoverPanel
          options={{
            sectors: profile?.targetSectors ?? [],
            roles: profile?.targetRoles ?? [],
            places: profilePlaces(profile?.targetLocations ?? []),
          }}
        />
        <p className="mt-6 text-xs text-muted-foreground">
          {t("Tu as déjà une liste ?")}{" "}
          <Link href="/spontaneous?panel=import#outils" className="underline underline-offset-2 hover:text-foreground">
            {t("Importer un Excel")}
          </Link>{" "}
          {t("ou")}{" "}
          <Link href="/spontaneous?panel=paste#outils" className="underline underline-offset-2 hover:text-foreground">
            {t("coller une liste")}
          </Link>
          {", "}
          <Link href="/spontaneous?panel=add#outils" className="underline underline-offset-2 hover:text-foreground">
            {t("ajouter une entreprise à la main")}
          </Link>
          .
        </p>
      </div>
    );

  if (step === 2 || step === 3) {
    // Round 3 also holds the one follow-up for emails left without an answer.
    const followUps =
      step === 3
        ? await Promise.all([dueFollowUps(user.id), pendingFollowUps(user.id)]).then(([due, items]) => ({
            due: due.length,
            items,
          }))
        : { due: 0, items: [] };
    const stages = step === 2 ? ["find", "people"] : ["ready"];
    const inTour = targets.filter((entry) => stages.includes(stageOf(entry)));
    // The last search round (tour 1): proposed first, already ticked.
    const latest = targets
      .flatMap((entry) => entry.tags.filter((g) => g.startsWith("campaign:")))
      .sort()
      .at(-1);
    const lastIds = latest ? inTour.filter((entry) => entry.tags.includes(latest)).map((entry) => entry.id) : [];
    const scope = sp.scope === "all" || lastIds.length === 0 ? "all" : "last";
    const rows = shown.filter(
      (entry) => stages.includes(stageOf(entry)) && (scope === "all" || (latest && entry.tags.includes(latest))),
    );
    const when = latest
      ? new Intl.DateTimeFormat(dl, {
          timeZone: "Europe/Paris",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(`${latest.slice(9)}:00Z`))
      : "";
    const next =
      step === 2
        ? { href: "/spontaneous?step=3", label: t("Continuer : écrire ({0})", [counts.ready]) }
        : { href: "/applications?kind=spontaneous", label: t("Voir dans Suivi") };
    const scopeLink = (v: "last" | "all", label: string, n: number) => (
      <Link
        href={`/spontaneous?step=${step}${v === "all" ? "&scope=all" : ""}`}
        aria-current={scope === v ? "true" : undefined}
        className={
          scope === v
            ? "rounded-full bg-surface px-3.5 py-1.5 font-medium shadow-sm"
            : "rounded-full px-3.5 py-1.5 text-muted-foreground hover:text-foreground"
        }
      >
        {label} <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
      </Link>
    );
    return (
      <div>
        <PageHeader
          eyebrow={t("Prospection · Tour {0}", [step])}
          title={step === 2 ? t("Trouver les personnes et leurs emails") : t("Choisir à qui écrire")}
          description={
            step === 2
              ? t(
                  "Robin trouve recruteurs et associés sur LinkedIn, puis leur email : format de l'entreprise (repéré sur le web si besoin), Hunter seulement pour les Cœur.",
                )
              : t(
                  "Robin écrit un mail personnalisé avec ton CV et l'envoie au meilleur moment : du mardi au jeudi entre 8 h et 10 h, ou le vendredi à 16 h 30, à l'heure de l'entreprise. Chaque envoi arrive dans Suivi.",
                )
          }
          actions={step === 2 ? hunterBox : undefined}
        />
        <ProspectStepper step={step} d={rounds} />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label={t("Quelles entreprises")} className="inline-flex rounded-full bg-muted/70 p-1 text-sm">
            {lastIds.length > 0 && scopeLink("last", t("Dernière recherche · {0}", [when]), lastIds.length)}
            {scopeLink("all", t("Toute ma liste"), inTour.length)}
          </nav>
          <Link
            href={next.href}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background hover:bg-foreground/85"
          >
            {t(next.label)} <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <BatchPanel key={batch?.id ?? "none"} initial={batch} />
        <TargetFilters
          shown={rows.length}
          total={scope === "all" ? inTour.length : lastIds.length}
          options={filterOptions}
          fixedStage
        />
        {rows.length === 0 ? (
          <EmptyState title={step === 2 ? t("Rien à compléter ici") : t("Personne de prêt pour l'instant")}>
            {step === 2
              ? t("Ces entreprises ont déjà une personne avec un email. Passe au tour 3.")
              : t("Il faut d'abord une personne avec un email : c'est le tour 2.")}
          </EmptyState>
        ) : (
          <TargetTable
            key={`${step}-${scope}`}
            rows={rows}
            now={now}
            busy={busy}
            only={step === 2 ? ["contacts"] : ["schedule", "draft", "send"]}
            remember={`robin:tour${step}:${scope}`}
            preselect={scope === "last" ? lastIds : undefined}
          />
        )}
        {step === 3 && <FollowUpPanel due={followUps.due} items={followUps.items} />}
        {step === 3 && (
          <p className="mt-4 text-xs text-muted-foreground">
            {t("Tu préfères relire chaque mail avant l'envoi ?")}{" "}
            <Link href="/spontaneous?view=envoi#liste" className="underline underline-offset-2 hover:text-foreground">
              {t("Relire un par un")}
            </Link>
          </p>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={t("Prospection")}
        title={t("Écris avant qu'ils publient")}
        description={t(
          "Trois tours : des entreprises qui collent à ton profil, puis leurs recruteurs et associés (LinkedIn et email), puis un mail personnalisé avec ton CV. Clique sur un tour pour l'ouvrir.",
        )}
        actions={hunterBox}
      />

      <ProspectRounds d={rounds} />

      <div id="outils" className="scroll-mt-6" />
      <PanelToolbar
        initial={sp.panel === "import" || sp.panel === "add" || sp.panel === "paste" ? sp.panel : undefined}
        aside={<ExportLink type="all" />}
        panels={[
          {
            id: "add",
            label: t("Ajouter une entreprise"),
            icon: <Plus className="size-4" />,
            hint: t("Elle rejoint ta liste de cibles. Coche-la ensuite pour trouver le contact et écrire."),
            content: (
              <ActionForm action={addCompanyAction} submit={t("Ajouter")} pendingLabel={t("Ajout…")}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input name="name" placeholder={t("Nom")} aria-label={t("Nom")} required />
                  <Input name="website" placeholder={t("Site web (ex. mistral.ai)")} aria-label={t("Site web")} />
                </div>
              </ActionForm>
            ),
          },
          {
            id: "paste",
            label: t("Coller une liste"),
            icon: <ClipboardList className="size-4" />,
            hint: t(
              "Copie un classement, une liste boursière ou une base de start-ups, colle tout : Robin garde les noms d'entreprises, les suit, et le tour 2 te les propose.",
            ),
            content: (
              <ActionForm action={pasteCompaniesAction} submit={t("Ajouter la liste")} pendingLabel={t("Lecture…")}>
                <textarea
                  name="list"
                  required
                  rows={7}
                  placeholder={t("Une entreprise par ligne, ou un copier-coller brut d'une page.")}
                  aria-label={t("Liste d'entreprises")}
                  className="w-full rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-primary"
                />
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Select name="country" defaultValue="" aria-label={t("Pays")}>
                    <option value="">{t("Pays : non précisé")}</option>
                    {profileCountries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {t(c.label)}
                      </option>
                    ))}
                  </Select>
                  <Select name="sector" defaultValue="" aria-label={t("Secteur")}>
                    <option value="">{t("Secteur : non précisé")}</option>
                    {(profile?.targetSectors ?? []).map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </Select>
                </div>
              </ActionForm>
            ),
          },
          {
            id: "import",
            label: t("Importer"),
            icon: <Upload className="size-4" />,
            hint: t(
              "Excel ou CSV. Chaque onglet (émergentes, reconnues, très connues, tech et labs) devient une catégorie.",
            ),
            content: <ImportList />,
          },
        ]}
      />

      <BatchPanel key={batch?.id ?? "none"} initial={batch} />

      <div id="liste" className="scroll-mt-6" />
      <Tabs
        items={[
          {
            href: "/spontaneous",
            label: t("Toutes mes entreprises"),
            count: targets.length,
            active: view === "cibles",
          },
          {
            href: "/spontaneous?view=envoi",
            label: t("Relire un par un"),
            count: sendable.length,
            active: view === "envoi",
          },
        ]}
      />

      {view === "cibles" &&
        (targets.length === 0 ? (
          <EmptyState title={t("Aucune entreprise cible")}>
            {t("Commence par le tour 1 : Robin cherche des entreprises d'après ton profil.")}
          </EmptyState>
        ) : (
          <>
            <TargetFilters shown={shown.length} total={targets.length} options={filterOptions} />
            {shown.length === 0 ? (
              <EmptyState title={t("Aucune entreprise avec ces filtres")} />
            ) : (
              <TargetTable rows={shown} now={now} busy={busy} />
            )}
          </>
        ))}

      {view === "envoi" && (
        <>
          <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
            {t("Pour relire et retoucher chaque mail avant qu'il parte. Pour aller vite, passe plutôt par le tour 3.")}
          </p>
          <OutreachQueue items={sendable} />
        </>
      )}
    </div>
  );
}
