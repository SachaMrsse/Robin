import { getT } from "@/lib/i18n/server";
import { Lightbulb } from "lucide-react";
import { MIN_TOTAL, ROLE_LABEL, answered, rates, tips, type SentEmail } from "@/lib/stats/insights";

/** "What works": answer rates of the user's own emails, and tips once there is enough to say. */
export async function WhatWorks({ rows }: { rows: SentEmail[] }) {
  const t = await getT();
  if (rows.length === 0) return null;
  const replied = rows.filter((r) => answered(r.status)).length;
  const groups = [
    { title: t("Par personne"), list: rates(rows, (r) => t(ROLE_LABEL[r.role])) },
    { title: t("Par secteur"), list: rates(rows, (r) => r.sector).slice(0, 4) },
  ].filter((g) => g.list.length > 0);
  const advice = tips(rows);

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">{t("Ce qui marche")}</h2>
        <p className="text-xs text-muted-foreground">
          {t("{0} mails envoyés · {1} réponses ({2} %)", [
            rows.length,
            replied,
            Math.round((replied / rows.length) * 100),
          ])}
        </p>
      </div>
      {rows.length < MIN_TOTAL ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
          {t("Encore {0} envois et Robin te dira ce qui marche le mieux pour toi.", [MIN_TOTAL - rows.length])}
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr_1.2fr]">
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className="mb-2 text-xs tracking-wider text-muted-foreground uppercase">{g.title}</h3>
              <ul className="space-y-2">
                {g.list.map((r) => (
                  <li key={r.label} className="text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="truncate">{r.label}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {Math.round(r.rate * 100)} % · {r.sent}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-700"
                        style={{ width: `${Math.max(3, Math.round(r.rate * 100))}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <ul className="space-y-2">
            {advice.length === 0 ? (
              <li className="text-sm text-muted-foreground">
                {t("Pas d'écart net pour l'instant : continue, les tendances arrivent.")}
              </li>
            ) : (
              advice.map((a) => (
                <li key={a.text} className="flex gap-2 rounded-xl bg-primary/8 px-3 py-2 text-sm">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>
                    {t(
                      a.text,
                      a.values.map((v) => (typeof v === "string" ? t(v) : v)),
                    )}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
