"use client";

import { useT } from "@/lib/i18n/client";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { quickSearchAction, type QuickHit } from "@/app/(app)/actions";
import { cn } from "@/lib/utils";

// Shown on click, before typing: where to go, and what the search understands.
const SHORTCUTS = [
  { label: "Prospection", detail: "Les 3 tours : entreprises, personnes, envoi", href: "/spontaneous" },
  { label: "Suivi", detail: "Réponses, appels, relances", href: "/applications" },
  { label: "Entreprises", detail: "Toutes tes entreprises, Cœur et suivies", href: "/companies" },
  { label: "Contacts", detail: "Personnes, emails et LinkedIn", href: "/contacts" },
  { label: "Profil", detail: "CV, présentation, ce que tu cherches", href: "/profile" },
];
const RECENT_KEY = "robin.recent-searches";
const readRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").slice(0, 5);
  } catch {
    return [];
  }
};

/** Search with a dropdown of results as you type. Enter opens the full results page. */
export function SidebarSearch() {
  const t = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<QuickHit[]>([]);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const [pending, start] = useTransition();
  const latest = useRef("");
  const [recent, setRecent] = useState<string[]>([]);

  // Cmd/Ctrl+K focuses the search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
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
  }, []);

  // Debounced: one query 200 ms after the last key.
  useEffect(() => {
    const term = q.trim();
    latest.current = term;
    if (term.length < 2) return;
    const timer = setTimeout(
      () =>
        start(async () => {
          const res = await quickSearchAction(term);
          // A slower answer for an older term never replaces the current one.
          if (latest.current === term) setHits(res);
        }),
      200,
    );
    return () => clearTimeout(timer);
  }, [q]);

  function remember(term: string) {
    const next = [term, ...readRecent().filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  }

  function go(href: string) {
    if (q.trim().length >= 2) remember(q.trim());
    setOpen(false);
    setQ("");
    setHits([]);
    input.current?.blur();
    router.push(href);
  }
  const all = `/search?q=${encodeURIComponent(q.trim())}`;
  const term = q.trim();
  const show = open && term.length >= 2;
  const idle = open && term.length < 2;

  return (
    <div ref={box} className="relative mb-6">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (cursor >= 0 && hits[cursor]) go(hits[cursor].href);
          else if (term) go(all);
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setCursor(-1);
            if (e.target.value.trim().length < 2) setHits([]);
          }}
          onFocus={() => {
            setRecent(readRecent());
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setCursor((c) => Math.min(c + 1, hits.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setCursor((c) => Math.max(c - 1, -1));
            }
          }}
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={t("Rechercher")}
          placeholder={t("Rechercher")}
          className="h-9 w-full rounded-full bg-muted/70 pr-11 pl-8.5 text-sm placeholder:text-muted-foreground/70 focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[10px] text-muted-foreground">
          ⌘K
        </kbd>
      </form>

      {idle && (
        <div className="animate-pop absolute top-11 right-0 left-0 z-50 rounded-2xl bg-surface p-1.5 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.35)] ring-1 ring-border/70">
          {recent.length > 0 && (
            <>
              <p className="eyebrow px-2.5 pt-2 pb-1 text-[9.5px]">{t("Récentes")}</p>
              {recent.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setQ(r);
                    input.current?.focus();
                  }}
                  className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-muted"
                >
                  {r}
                </button>
              ))}
            </>
          )}
          <p className="eyebrow px-2.5 pt-2 pb-1 text-[9.5px]">{t("Aller à")}</p>
          {SHORTCUTS.map((sc) => (
            <button
              key={sc.href}
              type="button"
              onClick={() => go(sc.href)}
              className="block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-muted"
            >
              <span className="block text-sm">{t(sc.label)}</span>
              <span className="block truncate text-xs text-muted-foreground">{sc.detail}</span>
            </button>
          ))}
          <p className="mt-1 border-t border-dotted border-border px-2.5 pt-2 pb-1.5 text-xs text-muted-foreground">
            {t("Tape une entreprise, une personne, un email ou un poste.")}
          </p>
        </div>
      )}

      {show && (
        <div
          id={listId}
          role="listbox"
          className="animate-pop absolute top-11 right-0 left-0 z-50 max-h-[60vh] overflow-y-auto rounded-2xl bg-surface p-1.5 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.35)] ring-1 ring-border/70"
        >
          {hits.length === 0 ? (
            <p className="px-3 py-3 text-xs text-muted-foreground">
              {pending ? t("Recherche…") : t("Rien ne correspond.")}
            </p>
          ) : (
            hits.map((h, i) => (
              <div key={`${h.group}-${i}`}>
                {(i === 0 || hits[i - 1].group !== h.group) && (
                  <p className="eyebrow px-2.5 pt-2 pb-1 text-[9.5px]">{t(h.group)}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={cursor === i}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => go(h.href)}
                  className={cn(
                    "block w-full rounded-lg px-2.5 py-1.5 text-left",
                    cursor === i ? "bg-muted" : "hover:bg-muted",
                  )}
                >
                  <span className="block truncate text-sm">{t(h.label)}</span>
                  {h.detail && <span className="block truncate text-xs text-muted-foreground">{h.detail}</span>}
                </button>
              </div>
            ))
          )}
          <button
            type="button"
            onClick={() => go(all)}
            className="mt-1 block w-full rounded-lg border-t border-dotted border-border px-2.5 py-2 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {t("Tous les résultats pour « {0} » ↵", [term])}
          </button>
        </div>
      )}
    </div>
  );
}
