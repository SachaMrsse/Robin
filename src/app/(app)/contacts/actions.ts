"use server";

import { getT } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { classifyForUser, importContacts } from "@/lib/data/crm";
import {
  detectColumns,
  IMPORT_FIELDS,
  toImportRows,
  type ColumnMapping,
  type ImportRow,
  type RowVerdict,
} from "@/lib/import/mapping";
import { parseSpreadsheet } from "@/lib/import/parse";
import { and, eq, sql } from "drizzle-orm";
import { attempt, type ActionResult } from "@/lib/action-result";
import { upsertCompany } from "@/lib/data/companies";
import { db, schema } from "@/lib/db";
import { addManualContact, deleteContact, searchContact, updateContact } from "@/lib/outreach/contacts";

const fieldKeys = IMPORT_FIELDS.map((f) => f.key) as [string, ...string[]];
const MappingSchema = z.partialRecord(z.enum(fieldKeys), z.number().int().min(0).max(200));

export interface ImportAnalysis {
  ok: true;
  fileName: string;
  headers: string[];
  mapping: ColumnMapping;
  rows: (ImportRow & { verdict: RowVerdict })[];
  counts: { new: number; duplicate: number; invalid: number };
  tabs?: { name: string; rows: number; included: boolean }[];
}

export type ImportResponse = ImportAnalysis | { ok: false; message: string };

async function readForm(form: FormData) {
  const t = await getT();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error(t("Choisis un fichier .xlsx ou .csv."));
  const rawSheets = form.get("sheets");
  const only = rawSheets
    ? z
        .array(z.string().max(200))
        .max(100)
        .parse(JSON.parse(String(rawSheets)))
    : undefined;
  const sheet = await parseSpreadsheet(file, { allSheets: form.get("mode") === "spontaneous", only });
  const rawMapping = form.get("mapping");
  const mapping: ColumnMapping = rawMapping
    ? (MappingSchema.parse(JSON.parse(String(rawMapping))) as ColumnMapping)
    : detectColumns(sheet.headers);
  return { file, sheet, mapping, rows: toImportRows(sheet.rows, mapping) };
}

// "spontaneous": a target list. Company-only rows count, and every company is followed.
const optionsFor = (form: FormData) => (form.get("mode") === "spontaneous" ? { companyOnly: true, follow: true } : {});

export async function analyzeImportAction(form: FormData): Promise<ImportResponse> {
  const user = await requireUser();
  try {
    const { file, sheet, mapping, rows } = await readForm(form);
    const verdicts = await classifyForUser(user.id, rows, optionsFor(form));
    const counts = { new: 0, duplicate: 0, invalid: 0 };
    verdicts.forEach((v) => counts[v.status]++);
    return {
      ok: true,
      fileName: file.name,
      headers: sheet.headers,
      mapping,
      rows: rows.map((r, i) => ({ ...r, verdict: verdicts[i] })),
      counts,
      tabs: sheet.tabs,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Fichier illisible." };
  }
}

export async function commitImportAction(form: FormData) {
  const user = await requireUser();
  try {
    const { file, rows } = await readForm(form);
    const result = await importContacts(user.id, rows, `Import : ${file.name.slice(0, 80)}`, optionsFor(form));
    revalidatePath("/contacts");
    revalidatePath("/spontaneous");
    revalidatePath("/companies");
    revalidatePath("/");
    return { ok: true as const, ...result };
  } catch (err) {
    return { ok: false as const, message: err instanceof Error ? err.message : "Import impossible." };
  }
}

function refreshContacts(companyId?: string | null) {
  for (const p of ["/contacts", "/spontaneous", "/companies"]) revalidatePath(p);
  if (companyId) revalidatePath(`/companies/${companyId}`);
}

const ContactSchema = z.object({
  id: z.uuid(),
  fullName: z.string().trim().min(1).max(200),
  title: z.string().trim().max(200),
  email: z.union([z.literal(""), z.email()]),
  phone: z.string().trim().max(40),
  phoneKind: z.enum(["mobile", "whatsapp"]),
  linkedinUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
  notes: z.string().max(5000),
});

export type ContactActionResult = { ok: boolean; message: string };

export async function updateContactAction(input: z.input<typeof ContactSchema>): Promise<ContactActionResult> {
  const t = await getT();
  const user = await requireUser();
  const p = ContactSchema.safeParse(input);
  if (!p.success) {
    const field = String(p.error.issues[0]?.path[0] ?? "");
    const label: Record<string, string> = {
      fullName: "Nom requis",
      email: t("Email invalide"),
      linkedinUrl: t("Lien LinkedIn invalide (https://…)"),
    };
    return { ok: false, message: label[field] ?? t("Champ invalide.") };
  }
  try {
    const { id, ...v } = p.data;
    const r = await updateContact(user.id, id, v);
    refreshContacts(r.companyId);
    return { ok: true, message: t("Enregistré.") };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur.") };
  }
}

/** One person: LinkedIn, then email. `bulk` keeps Hunter for the Cœur companies. */
export async function searchContactAction(id: string, bulk = false): Promise<ContactActionResult> {
  const t = await getT();
  const user = await requireUser();
  try {
    const r = await searchContact(user.id, z.uuid().parse(id), { hunterCoreOnly: bulk });
    refreshContacts(r.companyId);
    const parts = [r.found.length ? t("Trouvé : {0}", [r.found.join(", ")]) : "", r.missing.join(", ")].filter(Boolean);
    return { ok: r.found.length > 0, message: parts.join(". ") || t("Rien de nouveau.") };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur.") };
  }
}

export async function deleteContactRowAction(id: string) {
  const user = await requireUser();
  await deleteContact(user.id, z.uuid().parse(id));
  refreshContacts();
}

const NewContact = ContactSchema.omit({ id: true, notes: true }).extend({ companyName: z.string().trim().max(200) });

/** Adds a person from the Contacts page. The company is matched by name, or created. */
export async function addContactFromListAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const p = NewContact.safeParse({
    fullName: form.get("fullName") ?? "",
    title: form.get("title") ?? "",
    email: form.get("email") ?? "",
    phone: form.get("phone") ?? "",
    phoneKind: form.get("phoneKind") ?? "mobile",
    linkedinUrl: form.get("linkedinUrl") ?? "",
    companyName: form.get("companyName") ?? "",
  });
  if (!p.success) return { ok: false, message: t("Nom requis, email et LinkedIn valides.") };
  return attempt(async () => {
    const { companyName, ...v } = p.data;
    let companyId: string | null = null;
    if (companyName) {
      const [known] = await db
        .select({ id: schema.companies.id })
        .from(schema.companies)
        .where(and(eq(schema.companies.userId, user.id), sql`lower(${schema.companies.name}) = lower(${companyName})`))
        .limit(1);
      companyId = known?.id ?? (await upsertCompany(user.id, { name: companyName, source: "manuel" })).company.id;
    }
    const added = await addManualContact(user.id, companyId, v);
    if (!added) throw new Error(t("Un contact a déjà cet email."));
    refreshContacts(companyId);
    return t("{0} ajouté.", [v.fullName]);
  });
}
