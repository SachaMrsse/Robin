import { getT } from "@/lib/i18n/server";
import { Tabs } from "@/components/ui/tabs";

/** Contacts has two views: the people, and the companies they belong to. */
export async function ContactsTabs({ active }: { active: "people" | "companies" }) {
  const t = await getT();
  return (
    <Tabs
      items={[
        { href: "/contacts", label: t("Personnes"), active: active === "people" },
        { href: "/companies", label: t("Entreprises"), active: active === "companies" },
      ]}
    />
  );
}
