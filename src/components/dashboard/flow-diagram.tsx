"use client";

import { intlLocale } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n/client";
import { sankey, sankeyLinkHorizontal, type SankeyLink, type SankeyNode } from "d3-sankey";
import { Filter, ListChecks, Route, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FlowGraph, Status } from "@/lib/stats/funnel";
import { JobTitle } from "@/components/applications/job-title";
import { NODE_TONES, STATUS_LABELS } from "@/lib/stats/labels";
import { cn, formatDate } from "@/lib/utils";

interface AppRow {
  id: string;
  title: string;
  company: string | null;
  status: Status;
  date: string;
  kind: "job" | "spontaneous";
}

type N = { id: string; label: string; value: number };
type L = { source: string; target: string; value: number; applicationIds: string[] };
type SN = SankeyNode<N, L>;
type SL = SankeyLink<N, L>;

const CARD_H = 46;
const MIN_HEIGHT = 380;

// Each part of the journey has its own color, like a talent-flow chart: the further an
// application goes, the warmer it gets (olive at sending, robin orange at the offer).
// Outcomes keep their meaning: green accepted, brick refused, sage silent.
const STAGE_VAR: Record<string, string> = {
  applications: "stage-1",
  interviews: "stage-2",
  technical: "stage-3",
  final: "stage-4",
  team_matching: "stage-4",
  offers: "stage-5",
  accepted: "won",
  offer_pending: "stage-5",
  in_progress: "stage-3",
  pending: "wait",
  no_response: "silent",
  declined: "silent",
  rejected_early: "lost",
  rejected_late: "lost",
  offer_withdrawn: "lost",
  withdrawn_early: "gave-up",
  withdrawn_late: "gave-up",
};
const tone = (id: string) => `var(--flow-${STAGE_VAR[id] ?? (NODE_TONES[id] === "danger" ? "lost" : "silent")})`;
// Column titles, left to right (the Sankey depth).
// d3 puts every outcome in the last column, so a column is named after the stage it shows.
const STAGE_COLUMN: Record<string, string> = {
  applications: "Envoi",
  interviews: "Entretiens",
  technical: "Technique",
  final: "Dernier tour",
  team_matching: "Team matching",
  offers: "Offres",
};
const columnLabel = (nodes: SN[], last: boolean) =>
  last ? "Issue" : (nodes.map((n) => STAGE_COLUMN[n.id]).find(Boolean) ?? "Suite");
// Nodes drawn in the same column share their x position.
const col = (n: SN) => Math.round(n.x0 ?? 0);
// Long stage names are cut so they never run under the next card.
const fit = (s: string, max = 22) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const pct = (v: number, total: number) => (total ? `${Math.round((v / total) * 1000) / 10} %` : "–");

function computeLayout(graph: FlowGraph, width: number, height: number, cardW: number) {
  return sankey<N, L>()
    .nodeId((d) => d.id)
    .nodeWidth(8)
    .nodePadding(CARD_H + 14)
    .nodeSort(null)
    .extent([
      [1, 30],
      // Cards hang below their node: keep room for the last one.
      [Math.max(width - cardW - 14, 240), height - CARD_H - 6],
    ])({
    nodes: graph.nodes.map((n) => ({ ...n })),
    links: graph.links.map((l) => ({ ...l })),
  });
}

export function FlowDiagram({
  graph,
  applications,
  period,
}: {
  graph: FlowGraph;
  applications: AppRow[];
  period: string;
}) {
  const t = useT();
  const dl = intlLocale(useLocale());
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ node: SN; x: number; y: number } | null>(null);
  const [list, setList] = useState<{ label: string; ids: string[] } | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cardW = width < 900 ? 132 : 168;
  const total = graph.nodes.find((n) => n.id === "applications")?.value ?? 0;

  const layout = useMemo(() => {
    if (width === 0 || graph.nodes.length === 0) return null;
    // First pass to count nodes per column, then grow the height so cards never overlap.
    const first = computeLayout(graph, width, MIN_HEIGHT, cardW);
    const perColumn = new Map<number, number>();
    first.nodes.forEach((n) => perColumn.set(col(n), (perColumn.get(col(n)) ?? 0) + 1));
    const needed = Math.max(...perColumn.values()) * (CARD_H + 24) + CARD_H;
    const height = Math.max(MIN_HEIGHT, needed);
    return { ...(height === MIN_HEIGHT ? first : computeLayout(graph, width, height, cardW)), height };
  }, [graph, width, cardW]);

  // Applications that go through the focused node: used to light up their whole path.
  // A node missing from the current graph (e.g. after a filter change) means no focus.
  const candidate = pinned ?? hover;
  const focus = candidate && graph.members[candidate] ? candidate : null;
  const focusIds = useMemo(() => (focus ? new Set(graph.members[focus] ?? []) : null), [focus, graph.members]);
  const linkLit = useCallback((l: SL) => !focusIds || l.applicationIds.some((id) => focusIds.has(id)), [focusIds]);
  const nodeLit = (n: SN) => !focusIds || (graph.members[n.id] ?? []).some((id) => focusIds.has(id));

  const byId = useMemo(() => new Map(applications.map((a) => [a.id, a])), [applications]);
  const listed = list ? (list.ids.map((id) => byId.get(id)).filter(Boolean) as AppRow[]) : [];

  return (
    <div>
      <div ref={ref} className="relative w-full" onClick={() => setMenu(null)}>
        {layout && (
          <svg width={width} height={layout.height} role="img" aria-label={t("Flux des candidatures")}>
            <defs>
              <filter id="card-shadow" x="-20%" y="-30%" width="140%" height="170%">
                <feDropShadow dx="0" dy="3" stdDeviation="5" floodColor="#0f172a" floodOpacity="0.07" />
              </filter>
            </defs>

            {[...new Set(layout.nodes.map(col))].map((d, _, cols) => {
              const inColumn = layout.nodes.filter((n) => col(n) === d);
              return (
                <text
                  key={d}
                  x={inColumn[0]?.x0 ?? 0}
                  y={12}
                  className="fill-muted-foreground text-[9.5px] tracking-[0.16em] uppercase"
                >
                  {t(columnLabel(inColumn, d === Math.max(...cols)))}
                </text>
              );
            })}
            <g fill="none">
              {layout.links.map((l, i) => {
                const s = l.source as SN;
                const item = l.target as SN;
                const lit = linkLit(l);
                const gid = `flow-grad-${i}`;
                return (
                  <g key={i}>
                    <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={s.x1} x2={item.x0}>
                      <stop offset="0%" stopColor={tone(s.id)} />
                      <stop offset="100%" stopColor={tone(item.id)} />
                    </linearGradient>
                    <path
                      d={sankeyLinkHorizontal()(l) ?? undefined}
                      stroke={`url(#${gid})`}
                      strokeWidth={Math.max(1.5, l.width ?? 1)}
                      strokeOpacity={focusIds ? (lit ? 0.85 : 0.06) : 0.62}
                      className="cursor-pointer transition-[stroke-opacity] duration-200"
                      onMouseEnter={() => setHover(item.id)}
                      onMouseLeave={() => setHover(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setList({ label: `${t(s.label)} → ${t(item.label)}`, ids: l.applicationIds });
                      }}
                    >
                      <title>{`${t(s.label)} → ${t(item.label)} : ${l.value}`}</title>
                    </path>
                  </g>
                );
              })}
            </g>

            {layout.nodes.map((n) => {
              const lit = nodeLit(n);
              const x0 = n.x0 ?? 0;
              const x1 = n.x1 ?? 0;
              const y0 = n.y0 ?? 0;
              const y1 = n.y1 ?? 0;
              const cardY = Math.min(Math.max(y0, 2), layout.height - CARD_H - 2);
              return (
                <g
                  key={n.id}
                  className="cursor-pointer transition-opacity duration-200"
                  opacity={lit ? 1 : 0.35}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    const box = ref.current!.getBoundingClientRect();
                    setMenu({ node: n, x: Math.min(x1 + 10, box.width - 230), y: cardY + CARD_H + 6 });
                  }}
                >
                  <rect x={x0} y={y0} width={x1 - x0} height={Math.max(3, y1 - y0)} rx={2} fill={tone(n.id)} />
                  <g transform={`translate(${x1 + 6}, ${cardY})`}>
                    <rect
                      width={cardW}
                      height={CARD_H}
                      rx={8}
                      className="fill-surface stroke-border"
                      strokeWidth={1}
                      filter="url(#card-shadow)"
                    />
                    <rect x={9} y={9} width={18} height={18} rx={5} fill={tone(n.id)} fillOpacity={0.14} />
                    <circle cx={18} cy={18} r={3} fill={tone(n.id)} />
                    <title>{t(n.label)}</title>
                    <text x={34} y={20} className="fill-foreground text-[11.5px] font-medium">
                      {fit(t(n.label), cardW < 150 ? 16 : 22)}
                    </text>
                    <text x={34} y={35} className="fill-muted-foreground text-[10.5px] tabular-nums">
                      {n.value} · <tspan className="fill-foreground font-semibold">{pct(n.value, total)}</tspan>
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        )}

        {menu && (
          <div
            className="absolute z-10 w-56 overflow-hidden rounded-lg border border-border bg-surface text-sm shadow-[0_12px_40px_-12px_rgba(15,23,42,0.25)]"
            style={{ left: menu.x, top: menu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-border px-3 py-2.5">
              <p className="font-medium">{t(menu.node.label)}</p>
              <p className="text-xs text-muted-foreground">
                {t("{0} candidatures · {1}", [menu.node.value, pct(menu.node.value, total)])}
              </p>
            </div>
            <MenuItem
              icon={ListChecks}
              onClick={() => {
                setList({ label: menu.node.label, ids: graph.members[menu.node.id] ?? [] });
                setMenu(null);
              }}
            >
              {t("Voir les candidatures")}
            </MenuItem>
            <MenuItem
              icon={Route}
              onClick={() => {
                setPinned(pinned === menu.node.id ? null : menu.node.id);
                setMenu(null);
              }}
            >
              {pinned === menu.node.id ? t("Ne plus isoler") : t("Isoler ce parcours")}
            </MenuItem>
            <Link
              href={`/?period=${period}&kind=spontaneous`}
              scroll={false}
              className="flex items-center gap-2.5 px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Filter className="size-3.5" /> {t("Seulement les spontanées")}
            </Link>
            <Link
              href={`/?period=${period}&kind=job`}
              scroll={false}
              className="flex items-center gap-2.5 px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Filter className="size-3.5" /> {t("Seulement les offres publiées")}
            </Link>
          </div>
        )}
      </div>

      {pinned && (
        <button
          onClick={() => setPinned(null)}
          className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary"
        >
          {t("Parcours isolé : {0}", [t(graph.nodes.find((n) => n.id === pinned)?.label ?? "")])}{" "}
          <X className="size-3" />
        </button>
      )}

      {list && (
        <div className="mt-6 border-t border-border pt-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium">
              {t(list.label)} <span className="text-muted-foreground">· {listed.length}</span>
            </p>
            <button onClick={() => setList(null)} className="text-xs text-muted-foreground hover:text-foreground">
              {t("Fermer")}
            </button>
          </div>
          <ul className="max-h-72 divide-y divide-border overflow-auto">
            {listed.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                <span className="min-w-0 truncate">
                  <JobTitle title={a.title} />
                  {a.company && <span className="text-muted-foreground"> · {a.company}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  <span className={cn(a.kind === "spontaneous" && "text-primary")}>
                    {a.kind === "spontaneous" ? t("Spontanée") : t("Offre")}
                  </span>
                  <span>{t(STATUS_LABELS[a.status] ?? "")}</span>
                  <span className="w-14 text-right">{formatDate(a.date, dl)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  children,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Icon className="size-3.5" /> {children}
    </button>
  );
}
