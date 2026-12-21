import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPercent(value: number | null) {
  return value === null ? "–" : `${Math.round(value * 100)} %`;
}

/** Short date ("19 Dec"); `dl` is the BCP 47 tag of the interface language. */
export function formatDate(iso: string, dl: string) {
  return new Date(iso).toLocaleDateString(dl, { day: "numeric", month: "short" });
}
