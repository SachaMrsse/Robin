"use client";

import { useT } from "@/lib/i18n/client";
import { Trash2 } from "lucide-react";
import { useActionState, useTransition } from "react";
import { deleteContactAction, verifyContactAction } from "@/app/(app)/companies/actions";
import { cn } from "@/lib/utils";

export function ContactRowActions({ id, companyId, canVerify }: { id: string; companyId: string; canVerify: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(verifyContactAction, null);
  const [deleting, start] = useTransition();
  return (
    <div className="flex items-center justify-end gap-2">
      {state && !pending && (
        <span className={cn("max-w-56 text-right text-xs", state.ok ? "text-muted-foreground" : "text-danger")}>
          {state.message}
        </span>
      )}
      {canVerify && (
        <form action={action}>
          <input type="hidden" name="contactId" value={id} />
          <input type="hidden" name="companyId" value={companyId} />
          <button
            type="submit"
            disabled={pending}
            className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
            title={t("Vérification Hunter : 0,5 crédit")}
          >
            {pending ? t("Vérification…") : t("Vérifier")}
          </button>
        </form>
      )}
      <button
        type="button"
        aria-label={t("Supprimer le contact")}
        disabled={deleting}
        onClick={() => start(() => deleteContactAction(id, companyId))}
        className="text-muted-foreground hover:text-danger disabled:opacity-50"
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}
