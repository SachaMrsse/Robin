"use client";

import { useT } from "@/lib/i18n/client";
import { useActionState, useState } from "react";
import {
  SEARCH_DETAILS,
  SEARCH_DURATIONS,
  SEARCH_TYPES,
  SIGNATURE_FIELDS,
  contactLine,
  detailFor,
  searchSentence,
  type SearchParts,
} from "@/lib/profile/search";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { AIImprove } from "@/components/ui/ai-improve";
import { PHONE_KINDS } from "@/lib/contacts/phone";
import { TagInput } from "@/components/ui/tag-input";
import { cn } from "@/lib/utils";
import { saveProfileAction } from "./actions";

export interface ProfileValues {
  headline: string;
  summary: string;
  background: string;
  location: string;
  phone: string;
  phoneKind: string;
  professionalEmail: string;
  linkedinUrl: string;
  websiteUrl: string;
  availability: string;
  search: SearchParts;
  signatureFields: string[];
  name: string;
  targetLocations: string[];
  targetRoles: string[];
  targetSectors: string[];
  skills: string[];
  languages: string[];
}

function Section({
  id,
  title,
  hint,
  children,
}: {
  id?: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="grid scroll-mt-6 gap-x-10 gap-y-4 border-t border-border py-8 md:grid-cols-[200px_1fr]">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({
  label,
  htmlFor,
  wide,
  children,
}: {
  label: string;
  htmlFor: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2")}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function ProfileForm({ values: v }: { values: ProfileValues }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProfileAction, null);
  return (
    <form action={action} className="max-w-4xl">
      <Section
        id="recherche"
        title={t("Ce que tu cherches")}
        hint={t("Guide la découverte d'entreprises, d'offres et le ton des emails. Entrée pour ajouter.")}
      >
        <Field label={t("Destinations possibles")} htmlFor="targetLocations" wide>
          <TagInput
            id="targetLocations"
            name="targetLocations"
            defaultValue={v.targetLocations}
            placeholder={t("Paris, Londres, Remote…")}
          />
        </Field>
        <Field label={t("Postes visés")} htmlFor="targetRoles" wide>
          <TagInput id="targetRoles" name="targetRoles" defaultValue={v.targetRoles} />
        </Field>
        <Field label={t("Secteurs")} htmlFor="targetSectors" wide>
          <TagInput id="targetSectors" name="targetSectors" defaultValue={v.targetSectors} />
        </Field>
        <SearchFields initial={v.search} />
      </Section>

      <Section
        id="identite"
        title={t("Identité et signature")}
        hint={t("Ton titre et tes coordonnées. Coche ce qui doit apparaître sous ton nom, à la fin de chaque mail.")}
      >
        <Field label={t("Titre")} htmlFor="headline" wide>
          <Input id="headline" name="headline" defaultValue={v.headline} />
          <AIImprove kind="headline" target="headline" className="mt-2" />
        </Field>
        <Field label={t("Où tu es aujourd'hui")} htmlFor="location">
          <Input id="location" name="location" defaultValue={v.location} />
        </Field>
        <Field label={t("Téléphone")} htmlFor="phone">
          <div className="flex gap-2">
            <Select
              name="phoneKind"
              defaultValue={v.phoneKind}
              aria-label={t("Type de numéro")}
              className="w-32 shrink-0"
            >
              {PHONE_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {t(k.label)}
                </option>
              ))}
            </Select>
            <Input id="phone" name="phone" type="tel" defaultValue={v.phone} placeholder="06 12 34 56 78" />
          </div>
        </Field>
        <Field label={t("Email professionnel")} htmlFor="professionalEmail">
          <Input id="professionalEmail" name="professionalEmail" type="email" defaultValue={v.professionalEmail} />
        </Field>
        <Field label={t("LinkedIn")} htmlFor="linkedinUrl">
          <Input
            id="linkedinUrl"
            name="linkedinUrl"
            defaultValue={v.linkedinUrl}
            placeholder={t("https://www.linkedin.com/in/...")}
          />
        </Field>
        <Field label={t("Site / portfolio")} htmlFor="websiteUrl" wide>
          <Input id="websiteUrl" name="websiteUrl" defaultValue={v.websiteUrl} placeholder={t("https://...")} />
        </Field>
        <SignatureFields v={v} />
      </Section>

      <Section id="competences" title={t("Compétences et langues")}>
        <Field label={t("Compétences")} htmlFor="skills" wide>
          <TagInput id="skills" name="skills" defaultValue={v.skills} />
        </Field>
        <Field label={t("Langues")} htmlFor="languages" wide>
          <TagInput id="languages" name="languages" defaultValue={v.languages} />
        </Field>
      </Section>

      <Section
        id="presentation"
        title={t("Présentation")}
        hint={t("Quelques lignes que l'IA reprend dans tes mails. « Améliorer avec l'IA » réécrit sans rien inventer.")}
      >
        <div className="sm:col-span-2">
          <Textarea id="summary" name="summary" aria-label={t("Présentation")} rows={6} defaultValue={v.summary} />
          <AIImprove kind="summary" target="summary" className="mt-2" />
        </div>
      </Section>

      <Section
        id="parcours"
        title={t("Parcours détaillé")}
        hint={t(
          "Expériences, projets, formation, avec les chiffres exacts. L'IA s'appuie dessus pour les CV, lettres et emails ciblés, sans relire ton PDF à chaque fois.",
        )}
      >
        <div className="sm:col-span-2">
          <Textarea
            id="background"
            name="background"
            aria-label={t("Parcours détaillé")}
            rows={18}
            defaultValue={v.background}
            className="text-xs"
          />
          <AIImprove kind="background" target="background" className="mt-2" />
        </div>
      </Section>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-background/90 py-4 backdrop-blur">
        <Button type="submit" variant="ink" size="sm" disabled={pending}>
          {pending ? "Enregistrement…" : t("Enregistrer le profil")}
        </Button>
        {state && !pending && (
          <span role="status" className={cn("text-xs", state.ok ? "text-success" : "text-danger")}>
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}

function SearchFields({ initial }: { initial: SearchParts }) {
  const t = useT();
  const [p, setP] = useState<SearchParts>(initial);
  const set = (k: keyof SearchParts) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setP((x) => {
      const next = { ...x, [k]: e.target.value };
      // A new type has its own choices: drop the ones that no longer fit.
      if (k === "type") {
        if (x.detail && !detailFor(next.type, x.detail)) next.detail = "";
        if (x.duration && !(SEARCH_DURATIONS[next.type ?? ""] ?? []).includes(x.duration)) next.duration = "";
      }
      return next;
    });
  const sentence = searchSentence(p);
  const details = SEARCH_DETAILS[p.type ?? ""] ?? [];
  const durations = SEARCH_DURATIONS[p.type ?? ""] ?? [];
  return (
    <div className="space-y-4 sm:col-span-2">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Type de poste")} htmlFor="searchType">
          <Select id="searchType" name="searchType" value={p.type ?? ""} onChange={set("type")} className="w-full">
            <option value="">{t("Choisir…")}</option>
            {SEARCH_TYPES.map((item) => (
              <option key={item.id} value={item.id}>
                {t(item.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Précision (facultatif)")} htmlFor="searchDetail">
          {details.length > 0 ? (
            <Select
              id="searchDetail"
              name="searchDetail"
              value={detailFor(p.type, p.detail)?.id ?? ""}
              onChange={set("detail")}
              className="w-full"
            >
              <option value="">{t("Aucune")}</option>
              {details.map((d) => (
                <option key={d.id} value={d.id}>
                  {t(d.label)}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              id="searchDetail"
              name="searchDetail"
              value={p.detail ?? ""}
              onChange={set("detail")}
              placeholder={t("en finance, en M&A…")}
            />
          )}
        </Field>
        <Field label={t("À partir de")} htmlFor="searchStart">
          <Input id="searchStart" name="searchStart" type="month" value={p.start ?? ""} onChange={set("start")} />
        </Field>
        <Field label={t("Durée (facultatif)")} htmlFor="searchDuration">
          <Select
            id="searchDuration"
            name="searchDuration"
            value={p.duration ?? ""}
            onChange={set("duration")}
            disabled={durations.length === 0}
            className="w-full"
          >
            <option value="">{durations.length ? t("Indifférente") : t("Sans objet")}</option>
            {durations.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
            {p.duration && !durations.includes(p.duration) && <option value={p.duration}>{p.duration}</option>}
          </Select>
        </Field>
      </div>
      <p className="rounded-xl bg-primary/5 px-4 py-3 text-sm ring-1 ring-primary/15">
        <span className="text-xs text-muted-foreground">{t("Dans tes mails :")} </span>
        {sentence ? (
          <>{t("« Je recherche actuellement {0}. »", [sentence])}</>
        ) : (
          <span className="text-muted-foreground">{t("choisis un type de poste.")}</span>
        )}
      </p>
    </div>
  );
}

function SignatureFields({ v }: { v: ProfileValues }) {
  const t = useT();
  const [fields, setFields] = useState<string[]>(v.signatureFields);
  const line = contactLine(
    {
      phone: v.phone,
      phoneKind: v.phoneKind,
      email: v.professionalEmail,
      linkedinUrl: v.linkedinUrl,
      websiteUrl: v.websiteUrl,
    },
    fields,
  );
  return (
    <div className="space-y-3 sm:col-span-2">
      <p className="text-sm font-medium">{t("Me contacter par")}</p>
      <div className="flex flex-wrap gap-2">
        {SIGNATURE_FIELDS.map((f) => {
          const on = fields.includes(f.id);
          return (
            <label
              key={f.id}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm ring-1 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-primary/40",
                on
                  ? "bg-primary text-primary-foreground ring-primary"
                  : "bg-surface text-muted-foreground ring-border/70 hover:text-foreground",
              )}
            >
              <input
                type="checkbox"
                name="signatureFields"
                value={f.id}
                checked={on}
                onChange={() => setFields((x) => (on ? x.filter((y) => y !== f.id) : [...x, f.id]))}
                className="sr-only"
              />
              {t(f.label)}
            </label>
          );
        })}
      </div>
      <div className="rounded-xl bg-surface px-4 py-3 text-sm leading-relaxed ring-1 ring-border/60">
        <p className="mb-1 text-xs text-muted-foreground">{t("Aperçu de la signature (après enregistrement)")}</p>
        <p>{t("Bien cordialement,")}</p>
        <p>{v.name || t("Ton nom")}</p>
        <p className="text-muted-foreground">{line || t("Aucune coordonnée cochée.")}</p>
      </div>
    </div>
  );
}
