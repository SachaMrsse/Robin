"use client";

import { useT } from "@/lib/i18n/client";
import { MessageCircle, Phone } from "lucide-react";
import { phoneHref } from "@/lib/contacts/phone";
import { cn } from "@/lib/utils";

/** A number, as a call link or a WhatsApp chat link depending on its kind. */
export function PhoneLink({ phone, kind, className }: { phone: string; kind: string; className?: string }) {
  const t = useT();
  const href = phoneHref(phone, kind);
  const Icon = kind === "whatsapp" ? MessageCircle : Phone;
  const body = (
    <>
      <Icon className={cn("size-3", kind === "whatsapp" && "text-success")} />
      <span>{phone}</span>
    </>
  );
  const cls = cn("inline-flex items-center gap-1 text-xs text-muted-foreground", className);
  if (!href) return <span className={cls}>{body}</span>;
  return (
    <a
      href={href}
      target={kind === "whatsapp" ? "_blank" : undefined}
      rel="noopener noreferrer"
      title={kind === "whatsapp" ? t("Ouvrir dans WhatsApp") : t("Appeler")}
      className={cn(cls, "hover:text-foreground")}
    >
      {body}
    </a>
  );
}
