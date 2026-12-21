import { getT } from "@/lib/i18n/server";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { checkOAuthState } from "@/lib/email/oauth-state";
import { exchangeGoogleCode, gmailAddress } from "@/lib/email/google";
import { recordVerification, saveCredential } from "@/lib/integrations/credentials";

export async function GET(req: Request) {
  const t = await getT();
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", req.url));
  const url = new URL(req.url);
  const back = (err?: string) =>
    NextResponse.redirect(new URL(`/settings?p=gmail${err ? `&err=${encodeURIComponent(err)}` : ""}`, req.url));

  if (!checkOAuthState(url.searchParams.get("state"), session.user.id, "google")) return back("state");
  if (url.searchParams.get("error")) return back(url.searchParams.get("error") ?? "refus");
  const code = url.searchParams.get("code");
  if (!code) return back("code");
  if (!(url.searchParams.get("scope") ?? "").includes("gmail.compose")) return back("scope");

  try {
    const tokens = await exchangeGoogleCode(code);
    if (!tokens.refresh_token)
      return back(
        t(
          "Google n'a pas renvoyé de jeton durable : retire l'accès Robin sur myaccount.google.com/permissions puis recommence.",
        ),
      );
    const address = await gmailAddress(tokens.access_token);
    await saveCredential(session.user.id, "gmail", tokens.refresh_token, {
      user: address,
      scopes: url.searchParams.get("scope") ?? "",
    });
    await recordVerification(session.user.id, "gmail", {
      status: "connected",
      message: t("Connecté à {0}.", [address]),
    });
    return back();
  } catch (err) {
    console.error(err);
    return back(err instanceof Error ? err.message : t("échange"));
  }
}
