import "server-only";
import {
  MissingIntegrationError,
  recordVerification,
  requireCredential,
  resolveCredential,
  rotateSecret,
} from "@/lib/integrations/credentials";
import { getIntegration } from "@/lib/integrations/registry";
import { connectionFrom, createDraft, sendMail, type DraftInput } from "./imap";
import { createGmailDraft, googleAccess, sendGmail } from "./google";
import { createOutlookDraft, GraphError, refreshAccess, sendOutlookMail } from "./microsoft";

async function imapDraft(userId: string, draft: DraftInput) {
  const cred = await requireCredential(userId, "email");
  return createDraft(connectionFrom(cred.config, cred.secret!), draft);
}

const OUTLOOK_EXPIRED = "Session Microsoft expirée : reconnecte Outlook dans Key & Connect.";

/**
 * Runs `fn` with a fresh Graph access token for the user's Outlook. The rotated refresh token is
 * saved; an expired authorization marks the card "à reconnecter" and throws a clear message.
 * The token stays in this function: it is never returned to a page or an API response.
 */
async function withOutlook<T>(userId: string, fn: (accessToken: string) => Promise<T>): Promise<T> {
  const cred = await resolveCredential(userId, getIntegration("outlook")!);
  if (!cred.secret || cred.source !== "user") throw new MissingIntegrationError("Connecte Outlook dans Key & Connect.");
  let access: string;
  try {
    const t = await refreshAccess(cred.secret);
    if (t.refreshToken !== cred.secret) await rotateSecret(userId, "outlook", t.refreshToken);
    access = t.accessToken;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "invalid_grant" || code === "interaction_required") {
      await recordVerification(userId, "outlook", { status: "requires_authorization", message: OUTLOOK_EXPIRED });
      throw new MissingIntegrationError(OUTLOOK_EXPIRED);
    }
    throw err;
  }
  try {
    return await fn(access);
  } catch (err) {
    if (err instanceof GraphError && err.status === 401) {
      await recordVerification(userId, "outlook", { status: "requires_authorization", message: OUTLOOK_EXPIRED });
      throw new MissingIntegrationError(OUTLOOK_EXPIRED);
    }
    throw err;
  }
}

function outlookDraft(userId: string, draft: DraftInput) {
  return withOutlook(userId, (token) => createOutlookDraft(token, draft));
}

/**
 * Saves a draft in the mailbox the user connected: Gmail (Google) first, then Outlook,
 * then another IMAP mailbox, which is also the fallback when Outlook fails
 * (expired authorization, attachment too large). With `only`, uses that one alone.
 * Returns the folder used. Never sends.
 */
export async function saveDraft(
  userId: string,
  draft: DraftInput,
  only?: "gmail" | "outlook" | "email",
): Promise<string> {
  // Gmail connected through Google comes first: no app password, and it can also send.
  // If its authorization expired, the other connected mailboxes still work.
  const gmail = await resolveCredential(userId, getIntegration("gmail")!);
  let gmailError: unknown = null;
  if (gmail.secret && gmail.source === "user" && (!only || only === "gmail")) {
    try {
      return await createGmailDraft(await googleAccess(gmail.secret), draft);
    } catch (err) {
      if (only) throw err;
      gmailError = err;
      console.warn("Gmail draft failed, trying the other mailboxes:", err instanceof Error ? err.message : err);
    }
  }
  if (only === "gmail") throw new MissingIntegrationError("Connecte Gmail avec Google dans Key & Connect.");
  const outlook = await resolveCredential(userId, getIntegration("outlook")!);
  const hasOutlook = Boolean(outlook.secret && outlook.source === "user");
  const imap = await resolveCredential(userId, getIntegration("email")!);
  const hasImap = Boolean(imap.secret);
  // Gmail was the only mailbox: its own error says what to do (reconnect Google).
  if (gmailError && !hasOutlook && !hasImap) throw gmailError;

  if (only === "email" || (!only && !hasOutlook)) {
    if (!hasImap) {
      throw new MissingIntegrationError("Connecte une boîte mail (Outlook ou Gmail) dans Key & Connect.");
    }
    return imapDraft(userId, draft);
  }
  if (!hasOutlook) throw new MissingIntegrationError("Connecte Outlook dans Key & Connect.");
  try {
    return await outlookDraft(userId, draft);
  } catch (err) {
    if (only || !hasImap) throw err;
    console.warn("Outlook draft failed, falling back to IMAP:", err instanceof Error ? err.message : err);
    return `${await imapDraft(userId, draft)} (Outlook indisponible)`;
  }
}

/** The address drafts will be created in, for display. */
export async function mailboxAddress(userId: string, only?: "gmail" | "outlook" | "email"): Promise<string | null> {
  for (const id of only ? [only] : ["gmail", "outlook", "email"]) {
    const c = await resolveCredential(userId, getIntegration(id)!);
    if (c.secret && c.config.user) return c.config.user;
  }
  return null;
}

/** True when sendNow can work: Gmail or Outlook connected by the user, or an IMAP/SMTP mailbox. */
export async function canSendNow(userId: string): Promise<boolean> {
  for (const id of ["gmail", "outlook"]) {
    const c = await resolveCredential(userId, getIntegration(id)!);
    if (c.secret && c.source === "user") return true;
  }
  return Boolean((await resolveCredential(userId, getIntegration("email")!)).secret);
}

/**
 * Sends right away, from the first connected mailbox: Gmail, then Outlook, then IMAP over SMTP.
 * The next one is tried only when the previous refused before sending (expired authorization),
 * never after a send may have happened.
 */
export async function sendNow(userId: string, mail: DraftInput): Promise<string> {
  const gmail = await resolveCredential(userId, getIntegration("gmail")!);
  const outlook = await resolveCredential(userId, getIntegration("outlook")!);
  const hasOutlook = Boolean(outlook.secret && outlook.source === "user");
  const imapReady = Boolean((await resolveCredential(userId, getIntegration("email")!)).secret);
  if (gmail.secret && gmail.source === "user") {
    try {
      return await sendGmail(await googleAccess(gmail.secret), mail);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if ((!imapReady && !hasOutlook) || code !== "invalid_grant") throw err;
    }
  }
  if (hasOutlook) {
    try {
      await withOutlook(userId, (token) => sendOutlookMail(token, mail));
      return "Outlook";
    } catch (err) {
      // Only an authorization refused before the call is safe to retry elsewhere.
      if (!imapReady || !(err instanceof MissingIntegrationError)) throw err;
    }
  }
  const imap = await resolveCredential(userId, getIntegration("email")!);
  if (!imap.secret) {
    throw new MissingIntegrationError(
      "L'envoi direct passe par Gmail, Outlook ou une boîte IMAP. Connecte-en une dans Key & Connect, ou utilise « Mettre en brouillon ».",
    );
  }
  return sendMail(connectionFrom(imap.config, imap.secret), mail);
}
