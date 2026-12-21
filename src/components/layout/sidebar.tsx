"use client";

import { useT } from "@/lib/i18n/client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu, X } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { AccountMenu } from "./account-menu";
import { SidebarSearch } from "./sidebar-search";
import { NAV, TOOLS_NAV, type NavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";

function NavLink({ item, active, small }: { item: NavItem; active: boolean; small?: boolean }) {
  const t = useT();
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-xl px-3 transition-colors",
        small ? "py-1.5 text-[13px]" : "py-2 text-sm",
        active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className={cn("shrink-0", small ? "size-3.5" : "size-4")} strokeWidth={1.75} />
      <span className="min-w-0">
        <span className={cn("block", active && "font-medium")}>{t(item.label)}</span>
        {item.hint && !small && (
          <span
            className={cn("block truncate text-[11px]", active ? "text-background/60" : "text-muted-foreground/70")}
          >
            {t(item.hint)}
          </span>
        )}
      </span>
    </Link>
  );
}

export function Sidebar({
  userName,
  userEmail,
  userImage,
}: {
  userName: string;
  userEmail: string;
  userImage?: string | null;
}) {
  const t = useT();
  const pathname = usePathname();
  const isActive = (item: NavItem) =>
    item.href === "/"
      ? pathname === "/"
      : [item.href, ...(item.match ?? [])].some((h) => pathname === h || pathname.startsWith(h + "/"));
  const inTools = TOOLS_NAV.some(isActive);
  const [toolsOpen, setToolsOpen] = useState(inTools);
  // Arriving on a tool opens the group; the button can still fold it afterwards.
  const [seenTools, setSeenTools] = useState(inTools);
  if (inTools !== seenTools) {
    setSeenTools(inTools);
    if (inTools) setToolsOpen(true);
  }
  // On a phone the sidebar is a drawer: opened from the top bar, closed on every page change.
  const [open, setOpen] = useState(false);
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    setOpen(false);
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between bg-background/90 px-4 py-3 backdrop-blur md:hidden">
        <Link href="/" aria-label={t("Robin, accueil")}>
          <Logo className="text-[24px]" />
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("Ouvrir le menu")}
          aria-expanded={open}
          className="rounded-full p-2 hover:bg-muted"
        >
          <Menu className="size-5" />
        </button>
      </header>
      {open && (
        <div aria-hidden className="fixed inset-0 z-40 bg-foreground/30 md:hidden" onClick={() => setOpen(false)} />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-screen w-72 shrink-0 flex-col bg-background px-4 py-6 shadow-xl transition-transform duration-200",
          "md:sticky md:top-0 md:z-auto md:w-64 md:translate-x-0 md:bg-transparent md:shadow-none",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={t("Fermer le menu")}
          className="absolute top-5 right-4 rounded-full p-2 hover:bg-muted md:hidden"
        >
          <X className="size-5" />
        </button>
        <Link href="/" className="mb-7 flex items-center gap-2 px-3" aria-label={t("Robin, accueil")}>
          <Logo className="text-[28px]" />
        </Link>

        <SidebarSearch />

        <nav aria-label={t("Navigation principale")} className="flex flex-col gap-1">
          {NAV.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(item)} />
          ))}
        </nav>

        <nav aria-label={t("Outils")} className="mt-6 flex flex-col gap-0.5">
          <button
            type="button"
            onClick={() => setToolsOpen((o) => !o)}
            aria-expanded={toolsOpen}
            className="eyebrow mb-1 flex items-center gap-1.5 rounded-lg px-3 py-1 text-left text-[10px] hover:text-foreground"
          >
            {t("Outils")}
            <ChevronRight className={cn("size-3 transition-transform", toolsOpen && "rotate-90")} strokeWidth={2} />
          </button>
          {toolsOpen && TOOLS_NAV.map((item) => <NavLink key={item.href} item={item} active={isActive(item)} small />)}
        </nav>

        <div className="flex-1" />

        <div aria-hidden className="rule-dots mx-3 mb-3" />
        <AccountMenu name={userName} email={userEmail} image={userImage} />
      </aside>
    </>
  );
}
