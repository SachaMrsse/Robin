import { getT } from "@/lib/i18n/server";
import "server-only";

// Hunter.io API v2 (https://hunter.io/api-documentation/v2).
// Costs: a domain search with results = 1 search (or 1 credit per address on some plans), a verification = 0.5 credit, /account is free.
const BASE = "https://api.hunter.io/v2";

export class HunterError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(apiKey: string, path: string, params: Record<string, string | number | undefined>) {
  const t = await getT();
  const url = new URL(`${BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  // Key in a header, never in the URL (URLs end up in logs).
  const res = await fetch(url, { headers: { "X-API-KEY": apiKey }, signal: AbortSignal.timeout(30_000) });
  if (res.status === 202) throw new HunterError("Vérification en cours chez Hunter, réessaie dans un instant.", 202);
  const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: { details?: string }[] };
  if (!res.ok) {
    const detail = json.errors?.[0]?.details;
    const msg =
      res.status === 401
        ? t("Hunter a refusé la clé.")
        : res.status === 429
          ? t("Quota Hunter épuisé pour ce mois.")
          : res.status === 403
            ? t("Trop de requêtes Hunter, réessaie dans une minute.")
            : `Hunter : ${detail ?? `HTTP ${res.status}`}`;
    throw new HunterError(msg, res.status);
  }
  return json.data as T;
}

export interface HunterAccount {
  plan_name: string;
  reset_date: string;
  requests: {
    searches: { used: number; available: number };
    verifications: { used: number; available: number };
    credits?: { used: number; available: number };
  };
}

export function hunterAccount(apiKey: string) {
  return call<HunterAccount>(apiKey, "account", {});
}

export interface HunterEmail {
  value: string;
  type: "personal" | "generic";
  provenance?: "found" | "inferred";
  confidence: number;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  seniority: string | null;
  department: string | null;
  linkedin: string | null;
  sources: { domain: string; uri: string; extracted_on: string; still_on_page: boolean }[];
  verification: { date: string | null; status: string | null } | null;
}

export interface VerifierResult {
  status: "valid" | "invalid" | "accept_all" | "webmail" | "disposable" | "unknown";
  score: number;
}

export function verifyAddress(apiKey: string, email: string) {
  return call<VerifierResult>(apiKey, "email-verifier", { email });
}

/**
 * Maps a Hunter result to Robin email statuses. Only a "valid" verification
 * makes an address "verified"; an inferred (pattern-based) address stays "guessed".
 */
export function emailStatusFromHunter(e: Pick<HunterEmail, "provenance" | "verification">) {
  if (e.verification?.status === "valid") return "verified";
  if (e.verification?.status === "invalid") return "invalid";
  if (e.provenance === "inferred") return "guessed";
  return "found";
}

export function emailStatusFromVerifier(status: VerifierResult["status"], previous: string) {
  if (status === "valid") return "verified";
  if (status === "invalid") return "invalid";
  return previous === "verified" ? "found" : previous;
}

export interface EmailFinderResult {
  email: string | null;
  score: number | null;
  position: string | null;
  linkedin_url: string | null;
  verification: { date: string | null; status: string | null } | null;
}

/** One named person's address (Hunter charges 1 credit only when it finds one). */
export function emailFinder(apiKey: string, p: { domain: string; firstName: string; lastName: string }) {
  return call<EmailFinderResult>(apiKey, "email-finder", {
    domain: p.domain,
    first_name: p.firstName,
    last_name: p.lastName,
  });
}
