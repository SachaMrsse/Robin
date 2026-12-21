import { getT } from "@/lib/i18n/server";
import Link from "next/link";
import { AttachmentList, OutreachTemplateForm } from "@/components/settings/outreach-template-form";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { listResumes } from "@/lib/data/resumes";
import { getOutreachSettings } from "@/lib/data/settings";
import { PLACEHOLDERS } from "@/lib/outreach/template";

export default async function MessageSettingsPage() {
  const t = await getT();
  const user = await requireUser();
  const [settings, cvs, docs] = await Promise.all([
    getOutreachSettings(user.id),
    listResumes(user.id),
    listResumes(user.id, "attachment"),
  ]);
  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <OutreachTemplateForm settings={settings} />
      <div className="space-y-4">
        <Card className="p-5">
          <p className="eyebrow">{t("Variables")}</p>
          <dl className="mt-3 space-y-2 text-xs">
            {PLACEHOLDERS.map(([k, v]) => (
              <div key={k}>
                <dt className="font-mono text-foreground">{k}</dt>
                <dd className="text-muted-foreground">{t(v)}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="p-5">
          <p className="eyebrow">{t("Pièces jointes")}</p>
          <p className="mt-3 text-xs text-muted-foreground">
            {t("Le CV dans la langue du mail (")}
            <Link href="/profile" className="underline">
              {t("Profil")}
            </Link>
            ) :
          </p>
          <ul className="mt-1 space-y-1 text-sm">
            {cvs.length === 0 ? (
              <li className="text-warning">{t("Aucun CV : ajoute-le dans Profil.")}</li>
            ) : (
              cvs.map((c) => (
                <li key={c.id} className="truncate">
                  {c.fileName}
                </li>
              ))
            )}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">{t("Et toujours :")}</p>
          <AttachmentList docs={docs.map((d) => ({ id: d.id, fileName: d.fileName }))} />
        </Card>
      </div>
    </div>
  );
}
