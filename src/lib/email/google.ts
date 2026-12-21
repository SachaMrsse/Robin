import { getT } from "@/lib/i18n/server";
import "server-only";
import MailComposer from "nodemailer/lib/mail-composer";
import type { VerifyResult } from "@/lib/integrations/types";
import type { DraftInput } from "./imap";

// Gmail through Google OAuth 2.0: no app password needed. Scope gmail.compose lets Robin create
// drafts and send the emails the user clicks "Envoyer" on; gmail.readonly lets Suivi
// list replies, filtered to the user's own contacts and companies (see gmail-inbox.ts).
//
// Each self-hosted instance creates its own OAuth client in Google Cloud. Its id and secret come
// from .env.local (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) or, pasted in Key & Connect by the
// instance owner, from the database (secret encrypted). See docs/integrations.md.

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
// compose: drafts and sends. readonly: lets Suivi see replies and bounces from the companies written to.
const GOOGLE_SCOPES = "https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/gmail.readonly";

export interface GoogleClient {
  id: string;
  secret: string;
}

/** Credential row holding the OAuth client pasted in Key & Connect (owner's row). */
export const GOOGLE_CLIENT_PROVIDER = "google_client";

/** The OAuth client of this Robin: .env.local first, then the one the owner pasted. */
async function googleClient(): Promise<GoogleClient | null> {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (id && secret) return { id, secret };
  const [{ db, schema }, { getOwnerId }, { decryptSecret }, { and, eq }] = await Promise.all([
    import("@/lib/db"),
    import("@/lib/auth/owner"),
    import("@/lib/crypto"),
    import("drizzle-orm"),
  ]);
  const owner = await getOwnerId();
  if (!owner) return null;
  const ic = schema.integrationCredentials;
  const [row] = await db
    .select({ secret: ic.encryptedSecret, config: ic.config })
    .from(ic)
    .where(and(eq(ic.userId, owner), eq(ic.provider, GOOGLE_CLIENT_PROVIDER)))
    .limit(1);
  const clientId = (row?.config as { clientId?: string } | null)?.clientId;
  if (!row?.secret || !clientId) return null;
  try {
    return { id: clientId, secret: decryptSecret(row.secret) };
  } catch {
    return null;
  }
}

export async function googleConfigured() {
  return Boolean(await googleClient());
}

async function requireClient() {
  const t = await getT();
  const client = await googleClient();
  if (!client)
    throw new Error(t("Connexion Google non configurée : colle l'ID client et le secret dans Key & Connect."));
  return client;
}

export function googleRedirectUri() {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/oauth/google/callback`;
}

export async function googleAuthUrl(state: string) {
  const client = await requireClient();
  const p = new URLSearchParams({
    client_id: client.id,
    response_type: "code",
    redirect_uri: googleRedirectUri(),
    scope: GOOGLE_SCOPES,
    state,
    // offline + consent: Google only returns a refresh token this way.
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
  });
  return `${AUTH}?${p}`;
}

export type GooglePreflight = "ok" | "redirect_uri_mismatch" | "invalid_client" | "unknown";

/**
 * Ask Google, before sending the user there, whether this client accepts our redirect URI.
 * Google answers a bad request with a 302 to /signin/oauth/error?authError=<base64 proto>
 * whose bytes contain the error code; a good one goes to the account chooser.
 */
export async function googlePreflight(): Promise<GooglePreflight> {
  // Google rolls out client changes server by server for a while: only report a mismatch
  // that several tries agree on, so a half-propagated fix is not blocked here.
  let last: GooglePreflight = "unknown";
  for (let i = 0; i < 3; i++) {
    last = await preflightOnce();
    if (last === "ok" || last === "unknown") return last;
  }
  return last;
}

async function preflightOnce(): Promise<GooglePreflight> {
  try {
    const res = await fetch(await googleAuthUrl("preflight"), {
      redirect: "manual",
      signal: AbortSignal.timeout(8_000),
    });
    const loc = res.headers.get("location") ?? "";
    if (!loc.includes("/oauth/error")) return res.status >= 300 && res.status < 400 ? "ok" : "unknown";
    const code = new URL(loc).searchParams.get("authError") ?? "";
    const text = Buffer.from(code.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("latin1");
    if (text.includes("redirect_uri_mismatch")) return "redirect_uri_mismatch";
    if (/invalid_client|deleted_client|unauthorized_client/.test(text)) return "invalid_client";
    return "unknown";
  } catch {
    // Offline or Google slow: let the real flow show what happens.
    return "unknown";
  }
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const client = await requireClient();
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: client.id,
      client_secret: client.secret,
      ...params,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as TokenResponse;
  if (!res.ok || json.error) {
    throw Object.assign(new Error(json.error_description || json.error || `HTTP ${res.status}`), { code: json.error });
  }
  return json;
}

export function exchangeGoogleCode(code: string) {
  return tokenRequest({ grant_type: "authorization_code", code, redirect_uri: googleRedirectUri() });
}

export async function googleAccess(refreshToken: string) {
  return (await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token;
}

async function gmail<T>(accessToken: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${GMAIL}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message;
    throw Object.assign(new Error(`Gmail : ${detail ?? `HTTP ${res.status}`}`), { status: res.status });
  }
  return (await res.json()) as T;
}

export async function gmailAddress(accessToken: string) {
  return (await gmail<{ emailAddress: string }>(accessToken, "/profile")).emailAddress;
}

async function raw(d: DraftInput & { from?: string }) {
  const t = await getT();
  const node = new MailComposer({
    from: d.from,
    to: d.to,
    bcc: d.bcc || undefined,
    subject: d.subject,
    text: d.text,
    attachments: d.attachments,
    inReplyTo: d.inReplyTo,
    references: d.inReplyTo,
  }).compile();
  // Keep the Bcc line: Gmail uses it to deliver the hidden copy, then removes it.
  node.keepBcc = true;
  const encoded = (await node.build()).toString("base64url");
  // Gmail's simple endpoint refuses large bodies: say so clearly instead of a raw 413.
  if (encoded.length > GMAIL_MAX_RAW)
    throw new Error(
      t(
        "Mail trop lourd pour Gmail ({0} Mo avec les pièces jointes, 4,5 Mo maximum). Compresse ton CV ou retire une pièce jointe dans Paramètres > Message.",
        [(encoded.length / 1024 / 1024).toFixed(1)],
      ),
    );
  return encoded;
}

/** Encoded size above which Gmail's simple (non-upload) endpoint may refuse the message. */
const GMAIL_MAX_RAW = 4.5 * 1024 * 1024;

export async function createGmailDraft(accessToken: string, d: DraftInput) {
  const t = await getT();
  await gmail(accessToken, "/drafts", { message: { raw: await raw(d) } });
  return t("Brouillons (Gmail)");
}

export async function sendGmail(accessToken: string, d: DraftInput) {
  const body = { raw: await raw(d), ...(d.threadId ? { threadId: d.threadId } : {}) };
  return (await gmail<{ id: string }>(accessToken, "/messages/send", body)).id;
}

export async function verifyGoogle(refreshToken: string): Promise<VerifyResult> {
  const t = await getT();
  try {
    const address = await gmailAddress(await googleAccess(refreshToken));
    return { status: "connected", message: t("Connecté à {0}.", [address]) };
  } catch (err) {
    if ((err as { code?: string }).code === "invalid_grant") {
      return { status: "requires_authorization", message: t("Autorisation expirée : reconnecte-toi avec Google.") };
    }
    return { status: "connection_error", message: err instanceof Error ? err.message : String(err) };
  }
}
