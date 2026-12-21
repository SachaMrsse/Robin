import { T } from "@/lib/i18n/client";
import { Badge } from "@/components/ui/badge";
import type { IntegrationStatus } from "@/lib/integrations/types";

const MAP: Record<IntegrationStatus, { label: string; tone: "success" | "neutral" | "danger" | "warning" }> = {
  connected: { label: "Connecté", tone: "success" },
  not_configured: { label: "Non configuré", tone: "neutral" },
  connection_error: { label: "Erreur de connexion", tone: "danger" },
  invalid_credentials: { label: "Identifiants invalides", tone: "danger" },
  requires_authorization: { label: "Autorisation requise", tone: "warning" },
};

export function StatusBadge({ status, untested }: { status: IntegrationStatus; untested?: boolean }) {
  if (untested)
    return (
      <Badge tone="warning">
        <T>Non testé</T>
      </Badge>
    );
  const s = MAP[status];
  return (
    <Badge tone={s.tone}>
      <span className="size-1.5 rounded-full bg-current" />
      <T>{s.label}</T>
    </Badge>
  );
}
