import { getT } from "@/lib/i18n/server";
import "server-only";
import { findSentThread, repliesByCompany } from "@/lib/email/gmail-inbox";
import { checkRecipient } from "./address-check";
import { firstEmailOf } from "./follow-ups";
import { replySubject } from "./follow-up";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { resolveAI } from "@/lib/ai/resolve";
import { getCompany } from "@/lib/data/companies";
import { listResumes, pickResume } from "@/lib/data/resumes";
import { getOutreachSettings } from "@/lib/data/settings";
import { db, schema } from "@/lib/db";
import { saveDraft, sendNow } from "@/lib/email/mailbox";
import { MissingIntegrationError } from "@/lib/integrations/credentials";
import { readStoredFile } from "@/lib/storage";
import { buildSystemPrompt, buildUserPrompt, parseEmail, type Language } from "./prompt";

const { emailDrafts, contacts, profiles, applications, applicationEvents, user: users } = schema;

/** Writes a personalized email with the configured AI and stores it as a Robin draft. */
export async function generateOutreachEmail(
  userId: string,
  companyId: string,
  contactId: string | null,
  language: Language,
) {
  const t = await getT();
  const company = await getCompany(userId, companyId);
  if (!company) throw new Error(t("Entreprise introuvable."));
  const ai = await resolveAI(userId);
  if (!ai) throw new MissingIntegrationError("Connecte une IA dans Key & Connect.");

  const [[profile], [me], resume] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, userId)),
    db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId)),
    pickResume(userId, language),
  ]);
  const [contact] = contactId
    ? await db
        .select()
        .from(contacts)
        .where(and(eq(contacts.userId, userId), eq(contacts.id, contactId)))
    : [];

  const res = await ai.provider.chat(ai.apiKey, {
    model: ai.model,
    system: buildSystemPrompt(language),
    maxTokens: 2000,
    messages: [
      {
        role: "user",
        content: buildUserPrompt(
          {
            name: me?.name ?? "",
            headline: profile?.headline,
            summary: profile?.summary,
            targetRoles: profile?.targetRoles ?? [],
            targetLocations: profile?.targetLocations ?? [],
            availability: profile?.availability,
            phone: profile?.phone,
            email: profile?.professionalEmail ?? me?.email,
            linkedinUrl: profile?.linkedinUrl,
            websiteUrl: profile?.websiteUrl,
            // The structured background is shorter than the raw PDF text: fewer tokens.
            cvText: profile?.background || resume?.extractedText,
          },
          company,
          { fullName: contact?.fullName, title: contact?.title },
        ),
      },
    ],
  });
  const email = parseEmail(res.text);
  const [draft] = await db
    .insert(emailDrafts)
    .values({
      userId,
      companyId,
      contactId: contact?.id ?? null,
      resumeId: resume?.id ?? null,
      toEmail: contact?.email ?? null,
      subject: email.subject,
      body: email.body,
      language,
      generatedBy: `${ai.provider.name}${res.model ? ` (${res.model})` : ""}`,
    })
    .returning();
  return draft;
}

export async function updateDraft(userId: string, id: string, v: { subject: string; body: string; toEmail: string }) {
  await db
    .update(emailDrafts)
    .set({ subject: v.subject, body: v.body, toEmail: v.toEmail || null })
    // A sent (or sending) email keeps what was actually delivered.
    .where(
      and(eq(emailDrafts.userId, userId), eq(emailDrafts.id, id), notInArray(emailDrafts.status, ["sent", "sending"])),
    );
}

export async function deleteDraft(userId: string, id: string) {
  await db.delete(emailDrafts).where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.id, id)));
}

/** The CV in the email's language plus every document marked as an attachment (recommendation letter). */
async function outreachAttachments(userId: string, resumeId: string | null, language: "fr" | "en") {
  const [cv] = resumeId
    ? await db
        .select()
        .from(schema.resumes)
        .where(and(eq(schema.resumes.userId, userId), eq(schema.resumes.id, resumeId)))
    : [await pickResume(userId, language)];
  const docs = [...(cv ? [cv] : []), ...(await listResumes(userId, "attachment"))];
  return Promise.all(docs.map(async (d) => ({ filename: d.fileName, content: await readStoredFile(d.storagePath) })));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** One spontaneous application per company, however many drafts; moved to "applied" if it is not there yet. */
async function linkApplication(tx: Tx, userId: string, draft: typeof emailDrafts.$inferSelect) {
  const status = "applied";
  let applicationId = draft.applicationId;
  if (!applicationId && draft.companyId) {
    const [existing] = await tx
      .select({ id: applications.id })
      .from(applications)
      .where(
        and(
          eq(applications.userId, userId),
          eq(applications.companyId, draft.companyId),
          // Any live application at this company: one company, one application in process.
          notInArray(applications.status, ["rejected", "withdrawn", "no_response"]),
        ),
      )
      .limit(1);
    applicationId = existing?.id ?? null;
  }
  if (!applicationId && draft.companyId) {
    const company = await getCompany(userId, draft.companyId);
    const [app] = await tx
      .insert(applications)
      .values({
        userId,
        companyId: draft.companyId,
        contactId: draft.contactId,
        kind: "spontaneous",
        title: `Candidature spontanée, ${company?.name ?? ""}`.trim(),
        status,
        source: "email",
        appliedAt: sql`now()`,
      })
      .returning({ id: applications.id });
    await tx.insert(applicationEvents).values({ userId, applicationId: app.id, toStatus: status });
    return app.id;
  }
  if (applicationId) {
    const [app] = await tx
      .select({ status: applications.status })
      .from(applications)
      .where(eq(applications.id, applicationId));
    // Only moves forward: an application still before "applied" moves to it, never backwards.
    const before = ["to_apply", "preparing", "saved", "discovered"];
    if (app && before.includes(app.status)) {
      await tx
        .update(applications)
        .set({ status, appliedAt: sql`coalesce(${applications.appliedAt}, now())` })
        .where(eq(applications.id, applicationId));
      await tx.insert(applicationEvents).values({ userId, applicationId, fromStatus: app.status, toStatus: status });
    }
  }
  return applicationId;
}

async function loadDraft(userId: string, id: string) {
  const t = await getT();
  const [draft] = await db
    .select()
    .from(emailDrafts)
    .where(and(eq(emailDrafts.userId, userId), eq(emailDrafts.id, id)));
  if (!draft) throw new Error(t("Brouillon introuvable."));
  if (!draft.toEmail) throw new Error(t("Ajoute l'adresse du destinataire."));
  if (draft.status === "sent" || draft.status === "sending") throw new Error(t("Ce mail est déjà parti."));
  return draft;
}

/**
 * Saves the email in the user's mailbox Drafts folder, with the CV and the other documents.
 * Nothing is sent by Robin, but the user sends these drafts from the mailbox right away, so the
 * spontaneous application goes straight to "applied" (Envoyé in Suivi) and its follow-up clock starts.
 */
export async function saveDraftToMailbox(userId: string, id: string) {
  const draft = await loadDraft(userId, id);
  draft.toEmail = await checkRecipient(userId, draft.id);
  const attachments = await outreachAttachments(userId, draft.resumeId, draft.language as "fr" | "en");
  const { bcc } = await getOutreachSettings(userId);
  const folder = await saveDraft(userId, {
    to: draft.toEmail!,
    bcc,
    subject: draft.subject,
    text: draft.body,
    attachments,
  });
  await db.transaction(async (tx) => {
    const applicationId = await linkApplication(tx, userId, draft);
    await tx
      .update(emailDrafts)
      .set({ status: "in_mailbox", mailboxFolder: folder, savedToMailboxAt: sql`now()`, applicationId })
      .where(eq(emailDrafts.id, draft.id));
  });
  return { folder, attached: attachments.length };
}

/** Sends the email now (the user clicked "Envoyer" on this one), then records the application as sent. */
/** True when the company wrote to the user after the first email this follow-up answers. */
async function answeredSince(userId: string, draft: { companyId: string | null; applicationId: string | null }) {
  if (!draft.companyId) return false;
  const first = await firstEmailOf(userId, draft.applicationId);
  const since = first?.sentAt ?? first?.saved;
  if (!since) return false;
  const reply = (await repliesByCompany(userId, since)).get(draft.companyId);
  return Boolean(reply && reply.at > since);
}

export async function sendOutreachDraft(userId: string, id: string) {
  const t = await getT();
  const draft = await loadDraft(userId, id);
  // Claim the draft before sending, so a double click or a second tab cannot send it twice.
  const [claimed] = await db
    .update(emailDrafts)
    .set({ status: "sending" })
    .where(and(eq(emailDrafts.id, draft.id), notInArray(emailDrafts.status, ["sent", "sending"])))
    .returning({ id: emailDrafts.id });
  if (!claimed) throw new Error(t("Ce mail est déjà en cours d'envoi ou parti."));
  let sent = false;
  try {
    const followUp = draft.kind === "followup";
    if (followUp && (await answeredSince(userId, draft))) {
      // The company wrote back after the follow-up was prepared: it must not leave.
      await db
        .update(emailDrafts)
        .set({ status: "cancelled", scheduledAt: null, lastError: "Réponse reçue entre-temps : relance annulée." })
        .where(eq(emailDrafts.id, draft.id));
      return { attached: 0, bcc: "" };
    }
    // A first email goes only to an address that passed the check (a follow-up reuses a delivered one).
    if (!followUp) draft.toEmail = await checkRecipient(userId, draft.id);
    // A follow-up answers the first email in the same Gmail conversation, without the CV again.
    const thread = followUp ? await findSentThread(userId, draft.toEmail!) : null;
    const attachments = followUp
      ? []
      : await outreachAttachments(userId, draft.resumeId, draft.language as "fr" | "en");
    const { bcc } = await getOutreachSettings(userId);
    await sendNow(userId, {
      to: draft.toEmail!,
      bcc: followUp ? "" : bcc,
      subject: thread?.subject ? replySubject(thread.subject) : draft.subject,
      text: draft.body,
      attachments,
      inReplyTo: thread?.messageId,
      threadId: thread?.threadId,
    });
    sent = true;
    await db
      .update(emailDrafts)
      .set({ status: "sent", sentAt: sql`now()` })
      .where(eq(emailDrafts.id, draft.id));
    // The mail is out: recording the application must not make it look unsent.
    await db
      .transaction(async (tx) => {
        const applicationId = await linkApplication(tx, userId, draft);
        await tx.update(emailDrafts).set({ applicationId }).where(eq(emailDrafts.id, draft.id));
      })
      .catch((err) => {
        // The mail is out; the batch also checks sent drafts, so it is never sent again.
        console.error("[outreach] sent, but recording the application failed", draft.id, err);
      });
    return { attached: attachments.length, bcc };
  } catch (err) {
    // Once the mail is out, the draft stays locked ("sending" at worst): never sendable again.
    if (sent) return { attached: 0, bcc: "" };
    await db
      .update(emailDrafts)
      .set({ status: draft.status })
      .where(and(eq(emailDrafts.id, draft.id), eq(emailDrafts.status, "sending")));
    throw err;
  }
}
