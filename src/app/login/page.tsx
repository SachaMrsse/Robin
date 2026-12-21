import { getT } from "@/lib/i18n/server";
import { redirect } from "next/navigation";
import { HalftoneRobin } from "@/components/brand/halftone-robin";
import { Logo } from "@/components/brand/logo";
import { signupOpen } from "@/lib/auth/owner";
import { getSession } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const t = await getT();
  if (await getSession()) redirect("/");
  const allowSignup = await signupOpen();
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Poster side: cream halftone robin on robin orange, like the printed poster the brand comes from. */}
      <section className="relative isolate m-3 hidden flex-col overflow-hidden rounded-3xl bg-primary p-10 text-primary-foreground lg:flex">
        <div className="flex items-start justify-between text-[12px] leading-snug">
          <span className="font-mono tracking-[0.14em] uppercase opacity-80">{t("Trame n° 01")}</span>
          <span className="text-right">
            <span className="font-medium">{t("Rouge-gorge familier | Erithacus rubecula")}</span>
            <br />
            <span className="opacity-70">{t("Écris avant qu'ils publient")}</span>
          </span>
        </div>
        <HalftoneRobin mono className="pointer-events-none absolute inset-x-0 top-[12%] -z-10 mx-auto h-[70%] w-auto" />
        <p className="mt-auto font-display text-[7.5rem] leading-[0.85]">{t("Robin")}</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <Logo className="mb-10 text-5xl lg:hidden" />
          <h1 className="mb-8 font-display text-4xl leading-tight tracking-tight">
            {t("Le bon message, à la bonne personne, avant tout le monde.")}
          </h1>
          <LoginForm allowSignup={allowSignup} />
          <p className="mt-8 text-xs text-muted-foreground">
            {t("Tes données restent sur ton serveur. Aucun compte externe n'est requis.")}
          </p>
        </div>
      </section>
    </main>
  );
}
