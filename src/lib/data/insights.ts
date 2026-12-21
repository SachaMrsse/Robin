import "server-only";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { roleRank } from "@/lib/outreach/targets";
import { timeZoneOf } from "@/lib/outreach/send-time";
import { answered, type SentEmail } from "@/lib/stats/insights";
import type { Status } from "@/lib/stats/funnel";

const { emailDrafts, applications, companies, contacts } = schema;

const weekdayIn = (at: Date, tz: string) =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(at),
  );

/** Every first spontaneous email that left, with what came of it. */
async function sentRows(userId: string) {
  return db
    .select({
      status: applications.status,
      subject: emailDrafts.subject,
      sentAt: emailDrafts.sentAt,
      savedAt: emailDrafts.savedToMailboxAt,
      sector: companies.sector,
      country: companies.country,
      title: contacts.title,
    })
    .from(emailDrafts)
    .innerJoin(applications, eq(applications.id, emailDrafts.applicationId))
    .innerJoin(companies, eq(companies.id, emailDrafts.companyId))
    .leftJoin(contacts, eq(contacts.id, emailDrafts.contactId))
    .where(
      and(
        eq(emailDrafts.userId, userId),
        eq(emailDrafts.kind, "first"),
        inArray(emailDrafts.status, ["sent", "in_mailbox"]),
        isNotNull(emailDrafts.applicationId),
      ),
    )
    .orderBy(desc(emailDrafts.createdAt));
}

export async function sentEmails(userId: string): Promise<SentEmail[]> {
  return (await sentRows(userId)).map((r) => {
    const rank = roleRank(r.title);
    return {
      status: r.status as Status,
      sector: r.sector,
      country: r.country,
      role: rank <= 2 ? "recruit" : rank === 3 ? "lead" : "other",
      weekday: weekdayIn(r.sentAt ?? r.savedAt ?? new Date(), timeZoneOf(r.country)),
    };
  });
}

/** Subjects of emails that got an answer: shown to the AI as examples of what works. */
export async function winningSubjects(userId: string, limit = 5) {
  return (await sentRows(userId))
    .filter((r) => answered(r.status as Status))
    .slice(0, limit)
    .map((r) => r.subject);
}
