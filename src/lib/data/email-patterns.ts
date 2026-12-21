import "server-only";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { applyPattern, companyPattern } from "@/lib/outreach/email-pattern";
import { siteDoubt } from "@/lib/outreach/site-check";
import { badFormats } from "@/lib/outreach/bounce";

const { companies, contacts } = schema;

/** The domain most named colleagues' real addresses use, or the site's domain. */
function mailDomain(known: { email: string; fullName: string }[], siteDomain: string): string {
  const counts = new Map<string, number>();
  for (const k of known) {
    const d = k.email.toLowerCase().split("@")[1];
    if (d && companyPattern([k], d)) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? siteDomain.toLowerCase();
}

/** Addresses a format is learned from first; guesses only when nothing better is known. */
const TRUSTED = ["verified", "found", "provided"];

/**
 * Learns each company's address format ("{first}.{last}") from the addresses already known,
 * or from Hunter, and writes it for colleagues who have a name but no address yet.
 * Those addresses are "guessed": shown as such, and worth a check before sending.
 * Costs nothing: no API call. Returns how many addresses were filled.
 */
export async function fillFromPatterns(userId: string, opts: { companyId?: string; hint?: string | null } = {}) {
  const list = await db
    .select({
      id: companies.id,
      name: companies.name,
      country: companies.country,
      domain: companies.domain,
      pattern: companies.emailPattern,
      tags: companies.tags,
    })
    .from(companies)
    .where(
      and(
        eq(companies.userId, userId),
        isNotNull(companies.domain),
        opts.companyId ? eq(companies.id, opts.companyId) : undefined,
      ),
    );
  if (list.length === 0) return 0;
  const people = await db
    .select({
      id: contacts.id,
      companyId: contacts.companyId,
      fullName: contacts.fullName,
      email: contacts.email,
      emailStatus: contacts.emailStatus,
    })
    .from(contacts)
    .where(
      and(
        eq(contacts.userId, userId),
        inArray(
          contacts.companyId,
          list.map((c) => c.id),
        ),
      ),
    );
  let filled = 0;
  for (const c of list) {
    const mine = people.filter((p) => p.companyId === c.id);
    const known = (statuses: string[]) =>
      mine
        .filter((p) => p.email && statuses.includes(p.emailStatus))
        .map((p) => ({ email: p.email!, fullName: p.fullName }));
    // The mail domain can differ from the site (acme.ai site, @acme.com addresses): a real
    // address of a named colleague tells which one is used.
    // A site that may belong to another company: no guesses until a real address confirms it.
    if (known(TRUSTED).length === 0 && siteDoubt(c.name, c.domain, c.country)) continue;
    const domain = mailDomain(known(TRUSTED), c.domain!);
    // Real addresses first, then what Hunter, a team page or the web said. Never earlier guesses:
    // a wrong guess copied to every colleague is how a whole company bounces.
    const trusted = companyPattern(known(TRUSTED), domain);
    const hint = (opts.companyId ? opts.hint : null) ?? c.pattern;
    const pattern = trusted?.pattern ?? hint;
    // A format the company's server already refused is never used again.
    if (!pattern || badFormats(c.tags).includes(pattern)) continue;
    if (pattern !== c.pattern) await db.update(companies).set({ emailPattern: pattern }).where(eq(companies.id, c.id));
    const taken = new Set(people.filter((p) => p.email).map((p) => p.email!.toLowerCase()));
    for (const p of mine.filter((x) => !x.email)) {
      const email = applyPattern(pattern, p.fullName, domain);
      // Two people can map to one address ("{last}" and two Durand): never give it twice.
      if (!email || taken.has(email)) continue;
      taken.add(email);
      const done = await db
        .update(contacts)
        .set({
          email,
          emailStatus: "guessed",
          // More colleagues on the same format, more likely it holds.
          confidence: Math.min(85, 55 + 10 * (trusted?.seen ?? 1)),
          // Keeps what was already written about the person.
          notes: sql`concat_ws(E'\n', nullif(${contacts.notes}, ''), ${`Adresse déduite du format ${pattern}`}::text)`,
        })
        .where(and(eq(contacts.id, p.id), or(isNull(contacts.email), eq(contacts.email, ""))))
        .returning({ id: contacts.id })
        // Taken by a contact of another company (the unique index is per user): skip this one.
        .catch((err) => {
          if (!String(err?.cause ?? err).includes("unique")) console.error("[email-patterns]", err?.cause ?? err);
          return [];
        });
      filled += done.length;
    }
  }
  return filled;
}
