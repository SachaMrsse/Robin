import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { SignOutButton } from "@/components/settings/sign-out-button";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <>
      <PageHeader eyebrow="Compte" title={t("Paramètres")} actions={<SignOutButton />} />
      <SettingsTabs />
      {children}
    </>
  );
}
