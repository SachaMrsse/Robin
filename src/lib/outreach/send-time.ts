// When a spontaneous application is most likely to be read: pure, tested.
import { intlLocale, type Locale } from "@/lib/i18n/core";
import { COUNTRIES } from "@/lib/geo/countries";

const TZ: Record<string, string> = {
  fr: "Europe/Paris",
  be: "Europe/Brussels",
  ch: "Europe/Zurich",
  lu: "Europe/Luxembourg",
  uk: "Europe/London",
  de: "Europe/Berlin",
  nl: "Europe/Amsterdam",
  es: "Europe/Madrid",
  it: "Europe/Rome",
  us: "America/New_York",
  ca: "America/Toronto",
  sg: "Asia/Singapore",
  ae: "Asia/Dubai",
  nz: "Pacific/Auckland",
};

/** The company's time zone from its country label ("Nouvelle-Zélande"); Paris when unknown. */
export function timeZoneOf(country: string | null | undefined): string {
  const c = COUNTRIES.find((x) => x.label === country || x.en === country);
  return (c && TZ[c.id]) || "Europe/Paris";
}

/**
 * Sending windows, in the company's local time (0 = Sunday). Tuesday to Thursday 8:00-10:00,
 * at the top of the inbox before the day piles up; Friday 16:30-17:30, when people clear
 * their mail before the weekend. Never Monday (full inbox), evenings or weekends.
 */
const WINDOWS: Record<number, [number, number][]> = {
  2: [[8 * 60, 10 * 60]],
  3: [[8 * 60, 10 * 60]],
  4: [[8 * 60, 10 * 60]],
  5: [[16 * 60 + 30, 17 * 60 + 30]],
};
/** Minutes between two emails of the same run: a person writing, not a mailing. */
const GAP_MIN = 4;

function local(date: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return {
    y: +p.year,
    m: +p.month,
    d: +p.day,
    h: +p.hour,
    min: +p.minute,
    s: +p.second,
    wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday),
  };
}

/** A wall-clock time in `tz` as a real instant (handles summer time). */
function zoned(y: number, m: number, d: number, minutes: number, tz: string): Date {
  let t = Date.UTC(y, m - 1, d, 0, minutes);
  for (let i = 0; i < 2; i++) {
    const l = local(new Date(t), tz);
    const shown = Date.UTC(l.y, l.m - 1, l.d, l.h, l.min, l.s);
    t += Date.UTC(y, m - 1, d, 0, minutes) - shown;
  }
  return new Date(t);
}

/**
 * The next free sending slot for a company in `tz`, after `now`, at least GAP_MIN minutes away
 * from every time in `taken` (the emails already scheduled).
 */
export function bestSendTime(now: Date, tz: string, taken: Date[] = []): Date {
  const today = local(now, tz);
  const earliest = now.getTime() + 60_000;
  for (let day = 0; day < 21; day++) {
    const base = new Date(Date.UTC(today.y, today.m - 1, today.d + day, 12));
    const wd = base.getUTCDay();
    for (const [from, to] of WINDOWS[wd] ?? []) {
      for (let min = from; min < to; min += GAP_MIN) {
        const at = zoned(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), min, tz);
        if (at.getTime() < earliest) continue;
        if (taken.some((t) => Math.abs(t.getTime() - at.getTime()) < GAP_MIN * 60_000)) continue;
        return at;
      }
    }
  }
  return new Date(earliest);
}

/** "mardi 23 déc. à 8:00 (heure d'Auckland)" or "Tuesday 23 Dec at 8:00 (Auckland time)", for the screen. */
export function slotLabel(at: Date, tz: string, locale: Locale = "fr") {
  const s = new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: tz,
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
  const city = tz.split("/")[1]?.replace("_", " ");
  if (locale === "en") return `${s}${tz === "Europe/Paris" ? "" : ` (${city} time)`}`;
  const of = city && /^[AEIOUYH]/i.test(city) ? `d'${city}` : `de ${city}`;
  return `${s}${tz === "Europe/Paris" ? "" : ` (heure ${of})`}`;
}
