import { getT } from "@/lib/i18n/server";
import "server-only";
import { and, count, eq, inArray } from "drizzle-orm";
import { resolveAI } from "@/lib/ai/resolve";
import { db, schema } from "@/lib/db";

export interface OnboardingStep {
  id: string;
  label: string;
  hint: string;
  href: string;
  done: boolean;
  optional?: boolean;
}

export async function getOnboarding(userId: string): Promise<OnboardingStep[]> {
  const t = await getT();
  const [profile] = await db
    .select({ headline: schema.profiles.headline, roles: schema.profiles.targetRoles })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, userId));
  const connected = await db
    .select({ provider: schema.integrationCredentials.provider })
    .from(schema.integrationCredentials)
    .where(
      and(
        eq(schema.integrationCredentials.userId, userId),
        eq(schema.integrationCredentials.status, "connected"),
        inArray(schema.integrationCredentials.provider, [
          "claude-cli",
          "anthropic",
          "openai",
          "gemini",
          "gmail",
          "outlook",
          "email",
          "exa",
          "hunter",
        ]),
      ),
    );
  const [{ n: contacts }] = await db
    .select({ n: count() })
    .from(schema.contacts)
    .where(and(eq(schema.contacts.userId, userId), eq(schema.contacts.isDemo, false)));
  const has = (p: string) => connected.some((c) => c.provider === p);
  const [{ n: cvs }] = await db.select({ n: count() }).from(schema.resumes).where(eq(schema.resumes.userId, userId));
  const ai = await resolveAI(userId);

  return [
    {
      id: "profile",
      label: t("Décris ce que tu cherches"),
      hint: t("Titre et postes visés : la base de toutes les recherches."),
      href: "/profile",
      done: Boolean(profile?.headline && profile.roles.length),
    },
    {
      id: "ai",
      label: t("Connecte une IA"),
      hint: t("Pour personnaliser les emails : une clé API Claude ou OpenAI."),
      href: "/settings",
      done: ai !== null,
    },
    {
      id: "cv",
      label: t("Ajoute ton CV"),
      hint: t("Joint aux brouillons et lu par l'IA, qui n'invente rien d'autre."),
      href: "/profile#cv",
      done: cvs > 0,
    },
    {
      id: "contacts",
      label: t("Importe tes contacts"),
      hint: t("Ton Excel existant, pour ne jamais rechercher deux fois."),
      href: "/contacts?import=1",
      done: contacts > 0,
    },
    {
      id: "email",
      label: t("Connecte ta boîte mail"),
      hint: t("Pour préparer les brouillons de candidature."),
      href: "/settings?p=gmail",
      done: has("gmail") || has("email") || has("outlook"),
    },
    {
      id: "exa",
      label: t("Connecte {0}", ["Exa"]),
      hint: t("Pour découvrir des entreprises et des offres."),
      href: "/settings",
      done: has("exa"),
      optional: true,
    },
    {
      id: "hunter",
      label: t("Connecte {0}", ["Hunter"]),
      hint: t("Pour trouver les emails des recruteurs."),
      href: "/settings",
      done: has("hunter"),
      optional: true,
    },
  ];
}
