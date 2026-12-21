import { intlLocale } from "@/lib/i18n/core";
import { getLocale, getT } from "@/lib/i18n/server";
import Link from "next/link";
import { AssistantForm } from "@/components/assistant/assistant-form";
import { CopyButton } from "@/components/assistant/copy-button";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { resolveAI } from "@/lib/ai/resolve";
import { TASKS, type Task } from "@/lib/assistant/prompt";
import { listAssistantRuns } from "@/lib/assistant/run";
import { requireUser } from "@/lib/auth/session";
import { listCompanies } from "@/lib/data/crm";
import { listResumes } from "@/lib/data/resumes";
import { db, schema } from "@/lib/db";
import { eq } from "drizzle-orm";
import { deleteRunAction } from "./actions";

export default async function AssistantPage() {
  const t = await getT();
  const dl = intlLocale(await getLocale());
  const fmt = new Intl.DateTimeFormat(dl, { dateStyle: "short", timeStyle: "short" });
  const user = await requireUser();
  const [ai, companies, runs, resumes, [profile]] = await Promise.all([
    resolveAI(user.id),
    listCompanies(user.id),
    listAssistantRuns(user.id),
    listResumes(user.id),
    db
      .select({ headline: schema.profiles.headline, background: schema.profiles.background })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, user.id)),
  ]);
  const known = [
    { ok: Boolean(profile?.headline), label: profile?.headline ? t("Profil rempli") : t("Profil vide") },
    {
      ok: Boolean(profile?.background),
      label: profile?.background ? t("Parcours détaillé") : t("Parcours à compléter"),
    },
    { ok: resumes.length > 0, label: `${resumes.length} CV` },
    { ok: Boolean(ai), label: ai ? `IA : ${ai.provider.name}` : t("Aucune IA connectée") },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Assistant"
        title={t("Un document prêt pour chaque candidature")}
        description={t(
          "Choisis ce que tu veux, donne l'entreprise ou l'offre, Robin rédige à partir de ton profil. Rien n'est envoyé.",
        )}
      />
      <div className="-mt-4 mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{t("Ce que Robin utilise :")}</span>
        {known.map((k) => (
          <span key={k.label} className="inline-flex items-center gap-1.5">
            <span className={k.ok ? "size-1.5 rounded-full bg-success" : "size-1.5 rounded-full bg-warning"} />
            {t(k.label)}
          </span>
        ))}
        <Link href="/profile" className="underline-offset-4 hover:text-foreground hover:underline">
          {t("Modifier mon profil")}
        </Link>
      </div>
      <AssistantForm companies={companies.map((c) => c.name)} aiReady={Boolean(ai)} />

      {runs.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("Historique")}</h2>
          <ul className="divide-y divide-dotted divide-border rounded-2xl ring-1 ring-border/60 bg-surface">
            {runs.map((r) => {
              const task = r.action.replace("assistant.", "") as Task;
              const input = (r.input ?? {}) as { company?: string };
              const text = (r.output as { text?: string } | null)?.text ?? "";
              return (
                <li key={r.id}>
                  <details className="group">
                    <summary className="flex cursor-pointer items-center justify-between gap-4 px-4 py-2.5 text-sm hover:bg-muted/40">
                      <span>
                        <span className="font-medium">{TASKS[task]?.label ?? task}</span>
                        {input.company && <span className="text-muted-foreground"> · {input.company}</span>}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {r.status === "error" ? (
                          <span className="text-danger">{t("échec")}</span>
                        ) : (
                          fmt.format(r.startedAt)
                        )}
                      </span>
                    </summary>
                    <div className="border-t border-border px-4 py-3">
                      {text ? (
                        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{text}</pre>
                      ) : (
                        <p className="text-sm text-danger">{r.error}</p>
                      )}
                      <div className="mt-3 flex gap-2">
                        {text && <CopyButton text={text} />}
                        <form action={deleteRunAction}>
                          <input type="hidden" name="id" value={r.id} />
                          <Button type="submit" size="sm" variant="ghost">
                            {t("Supprimer")}
                          </Button>
                        </form>
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
