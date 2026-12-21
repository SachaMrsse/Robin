"use client";

import { useT } from "@/lib/i18n/client";
import { useState, useTransition } from "react";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/stats/labels";
import type { Status } from "@/lib/stats/funnel";
import { laneOf } from "@/lib/stats/pipeline";
import { LANE_TONE } from "./lane-tone";
import { cn } from "@/lib/utils";

/** Changes an application's status as soon as a value is picked. */
export function StatusSelect({
  id,
  status,
  action,
  className,
  quiet = false,
}: {
  quiet?: boolean;
  id: string;
  status: Status;
  action: (id: string, status: Status) => Promise<string | null | void>;
  className?: string;
}) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <select
        aria-label={t("Statut")}
        defaultValue={status}
        disabled={pending}
        onChange={(e) => {
          const select = e.currentTarget;
          const next = e.target.value as Status;
          start(async () => {
            const refused = await action(id, next);
            setError(refused || null);
            if (refused) select.value = status;
          });
        }}
        className={cn(
          quiet
            ? // Reads as a plain label; the chevron shows it can be changed.
              "ui-select -ml-1 h-6 w-fit appearance-none rounded-sm border-0 bg-transparent pr-6 pl-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            : cn(
                "ui-select h-7 appearance-none rounded-md border bg-surface pr-7 pl-2 text-xs disabled:opacity-50",
                LANE_TONE[laneOf(status)].field,
              ),
          className,
        )}
      >
        {STATUS_ORDER.map((s) => (
          <option key={s} value={s}>
            {t(STATUS_LABELS[s] ?? "")}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="block text-xs text-danger">
          {error}
        </span>
      )}
    </>
  );
}
