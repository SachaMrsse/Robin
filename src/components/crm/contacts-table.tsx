"use client";

import type { Translate } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";
import { Loader2, Pencil, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState, useTransition } from "react";
import { BulkBar, useBulkSearch } from "@/components/crm/bulk-search";
import { FilterBar, fold } from "@/components/crm/filter-bar";
import { LinkedInIcon } from "@/components/crm/linkedin-icon";
import { deleteContactRowAction, searchContactAction, updateContactAction } from "@/app/(app)/contacts/actions";
import { EmailStatus } from "@/components/crm/email-status";
import { PhoneLink } from "@/components/crm/phone-link";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { PHONE_KINDS } from "@/lib/contacts/phone";
import { roleRank } from "@/lib/outreach/targets";
import { cn } from "@/lib/utils";
import { TABLE, TABLE_SHELL, TBODY, TH, THEAD, ICON_BTN } from "@/components/ui/table";

export interface ContactRow {
  id: string;
  fullName: string;
  title: string | null;
  email: string | null;
  emailStatus: string;
  linkedinUrl: string | null;
  source: string | null;
  confidence: number | null;
  phone: string | null;
  phoneKind: string;
  notes: string | null;
  companyId: string | null;
  company: string | null;
  companyDomain: string | null;
  companyCountry?: string | null;
  companySector?: string | null;
  isDemo: boolean;
}

/** What a search on this person would look for, and what it may cost. */
function searchHint(c: ContactRow, t: Translate) {
  const wants: string[] = [];
  if (!c.linkedinUrl) wants.push(t("son LinkedIn"));
  if (!c.email || c.emailStatus === "invalid") {
    if (!c.companyDomain) wants.push(t("le site de l'entreprise"));
    wants.push(t("son email"));
  }
  return wants.length ? t("Trouver {0}", [wants.join(", ")]) : t("Déjà complet");
}

function EditRow({ c, onDone }: { c: ContactRow; onDone: () => void }) {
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
          const r = await updateContactAction({
            id: c.id,
            fullName: v("fullName"),
            title: v("title"),
            email: v("email"),
            phone: v("phone"),
            phoneKind: v("phoneKind") as "mobile" | "whatsapp",
            linkedinUrl: v("linkedinUrl"),
            notes: v("notes"),
          });
          if (!r.ok) return setError(r.message);
          onDone();
          router.refresh();
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={`n-${c.id}`}>{t("Nom")}</Label>
        <Input id={`n-${c.id}`} name="fullName" defaultValue={c.fullName} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`t-${c.id}`}>{t("Poste")}</Label>
        <Input id={`t-${c.id}`} name="title" defaultValue={c.title ?? ""} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`e-${c.id}`}>{t("Email")}</Label>
        <Input id={`e-${c.id}`} name="email" type="email" defaultValue={c.email ?? ""} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`p-${c.id}`}>{t("Téléphone")}</Label>
        <div className="flex gap-2">
          <Select
            name="phoneKind"
            defaultValue={c.phoneKind}
            aria-label={t("Type de numéro")}
            className="w-32 shrink-0"
          >
            {PHONE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {t(k.label)}
              </option>
            ))}
          </Select>
          <Input id={`p-${c.id}`} name="phone" type="tel" defaultValue={c.phone ?? ""} placeholder="06 12 34 56 78" />
        </div>
      </div>
      <div className="space-y-1 lg:col-span-2">
        <Label htmlFor={`l-${c.id}`}>{t("LinkedIn")}</Label>
        <Input
          id={`l-${c.id}`}
          name="linkedinUrl"
          defaultValue={c.linkedinUrl ?? ""}
          placeholder={t("https://www.linkedin.com/in/…")}
        />
      </div>
      <div className="space-y-1 sm:col-span-2 lg:col-span-3">
        <Label htmlFor={`o-${c.id}`}>{t("Notes")}</Label>
        <Textarea id={`o-${c.id}`} name="notes" defaultValue={c.notes ?? ""} rows={2} />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
        <Button type="submit" variant="ink" size="sm" disabled={pending}>
          {pending ? "Enregistrement…" : t("Enregistrer")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {t("Annuler")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto text-danger"
          disabled={pending}
          onClick={() => {
            if (!confirm(t("Supprimer {0} ?", [c.fullName]))) return;
            start(async () => {
              await deleteContactRowAction(c.id);
              onDone();
              router.refresh();
            });
          }}
        >
          <Trash2 className="size-3.5" /> {t("Supprimer")}
        </Button>
        {error && <p className="w-full text-sm text-danger">{error}</p>}
      </div>
    </form>
  );
}

/** Who the person is, from the title: the people worth writing to come first. */
const KINDS = [
  { value: "talent", label: "Recrutement et RH", test: (r: number) => r <= 2 },
  { value: "partners", label: "Associés et fondateurs", test: (r: number) => r === 3 },
  { value: "other", label: "Autres postes", test: (r: number) => r === 4 },
];

const options = (xs: (string | null | undefined)[]) =>
  [...new Set(xs.map((x) => x?.trim()).filter((x): x is string => Boolean(x)))]
    .sort((a, b) => a.localeCompare(b, "fr"))
    .map((v) => ({ value: v, label: v }));

const hasEmail = (c: ContactRow) => Boolean(c.email) && c.emailStatus !== "invalid";
/** How much we know about someone: the most complete first, the ones to search at the bottom. */
const infoScore = (c: ContactRow) =>
  (hasEmail(c) ? 3 : 0) +
  (hasEmail(c) && !["guessed", "unknown"].includes(c.emailStatus) ? 1 : 0) +
  (c.linkedinUrl ? 2 : 0) +
  (c.phone ? 1 : 0) +
  (c.title ? 0.5 : 0);
const isComplete = (c: ContactRow) => Boolean(c.linkedinUrl) && hasEmail(c);
const CHIPS: { key: string; label: string; test: (c: ContactRow) => boolean }[] = [
  { key: "all", label: "Tous", test: () => true },
  { key: "ready", label: "Prêts à contacter", test: (c) => hasEmail(c) && c.emailStatus !== "guessed" },
  { key: "guessed", label: "Email supposé", test: (c) => c.emailStatus === "guessed" },
  { key: "noemail", label: "Sans email", test: (c) => !hasEmail(c) },
  { key: "nolinkedin", label: "Sans LinkedIn", test: (c) => !c.linkedinUrl },
  { key: "phone", label: "Avec téléphone", test: (c) => Boolean(c.phone) },
];

export function ContactsTable({ rows: all }: { rows: ContactRow[] }) {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("all");
  const [company, setCompany] = useState("");
  const [country, setCountry] = useState("");
  const [sector, setSector] = useState("");
  const [kind, setKind] = useState("");
  const countries = useMemo(() => options(all.map((c) => c.companyCountry)), [all]);
  const sectors = useMemo(() => options(all.map((c) => c.companySector)), [all]);
  const [view, setView] = useState<"list" | "company">("list");
  const companies = useMemo(
    () =>
      [...new Map(all.filter((c) => c.companyId).map((c) => [c.companyId!, c.company ?? ""])).entries()]
        .sort((a, b) => a[1].localeCompare(b[1], "fr"))
        .map(([value, label]) => ({ value, label })),
    [all],
  );
  const base = useMemo(() => {
    const q = fold(query.trim());
    return all.filter(
      (c) =>
        (!company || c.companyId === company) &&
        (!country || c.companyCountry?.trim() === country) &&
        (!sector || c.companySector?.trim() === sector) &&
        (!kind || KINDS.find((k) => k.value === kind)!.test(roleRank(c.title))) &&
        (!q || fold([c.fullName, c.title, c.email, c.company].join(" ")).includes(q)),
    );
  }, [all, query, company, country, sector, kind]);
  const test = CHIPS.find((c) => c.key === chip)?.test ?? (() => true);
  const rows = base
    .filter(test)
    .sort((a, b) => infoScore(b) - infoScore(a) || a.fullName.localeCompare(b.fullName, "fr"));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const bulk = useBulkSearch((id) => searchContactAction(id, true));
  const incomplete = rows.filter((c) => !isComplete(c));
  const allPicked = incomplete.length > 0 && incomplete.every((c) => picked.has(c.id));
  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const [editing, setEditing] = useState<string | null>(null);
  const [searching, setSearching] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [, start] = useTransition();

  function search(c: ContactRow) {
    setSearching(c.id);
    start(async () => {
      const r = await searchContactAction(c.id);
      setNotes((n) => ({ ...n, [c.id]: { ok: r.ok, text: r.message } }));
      setSearching(null);
      router.refresh();
    });
  }

  return (
    <>
      <div className="mb-3 inline-flex rounded-full bg-muted/70 p-1 text-sm" role="group" aria-label={t("Affichage")}>
        {(
          [
            ["list", t("Liste")],
            ["company", t("Par entreprise")],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={view === k}
            onClick={() => setView(k)}
            className={cn(
              "rounded-full px-3.5 py-1.5 transition-colors",
              view === k ? "bg-surface font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <FilterBar
        query={query}
        onQuery={setQuery}
        placeholder={t("Nom, poste, email, entreprise")}
        chips={CHIPS.map((c) => ({ key: c.key, label: c.label, count: base.filter(c.test).length }))}
        active={chip}
        onChip={setChip}
        selects={[
          { label: t("Tous les postes"), value: kind, options: KINDS, onChange: setKind },
          ...(countries.length > 1
            ? [{ label: t("Tous les pays"), value: country, options: countries, onChange: setCountry }]
            : []),
          ...(sectors.length > 1
            ? [{ label: t("Tous les secteurs"), value: sector, options: sectors, onChange: setSector }]
            : []),
          { label: t("Toutes les entreprises"), value: company, options: companies, onChange: setCompany },
        ]}
        shown={rows.length}
        total={all.length}
        onReset={() => {
          setQuery("");
          setChip("all");
          setCompany("");
          setCountry("");
          setSector("");
          setKind("");
        }}
      />
      {view === "list" && incomplete.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-muted-foreground">
            {t("Les plus complets en haut. {0} personne{1} à compléter (LinkedIn ou email).", [
              incomplete.length,
              incomplete.length > 1 ? "s" : "",
            ])}
          </p>
          <Button
            type="button"
            variant="ink"
            size="sm"
            disabled={bulk.running}
            onClick={() => setPicked(new Set(incomplete.slice(0, 100).map((c) => c.id)))}
          >
            <Search className="size-3.5" />{" "}
            {t("Lancer la recherche{0}", [incomplete.length > 100 ? " (100 premiers)" : ` (${incomplete.length})`])}
          </Button>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="rounded-2xl bg-surface px-4 py-10 text-center text-sm text-muted-foreground ring-1 ring-border/60">
          {t("Personne ne correspond à ces filtres.")}
        </p>
      ) : view === "company" ? (
        <ByCompany rows={rows} />
      ) : (
        <div className={TABLE_SHELL}>
          <table className={TABLE}>
            <thead className={THEAD}>
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={t("Sélectionner les incomplets")}
                    title={t("Sélectionner les personnes à compléter")}
                    checked={allPicked}
                    onChange={() => setPicked(allPicked ? new Set() : new Set(incomplete.map((c) => c.id)))}
                    className="size-4 accent-foreground"
                  />
                </th>
                {["Nom", t("Entreprise"), "LinkedIn", "Email", t("Téléphone"), ""].map((h, i) => (
                  <th key={i} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={TBODY}>
              {rows.map((c) => {
                const complete = c.linkedinUrl && c.email && c.emailStatus !== "invalid";
                const note =
                  notes[c.id] ??
                  (bulk.results[c.id] && { ok: bulk.results[c.id].ok, text: bulk.results[c.id].message });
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
                          aria-label={t("Sélectionner {0}", [c.fullName])}
                          checked={picked.has(c.id)}
                          disabled={Boolean(complete)}
                          onChange={() => togglePick(c.id)}
                          className="size-4 accent-foreground disabled:opacity-30"
                        />
                      </td>
                      <td className="max-w-64 px-3 py-2.5">
                        <p className="flex items-center gap-1.5 font-medium">
                          <span className="truncate">{c.fullName}</span>
                          {c.isDemo && <span className="text-xs font-normal text-warning">{t("démo")}</span>}
                        </p>
                        {c.title && <p className="truncate text-xs text-muted-foreground">{t(c.title)}</p>}
                        {note && (
                          <p className={cn("mt-1 text-xs", note.ok ? "text-success" : "text-muted-foreground")}>
                            {note.text}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {c.companyId ? (
                          <Link href={`/companies/${c.companyId}`} className="hover:underline">
                            {c.company}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {c.linkedinUrl ? (
                          <a
                            href={c.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#0a66c2]/10 px-2.5 py-1 text-xs font-medium text-[#0a66c2] hover:bg-[#0a66c2]/20"
                          >
                            <LinkedInIcon className="size-3.5" /> {t("Profil")}
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground/70">{t("À trouver")}</span>
                        )}
                      </td>
                      <td className="max-w-64 px-3 py-2.5">
                        {c.email ? (
                          <div className="space-y-1">
                            <p className="truncate text-xs">{c.email}</p>
                            <span className="whitespace-nowrap">
                              <EmailStatus status={c.emailStatus} />
                              {c.confidence != null && (
                                <span className="ml-1.5 text-xs text-muted-foreground">{c.confidence}%</span>
                              )}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground/70">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {c.phone ? (
                          <PhoneLink phone={c.phone} kind={c.phoneKind} />
                        ) : (
                          <span className="text-xs text-muted-foreground/70">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            title={searchHint(c, t)}
                            aria-label={t("Compléter {0}", [c.fullName])}
                            disabled={Boolean(complete) || searching !== null}
                            onClick={() => search(c)}
                            className={ICON_BTN}
                          >
                            {searching === c.id ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <Search className="size-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            title={t("Modifier")}
                            aria-label={t("Modifier {0}", [c.fullName])}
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
        noun={[t("personne sélectionnée"), t("personnes sélectionnées")]}
        hint={t(
          "LinkedIn par Exa, puis l'email : format de l'entreprise (gratuit), Hunter seulement pour les entreprises Cœur.",
        )}
        bulk={bulk}
        onClear={() => setPicked(new Set())}
      />
    </>
  );
}

/** Contacts grouped by company: one card per company, its people inside. */
function ByCompany({ rows }: { rows: ContactRow[] }) {
  const t = useT();
  const groups = new Map<string, { id: string | null; name: string; people: ContactRow[] }>();
  for (const c of rows) {
    const key = c.companyId ?? "none";
    const g = groups.get(key) ?? { id: c.companyId, name: c.company ?? t("Sans entreprise"), people: [] };
    g.people.push(c);
    groups.set(key, g);
  }
  const info = (g: { people: ContactRow[] }) => g.people.reduce((n, p) => n + infoScore(p), 0);
  const list = [...groups.values()].sort((a, b) => info(b) - info(a) || a.name.localeCompare(b.name, "fr"));
  for (const g of list) g.people.sort((a, b) => infoScore(b) - infoScore(a));
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {list.map((g) => {
        const withMail = g.people.filter((p) => p.email && p.emailStatus !== "invalid").length;
        return (
          <section key={g.id ?? "none"} className="rounded-2xl bg-surface p-4 ring-1 ring-border/60">
            <header className="mb-3 flex items-baseline justify-between gap-2">
              {g.id ? (
                <Link href={`/companies/${g.id}`} className="truncate font-medium hover:underline">
                  {g.name}
                </Link>
              ) : (
                <span className="truncate font-medium text-muted-foreground">{g.name}</span>
              )}
              <span className="shrink-0 text-xs text-muted-foreground">
                {t("{0} personne{1} · {2} email{3}", [
                  g.people.length,
                  g.people.length > 1 ? "s" : "",
                  withMail,
                  withMail > 1 ? "s" : "",
                ])}
              </span>
            </header>
            <ul className="space-y-2.5">
              {g.people.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{c.fullName}</p>
                    {c.title && <p className="truncate text-xs text-muted-foreground">{t(c.title)}</p>}
                    {c.email && <p className="truncate text-xs text-muted-foreground">{c.email}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {c.email && <EmailStatus status={c.emailStatus} />}
                    {c.linkedinUrl ? (
                      <a
                        href={c.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t("LinkedIn de {0}", [c.fullName])}
                        className="text-[#0a66c2] hover:opacity-75"
                      >
                        <LinkedInIcon className="size-4" />
                      </a>
                    ) : (
                      <LinkedInIcon className="size-4 text-muted-foreground/30" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
