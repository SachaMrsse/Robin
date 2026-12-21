import { T } from "@/lib/i18n/client";
/** Imports without a job title store "À compléter": show it as missing, not as a real title. */
const NO_TITLE = "À compléter";

/** Titles Robin writes itself ("Candidature spontanée, Qonto") are translated; the user's own stay as typed. */
const SPONTANEOUS = "Candidature spontanée, ";

export function JobTitle({ title }: { title: string }) {
  if (!title || title === NO_TITLE)
    return (
      <span className="text-muted-foreground/70 italic">
        <T>Poste à préciser</T>
      </span>
    );
  if (title.startsWith(SPONTANEOUS))
    return <T values={[title.slice(SPONTANEOUS.length)]}>{"Candidature spontanée, {0}"}</T>;
  return <>{title}</>;
}

/** True when the application has a real job title (not the import placeholder). */
export function hasTitle(title: string | null | undefined): boolean {
  return Boolean(title) && title !== NO_TITLE;
}
