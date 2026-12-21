import type { Translate } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { googleRedirectUri } from "@/lib/email/google";
import { microsoftRedirectUri } from "@/lib/email/microsoft";
import Link from "next/link";
import { IntegrationCard } from "@/components/settings/integration-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { claudeCliEnabled } from "@/lib/ai/providers/claude-cli";
import { resolveAI } from "@/lib/ai/resolve";
import { getOwnerId } from "@/lib/auth/owner";
import { requireUser } from "@/lib/auth/session";
import { getAIPreference } from "@/lib/data/settings";
import { getIntegrationView, type IntegrationView } from "@/lib/integrations/credentials";
import { INTEGRATIONS, type IntegrationDefinition, type IntegrationId } from "@/lib/integrations/registry";
import { cn } from "@/lib/utils";
import { setAIPreferenceAction } from "./actions";

// One row per need. Inside a row, the user picks one provider.
const GROUPS: { title: string; need: string; ids: IntegrationId[] }[] = [
  {
    title: "Intelligence artificielle",
    need: "Rédige tes CV, lettres et emails.",
    ids: ["claude-cli", "anthropic", "openai", "gemini"],
  },
  { title: "Recherche web", need: "Trouve des entreprises, des offres et lit leurs sites.", ids: ["exa"] },
  { title: "Emails professionnels", need: "Trouve et vérifie l'email des recruteurs et dirigeants.", ids: ["hunter"] },
  {
    title: "Boîte mail",
    need: "Reçoit les brouillons prêts à envoyer, avec ton CV.",
    ids: ["gmail", "outlook", "email"],
  },
];

// What each option asks for, in plain words, shown on its tile.
const NEEDS: Record<string, string> = {
  "claude-cli": "Ton abonnement Claude",
  anthropic: "Une clé API",
  openai: "Une clé API",
  gemini: "Une clé API",
  exa: "Une clé API",
  hunter: "Une clé API",
  gmail: "ID client + secret Google",
  outlook: "Une app Microsoft",
  email: "Mot de passe d'application",
};

// What the person should do next, in plain words, for a need.
function nextStep(
  title: string,
  items: { def: IntegrationDefinition; view: IntegrationView }[],
  OAUTH_READY: Record<string, boolean>,
  t: Translate,
): { done: boolean; text: string } {
  const on = items.find((x) => x.view.status === "connected");
  if (on) {
    const text =
      on.def.id === "claude-cli"
        ? t("{0} connecté via ton abonnement, sans clé API.", [on.def.name])
        : t("{0} connecté.", [on.def.name]);
    return { done: true, text };
  }
  const refused = items.find((x) => x.view.status === "invalid_credentials");
  if (refused?.def.id === "email")
    return {
      done: false,
      text: t(
        "L'ancienne connexion par mot de passe est refusée. Plus simple : choisis Gmail ci-dessous et suis les 4 étapes.",
      ),
    };
  if (refused) return { done: false, text: t("{0} : clé refusée, vérifie-la.", [refused.def.name]) };
  const hints: Record<string, string> = {
    "Intelligence artificielle": "Colle une clé Anthropic, OpenAI ou Gemini.",
    "Recherche web": "Colle ta clé Exa (exa.ai).",
    "Emails professionnels": "Colle ta clé Hunter (hunter.io/api-keys).",
    "Boîte mail": items.some((x) => x.def.oauth && OAUTH_READY[x.def.id])
      ? "Connecte Gmail ou Outlook en un clic."
      : "Gmail en un clic demande une app Google (étapes ci-dessous), sinon un mot de passe d'application.",
  };
  return { done: false, text: t(hints[title] ?? "À connecter.") };
}

const DOT: Record<string, string> = {
  connected: "bg-success",
  not_configured: "bg-neutral/50",
  requires_authorization: "bg-warning",
  connection_error: "bg-danger",
  invalid_credentials: "bg-danger",
};

const OAUTH_ERRORS: Record<string, string> = {
  config: "La connexion n'est pas encore activée sur ce serveur : voir les étapes ci-dessous.",
  state: "La connexion a expiré, recommence.",
  scope: "Coche l'accès « Gérer les brouillons et envoyer » sur l'écran Google, sinon Robin ne peut rien préparer.",
  access_denied:
    "Accès refusé par Google. Si tu n'as rien refusé toi-même : ajoute ton adresse Gmail dans Google Cloud > Google Auth Platform > Audience > Utilisateurs test, puis réessaie.",
  redirect_uri_mismatch:
    "Google ne connaît pas l'adresse de retour de Robin. Dans Google Cloud > Clients > ton client (type Application Web), ajoute dans « URI de redirection autorisés » (pas « Origines JavaScript ») : {uri}, clique Enregistrer, attends 5 minutes puis réessaie.",
  invalid_client:
    "Google ne reconnaît pas cet ID client : vérifie-le à l'étape 4 (il finit par .apps.googleusercontent.com).",
};

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; err?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const { p: picked, err } = await searchParams;
  const cliVisible = claudeCliEnabled() && (await getOwnerId()) === user.id;
  const defs = INTEGRATIONS.filter((d) => !d.ownerOnly || cliVisible);
  const [views, aiPreference, ai] = await Promise.all([
    Promise.all(defs.map((d) => getIntegrationView(user.id, d))),
    getAIPreference(user.id),
    resolveAI(user.id),
  ]);
  // Whether each OAuth app (Google, Microsoft) is set up on this Robin.
  const OAUTH_READY: Record<string, boolean> = Object.fromEntries(
    await Promise.all(defs.filter((d) => d.oauth).map(async (d) => [d.id, await d.oauth!.ready()] as const)),
  );
  const isOwner = (await getOwnerId()) === user.id;
  const byId = new Map<string, { def: IntegrationDefinition; view: IntegrationView }>(
    defs.map((d, i) => [d.id, { def: d, view: views[i] }]),
  );

  return (
    <div className="max-w-4xl space-y-4">
      <p className="text-xs text-muted-foreground">
        {t(
          "🔒 Tes clés sont chiffrées dans ta base, sur ton ordinateur : jamais dans le code ni sur GitHub. Une clé enregistrée n'est plus affichée, seulement ses 4 derniers caractères.",
        )}
      </p>
      {err && (
        <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">
          {(OAUTH_ERRORS[err] ? t(OAUTH_ERRORS[err]) : t("Connexion impossible : {0}", [err])).replace(
            "{uri}",
            googleRedirectUri(),
          )}
        </p>
      )}
      <Card className="p-5">
        <p className="eyebrow">{t("Où tu en es")}</p>
        <ol className="mt-3 divide-y divide-border">
          {GROUPS.map((g, i) => {
            const items = g.ids.map((id) => byId.get(id)).filter((x) => x !== undefined);
            if (items.length === 0) return null;
            const step = nextStep(g.title, items, OAUTH_READY, t);
            return (
              <li key={g.title} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2.5 text-sm">
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full text-[11px]",
                    step.done ? "bg-success text-white" : "border border-border text-muted-foreground",
                  )}
                >
                  {step.done ? "✓" : i + 1}
                </span>
                <span className="font-medium sm:w-44 sm:shrink-0">{t(g.title)}</span>
                <span
                  className={cn(
                    "min-w-0 basis-full pl-9 sm:basis-0 sm:flex-1 sm:pl-0",
                    step.done ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {step.text}
                </span>
              </li>
            );
          })}
        </ol>
      </Card>
      {GROUPS.map((g) => {
        const items = g.ids.map((id) => byId.get(id)).filter((x) => x !== undefined);
        if (items.length === 0) return null;
        const selected =
          items.find((x) => x.def.id === picked) ??
          (picked ? undefined : items.find((x) => x.view.status === "connected")) ??
          // Nothing connected for the mailbox: Gmail is the easy way, open it.
          (picked ? undefined : items.find((x) => x.def.id === "gmail")) ??
          (picked ? undefined : items.length === 1 ? items[0] : undefined);
        const isAI = g.ids.includes("anthropic");
        // Mailbox: Gmail first. Outlook and IMAP are there for people without Gmail, one click away.
        const isMail = g.ids.includes("gmail");
        const altOpen =
          isMail && items.some((x) => x.def.id !== "gmail" && (x.def.id === picked || x.view.status === "connected"));
        const tiles = isMail && !altOpen ? items.filter((x) => x.def.id === "gmail") : items;
        return (
          <Card key={g.title} className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-medium">{t(g.title)}</h2>
              <p className="text-xs text-muted-foreground">{t(g.need)}</p>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {tiles.map(({ def, view }) => {
                const active = selected?.def.id === def.id;
                const inUse = isAI && ai?.provider.id === def.id;
                return (
                  <Link
                    key={def.id}
                    href={`/settings?p=${def.id}`}
                    scroll={false}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "rounded-md border px-3 py-2.5 text-left transition-colors",
                      active ? "border-foreground/60 bg-muted/50" : "border-border hover:border-foreground/30",
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <span className={cn("size-2 rounded-full", DOT[view.status])} />
                      {t(def.name)}
                      {def.id === "gmail" && view.status !== "connected" && (
                        <span className="ml-auto rounded-full bg-primary/12 px-1.5 py-px text-[10px] font-medium text-primary">
                          {t("Conseillé")}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {inUse
                        ? t("Utilisée par Robin")
                        : view.status === "connected"
                          ? t("Connecté")
                          : view.status === "invalid_credentials"
                            ? t("Refusé, à refaire")
                            : def.oauth && !OAUTH_READY[def.id]
                              ? t("À configurer")
                              : t("Non connecté")}
                    </span>
                    {view.status !== "connected" && NEEDS[def.id] && (
                      <span className="mt-1 block text-[11px] text-muted-foreground/80">
                        {t("Il faut : {0}", [t(NEEDS[def.id])])}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
            {isMail && !altOpen && (
              <Link
                href="/settings?p=outlook"
                scroll={false}
                className="mt-3 inline-block text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                {t("Pas de Gmail ? Outlook ou une autre boîte")}
              </Link>
            )}
            {isAI && (
              <form
                action={setAIPreferenceAction}
                className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
              >
                <label htmlFor="aiProvider">{t("IA à utiliser :")}</label>
                <select
                  id="aiProvider"
                  name="aiProvider"
                  defaultValue={
                    items.some((x) => x.def.id === aiPreference && x.view.status === "connected")
                      ? aiPreference
                      : "auto"
                  }
                  className="ui-select appearance-none pr-7 h-7 rounded-md border border-border bg-surface pl-2.5 text-xs text-foreground"
                >
                  <option value="auto">{t("Automatique (la première connectée)")}</option>
                  {items
                    .filter(({ view }) => view.status === "connected")
                    .map(({ def }) => (
                      <option key={def.id} value={def.id}>
                        {t(def.name)}
                      </option>
                    ))}
                </select>
                <Button type="submit" size="sm" variant="ghost" className="h-7">
                  {t("Enregistrer")}
                </Button>
              </form>
            )}
            {selected && (
              <div className="mt-2 border-t border-border">
                <IntegrationCard
                  id={selected.def.id}
                  name={selected.def.name}
                  category={selected.def.category}
                  description={t(selected.def.description)}
                  capabilities={selected.def.capabilities.map((c) => t(c))}
                  requiresSecret={selected.def.requiresSecret}
                  secretLabel={selected.def.secretLabel && t(selected.def.secretLabel)}
                  secretPlaceholder={selected.def.secretPlaceholder && t(selected.def.secretPlaceholder)}
                  fields={
                    selected.def.oauth
                      ? []
                      : selected.def.fields.map(({ key, label, placeholder, type }) => ({
                          key,
                          label: t(label),
                          placeholder: t(placeholder),
                          type,
                        }))
                  }
                  setup={selected.def.setup.map((s) => t(s))}
                  costNote={selected.def.costNote && t(selected.def.costNote)}
                  available={selected.def.available}
                  availableInPhase={selected.def.availableInPhase}
                  oauth={
                    selected.def.oauth && {
                      provider: selected.def.oauth.provider,
                      start: selected.def.oauth.start,
                      ready: OAUTH_READY[selected.def.id] ?? false,
                      redirect: selected.def.id === "gmail" ? googleRedirectUri() : microsoftRedirectUri(),
                      canConfigure: isOwner,
                    }
                  }
                  view={selected.view}
                />
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
