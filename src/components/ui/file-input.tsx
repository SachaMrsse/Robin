"use client";

import { useT } from "@/lib/i18n/client";
import { Paperclip } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Native file input, restyled: translated label, chosen file name, same look as a secondary button. */
export function FileInput({
  name,
  accept,
  label: labelProp,
  required,
  className,
}: {
  name: string;
  accept?: string;
  label?: string;
  required?: boolean;
  className?: string;
}) {
  const t = useT();
  const label = labelProp ?? t("Choisir un fichier");
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<string | null>(null);
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className="inline-flex h-8 shrink-0 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm font-medium whitespace-nowrap hover:bg-muted"
      >
        <Paperclip className="size-3.5 text-muted-foreground" />
        {label}
      </button>
      <span className={cn("truncate text-sm", file ? "text-foreground" : "text-muted-foreground")}>
        {file ?? t("Aucun fichier choisi")}
      </span>
      <input
        ref={ref}
        type="file"
        name={name}
        accept={accept}
        required={required}
        aria-label={label}
        className="sr-only"
        onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)}
      />
    </div>
  );
}
