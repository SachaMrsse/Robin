"use client";

import { useT } from "@/lib/i18n/client";
import { X } from "lucide-react";
import { useState } from "react";

/** Free-form list input: type, press Enter or comma to add. Submits a JSON array. */
export function TagInput({
  name,
  defaultValue,
  placeholder,
  id,
}: {
  name: string;
  defaultValue: string[];
  placeholder?: string;
  id?: string;
}) {
  const t = useT();
  const [tags, setTags] = useState(defaultValue);
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const v = raw.trim().replace(/,$/, "").trim();
    if (v && !tags.some((item) => item.toLowerCase() === v.toLowerCase())) setTags([...tags, v]);
    setDraft("");
  };

  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/30">
      <input type="hidden" name={name} value={JSON.stringify(tags)} />
      {tags.map((entry) => (
        <span key={entry} className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs">
          {entry}
          <button
            type="button"
            aria-label={t("Retirer {0}", [entry])}
            onClick={() => setTags(tags.filter((x) => x !== entry))}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        placeholder={tags.length === 0 ? placeholder : t("Ajouter…")}
        onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && tags.length) {
            setTags(tags.slice(0, -1));
          }
        }}
        onBlur={() => draft && add(draft)}
        className="min-w-32 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
      />
    </div>
  );
}
