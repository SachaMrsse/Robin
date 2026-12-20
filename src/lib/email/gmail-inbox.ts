import { getT } from "@/lib/i18n/server";
import { bouncedAddresses } from "@/lib/outreach/bounce";
import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getIntegration } from "@/lib/integrations/registry";
import { MissingIntegrationError, recordVerification, resolveCredential } from "@/lib/integrations/credentials";
import { googleAccess } from "./google";

// The Gmail inbox, filtered: only mails sent by a contact of the user, or from the domain of one
// of their companies. Everything else (newsletters, personal mail) never reaches Robin.

const GMAIL_READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const PAGE_SIZE = 20;
const EXPIRED = "Autorisation Gmail expirée : reconnecte-toi avec Google dans Key & Connect.";

// Webmail domains: a contact at gmail.com does not make every gmail.com sender relevant.
const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.fr",
  "live.com",
  "live.fr",
  "yahoo.com",
  "yahoo.fr",
  "icloud.com",
  "me.com",
  "orange.fr",
  "free.fr",
  "wanadoo.fr",
  "laposte.net",
  "proton.me",
  "protonmail.com",
]);

interface TrackedMail {
  id: string;
  threadId: string;
  subject: string;
  snippet: string;
  fromName: string;
  fromAddress: string;
  receivedAt: string;
  unread: boolean;
  company: { id: string; name: string } | null;
  contact: { id: string; name: string } | null;
}

/** Gmail connected, and with the read permission (older connections only had "compose"). */
export async function gmailInboxState(userId: string): Promise<"ready" | "missing" | "needs_read"> {
  const c = await resolveCredential(userId, getIntegration("gmail")!);
  if (!c.secret || c.source !== "user") return "missing";
  // The granted scopes are stored next to the token, outside the integration's form fields.
  const [row] = await db
    .select({ config: schema.integrationCredentials.config })
    .from(schema.integrationCredentials)
    .where(and(eq(schema.integrationCredentials.userId, userId), eq(schema.integrationCredentials.provider, "gmail")));
  const scopes = (row?.config as { scopes?: string } | undefined)?.scopes ?? "";
  return scopes.includes(GMAIL_READ_SCOPE) ? "ready" : "needs_read";
}

async function withGmail<T>(userId: string, fn: (token: string) => Promise<T>): Promise<T> {
  const c = await resolveCredential(userId, getIntegration("gmail")!);
  if (!c.secret || c.source !== "user") throw new MissingIntegrationError("Connecte Gmail dans Key & Connect.");
  let token: string;
  try {
    token = await googleAccess(c.secret);
  } catch (err) {
    if ((err as { code?: string }).code === "invalid_grant") {
      await recordVerification(userId, "gmail", { status: "requires_authorization", message: EXPIRED });
      throw new MissingIntegrationError(EXPIRED);
    }
    throw err;
  }
  return fn(token);
}

async function gmailGet<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${GMAIL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const detail = ((await res.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message;
    throw new Error(`Gmail : ${detail ?? `HTTP ${res.status}`}`);
  }
  return (await res.json()) as T;
}

/** Who counts: every contact address, and the domain of every company that has one. */
async function trackedSenders(userId: string) {
  const rows = await db
    .select({
      contactId: schema.contacts.id,
      contactName: schema.contacts.fullName,
      email: schema.contacts.email,
      companyId: schema.companies.id,
      companyName: schema.companies.name,
      domain: schema.companies.domain,
    })
    .from(schema.contacts)
    .leftJoin(schema.companies, eq(schema.companies.id, schema.contacts.companyId))
    .where(
      and(
        eq(schema.contacts.userId, userId),
        eq(schema.contacts.isDemo, false),
        isNotNull(schema.contacts.email),
        sql`${schema.contacts.emailStatus} <> 'invalid'`,
      ),
    );
  const byEmail = new Map<string, (typeof rows)[number]>();
  const byDomain = new Map<string, { id: string; name: string }>();
  for (const r of rows) {
    const email = r.email!.toLowerCase();
    byEmail.set(email, r);
    const domain = (r.domain || email.split("@")[1] || "").toLowerCase().replace(/^www\./, "");
    if (r.companyId && domain && !FREE_MAIL.has(domain))
      byDomain.set(domain, { id: r.companyId, name: r.companyName! });
  }
  // Domains cover their people; webmail contacts are listed one by one.
  const terms = [...byDomain.keys(), ...[...byEmail.keys()].filter((e) => FREE_MAIL.has(e.split("@")[1] ?? ""))].slice(
    0,
    300,
  );
  return { byEmail, byDomain, terms };
}

const header = (headers: { name: string; value: string }[], name: string) =>
  headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

function parseFrom(raw: string) {
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const address = (m ? m[2] : raw).trim().toLowerCase();
  return { name: (m?.[1] ?? "").trim() || address, address };
}

/** One page of tracked mail, newest first. `pageToken` comes from the previous page. */
export async function listTrackedMail(userId: string, opts: { pageToken?: string; unread?: boolean } = {}) {
  const t = await getT();
  const { byEmail, byDomain, terms } = await trackedSenders(userId);
  if (terms.length === 0) return { items: [] as TrackedMail[], next: null as string | null, tracked: 0 };
  const q = `from:(${terms.join(" OR ")}) -in:sent -in:drafts -in:spam -in:trash${opts.unread ? " is:unread" : ""}`;
  return withGmail(userId, async (token) => {
    const params = new URLSearchParams({ q, maxResults: String(PAGE_SIZE) });
    if (opts.pageToken) params.set("pageToken", opts.pageToken);
    const list = await gmailGet<{ messages?: { id: string }[]; nextPageToken?: string }>(token, `/messages?${params}`);
    const items = await Promise.all(
      (list.messages ?? []).map(async ({ id }) => {
        const m = await gmailGet<{
          id: string;
          threadId: string;
          snippet: string;
          internalDate: string;
          labelIds?: string[];
          payload: { headers: { name: string; value: string }[] };
        }>(token, `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`);
        const from = parseFrom(header(m.payload.headers, "From"));
        const contact = byEmail.get(from.address);
        const company =
          contact?.companyId != null
            ? { id: contact.companyId, name: contact.companyName! }
            : (byDomain.get(from.address.split("@")[1] ?? "") ?? null);
        return {
          id: m.id,
          threadId: m.threadId,
          subject: header(m.payload.headers, "Subject").trim() || t("(sans objet)"),
          snippet: decodeEntities(m.snippet ?? ""),
          fromName: contact?.contactName ?? from.name,
          fromAddress: from.address,
          receivedAt: new Date(Number(m.internalDate)).toISOString(),
          unread: (m.labelIds ?? []).includes("UNREAD"),
          company,
          contact: contact ? { id: contact.contactId, name: contact.contactName } : null,
        } satisfies TrackedMail;
      }),
    );
    return { items, next: list.nextPageToken ?? null, tracked: terms.length };
  });
}

/** Newsletters and notifications are not answers. */
const AUTOMATED = /no-?reply|newsletter|notification|news|marketing|mailer|bounce|digest|updates?$|alerts?$/i;
/** Tracking is opened often: Gmail is asked at most every 5 minutes per user. */
const replyCache = new Map<
  string,
  { replies: Map<string, { mailId: string; at: Date }>; since: number; until: number }
>();

/**
 * The newest mail each tracked company sent after `since`, so Tracking can flag a sent application
 * that got an answer. Metadata only (sender and date), at most 50 messages, and never an error:
 * without Gmail read access, or if Gmail is slow, Tracking simply shows no flags.
 */
export async function repliesByCompany(
  userId: string,
  since: Date,
): Promise<Map<string, { mailId: string; at: Date }>> {
  const hit = replyCache.get(userId);
  if (hit && hit.until > Date.now() && hit.since <= since.getTime()) return hit.replies;
  const replies = new Map<string, { mailId: string; at: Date }>();
  try {
    if ((await gmailInboxState(userId)) !== "ready") return replies;
    const { byEmail, byDomain, terms } = await trackedSenders(userId);
    if (terms.length === 0) return replies;
    const after = Math.floor(since.getTime() / 1000);
    const q = `from:(${terms.join(" OR ")}) after:${after} -in:sent -in:drafts -in:spam -in:trash`;
    await withGmail(userId, async (token) => {
      const list = await gmailGet<{ messages?: { id: string }[] }>(
        token,
        `/messages?${new URLSearchParams({ q, maxResults: "100" })}`,
      );
      // Ten at a time keeps under Gmail's per-user rate limit; one failed message does not hide the rest.
      const ids = (list.messages ?? []).map((m) => m.id);
      const metas: { id: string; internalDate: string; payload: { headers: { name: string; value: string }[] } }[] = [];
      for (let i = 0; i < ids.length; i += 10) {
        const settled = await Promise.allSettled(
          ids
            .slice(i, i + 10)
            .map((id) =>
              gmailGet<(typeof metas)[number]>(token, `/messages/${id}?format=metadata&metadataHeaders=From`),
            ),
        );
        for (const r of settled) if (r.status === "fulfilled") metas.push(r.value);
      }
      for (const m of metas) {
        const address = parseFrom(header(m.payload.headers, "From")).address;
        if (AUTOMATED.test(address.split("@")[0] ?? "")) continue;
        const companyId = byEmail.get(address)?.companyId ?? byDomain.get(address.split("@")[1] ?? "")?.id;
        const at = new Date(Number(m.internalDate));
        const seen = companyId ? replies.get(companyId) : undefined;
        if (companyId && (!seen || seen.at < at)) replies.set(companyId, { mailId: m.id, at });
      }
    });
    replyCache.set(userId, { replies, since: since.getTime(), until: Date.now() + 5 * 60_000 });
  } catch {
    // Tracking must load even when Gmail does not answer.
  }
  return replies;
}

/**
 * The last email sent to this address, to answer in the same conversation: Gmail's thread id and
 * the Message-ID header. Null when Gmail cannot read the Sent folder or nothing was sent.
 */
export async function findSentThread(userId: string, to: string) {
  try {
    if ((await gmailInboxState(userId)) !== "ready") return null;
    return await withGmail(userId, async (token) => {
      const list = await gmailGet<{ messages?: { id: string; threadId: string }[] }>(
        token,
        `/messages?${new URLSearchParams({ q: `in:sent to:${to}`, maxResults: "1" })}`,
      );
      const hit = list.messages?.[0];
      if (!hit) return null;
      const m = await gmailGet<{ payload: { headers: { name: string; value: string }[] } }>(
        token,
        `/messages/${hit.id}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=Subject`,
      );
      return {
        threadId: hit.threadId,
        messageId: header(m.payload.headers, "Message-ID") || undefined,
        subject: header(m.payload.headers, "Subject"),
      };
    });
  } catch {
    return null;
  }
}

const decodeEntities = (s: string) =>
  s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

interface Part {
  mimeType: string;
  body?: { data?: string };
  parts?: Part[];
  headers?: { name: string; value: string }[];
}

function findBody(p: Part, type: string): string | null {
  if (p.mimeType === type && p.body?.data) return Buffer.from(p.body.data, "base64url").toString("utf8");
  for (const c of p.parts ?? []) {
    const hit = findBody(c, type);
    if (hit) return hit;
  }
  return null;
}

export const isGmailId = (id: string) => /^[a-f0-9]{10,32}$/i.test(id);

/** One message, only if it comes from a tracked sender (no reading arbitrary mail by id). */
export async function getTrackedMail(userId: string, id: string) {
  const t = await getT();
  const { byEmail, byDomain } = await trackedSenders(userId);
  return withGmail(userId, async (token) => {
    const m = await gmailGet<{ id: string; threadId: string; internalDate: string; payload: Part }>(
      token,
      `/messages/${id}?format=full`,
    );
    const headers = m.payload.headers ?? [];
    const from = parseFrom(header(headers, "From"));
    const contact = byEmail.get(from.address);
    const company =
      contact?.companyId != null
        ? { id: contact.companyId, name: contact.companyName! }
        : (byDomain.get(from.address.split("@")[1] ?? "") ?? null);
    if (!contact && !company) return null;
    const html = findBody(m.payload, "text/html");
    return {
      subject: header(headers, "Subject").trim() || t("(sans objet)"),
      fromName: contact?.contactName ?? from.name,
      fromAddress: from.address,
      to: header(headers, "To"),
      receivedAt: new Date(Number(m.internalDate)).toISOString(),
      body: html
        ? { contentType: "html" as const, content: html }
        : { contentType: "text" as const, content: findBody(m.payload, "text/plain") ?? "" },
      webLink: `https://mail.google.com/mail/u/0/#all/${m.threadId}`,
      company,
    };
  });
}

/**
 * Addresses Gmail could not deliver to in the last `days` days, read from the
 * "Delivery Status Notification" mails (mailer-daemon). Empty when Gmail cannot read.
 */
export async function bouncedSince(userId: string, days = 60): Promise<string[]> {
  try {
    if ((await gmailInboxState(userId)) !== "ready") return [];
    return await withGmail(userId, async (token) => {
      const list = await gmailGet<{ messages?: { id: string }[] }>(
        token,
        `/messages?${new URLSearchParams({ q: `from:(mailer-daemon OR postmaster) newer_than:${days}d`, maxResults: "50" })}`,
      );
      const found = await Promise.allSettled(
        (list.messages ?? []).map((m) =>
          gmailGet<{ snippet?: string; payload: { headers: { name: string; value: string }[] } }>(
            token,
            `/messages/${m.id}?format=metadata&metadataHeaders=X-Failed-Recipients`,
          ),
        ),
      );
      return [
        ...new Set(
          found.flatMap((r) =>
            r.status === "fulfilled"
              ? bouncedAddresses(header(r.value.payload.headers, "X-Failed-Recipients"), r.value.snippet ?? "")
              : [],
          ),
        ),
      ];
    });
  } catch {
    return [];
  }
}

/**
 * repliesByCompany, but a page never waits more than `ms` for Gmail: past that it shows without
 * replies, and the read keeps going in the background to fill the cache for the next visit.
 */
export function repliesWithin(userId: string, since: Date, ms = 2500) {
  return Promise.race([
    repliesByCompany(userId, since),
    new Promise<Map<string, { mailId: string; at: Date }>>((done) => setTimeout(() => done(new Map()), ms)),
  ]);
}
