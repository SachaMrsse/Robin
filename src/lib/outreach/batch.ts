import { getLocale, getT } from "@/lib/i18n/server";
import "server-only";
import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { composeOutreach } from "./compose";
import { bestSendTime, slotLabel, timeZoneOf } from "./send-time";
import { findCompanyContacts, learnFormatFromWeb } from "./contacts";
import { getIntegration } from "@/lib/integrations/registry";
import { resolveCredential } from "@/lib/integrations/credentials";
import { saveDraftToMailbox, sendOutreachDraft } from "./email";
import { canSendNow, mailboxAddress } from "@/lib/email/mailbox";
import { ready } from "./enrich";

const { agentRuns, companies, contacts, applications, emailDrafts } = schema;

/**
 * contacts: find the people to write to.
 * draft: + write the email and put it in the mailbox drafts.
 * send: + send it.
 */
export type BatchKind = "contacts" | "draft" | "send" | "schedule";
const BATCH_AGENT = "carin-batch";
export const BATCH_MAX = 200;
/** Pause between two sends: a burst of identical cold emails looks like spam to Gmail. */
const SEND_GAP_MS = 20_000;

export interface BatchLine {
  company: string;
  ok: boolean;
  /** People found on LinkedIn, but no email yet: progress, not a failure. */
  partial?: boolean;
  text: string;
}
export interface BatchProgress {
  total: number;
  done: number;
  ok: number;
  failed: number;
  /** Companies where LinkedIn profiles were found but no email yet. */
  partial?: number;
  current: string | null;
  log: BatchLine[];
  /** Last time the process running it saved progress (ms): a fresh one is alive somewhere. */
  beat?: number;
}

/** Applications past these were already sent or answered: never write to them again in a batch. */
const OPEN = ["discovered", "saved", "to_apply", "preparing"] as const;
/** Errors that would hit every next company too: the batch stops instead of failing N times. */
// Matched in both interface languages, since errors reach here already translated.
const FATAL =
  /quota|clé|refusé|Trop de requêtes|boîte|connecte|trop lourd|key|refused|Too many|mailbox|Key & Connect|too large|expired|unauthor|invalid_grant/i;

export async function startBatch(userId: string, kind: BatchKind, companyIds: string[]) {
  const t = await getT();
  const ids = [...new Set(companyIds)].slice(0, BATCH_MAX);
  if (ids.length === 0) throw new Error(t("Sélectionne au moins une entreprise."));
  const running = await activeBatch(userId);
  if (running) throw new Error(t("Une tâche tourne déjà. Attends qu'elle finisse ou arrête-la."));
  // Fail fast on the obvious missing pieces, before anything is spent.
  if (kind === "contacts" && !(await ready(userId, "exa")) && !(await ready(userId, "hunter")))
    throw new Error(t("Connecte Exa (ou Hunter) dans Key & Connect."));
  if (kind === "draft" && !(await mailboxAddress(userId)))
    throw new Error(t("Connecte ta boîte mail (Gmail) dans Key & Connect avant de préparer des brouillons."));
  if ((kind === "send" || kind === "schedule") && !(await canSendNow(userId)))
    throw new Error(t("L'envoi passe par Gmail, Outlook ou une boîte IMAP : connecte-en une dans Key & Connect."));
  const progress: BatchProgress = { total: ids.length, done: 0, ok: 0, failed: 0, current: null, log: [] };
  // The database allows one running batch per user (agent_runs_one_batch_idx): two quick clicks
  // or two tabs cannot both start one, which would write to the same companies twice.
  const [run] = await db
    .insert(agentRuns)
    .values({
      userId,
      action: `batch-${kind}`,
      agentId: BATCH_AGENT,
      status: "running",
      input: { kind, ids },
      output: progress,
    })
    .returning({ id: agentRuns.id })
    .catch((err) => {
      if (String(err).includes("agent_runs_one_batch_idx") || (err as { code?: string }).code === "23505")
        throw new Error(t("Une tâche tourne déjà. Attends qu'elle finisse ou arrête-la."));
      throw err;
    });
  return run.id;
}

async function activeBatch(userId: string) {
  const [run] = await db
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.userId, userId), eq(agentRuns.agentId, BATCH_AGENT), eq(agentRuns.status, "running")))
    .limit(1);
  return run ?? null;
}

/**
 * The running batch, or the last one finished (shown until dismissed). Only the latest run counts:
 * closing it must not bring back an older one that was never closed.
 */
export async function latestBatch(userId: string) {
  const [run] = await db
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.userId, userId), eq(agentRuns.agentId, BATCH_AGENT)))
    .orderBy(desc(agentRuns.startedAt))
    .limit(1);
  if (!run || run.status === "dismissed") return null;
  return {
    id: run.id,
    kind: (run.input as { kind: BatchKind }).kind,
    status: run.status as "running" | "done" | "stopped" | "failed",
    error: run.error,
    progress: run.output as BatchProgress,
    startedAt: run.startedAt,
  };
}

export async function stopBatch(userId: string, id: string) {
  await db
    .update(agentRuns)
    .set({ status: "stopped", finishedAt: new Date() })
    .where(and(eq(agentRuns.userId, userId), eq(agentRuns.id, id), eq(agentRuns.status, "running")));
}

export async function dismissBatch(userId: string, id: string) {
  await db
    .update(agentRuns)
    .set({ status: "dismissed" })
    .where(and(eq(agentRuns.userId, userId), eq(agentRuns.id, id), notInArray(agentRuns.status, ["running"])));
}

async function usableContact(userId: string, companyId: string) {
  const [c] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        eq(contacts.userId, userId),
        eq(contacts.companyId, companyId),
        sql`${contacts.email} is not null`,
        sql`${contacts.emailStatus} <> 'invalid'`,
      ),
    )
    .limit(1);
  return Boolean(c);
}

/** One company. Returns the line to show; throws only for errors that should stop the batch. */
async function processOne(userId: string, kind: BatchKind, companyId: string): Promise<BatchLine> {
  const t = await getT();
  const [company] = await db
    .select({ name: companies.name, tags: companies.tags, isCore: companies.isCore, country: companies.country })
    .from(companies)
    .where(and(eq(companies.userId, userId), eq(companies.id, companyId)));
  if (!company) return { company: "?", ok: false, text: t("Entreprise introuvable.") };
  const name = company.name;

  if (kind !== "contacts") {
    // Any application already sent and still in process (an offer as much as a spontaneous one).
    const apps = await db
      .select({ status: applications.status, kind: applications.kind })
      .from(applications)
      .where(and(eq(applications.userId, userId), eq(applications.companyId, companyId)));
    const live = apps.find(
      (a) =>
        !(OPEN as readonly string[]).includes(a.status) &&
        (a.kind === "spontaneous" || !["rejected", "withdrawn", "no_response"].includes(a.status)),
    );
    if (live)
      return {
        company: name,
        ok: true,
        text: live.kind === "spontaneous" ? t("Déjà envoyée, ignorée.") : t("Candidature déjà en cours, ignorée."),
      };
  }

  // 1. Someone to write to. One search per company, ever: a company already tried is not paid again.
  if (!(await usableContact(userId, companyId))) {
    // Searched before: not paid again, unless the company became "Cœur" since (Hunter is allowed now).
    if (company.tags.includes("enrich-tried") && !company.isCore) {
      // One free try left: the company's address format, read on public pages.
      const exaKey = !company.tags.includes("web-format-tried")
        ? (await resolveCredential(userId, getIntegration("exa")!)).secret
        : null;
      const filled = exaKey ? await learnFormatFromWeb(userId, exaKey, companyId) : 0;
      if (!filled || !(await usableContact(userId, companyId)))
        return {
          company: name,
          ok: false,
          partial: true,
          text: t(
            "Personnes trouvées, mais aucun format d'email public. Passe-la en Cœur pour Hunter, ou ajoute une adresse exemple.",
          ),
        };
      if (kind === "contacts")
        return {
          company: name,
          ok: true,
          text: t("{0} email{1} déduit{2} du format trouvé sur le web.", [
            filled,
            filled > 1 ? "s" : "",
            filled > 1 ? "s" : "",
          ]),
        };
    } else {
      const r = await findCompanyContacts(userId, companyId);
      // Only a search that really ran marks it tried: with Hunter alone and no Cœur, nothing did.
      if (r.exaSearches + r.creditsUsed > 0)
        await db
          .update(companies)
          .set({ tags: sql`array_append(${companies.tags}, 'enrich-tried')` })
          .where(and(eq(companies.id, companyId), sql`not (${companies.tags} @> array['enrich-tried']::text[])`));
      if (!(await usableContact(userId, companyId)))
        return {
          company: name,
          ok: false,
          partial: r.created > 0,
          text: r.created
            ? t("{0} profil{1} LinkedIn, {2}", [
                r.created,
                r.created > 1 ? "s" : "",
                r.notes.at(-1)?.toLowerCase() ?? "pas encore d'adresse.",
              ])
            : (r.notes[0] ?? t("Aucune personne trouvée.")),
        };
      if (kind === "contacts") {
        const how = r.creditsUsed
          ? t("Email trouvé avec Hunter ({0} crédit{1})", [r.creditsUsed, r.creditsUsed > 1 ? "s" : ""])
          : r.fromPattern
            ? t("{0} email{1} déduit{2} du format (gratuit)", [
                r.fromPattern,
                r.fromPattern > 1 ? "s" : "",
                r.fromPattern > 1 ? "s" : "",
              ])
            : t("Email déjà connu");
        const people = r.created ? t("{0} personne{1} sur LinkedIn · ", [r.created, r.created > 1 ? "s" : ""]) : "";
        return { company: name, ok: true, text: `${people}${how}.` };
      }
    }
  } else if (kind === "contacts") {
    return { company: name, ok: true, text: t("Contact déjà connu.") };
  }

  // Never write twice to a company: an email already left (even if recording the application failed).
  const [gone] = await db
    .select({ id: emailDrafts.id })
    .from(emailDrafts)
    .where(
      and(
        eq(emailDrafts.userId, userId),
        eq(emailDrafts.companyId, companyId),
        inArray(emailDrafts.status, ["sent", "sending", "scheduled"]),
      ),
    )
    .limit(1);
  if (gone) return { company: name, ok: true, text: t("Un mail est déjà parti ou programmé, ignorée.") };

  // 2. The email: reuse an unsent draft, otherwise write one (template + hook from the news).
  const [existing] = await db
    .select({ id: emailDrafts.id, status: emailDrafts.status, toEmail: emailDrafts.toEmail })
    .from(emailDrafts)
    .where(
      and(
        eq(emailDrafts.userId, userId),
        eq(emailDrafts.companyId, companyId),
        inArray(emailDrafts.status, ["draft", "in_mailbox"]),
      ),
    )
    .orderBy(desc(emailDrafts.createdAt))
    .limit(1);
  const draftId = existing?.toEmail ? existing.id : (await composeOutreach(userId, companyId)).draft.id;

  // 3. Drafts folder or out.
  if (kind === "draft") {
    if (existing?.status === "in_mailbox") return { company: name, ok: true, text: t("Brouillon déjà dans ta boîte.") };
    const r = await saveDraftToMailbox(userId, draftId);
    return { company: name, ok: true, text: t("Brouillon dans « {0} ».", [r.folder]) };
  }
  if (kind === "schedule" && existing?.status !== "in_mailbox") {
    // The best slot in the company's time zone, away from the emails already scheduled.
    const tz = timeZoneOf(company.country);
    const taken = await db
      .select({ at: emailDrafts.scheduledAt })
      .from(emailDrafts)
      .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.status, "scheduled")));
    const at = bestSendTime(new Date(), tz, taken.map((item) => item.at!).filter(Boolean));
    await db
      .update(emailDrafts)
      .set({ status: "scheduled", scheduledAt: at, lastError: null })
      .where(eq(emailDrafts.id, draftId));
    return { company: name, ok: true, text: t("Programmé {0}.", [slotLabel(at, tz, await getLocale())]) };
  }
  // A copy already sits in the mailbox Drafts: sending from Robin would leave it there, ready to go twice.
  if (existing?.status === "in_mailbox")
    return {
      company: name,
      ok: false,
      text: t("Brouillon déjà dans ta boîte : envoie-le depuis Gmail (ou supprime-le là-bas, puis relance)."),
    };
  const [{ to }] = await db.select({ to: emailDrafts.toEmail }).from(emailDrafts).where(eq(emailDrafts.id, draftId));
  await sendOutreachDraft(userId, draftId);
  return { company: name, ok: true, text: t("Envoyé à {0}.", [to]) };
}

async function save(id: string, progress: BatchProgress, end?: { status: string; error?: string }) {
  progress.beat = Date.now();
  await db
    .update(agentRuns)
    .set({ output: progress, ...(end ? { status: end.status, error: end.error ?? null, finishedAt: new Date() } : {}) })
    .where(and(eq(agentRuns.id, id), eq(agentRuns.status, "running")));
}

async function stillRunning(id: string) {
  const [r] = await db.select({ status: agentRuns.status }).from(agentRuns).where(eq(agentRuns.id, id));
  return r?.status === "running";
}

// Batches running in this server process. One left "running" in the database but missing here was
// cut by a restart: the next page load resumes it where it stopped.
const live: Set<string> = ((globalThis as { __carinBatches?: Set<string> }).__carinBatches ??= new Set());

/** A company can take a few minutes (several searches): silent longer than this, a batch was cut. */
const BEAT_TIMEOUT_MS = 5 * 60_000;

/**
 * True when the batch runs in this process, or saved progress recently in another one (a second
 * server, a script): it must not be resumed twice.
 */
export function isLive(runId: string, progress?: BatchProgress) {
  return live.has(runId) || Date.now() - (progress?.beat ?? 0) < BEAT_TIMEOUT_MS;
}

/** Runs the batch to the end. Called after the response is sent; progress is saved after each company. */
export async function runBatch(userId: string, runId: string) {
  const [run] = await db
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.userId, userId), eq(agentRuns.id, runId)));
  if (!run) return;
  const { kind, ids } = run.input as { kind: BatchKind; ids: string[] };
  const progress = run.output as BatchProgress;
  let sentOne = false;
  if (live.has(runId)) return;
  live.add(runId);
  try {
    await loop();
  } finally {
    live.delete(runId);
  }

  async function loop() {
    const t = await getT();
    for (const id of ids.slice(progress.done)) {
      if (!(await stillRunning(runId))) return;
      if (kind === "send" && sentOne) {
        await new Promise((r) => setTimeout(r, SEND_GAP_MS));
        // A Stop clicked during the pause must hold back the next email.
        if (!(await stillRunning(runId))) return;
      }
      const [c] = await db
        .select({ name: companies.name })
        .from(companies)
        .where(and(eq(companies.userId, userId), eq(companies.id, id)));
      progress.current = c?.name ?? null;
      await save(runId, progress);
      let line: BatchLine;
      try {
        line = await processOne(userId, kind, id);
      } catch (err) {
        const text = err instanceof Error ? err.message : t("Erreur.");
        line = { company: c?.name ?? "?", ok: false, text };
        if (FATAL.test(text)) {
          progress.done++;
          progress.failed++;
          progress.current = null;
          progress.log.unshift(line);
          await save(runId, progress, { status: "failed", error: text });
          return;
        }
      }
      if (kind === "send" && line.text.startsWith("Envoyé")) sentOne = true;
      progress.done++;
      if (line.ok) progress.ok++;
      else if (line.partial) progress.partial = (progress.partial ?? 0) + 1;
      else progress.failed++;
      progress.log.unshift(line);
      progress.log = progress.log.slice(0, 200);
      progress.current = null;
      await save(runId, progress);
    }
    await save(runId, progress, { status: "done" });
  }
}
