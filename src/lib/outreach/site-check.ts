// Is this the right website for the company? A free check, no API call: the site's name should
// echo the company's, and a country domain should match the company's country. Pure, tested.

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const STOP = new Set([
  "the",
  "and",
  "les",
  "des",
  "group",
  "groupe",
  "capital",
  "partners",
  "ventures",
  "venture",
  "ltd",
  "limited",
  "sas",
  "sa",
  "inc",
  "llc",
  "gmbh",
  "company",
  "studio",
  "agency",
  "france",
  "paris",
  "new",
  "zealand",
  "nz",
]);

const SUFFIX = new Set(["co", "com", "net", "org", "ac", "gov", "www"]);
const SMALL = new Set(["of", "de", "du", "la", "le", "the", "and", "et"]);
/** Link pages and social profiles, never a company's own site. */
const NOT_A_SITE =
  /(^|\.)(linktr\.ee|linkedin\.com|facebook\.com|instagram\.com|twitter\.com|x\.com|notion\.site|wixsite\.com|carrd\.co)$/;

const COUNTRY_TLD: Record<string, string> = {
  France: "fr",
  "Nouvelle-Zélande": "nz",
  "New Zealand": "nz",
  Belgique: "be",
  Belgium: "be",
  Suisse: "ch",
  Switzerland: "ch",
  "Royaume-Uni": "uk",
  "United Kingdom": "uk",
  Singapour: "sg",
  Singapore: "sg",
  Allemagne: "de",
  Germany: "de",
  Espagne: "es",
  Spain: "es",
  Australie: "au",
  Australia: "au",
};

/** Why the site may belong to another company, or null when it looks right. */
export function siteDoubt(name: string, domain: string | null, country: string | null): string | null {
  if (!domain) return null;
  const d = fold(domain);
  if (NOT_A_SITE.test(d)) return "Ce lien n'est pas le site de l'entreprise.";
  // Every label but the suffix: "ventures.orange.com" -> "venturesorange".
  const host = d
    .split(".")
    .filter((l, i, all) => i < all.length - 1 && !SUFFIX.has(l))
    .join("")
    .replace(/[^a-z0-9]/g, "");
  const all = fold(name)
    .replace(/&/g, " and ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const words = all.filter((w) => w.length >= 3 && !STOP.has(w));
  const initialsOf = (ws: string[]) => ws.map((w) => w[0]).join("");
  const initials = [initialsOf(all.filter((w) => !SMALL.has(w))), initialsOf(words)].filter((i) => i.length >= 2);
  const prefix = (w: string) => w.length >= 6 && host.includes(w.slice(0, 6));
  const echoes =
    words.length === 0 ||
    words.some((w) => host.includes(w) || w.includes(host) || prefix(w)) ||
    host.includes(all.join("")) ||
    all.join("").startsWith(host) ||
    initials.some((i) => host.includes(i));
  if (!echoes) return "Le nom du site ne rappelle pas celui de l'entreprise.";
  const tld = d.split(".").at(-1)!;
  const want = country ? COUNTRY_TLD[country] : undefined;
  const ccTlds = new Set(Object.values(COUNTRY_TLD));
  if (want && ccTlds.has(tld) && tld !== want) return "Le site est dans un autre pays que l'entreprise.";
  return null;
}
