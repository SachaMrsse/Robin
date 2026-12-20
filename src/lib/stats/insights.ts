// "What works": answer rates of the user's own spontaneous emails, by sector, kind of person,
// country and weekday, and up to three tips drawn from them. Pure, tested.
import { PRE_APPLY, type Status } from "./funnel";

export interface SentEmail {
  status: Status;
  sector: string | null;
  country: string | null;
  /** "recruit" (talent, HR), "lead" (founders, partners), "other". */
  role: "recruit" | "lead" | "other";
  /** 0 = Sunday … 6 = Saturday, in the company's time zone when known. */
  weekday: number;
}

export interface Rate {
  label: string;
  sent: number;
  replied: number;
  rate: number;
}

/** Fewer emails than this in a group: too few to say anything. */
export const MIN_GROUP = 4;
/** Fewer emails than this overall: no tips yet. */
export const MIN_TOTAL = 15;

/** The company answered (yes, no or later): anything past "sent" but silence. */
export function answered(status: Status) {
  return !PRE_APPLY.includes(status) && !["applied", "no_response", "withdrawn"].includes(status);
}

export function rates(rows: SentEmail[], key: (r: SentEmail) => string | null): Rate[] {
  const groups = new Map<string, { sent: number; replied: number }>();
  for (const r of rows) {
    const k = key(r)?.trim();
    if (!k) continue;
    const g = groups.get(k) ?? { sent: 0, replied: 0 };
    g.sent++;
    if (answered(r.status)) g.replied++;
    groups.set(k, g);
  }
  return [...groups.entries()]
    .filter(([, g]) => g.sent >= MIN_GROUP)
    .map(([label, g]) => ({ label, ...g, rate: g.replied / g.sent }))
    .sort((a, b) => b.rate - a.rate || b.sent - a.sent);
}

export const ROLE_LABEL = { recruit: "Recrutement et RH", lead: "Associés et fondateurs", other: "Autres postes" };
export const WEEKDAY = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Up to three tips, each a French source text and its values (translated on display). */
export function tips(rows: SentEmail[]): { text: string; values: (string | number)[] }[] {
  if (rows.length < MIN_TOTAL) return [];
  const overall = rows.filter((r) => answered(r.status)).length / rows.length;
  const pct = (x: number) => Math.round(x * 100);
  const out: { text: string; values: (string | number)[]; gap: number }[] = [];
  const best = (list: Rate[]) => (list.length >= 2 && list[0].rate - overall >= 0.08 ? list[0] : null);
  const sector = best(rates(rows, (r) => r.sector));
  if (sector)
    out.push({
      text: "Le secteur {0} te répond le plus : {1} % contre {2} % en moyenne. Cherches-en d'autres au tour 1.",
      values: [sector.label, pct(sector.rate), pct(overall)],
      gap: sector.rate - overall,
    });
  const role = best(rates(rows, (r) => ROLE_LABEL[r.role]));
  if (role)
    out.push({
      text: "Écrire à « {0} » marche mieux : {1} % de réponses. Coche-les en premier dans Paramètres > Prospection.",
      values: [role.label, pct(role.rate)],
      gap: role.rate - overall,
    });
  const day = best(rates(rows, (r) => WEEKDAY[r.weekday]));
  if (day)
    out.push({
      text: "Tes mails du {0} obtiennent {1} % de réponses : c'est ton meilleur jour d'envoi.",
      values: [day.label, pct(day.rate)],
      gap: day.rate - overall,
    });
  const country = best(rates(rows, (r) => r.country));
  if (country)
    out.push({
      text: "{0} répond le plus ({1} %) : vise plus d'entreprises là-bas.",
      values: [country.label, pct(country.rate)],
      gap: country.rate - overall,
    });
  return out
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 3)
    .map(({ text, values }) => ({ text, values }));
}
