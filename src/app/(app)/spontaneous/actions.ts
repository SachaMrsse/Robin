"use server";

import { getT } from "@/lib/i18n/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { anyOf, pickPlace, profilePlaces } from "@/lib/geo/places";
import { upsertCompany } from "@/lib/data/companies";
import { listResumes, pickResume } from "@/lib/data/resumes";
import { db, schema } from "@/lib/db";
import { composeOutreach } from "@/lib/outreach/compose";
import { verifyContactEmail } from "@/lib/outreach/contacts";
import { saveDraftToMailbox, sendOutreachDraft, updateDraft } from "@/lib/outreach/email";
import { requireUser } from "@/lib/auth/session";
import { canSendNow } from "@/lib/email/mailbox";
import { dropFollowUp, prepareFollowUps, scheduleFollowUps } from "@/lib/outreach/follow-ups";
import { discoverCompanies, type CompanyHit } from "@/lib/outreach/discover";
import { hiringCompanies } from "@/lib/outreach/job-finder";
import { companyNamesFromText, parsePastedJson, type PastedCompany } from "@/lib/outreach/paste-list";
import { COUNTRIES } from "@/lib/geo/countries";
import { ask } from "@/lib/ai/improve";
import {
  BATCH_MAX,
  dismissBatch,
  isLive,
  latestBatch,
  runBatch,
  startBatch,
  stopBatch,
  type BatchKind,
} from "@/lib/outreach/batch";

export type DiscoverState = { ok: boolean; message: string; hits: CompanyHit[]; query?: string } | null;

const SIZES: Record<string, string> = {
  startup: "early-stage startups",
  scaleup: "fast-growing scale-ups",
  large: "large established companies",
};

/**
 * Tour 1. Every filter is checked against the profile: a sector, place or role that the profile
 * does not list is refused. An empty filter means "any of mine", picked at random (Scoop).
 */
export async function discoverAction(_prev: DiscoverState, form: FormData): Promise<DiscoverState> {
  const t = await getT();
  const user = await requireUser();
  const [p] = await db
    .select({
      sectors: schema.profiles.targetSectors,
      roles: schema.profiles.targetRoles,
      places: schema.profiles.targetLocations,
      type: schema.profiles.searchType,
    })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, user.id));
  if (!p) return { ok: false, message: t("Complète ton profil (secteurs, postes, lieux) d'abord."), hits: [] };
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const pick = (k: string, allowed: string[]) => {
    const v = get(k);
    if (!v) return { v: anyOf(allowed), ok: true };
    return { v, ok: allowed.includes(v) };
  };
  const sector = pick("sector", p.sectors);
  const role = pick("role", p.roles);
  const placeValue = get("place");
  const place = placeValue ? pickPlace(p.places, placeValue) : anyOf(profilePlaces(p.places));
  if (!sector.ok || !role.ok || (placeValue && !place))
    return { ok: false, message: t("Ce filtre n'est pas dans ton profil. Ajoute-le d'abord dans Profil."), hits: [] };
  const kind = p.type === "alternance" ? "apprentices" : p.type === "stage" || !p.type ? "interns" : "junior profiles";
  const keywords = get("keywords").slice(0, 120);
  const query = [
    SIZES[get("size")] ?? "companies",
    sector.v ? `in ${sector.v}` : "",
    keywords,
    `that could hire ${kind}${role.v ? ` in ${role.v}` : ""}`,
    place ? `based in ${place.en}` : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ");
  const n = Math.min(25, Math.max(5, Number(form.get("n")) || 10));
  const hiring = get("source") === "hiring";
  // Job boards: the role and the place matter, the sector is read by the AI from the posts.
  const jobQuery = [
    p.type === "alternance" ? "apprenticeship" : p.type === "stage" || !p.type ? "internship" : "junior",
    role.v,
    sector.v,
    keywords,
    place ? `in ${place.en}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  try {
    const found = hiring
      ? await hiringCompanies(user.id, jobQuery, n)
      : await discoverCompanies(user.id, query, n, place?.country);
    const hits = found.map((h) => ({
      ...h,
      ...(place?.country && { country: place.country }),
      ...(sector.v && { sector: sector.v }),
    }));
    const label = [sector.v, role.v, place?.label.replace("Tout le pays : ", "")].filter(Boolean).join(" · ");
    return {
      ok: true,
      query: label,
      message: hits.length
        ? t("{0} entreprise{1} que tu n'as pas encore{2}.", [
            hits.length,
            hits.length > 1 ? "s" : "",
            hiring ? ", qui recrutent en ce moment" : "",
          ])
        : t("Rien de nouveau avec ces filtres : relance (Robin change de combinaison) ou ajoute un mot-clé."),
      hits,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur."), hits: [] };
  }
}

// One-by-one sending: prepare, then send now or put in the mailbox drafts, or skip.

export type PreparedEmail = {
  ok: true;
  draftId: string;
  to: string;
  subject: string;
  body: string;
  language: string;
  contact: { fullName: string; title: string | null; emailStatus: string };
  news: { title: string; url: string; date?: string }[];
  attachments: string[];
};
export type QueueResult = PreparedEmail | { ok: false; message: string } | { ok: true; message: string };

const failed = (err: unknown) => ({ ok: false as const, message: err instanceof Error ? err.message : "Erreur." });

export async function prepareOutreachAction(companyId: string): Promise<QueueResult> {
  const user = await requireUser();
  try {
    const r = await composeOutreach(user.id, z.uuid().parse(companyId));
    const lang = r.draft.language as "fr" | "en";
    const [cv, docs] = await Promise.all([pickResume(user.id, lang), listResumes(user.id, "attachment")]);
    return {
      ok: true,
      draftId: r.draft.id,
      to: r.draft.toEmail ?? "",
      subject: r.draft.subject,
      body: r.draft.body,
      language: lang,
      contact: r.contact,
      news: r.news,
      attachments: [cv, ...docs].filter((d) => d !== null).map((d) => d.fileName),
    };
  } catch (err) {
    return failed(err);
  }
}

const Finish = z.object({
  draftId: z.uuid(),
  to: z.email(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(8000),
  intent: z.enum(["send", "draft"]),
});

export async function finishOutreachAction(input: z.input<typeof Finish>): Promise<QueueResult> {
  const t = await getT();
  const user = await requireUser();
  const p = Finish.safeParse(input);
  if (!p.success) return { ok: false, message: t("Destinataire, objet et texte requis.") };
  try {
    await updateDraft(user.id, p.data.draftId, { subject: p.data.subject, body: p.data.body, toEmail: p.data.to });
    if (p.data.intent === "send") {
      const r = await sendOutreachDraft(user.id, p.data.draftId);
      revalidatePath("/spontaneous");
      return { ok: true, message: t("Envoyé à {0}{1}.", [p.data.to, r.bcc ? t(", copie cachée à {0}", [r.bcc]) : ""]) };
    }
    const r = await saveDraftToMailbox(user.id, p.data.draftId);
    revalidatePath("/spontaneous");
    return { ok: true, message: t("Brouillon déposé dans « {0} ».", [r.folder]) };
  } catch (err) {
    return failed(err);
  }
}

/** Leaves the company out of the sending list (it stays in the targets). */
export async function skipOutreachAction(companyId: string): Promise<QueueResult> {
  const t = await getT();
  const user = await requireUser();
  await db
    .update(schema.companies)
    .set({ tags: sql`array_append(${schema.companies.tags}, 'outreach-skip')` })
    .where(
      and(
        eq(schema.companies.userId, user.id),
        eq(schema.companies.id, z.uuid().parse(companyId)),
        sql`not (${schema.companies.tags} @> array['outreach-skip']::text[])`,
      ),
    );
  revalidatePath("/spontaneous");
  return { ok: true, message: t("Passée.") };
}

export async function verifyOutreachAddressAction(contactId: string): Promise<QueueResult> {
  const t = await getT();
  const user = await requireUser();
  try {
    const r = await verifyContactEmail(user.id, z.uuid().parse(contactId));
    revalidatePath("/spontaneous");
    const labels: Record<string, string> = {
      valid: "Adresse valide.",
      invalid: t("Adresse invalide : ne l'utilise pas."),
      accept_all: t("Le serveur accepte toutes les adresses : impossible de confirmer."),
    };
    return {
      ok: r.hunterStatus !== "invalid",
      message: labels[r.hunterStatus] ?? "Statut incertain chez Hunter.",
    } as QueueResult;
  } catch (err) {
    return failed(err);
  }
}

// Background batches: select companies, pick an action, Robin works through them one by one.

const BatchInput = z.object({
  kind: z.enum(["contacts", "draft", "send", "schedule"]),
  ids: z.array(z.uuid()).min(1).max(BATCH_MAX),
});

export async function startBatchAction(kind: BatchKind, ids: string[]): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  const p = BatchInput.safeParse({ kind, ids });
  if (!p.success) return { ok: false, message: t("Sélectionne entre 1 et {0} entreprises.", [BATCH_MAX]) };
  try {
    const runId = await startBatch(user.id, p.data.kind, p.data.ids);
    after(() => runBatch(user.id, runId));
    revalidatePath("/spontaneous");
    return { ok: true, message: t("C'est parti.") };
  } catch (err) {
    return failed(err);
  }
}

export async function batchStatusAction() {
  const user = await requireUser();
  const run = await latestBatch(user.id);
  // Cut by a server restart: pick it up again where it stopped.
  if (run?.status === "running" && !isLive(run.id, run.progress)) after(() => runBatch(user.id, run.id));
  return run;
}

export async function stopBatchAction(id: string) {
  const user = await requireUser();
  await stopBatch(user.id, z.uuid().parse(id));
  revalidatePath("/spontaneous");
}

export async function dismissBatchAction(id: string) {
  const user = await requireUser();
  await dismissBatch(user.id, z.uuid().parse(id));
  revalidatePath("/spontaneous");
}

/** Round 1: follow every company a discovery returned, in one click. */
export async function followManyAction(
  hits: { name: string; domain: string; snippet?: string | null; country?: string; sector?: string }[],
) {
  const t = await getT();
  const user = await requireUser();
  const list = z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        domain: z.string().max(200),
        snippet: z.string().max(2000).nullish(),
        country: z.string().max(60).nullish(),
        sector: z.string().max(80).nullish(),
      }),
    )
    .max(50)
    .parse(hits);
  let created = 0;
  // One tag per search round: tour 2 then proposes exactly these companies.
  const campaign = `campaign:${new Date().toISOString().slice(0, 16)}`;
  const ids: string[] = [];
  for (const h of list) {
    const r = await upsertCompany(user.id, {
      name: h.name,
      website: h.domain || null,
      source: "exa",
      description: h.snippet ?? null,
      country: h.country ?? null,
      sector: h.sector ?? null,
      follow: true,
    });
    if (r.created) created++;
    ids.push(r.company.id);
  }
  if (ids.length)
    await db
      .update(schema.companies)
      .set({ tags: sql`array_append(${schema.companies.tags}, ${campaign}::text)` })
      .where(and(eq(schema.companies.userId, user.id), inArray(schema.companies.id, ids)));
  revalidatePath("/spontaneous");
  revalidatePath("/companies");
  return {
    ok: true,
    message: t("{0} entreprise{1} suivie{2} ({3} nouvelle{4}).", [
      list.length,
      list.length > 1 ? "s" : "",
      list.length > 1 ? "s" : "",
      created,
      created > 1 ? "s" : "",
    ]),
  };
}

/** Round 3, follow-ups: writes the due ones as drafts to read before they leave. */
export async function prepareFollowUpsAction(): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  try {
    const r = await prepareFollowUps(user.id);
    revalidatePath("/spontaneous");
    const parts = [t("{0} relance{1} préparée{1}.", [r.prepared, r.prepared > 1 ? "s" : ""])];
    if (r.notFound)
      parts.push(
        t("{0} brouillon{1} jamais envoyé{1} depuis Gmail, ignoré{1}.", [r.notFound, r.notFound > 1 ? "s" : ""]),
      );
    return { ok: true, message: parts.join(" ") };
  } catch (err) {
    return failed(err);
  }
}

/** Schedules every prepared follow-up at the best slot of its company. */
export async function scheduleFollowUpsAction(): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  if (!(await canSendNow(user.id))) return { ok: false, message: t("Connecte Gmail dans Key & Connect pour envoyer.") };
  const n = await scheduleFollowUps(user.id);
  revalidatePath("/spontaneous");
  return { ok: true, message: t("{0} relance{1} programmée{1} au meilleur moment.", [n, n > 1 ? "s" : ""]) };
}

export async function dropFollowUpAction(id: string) {
  const user = await requireUser();
  await dropFollowUp(user.id, z.uuid().parse(id));
  revalidatePath("/spontaneous");
}

const FollowUpEdit = z.object({ id: z.uuid(), body: z.string().trim().min(10).max(5000) });

export async function saveFollowUpAction(id: string, body: string): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  const p = FollowUpEdit.safeParse({ id, body });
  if (!p.success) return { ok: false, message: t("Le message est vide.") };
  await db
    .update(schema.emailDrafts)
    .set({ body: p.data.body })
    .where(
      and(
        eq(schema.emailDrafts.userId, user.id),
        eq(schema.emailDrafts.id, p.data.id),
        eq(schema.emailDrafts.kind, "followup"),
        inArray(schema.emailDrafts.status, ["draft", "scheduled"]),
      ),
    );
  revalidatePath("/spontaneous");
  return { ok: true, message: t("Enregistré.") };
}

const PASTE_SYSTEM = `You clean a list of company names copied from a ranking or a database.
Return only a JSON array: [{"name": "...", "domain": "..."}].
- Keep real companies and organisations only; drop taglines, descriptions, people and places.
- Merge duplicates and regional branches of the same organisation into one entry.
- "domain": the official website domain (e.g. "xero.com"), only when you are sure; otherwise null.
- Keep the order. No comment, no markdown.`;

/**
 * Tour 1, "Coller une liste": companies copied from anywhere (a stock list, a ranking, a startup
 * database) are added and followed in one go, with their country. The text is read without AI
 * first; the AI, when connected, then drops what is not a company and adds the domains it knows.
 * The round is tagged like a search, so tour 2 proposes exactly these companies.
 */
export async function pasteCompaniesAction(
  _prev: { ok: boolean; message: string } | null,
  form: FormData,
): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  const text = String(form.get("list") ?? "").slice(0, 60_000);
  const country = COUNTRIES.find((c) => c.id === form.get("country"))?.label ?? null;
  const sector =
    String(form.get("sector") ?? "")
      .trim()
      .slice(0, 80) || null;
  const names = companyNamesFromText(text);
  if (names.length === 0) return { ok: false, message: t("Aucun nom d'entreprise trouvé dans ce texte.") };
  let list: PastedCompany[] = names.map((name) => ({ name, domain: null }));
  const cleaned = await ask(user.id, PASTE_SYSTEM, names.join("\n"), 8000)
    .then((raw) => parsePastedJson(raw))
    .catch(() => []);
  // The AI may only shorten the list; an answer that lost most names is ignored.
  if (cleaned.length >= names.length / 2) list = cleaned;
  const campaign = `campaign:${new Date().toISOString().slice(0, 16)}`;
  const ids: string[] = [];
  let created = 0;
  for (const c of list) {
    const r = await upsertCompany(user.id, {
      name: c.name,
      website: c.domain,
      source: "liste",
      country,
      sector,
      follow: true,
    });
    if (r.created) created++;
    ids.push(r.company.id);
  }
  await db
    .update(schema.companies)
    .set({ tags: sql`array_append(${schema.companies.tags}, ${campaign}::text)` })
    .where(and(eq(schema.companies.userId, user.id), inArray(schema.companies.id, ids)));
  revalidatePath("/spontaneous");
  revalidatePath("/companies");
  return {
    ok: true,
    message: t("{0} entreprise{1} suivie{2} ({3} nouvelle{4}). Le tour 2 te les propose.", [
      ids.length,
      ids.length > 1 ? "s" : "",
      ids.length > 1 ? "s" : "",
      created,
      created > 1 ? "s" : "",
    ]),
  };
}
