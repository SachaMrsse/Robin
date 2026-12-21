import { getT } from "@/lib/i18n/server";
import { ProspectingForm } from "@/components/settings/prospecting-form";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { getCalendarName, getPeopleTargets, getVerifyGuessed } from "@/lib/data/settings";
import { macCalendarFor } from "@/lib/calendar/macos";
import { hunterBudget } from "@/lib/outreach/contacts";

export default async function ProspectingSettingsPage() {
  const t = await getT();
  const user = await requireUser();
  const [people, calendar, hunter, verify] = await Promise.all([
    getPeopleTargets(user.id),
    getCalendarName(user.id),
    hunterBudget(user.id),
    getVerifyGuessed(user.id),
  ]);
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <ProspectingForm people={people} calendar={calendar} verify={verify} mac={await macCalendarFor(user.id)} />
      <Card className="h-fit space-y-3 p-5 text-sm">
        <p className="eyebrow">{t("Comment Robin trouve un email")}</p>
        <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
          <li>
            <span className="text-foreground">{t("Exa")}</span>{" "}
            {t("cherche les bonnes personnes sur LinkedIn (1 recherche par entreprise).")}
          </li>
          <li>
            <span className="text-foreground">{t("Le format de l'entreprise")}</span>
            {t(", appris d'une vraie adresse (jane.d@acme.com donne tim.p@acme.com) : gratuit.")}
          </li>
          <li>
            <span className="text-foreground">{t("Les rejets")}</span>
            {t(
              " : une adresse refusée par le serveur écarte son format pour toute l'entreprise, une adresse livrée sans rejet devient fiable.",
            )}
          </li>
          <li>
            <span className="text-foreground">{t("Hunter")}</span>
            {t(", seulement pour les entreprises")} <span className="text-foreground">{t("Cœur")}</span>{" "}
            {t("(l'étoile dans Prospection), tant qu'il reste des crédits ce mois.")}
          </li>
        </ol>
        <p className="border-t border-dotted border-border pt-3 text-xs text-muted-foreground">
          {hunter
            ? t("Hunter : {0} crédits restants sur {1} ce mois.", [hunter.left, hunter.available])
            : t("Hunter n'est pas connecté (Key & Connect).")}
        </p>
      </Card>
    </div>
  );
}
