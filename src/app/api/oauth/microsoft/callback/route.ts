import { getT } from "@/lib/i18n/server";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { exchangeCode, microsoftMe } from "@/lib/email/microsoft";
import { recordVerification, saveCredential } from "@/lib/integrations/credentials";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: Request) {
  const t = await getT();
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", req.url));
  const url = new URL(req.url);
  const back = (err?: string) =>
    NextResponse.redirect(new URL(`/settings?p=outlook${err ? `&err=${encodeURIComponent(err)}` : ""}`, req.url));

  // One-time values: read, then deleted whatever happens next.
  const jar = await cookies();
  const expected = jar.get("ms_oauth_state")?.value;
  const verifier = jar.get("ms_oauth_pkce")?.value;
  jar.delete({ name: "ms_oauth_state", path: "/api/oauth/microsoft" });
  jar.delete({ name: "ms_oauth_pkce", path: "/api/oauth/microsoft" });

  // The state must match this browser's cookie, and the cookie must belong to the signed-in user.
  const got = `${url.searchParams.get("state") ?? ""}.${session.user.id}`;
  if (!expected || !verifier || !same(got, expected))
    return back(t("Lien de connexion expiré ou invalide. Relance « Se connecter avec Microsoft »."));
  if (url.searchParams.get("error")) {
    const desc = url.searchParams.get("error_description") ?? "";
    // AADSTS65001 / 90094: the organization requires an administrator to approve the app.
    if (/AADSTS(65001|90094|90095)/.test(desc))
      return back(t("Ton organisation demande l'accord d'un administrateur pour cette application."));
    return back(desc.split(/\r?\n/)[0] || t("Connexion refusée."));
  }
  const code = url.searchParams.get("code");
  if (!code) return back(t("Microsoft n'a pas renvoyé de code."));

  try {
    const tokens = await exchangeCode(code, verifier);
    if (!tokens.refresh_token) return back(t("Pas de jeton de rafraîchissement (scope offline_access manquant)."));
    const me = await microsoftMe(tokens.access_token);
    const address = me.mail ?? me.userPrincipalName;
    // Only the refresh token is kept, encrypted. The access token is dropped here.
    await saveCredential(session.user.id, "outlook", tokens.refresh_token, { user: address });
    await recordVerification(session.user.id, "outlook", {
      status: "connected",
      message: t("Connecté à {0}.", [address]),
    });
    return back();
  } catch (err) {
    console.error("[outlook] token exchange failed:", err instanceof Error ? err.message : err);
    return back(err instanceof Error ? err.message : t("Échange du code impossible."));
  }
}
