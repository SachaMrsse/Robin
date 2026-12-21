"use client";

import { useT } from "@/lib/i18n/client";
import { FileText } from "lucide-react";
import { useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { deleteResumeAction, setDefaultResumeAction } from "./actions";

export interface ResumeItem {
  id: string;
  label: string;
  sizeKb: number;
  isDefault: boolean;
  chars: number;
  preview: string;
}

export function ResumeList({ items }: { items: ResumeItem[] }) {
  const t = useT();
  const [pending, start] = useTransition();
  if (items.length === 0) return null;
  return (
    <ul className="divide-y divide-dotted divide-border rounded-2xl ring-1 ring-border/60">
      {items.map((r) => (
        <li key={r.id} className="p-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex min-w-0 grow basis-56 items-center gap-3">
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate text-sm font-medium" title={t(r.label)}>
                {t(r.label)}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("{0} Ko", [r.sizeKb])}</span>
              {r.isDefault && <Badge tone="primary">{t("Par défaut")}</Badge>}
              {r.chars === 0 && <Badge tone="warning">{t("Texte illisible")}</Badge>}
            </div>
            <div className="flex shrink-0 gap-1">
              {!r.isDefault && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => start(() => setDefaultResumeAction(r.id))}
                >
                  {t("Définir par défaut")}
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                disabled={pending}
                onClick={() => start(() => deleteResumeAction(r.id))}
              >
                {t("Supprimer")}
              </Button>
            </div>
          </div>
          {r.chars > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-muted-foreground">
                {t("Voir ce que Robin a retenu du CV")}
              </summary>
              <p className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                {r.preview}
              </p>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
