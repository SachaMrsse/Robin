"use client";

import { useT } from "@/lib/i18n/client";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

export function SignOutButton() {
  const t = useT();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="danger"
      onClick={async () => {
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      {t("Se déconnecter")}
    </Button>
  );
}
