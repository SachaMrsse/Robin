import { getT } from "@/lib/i18n/server";
import "server-only";
import { ImapFlow } from "imapflow";
import { createTransport } from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import type { VerifyResult } from "@/lib/integrations/types";

// Email via IMAP + app password: works with Gmail, Outlook, iCloud, Fastmail...
// Robin only creates DRAFTS (IMAP APPEND to the Drafts folder) and reads
// the inbox to detect replies. It never sends: you send from your mail app.

export interface EmailConnection {
  host: string;
  port: number;
  user: string;
  password: string;
}

export const EMAIL_PRESETS: Record<string, { host: string; port: number; help: string }> = {
  gmail: {
    host: "imap.gmail.com",
    port: 993,
    help: "Gmail : active la validation en 2 étapes, puis crée un mot de passe d'application sur myaccount.google.com/apppasswords.",
  },
  outlook: {
    host: "outlook.office365.com",
    port: 993,
    help: "Outlook et Microsoft 365 : Microsoft n'accepte plus les mots de passe en IMAP (connexion OAuth nécessaire, pas encore disponible). Préfère Gmail pour l'instant.",
  },
  icloud: {
    host: "imap.mail.me.com",
    port: 993,
    help: "iCloud : mot de passe d'application depuis account.apple.com.",
  },
};

const MICROSOFT_DOMAINS = /@(outlook|hotmail|live|msn)\.[a-z.]+$/i;
const DOMAIN_PRESETS: [RegExp, keyof typeof EMAIL_PRESETS][] = [
  [/@(gmail|googlemail)\.com$/i, "gmail"],
  [MICROSOFT_DOMAINS, "outlook"],
  [/@(icloud|me|mac)\.com$/i, "icloud"],
];

/**
 * Builds the IMAP connection from the saved settings. When the server field was left
 * on its default, the server is deduced from the address (Gmail, Outlook, iCloud).
 */
export function connectionFrom(config: Record<string, string>, password: string): EmailConnection {
  const user = config.user ?? "";
  const preset = DOMAIN_PRESETS.find(([re]) => re.test(user))?.[1];
  const custom = config.host && config.host !== EMAIL_PRESETS.gmail.host ? config.host : null;
  return {
    host: custom ?? (preset ? EMAIL_PRESETS[preset].host : EMAIL_PRESETS.gmail.host),
    port: Number(config.port) || 993,
    user,
    password,
  };
}

const isMicrosoft = (conn: EmailConnection) =>
  conn.host.includes("office365") || conn.host.includes("outlook") || MICROSOFT_DOMAINS.test(conn.user);

function client(conn: EmailConnection) {
  return new ImapFlow({
    host: conn.host,
    port: conn.port,
    secure: true,
    auth: { user: conn.user, pass: conn.password },
    logger: false,
  });
}

async function findDrafts(c: ImapFlow): Promise<string | null> {
  const boxes = await c.list();
  return boxes.find((b) => b.specialUse === "\\Drafts")?.path ?? null;
}

export async function verifyEmail(conn: EmailConnection): Promise<VerifyResult> {
  const t = await getT();
  const c = client(conn);
  try {
    await c.connect();
    const drafts = await findDrafts(c);
    await c.logout();
    if (!drafts) {
      return { status: "connection_error", message: t("Connecté, mais aucun dossier Brouillons trouvé.") };
    }
    return { status: "connected", message: t("Connecté à {0}. Brouillons : {1}.", [conn.user, drafts]) };
  } catch (err) {
    const e = err as { authenticationFailed?: boolean; message?: string };
    c.close();
    if (e.authenticationFailed && isMicrosoft(conn)) {
      return {
        status: "requires_authorization",
        message: t(
          "Microsoft refuse les mots de passe en IMAP depuis septembre 2024 (Outlook, Hotmail et la plupart des adresses d'école). Il faut une connexion OAuth, pas encore disponible dans Robin : utilise une adresse Gmail en attendant.",
        ),
      };
    }
    if (e.authenticationFailed) {
      return {
        status: "invalid_credentials",
        message: t(
          "Identifiants refusés. Avec Gmail, il faut un mot de passe d'application, pas ton mot de passe habituel.",
        ),
      };
    }
    return { status: "connection_error", message: `Connexion IMAP impossible : ${e.message ?? String(err)}` };
  }
}

export interface DraftInput {
  to: string;
  /** Hidden copy, kept in the draft so it is used when the draft is sent. */
  bcc?: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
  /** A reply in an existing conversation: the Message-ID it answers, and Gmail's thread. */
  inReplyTo?: string;
  threadId?: string;
}

/** Saves a draft in the mailbox. Returns the Drafts folder used. */
export async function createDraft(conn: EmailConnection, draft: DraftInput): Promise<string> {
  const t = await getT();
  const node = new MailComposer({
    from: conn.user,
    to: draft.to,
    bcc: draft.bcc || undefined,
    subject: draft.subject,
    text: draft.text,
    attachments: draft.attachments,
  }).compile();
  // A draft keeps its Bcc line, otherwise the hidden copy is lost when it is sent later.
  node.keepBcc = true;
  const raw = await node.build();

  const c = client(conn);
  await c.connect();
  try {
    const drafts = await findDrafts(c);
    if (!drafts) throw new Error(t("Aucun dossier Brouillons trouvé."));
    await c.append(drafts, raw, ["\\Draft"]);
    return drafts;
  } finally {
    await c.logout().catch(() => c.close());
  }
}

// Known providers whose SMTP server is not simply "imap." -> "smtp." on port 465.
const SMTP_SERVERS: Record<string, { host: string; port: number }> = {
  "outlook.office365.com": { host: "smtp.office365.com", port: 587 },
  "imap-mail.outlook.com": { host: "smtp-mail.outlook.com", port: 587 },
  "imap.mail.me.com": { host: "smtp.mail.me.com", port: 587 },
};

/** SMTP server next to an IMAP one: imap.gmail.com -> smtp.gmail.com:465; otherwise the same host on 587 (STARTTLS). */
function smtpFor(imapHost: string): { host: string; port: number } {
  const h = imapHost.trim().toLowerCase();
  if (SMTP_SERVERS[h]) return SMTP_SERVERS[h];
  if (h.startsWith("imap.")) return { host: h.replace(/^imap\./, "smtp."), port: 465 };
  return { host: h, port: 587 };
}

/** Sends the email through the mailbox's SMTP server, with the same app password. Returns the message id. */
export async function sendMail(conn: EmailConnection, mail: DraftInput & { from?: string }): Promise<string> {
  const smtp = smtpFor(conn.host);
  const transport = createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    requireTLS: smtp.port !== 465,
    auth: { user: conn.user, pass: conn.password },
  });
  const info = await transport.sendMail({
    from: mail.from ?? conn.user,
    to: mail.to,
    bcc: mail.bcc || undefined,
    subject: mail.subject,
    text: mail.text,
    attachments: mail.attachments,
  });
  return info.messageId;
}
