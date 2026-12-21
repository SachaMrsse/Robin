import { getT } from "@/lib/i18n/server";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ExtLink } from "@/components/ui/linkify";
import { NO_RESPONSE_DAYS, RELANCE_DAYS } from "@/lib/outreach/targets";

export const metadata = { title: "Docs" };

const SECTIONS = [
  { id: "parcours", title: "Le parcours" },
  { id: "entreprises", title: "Tour 1 · Entreprises" },
  { id: "personnes", title: "Tour 2 · Personnes et emails" },
  { id: "format", title: "Le format d'email" },
  { id: "ecrire", title: "Tour 3 · Écrire" },
  { id: "suivi", title: "Suivi et calendrier" },
  { id: "connect", title: "Key & Connect" },
  { id: "raccourcis", title: "Raccourcis" },
];

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  const n = SECTIONS.findIndex((s) => s.id === id) + 1;
  return (
    <section id={id} className="rule-dots-top scroll-mt-8 pt-8 pb-2">
      <h2 className="flex items-center gap-3 font-display text-2xl">
        <span className="grid size-7 place-items-center rounded-full bg-primary text-xs text-primary-foreground">
          {n}
        </span>
        {title}
      </h2>
      <div className="mt-4 max-w-2xl space-y-3 text-sm leading-relaxed text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:decoration-primary/50 [&_a]:underline-offset-2 [&_b]:font-medium [&_b]:text-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-foreground">
        {children}
      </div>
    </section>
  );
}

export default async function DocsPage() {
  const t = await getT();
  return (
    <>
      <PageHeader
        eyebrow="Docs"
        title={t("Comment marche Robin")}
        description={t(
          "De la liste d'entreprises au rappel dans ton Calendrier. Tout ce que fait Robin, et ce que ça coûte.",
        )}
      />
      <div className="grid gap-10 lg:grid-cols-[13rem_1fr]">
        <nav aria-label={t("Sommaire")} className="hidden lg:block">
          <ol className="sticky top-8 space-y-1 text-sm">
            {SECTIONS.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="flex gap-2 rounded-lg px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <span className="text-primary tabular-nums">{i + 1}</span>
                  {t(s.title)}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div>
          <Section id="parcours" title={t("Le parcours")}>
            <p>
              {t("Robin sert à une chose : envoyer des")} <b>{t("candidatures spontanées")}</b>{" "}
              {t("aux bonnes personnes. Tout se passe dans")} <Link href="/spontaneous">{t("Prospection")}</Link>
              {t(", en trois tours, puis dans")} <Link href="/applications">{t("Suivi")}</Link>.
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>{t("Trouver des entreprises qui collent à ton profil.")}</li>
              <li>{t("Trouver les personnes (talent acquisition, associés) et leurs emails.")}</li>
              <li>{t("Écrire un email personnalisé, avec ton CV et ta lettre de recommandation.")}</li>
              <li>{t("Suivre les réponses : les dates partent dans le Calendrier de ton Mac.")}</li>
            </ol>
          </Section>

          <Section id="entreprises" title={t("Tour 1 · Entreprises")}>
            <p>
              <b>{t("Scoop")}</b> {t("cherche des entreprises de tes secteurs que tu n'as pas encore, à partir de ton")}{" "}
              <Link href="/profile">{t("profil")}</Link>{" "}
              {t("(secteurs, postes, villes, type de poste). Chaque clic essaie une autre idée.")}{" "}
              <b>{t("Tout suivre")}</b> {t("ajoute tous les résultats d'un coup.")}
            </p>
            <p>
              {t("Le petit rouge-gorge sert de favori.")} <b>{t("Contour orange")}</b> {t(": pas suivie.")}{" "}
              <b>{t("Plein orange")}</b> {t(": suivie. En")} <b>{t("Cœur")}</b>
              {t(", l'entreprise a droit aux crédits Hunter.")}
            </p>
          </Section>

          <Section id="personnes" title={t("Tour 2 · Personnes et emails")}>
            <p>{t("Pour chaque entreprise, Robin cherche dans cet ordre, du gratuit au payant :")}</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                <b>{t("LinkedIn")}</b>{" "}
                {t("avec Exa : les recruteurs et associés, environ 1 à 2 recherches par personne.")}
              </li>
              <li>
                <b>{t("Le format d'email")}</b> {t("de l'entreprise, s'il est connu : gratuit.")}
              </li>
              <li>
                <b>{t("Hunter")}</b>
                {t(", seulement pour les entreprises en Cœur : 1 crédit par email, 50 par mois.")}
              </li>
            </ol>
            <p>
              {t("Plus tu as de contacts, plus l'export est utile :")}{" "}
              <Link href="/export/contacts">{t("Exporter les contacts")}</Link> {t("donne un fichier CSV.")}
            </p>
          </Section>

          <Section id="format" title={t("Le format d'email")}>
            <p>
              {t("Un seul email connu suffit pour deviner les autres. Si")} <code>{t("jane.d@acme.com")}</code>{" "}
              {t("existe, Robin en déduit le format")} <code>{t("prénom.initiale")}</code>
              {t(", et Tim Parker devient")} <code>{t("tim.p@acme.com")}</code>.
            </p>
            <p>
              {t("Un email deviné est marqué")} <b>{t("supposé")}</b>
              {t(". Il devient")} <b>{t("vérifié")}</b> {t("quand Hunter le confirme.")}
            </p>
            <p>
              {t(
                "Avant qu'un mail parte, Robin vérifie que le domaine reçoit des emails (gratuit) et, si l'option est active (Paramètres, Prospection), fait confirmer une adresse supposée par Hunter (0,5 crédit). Une adresse refusée écarte son format pour toute l'entreprise ; une adresse livrée sans rejet devient fiable.",
              )}
            </p>
          </Section>

          <Section id="ecrire" title={t("Tour 3 · Écrire")}>
            <p>
              {t("Le modèle se règle dans")} <Link href="/settings/message">{t("Paramètres, Message")}</Link>
              {t(". Robin remplace les mots entre accolades :")}
            </p>
            <ul className="space-y-1 pl-1">
              <li>
                <code>{"{{accroche}}"}</code> {t("la phrase d'ouverture, écrite par l'IA à partir de leur site.")}
              </li>
              <li>
                <code>{"{{interet}}"}</code> {t("pourquoi cette entreprise.")}
              </li>
              <li>
                <code>{t("{{recherche}}")}</code> {t("ce que tu cherches : type, période, durée (dans ton profil).")}
              </li>
              <li>
                <code>{"{{nom}}"}</code> {t("et")} <code>{"{{coordonnees}}"}</code>{" "}
                {t("ta signature, avec les moyens de contact que tu as cochés.")}
              </li>
            </ul>
            <p>{t("Ton CV par défaut et ta lettre de recommandation sont joints à chaque email.")}</p>
          </Section>

          <Section id="suivi" title={t("Suivi et calendrier")}>
            <p>
              {t("Quand on te répond, clique")} <b>{t("On m'a répondu")}</b> {t("sur la carte :")} <b>{t("Réponse")}</b>{" "}
              {t("(« reviens en décembre »),")} <b>{t("Appel")}</b> {t("ou")} <b>{t("Non")}</b>
              {t(
                ". La date part dans le calendrier « Robin » de l'app Calendrier de ton Mac. Un Non supprime l'événement.",
              )}
            </p>
            <p>
              {t("Une candidature envoyée depuis {0} jours est marquée", [RELANCE_DAYS])} <b>{t("À relancer")}</b>
              {t(". Sans réponse après")} {t("{0} jours, elle passe dans Non.", [NO_RESPONSE_DAYS])}
            </p>
            <p>
              {t("Quand une entreprise t'écrit, sa carte l'affiche.")} <b>{t("Classer avec l'IA")}</b>{" "}
              {t("lit le mail et préremplit Réponse, Appel ou Non avec la date : tu vérifies, puis tu enregistres.")}
            </p>
            <p>
              <b>{t("Relances")}</b> :{" "}
              {t(
                "au tour 3, Robin propose une seule relance courte pour les mails sans réponse depuis {0} jours. Elle part dans le même fil Gmail, au meilleur moment, et elle est annulée si l'entreprise répond avant.",
                [RELANCE_DAYS],
              )}
            </p>
            <p>
              <b>{t("Adresses rejetées")}</b> :{" "}
              {t(
                "quand Gmail renvoie « adresse introuvable », Robin marque l'adresse, essaie le format suivant si elle était supposée, et remet l'entreprise au tour 3.",
              )}
            </p>
            <p>
              <b>{t("Ce qui marche")}</b> :{" "}
              {t(
                "sur l'Accueil, le taux de réponse par type de personne et par secteur, et des conseils tirés de tes propres envois.",
              )}
            </p>
            <p>
              <b>{t("Une seule candidature en cours par entreprise.")}</b>{" "}
              {t("Robin refuse d'en créer une deuxième, et le filtre")} <b>{t("Doublons")}</b>{" "}
              {t("montre celles qui existent déjà. Survole une carte puis clique la corbeille pour la supprimer.")}
            </p>
          </Section>

          <Section id="connect" title={t("Key & Connect")}>
            <p>
              {t("Les clés se collent dans")} <Link href="/settings">{t("Key & Connect")}</Link>
              {t(". Elles restent sur ton ordinateur, chiffrées.")}
            </p>
            <ul className="space-y-1 pl-1">
              <li>
                <b>{t("Exa")}</b> : <ExtLink href="https://dashboard.exa.ai/api-keys">{t("dashboard.exa.ai")}</ExtLink>
              </li>
              <li>
                <b>{t("Hunter")}</b> : <ExtLink href="https://hunter.io/api-keys">{t("hunter.io/api-keys")}</ExtLink>
              </li>
              <li>
                <b>{t("Gmail")}</b> :{" "}
                <ExtLink href="https://console.cloud.google.com/apis/credentials">
                  {t("console.cloud.google.com")}
                </ExtLink>
                {t(", les étapes sont dans Key & Connect.")}
              </li>
              <li>
                <b>{t("IA")}</b> :{" "}
                <ExtLink href="https://console.anthropic.com/settings/keys">{t("Anthropic")}</ExtLink>,{" "}
                <ExtLink href="https://platform.openai.com/api-keys">{t("OpenAI")}</ExtLink> {t("ou")}{" "}
                <ExtLink href="https://aistudio.google.com/apikey">{t("Google AI Studio")}</ExtLink>.
              </li>
            </ul>
          </Section>

          <Section id="raccourcis" title={t("Raccourcis")}>
            <ul className="space-y-1 pl-1">
              <li>
                <code>⌘K</code> {t("rechercher une entreprise, une personne ou une candidature.")}
              </li>
              <li>
                <code>⌘,</code> {t("ouvrir les paramètres.")}
              </li>
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
