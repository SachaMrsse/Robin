import { getT } from "@/lib/i18n/server";
import { readablePattern } from "@/lib/outreach/email-pattern";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { StatusSelect } from "@/components/applications/status-select";
import { ContactRowActions } from "@/components/companies/contact-row-actions";
import { DraftEditor } from "@/components/companies/draft-editor";
import { FollowButton } from "@/components/companies/follow-button";
import { IntelBrief } from "@/components/companies/intel-brief";
import { EmailStatus } from "@/components/crm/email-status";
import { ActionForm } from "@/components/ui/action-form";
import { Input, Label } from "@/components/ui/input";
import { requireUser } from "@/lib/auth/session";
import { companyApplications, companyContacts, companyDrafts, getCompany } from "@/lib/data/companies";
import { setStatusAction } from "../../applications/actions";
import {
  addContactAction,
  analyzeCompanyAction,
  findContactsAction,
  generateEmailAction,
  saveNotesAction,
  setWebsiteAction,
} from "../actions";

function Block({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  const [n, ...rest] = title.split(". ");
  return (
    <section className="rule-dots-top py-8">
      <div className="mb-4">
        <h2 className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
          {rest.length > 0 && (
            <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">
              {n}
            </span>
          )}
          {rest.length > 0 ? rest.join(". ") : title}
        </h2>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const company = await getCompany(user.id, id);
  if (!company) notFound();
  const [contacts, apps, drafts] = await Promise.all([
    companyContacts(user.id, id),
    companyApplications(user.id, id),
    companyDrafts(user.id, id),
  ]);
  const hidden = { companyId: id };
  const best = contacts.find((c) => c.email && c.emailStatus !== "invalid");

  return (
    <div className="max-w-4xl">
      <Link href="/companies" className="text-xs text-muted-foreground hover:text-foreground">
        {t("← Entreprises")}
      </Link>
      <div className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">{company.name}</h1>
          <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            {company.domain && (
              <a
                href={company.website ?? `https://${company.domain}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
              >
                {company.domain} <ExternalLink className="size-3" />
              </a>
            )}
            {company.location && <span>{company.location}</span>}
          </p>
        </div>
        <FollowButton id={company.id} following={company.isFavorite} withLabel />
      </div>
      {!company.domain && (
        <div className="mb-6 rounded-2xl bg-warning/5 p-4 ring-1 ring-warning/30">
          <p className="mb-3 text-sm">
            {t("Ajoute le site web : l'analyse et la recherche de contacts en ont besoin.")}
          </p>
          <ActionForm
            action={setWebsiteAction}
            hidden={hidden}
            submit={t("Enregistrer le site")}
            className="flex items-end gap-3 space-y-0"
          >
            <Input
              name="website"
              placeholder={t("ex. mistral.ai")}
              aria-label={t("Site web")}
              className="max-w-xs"
              required
            />
          </ActionForm>
        </div>
      )}

      <Block title={t("1. Pourquoi eux")} hint={t("Robin lit leur site pour trouver une vraie raison de leur écrire.")}>
        {company.intel ? (
          <div className="mb-4">
            <IntelBrief intel={company.intel} />
          </div>
        ) : company.description ? (
          <p className="mb-4 text-sm leading-relaxed text-muted-foreground">{t(company.description)}</p>
        ) : null}
        <ActionForm
          action={analyzeCompanyAction}
          hidden={hidden}
          submit={company.intel ? t("Mettre à jour l'analyse") : t("Analyser l'entreprise")}
          pendingLabel={t("Lecture du site…")}
        />
      </Block>

      <Block
        title={t("2. Qui contacter")}
        hint={t(
          "Les recruteurs et les associés de l'entreprise, retrouvés sur LinkedIn. L'email vient du format de l'entreprise, ou de Hunter si elle est en Cœur.",
        )}
      >
        {company.emailPattern && company.domain && (
          <p className="mb-3 text-xs text-muted-foreground">
            {t("Format des adresses :")}{" "}
            <span className="text-foreground">
              {readablePattern(company.emailPattern)}@{company.domain}
            </span>
            {t(". Appliqué aux personnes sans adresse (marquées « supposée »).")}
          </p>
        )}
        <ActionForm
          action={findContactsAction}
          hidden={hidden}
          submit={t("Trouver les bonnes personnes")}
          pendingLabel={t("Recherche en cours…")}
          className="mb-4"
        />
        {contacts.length > 0 && (
          <table className="mb-4 w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                {["Nom", t("Poste"), "Email", "Statut", ""].map((h, i) => (
                  <th key={i} className="pb-2 pr-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {contacts.map((c) => {
                const sources = (c.sources as { uri: string }[] | null) ?? [];
                return (
                  <tr key={c.id}>
                    <td className="py-2 pr-3 font-medium">
                      {c.linkedinUrl ? (
                        <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">
                          {c.fullName}
                        </a>
                      ) : (
                        c.fullName
                      )}
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground">{c.title ?? "—"}</td>
                    <td className="py-2 pr-3">
                      {c.email ?? <span className="text-muted-foreground">{t("à trouver")}</span>}
                      {sources[0] && (
                        <a
                          href={sources[0].uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 text-xs text-muted-foreground hover:underline"
                        >
                          {t("source")}
                        </a>
                      )}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <EmailStatus status={c.emailStatus} />
                      {c.confidence != null && (
                        <span className="ml-1.5 text-xs text-muted-foreground">{c.confidence}%</span>
                      )}
                    </td>
                    <td className="py-2">
                      <ContactRowActions
                        id={c.id}
                        companyId={id}
                        canVerify={Boolean(c.email) && c.emailStatus !== "verified"}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <details>
          <summary className="cursor-pointer text-xs text-muted-foreground">
            {t("Ajouter un contact à la main (LinkedIn, site…)")}
          </summary>
          <ActionForm action={addContactAction} hidden={hidden} submit={t("Ajouter le contact")} className="mt-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input name="fullName" placeholder={t("Nom complet")} aria-label={t("Nom complet")} required />
              <Input name="title" placeholder={t("Poste")} aria-label={t("Poste")} />
              <Input name="email" type="email" placeholder={t("Email")} aria-label={t("Email")} />
              <Input name="linkedinUrl" placeholder={t("https://www.linkedin.com/in/...")} aria-label={t("LinkedIn")} />
            </div>
          </ActionForm>
        </details>
      </Block>

      <Block
        title={t("3. L'email")}
        hint={t(
          "L'IA s'appuie sur ton profil, ton CV et l'analyse ci-dessus. Elle n'invente rien ; relis toujours avant d'envoyer.",
        )}
      >
        <ActionForm
          action={generateEmailAction}
          hidden={hidden}
          submit={t("Générer l'email personnalisé")}
          pendingLabel={t("Rédaction… (jusqu'à 1 min)")}
          variant="ink"
          className="mb-6"
        >
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="contactId">{t("Destinataire")}</Label>
              <select
                id="contactId"
                name="contactId"
                defaultValue={best?.id ?? ""}
                className="ui-select appearance-none pr-7 block h-9 rounded-md border border-border bg-surface pl-2.5 text-sm"
              >
                <option value="">{t("Équipe recrutement (sans nom)")}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                    {c.title ? `, ${c.title}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="language">{t("Langue")}</Label>
              <select
                id="language"
                name="language"
                defaultValue="fr"
                className="ui-select appearance-none pr-7 block h-9 rounded-md border border-border bg-surface pl-2.5 text-sm"
              >
                <option value="fr">{t("Français")}</option>
                <option value="en">{t("English")}</option>
              </select>
            </div>
          </div>
        </ActionForm>
        <div className="space-y-4">
          {drafts.map((d) => (
            <DraftEditor
              key={d.id}
              d={{
                id: d.id,
                companyId: id,
                toEmail: d.toEmail ?? "",
                subject: d.subject,
                body: d.body,
                status: d.status,
                generatedBy: d.generatedBy,
                savedAt: d.savedToMailboxAt?.toISOString() ?? null,
                folder: d.mailboxFolder,
              }}
            />
          ))}
        </div>
      </Block>

      <Block
        title={t("4. Suivi")}
        hint={t("Passe la candidature en « Envoyée » une fois l'email parti, puis mets à jour selon les réponses.")}
      >
        {apps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("Aucune candidature : elle est créée quand tu déposes le brouillon dans ta boîte.")}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {apps.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {t(a.title)}
                  <span className="ml-2 text-xs text-muted-foreground">
                    {a.kind === "spontaneous" ? t("spontanée") : t("offre")}
                  </span>
                </span>
                <StatusSelect id={a.id} status={a.status} action={setStatusAction} />
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block title={t("Notes")}>
        <ActionForm action={saveNotesAction} hidden={hidden} submit={t("Enregistrer")}>
          <textarea
            name="notes"
            aria-label={t("Notes")}
            rows={4}
            defaultValue={company.notes ?? ""}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          />
        </ActionForm>
      </Block>
    </div>
  );
}
