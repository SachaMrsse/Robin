import "server-only";
import { resolveMx } from "node:dns/promises";
import { and, eq, sql } from "drizzle-orm";
import { verifyAddress } from "@/lib/contacts/hunter";
import { getVerifyGuessed } from "@/lib/data/settings";
import { db, schema } from "@/lib/db";
import { resolveCredential } from "@/lib/integrations/credentials";
import { getIntegration } from "@/lib/integrations/registry";
import { getT } from "@/lib/i18n/server";
import { BAD_FORMAT, badFormats, nextGuess, rejectedFromNotes } from "./bounce";
import { hunterBudget } from "./contacts";
import { detectPattern } from "./email-pattern";

const { contacts, companies, emailDrafts } = schema;

/** Hunter credits kept for Email Finder on "Cœur" companies: verifications stop below this. */
const CREDIT_RESERVE = 5;
/** Verifications at most for one email: the guess, then two other formats. */
const MAX_TRIES = 3;

const mxCache = new Map<string, boolean>();

/** True when the domain has a mail server (DNS, free). A typo or a dead domain gives false. */
async function acceptsMail(domain: string): Promise<boolean> {
  const key = domain.toLowerCase();
  const hit = mxCache.get(key);
  if (hit !== undefined) return hit;
  const ok = await resolveMx(key)
    .then((mx) => mx.length > 0)
    .catch((err: NodeJS.ErrnoException) => !["ENOTFOUND", "ENODATA"].includes(err.code ?? ""));
  mxCache.set(key, ok);
  return ok;
}

const day = () => new Date().toLocaleDateString("fr-FR");

/**
 * Checks the address an email is about to go to, right before it leaves (sent, scheduled or saved
 * as a draft). Free: the domain must have a mail server. Then, only for a guessed address and when
 * "Vérifier avant l'envoi" is on, Hunter's verifier (0.5 credit): a refused address is replaced by
 * the next format, checked again, up to 3 tries. Each refusal teaches the company's format.
 * Returns the address to use; throws when no address can be trusted.
 */
export async function checkRecipient(userId: string, draftId: string): Promise<string> {
  const t = await getT();
  const [d] = await db
    .select({
      to: emailDrafts.toEmail,
      contactId: emailDrafts.contactId,
      status: contacts.emailStatus,
      fullName: contacts.fullName,
      notes: contacts.notes,
      companyId: companies.id,
      tags: companies.tags,
    })
    .from(emailDrafts)
    .leftJoin(contacts, eq(contacts.id, emailDrafts.contactId))
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.id, draftId)));
  if (!d?.to) throw new Error(t("Ajoute l'adresse du destinataire."));
  let to = d.to.toLowerCase();
  const domain = to.split("@")[1] ?? "";

  /** Records a refused address on the contact, with the next guess when there is one. */
  const reject = async (address: string, why: string, next: string | null) => {
    if (!d.contactId) return null;
    const note = sql`concat_ws(E'\n', nullif(${contacts.notes}, ''), ${`Adresse rejetée le ${day()} : ${address} (${why})`}::text)`;
    const set = (email: string, emailStatus: string) =>
      db
        .update(contacts)
        .set({ email, emailStatus, notes: note, updatedAt: new Date() })
        .where(eq(contacts.id, d.contactId!));
    // The next guess may already belong to another contact (one address per person).
    const ok = next
      ? await set(next, "guessed").then(
          () => true,
          () => false,
        )
      : false;
    if (!ok) await set(address, "invalid");
    return ok ? next : null;
  };

  if (!(await acceptsMail(domain))) {
    await reject(to, "aucun serveur mail", null);
    throw new Error(t("Le domaine {0} ne reçoit pas d'emails : corrige le site de l'entreprise.", [domain]));
  }
  if (d.status !== "guessed" || !d.contactId || !d.fullName) return to;
  if (!(await getVerifyGuessed(userId))) return to;
  const hunter = await resolveCredential(userId, getIntegration("hunter")!);
  if (!hunter.secret) return to;

  const rejected = rejectedFromNotes(d.notes);
  const bad = badFormats(d.tags ?? []);
  for (let tries = 0; tries < MAX_TRIES; tries++) {
    const budget = await hunterBudget(userId);
    if (budget && budget.left - 0.5 < CREDIT_RESERVE) return to;
    const r = await verifyAddress(hunter.secret, to).catch(() => null);
    if (!r) return to;
    if (r.status === "valid") {
      await db
        .update(contacts)
        .set({ emailStatus: "verified", confidence: r.score, verifiedAt: sql`now()` })
        .where(eq(contacts.id, d.contactId));
      break;
    }
    if (r.status !== "invalid") {
      // Accept-all servers say yes to anything: the guess cannot be checked, it goes as is.
      if (r.status === "accept_all")
        await db
          .update(contacts)
          .set({
            notes: sql`concat_ws(E'\n', nullif(${contacts.notes}, ''), ${"Serveur qui accepte toutes les adresses : non vérifiable."}::text)`,
          })
          .where(and(eq(contacts.id, d.contactId), sql`coalesce(${contacts.notes}, '') not like '%accepte toutes%'`));
      break;
    }
    // Refused: this format is wrong for the whole company, colleagues included.
    const format = detectPattern(to, d.fullName);
    if (format && d.companyId && !bad.includes(format)) {
      bad.push(format);
      await db
        .update(companies)
        .set({
          tags: sql`array_append(${companies.tags}, ${BAD_FORMAT + format})`,
          emailPattern: sql`case when ${companies.emailPattern} = ${format} then null else ${companies.emailPattern} end`,
        })
        .where(eq(companies.id, d.companyId));
    }
    rejected.push(to);
    const next = await reject(to, "refusée par Hunter", nextGuess(d.fullName, domain, rejected, bad));
    if (!next) throw new Error(t("Aucune adresse valide trouvée pour {0}.", [d.fullName]));
    to = next;
    await db.update(emailDrafts).set({ toEmail: to }).where(eq(emailDrafts.id, draftId));
  }
  return to;
}
