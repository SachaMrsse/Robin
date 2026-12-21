"use server";

import { getT } from "@/lib/i18n/server";
import { enrichCompany, updateCompany } from "@/lib/outreach/company-enrich";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/session";
import { setCompanyWebsite, setCore, setFollow, updateCompanyNotes, upsertCompany } from "@/lib/data/companies";
import { addManualContact, deleteContact, findCompanyContacts, verifyContactEmail } from "@/lib/outreach/contacts";
import { deleteDraft, generateOutreachEmail, saveDraftToMailbox, updateDraft } from "@/lib/outreach/email";
import { analyzeCompany } from "@/lib/outreach/intel";

const uuid = z.uuid();
const field = (form: FormData, k: string) => String(form.get(k) ?? "").trim();

function refresh(companyId?: string) {
  revalidatePath("/companies");
  revalidatePath("/spontaneous");
  revalidatePath("/contacts");
  if (companyId) revalidatePath(`/companies/${companyId}`);
}

export async function addCompanyAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const name = field(form, "name");
  if (!name) return { ok: false, message: t("Donne un nom à l'entreprise.") };
  return attempt(async () => {
    const { company, created } = await upsertCompany(user.id, {
      name,
      website: field(form, "website") || null,
      source: field(form, "source") || "manuel",
      description: field(form, "description") || null,
      follow: form.get("follow") !== "false",
    });
    refresh(company.id);
    return created
      ? t("{0} ajoutée et suivie.", [company.name])
      : t("{0} était déjà dans ta liste : suivie.", [company.name]);
  });
}

export async function toggleFollowAction(id: string, follow: boolean) {
  const user = await requireUser();
  await setFollow(user.id, uuid.parse(id), follow);
  refresh(id);
}

export async function toggleCoreAction(id: string, core: boolean) {
  const user = await requireUser();
  await setCore(user.id, uuid.parse(id), core);
  refresh(id);
}

export async function saveNotesAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const id = uuid.parse(field(form, "companyId"));
  await updateCompanyNotes(user.id, id, field(form, "notes").slice(0, 5000));
  revalidatePath(`/companies/${id}`);
  return { ok: true, message: t("Notes enregistrées.") };
}

export async function analyzeCompanyAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const id = uuid.parse(field(form, "companyId"));
  return attempt(async () => {
    await analyzeCompany(user.id, id);
    refresh(id);
    return t("Analyse à jour.");
  });
}

export async function findContactsAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const id = uuid.parse(field(form, "companyId"));
  return attempt(async () => {
    const r = await findCompanyContacts(user.id, id);
    refresh(id);
    if (r.created === 0 && r.known === 0 && r.fromPattern === 0) return t("Aucune personne trouvée pour l'instant.");
    const parts = [
      r.created && t("{0} nouvelle{1} personne{2}", [r.created, r.created > 1 ? "s" : "", r.created > 1 ? "s" : ""]),
      r.fromPattern &&
        t("{0} email{1} déduit{2} du format", [
          r.fromPattern,
          r.fromPattern > 1 ? "s" : "",
          r.fromPattern > 1 ? "s" : "",
        ]),
      r.creditsUsed && t("{0} crédit Hunter utilisé", [r.creditsUsed]),
    ].filter(Boolean);
    return parts.length ? `${parts.join(", ")}.` : t("Rien de nouveau, tout était déjà connu.");
  });
}

export async function verifyContactAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const contactId = uuid.parse(field(form, "contactId"));
  return attempt(async () => {
    const r = await verifyContactEmail(user.id, contactId);
    refresh(field(form, "companyId") || undefined);
    const labels: Record<string, string> = {
      valid: "adresse valide",
      invalid: t("adresse invalide"),
      accept_all: t("domaine qui accepte tout : impossible de confirmer"),
      webmail: "adresse personnelle",
      disposable: "adresse jetable",
      unknown: t("résultat inconnu"),
    };
    return `Hunter : ${labels[r.hunterStatus] ?? r.hunterStatus} (score ${r.score}).`;
  });
}

const ContactSchema = z.object({
  fullName: z.string().trim().min(1).max(200),
  title: z.string().trim().max(200),
  email: z.union([z.literal(""), z.email()]),
  linkedinUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]),
});

export async function addContactAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = ContactSchema.safeParse({
    fullName: field(form, "fullName"),
    title: field(form, "title"),
    email: field(form, "email"),
    linkedinUrl: field(form, "linkedinUrl"),
  });
  if (!parsed.success) return { ok: false, message: t("Nom requis, email et LinkedIn valides.") };
  const companyId = field(form, "companyId") ? uuid.parse(field(form, "companyId")) : null;
  const added = await addManualContact(user.id, companyId, parsed.data);
  refresh(companyId ?? undefined);
  return added ? { ok: true, message: t("Contact ajouté.") } : { ok: false, message: t("Cet email existe déjà.") };
}

export async function deleteContactAction(id: string, companyId?: string) {
  const user = await requireUser();
  await deleteContact(user.id, uuid.parse(id));
  refresh(companyId);
}

export async function generateEmailAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const companyId = uuid.parse(field(form, "companyId"));
  const contactId = field(form, "contactId") ? uuid.parse(field(form, "contactId")) : null;
  const language = field(form, "language") === "en" ? "en" : "fr";
  return attempt(async () => {
    const d = await generateOutreachEmail(user.id, companyId, contactId, language);
    refresh(companyId);
    return t("Email rédigé par {0}. Relis-le avant tout.", [d.generatedBy]);
  });
}

const DraftSchema = z.object({
  id: z.uuid(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(6000),
  toEmail: z.union([z.literal(""), z.email()]),
});

function parseDraft(form: FormData) {
  return DraftSchema.safeParse({
    id: field(form, "id"),
    subject: field(form, "subject"),
    body: String(form.get("body") ?? "").trim(),
    toEmail: field(form, "toEmail"),
  });
}

export async function saveDraftAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = parseDraft(form);
  if (!parsed.success) return { ok: false, message: t("Objet et texte requis, destinataire valide.") };
  const intent = field(form, "intent");
  return attempt(async () => {
    await updateDraft(user.id, parsed.data.id, parsed.data);
    if (intent !== "mailbox") {
      refresh(field(form, "companyId") || undefined);
      return t("Modifications enregistrées.");
    }
    const r = await saveDraftToMailbox(user.id, parsed.data.id);
    refresh(field(form, "companyId") || undefined);
    return t("Brouillon créé dans « {0} »{1}. Relis-le et envoie-le depuis ta boîte.", [
      r.folder,
      r.attached
        ? t(" avec {0} pièce{1} jointe{2}", [r.attached, r.attached > 1 ? "s" : "", r.attached > 1 ? "s" : ""])
        : t(" (sans CV : ajoute-le dans Profil)"),
    ]);
  });
}

export async function deleteDraftAction(id: string, companyId: string) {
  const user = await requireUser();
  await deleteDraft(user.id, uuid.parse(id));
  refresh(companyId);
}

export async function setWebsiteAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const id = uuid.parse(field(form, "companyId"));
  return attempt(async () => {
    await setCompanyWebsite(user.id, id, field(form, "website"));
    refresh(id);
    return t("Site web enregistré.");
  });
}

const CompanySchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(200),
  website: z.string().trim().max(300),
  sector: z.string().trim().max(200),
  location: z.string().trim().max(200),
  tier: z.string().trim().max(40),
  priority: z.enum(["", "A", "B", "C"]),
  notes: z.string().max(5000),
});

export async function updateCompanyAction(
  input: z.input<typeof CompanySchema>,
): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  const p = CompanySchema.safeParse(input);
  if (!p.success) return { ok: false, message: "Nom requis." };
  try {
    const { id, ...v } = p.data;
    await updateCompany(user.id, id, v);
    for (const path of ["/companies", `/companies/${id}`, "/spontaneous"]) revalidatePath(path);
    return { ok: true, message: t("Enregistré.") };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur.") };
  }
}

export async function enrichCompanyAction(id: string): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  try {
    const r = await enrichCompany(user.id, z.uuid().parse(id));
    for (const path of ["/companies", `/companies/${id}`, "/spontaneous", "/contacts"]) revalidatePath(path);
    const parts = [r.done.length ? t("Ajouté : {0}", [r.done.join(", ")]) : "", r.notes.join(", ")].filter(Boolean);
    return { ok: r.done.length > 0, message: parts.join(". ") || t("Rien de nouveau.") };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur.") };
  }
}
