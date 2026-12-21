// Reads a company's own "team" page (funds, wealth managers, boutiques list everyone with their
// role) into people. Pure, tested: the network calls live in contacts.ts.

export interface TeamMember {
  fullName: string;
  title: string;
}

/** Words that make a line a job title rather than a name. English and French. */
const ROLE =
  /(?<!\p{L})(partner|associate|analyst|principal|manager|director|head|chief|ceo|cto|cfo|coo|cio|founder|co-?founder|cofounder|chairman|president|vp|vice|investment|investor|talent|people|hr|recruit\p{L}*|associ[ée]e?s?|directeur|directrice|responsable|charg[ée]e?|fondat\p{L}+|g[ée]rant\p{L}*|conseill\p{L}+|banquier|gestionnaire|wealth|advisor|adviser|officer|counsel|assistant\p{L}*|intern|stagiaire|lead|operating|venture|legal|finance|marketing|communication|content|portfolio|platform|fundraising|program|growth|community|operations|investor|sales|product|design|data|analyste|senior|junior|managing|executive|controller|compliance|relations?|business|developer|engineer|office)(?!\p{L})/iu;

/** "Myriam Rouverand", "Jean-Baptiste de La Tour", "Lélia Lecache": 2 to 5 words, capitalised. */
const NAME =
  /^(?:[A-ZÀ-Ý][\p{L}'’-]+|de|du|des|la|le|van|von|di|da|el|al)(?:\s+(?:[A-ZÀ-Ý][\p{L}'’-]+|de|du|des|la|le|van|von|di|da|el|al)){1,4}$/u;

const clean = (s: string) =>
  s
    .replace(/^[#*\-–•\s]+/, "")
    .replace(/[*_]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** True for "Myriam Rouverand", false for "Senior Associate" or "Our Team". */
export function looksLikeName(s: string): boolean {
  const x = clean(s);
  if (!NAME.test(x) || ROLE.test(x)) return false;
  const words = x.split(" ").filter((w) => /^[A-ZÀ-Ý]/.test(w));
  return (
    words.length >= 2 &&
    !/^(Our|Notre|Nos|The|Meet|Contact|About|Team|Equipe|Équipe|Read|Voir|Learn)$/i.test(words[0]) &&
    !/^[LDJ]['’]/.test(words[0]) &&
    !/(team|équipe|equipe)$/i.test(x)
  );
}

/**
 * Two layouts are common: "Name Title" on one line ("Benjamin Deplus Partner"), or the name on one
 * line and the title on the next. Duplicates (pages repeat people in carousels) are dropped.
 */
export function parseTeamText(text: string): TeamMember[] {
  const lines = text
    .split(/\n+/)
    .map(clean)
    .filter((l) => l.length > 2 && l.length < 140);
  const out: TeamMember[] = [];
  const seen = new Set<string>();
  const add = (fullName: string, title: string) => {
    const key = fullName.toLowerCase();
    if (seen.has(key) || !ROLE.test(title) || title.length > 100) return;
    seen.add(key);
    out.push({ fullName, title: title.replace(/\s*[|·,]\s*$/, "") });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (looksLikeName(line) && lines[i + 1] && !looksLikeName(lines[i + 1])) {
      add(line, lines[i + 1]);
      continue;
    }
    // Same line: the longest name-shaped prefix followed by a title.
    const words = line.split(" ");
    for (let n = Math.min(5, words.length - 1); n >= 2; n--) {
      const name = words.slice(0, n).join(" ");
      const title = words
        .slice(n)
        .join(" ")
        .replace(/^[-–|,:]\s*/, "");
      if (looksLikeName(name) && ROLE.test(title)) {
        add(name, title);
        break;
      }
    }
  }
  return out;
}

/** The page most likely to list the team, among search results on the company's own site. */
export function pickTeamPage<T extends { url: string; title: string }>(hits: T[], domain: string): T | null {
  const own = hits.filter((h) => {
    try {
      return new URL(h.url).hostname.replace(/^www\./, "").endsWith(domain);
    } catch {
      return false;
    }
  });
  const score = (h: T) =>
    (/(team|equipe|équipe|people|our-?team|notre-?equipe|about|who-we-are|qui-sommes)/i.test(h.url) ? 2 : 0) +
    (/(team|équipe|equipe|people|associ|partners)/i.test(h.title) ? 1 : 0);
  return own.sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Parses the AI fallback's JSON ({"people":[{"name","title"}]}), ignoring anything malformed. */
export function parseTeamJson(raw: string): TeamMember[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const people = (JSON.parse(m[0]) as { people?: { name?: unknown; title?: unknown }[] }).people ?? [];
    return people
      .filter((p) => typeof p.name === "string" && typeof p.title === "string")
      .map((p) => ({ fullName: clean(p.name as string), title: clean(p.title as string) }))
      .filter((p) => p.fullName.split(" ").length >= 2 && p.title.length > 0 && p.title.length <= 100);
  } catch {
    return [];
  }
}
