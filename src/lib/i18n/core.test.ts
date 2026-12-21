import { describe, expect, it } from "vitest";
import { translate } from "./core";
import { en } from "./en";

describe("translate", () => {
  it("shows French as written and falls back to it when English lacks a key", () => {
    expect(translate("fr", "Enregistrer")).toBe("Enregistrer");
    expect(translate("en", "Enregistrer")).toBe("Save");
    expect(translate("en", "Une phrase absente du catalogue")).toBe("Une phrase absente du catalogue");
  });

  it("fills values and picks plural forms from the number", () => {
    expect(translate("en", "Envoyée il y a {0} jours", [3])).toBe("Sent 3 days ago");
    expect(translate("en", "{0} personne{1} · {2} email{3}", [1, "", 2, "s"])).toBe("1 person · 2 emails");
    expect(translate("fr", "{0} personne{1} · {2} email{3}", [2, "s", 1, ""])).toBe("2 personnes · 1 email");
  });

  it("never uses a value the French text does not have", () => {
    for (const [fr, english] of Object.entries(en)) {
      const used = new Set([...fr.matchAll(/\{(\d+)\}/g)].map((m) => m[1]));
      for (const m of english.matchAll(/\{(\d+)[}|]/g)) expect(used, `${fr} -> ${english}`).toContain(m[1]);
    }
  });
});
