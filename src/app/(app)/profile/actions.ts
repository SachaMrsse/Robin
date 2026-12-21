"use server";

import { getT } from "@/lib/i18n/server";
import { SIGNATURE_FIELDS, searchSentence } from "@/lib/profile/search";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt, type ActionResult } from "@/lib/action-result";
import { eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth/session";
import { addResume, deleteResume, setDefaultResume } from "@/lib/data/resumes";
import { db, schema } from "@/lib/db";

// TagInput submits a JSON array of strings.
const tags = z
  .string()
  .default("[]")
  .transform((s, ctx) => {
    try {
      const v = z.array(z.string().trim().min(1).max(100)).max(30).parse(JSON.parse(s));
      return [...new Set(v)];
    } catch {
      ctx.addIssue({ code: "custom", message: "Liste invalide" });
      return z.NEVER;
    }
  });
const optionalUrl = z.union([z.literal(""), z.url({ protocol: /^https?$/ })]);
const optionalEmail = z.union([z.literal(""), z.email()]);

const ProfileSchema = z.object({
  headline: z.string().max(200),
  summary: z.string().max(4000),
  background: z.string().max(20000).default(""),
  location: z.string().max(200),
  phone: z.string().max(40),
  phoneKind: z.enum(["mobile", "whatsapp"]).default("mobile"),
  professionalEmail: optionalEmail,
  linkedinUrl: optionalUrl,
  websiteUrl: optionalUrl,
  targetLocations: tags,
  targetRoles: tags,
  targetSectors: tags,
  skills: tags,
  languages: tags,
  searchType: z.string().max(30).default(""),
  searchDetail: z.string().max(120).default(""),
  searchStart: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}$/)]).default(""),
  searchDuration: z.string().max(40).default(""),
});

export async function saveProfileAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = ProfileSchema.safeParse(Object.fromEntries(form));
  const signatureFields = form
    .getAll("signatureFields")
    .map(String)
    .filter((f) => SIGNATURE_FIELDS.some((x) => x.id === f));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { ok: false, message: t("Champ invalide : {0}. Vérifie les emails et les URL.", [String(field ?? "?")]) };
  }
  const v = parsed.data;
  const values = {
    ...v,
    headline: v.headline || null,
    summary: v.summary || null,
    background: v.background || null,
    location: v.location || null,
    phone: v.phone || null,
    professionalEmail: v.professionalEmail || null,
    linkedinUrl: v.linkedinUrl || null,
    websiteUrl: v.websiteUrl || null,
    searchType: v.searchType || null,
    searchDetail: v.searchDetail || null,
    searchStart: v.searchStart || null,
    searchDuration: v.searchDuration || null,
    // The sentence the emails use, kept in sync with its parts.
    availability:
      searchSentence({
        type: v.searchType,
        detail: v.searchDetail,
        start: v.searchStart,
        duration: v.searchDuration,
      }) || null,
    signatureFields,
  };
  await db
    .insert(schema.profiles)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({ target: schema.profiles.userId, set: values });
  revalidatePath("/profile");
  return { ok: true, message: t("Profil enregistré.") };
}

export async function uploadResumeAction(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: t("Choisis un fichier PDF.") };
  return attempt(async () => {
    const r = await addResume(user.id, file);
    revalidatePath("/profile");
    return r.extractedText
      ? t("CV ajouté. {0} caractères lus.", [r.extractedText.length])
      : t("CV ajouté, mais son texte n'a pas pu être lu (PDF scanné ?).");
  });
}

export async function setDefaultResumeAction(id: string) {
  const user = await requireUser();
  await setDefaultResume(user.id, id);
  revalidatePath("/profile");
}

export async function deleteResumeAction(id: string) {
  const user = await requireUser();
  await deleteResume(user.id, id);
  revalidatePath("/profile");
}

/** Stores the profile photo (a small JPEG data URL made in the browser) on the account. */
export async function saveAvatarAction(dataUrl: string): Promise<{ ok: boolean; message: string }> {
  const t = await getT();
  const user = await requireUser();
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(dataUrl) || dataUrl.length > 200_000)
    return { ok: false, message: t("Photo trop lourde ou dans un format inattendu.") };
  await db.update(schema.user).set({ image: dataUrl }).where(eq(schema.user.id, user.id));
  revalidatePath("/", "layout");
  return { ok: true, message: t("Photo enregistrée.") };
}
