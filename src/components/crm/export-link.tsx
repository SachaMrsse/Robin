import { getT } from "@/lib/i18n/server";
import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ExportType } from "@/lib/export/xlsx";

/** Plain download link: the route answers with an .xlsx file. Same label on every page. */
export async function ExportLink({ type }: { type: ExportType }) {
  const t = await getT();
  return (
    <a
      href={`/export/${type}`}
      download
      title={t("Télécharger en Excel (.xlsx)")}
      className={buttonVariants({ variant: "ghost", size: "md" })}
    >
      <Download className="size-3.5" />
      {t("Exporter")}
    </a>
  );
}
