import { getT } from "@/lib/i18n/server";
import { Plus, Upload } from "lucide-react";
import { ContactsTable } from "@/components/crm/contacts-table";
import { ContactsTabs } from "@/components/crm/contacts-tabs";
import { ExportLink } from "@/components/crm/export-link";
import { ImportSection } from "@/components/crm/import-section";
import { PageHeader } from "@/components/layout/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { PanelToolbar } from "@/components/ui/panel-toolbar";
import { requireUser } from "@/lib/auth/session";
import { PHONE_KINDS } from "@/lib/contacts/phone";
import { listContacts } from "@/lib/data/crm";
import { addContactFromListAction } from "./actions";

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; import?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const { q, import: importOpen } = await searchParams;
  const contacts = await listContacts(user.id, q, 5000);

  return (
    <>
      <PageHeader
        eyebrow={t("Contacts · Personnes")}
        title={t("Les gens à qui écrire")}
        description={t(
          "Les personnes que tu connais ou que Robin a trouvées. Filtre en un clic, la loupe complète LinkedIn et email.",
        )}
      />
      <ContactsTabs active="people" />
      <PanelToolbar
        initial={importOpen === "1" ? "import" : undefined}
        aside={
          <>
            <ExportLink type="contacts" />
          </>
        }
        panels={[
          {
            id: "add",
            label: t("Ajouter un contact"),
            icon: <Plus className="size-4" />,
            primary: true,
            hint: t("L'entreprise est retrouvée par son nom, ou créée."),
            content: (
              <ActionForm action={addContactFromListAction} submit={t("Ajouter")} pendingLabel={t("Ajout…")}>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input name="fullName" placeholder={t("Prénom Nom")} aria-label={t("Nom")} required />
                  <Input name="title" placeholder={t("Poste")} aria-label={t("Poste")} />
                  <Input name="companyName" placeholder={t("Entreprise")} aria-label={t("Entreprise")} />
                  <Input name="email" type="email" placeholder={t("Email")} aria-label={t("Email")} />
                  <div className="flex gap-2">
                    <Select
                      name="phoneKind"
                      defaultValue="mobile"
                      aria-label={t("Type de numéro")}
                      className="w-32 shrink-0"
                    >
                      {PHONE_KINDS.map((k) => (
                        <option key={k.id} value={k.id}>
                          {t(k.label)}
                        </option>
                      ))}
                    </Select>
                    <Input name="phone" type="tel" placeholder={t("Téléphone")} aria-label={t("Téléphone")} />
                  </div>
                  <Input
                    name="linkedinUrl"
                    placeholder={t("https://www.linkedin.com/in/…")}
                    aria-label={t("LinkedIn")}
                  />
                </div>
              </ActionForm>
            ),
          },
          {
            id: "import",
            label: t("Importer"),
            icon: <Upload className="size-4" />,
            hint: t("Excel ou CSV. Les doublons sont détectés, les entreprises créées au passage."),
            content: <ImportSection />,
          },
        ]}
      />

      {contacts.length === 0 ? (
        <EmptyState title={q ? t("Aucun contact ne correspond.") : t("Aucun contact pour l'instant")}>
          {!q && t("Ajoute une personne ou importe la liste que tu as déjà (Excel ou CSV).")}
        </EmptyState>
      ) : (
        <ContactsTable rows={contacts} />
      )}
    </>
  );
}
