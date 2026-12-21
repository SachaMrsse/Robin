import { T } from "@/lib/i18n/client";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** A small group of mutually exclusive links (a filter kept in the URL). Same look everywhere. */
export function Segmented<T extends string>({
  options,
  active,
  href,
  label,
}: {
  options: { key: T; label: string; count?: number }[];
  active: T;
  href: (key: T) => string;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex h-9 items-center rounded-full bg-muted/70 p-0.5">
      {options.map((o) => (
        <Link
          key={o.key}
          href={href(o.key)}
          scroll={false}
          aria-current={o.key === active ? "true" : undefined}
          className={cn(
            "flex h-full items-center rounded-full px-3 text-xs transition-colors",
            o.key === active
              ? "bg-surface font-medium text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <T>{o.label}</T>
          {o.count != null && <span className="ml-1.5 tabular-nums text-muted-foreground">{o.count}</span>}
        </Link>
      ))}
    </div>
  );
}
