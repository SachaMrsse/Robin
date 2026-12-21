"use server";

import { getT } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { pickPlace } from "@/lib/geo/places";
import { attempt, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/session";
import {
  createApplication,
  deleteApplication,
  DuplicateApplicationError,
  unarchiveApplication,
  archiveApplication,
  importApplications,
  recordNextStep,
  setApplicationStatus,
  updateApplicationDetails,
} from "@/lib/data/applications";
import { detectAppColumns, toAppRows } from "@/lib/import/applications";
import { isTrackingTable, parseSpreadsheet } from "@/lib/import/parse";
import { findOffers, type FinderResult } from "@/lib/outreach/job-finder";
import { STATUS_ORDER } from "@/lib/stats/labels";
import { ask } from "@/lib/ai/improve";
import { resolveAI } from "@/lib/ai/resolve";
import { getTrackedMail, isGmailId } from "@/lib/email/gmail-inbox";
import { judgePrompt, mailText, parseJudgement, type ReplyJudgement } from "@/lib/outreach/reply-judge";
import type { Status } from "@/lib/stats/funnel";

const statusSchema = z.enum(STATUS_ORDER as [Status, ...Status[]]);

function refresh() {
  for (const p of ["/", "/applications", "/spontaneous", "/companies", "/suivi"]) revalidatePath(p);
}

const StepSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["reply", "call", "no"]),
  when: z.string().trim().max(20),
  note: z.string().max(1000),
});

export type StepResult = { ok: boolean; message: string; ics?: string } | null;

/** "They answered: come back in December" / "Call on the 12th" / "No". Mirrored in the calendar. */
export async function recordNextStepAction(_prev: StepResult, form: FormData): Promise<StepResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = StepSchema.safeParse({
    id: form.get("id"),
    kind: form.get("kind"),
    when: form.get("when") ?? "",
    note: form.get("note") ?? "",
  });
  if (!parsed.success) return { ok: false, message: t("Choisis une réponse.") };
  const { id, kind, note } = parsed.data;
  // A date alone ("2026-12-01") or a date and a time ("2026-12-01" + "14:30").
  const time = String(form.get("time") ?? "").trim();
  const when = parsed.data.when && time ? `${parsed.data.when}T${time}` : parsed.data.when;
  try {
    const sync = await recordNextStep(user.id, id, { kind, when, note });
    refresh();
    if (kind === "no") return { ok: true, message: t("Noté. On passe à la suite.") };
    if (!when) return { ok: true, message: t("Réponse notée (sans date).") };
    if (sync.where === "mac") return { ok: true, message: t("Noté et ajouté à ton Calendrier.") };
    return {
      ok: true,
      message: sync.error
        ? t("Noté. {0} Ouvre le fichier .ics à la place.", [sync.error])
        : t("Noté. Ajoute-le à ton calendrier :"),
      ics: `/api/calendar/${id}`,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur.") };
  }
}

/** Returns a message when the change is refused (a second application in process at one company). */
export async function setStatusAction(id: string, status: Status): Promise<string | null> {
  const user = await requireUser();
  try {
    await setApplicationStatus(user.id, z.uuid().parse(id), statusSchema.parse(status));
  } catch (err) {
    if (err instanceof DuplicateApplicationError) return err.message;
    throw err;
  }
  refresh();
  return null;
}

export async function unarchiveApplicationAction(id: string) {
  const user = await requireUser();
  await unarchiveApplication(user.id, z.uuid().parse(id));
  refresh();
}

export async function deleteApplicationAction(id: string) {
  const user = await requireUser();
  await deleteApplication(user.id, z.uuid().parse(id));
  refresh();
}

const NewSchema = z.object({
  title: z.string().trim().min(1).max(200),
  companyName: z.string().trim().max(200),
  companyWebsite: z.string().trim().max(300),
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
  source: z.string().trim().max(100),
  status: statusSchema,
  notes: z.string().max(5000),
  kind: z.enum(["job", "spontaneous"]),
});

export async function createApplicationAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = NewSchema.safeParse({
    title: form.get("title") ?? "",
    companyName: form.get("companyName") ?? "",
    companyWebsite: form.get("companyWebsite") ?? "",
    sourceUrl: form.get("sourceUrl") ?? "",
    source: form.get("source") ?? "",
    status: form.get("status") ?? "saved",
    notes: form.get("notes") ?? "",
    kind: form.get("kind") ?? "job",
  });
  if (!parsed.success) return { ok: false, message: t("Intitulé requis, lien valide (https://…).") };
  return attempt(async () => {
    const app = await createApplication(user.id, parsed.data);
    refresh();
    return app.mergedInto
      ? t("Ajoutée à la carte de cette entreprise : une seule carte par entreprise, l'offre est listée dans ses notes.")
      : t("Candidature ajoutée.");
  });
}

const money = z.preprocess(
  (v) => (v === "" || v == null ? null : Number(String(v).replace(/[\s€]/g, ""))),
  z.number().int().min(0).max(100_000).nullable(),
);

const DetailsSchema = z.object({
  id: z.uuid(),
  notes: z.string().max(5000),
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
  salaryOffered: money,
  salaryTarget: money,
  deadline: z.union([z.literal(""), z.iso.date()]),
});

export async function saveApplicationDetailsAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = DetailsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: t("Vérifie le lien (https://…), les montants et la date.") };
  const d = parsed.data;
  await updateApplicationDetails(user.id, d.id, {
    notes: d.notes.trim() || null,
    sourceUrl: d.sourceUrl || null,
    salaryOffered: d.salaryOffered,
    salaryTarget: d.salaryTarget,
    deadline: d.deadline || null,
  });
  refresh();
  return { ok: true, message: t("Enregistré.") };
}

export type OfferFinderState = { ok: boolean; message: string; result?: FinderResult } | null;

export async function findOffersAction(_prev: OfferFinderState, form: FormData): Promise<OfferFinderState> {
  const t = await getT();
  const user = await requireUser();
  const query = String(form.get("query") ?? "")
    .trim()
    .slice(0, 200);
  // Place and role must come from the profile: anything else is refused.
  const [p] = await db
    .select({ places: schema.profiles.targetLocations, roles: schema.profiles.targetRoles })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, user.id));
  const placeValue = String(form.get("place") ?? "");
  const role = String(form.get("role") ?? "");
  const place = placeValue ? pickPlace(p?.places ?? [], placeValue) : null;
  if ((placeValue && !place) || (role && !p?.roles.includes(role)))
    return { ok: false, message: t("Ce lieu ou ce poste n'est pas dans ton profil.") };
  try {
    const result = await findOffers(user.id, { query, place: place?.en, role: role || undefined });
    refresh();
    if (result.found === 0)
      return {
        ok: true,
        message: t("Aucune nouvelle offre cette fois. Essaie un autre pays ou tes propres mots."),
        result,
      };
    const parts = [
      t("{0} offre{1} ajoutée{2} dans Intéressant", [
        result.added,
        result.added > 1 ? "s" : "",
        result.added > 1 ? "s" : "",
      ]),
      result.joined && t("{0} rangée{1} dans une carte existante", [result.joined, result.joined > 1 ? "s" : ""]),
      result.skipped && t("{0} écartée{1} (pas assez pertinentes)", [result.skipped, result.skipped > 1 ? "s" : ""]),
    ].filter(Boolean);
    return { ok: true, message: `${parts.join(", ")}.`, result };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("La recherche n'a pas abouti.") };
  }
}

export async function dismissOfferAction(id: string) {
  const user = await requireUser();
  await archiveApplication(user.id, z.uuid().parse(id));
  refresh();
}

export async function importApplicationsAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  return attempt(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error(t("Choisis un fichier .xlsx ou .csv."));
    // A workbook may hold target lists too: take the tab that tracks applications.
    const sheet = await parseSpreadsheet(file, { prefer: isTrackingTable });
    const cols = detectAppColumns(sheet.headers);
    if (cols.company === undefined)
      throw new Error(t("Colonne « Entreprise » introuvable. Vérifie la première ligne du fichier."));
    const rows = toAppRows(sheet.rows, cols);
    if (rows.length === 0) throw new Error(t("Aucune ligne avec une entreprise et un poste."));
    const { created, duplicates } = await importApplications(user.id, rows);
    refresh();
    return t("{0} candidature{1} importée{2}{3}.", [
      created,
      created > 1 ? "s" : "",
      created > 1 ? "s" : "",
      duplicates ? t(", {0} déjà présente{1}", [duplicates, duplicates > 1 ? "s" : ""]) : "",
    ]);
  });
}

/**
 * "Read the reply": the AI reads the company's mail and proposes Reply, Call or No with the date,
 * to prefill the "They replied" dialog. Nothing is recorded until the user confirms there.
 */
export async function readReplyAction(
  applicationId: string,
  mailId: string,
): Promise<{ ok: true; judgement: ReplyJudgement } | { ok: false; message: string }> {
  const t = await getT();
  const user = await requireUser();
  const id = z.uuid().safeParse(applicationId);
  if (!id.success || !isGmailId(mailId)) return { ok: false, message: t("Mail introuvable.") };
  const [app] = await db
    .select({ id: schema.applications.id })
    .from(schema.applications)
    .where(and(eq(schema.applications.userId, user.id), eq(schema.applications.id, id.data)));
  if (!app) return { ok: false, message: t("Candidature introuvable.") };
  if (!(await resolveAI(user.id))) return { ok: false, message: t("Connecte une IA dans Key & Connect.") };
  try {
    const mail = await getTrackedMail(user.id, mailId);
    if (!mail) return { ok: false, message: t("Mail introuvable.") };
    const today = new Date().toISOString().slice(0, 10);
    const raw = await ask(user.id, judgePrompt(today), `Subject: ${mail.subject}\n\n${mailText(mail.body)}`, 400);
    return { ok: true, judgement: parseJudgement(raw) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Lecture impossible.") };
  }
}
