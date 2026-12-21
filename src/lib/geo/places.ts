import { COUNTRIES } from "@/lib/geo/countries";

/** Common cities -> country id, so "Paris" also offers "Toute la France". */
const CITY_COUNTRY: Record<string, string> = {
  paris: "fr",
  lyon: "fr",
  bordeaux: "fr",
  lille: "fr",
  marseille: "fr",
  toulouse: "fr",
  nantes: "fr",
  nice: "fr",
  rennes: "fr",
  strasbourg: "fr",
  montpellier: "fr",
  reims: "fr",
  rouen: "fr",
  grenoble: "fr",
  bruxelles: "be",
  brussels: "be",
  anvers: "be",
  antwerp: "be",
  genève: "ch",
  geneve: "ch",
  geneva: "ch",
  zurich: "ch",
  lausanne: "ch",
  luxembourg: "lu",
  londres: "uk",
  london: "uk",
  manchester: "uk",
  berlin: "de",
  munich: "de",
  münchen: "de",
  hambourg: "de",
  hamburg: "de",
  amsterdam: "nl",
  rotterdam: "nl",
  madrid: "es",
  barcelone: "es",
  barcelona: "es",
  milan: "it",
  rome: "it",
  "new york": "us",
  "san francisco": "us",
  boston: "us",
  montréal: "ca",
  montreal: "ca",
  toronto: "ca",
  singapour: "sg",
  singapore: "sg",
  dubaï: "ae",
  dubai: "ae",
  auckland: "nz",
  wellington: "nz",
  christchurch: "nz",
  tauranga: "nz",
  dunedin: "nz",
  queenstown: "nz",
  rotorua: "nz",
  napier: "nz",
  "palmerston north": "nz",
  "new plymouth": "nz",
};

export interface Place {
  /** Stable form value: "city:Paris" or "country:fr". */
  value: string;
  label: string;
  /** What goes into the English search query. */
  en: string;
  /** French country label, saved on companies found there. */
  country?: string;
}

/**
 * The places a search may target: only the user's own cities, plus the countries they are in.
 * A search can never go somewhere the profile does not list.
 */
export function profilePlaces(locations: string[]): Place[] {
  const cities: Place[] = [];
  const countries = new Map<string, Place>();
  for (const raw of locations) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const direct = COUNTRIES.find((c) => c.label.toLowerCase() === key || c.en.toLowerCase() === key);
    if (direct) {
      countries.set(direct.id, {
        value: `country:${direct.id}`,
        label: direct.label,
        en: direct.en,
        country: direct.label,
      });
      continue;
    }
    const c = COUNTRIES.find((x) => x.id === CITY_COUNTRY[key]);
    cities.push({ value: `city:${name}`, label: name, en: c ? `${name}, ${c.en}` : name, country: c?.label });
    if (c && !countries.has(c.id))
      countries.set(c.id, { value: `country:${c.id}`, label: `Tout le pays : ${c.label}`, en: c.en, country: c.label });
  }
  return [...cities, ...countries.values()];
}

/** Resolves a form value against the profile; anything outside it is refused (null). */
export function pickPlace(locations: string[], value: unknown): Place | null {
  return profilePlaces(locations).find((p) => p.value === value) ?? null;
}

/** Picks one entry of a list at random (Scoop: each click tries another combination). */
export function anyOf<T>(xs: T[]): T | undefined {
  return xs.length ? xs[Math.floor(Math.random() * xs.length)] : undefined;
}

const plainLower = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The country (id) a place name belongs to: "Auckland" -> nz, "France" -> fr. */
function countryOfName(name: string) {
  const n = plainLower(name);
  return COUNTRIES.find((c) => plainLower(c.label) === n || plainLower(c.en) === n)?.id ?? CITY_COUNTRY[n];
}

/** Countries and cities a short profile text names ("Auckland, New Zealand (NZ)"). */
function placesIn(text: string): Set<string> {
  const t = ` ${plainLower(text).replace(/[^a-z\s]/g, " ")} `;
  const found = new Set<string>();
  const names = [...COUNTRIES.flatMap((c) => [c.label, c.en]), ...Object.keys(CITY_COUNTRY)];
  for (const name of names) {
    if (name === "remote" || name.length < 4) continue;
    if (t.includes(` ${plainLower(name)} `)) {
      const id = countryOfName(name);
      if (id) found.add(id);
    }
  }
  return found;
}

/**
 * A profile placed elsewhere than the company's country: a namesake company abroad.
 * Unknown on either side means "can't tell", so it is kept.
 */
export function livesElsewhere(profileText: string, companyCountry: string | null | undefined): boolean {
  const own = companyCountry ? countryOfName(companyCountry) : undefined;
  if (!own) return false;
  const seen = placesIn(profileText);
  return seen.size > 0 && !seen.has(own);
}

/** "Nouvelle-Zélande" -> "New Zealand", for search queries. */
export function countryEnglish(label: string | null | undefined): string | null {
  const id = label ? countryOfName(label) : undefined;
  return COUNTRIES.find((c) => c.id === id)?.en ?? null;
}

/** Country code top-level domains, when they differ from the id or exist at all (none for "us"). */
const TLD: Record<string, string | null> = { us: null, remote: null };

/**
 * A company hit that shows it is based in this country: a site on the country's domain (.nz),
 * or the country or one of its cities named in its description. Search engines return
 * namesakes and global brands for "companies in New Zealand"; this keeps the local ones.
 */
export function inCountry(text: string, domain: string, countryLabel: string): boolean {
  const id = countryOfName(countryLabel);
  if (!id) return true;
  const tld = id in TLD ? TLD[id] : id;
  if (tld && new RegExp(`\\.${tld}$`).test(domain.toLowerCase())) return true;
  return placesIn(text).has(id);
}
