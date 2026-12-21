"use server";

import { getT } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { TASKS, type Task } from "@/lib/assistant/prompt";
import { deleteAssistantRun, runAssistant } from "@/lib/assistant/run";
import { requireUser } from "@/lib/auth/session";

export type AssistantState = { ok: true; text: string; model: string } | { ok: false; message: string } | null;

const Schema = z.object({
  task: z.enum(Object.keys(TASKS) as [Task, ...Task[]]),
  language: z.enum(["fr", "en"]),
  company: z.string().trim().max(200).optional(),
  recipient: z.string().trim().max(200).optional(),
  offer: z.string().trim().max(20000).optional(),
  question: z.string().trim().max(4000).optional(),
});

export async function askAssistantAction(_prev: AssistantState, form: FormData): Promise<AssistantState> {
  const t = await getT();
  const user = await requireUser();
  const parsed = Schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: t("Demande invalide.") };
  const v = parsed.data;
  if (TASKS[v.task].needsOffer && !v.offer) return { ok: false, message: t("Colle le texte de l'offre.") };
  if ((v.task === "email" || v.task === "linkedin") && !v.company)
    return { ok: false, message: t("Indique l'entreprise.") };
  if ((v.task === "ask" || v.task === "answer") && !v.question) return { ok: false, message: t("Écris ta question.") };
  if (!v.offer && !v.question && !v.company)
    return { ok: false, message: t("Indique au moins une entreprise, une offre ou une question.") };
  try {
    const res = await runAssistant(user.id, {
      ...v,
      company: v.company || undefined,
      recipient: v.recipient || undefined,
      offer: v.offer || undefined,
      question: v.question || undefined,
    });
    revalidatePath("/assistant");
    return { ok: true, text: res.text, model: res.model };
  } catch (err) {
    console.error(err);
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur inattendue.") };
  }
}

export async function deleteRunAction(form: FormData) {
  const user = await requireUser();
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) await deleteAssistantRun(user.id, id.data);
  revalidatePath("/assistant");
}
