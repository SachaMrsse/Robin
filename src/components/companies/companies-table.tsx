"use client";

import { siteDoubt } from "@/lib/outreach/site-check";

import { useT } from "@/lib/i18n/client";
import { Loader2, Pencil, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState, useTransition } from "react";
import { BulkBar, useBulkSearch } from "@/components/crm/bulk-search";
import { FilterBar, fold } from "@/components/crm/filter-bar";
import { cleanAiText } from "@/lib/text/clean";
import { enrichCompanyAction, updateCompanyAction } from "@/app/(app)/companies/actions";
import { FollowButton } from "@/components/companies/follow-button";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { TIERS, tierLabel } from "@/lib/outreach/tiers";
import { cn } from "@/lib/utils";
import { TABLE, TABLE_SHELL, TBODY, TH, THEAD, ICON_BTN } from "@/components/ui/table";

export interface CompanyRow {
  id: string;
  name: string;
  domain: string | null;
  website: string | null;
  sector: string | null;
  country?: string | null;
  location: string | null;
  tier: string | null;
  priority: string | null;
  notes: string | null;
  intel: string | null;
  tags: string[];
  isDemo: boolean;
  isFavorite: boolean;
  contacts: number;
  applications: number;
}

function EditRow({ c, onDone }: { c: CompanyRow; onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3 bg-muted/50 p-4 sm:grid-cols-2 lg:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const v = (k: string) => String(f.get(k) ?? "");
        start(async () => {
          const r = await updateCompanyAction({
            id: c.id,
            name: v("name"),
            website: v("website"),
            sector: v("sector"),
            location: v("location"),
            tier: v("tier"),
            priority: v("priority") as "" | "A" | "B" | "C",
            notes: v("notes"),
          });
          if (!r.ok) return setError(r.message);
          onDone();
          router.refresh();
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={`cn-${c.id}`}>{t("Nom")}</Label>
        <Input id={`cn-${c.id}`} name="name" defaultValue={c.name} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`cw-${c.id}`}>{t("Site web")}</Label>
        <Input id={`cw-${c.id}`} name="website" defaultValue={c.domain ?? ""} placeholder={t("mistral.ai")} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`cs-${c.id}`}>{t("Secteur")}</Label>
        <Input id={`cs-${c.id}`} name="sector" defaultValue={c.sector ?? ""} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`cl-${c.id}`}>{t("Ville / pays")}</Label>
        <Input id={`cl-${c.id}`} name="location" defaultValue={c.location ?? ""} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`ct-${c.id}`}>{t("Catégorie")}</Label>
        <Select id={`ct-${c.id}`} name="tier" defaultValue={c.tier ?? ""}>
          <option value="">{t("Sans catégorie")}</option>
          {TIERS.map((item) => (
            <option key={item.id} value={item.id}>
              {t(item.label)}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`cp-${c.id}`}>{t("Priorité")}</Label>
        <Select id={`cp-${c.id}`} name="priority" defaultValue={c.priority ?? ""}>
          <option value="">—</option>
          <option value="A">{t("A · en premier")}</option>
          <option value="B">B</option>
          <option value="C">C</option>
        </Select>
      </div>
      <div className="space-y-1 sm:col-span-2 lg:col-span-3">
        <Label htmlFor={`co-${c.id}`}>{t("Notes")}</Label>
        <Textarea id={`co-${c.id}`} name="notes" defaultValue={c.notes ?? ""} rows={2} />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
        <Button type="submit" variant="ink" size="sm" disabled={pending}>
          {pending ? "Enregistrement…" : t("Enregistrer")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t("Annuler")}
        </Button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </form>
  );
}

const enriched = (c: CompanyRow) => Boolean(c.website && c.intel);
const isFull = (c: CompanyRow) => Boolean(c.website && c.intel && (c.contacts > 0 || c.tags.includes("enrich-tried")));
/** What we know: site, what they do, people. Most complete first, the ones to search at the bottom. */
const infoScore = (c: CompanyRow) =>
  (c.website ? 1 : 0) + (c.intel ? 1 : 0) + Math.min(c.contacts, 3) + (c.sector ? 0.5 : 0) + (c.applications ? 0.5 : 0);
const CHIPS: { key: string; label: string; test: (c: CompanyRow) => boolean }[] = [
  { key: "all", label: "Toutes", test: () => true },
  { key: "followed", label: "Suivies", test: (c) => c.isFavorite },
  { key: "people", label: "Avec des contacts", test: (c) => c.contacts > 0 },
  { key: "nopeople", label: "Sans contact", test: (c) => c.contacts === 0 },
  { key: "applied", label: "Déjà candidaté", test: (c) => c.applications > 0 },
  { key: "raw", label: "À enrichir", test: (c) => !enriched(c) },
  { key: "site", label: "Site à vérifier", test: (c) => Boolean(siteDoubt(c.name, c.domain, c.country ?? null)) },
];

export function CompaniesTable({ rows: all, initial = "all" }: { rows: CompanyRow[]; initial?: string }) {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState(initial);
  const [sector, setSector] = useState("");
  const [country, setCountry] = useState("");
  const countries = useMemo(
    () =>
      [...new Set(all.map((c) => c.country?.trim()).filter((x): x is string => Boolean(x)))]
        .sort((a, b) => a.localeCompare(b, "fr"))
        .map((v) => ({ value: v, label: v })),
    [all],
  );
  const sectors = useMemo(
    () =>
      [...new Set(all.map((c) => c.sector?.trim()).filter((x): x is string => Boolean(x)))]
        .sort((a, b) => a.localeCompare(b, "fr"))
        .map((v) => ({ value: v, label: v })),
    [all],
  );
  const base = useMemo(() => {
    const q = fold(query.trim());
    return all.filter(
      (c) =>
        (!sector || c.sector?.trim() === sector) &&
        (!country || c.country?.trim() === country) &&
        (!q || fold([c.name, c.domain, c.sector, c.location, c.intel].join(" ")).includes(q)),
    );
  }, [all, query, sector, country]);
  const test = CHIPS.find((c) => c.key === chip)?.test ?? (() => true);
  const rows = base.filter(test).sort((a, b) => infoScore(b) - infoScore(a) || a.name.localeCompare(b.name, "fr"));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const bulk = useBulkSearch((id) => enrichCompanyAction(id));
  const incomplete = rows.filter((c) => !isFull(c));
  const allPicked = incomplete.length > 0 && incomplete.every((c) => picked.has(c.id));
  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const [editing, setEditing] = useState<string | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [, start] = useTransition();

  function enrich(c: CompanyRow) {
    setRunning(c.id);
    start(async () => {
      const r = await enrichCompanyAction(c.id);
      setNotes((n) => ({ ...n, [c.id]: { ok: r.ok, text: r.message } }));
      setRunning(null);
      router.refresh();
    });
  }

  return (
    <>
      <FilterBar
        query={query}
        onQuery={setQuery}
        placeholder={t("Nom, site, secteur, ville")}
        chips={CHIPS.map((c) => ({ key: c.key, label: c.label, count: base.filter(c.test).length }))}
        active={chip}
        onChip={setChip}
        selects={[
          ...(countries.length > 1
            ? [{ label: t("Tous les pays"), value: country, options: countries, onChange: setCountry }]
            : []),
          ...(sectors.length > 1
            ? [{ label: t("Tous les secteurs"), value: sector, options: sectors, onChange: setSector }]
            : []),
        ]}
        shown={rows.length}
        total={all.length}
        onReset={() => {
          setQuery("");
          setChip("all");
          setSector("");
          setCountry("");
        }}
      />
      {incomplete.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-muted-foreground">
            {t("Les plus complètes en haut. {0} à compléter (site, activité ou personnes).", [incomplete.length])}
          </p>
          <Button
            type="button"
            variant="ink"
            size="sm"
            disabled={bulk.running}
            onClick={() => setPicked(new Set(incomplete.slice(0, 50).map((c) => c.id)))}
          >
            <Search className="size-3.5" />{" "}
            {t("Lancer la recherche{0}", [
              incomplete.length > 50 ? ` (${t("50 premières")})` : ` (${incomplete.length})`,
            ])}
          </Button>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="rounded-2xl bg-surface px-4 py-10 text-center text-sm text-muted-foreground ring-1 ring-border/60">
          {t("Aucune entreprise ne correspond à ces filtres.")}
        </p>
      ) : (
        <div className={TABLE_SHELL}>
          <table className={TABLE}>
            <thead className={THEAD}>
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={t("Sélectionner les incomplètes")}
                    title={t("Sélectionner les entreprises à compléter")}
                    checked={allPicked}
                    onChange={() => setPicked(allPicked ? new Set() : new Set(incomplete.map((c) => c.id)))}
                    className="size-4 accent-foreground"
                  />
                </th>
                {["", t("Entreprise"), t("Secteur"), t("Contacts"), t("Candidatures"), ""].map((h, i) => (
                  <th key={i} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={TBODY}>
              {rows.map((c) => {
                const note =
                  notes[c.id] ??
                  (bulk.results[c.id] && { ok: bulk.results[c.id].ok, text: bulk.results[c.id].message });
                const full = isFull(c);
                return (
                  <Fragment key={c.id}>
                    <tr
                      className={cn(
                        "group align-top hover:bg-muted/40",
                        (editing === c.id || picked.has(c.id)) && "bg-muted/50",
                      )}
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={t("Sélectionner {0}", [c.name])}
                          checked={picked.has(c.id)}
                          disabled={full}
                          onChange={() => togglePick(c.id)}
                          className="size-4 accent-foreground disabled:opacity-30"
                        />
                      </td>
                      <td className="w-8 px-3 py-2.5">
                        <FollowButton id={c.id} following={c.isFavorite} />
                      </td>
                      <td className="max-w-md px-3 py-2.5">
                        <Link
                          href={`/companies/${c.id}`}
                          className="flex items-center gap-2.5 font-medium hover:underline"
                        >
                          <span className="truncate">{c.name}</span>
                          {c.isDemo && <span className="text-xs font-normal text-warning">{t("démo")}</span>}
                        </Link>
                        {siteDoubt(c.name, c.domain, c.country ?? null) && (
                          <p
                            title={t(siteDoubt(c.name, c.domain, c.country ?? null)!)}
                            className="mt-1 inline-flex rounded-full bg-warning/12 px-2 py-0.5 text-[11px] font-medium text-warning"
                          >
                            {t("Site à vérifier")}
                          </p>
                        )}
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {[
                            c.domain,
                            c.tier && t(tierLabel(c.tier)),
                            c.priority && t("Priorité {0}", [c.priority]),
                            c.location,
                          ]
                            .filter(Boolean)
                            .join(" · ") || t("Site inconnu")}
                        </p>
                        {c.intel && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground/80">
                            {cleanAiText(c.intel)
                              .replace(/^[^:\n]{2,40}:\s*/gm, "")
                              .replace(/\n+/g, " · ")}
                          </p>
                        )}
                        {note && (
                          <p className={cn("mt-1 text-xs", note.ok ? "text-success" : "text-muted-foreground")}>
                            {note.text}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{c.sector ?? "—"}</td>
                      <td className="px-3 py-2.5 tabular-nums">{c.contacts}</td>
                      <td className="px-3 py-2.5 tabular-nums">{c.applications}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            title={
                              full
                                ? t("Déjà enrichie")
                                : t("Enrichir : trouver le site, ce qu'ils font et les bonnes personnes")
                            }
                            aria-label={`Enrichir ${c.name}`}
                            disabled={Boolean(full) || running !== null}
                            onClick={() => enrich(c)}
                            className={ICON_BTN}
                          >
                            {running === c.id ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Sparkles className="size-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            title={t("Modifier")}
                            aria-label={t("Modifier {0}", [c.name])}
                            onClick={() => setEditing(editing === c.id ? null : c.id)}
                            aria-expanded={editing === c.id}
                            className={ICON_BTN}
                          >
                            <Pencil className="size-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {editing === c.id && (
                      <tr>
                        <td colSpan={7} className="p-0">
                          <EditRow c={c} onDone={() => setEditing(null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <BulkBar
        picked={[...picked]}
        noun={[t("entreprise sélectionnée"), t("entreprises sélectionnées")]}
        hint={t(
          "Pour chaque entreprise : son site, ce qu'elle fait, et les bonnes personnes (LinkedIn, puis email). Hunter seulement pour les Cœur.",
        )}
        bulk={bulk}
        onClear={() => setPicked(new Set())}
      />
    </>
  );
}
