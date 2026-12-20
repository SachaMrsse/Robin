import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { bouncedSince } from "@/lib/email/gmail-inbox";
import { nextGuess, rejectedFromNotes } from "./bounce";

const { contacts, companies, emailDrafts, applications } = schema;

/**
 * Reads Gmail's bounce notices and repairs what they name:
 * - the contact's address is marked rejected (kept in its notes, never tried again);
 * - a guessed address is replaced by the next most common format, still marked "guessed";
 * - the application goes back to "to write", so the company is proposed again in round 3.
 * Returns how many addresses were rejected and how many got a new guess.
 */
const lastRun = new Map<string, number>();

export async function repairBounces(userId: string) {
  // Gmail is read at most every 10 minutes per user.
  if (Date.now() - (lastRun.get(userId) ?? 0) < 600_000) return { rejected: 0, reguessed: 0 };
  lastRun.set(userId, Date.now());
  const bounced = await bouncedSince(userId);
  if (bounced.length === 0) return { rejected: 0, reguessed: 0 };
  const hit = await db
    .select({
      id: contacts.id,
      email: contacts.email,
      status: contacts.emailStatus,
      fullName: contacts.fullName,
      notes: contacts.notes,
      companyId: contacts.companyId,
      domain: companies.domain,
    })
    .from(contacts)
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .where(and(eq(contacts.userId, userId), inArray(sql`lower(${contacts.email})`, bounced)));
  const day = new Date().toLocaleDateString("fr-FR");
  let reguessed = 0;
  for (const c of hit) {
    const old = c.email!.toLowerCase();
    const rejected = [...rejectedFromNotes(c.notes), old, ...bounced];
    const guess = c.status === "guessed" && c.domain && c.fullName ? nextGuess(c.fullName, c.domain, rejected) : null;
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
  return { rejected: hit.length, reguessed };
}
