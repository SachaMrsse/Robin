"use client";

import { useT } from "@/lib/i18n/client";
import { useTransition } from "react";
import { toggleFollowAction } from "@/app/(app)/companies/actions";
import { PixelRobin } from "@/components/brand/pixel-robin";
import { cn } from "@/lib/utils";

export function FollowButton({ id, following, withLabel }: { id: string; following: boolean; withLabel?: boolean }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={following}
      aria-label={following ? t("Ne plus suivre") : t("Suivre")}
      onClick={() => start(() => toggleFollowAction(id, !following))}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md text-sm transition-colors disabled:opacity-50",
        withLabel && "h-8 border border-border px-3 hover:bg-muted",
        "text-primary hover:opacity-80",
      )}
    >
      <PixelRobin className="h-4 w-auto" filled={following} breast="#f7c9a3" />
      {withLabel && (following ? "Suivie" : t("Suivre"))}
    </button>
  );
}
