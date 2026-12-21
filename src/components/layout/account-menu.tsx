"use client";

import { LanguagePicker } from "@/components/settings/language-picker";
import { useT } from "@/lib/i18n/client";
import { BookOpen, ChevronUp, KeyRound, LogOut, Settings, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/profile/avatar";
import { authClient } from "@/lib/auth/client";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/profile", label: "Profil", icon: UserRound },
  { href: "/settings/prospecting", label: "Paramètres", icon: Settings, kbd: "⌘," },
  { href: "/settings", label: "Key & Connect", icon: KeyRound },
  { href: "/docs", label: "Docs", icon: BookOpen },
];

/** The account block at the bottom of the sidebar: click it, a menu opens above. */
export function AccountMenu({ name, email, image }: { name: string; email: string; image?: string | null }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      // Cmd/Ctrl+, opens the settings, like a Mac app.
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        router.push("/settings/prospecting");
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [router]);

  return (
    <div ref={box} className="relative">
      {open && (
        <div
          role="menu"
          className="animate-pop-up absolute right-0 bottom-full left-0 z-50 mb-2 rounded-2xl bg-surface p-1.5 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.35)] ring-1 ring-border/70"
        >
          <p className="truncate px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground">{email}</p>
          {ITEMS.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-muted"
            >
              <it.icon className="size-4 text-muted-foreground" strokeWidth={1.75} />
              <span className="flex-1">{t(it.label)}</span>
              {it.kbd && <kbd className="text-[11px] text-muted-foreground">{it.kbd}</kbd>}
            </Link>
          ))}
          <LanguagePicker className="mx-2.5 my-1.5 text-xs" />
          <div aria-hidden className="rule-dots mx-2.5 my-1.5" />
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              await authClient.signOut();
              router.push("/login");
              router.refresh();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-danger hover:bg-danger/10"
          >
            <LogOut className="size-4" strokeWidth={1.75} />
            {t("Se déconnecter")}
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted",
          open && "bg-muted",
        )}
      >
        <Avatar name={name} image={image} className="size-7 text-[11px]" />
        <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
        <ChevronUp
          className={cn("size-4 text-muted-foreground transition-transform", !open && "rotate-180")}
          strokeWidth={1.75}
        />
      </button>
    </div>
  );
}
