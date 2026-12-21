import "server-only";
import { knownCompanyDomains } from "@/lib/data/crm";
import { normalizeDomain } from "@/lib/import/mapping";
import { inCountry } from "@/lib/geo/places";
import { requireCredential } from "@/lib/integrations/credentials";
import { exaProvider } from "@/lib/search/providers/exa";
import { cleanSnippet } from "@/lib/text/snippet";

export interface CompanyHit {
  name: string;
  domain: string;
  url: string;
  snippet: string;
  /** The country picked for the search (French label), saved on the company when followed. */
  country?: string;
  /** The sector picked for the search, saved on the company when followed. */
  sector?: string;
}

/** "Mistral AI | Frontier AI in your hands" -> "Mistral AI" */
function cleanCompanyName(title: string, domain: string) {
  const first = title.split(/\s+[|·–—-]\s+|:\s/)[0].trim();
  return first && first.length <= 60 ? first : domain;
}

/** Directories and social sites: a hit there is a page about a company, not the company. */
const NOT_A_COMPANY =
  /(^|\.)(exa|linkedin|facebook|instagram|twitter|x|youtube|crunchbase|wikipedia|glassdoor|indeed|welcometothejungle|societe|pappers|bloomberg|zoominfo|dnb|craft|tracxn|pitchbook)\.[a-z.]+$/;

/**
 * Company discovery with Exa. Companies already in the CRM are excluded upstream.
 * With a country, twice as many results are read and only the companies that show they are
 * based there are kept (local domain, or the country or a city in their description).
 */
export async function discoverCompanies(
  userId: string,
  query: string,
  numResults = 10,
  country?: string,
): Promise<CompanyHit[]> {
  const { secret } = await requireCredential(userId, "exa");
  const known = await knownCompanyDomains(userId);
  const results = await exaProvider.search(secret!, {
    query,
    category: "company",
    numResults: country ? Math.min(50, numResults * 2) : numResults,
    excludeDomains: known.slice(0, 1000),
    textChars: country ? 700 : 300,
  });
  const seen = new Set(known);
  const hits: CompanyHit[] = [];
  for (const r of results) {
    const domain = normalizeDomain(r.url);
    if (!domain || seen.has(domain) || NOT_A_COMPANY.test(domain)) continue;
    if (country && !inCountry(`${r.title} ${r.text ?? ""}`, domain, country)) continue;
    seen.add(domain);
    const name = cleanCompanyName(r.title, domain);
    hits.push({ name, domain, url: r.url, snippet: cleanSnippet(r.text ?? "", name) });
  }
  return hits.slice(0, numResults);
}
