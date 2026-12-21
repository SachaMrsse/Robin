"use client";

import { useT } from "@/lib/i18n/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { authClient } from "@/lib/auth/client";

export function LoginForm({ allowSignup }: { allowSignup: boolean }) {
  const t = useT();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const { error } =
      mode === "signin"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: String(form.get("name") || email) });
    setPending(false);
    if (error) {
      setError(error.message ?? t("Échec de la connexion."));
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="text-lg font-semibold tracking-tight">
        {mode === "signin" ? "Connexion" : t("Créer ton compte")}
      </h1>
      {mode === "signup" && (
        <div className="space-y-1.5">
          <Label htmlFor="name">{t("Nom")}</Label>
          <Input id="name" name="name" autoComplete="name" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="email">{t("Email")}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">{t("Mot de passe")}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
        />
        {mode === "signup" && <p className="text-xs text-muted-foreground">{t("10 caractères minimum.")}</p>}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button type="submit" variant="ink" className="w-full" disabled={pending}>
        {pending ? "…" : mode === "signin" ? t("Se connecter") : t("Créer le compte")}
      </Button>
      {allowSignup && (
        <button
          type="button"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
        >
          {mode === "signin" ? t("Premier lancement ? Créer un compte") : t("J'ai déjà un compte")}
        </button>
      )}
    </form>
  );
}
