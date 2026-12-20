import "server-only";
import { winningSubjects } from "@/lib/data/insights";
import { and, eq } from "drizzle-orm";
import { resolveAI } from "@/lib/ai/resolve";
import { getCompany } from "@/lib/data/companies";
import { pickResume } from "@/lib/data/resumes";
import { getOutreachSettings } from "@/lib/data/settings";
import { db, schema } from "@/lib/db";
import { resolveCredential } from "@/lib/integrations/credentials";
import { getIntegration } from "@/lib/integrations/registry";
import { exaProvider } from "@/lib/search/providers/exa";
import { pickDecisionMaker } from "./targets";
import {
  applicationSubject,
  composeEmail,
  render,
  firstName,
  hookInput,
  hookPrompt,
  parseHook,
  pickLanguage,
  type Lang,
  type NewsItem,
} from "./template";

import { cleanAiText } from "@/lib/text/clean";
import { contactLine, searchSentence } from "@/lib/profile/search";

const { contacts, profiles, emailDrafts } = schema;

/** The user's signature for this language, as it ends the first email: name and chosen contact details. */
export async function renderSignature(userId: string, language: Lang) {
  const [settings, [profile], [me]] = await Promise.all([
    getOutreachSettings(userId),
    db.select().from(profiles).where(eq(profiles.userId, userId)),
    db.select({ name: schema.user.name }).from(schema.user).where(eq(schema.user.id, userId)),
  ]);
  return render(settings[language].signature, {
    nom: me?.name ?? "",
    coordonnees: profile ? contactLine(contactOf(profile), profile.signatureFields) : "",
  });
}

const contactOf = (p: typeof profiles.$inferSelect) => ({
  phone: p.phone,
  phoneKind: p.phoneKind,
  email: p.professionalEmail,
  linkedinUrl: p.linkedinUrl,
  websiteUrl: p.websiteUrl,
});

const lowerFirst = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Recent news about the company (1 Exa search). Empty when Exa is not connected or finds nothing. */
async function companyNews(userId: string, name: string, domain: string | null): Promise<NewsItem[]> {
  const exa = await resolveCredential(userId, getIntegration("exa")!);
  if (!exa.secret) return [];
  try {
    const hits = await exaProvider.search(exa.secret, {
      query: `${name}${domain ? ` (${domain})` : ""} actualité levée de fonds lancement recrutement`,
      category: "news",
      numResults: 4,
      textChars: 400,
    });
    const recent = Date.now() - 365 * 864e5;
    return hits
      .filter((h) => !h.publishedDate || Date.parse(h.publishedDate) > recent)
      .map((h) => ({ title: h.title, date: h.publishedDate, text: h.text, url: h.url }));
  } catch {
    return [];
  }
}

/**
 * Prepares the email for one company: the person to write to (talent acquisition or HR first),
 * the user's template in the right language, and a hook written from the company's news.
 * Stored as a Robin draft; nothing leaves until the user sends it or puts it in the mailbox.
 */
export async function composeOutreach(userId: string, companyId: string, force?: Lang) {
  const company = await getCompany(userId, companyId);
  if (!company) throw new Error("Entreprise introuvable.");
  const people = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.userId, userId), eq(contacts.companyId, companyId)));
  const to = pickDecisionMaker(people);
  if (!to?.email || to.emailStatus === "invalid") throw new Error("Aucune adresse utilisable pour cette entreprise.");

  const language = force ?? pickLanguage(company.country);
  const [settings, [profile], [me], news, ai, resume] = await Promise.all([
    getOutreachSettings(userId),
    db.select().from(profiles).where(eq(profiles.userId, userId)),
    db.select({ name: schema.user.name }).from(schema.user).where(eq(schema.user.id, userId)),
    companyNews(userId, company.name, company.domain),
    resolveAI(userId),
    pickResume(userId, language),
  ]);

  let hook = { objet: "", accroche: "", interet: "", domaine: "" };
  let generatedBy = "Modèle";
  if (ai) {
    const candidate = profile?.targetRoles?.join(", ") ?? "";
    try {
      const res = await ai.provider.chat(ai.apiKey, {
        model: ai.model,
        system: hookPrompt(language, await winningSubjects(userId)),
        maxTokens: 400,
        messages: [{ role: "user", content: hookInput(company.name, candidate, news, company.notes) }],
      });
      const h = parseHook(res.text);
      hook = {
        objet: cleanAiText(h.objet),
        accroche: cleanAiText(h.accroche),
        interet: cleanAiText(h.interet),
        // Only a role the profile lists (the AI picks it, it does not invent one).
        domaine: profile?.targetRoles?.find((r) => r.toLowerCase() === (h.domaine ?? "").toLowerCase()) ?? "",
      };
      generatedBy = `Modèle + ${ai.provider.name}`;
    } catch {
      // No hook: the generic template still reads well.
    }
  }
  // "Candidature spontanée | Stage Venture capital | Jane Doe": clear, findable, personal.
  const fallbackSubject = applicationSubject(language, {
    type: profile?.searchType,
    field: hook.domaine || profile?.targetRoles?.[0],
    name: me?.name ?? "",
  });
  const { subject, body } = composeEmail(settings[language], {
    prenom: firstName(to.fullName),
    entreprise: company.name,
    accroche: hook.accroche,
    interet: hook.interet,
    // "Je recherche actuellement un stage de fin d'études de 6 mois..." (lower-cased first letter).
    recherche:
      searchSentence(
        {
          type: profile?.searchType,
          detail: profile?.searchDetail,
          start: profile?.searchStart,
          duration: profile?.searchDuration,
        },
        language,
      ) || lowerFirst(profile?.availability ?? ""),
    nom: me?.name ?? "",
    coordonnees: profile ? contactLine(contactOf(profile), profile.signatureFields) : "",
    objet: fallbackSubject,
    actu: hook.objet,
    poste: profile?.targetRoles?.[0] ?? "",
    presentation: profile?.summary ?? "",
  });

  const [draft] = await db
    .insert(emailDrafts)
    .values({
      userId,
      companyId,
      contactId: to.id,
      resumeId: resume?.id ?? null,
      toEmail: to.email,
      subject,
      body,
      language,
      generatedBy,
    })
    .returning();
  return {
    draft,
    contact: { fullName: to.fullName, title: to.title, emailStatus: to.emailStatus },
    news: news.slice(0, 2).map((n) => ({ title: n.title, url: n.url, date: n.date })),
  };
}
