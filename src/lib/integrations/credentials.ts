import { getT } from "@/lib/i18n/server";
import "server-only";
import { and, eq } from "drizzle-orm";
import { getOwnerId } from "@/lib/auth/owner";
import { detectClaudeCli } from "@/lib/ai/providers/claude-cli";
import { decryptSecret, encryptSecret, secretHint } from "@/lib/crypto";
import { db, schema } from "@/lib/db";
import { getIntegration, hasCredentials, type IntegrationDefinition } from "./registry";
import type { IntegrationStatus, ResolvedCredential, VerifyResult } from "./types";

const { integrationCredentials: ic } = schema;

async function findRow(userId: string, provider: string) {
  const rows = await db
    .select()
    .from(ic)
    .where(and(eq(ic.userId, userId), eq(ic.provider, provider)))
    .limit(1);
  return rows[0];
}

/**
 * Resolution order: secret saved by this user in Settings (with the user's own
 * config), then the server env (owner only, with the env config only).
 * A server secret is never paired with user-supplied URLs or hosts, so nobody
 * can redirect the operator's token or password to another server.
 */
export async function resolveCredential(userId: string, def: IntegrationDefinition): Promise<ResolvedCredential> {
  const row = await findRow(userId, def.id);
  const owner = (await getOwnerId()) === userId;
  const savedConfig = (row?.config ?? {}) as Record<string, string>;
  const envConfig = () =>
    Object.fromEntries(def.fields.map((f) => [f.key, process.env[f.envVar] || f.defaultValue || ""]));

  if (row?.encryptedSecret) {
    const config = Object.fromEntries(def.fields.map((f) => [f.key, savedConfig[f.key] || f.defaultValue || ""]));
    try {
      return { secret: decryptSecret(row.encryptedSecret), config, source: "user", ownerAccess: owner };
    } catch {
      return { secret: null, config, source: "user", unreadable: true, ownerAccess: owner };
    }
  }

  if (!owner) {
    // Non-owners only get their own non-secret settings (e.g. a model name).
    const config = Object.fromEntries(def.fields.map((f) => [f.key, savedConfig[f.key] || f.defaultValue || ""]));
    return { secret: null, config, source: null, ownerAccess: false };
  }

  const env = def.envSecret ? process.env[def.envSecret] : undefined;
  if (env) return { secret: env, config: envConfig(), source: "env", ownerAccess: true };
  // No secret anywhere: show the saved values (or env defaults) so the form stays filled.
  const config = Object.fromEntries(
    def.fields.map((f) => [f.key, savedConfig[f.key] || process.env[f.envVar] || f.defaultValue || ""]),
  );
  return { secret: null, config, source: null, ownerAccess: true };
}

export interface IntegrationView {
  id: string;
  status: IntegrationStatus;
  source: "user" | "env" | null;
  secretHint: string | null;
  config: Record<string, string>;
  lastCheckedAt: string | null;
  lastMessage: string | null;
}

export async function getIntegrationView(userId: string, def: IntegrationDefinition): Promise<IntegrationView> {
  const t = await getT();
  const row = await findRow(userId, def.id);
  const resolved = def.available ? await resolveCredential(userId, def) : null;
  if (resolved?.unreadable) {
    return {
      id: def.id,
      status: "connection_error",
      source: "user",
      secretHint: row?.secretHint ?? null,
      config: resolved.config,
      lastCheckedAt: row?.lastCheckedAt?.toISOString() ?? null,
      lastMessage: t("Clé illisible : ENCRYPTION_KEY a changé. Retire la clé puis saisis-la à nouveau."),
    };
  }
  const ready = resolved ? hasCredentials(def, resolved, Boolean(resolved.ownerAccess)) : false;
  // The owner's local Claude subscription connects itself: no button to press.
  if (def.id === "claude-cli" && ready && (!row || row.status !== "connected")) {
    const version = await detectClaudeCli();
    if (version) {
      return {
        id: def.id,
        status: "connected",
        source: "env",
        secretHint: null,
        config: resolved?.config ?? {},
        lastCheckedAt: null,
        lastMessage: t("Détecté automatiquement sur cette machine ({0}).", [version]),
      };
    }
  }
  return {
    id: def.id,
    status: ready ? (row?.status ?? "not_configured") : "not_configured",
    source: ready ? (resolved?.source ?? "env") : null,
    secretHint: row?.secretHint ?? (resolved?.source === "env" ? "variable d'environnement" : null),
    config: resolved?.config ?? {},
    lastCheckedAt: row?.lastCheckedAt?.toISOString() ?? null,
    lastMessage: row?.lastError ?? null,
  };
}

export async function saveCredential(
  userId: string,
  provider: string,
  secret: string | null,
  config: Record<string, string>,
) {
  const values = {
    userId,
    provider,
    config,
    ...(secret ? { encryptedSecret: encryptSecret(secret), secretHint: secretHint(secret) } : {}),
    status: "not_configured" as const,
    lastError: null,
  };
  await db
    .insert(ic)
    .values(values)
    .onConflictDoUpdate({ target: [ic.userId, ic.provider], set: { ...values, updatedAt: new Date() } });
}

export async function deleteCredential(userId: string, provider: string) {
  await db.delete(ic).where(and(eq(ic.userId, userId), eq(ic.provider, provider)));
}

export async function recordVerification(userId: string, provider: string, result: VerifyResult) {
  await db
    .insert(ic)
    .values({
      userId,
      provider,
      status: result.status,
      lastError: result.message,
      lastCheckedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [ic.userId, ic.provider],
      set: { status: result.status, lastError: result.message, lastCheckedAt: new Date() },
    });
}

export async function verifyIntegration(userId: string, provider: string): Promise<VerifyResult> {
  const t = await getT();
  const def = getIntegration(provider);
  if (!def?.available || !def.verify) {
    return { status: "connection_error", message: t("Intégration pas encore disponible.") };
  }
  const cred = await resolveCredential(userId, def);
  if (cred.unreadable) {
    const result: VerifyResult = {
      status: "connection_error",
      message: t("Clé illisible : ENCRYPTION_KEY a changé. Retire la clé puis saisis-la à nouveau."),
    };
    await recordVerification(userId, provider, result);
    return result;
  }
  if (!hasCredentials(def, cred, Boolean(cred.ownerAccess))) {
    const result: VerifyResult = def.requiresSecret
      ? { status: "connection_error", message: t("Aucune clé configurée.") }
      : await def.verify(cred);
    await recordVerification(userId, provider, result);
    return result;
  }
  const { refreshToken, ...result } = (await def.verify(cred)) as VerifyResult & { refreshToken?: string };
  // OAuth providers may rotate their refresh token on every use: keep the new one.
  if (refreshToken && refreshToken !== cred.secret && cred.source === "user") {
    await rotateSecret(userId, provider, refreshToken);
  }
  await recordVerification(userId, provider, result);
  return result;
}

export class MissingIntegrationError extends Error {}

/** Returns a usable credential or throws a message that tells the user what to connect. */
export async function requireCredential(userId: string, provider: string): Promise<ResolvedCredential> {
  const def = getIntegration(provider);
  if (!def) throw new MissingIntegrationError(`Intégration inconnue : ${provider}`);
  const cred = await resolveCredential(userId, def);
  if (cred.unreadable || !hasCredentials(def, cred, Boolean(cred.ownerAccess))) {
    throw new MissingIntegrationError(`Connecte d'abord ${def.name} dans Key & Connect.`);
  }
  return cred;
}

/** Replaces a stored secret without touching status or config (e.g. a rotated OAuth refresh token). */
export async function rotateSecret(userId: string, provider: string, secret: string) {
  await db
    .update(ic)
    .set({ encryptedSecret: encryptSecret(secret), secretHint: secretHint(secret), updatedAt: new Date() })
    .where(and(eq(ic.userId, userId), eq(ic.provider, provider)));
}
