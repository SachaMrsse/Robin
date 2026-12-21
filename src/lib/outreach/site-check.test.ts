import { describe, expect, it } from "vitest";
import { siteDoubt } from "./site-check";

describe("siteDoubt", () => {
  it("accepts sites that echo the name, initials or a country domain", () => {
    expect(siteDoubt("SWEN Capital Partners", "swen-cp.fr", "France")).toBeNull();
    expect(siteDoubt("Verso", "verso-victoire.com", "France")).toBeNull();
    expect(siteDoubt("Paris Business Angels", "parisbusinessangels.com", "France")).toBeNull();
    expect(siteDoubt("PwC New Zealand", "pwc.co.nz", "Nouvelle-Zélande")).toBeNull();
    expect(siteDoubt("21e8", "21e8.nz", "Nouvelle-Zélande")).toBeNull();
    expect(siteDoubt("Bank of New Zealand", "bnz.co.nz", "Nouvelle-Zélande")).toBeNull();
    expect(siteDoubt("Orange Ventures", "ventures.orange.com", "France")).toBeNull();
    expect(siteDoubt("T&G Global Limited", "tandg.global", "Nouvelle-Zélande")).toBeNull();
  });

  it("flags a site named after something else", () => {
    expect(siteDoubt("Sterling", "histerling.com", null)).toBeNull();
    expect(siteDoubt("Mistral AI", "lechat.io", "France")).toMatch(/nom du site/);
    expect(siteDoubt("Soan", "linktr.ee", "France")).toMatch(/pas le site/);
  });

  it("flags a country domain that does not match", () => {
    expect(siteDoubt("Rico", "rico.fr", "Nouvelle-Zélande")).toMatch(/autre pays/);
  });
});
