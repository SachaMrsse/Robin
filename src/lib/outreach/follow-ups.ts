import "server-only";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { findSentThread, repliesByCompany } from "@/lib/email/gmail-inbox";
import { renderSignature } from "./compose";
import { FOLLOW_UP_DAYS, followUpEmail } from "./follow-up";
import { bestSendTime, timeZoneOf } from "./send-time";
import { firstName, type Lang } from "./template";

const { emailDrafts, companies, contacts, applications } = schema;

/** At most this many follow-ups are prepared at once: they are read before they leave. */
const MAX_PREPARE = 50;

/**
 * Spontaneous emails that left at least FOLLOW_UP_DAYS ago, are still waiting ("Envoyée"), have
 * no follow-up yet, and whose company has not written back (when Gmail can tell).
 * Emails saved as Gmail drafts count once they are found in the Sent folder.
 */
export async function dueFollowUps(userId: string) {
  const cutoff = new Date(Date.now() - FOLLOW_UP_DAYS * 864e5);
  const leftAt = sql<Date>`coalesce(${emailDrafts.sentAt}, ${emailDrafts.savedToMailboxAt})`;
  const rows = await db
    .select({
      draftId: emailDrafts.id,
      companyId: emailDrafts.companyId,
      contactId: emailDrafts.contactId,
      applicationId: emailDrafts.applicationId,
      toEmail: emailDrafts.toEmail,
      subject: emailDrafts.subject,
      language: emailDrafts.language,
      status: emailDrafts.status,
      leftAt,
      company: companies.name,
      country: companies.country,
      contactName: contacts.fullName,
    })
    .from(emailDrafts)
    .innerJoin(companies, eq(companies.id, emailDrafts.companyId))
    .innerJoin(applications, eq(applications.id, emailDrafts.applicationId))
    .leftJoin(contacts, eq(contacts.id, emailDrafts.contactId))
    .where(
      and(
        eq(emailDrafts.userId, userId),
        eq(emailDrafts.kind, "first"),
        inArray(emailDrafts.status, ["sent", "in_mailbox"]),
        sql`${leftAt} <= ${cutoff.toISOString()}`,
        eq(applications.status, "applied"),
        isNull(applications.archivedAt),
        sql`not exists (select 1 from ${emailDrafts} f where f.application_id = ${emailDrafts.applicationId} and f.kind = 'followup')`,
      ),
    )
    .orderBy(asc(leftAt));
  if (rows.length === 0) return [];
  const replies = await repliesByCompany(userId, new Date(Math.min(...rows.map((r) => new Date(r.leftAt).getTime()))));
  return rows.filter((r) => {
    const reply = r.companyId ? replies.get(r.companyId) : undefined;
    return r.toEmail && !(reply && reply.at > new Date(r.leftAt));
  });
}

/** Writes the follow-ups as drafts (status "draft", kind "followup"): nothing leaves yet. */
export async function prepareFollowUps(userId: string) {
  const due = (await dueFollowUps(userId)).slice(0, MAX_PREPARE);
  const signatures = new Map<Lang, string>();
  let prepared = 0;
  let notFound = 0;
  for (const d of due) {
    // A Gmail draft may never have been sent: only follow up on what is in the Sent folder.
    if (d.status === "in_mailbox" && !(await findSentThread(userId, d.toEmail!))) {
      notFound++;
      continue;
    }
    const lang: Lang = d.language === "en" ? "en" : "fr";
    if (!signatures.has(lang)) signatures.set(lang, await renderSignature(userId, lang));
    const { subject, body } = followUpEmail(lang, {
      prenom: firstName(d.contactName),
      entreprise: d.company,
      sentOn: new Date(d.leftAt),
      subject: d.subject,
      signature: signatures.get(lang)!,
    });
    await db.insert(emailDrafts).values({
      userId,
      companyId: d.companyId,
      contactId: d.contactId,
      applicationId: d.applicationId,
      toEmail: d.toEmail,
      subject,
      body,
      language: lang,
      kind: "followup",
      generatedBy: "Relance",
    });
    prepared++;
  }
  return { prepared, notFound, left: Math.max(0, (await dueFollowUps(userId)).length) };
}

/** Follow-ups not sent yet (to read, edit, schedule or drop), oldest first. */
export function pendingFollowUps(userId: string) {
  return db
    .select({
      id: emailDrafts.id,
      toEmail: emailDrafts.toEmail,
      subject: emailDrafts.subject,
      body: emailDrafts.body,
      status: emailDrafts.status,
      scheduledAt: emailDrafts.scheduledAt,
      lastError: emailDrafts.lastError,
      company: companies.name,
      companyId: companies.id,
      contactName: contacts.fullName,
    })
    .from(emailDrafts)
    .innerJoin(companies, eq(companies.id, emailDrafts.companyId))
    .leftJoin(contacts, eq(contacts.id, emailDrafts.contactId))
    .where(
      and(
        eq(emailDrafts.userId, userId),
        eq(emailDrafts.kind, "followup"),
        or(eq(emailDrafts.status, "draft"), eq(emailDrafts.status, "scheduled")),
      ),
    )
    .orderBy(asc(emailDrafts.createdAt));
}

/** Schedules every follow-up still in draft at the best slot, in each company's time zone. */
export async function scheduleFollowUps(userId: string) {
  const drafts = await db
    .select({ id: emailDrafts.id, country: companies.country })
    .from(emailDrafts)
    .innerJoin(companies, eq(companies.id, emailDrafts.companyId))
    .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.kind, "followup"), eq(emailDrafts.status, "draft")));
  const taken = (
    await db
      .select({ at: emailDrafts.scheduledAt })
      .from(emailDrafts)
      .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.status, "scheduled")))
  )
    .map((r) => r.at!)
    .filter(Boolean);
  for (const d of drafts) {
    const at = bestSendTime(new Date(), timeZoneOf(d.country), taken);
    taken.push(at);
    await db
      .update(emailDrafts)
      .set({ status: "scheduled", scheduledAt: at, lastError: null })
      .where(and(eq(emailDrafts.id, d.id), eq(emailDrafts.status, "draft")));
  }
  return drafts.length;
}

/** Drops one follow-up that has not left. The company is never proposed again. */
export async function dropFollowUp(userId: string, id: string) {
  await db
    .update(emailDrafts)
    .set({ status: "cancelled", scheduledAt: null })
    .where(
      and(
        eq(emailDrafts.userId, userId),
        eq(emailDrafts.id, id),
        eq(emailDrafts.kind, "followup"),
        inArray(emailDrafts.status, ["draft", "scheduled"]),
      ),
    );
}

/** The newest first email of a company: what a follow-up answers. */
export async function firstEmailOf(userId: string, applicationId: string | null) {
  if (!applicationId) return null;
  const [first] = await db
    .select({ sentAt: emailDrafts.sentAt, saved: emailDrafts.savedToMailboxAt })
    .from(emailDrafts)
    .where(
      and(eq(emailDrafts.userId, userId), eq(emailDrafts.applicationId, applicationId), eq(emailDrafts.kind, "first")),
    )
    .orderBy(desc(emailDrafts.createdAt))
    .limit(1);
  return first ?? null;
}
