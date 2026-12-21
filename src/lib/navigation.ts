import { dotIcon } from "@/components/brand/dot-icons";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Other routes that belong to this entry (e.g. /companies lives under Contacts). */
  match?: string[];
  /** One line under the label in the sidebar: what this page is for. */
  hint?: string;
}

/** The work, in the order it happens: find and write, then follow up. */
export const NAV: NavItem[] = [
  { href: "/", label: "Accueil", icon: dotIcon("home") },
  { href: "/spontaneous", label: "Prospection", icon: dotIcon("send") },
  { href: "/applications", label: "Suivi", icon: dotIcon("calendar") },
  { href: "/contacts", label: "Contacts", icon: dotIcon("people"), match: ["/companies"] },
];

/** Helpers kept out of the main path. */
export const TOOLS_NAV: NavItem[] = [{ href: "/assistant", label: "Assistant", icon: dotIcon("spark") }];
