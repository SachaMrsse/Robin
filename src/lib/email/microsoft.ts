import { getT } from "@/lib/i18n/server";
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { VerifyResult } from "@/lib/integrations/types";
import type { DraftInput } from "./imap";

// Outlook / Microsoft 365 through Microsoft Graph, OAuth 2.0 authorization code flow with PKCE,
// delegated permissions only (the signed-in user's own mailbox, never an app-wide access).
// Microsoft turned off password logins for IMAP in 2024, so this is the only reliable way in.
//
// Scopes: User.Read (who is connected), Mail.ReadWrite (read the inbox and create drafts),
// Mail.Send (send, always after an explicit click), offline_access (refresh token).
// Tokens never leave the server: the refresh token is stored encrypted (AES-256-GCM),
// access tokens live only for the duration of a request.
//
// Each self-hosted instance registers its own app in Microsoft Entra, see docs/integrations.md.

const GRAPH = "https://graph.microsoft.com/v1.0";
const MICROSOFT_SCOPES = "offline_access User.Read Mail.ReadWrite Mail.Send";

/** Work or school accounts only by default; "common" also accepts personal Outlook accounts. */
function tenant() {
  const item = process.env.MICROSOFT_TENANT_ID?.trim();
  return item && /^[\w.-]+$/.test(item) ? item : "organizations";
}
const authority = () => `https://login.microsoftonline.com/${tenant()}/oauth2/v2.0`;

/** What is missing in the server configuration, in words, or null when ready. */
export function microsoftConfigError(): string | null {
  const missing = ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"].filter((k) => !process.env[k]?.trim());
  if (missing.length) return `Variables manquantes dans .env.local : ${missing.join(", ")}.`;
  if (process.env.MICROSOFT_TENANT_ID && !/^[\w.-]+$/.test(process.env.MICROSOFT_TENANT_ID.trim()))
    return "MICROSOFT_TENANT_ID invalide (un GUID, un domaine, « organizations » ou « common »).";
  return null;
}

export function microsoftConfigured() {
  return microsoftConfigError() === null;
}

export function microsoftRedirectUri() {
  const explicit = process.env.MICROSOFT_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/oauth/microsoft/callback`;
}

/** PKCE (RFC 7636): a one-time verifier kept server-side in an httpOnly cookie, its hash sent to Microsoft. */
export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function microsoftAuthUrl(state: string, codeChallenge: string) {
  const p = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID ?? "",
    response_type: "code",
    redirect_uri: microsoftRedirectUri(),
    response_mode: "query",
    scope: MICROSOFT_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${authority()}/authorize?${p}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${authority()}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MICROSOFT_CLIENT_ID ?? "",
      client_secret: process.env.MICROSOFT_CLIENT_SECRET ?? "",
      scope: MICROSOFT_SCOPES,
      ...params,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as TokenResponse;
  if (!res.ok || json.error) {
    throw Object.assign(new Error(json.error_description?.split("\r\n")[0] || json.error || `HTTP ${res.status}`), {
      code: json.error,
    });
  }
  return json;
}

export function exchangeCode(code: string, codeVerifier: string) {
  return tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: microsoftRedirectUri(),
    code_verifier: codeVerifier,
  });
}

/** Returns a fresh access token and the (possibly rotated) refresh token. */
export async function refreshAccess(refreshToken: string) {
  const tokens2 = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });
  return { accessToken: tokens2.access_token, refreshToken: tokens2.refresh_token ?? refreshToken };
}

/** A Graph error with its HTTP status and Graph code, e.g. 401 InvalidAuthenticationToken. */
export class GraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

const GRAPH_MESSAGES: Record<number, string> = {
  401: "Session Microsoft expirée : reconnecte Outlook dans Key & Connect.",
  403: "Microsoft refuse l'accès : ton organisation bloque peut-être cette application (consentement administrateur requis).",
  404: "Message introuvable (déplacé ou supprimé).",
  413: "Mail trop lourd pour Microsoft Graph.",
};

/** Calls Graph with the user's token. Waits and retries on 429/503 as Microsoft asks (Retry-After). */
async function graph<T>(accessToken: string, path: string, init?: RequestInit, attempt = 0): Promise<T> {
  const t = await getT();
  const res = await fetch(`${GRAPH}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  if ((res.status === 429 || res.status === 503) && attempt < 2) {
    const wait = Math.min(Number(res.headers.get("retry-after")) || 2 ** attempt * 2, 20);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return graph<T>(accessToken, path, init, attempt + 1);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    const message =
      res.status === 429 || res.status === 503
        ? t("Microsoft limite les requêtes pour l'instant. Réessaie dans une minute.")
        : (GRAPH_MESSAGES[res.status] ?? `Microsoft Graph : ${body?.error?.message ?? `HTTP ${res.status}`}`);
    throw new GraphError(message, res.status, body?.error?.code);
  }
  // sendMail answers 202 with an empty body.
  if (res.status === 202 || res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function microsoftMe(accessToken: string) {
  return graph<{ mail: string | null; userPrincipalName: string; displayName: string | null }>(
    accessToken,
    "/me?$select=mail,userPrincipalName,displayName",
  );
}

export async function verifyMicrosoft(refreshToken: string): Promise<VerifyResult & { refreshToken?: string }> {
  const t = await getT();
  try {
    const tokens2 = await refreshAccess(refreshToken);
    const me = await microsoftMe(tokens2.accessToken);
    return {
      status: "connected",
      message: t("Connecté à {0}.", [me.mail ?? me.userPrincipalName]),
      refreshToken: tokens2.refreshToken,
    };
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "invalid_grant" || (err instanceof GraphError && err.status === 401)) {
      return { status: "requires_authorization", message: t("Autorisation expirée : reconnecte-toi avec Microsoft.") };
    }
    return { status: "connection_error", message: err instanceof Error ? err.message : String(err) };
  }
}

// Graph caps one request near 4 MB, and attachments travel in base64 (a third larger).
const OUTLOOK_MAX_REQUEST = 4 * 1024 * 1024;
const REQUEST_OVERHEAD = 64 * 1024;
const base64Size = (bytes: number) => Math.ceil(bytes / 3) * 4;

function checkSize(d: DraftInput) {
  const size = (d.attachments ?? []).reduce((n, a) => n + a.content.length, 0);
  if (base64Size(size) + REQUEST_OVERHEAD > OUTLOOK_MAX_REQUEST) {
    throw new Error(
      `Pièces jointes trop lourdes pour Outlook (${(size / 1024 / 1024).toFixed(1)} Mo, environ 2,9 Mo maximum). Compresse le PDF ou utilise Gmail.`,
    );
  }
}

/** The Graph message resource for a draft or an email to send. HTML only when the caller sanitized it. */
function graphMessage(d: DraftInput & { html?: string }) {
  return {
    subject: d.subject,
    body: d.html ? { contentType: "HTML", content: d.html } : { contentType: "Text", content: d.text },
    // One entry per address: "a@x.fr, b@y.fr" becomes two recipients.
    toRecipients: (d.to ?? "")
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map((address) => ({ emailAddress: { address } })),
    bccRecipients: d.bcc ? [{ emailAddress: { address: d.bcc } }] : [],
    attachments: (d.attachments ?? []).map((a) => ({
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: a.filename,
      contentBytes: a.content.toString("base64"),
    })),
  };
}

/** Creates a draft in the Outlook Drafts folder (attachments of about 2.9 MB at most in total). */
export async function createOutlookDraft(accessToken: string, d: DraftInput) {
  const t = await getT();
  checkSize(d);
  await graph(accessToken, "/me/messages", { method: "POST", body: JSON.stringify(graphMessage(d)) });
  return t("Brouillons (Outlook)");
}

/** Sends from the connected account (POST /me/sendMail) and keeps a copy in Sent Items. */
export async function sendOutlookMail(accessToken: string, d: DraftInput & { html?: string }) {
  checkSize(d);
  await graph(accessToken, "/me/sendMail", {
    method: "POST",
    body: JSON.stringify({ message: graphMessage(d), saveToSentItems: true }),
  });
}

// --- Inbox ---
