import { getT } from "@/lib/i18n/server";
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { extractText, getDocumentProxy } from "unpdf";
import { db, schema } from "@/lib/db";
import { deleteStoredFile, saveFile } from "@/lib/storage";
import { resumeLanguage } from "./resume-language";

const { resumes } = schema;
const MAX_RESUME_BYTES = 5 * 1024 * 1024;

async function extractPdfText(data: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: true });
  // Postgres text rejects NUL characters, which some PDFs contain.
  return text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Stores a PDF CV and its extracted text. The file itself is never modified. */
export async function addResume(userId: string, file: File, kind: DocumentKind = "cv") {
  const t = await getT();
  if (file.size > MAX_RESUME_BYTES) throw new Error(t("Le fichier dépasse 5 Mo."));
  const data = Buffer.from(await file.arrayBuffer());
  if (data.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error(t("Le fichier n'est pas un PDF."));
  let text: string | null = null;
  try {
    text = await extractPdfText(data);
  } catch {
    text = null;
  }
  const storagePath = await saveFile(userId, data, "pdf");
  const existing = await listResumes(userId, kind);
  try {
    const [row] = await db
      .insert(resumes)
      .values({
        userId,
        label: file.name.replace(/\.pdf$/i, "").slice(0, 120),
        fileName: file.name.slice(0, 200),
        storagePath,
        sizeBytes: data.length,
        extractedText: text,
        isDefault: kind === "cv" && existing.length === 0,
        kind,
      })
      .returning();
    return row;
  } catch (err) {
    await deleteStoredFile(storagePath); // no orphan file if the row could not be saved
    throw err;
  }
}

/** "cv": the CVs (one is picked per email). "attachment": documents joined to every outreach email. */
export type DocumentKind = "cv" | "attachment";

export function listResumes(userId: string, kind: DocumentKind = "cv") {
  return db
    .select()
    .from(resumes)
    .where(and(eq(resumes.userId, userId), eq(resumes.kind, kind)))
    .orderBy(desc(resumes.createdAt));
}

export async function setDefaultResume(userId: string, id: string) {
  await db.transaction(async (tx) => {
    await tx.update(resumes).set({ isDefault: false }).where(eq(resumes.userId, userId));
    await tx
      .update(resumes)
      .set({ isDefault: true })
      .where(and(eq(resumes.userId, userId), eq(resumes.id, id)));
  });
}

export async function deleteResume(userId: string, id: string) {
  const [row] = await db
    .delete(resumes)
    .where(and(eq(resumes.userId, userId), eq(resumes.id, id)))
    .returning();
  if (row) await deleteStoredFile(row.storagePath);
}

/** The CV in the email's language if there is one, else the default CV. */
export async function pickResume(userId: string, language: "fr" | "en") {
  const all = await listResumes(userId);
  return all.find((r) => resumeLanguage(r.fileName) === language) ?? all.find((r) => r.isDefault) ?? all[0] ?? null;
}
