"use server";

import { cookies } from "next/headers";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getOwnerId } from "@/lib/auth/owner";
import { requireUser } from "@/lib/auth/session";
import { GOOGLE_CLIENT_PROVIDER } from "@/lib/email/google";
import { addResume, deleteResume } from "@/lib/data/resumes";
import {
  setAIPreference,
  setCalendarName,
  setVerifyGuessed,
  setHiddenWidgets,
  setOutreachSettings,
  setPeopleTargets,
  WIDGETS,
} from "@/lib/data/settings";
import { isPeopleTarget } from "@/lib/outreach/lookup-plan";
import { mailboxAddress, saveDraft } from "@/lib/email/mailbox";
import { deleteCredential, saveCredential, verifyIntegration } from "@/lib/integrations/credentials";
import { getIntegration } from "@/lib/integrations/registry";

export interface ActionResult {
  ok: boolean;
  message: string;
}

const secretSchema = z.string().trim().max(1000);
const urlSchema = z.url({ protocol: /^https?$/ });

export async function saveIntegrationAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const def = getIntegration(String(form.get("provider")));
  if (!def?.available) return { ok: false, message: t("Intégration inconnue ou indisponible.") };
  // On a shared instance, only the owner may configure what points the server at a host of their choice.
  if (def.ownerOnly && user.id !== (await getOwnerId())) {
    return { ok: false, message: t("Réservé au propriétaire de ce Robin.") };
  }

  const secret = secretSchema.safeParse(form.get("secret") ?? "");
  if (!secret.success) return { ok: false, message: t("Clé invalide.") };

  const config: Record<string, string> = {};
  for (const f of def.fields) {
    const raw = String(form.get(f.key) ?? "").trim();
    if (raw && f.key.toLowerCase().endsWith("url") && !urlSchema.safeParse(raw).success) {
      return { ok: false, message: t("{0} : URL invalide (http:// ou https://).", [f.label]) };
    }
    if (raw && f.type === "number" && !/^\d{1,5}$/.test(raw)) {
      return { ok: false, message: `${f.label} : nombre attendu.` };
    }
    // IMAP only: never let the server open a connection to any other port.
    if (raw && def.id === "email" && f.key === "port" && !["993", "143"].includes(raw)) {
      return { ok: false, message: t("Port IMAP : 993 (conseillé) ou 143.") };
    }
    if (raw && f.type === "email" && !z.email().safeParse(raw).success) {
      return { ok: false, message: t("{0} : adresse invalide.", [f.label]) };
    }
    config[f.key] = raw;
  }

  // Empty secret field = keep the key already saved.
  await saveCredential(user.id, def.id, secret.data || null, config);
  const result = await verifyIntegration(user.id, def.id);
  revalidatePath("/settings");
  return { ok: result.status === "connected", message: result.message };
}

export async function testIntegrationAction(provider: string): Promise<ActionResult> {
  const user = await requireUser();
  const result = await verifyIntegration(user.id, provider);
  revalidatePath("/settings");
  return { ok: result.status === "connected", message: result.message };
}

export async function removeIntegrationAction(provider: string): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  if (!getIntegration(provider)) return { ok: false, message: t("Intégration inconnue.") };
  await deleteCredential(user.id, provider);
  revalidatePath("/settings");
  return { ok: true, message: t("Clé supprimée.") };
}

/** Language of the interface, per browser (a cookie, like the theme). */
export async function setLocaleAction(locale: string) {
  await requireUser();
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function saveWidgetsAction(form: FormData) {
  const user = await requireUser();
  const visible = new Set(form.getAll("visible").map(String));
  await setHiddenWidgets(
    user.id,
    WIDGETS.map((w) => w.id).filter((id) => !visible.has(id)),
  );
  revalidatePath("/");
  revalidatePath("/settings/appearance");
}

export async function setAIPreferenceAction(form: FormData) {
  const user = await requireUser();
  await setAIPreference(user.id, String(form.get("aiProvider")));
  revalidatePath("/settings");
}

export async function createTestDraftAction(provider: string): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const only = provider === "outlook" || provider === "gmail" ? provider : "email";
  const to = await mailboxAddress(user.id, only);
  if (!to) return { ok: false, message: t("Connecte d'abord ta boîte mail.") };
  try {
    const folder = await saveDraft(
      user.id,
      {
        to,
        subject: t("Robin : brouillon de test"),
        text: t("Ce brouillon a été créé par Robin pour vérifier la connexion. Tu peux le supprimer."),
      },
      only,
    );
    return { ok: true, message: t("Brouillon de test créé dans « {0} ». Rien n'a été envoyé.", [folder]) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Échec de la création du brouillon.") };
  }
}

const Template = z.object({
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(6000),
  signature: z.string().trim().max(1000),
});

/** Saves the outreach email template (both languages), signature and hidden copy. */
export async function saveOutreachSettingsAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const f = (k: string) => String(form.get(k) ?? "");
  const parsed = z.object({ fr: Template, en: Template, bcc: z.union([z.literal(""), z.email()]) }).safeParse({
    fr: { subject: f("fr.subject"), body: f("fr.body"), signature: f("fr.signature") },
    en: { subject: f("en.subject"), body: f("en.body"), signature: f("en.signature") },
    bcc: f("bcc").trim(),
  });
  if (!parsed.success)
    return { ok: false, message: t("Objet et message requis dans les deux langues, copie cachée valide.") };
  await setOutreachSettings(user.id, parsed.data);
  revalidatePath("/settings/message");
  return { ok: true, message: t("Modèle enregistré. Il sert pour les prochains messages préparés.") };
}

/** A document joined to every outreach email (a recommendation letter, a portfolio). PDF only. */
export async function addAttachmentAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: t("Choisis un fichier PDF.") };
  try {
    await addResume(user.id, file, "attachment");
    revalidatePath("/settings/message");
    return { ok: true, message: t("{0} sera joint à chaque candidature spontanée.", [file.name]) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur.") };
  }
}

export async function removeAttachmentAction(id: string) {
  const user = await requireUser();
  await deleteResume(user.id, z.uuid().parse(id));
  revalidatePath("/settings/message");
}

/** Who to look for (talent acquisition, partners) and which calendar gets follow-ups. */
export async function saveProspectingAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const people = form.getAll("people").filter(isPeopleTarget);
  if (people.length === 0) return { ok: false, message: t("Choisis au moins un type de personne.") };
  const calendar = z
    .string()
    .trim()
    .max(80)
    .safeParse(form.get("calendar") ?? "");
  if (!calendar.success) return { ok: false, message: t("Nom de calendrier trop long.") };
  await setPeopleTargets(user.id, people);
  await setCalendarName(user.id, calendar.data);
  await setVerifyGuessed(user.id, form.get("verify") === "on");
  revalidatePath("/settings", "layout");
  return { ok: true, message: t("Enregistré.") };
}

/**
 * Saves the Google OAuth client (id and secret) pasted in Key & Connect, so Gmail can be connected
 * without editing .env.local. Instance-wide, so the owner only.
 */
export async function saveGoogleClientAction(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  if ((await getOwnerId()) !== user.id)
    return { ok: false, message: t("Seul le propriétaire de ce Robin peut configurer l'app Google.") };
  const clientId = String(form.get("clientId") ?? "").trim();
  const secret = String(form.get("clientSecret") ?? "").trim();
  if (/^AIza/.test(clientId) || /^AIza/.test(secret))
    return {
      ok: false,
      message: t(
        "C'est une clé API Google (AIza…) : elle ne donne pas accès à une boîte mail. Il faut un ID client OAuth (étape 3) et son secret.",
      ),
    };
  if (!/^[\w-]{10,120}\.apps\.googleusercontent\.com$/.test(clientId))
    return { ok: false, message: t("L'ID client finit par .apps.googleusercontent.com.") };
  if (secret.length < 10 || secret.length > 200 || /\s/.test(secret))
    return { ok: false, message: t("Secret client invalide (il commence en général par GOCSPX-).") };
  await saveCredential(user.id, GOOGLE_CLIENT_PROVIDER, secret, { clientId });
  revalidatePath("/settings");
  return { ok: true, message: t("App Google enregistrée. Tu peux te connecter avec Google.") };
}
