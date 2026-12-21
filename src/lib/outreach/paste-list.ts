// "Coller une liste": company names read from text copied off a ranking, a stock list or a
// startup database (one company per line, mixed with prices, tickers, years and taglines).
// Pure, tested.

/** Lines that are never a company: prices, percentages, tickers, years, places, page furniture. */
const NOISE = [
  /^[$€£¥]|^[+-]?\d[\d\s.,]*\s*(%|[kmb]|bn|m€|k€)?$/i, // $15.52 B, 1.51%, 2016, 12
  /^[A-Z0-9]{1,6}\.[A-Z]{1,3}$/, // FPH.NZ, XRO.AX
  /^(favorite icon|close ad|ad|logo|unicorn|fast growing|dealroom profile unavailable|price.*|#|company|founded|hq|funding)\b/i,
  /\$\d+\s*[mbk]\+?\s*revenue/i, // $25M+ revenue
  /,\s*(new zealand|australia|france|united kingdom|usa|united states)\s*$/i, // Auckland, New Zealand
  /^(new zealand|australia|france)$/i,
  /^\p{Regional_Indicator}{2}/u, // 🇳🇿 New Zealand
];

/** Legal suffixes dropped from a name ("Kiwibank Limited" -> "Kiwibank"). */
const LEGAL = /\s*(\((nz|new zealand)\)\s*)?\b(limited|ltd\.?|inc\.?|llc|plc|pty|sas|sa|corporation|corp\.?)\s*$/i;

/** One line cleaned into a company name, or null when it is not one. */
export function companyName(line: string): string | null {
  let s = line
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\d+\s*[.)-]?\s+(?=\D)/, "") // "12 Xero", "3. Halter"
    .replace(/\s+logo\s*\S?$/i, "") // "Halter logoH", "Infratil logo"
    .replace(/^favorite icon\s+\d*\s*/i, "")
    .trim();
  if (!s || NOISE.some((r) => r.test(s))) return null;
  // A tagline, not a name: a long line, or one that reads like a sentence.
  const words = s.split(" ");
  if (words.length > 6 || /[.!?:]$/.test(s) || /^(a|an|the|offers|providing|developing|creating)\s/i.test(s))
    return null;
  if (!/^[\p{Lu}\d]/u.test(s)) return null;
  s = s.replace(LEGAL, "").replace(LEGAL, "").trim();
  return s.length >= 2 ? s : null;
}

/** Every company named in the text, in order, each once (case and legal suffix ignored). */
export function companyNamesFromText(text: string, max = 300): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n|\t| {3,}/)) {
    const name = companyName(line);
    if (!name) continue;
    const key = name.toLowerCase().replace(/[^\p{L}\d]/gu, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

export interface PastedCompany {
  name: string;
  domain: string | null;
}

/** The AI's answer ([{"name": "...", "domain": "..."}]) read safely; bad entries dropped. */
export function parsePastedJson(raw: string, max = 300): PastedCompany[] {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const list = JSON.parse(raw.slice(start, end + 1)) as unknown[];
    const seen = new Set<string>();
    return list
      .map((x) => {
        const o = (x ?? {}) as { name?: unknown; domain?: unknown };
        const name = typeof o.name === "string" ? o.name.trim().slice(0, 200) : "";
        const domain =
          typeof o.domain === "string" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(o.domain.trim())
            ? o.domain.trim().toLowerCase()
            : null;
        return { name, domain };
      })
      .filter((c) => {
        const key = c.name.toLowerCase();
        if (c.name.length < 2 || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, max);
  } catch {
    return [];
  }
}
