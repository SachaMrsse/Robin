// The one follow-up email: short, polite, in the same thread as the first one. Pure, tested.
import type { Lang } from "./template";

/** Days without an answer before a follow-up is proposed (same rule as "À relancer" in Tracking). */
export { RELANCE_DAYS as FOLLOW_UP_DAYS } from "./targets";

const BODY: Record<Lang, (v: { prenom: string; entreprise: string; date: string }) => string> = {
  fr: (v) =>
    `Bonjour${v.prenom ? ` ${v.prenom}` : ""},\n\nJe reviens vers vous au sujet de mon message du ${v.date}. ${v.entreprise} m'intéresse toujours autant : auriez-vous 10 minutes pour en parler dans les prochains jours ?\n\nBelle journée,`,
  en: (v) =>
    `Hi${v.prenom ? ` ${v.prenom}` : ""},\n\nFollowing up on my email from ${v.date}. I am still very keen on ${v.entreprise}: would you have 10 minutes for a quick chat in the coming days?\n\nBest,`,
};

/** "Re: subject", never "Re: Re: subject". */
export function replySubject(subject: string): string {
  return `Re: ${subject.replace(/^\s*((re|fwd?|tr)\s*:\s*)+/i, "").trim()}`;
}

/**
 * The follow-up for one company. The signature is the user's own (name and contact details), the
 * same as under the first email; the first line of it ("Bien cordialement,") is replaced by the
 * shorter sign-off above.
 */
export function followUpEmail(
  lang: Lang,
  v: { prenom: string; entreprise: string; sentOn: Date; subject: string; signature: string },
): { subject: string; body: string } {
  const date = v.sentOn.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long" });
  const signature = v.signature
    .split("\n")
    .filter((line, i) => !(i === 0 && /cordialement|regards|best|sincerely|bien à vous/i.test(line)))
    .join("\n")
    .trim();
  const body = [BODY[lang]({ prenom: v.prenom, entreprise: v.entreprise, date }), signature].filter(Boolean).join("\n");
  return { subject: replySubject(v.subject), body };
}
