"use server";

import { getLocale, getT } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { IMPROVE_KINDS, improveText, suggestPeopleTargets, type ImproveKind } from "@/lib/ai/improve";
import { clearDemoData, seedDemoData } from "@/lib/demo/seed";

export async function loadDemoAction() {
  const user = await requireUser();
  await seedDemoData(user.id, await getLocale());
  revalidatePath("/");
}

export async function clearDemoAction() {
  const user = await requireUser();
  await clearDemoData(user.id);
  revalidatePath("/");
}

export interface QuickHit {
  group: "Entreprises" | "Personnes" | "Candidatures";
  label: string;
  detail: string;
  href: string;
}

/** Top matches for the sidebar search dropdown: a few of each kind, as you type. */
export async function quickSearchAction(q: string): Promise<QuickHit[]> {
  const user = await requireUser();
  const term = q.trim().slice(0, 100);
  if (term.length < 2) return [];
  const { searchEverything } = await import("@/lib/data/search");
  const res = await searchEverything(user.id, term);
  return [
    ...res.orgs.slice(0, 4).map((c) => ({
      group: "Entreprises" as const,
      label: c.name,
      detail: [c.sector, c.location].filter(Boolean).join(" · "),
      href: `/companies/${c.id}`,
    })),
    ...res.people.slice(0, 4).map((c) => ({
      group: "Personnes" as const,
      label: c.fullName,
      detail: [c.title, c.company].filter(Boolean).join(" · "),
      href: c.companyId ? `/companies/${c.companyId}` : `/contacts?q=${encodeURIComponent(c.fullName)}`,
    })),
    ...res.apps.slice(0, 4).map((a) => ({
      group: "Candidatures" as const,
      label: a.company ?? a.title,
      detail: a.company ? a.title : "",
      href: a.companyId ? `/companies/${a.companyId}` : "/applications",
    })),
  ];
}

export async function improveTextAction(
  kind: ImproveKind,
  text: string,
): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  const t = await getT();
  const user = await requireUser();
  if (!IMPROVE_KINDS.includes(kind) || typeof text !== "string" || text.length > 20_000)
    return { ok: false, message: t("Demande invalide.") };
  try {
    return { ok: true, text: await improveText(user.id, kind, text) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : t("L'IA n'a pas répondu.") };
  }
}

export async function suggestPeopleTargetsAction(): Promise<{ ok: boolean; targets: string[]; message?: string }> {
  const t = await getT();
  const user = await requireUser();
  try {
    return { ok: true, targets: await suggestPeopleTargets(user.id) };
  } catch (err) {
    return { ok: false, targets: [], message: err instanceof Error ? err.message : t("L'IA n'a pas répondu.") };
  }
}
