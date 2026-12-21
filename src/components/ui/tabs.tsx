import { T } from "@/lib/i18n/client";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface TabItem {
  href: string | { pathname: string; query?: Record<string, string> };
  label: string;
  count?: number;
  active: boolean;
}

/** URL-driven tabs (no client state): each tab is a link, so views are shareable. */
export function Tabs({ items, className }: { items: TabItem[]; className?: string }) {
  return (
    <div role="tablist" className={cn("mb-6 flex gap-1", className)}>
      {items.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          role="tab"
          aria-selected={t.active}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-sm transition-colors",
            t.active
              ? "bg-foreground font-medium text-background"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <T>{t.label}</T>
          {t.count != null && <span className="ml-1.5 tabular-nums opacity-60">{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}
