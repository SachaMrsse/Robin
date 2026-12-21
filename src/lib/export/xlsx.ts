import { getT } from "@/lib/i18n/server";
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { listCompanies, listContacts } from "@/lib/data/crm";
import { db, schema } from "@/lib/db";
import { STATUS_LABELS } from "@/lib/stats/labels";

const { applications, companies, contacts } = schema;

export const EXPORTS = ["applications", "contacts", "companies", "all"] as const;
export type ExportType = (typeof EXPORTS)[number];

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

function addSheet(
  wb: ExcelJS.Workbook,
  name: string,
  columns: { header: string; key: string; width: number }[],
  rows: Record<string, unknown>[],
) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns;
  ws.getRow(1).font = { bold: true };
  ws.addRows(rows);
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}

async function applicationRows(userId: string) {
  const t = await getT();
  const rows = await db
    .select({
      kind: applications.kind,
      title: applications.title,
      status: applications.status,
      source: applications.source,
      sourceUrl: applications.sourceUrl,
      appliedAt: applications.appliedAt,
      createdAt: applications.createdAt,
      notes: applications.notes,
      company: companies.name,
      domain: companies.domain,
      contact: contacts.fullName,
      contactEmail: contacts.email,
    })
    .from(applications)
    .leftJoin(companies, eq(companies.id, applications.companyId))
    .leftJoin(contacts, eq(contacts.id, applications.contactId))
    .where(and(eq(applications.userId, userId), eq(applications.isDemo, false)))
    .orderBy(desc(applications.createdAt));
  return rows.map((r) => ({
    ...r,
    kind: r.kind === "job" ? t("Offre") : t("Spontanée"),
    status: STATUS_LABELS[r.status],
    appliedAt: day(r.appliedAt),
    createdAt: day(r.createdAt),
  }));
}

/** Builds an .xlsx export. Column names match what the importer recognizes, so files round-trip. */
export async function buildExport(userId: string, type: ExportType): Promise<Buffer> {
  const t = await getT();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Robin";
  if (type === "applications" || type === "all") {
    addSheet(
      wb,
      t("Candidatures"),
      [
        { header: t("Entreprise"), key: "company", width: 26 },
        { header: t("Poste"), key: "title", width: 36 },
        { header: "Type", key: "kind", width: 11 },
        { header: "Statut", key: "status", width: 18 },
        { header: "Date d'envoi", key: "appliedAt", width: 13 },
        { header: t("Créée le"), key: "createdAt", width: 12 },
        { header: "Lien", key: "sourceUrl", width: 40 },
        { header: "Source", key: "source", width: 14 },
        { header: t("Contact"), key: "contact", width: 22 },
        { header: t("Email contact"), key: "contactEmail", width: 28 },
        { header: "Site / domaine", key: "domain", width: 22 },
        { header: "Notes", key: "notes", width: 50 },
      ],
      await applicationRows(userId),
    );
  }
  if (type === "contacts" || type === "all") {
    const rows = (await listContacts(userId, undefined, 100_000)).filter((c) => !c.isDemo);
    addSheet(
      wb,
      t("Personnes"),
      [
        { header: "Nom complet", key: "fullName", width: 24 },
        { header: t("Poste"), key: "title", width: 28 },
        { header: t("Entreprise"), key: "company", width: 24 },
        { header: "Email", key: "email", width: 30 },
        { header: "Statut email", key: "emailStatus", width: 13 },
        { header: "Confiance", key: "confidence", width: 10 },
        { header: "LinkedIn", key: "linkedinUrl", width: 40 },
        { header: "Source", key: "source", width: 14 },
      ],
      rows,
    );
  }
  if (type === "companies" || type === "all") {
    const rows = (await listCompanies(userId, undefined, false, 100_000)).filter((c) => !c.isDemo);
    addSheet(
      wb,
      t("Entreprises"),
      [
        { header: t("Entreprise"), key: "name", width: 26 },
        { header: "Site / domaine", key: "domain", width: 24 },
        { header: t("Secteur"), key: "sector", width: 20 },
        { header: "Lieu", key: "location", width: 18 },
        { header: "Suivie", key: "followed", width: 8 },
        { header: t("Contacts"), key: "contacts", width: 9 },
        { header: t("Candidatures"), key: "applications", width: 12 },
        { header: "Source", key: "source", width: 14 },
      ],
      rows.map((r) => ({ ...r, followed: r.isFavorite ? t("Oui") : "" })),
    );
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
