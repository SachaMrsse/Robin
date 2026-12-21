import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { anthropicProvider } from "@/lib/ai/providers/anthropic";
import { claudeCliEnabled, runClaudeCli } from "@/lib/ai/providers/claude-cli";
import { connectionFrom, EMAIL_PRESETS, verifyEmail } from "@/lib/email/imap";
import { googleConfigured, googleRedirectUri, verifyGoogle } from "@/lib/email/google";
import {
  microsoftConfigError,
  microsoftConfigured,
  microsoftRedirectUri,
  verifyMicrosoft,
} from "@/lib/email/microsoft";
import { geminiProvider, openaiProvider } from "@/lib/ai/providers/openai";
import { HunterError, hunterAccount } from "@/lib/contacts/hunter";
import { exaProvider } from "@/lib/search/providers/exa";
import { networkError } from "./http";
import type { ResolvedCredential, VerifyResult } from "./types";

export type IntegrationId =
  "claude-cli" | "anthropic" | "openai" | "gemini" | "exa" | "hunter" | "gmail" | "outlook" | "email";

interface ConfigField {
  key: string;
  label: string;
  placeholder: string;
  envVar: string;
  defaultValue?: string;
  type?: "text" | "email" | "number";
}

export interface IntegrationDefinition {
  id: IntegrationId;
  name: string;
  category: "IA" | "Recherche" | "Contacts" | "Email";
  /** Shown only to the instance owner when the server enables it (e.g. local Claude CLI). */
  ownerOnly?: boolean;
  /** False for integrations configured without a secret (e.g. the local Claude CLI). */
  requiresSecret: boolean;
  description: string;
  capabilities: string[];
  secretLabel: string;
  secretPlaceholder: string;
  envSecret: string;
  fields: ConfigField[];
  setup: string[];
  costNote?: string;
  /** Connected through an OAuth redirect instead of a pasted key. */
  oauth?: { provider: "Google" | "Microsoft"; start: string; ready: () => boolean | Promise<boolean> };
  /** False when the integration is planned but not usable yet. */
  available: boolean;
  availableInPhase?: number;
  verify?: (cred: ResolvedCredential) => Promise<VerifyResult>;
}

function errorStatus(err: unknown): number | undefined {
  if (err instanceof Anthropic.APIError) return err.status;
  return (err as { status?: number }).status;
}

export const INTEGRATIONS: IntegrationDefinition[] = [
  {
    id: "claude-cli",
    name: "Claude (abonnement)",
    category: "IA",
    requiresSecret: false,
    ownerOnly: true,
    description:
      "Utilise ton abonnement Claude via Claude Code installé sur cette machine, au lieu d'une clé API facturée à l'usage.",
    capabilities: ["Rédaction", "Analyse", "Sans clé API"],
    secretLabel: "",
    secretPlaceholder: "",
    envSecret: "",
    fields: [
      { key: "model", label: "Modèle (optionnel)", placeholder: "opus, sonnet ou haiku", envVar: "CLAUDE_CLI_MODEL" },
    ],
    setup: [
      "Installe Claude Code et connecte-toi avec ton compte Claude : claude puis /login.",
      "Ajoute CLAUDE_CLI_ENABLED=true dans .env.local, puis relance Robin.",
      "Fonctionne seulement si Robin tourne sur la même machine (pas dans Docker).",
    ],
    costNote:
      "Consomme les limites d'usage de ton abonnement Claude. Le CLI est lancé sans aucun outil : il ne peut ni lire tes fichiers ni exécuter de commandes.",
    available: true,
    async verify(cred) {
      if (!cred.ownerAccess) {
        return { status: "connection_error", message: "Réservé au propriétaire de l'instance." };
      }
      if (!claudeCliEnabled()) {
        return {
          status: "connection_error",
          message: "Désactivé côté serveur. Ajoute CLAUDE_CLI_ENABLED=true dans .env.local et relance.",
        };
      }
      try {
        const text = await runClaudeCli(
          {
            messages: [{ role: "user", content: "Réponds uniquement par le mot OK." }],
            model: cred.config.model || "haiku",
          },
          90_000,
        );
        return { status: "connected", message: `Claude CLI répond (${text.trim().slice(0, 20)}).` };
      } catch (err) {
        return networkError(err, "Claude CLI");
      }
    },
  },
  {
    id: "anthropic",
    name: "Anthropic (Claude)",
    category: "IA",
    requiresSecret: true,
    description: "Raisonnement, analyse de CV et rédaction des emails.",
    capabilities: ["Rédaction", "Analyse", "Outils", "Vision"],
    secretLabel: "Clé API",
    secretPlaceholder: "sk-ant-...",
    envSecret: "ANTHROPIC_API_KEY",
    fields: [],
    setup: [
      "Crée une clé sur console.anthropic.com > API Keys.",
      "Colle-la ici. Elle est chiffrée avant d'être enregistrée.",
    ],
    costNote: "Facturé à l'usage par Anthropic sur ton compte.",
    available: true,
    async verify(cred) {
      try {
        const models = await anthropicProvider.listModels(cred.secret!);
        return {
          status: "connected",
          message: `Clé valide. ${models.length} modèles disponibles.`,
          details: { models: models.slice(0, 6).map((m) => m.id) },
        };
      } catch (err) {
        const s = errorStatus(err);
        if (s === 401 || s === 403) return { status: "invalid_credentials", message: "Anthropic a refusé la clé." };
        return networkError(err, "Anthropic");
      }
    },
  },
  {
    id: "openai",
    name: "OpenAI",
    category: "IA",
    requiresSecret: true,
    description: "Fournisseur IA alternatif. Optionnel.",
    capabilities: ["Rédaction", "Analyse", "Outils"],
    secretLabel: "Clé API",
    secretPlaceholder: "sk-...",
    envSecret: "OPENAI_API_KEY",
    fields: [],
    setup: ["Crée une clé sur platform.openai.com > API keys."],
    costNote: "Facturé à l'usage par OpenAI sur ton compte.",
    available: true,
    async verify(cred) {
      try {
        const models = await openaiProvider.listModels(cred.secret!);
        return { status: "connected", message: `Clé valide. ${models.length} modèles visibles.` };
      } catch (err) {
        const s = errorStatus(err);
        if (s === 401 || s === 403) return { status: "invalid_credentials", message: "OpenAI a refusé la clé." };
        return networkError(err, "OpenAI");
      }
    },
  },
  {
    id: "gemini",
    name: "Google Gemini",
    category: "IA",
    requiresSecret: true,
    description: "Fournisseur IA alternatif, via l'API Gemini de Google.",
    capabilities: ["Rédaction", "Analyse"],
    secretLabel: "Clé API",
    secretPlaceholder: "AIza...",
    envSecret: "GEMINI_API_KEY",
    fields: [{ key: "model", label: "Modèle (optionnel)", placeholder: "gemini-3.8-flash", envVar: "GEMINI_MODEL" }],
    setup: ["Crée une clé sur aistudio.google.com > Get API key."],
    costNote: "Gratuit dans certaines limites, puis facturé à l'usage par Google sur ton compte.",
    available: true,
    async verify(cred) {
      try {
        const models = await geminiProvider.listModels(cred.secret!);
        return { status: "connected", message: `Clé valide. ${models.length} modèles visibles.` };
      } catch (err) {
        const s = errorStatus(err);
        if (s === 400 || s === 401 || s === 403)
          return { status: "invalid_credentials", message: "Google a refusé la clé." };
        return networkError(err, "Gemini");
      }
    },
  },
  {
    id: "exa",
    name: "Exa",
    category: "Recherche",
    requiresSecret: true,
    description: "Recherche d'entreprises, de personnes, de pages carrières et d'actualités.",
    capabilities: ["Entreprises", "Personnes", "Actualités", "Extraction de contenu"],
    secretLabel: "Clé API",
    secretPlaceholder: "exa_...",
    envSecret: "EXA_API_KEY",
    fields: [],
    setup: ["Crée une clé sur dashboard.exa.ai > API Keys."],
    costNote: "Le test de connexion lance 1 vraie recherche (1 résultat), donc consomme un peu de crédit.",
    available: true,
    async verify(cred) {
      try {
        await exaProvider.search(cred.secret!, { query: "AI startup Paris", numResults: 1 });
        return { status: "connected", message: "Clé valide. Recherche de test réussie." };
      } catch (err) {
        const s = errorStatus(err);
        if (s === 401 || s === 403) return { status: "invalid_credentials", message: "Exa a refusé la clé." };
        return networkError(err, "Exa");
      }
    },
  },
  {
    id: "hunter",
    name: "Hunter",
    category: "Contacts",
    requiresSecret: true,
    description:
      "Trouve les emails professionnels publics des recruteurs, RH et fondateurs d'une entreprise, avec leur source et un score de confiance.",
    capabilities: ["Recherche par domaine", "Vérification d'email", "Sources publiques"],
    secretLabel: "Clé API",
    secretPlaceholder: "Clé API Hunter",
    envSecret: "HUNTER_API_KEY",
    fields: [],
    setup: ["Crée un compte sur hunter.io, puis copie ta clé depuis hunter.io/api-keys."],
    costNote:
      "Le test de connexion est gratuit. Une recherche par entreprise coûte 1 crédit, une vérification 0,5 crédit (offre gratuite limitée chaque mois).",
    available: true,
    async verify(cred) {
      try {
        const a = await hunterAccount(cred.secret!);
        const s = a.requests.searches;
        const v = a.requests.verifications;
        return {
          status: "connected",
          message: `Clé valide (offre ${a.plan_name}). Recherches : ${s.available - s.used} restantes, vérifications : ${v.available - v.used}.`,
        };
      } catch (err) {
        if (err instanceof HunterError && err.status === 401) {
          return { status: "invalid_credentials", message: err.message };
        }
        return networkError(err, "Hunter");
      }
    },
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "Email",
    requiresSecret: true,
    oauth: { provider: "Google", start: "/api/oauth/google/start", ready: googleConfigured },
    description:
      "Ta boîte Gmail, connectée par Google en un clic : pas de mot de passe d'application. Robin prépare des brouillons, envoie seulement les mails sur lesquels tu cliques « Envoyer », et te montre les réponses de tes contacts.",
    capabilities: ["Brouillons", "Envoi un par un", "Pièces jointes", "Copie cachée"],
    secretLabel: "",
    secretPlaceholder: "",
    envSecret: "",
    fields: [{ key: "user", label: "Adresse", placeholder: "", envVar: "GMAIL_USER" }],
    setup: [
      "Clique sur « Se connecter avec Google », choisis ton compte et accepte les deux accès : « Gérer les brouillons et envoyer des e-mails » et « Consulter vos e-mails » (Robin n'affiche que les mails de tes contacts).",
      "Google peut afficher « Application non validée » : c'est ta propre app, clique sur Continuer.",
    ],
    costNote: "Gratuit. Tu peux retirer l'accès à tout moment sur myaccount.google.com/permissions.",
    available: true,
    async verify(cred) {
      if (!(await googleConfigured())) {
        return {
          status: "connection_error",
          message: `Connexion Google pas encore configurée : suis les étapes ci-dessous. URL de redirection à déclarer : ${googleRedirectUri()}`,
        };
      }
      return verifyGoogle(cred.secret!);
    },
  },
  {
    id: "outlook",
    name: "Outlook / Microsoft 365",
    category: "Email",
    requiresSecret: true,
    oauth: { provider: "Microsoft", start: "/api/oauth/microsoft/start", ready: microsoftConfigured },
    description:
      "Ta boîte Microsoft 365 (école, entreprise), connectée par Microsoft. Robin lit ta boîte de réception, crée des brouillons et envoie seulement quand tu cliques sur Envoyer.",
    capabilities: ["Boîte de réception", "Envoi", "Brouillons", "Pièces jointes"],
    secretLabel: "",
    secretPlaceholder: "",
    envSecret: "",
    fields: [{ key: "user", label: "Adresse", placeholder: "", envVar: "OUTLOOK_USER" }],
    setup: [
      "Clique sur « Se connecter avec Microsoft » et accepte : lire ton profil, lire et écrire tes mails, envoyer en ton nom.",
      "Certaines écoles bloquent les applications externes : dans ce cas, utilise Gmail (ou MICROSOFT_TENANT_ID=common dans .env.local pour une adresse Outlook personnelle).",
    ],
    costNote:
      "Gratuit. Tu peux retirer l'accès à tout moment sur myapplications.microsoft.com (compte d'école ou d'entreprise).",
    available: true,
    async verify(cred) {
      if (!microsoftConfigured()) {
        return {
          status: "connection_error",
          message: `Connexion Microsoft non configurée sur ce serveur. ${microsoftConfigError()} URL de redirection à déclarer : ${microsoftRedirectUri()}`,
        };
      }
      return verifyMicrosoft(cred.secret!);
    },
  },
  {
    id: "email",
    name: "Autre boîte (avancé)",
    category: "Email",
    requiresSecret: true,
    description:
      "Ta boîte mail pour préparer des brouillons de candidature et repérer les réponses. Robin n'envoie jamais rien.",
    capabilities: ["Brouillons", "Pièces jointes", "Détection des réponses"],
    secretLabel: "Mot de passe d'application",
    secretPlaceholder: "16 caractères, pas ton mot de passe habituel",
    envSecret: "EMAIL_APP_PASSWORD",
    fields: [
      { key: "user", label: "Adresse email", placeholder: "prenom.nom@gmail.com", envVar: "EMAIL_USER", type: "email" },
      {
        key: "host",
        label: "Serveur IMAP",
        placeholder: "imap.gmail.com",
        envVar: "EMAIL_IMAP_HOST",
        defaultValue: "imap.gmail.com",
      },
      {
        key: "port",
        label: "Port",
        placeholder: "993",
        envVar: "EMAIL_IMAP_PORT",
        defaultValue: "993",
        type: "number",
      },
    ],
    setup: [
      EMAIL_PRESETS.gmail.help,
      "Le serveur est déduit de ton adresse (Gmail, iCloud). Change-le seulement pour un autre fournisseur (Fastmail, OVH, Infomaniak…).",
      EMAIL_PRESETS.icloud.help,
      EMAIL_PRESETS.outlook.help,
    ],
    costNote: "Le mot de passe d'application est chiffré et révocable à tout moment depuis ton compte mail.",
    available: true,
    async verify(cred) {
      if (!cred.config.user) return { status: "connection_error", message: "Renseigne ton adresse email." };
      return verifyEmail(connectionFrom(cred.config, cred.secret!));
    },
  },
];

export function getIntegration(id: string) {
  return INTEGRATIONS.find((i) => i.id === id);
}

/** True when the integration has what it needs to be tested or used. */
export function hasCredentials(def: IntegrationDefinition, cred: ResolvedCredential, isOwner: boolean): boolean {
  // The local Claude CLI runs on the operator's subscription: owner only.
  if (!def.requiresSecret) return def.id === "claude-cli" ? claudeCliEnabled() && isOwner : true;
  return Boolean(cred.secret);
}
