import { getT } from "@/lib/i18n/server";
import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { normalizeDomain } from "@/lib/import/mapping";
import { followUpDate, pickDecisionMaker } from "@/lib/outreach/targets";

const { companies, contacts, applications, emailDrafts } = schema;

export async function getCompany(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(companies)
    .where(and(eq(companies.userId, userId), eq(companies.id, id)));
  return row ?? null;
}

export interface NewCompany {
  name: string;
  website?: string | null;
  description?: string | null;
  location?: string | null;
  sector?: string | null;
  country?: string | null;
  source: string;
  follow?: boolean;
}

/** Adds a company once: an existing row with the same domain is reused (and followed if asked). */
export async function upsertCompany(userId: string, c: NewCompany) {
  const domain = c.website ? normalizeDomain(c.website) : null;
  if (domain) {
    const [existing] = await db
      .select()
      .from(companies)
      .where(and(eq(companies.userId, userId), eq(companies.domain, domain)));
    if (existing) {
      if (c.follow && !existing.isFavorite) {
        await db.update(companies).set({ isFavorite: true }).where(eq(companies.id, existing.id));
      }
      return { company: existing, created: false };
    }
  }
  // Same name, case-insensitive: reuse it (and give it the domain if it had none).
  const [sameName] = await db
    .select()
    .from(companies)
    .where(and(eq(companies.userId, userId), sql`lower(${companies.name}) = lower(${c.name.trim()})`))
    .limit(1);
  if (sameName && (!domain || !sameName.domain)) {
    const patch: Partial<typeof companies.$inferInsert> = {};
    if (domain && !sameName.domain) Object.assign(patch, { domain, website: `https://${domain}` });
    if (c.follow && !sameName.isFavorite) patch.isFavorite = true;
    if (Object.keys(patch).length) await db.update(companies).set(patch).where(eq(companies.id, sameName.id));
    return { company: { ...sameName, ...patch }, created: false };
  }
  const [company] = await db
    .insert(companies)
    .values({
      userId,
      name: c.name.slice(0, 200),
      domain,
      website: domain ? `https://${domain}` : null,
      description: c.description?.slice(0, 2000) || null,
      location: c.location || null,
      sector: c.sector || null,
      country: c.country || null,
      source: c.source,
      isFavorite: c.follow ?? false,
    })
    .returning();
  return { company, created: true };
}

/** Sets the website (and dedup domain). Refuses a domain another company already has. */
export async function setCompanyWebsite(userId: string, id: string, website: string) {
  const t = await getT();
  const domain = normalizeDomain(website);
  if (!domain) throw new Error(t("Site web invalide (ex. mistral.ai)."));
  const [other] = await db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(eq(companies.userId, userId), eq(companies.domain, domain)));
  if (other && other.id !== id) throw new Error(t("{0} appartient déjà à {1}.", [domain, other.name]));
  await db
    .update(companies)
    .set({ domain, website: `https://${domain}` })
    .where(and(eq(companies.userId, userId), eq(companies.id, id)));
}

export async function setFollow(userId: string, id: string, follow: boolean) {
  await db
    .update(companies)
    .set({ isFavorite: follow })
    .where(and(eq(companies.userId, userId), eq(companies.id, id)));
}

/** "Cœur": worth a paid Hunter lookup. */
export async function setCore(userId: string, id: string, core: boolean) {
  await db
    .update(companies)
    .set({ isCore: core })
    .where(and(eq(companies.userId, userId), eq(companies.id, id)));
}

export async function updateCompanyNotes(userId: string, id: string, notes: string) {
  await db
    .update(companies)
    .set({ notes: notes || null })
    .where(and(eq(companies.userId, userId), eq(companies.id, id)));
}

export function companyContacts(userId: string, companyId: string) {
  return db
    .select()
    .from(contacts)
    .where(and(eq(contacts.userId, userId), eq(contacts.companyId, companyId)))
    .orderBy(desc(contacts.confidence), asc(contacts.fullName));
}

export function companyApplications(userId: string, companyId: string) {
  return db
    .select()
    .from(applications)
    .where(and(eq(applications.userId, userId), eq(applications.companyId, companyId)))
    .orderBy(desc(applications.createdAt));
}

export function companyDrafts(userId: string, companyId: string) {
  return db
    .select()
    .from(emailDrafts)
    .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.companyId, companyId)))
    .orderBy(desc(emailDrafts.createdAt));
}

/** Followed companies with their decision-maker and where the application stands: the spontaneous table. */
export async function spontaneousTargets(userId: string) {
  const followed = await db
    .select({
      id: companies.id,
      name: companies.name,
      domain: companies.domain,
      location: companies.location,
      country: companies.country,
      sector: companies.sector,
      tier: companies.tier,
      target: companies.target,
      priority: companies.priority,
      score: companies.score,
      tags: companies.tags,
      isCore: companies.isCore,
      emailPattern: companies.emailPattern,
    })
    .from(companies)
    .where(and(eq(companies.userId, userId), eq(companies.isFavorite, true)))
    .orderBy(desc(companies.isCore), asc(companies.priority), desc(companies.score), asc(companies.name));
  if (followed.length === 0) return [];
  const [cs, as, scheduled] = await Promise.all([
    db
      .select({
        id: contacts.id,
        companyId: contacts.companyId,
        fullName: contacts.fullName,
        title: contacts.title,
        email: contacts.email,
        emailStatus: contacts.emailStatus,
        linkedinUrl: contacts.linkedinUrl,
        confidence: contacts.confidence,
        phone: contacts.phone,
        phoneKind: contacts.phoneKind,
      })
      .from(contacts)
      .where(eq(contacts.userId, userId)),
    db
      .select({
        id: applications.id,
        companyId: applications.companyId,
        status: applications.status,
        appliedAt: applications.appliedAt,
      })
      .from(applications)
      .where(and(eq(applications.userId, userId), eq(applications.kind, "spontaneous")))
      .orderBy(desc(applications.updatedAt)),
    db
      .select({ companyId: emailDrafts.companyId, at: emailDrafts.scheduledAt })
      .from(emailDrafts)
      .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.status, "scheduled"))),
  ]);
  const byCompany = new Map<string, typeof cs>();
  for (const c of cs) if (c.companyId) byCompany.set(c.companyId, [...(byCompany.get(c.companyId) ?? []), c]);
  return followed.map((c) => {
    const people = byCompany.get(c.id) ?? [];
    const app = as.find((a) => a.companyId === c.id) ?? null;
    return {
      ...c,
      contact: pickDecisionMaker(people),
      people: people.length,
      emails: people.filter((p) => p.email).length,
      application: app,
      scheduledAt: scheduled.find((s) => s.companyId === c.id)?.at ?? null,
      followUp: followUpDate(app?.status ?? null, app?.appliedAt ?? null),
    };
  });
}

export type SpontaneousTarget = Awaited<ReturnType<typeof spontaneousTargets>>[number];

/** Ready to write to: someone with a usable address, nothing sent or drafted yet, not skipped. */
export function isSendable(t: SpontaneousTarget) {
  return Boolean(
    t.contact?.email &&
    t.contact.emailStatus !== "invalid" &&
    (!t.application || t.application.status === "to_apply") &&
    !t.tags.includes("outreach-skip") &&
    !t.scheduledAt,
  );
}
