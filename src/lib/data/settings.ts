import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { DEFAULT_SETTINGS, type OutreachSettings } from "@/lib/outreach/template";
import { isPeopleTarget, type PeopleTarget } from "@/lib/outreach/lookup-plan";

export const WIDGETS = [
  { id: "stats", label: "Statistiques principales" },
  { id: "works", label: "Ce qui marche" },
  { id: "flow", label: "Flux des candidatures (Sankey)" },
  { id: "todo", label: "Candidatures à finaliser" },
  { id: "recent", label: "Activité récente" },
] as const;

export async function getHiddenWidgets(userId: string): Promise<string[]> {
  const rows = await db
    .select({ hidden: schema.userSettings.hiddenWidgets })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))
    .limit(1);
  return rows[0]?.hidden ?? [];
}

export async function setHiddenWidgets(userId: string, hidden: string[]) {
  await db
    .insert(schema.userSettings)
    .values({ userId, hiddenWidgets: hidden })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { hiddenWidgets: hidden } });
}

const AI_CHOICES = ["auto", "claude-cli", "anthropic", "openai", "gemini"] as const;
export type AIPreference = (typeof AI_CHOICES)[number];

export async function getAIPreference(userId: string): Promise<AIPreference> {
  const rows = await db
    .select({ prefs: schema.userSettings.preferences })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))
    .limit(1);
  const value = (rows[0]?.prefs as { aiProvider?: string } | undefined)?.aiProvider;
  return AI_CHOICES.includes(value as AIPreference) ? (value as AIPreference) : "auto";
}

export async function setAIPreference(userId: string, value: string) {
  if (!AI_CHOICES.includes(value as AIPreference)) throw new Error("Invalid AI provider");
  const current = await db
    .select({ prefs: schema.userSettings.preferences })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))
    .limit(1);
  const preferences = { ...((current[0]?.prefs as object) ?? {}), aiProvider: value };
  await db
    .insert(schema.userSettings)
    .values({ userId, preferences })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { preferences } });
}

async function readPreferences(userId: string): Promise<Record<string, unknown>> {
  const rows = await db
    .select({ prefs: schema.userSettings.preferences })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId))
    .limit(1);
  return (rows[0]?.prefs as Record<string, unknown>) ?? {};
}

/** The outreach email template (message, signature, hidden copy), with defaults for what is not set. */
export async function getOutreachSettings(userId: string): Promise<OutreachSettings> {
  const saved = ((await readPreferences(userId)).outreach ?? {}) as Partial<OutreachSettings>;
  return {
    fr: { ...DEFAULT_SETTINGS.fr, ...saved.fr },
    en: { ...DEFAULT_SETTINGS.en, ...saved.en },
    bcc: saved.bcc ?? DEFAULT_SETTINGS.bcc,
  };
}

export async function setOutreachSettings(userId: string, outreach: OutreachSettings) {
  const preferences = { ...(await readPreferences(userId)), outreach };
  await db
    .insert(schema.userSettings)
    .values({ userId, preferences })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { preferences } });
}

/** Who Robin looks for on LinkedIn (talent acquisition, partners, or both). */
export async function getPeopleTargets(userId: string): Promise<PeopleTarget[]> {
  const saved = (await readPreferences(userId)).peopleTargets;
  const valid = Array.isArray(saved) ? saved.filter(isPeopleTarget) : [];
  return valid.length ? valid : ["talent", "partners"];
}

export async function setPeopleTargets(userId: string, targets: PeopleTarget[]) {
  const preferences = { ...(await readPreferences(userId)), peopleTargets: targets };
  await db
    .insert(schema.userSettings)
    .values({ userId, preferences })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { preferences } });
}

/** Whether a guessed address is checked with Hunter right before an email leaves (on by default). */
export async function getVerifyGuessed(userId: string): Promise<boolean> {
  return (await readPreferences(userId)).verifyGuessed !== false;
}

export async function setVerifyGuessed(userId: string, on: boolean) {
  const preferences = { ...(await readPreferences(userId)), verifyGuessed: on };
  await db
    .insert(schema.userSettings)
    .values({ userId, preferences })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { preferences } });
}

/** Name of the calendar (in the Mac's Calendar app) that receives follow-ups and calls. */
export async function getCalendarName(userId: string): Promise<string> {
  const saved = (await readPreferences(userId)).calendarName;
  return typeof saved === "string" && saved.trim() ? saved.trim() : "Robin";
}

export async function setCalendarName(userId: string, name: string) {
  const preferences = { ...(await readPreferences(userId)), calendarName: name.trim() || "Robin" };
  await db
    .insert(schema.userSettings)
    .values({ userId, preferences })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { preferences } });
}
