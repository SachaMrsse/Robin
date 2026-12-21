import { getT } from "@/lib/i18n/server";
export type ActionResult = { ok: boolean; message: string } | null;

/** Runs a server-side step and turns errors into a message the UI can show. */
export async function attempt(fn: () => Promise<string>): Promise<ActionResult> {
  const t = await getT();
  try {
    return { ok: true, message: await fn() };
  } catch (err) {
    console.error(err);
    return { ok: false, message: err instanceof Error ? err.message : t("Erreur inattendue.") };
  }
}
