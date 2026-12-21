import { getT } from "@/lib/i18n/server";
import { Plus } from "lucide-react";
import { CompaniesTable } from "@/components/companies/companies-table";
import { PanelToolbar } from "@/components/ui/panel-toolbar";
import { ContactsTabs } from "@/components/crm/contacts-tabs";
import { EmptyState } from "@/components/ui/card";
import { ExportLink } from "@/components/crm/export-link";
import { PageHeader } from "@/components/layout/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/auth/session";
import { listCompanies } from "@/lib/data/crm";
import { addCompanyAction } from "./actions";

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const { q, view } = await searchParams;
  const all = view === "all";
  const companies = await listCompanies(user.id, q, false, 5000);
  return (
    <>
      <PageHeader
        eyebrow={t("Contacts · Entreprises")}
        title={t("Tes entreprises")}
        description={t(
          "Toutes tes entreprises. Filtre en un clic, Enrichir trouve leur site, ce qu'elles font et les bonnes personnes.",
        )}
      />
      <ContactsTabs active="companies" />
      <PanelToolbar
        aside={
          <>
            <ExportLink type="companies" />
          </>
        }
        panels={[
          {
            id: "add",
            label: t("Ajouter une entreprise"),
            icon: <Plus className="size-4" />,
            primary: true,
            hint: t("Elle est suivie tout de suite et apparaît dans Prospection."),
            content: (
              <ActionForm action={addCompanyAction} submit={t("Ajouter et suivre")} pendingLabel={t("Ajout…")}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input name="name" placeholder={t("Nom")} aria-label={t("Nom")} required />
                  <Input name="website" placeholder={t("Site web (ex. mistral.ai)")} aria-label={t("Site web")} />
                </div>
              </ActionForm>
            ),
          },
        ]}
      />
      {companies.length === 0 ? (
        <EmptyState title={q ? t("Aucune entreprise ne correspond.") : t("Aucune entreprise pour l'instant")}>
          {!q &&
            t(
              "Ajoute-en une avec le bouton ci-dessus, découvre-en dans Prospection, ou clique sur l'étoile d'une entreprise pour la suivre.",
            )}
        </EmptyState>
      ) : (
        <CompaniesTable rows={companies} initial={all || q ? "all" : "followed"} />
      )}
    </>
  );
}
