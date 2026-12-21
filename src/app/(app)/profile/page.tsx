import { getT } from "@/lib/i18n/server";
import { AvatarUpload } from "@/components/profile/avatar-upload";
import { guessSearchParts } from "@/lib/profile/search";
import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/layout/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { requireUser } from "@/lib/auth/session";
import { listResumes } from "@/lib/data/resumes";
import { db, schema } from "@/lib/db";
import { uploadResumeAction } from "./actions";
import { ProfileForm, type ProfileValues } from "./profile-form";
import { FileInput } from "@/components/ui/file-input";
import { ResumeList } from "./resume-list";
import { ProfileScoreCard } from "@/components/profile/profile-score-card";
import { profileChecks, profileScore } from "@/lib/data/profile-score";

export default async function ProfilePage() {
  const t = await getT();
  const user = await requireUser();
  const [[p], resumes] = await Promise.all([
    db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id)).limit(1),
    listResumes(user.id),
  ]);
  const values: ProfileValues = {
    headline: p?.headline ?? "",
    summary: p?.summary ?? "",
    background: p?.background ?? "",
    location: p?.location ?? "",
    // "06 … (WhatsApp)" typed in the number itself: show it as the WhatsApp kind instead.
    phone: (p?.phone ?? "").replace(/\s*\(whatsapp\)\s*/i, "").trim(),
    phoneKind: /whatsapp/i.test(p?.phone ?? "") ? "whatsapp" : (p?.phoneKind ?? "mobile"),
    professionalEmail: p?.professionalEmail ?? "",
    linkedinUrl: p?.linkedinUrl ?? "",
    websiteUrl: p?.websiteUrl ?? "",
    availability: p?.availability ?? "",
    search: p?.searchType
      ? { type: p.searchType, detail: p.searchDetail, start: p.searchStart, duration: p.searchDuration }
      : guessSearchParts(p?.availability),
    signatureFields: p?.signatureFields ?? ["phone", "linkedin"],
    name: user.name ?? "",
    targetLocations: p?.targetLocations ?? [],
    targetRoles: p?.targetRoles ?? [],
    targetSectors: p?.targetSectors ?? [],
    skills: p?.skills ?? [],
    languages: p?.languages ?? [],
  };
  const checks = profileChecks({ ...values, resumes: resumes.filter((r) => r.kind === "cv").length });
  return (
    <>
      <PageHeader
        eyebrow={t("Compte · Profil")}
        title={user.name || t("Profil")}
        description={t(
          "La base que Robin utilise pour chercher et écrire à ta place. Rien n'est inventé au-delà de ce que tu mets ici et dans ton CV.",
        )}
      />
      <div className="mb-8">
        <AvatarUpload name={user.name || user.email} image={user.image ?? null} />
      </div>
      {/* The checklist only matters while something is missing. */}
      {profileScore(checks) < 100 && <ProfileScoreCard score={profileScore(checks)} checks={checks} />}
      <section id="cv" className="mb-2 scroll-mt-6 grid max-w-4xl gap-x-10 gap-y-4 py-2 md:grid-cols-[200px_1fr]">
        <div>
          <h2 className="text-sm font-medium">{t("CV")}</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("PDF, 5 Mo max. Stocké sur ton serveur, jamais modifié. Le CV par défaut est joint aux brouillons.")}
          </p>
        </div>
        <div className="space-y-3">
          <ResumeList
            items={resumes.map((r) => ({
              id: r.id,
              label: r.label,
              sizeKb: Math.round(r.sizeBytes / 1024),
              isDefault: r.isDefault,
              chars: r.extractedText?.length ?? 0,
              preview: r.extractedText?.slice(0, 3000) ?? "",
            }))}
          />
          <ActionForm
            action={uploadResumeAction}
            submit={t("Ajouter le CV")}
            pendingLabel={t("Lecture du PDF…")}
            className="flex flex-wrap items-center justify-between gap-3 space-y-0"
          >
            <FileInput name="file" accept="application/pdf" label={t("Choisir un PDF")} required />
          </ActionForm>
        </div>
      </section>
      <ProfileForm values={values} />
    </>
  );
}
