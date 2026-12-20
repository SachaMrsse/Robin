// Bounces: a "Delivery Status Notification" means the address does not exist. Robin marks it
// invalid and, for a guessed address, tries the next most common format. Pure, tested.
import { applyPattern, type Pattern } from "./email-pattern";

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const SYSTEM = /^(mailer-daemon|postmaster|noreply|no-reply)@/i;

/** The addresses a bounce notice names: its X-Failed-Recipients header, or the ones in its text. */
export function bouncedAddresses(failedHeader: string, text: string): string[] {
  const from = failedHeader.trim() ? failedHeader : text;
  return [...new Set((from.match(EMAIL) ?? []).map((a) => a.toLowerCase()))].filter((a) => !SYSTEM.test(a));
}

/** Most common formats first: what to try after a guessed address bounced. */
const FALLBACKS: Pattern[] = ["{first}.{last}", "{first}", "{f}{last}", "{first}{last}", "{f}.{last}"];

/** The next guess for this person that was not already rejected, or null when none is left. */
export function nextGuess(fullName: string, domain: string, rejected: string[]): string | null {
  const tried = new Set(rejected.map((a) => a.toLowerCase()));
  for (const p of FALLBACKS) {
    const email = applyPattern(p, fullName, domain);
    if (email && !tried.has(email)) return email;
  }
  return null;
}

/** Addresses already rejected for a contact, read back from its notes. */
export function rejectedFromNotes(notes: string | null): string[] {
  return [...(notes ?? "").matchAll(/Adresse rejetée[^:]*: (\S+@\S+)/g)].map((m) => m[1].toLowerCase());
}
