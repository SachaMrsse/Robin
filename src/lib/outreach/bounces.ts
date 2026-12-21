import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { bouncedSince, findSentThread } from "@/lib/email/gmail-inbox";
import { BAD_FORMAT, badFormats, nextGuess, rejectedFromNotes } from "./bounce";
import { applyPattern, detectPattern } from "./email-pattern";

const { contacts, companies, emailDrafts, applications } = schema;

/**
 * Reads Gmail's bounce notices and repairs what they name:
 * - the contact's address is marked rejected (kept in its notes, never tried again);
 * - a guessed address is replaced by the next most common format, still marked "guessed";
 * - the application goes back to "to write", so the company is proposed again in round 3;
 * - a guessed format that bounced is never used again for that company;
 * - a guessed address written to days ago without a bounce becomes trusted.
 * Returns how many addresses were rejected and how many got a new guess.
 */
const lastRun = new Map<string, number>();

export async function repairBounces(userId: string) {
  // Gmail is read at most every 10 minutes per user.
  if (Date.now() - (lastRun.get(userId) ?? 0) < 600_000) return { rejected: 0, reguessed: 0, confirmed: 0 };
  lastRun.set(userId, Date.now());
  const bounced = await bouncedSince(userId);
  // Gmail not readable: nothing can be concluded, not even "delivered".
  if (!bounced) return { rejected: 0, reguessed: 0, confirmed: 0 };
  if (bounced.length === 0) return { rejected: 0, reguessed: 0, confirmed: await confirmDelivered(userId, []) };
  const hit = await db
    .select({
      id: contacts.id,
      email: contacts.email,
      status: contacts.emailStatus,
      fullName: contacts.fullName,
      notes: contacts.notes,
      companyId: contacts.companyId,
      domain: companies.domain,
      tags: companies.tags,
    })
    .from(contacts)
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .where(and(eq(contacts.userId, userId), inArray(sql`lower(${contacts.email})`, bounced)));
  const day = new Date().toLocaleDateString("fr-FR");
  let reguessed = 0;
  for (const c of hit) {
    const old = c.email!.toLowerCase();
    const rejected = [...rejectedFromNotes(c.notes), old, ...bounced];
    const bad = badFormats(c.tags ?? []);
    // A guessed address that bounced: its format is wrong for the whole company.
    const format = c.status === "guessed" ? detectPattern(old, c.fullName) : null;
    if (format && c.companyId && !bad.includes(format)) {
      bad.push(format);
      await forgetFormat(userId, c.companyId, format, old.split("@")[1], bad);
    }
    const domain = old.split("@")[1] ?? c.domain;
    const guess = c.status === "guessed" && domain && c.fullName ? nextGuess(c.fullName, domain, rejected, bad) : null;
    // Another contact may already own the next guess (unique per user): then no new guess.
    const free =
      guess &&
      !(
        await db
          .select({ id: contacts.id })
          .from(contacts)
          .where(and(eq(contacts.userId, userId), sql`lower(${contacts.email}) = ${guess}`))
      ).length;
    await db
      .update(contacts)
      .set({
        email: free ? guess : c.email,
        emailStatus: free ? "guessed" : "invalid",
        notes: [c.notes, `Adresse rejetée le ${day} : ${old}`].filter(Boolean).join("\n"),
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, c.id));
    if (free) reguessed++;
    // The email never arrived: the company is to write to again.
    const drafts = await db
      .update(emailDrafts)
      .set({ status: "bounced", lastError: `Adresse introuvable : ${old}` })
      .where(
        and(
          eq(emailDrafts.userId, userId),
          sql`lower(${emailDrafts.toEmail}) = ${old}`,
          inArray(emailDrafts.status, ["sent", "in_mailbox"]),
        ),
      )
      .returning({ applicationId: emailDrafts.applicationId });
    const appIds = drafts.map((d) => d.applicationId).filter((x): x is string => Boolean(x));
    if (appIds.length)
      await db
        .update(applications)
        .set({ status: "to_apply", appliedAt: null, updatedAt: new Date() })
        .where(
          and(eq(applications.userId, userId), inArray(applications.id, appIds), eq(applications.status, "applied")),
        );
  }
  return { rejected: hit.length, reguessed, confirmed: await confirmDelivered(userId, bounced) };
}

/**
 * A format refused by the company's server: remembered on the company (never guessed again) and
 * removed from the colleagues who were given an address in it but were not written to yet.
 * They get the next common format instead, still marked "guessed".
 */
async function forgetFormat(userId: string, companyId: string, format: string, domain: string, bad: string[]) {
  await db
    .update(companies)
    .set({
      tags: sql`array_append(${companies.tags}, ${BAD_FORMAT + format})`,
      emailPattern: sql`case when ${companies.emailPattern} = ${format} then null else ${companies.emailPattern} end`,
    })
    .where(and(eq(companies.userId, userId), eq(companies.id, companyId)));
  const colleagues = await db
    .select({ id: contacts.id, email: contacts.email, fullName: contacts.fullName, notes: contacts.notes })
    .from(contacts)
    .where(
      and(
        eq(contacts.userId, userId),
        eq(contacts.companyId, companyId),
        eq(contacts.emailStatus, "guessed"),
        sql`not exists (select 1 from ${emailDrafts} d where d.contact_id = ${contacts.id} and d.status in ('sent', 'in_mailbox', 'scheduled', 'sending'))`,
      ),
    );
  for (const p of colleagues) {
    if (!p.email || applyPattern(format, p.fullName, domain) !== p.email.toLowerCase()) continue;
    const next = nextGuess(p.fullName, domain, [...rejectedFromNotes(p.notes), p.email.toLowerCase()], bad);
    await db
      .update(contacts)
      .set({ email: next, emailStatus: next ? "guessed" : "unknown", updatedAt: new Date() })
      .where(eq(contacts.id, p.id))
      .catch(() => undefined);
  }
}

/** Days after which an email that did not bounce is taken as delivered. */
const DELIVERED_AFTER_DAYS = 3;

/**
 * Guessed addresses that received an email days ago without any bounce: the address exists.
 * They become "found" (trusted), and their format teaches the company's colleagues for free.
 */
async function confirmDelivered(userId: string, bounced: string[]) {
  const rows = await db
    .select({ id: contacts.id, email: contacts.email, status: emailDrafts.status })
    .from(contacts)
    .innerJoin(emailDrafts, eq(emailDrafts.contactId, contacts.id))
    .where(
      and(
        eq(contacts.userId, userId),
        eq(contacts.emailStatus, "guessed"),
        inArray(emailDrafts.status, ["sent", "in_mailbox"]),
        sql`lower(${emailDrafts.toEmail}) = lower(${contacts.email})`,
        sql`coalesce(${emailDrafts.sentAt}, ${emailDrafts.savedToMailboxAt}) < now() - make_interval(days => ${DELIVERED_AFTER_DAYS})`,
      ),
    );
  const delivered = [];
  for (const r of rows.slice(0, 25)) {
    if (!r.email || bounced.includes(r.email.toLowerCase())) continue;
    // A draft left in Gmail counts only once it is really in "Sent".
    if (r.status === "in_mailbox" && !(await findSentThread(userId, r.email))) continue;
    delivered.push(r);
  }
  for (const r of delivered)
    await db
      .update(contacts)
      .set({
        emailStatus: "found",
        notes: sql`concat_ws(E'\n', nullif(${contacts.notes}, ''), ${"Adresse livrée sans rejet."}::text)`,
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, r.id));
  return delivered.length;
}
