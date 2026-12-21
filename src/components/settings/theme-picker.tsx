"use client";

import { useT } from "@/lib/i18n/client";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { key: "light", label: "Clair" },
  { key: "dark", label: "Sombre" },
  { key: "system", label: "Système" },
];

export function ThemePicker() {
  const t = useT();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- standard next-themes hydration guard
  useEffect(() => setMounted(true), []);

  return (
    <div className="flex w-fit rounded-md border border-border bg-surface p-0.5">
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          onClick={() => setTheme(o.key)}
          className={cn(
            "rounded px-3 py-1 text-sm transition-colors",
            mounted && theme === o.key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t(o.label)}
        </button>
      ))}
    </div>
  );
}
