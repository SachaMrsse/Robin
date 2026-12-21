import { getLocale, getT } from "@/lib/i18n/server";
import { intlLocale } from "@/lib/i18n/core";
import { ArrowUpRight, CalendarDays, Phone } from "lucide-react";
import Link from "next/link";
import { HalftoneRobin } from "@/components/brand/halftone-robin";
import { cn } from "@/lib/utils";

export interface TodayData {
  replies: number;
  talks: number;
  offers: number;
  followUps: number;
  readyToSend: number;
  toApply: number;
  emailToFind: number;
  peopleToFind: number;
  coreCount: number;
  upcoming: { id: string; at: Date; call: boolean; note: string | null; company: string | null; title: string }[];
}

const day = (dl: string) => new Intl.DateTimeFormat(dl, { weekday: "short", day: "numeric", month: "short" });
const hour = (dl: string) => new Intl.DateTimeFormat(dl, { hour: "2-digit", minute: "2-digit" });

/**
 * The first thing on the home page: a printed poster (orange, the robin in cream halftone) that
 * says what to do now, and the next dates. Each line is a link to where it is done.
 */
export async function Today({ a, name }: { a: TodayData; name: string }) {
  const t = await getT();
  const dl = intlLocale(await getLocale());
  const actions = [
    ...(a.replies
      ? [
          {
            n: a.replies,
            label: t("réponses à classer"),
            hint: t("Ouvre la carte et clique « Classer avec l'IA »"),
            href: "/applications?lane=waiting",
          },
        ]
      : []),
    {
      n: a.readyToSend,
      label: t("prêtes à écrire"),
      hint: t("Personne et email trouvés"),
      href: "/spontaneous?step=3",
    },
    {
      n: a.emailToFind,
      label: t("emails à trouver"),
      hint: a.coreCount
        ? t("Hunter pour tes {0} Cœur, le format pour les autres", [a.coreCount])
        : t("Marque tes Cœur pour Hunter"),
      href: "/spontaneous?step=2",
    },
    {
      n: a.followUps,
      label: t("à relancer"),
      hint: t("Envoyées il y a 10 jours ou plus, sans réponse"),
      href: "/applications?lane=waiting",
    },
    {
      n: a.talks + a.offers,
      label: t("en process"),
      hint: t("Appels et entretiens"),
      href: "/applications?lane=talks",
    },
  ];
  const first = name.split(/\s+/)[0];

  return (
    <section className="mb-12 grid gap-3 lg:grid-cols-[1.15fr_1fr]">
      {/* The poster. */}
      <div className="relative isolate min-h-[22rem] overflow-hidden rounded-3xl bg-primary p-7 text-primary-foreground">
        <div className="flex items-start justify-between gap-4 text-[11px] leading-tight">
          <p className="font-mono tracking-[0.14em] uppercase opacity-80">
            {t("Aujourd'hui")}
            <br />
            {new Date().toLocaleDateString(dl, { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <p className="text-right">
            <span className="font-medium">{t("Rouge-gorge familier | Erithacus rubecula")}</span>
            <br />
            <span className="opacity-70">{t("Robin, trame n° 01")}</span>
          </p>
        </div>
        <HalftoneRobin
          mono
          className="pointer-events-none absolute top-10 -right-12 -z-10 h-[120%] w-auto text-primary-foreground opacity-90"
        />
        <div className="absolute bottom-7 left-7 max-w-[15rem]">
          <h2 className="font-display text-[3.4rem] leading-[0.92]">
            {t("Bonjour")}
            <br />
            {first}.
          </h2>
          <p className="mt-3 text-sm opacity-80">
            {a.readyToSend > 0
              ? t("{0} entreprise{1} t'attend{2} : écris avant qu'elles publient.", [
                  a.readyToSend,
                  a.readyToSend > 1 ? "s" : "",
                  a.readyToSend > 1 ? "ent" : "",
                ])
              : t("Rien n'attend d'être écrit. Trouve de nouvelles personnes dans Prospection.")}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <ul className="stagger grid flex-1 grid-cols-2 gap-3">
          {actions.map((x) => (
            <li key={x.label}>
              <Link
                href={x.href}
                className={cn(
                  "group flex h-full flex-col justify-between rounded-3xl p-5 transition-colors",
                  x.n > 0 ? "bg-muted/60 hover:bg-muted" : "bg-muted/30 text-muted-foreground hover:bg-muted/50",
                )}
              >
                <div className="flex items-start justify-between">
                  <span className="font-display text-5xl leading-none tabular-nums">{x.n}</span>
                  <ArrowUpRight className="size-4 opacity-40 transition-opacity group-hover:opacity-100" />
                </div>
                <div className="mt-4">
                  <p className="text-sm font-medium">{t(x.label)}</p>
                  <p className="text-xs text-muted-foreground">{t(x.hint)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        <div className="rounded-3xl bg-muted/60 p-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="eyebrow">{t("Prochaines dates")}</p>
            <Link href="/applications" className="text-xs text-muted-foreground hover:text-foreground">
              {t("Suivi")}
            </Link>
          </div>
          {a.upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("Aucune date. Quand on te répond, note-le dans Suivi : la date part dans ton Calendrier.")}
            </p>
          ) : (
            <ul className="space-y-2">
              {a.upcoming.map((u) => {
                const timed = u.at.getHours() !== 0 || u.at.getMinutes() !== 0;
                const Icon = u.call ? Phone : CalendarDays;
                return (
                  <li key={u.id} className="flex items-center gap-3 text-sm">
                    <Icon className={cn("size-4 shrink-0", u.call ? "text-primary" : "text-muted-foreground")} />
                    <span className="w-28 shrink-0 font-mono text-xs text-muted-foreground capitalize">
                      {day(dl).format(u.at)}
                      {timed && ` ${hour(dl).format(u.at)}`}
                    </span>
                    <span className="truncate">
                      <span className="font-medium">{u.company ?? u.title}</span>
                      {u.note && (
                        <span className="text-muted-foreground">
                          {" "}
                          ·{" "}
                          {/^https?:\/\//.test(u.note)
                            ? u.note.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]
                            : u.note}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
