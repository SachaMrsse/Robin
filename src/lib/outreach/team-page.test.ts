import { describe, expect, it } from "vitest";
import { looksLikeName, parseTeamJson, parseTeamText, pickTeamPage } from "./team-page";

describe("parseTeamText", () => {
  it("reads 'Name Title' lines and drops carousel duplicates", () => {
    const text = `Our team
Myriam Rouverand Associate

Benjamin Deplus Partner
Audrey Athimon TALENT MANAGER
Myriam Rouverand Associate
François Paulus Cofounder & Executive Chairman`;
    expect(parseTeamText(text)).toEqual([
      { fullName: "Myriam Rouverand", title: "Associate" },
      { fullName: "Benjamin Deplus", title: "Partner" },
      { fullName: "Audrey Athimon", title: "TALENT MANAGER" },
      { fullName: "François Paulus", title: "Cofounder & Executive Chairman" },
    ]);
  });

  it("reads a name and its title on two lines, in French too", () => {
    const text = "## Jean-Baptiste de La Tour\nAssocié gérant\n## Claire Martin\nConseillère en gestion de patrimoine";
    expect(parseTeamText(text)).toEqual([
      { fullName: "Jean-Baptiste de La Tour", title: "Associé gérant" },
      { fullName: "Claire Martin", title: "Conseillère en gestion de patrimoine" },
    ]);
  });

  it("never takes a heading or a role for a name", () => {
    expect(parseTeamText("L’équipe Sowefund\nBenjamin Wattinne Co-fondateur & CEO")).toEqual([
      { fullName: "Benjamin Wattinne", title: "Co-fondateur & CEO" },
    ]);
    expect(parseTeamText("Charlotte Mazloumides Fundraising Program\nManager")[0]?.fullName).toBe(
      "Charlotte Mazloumides",
    );
  });

  it("ignores headings and sentences", () => {
    expect(parseTeamText("Meet The Team\nWe invest in bold founders across Europe.")).toEqual([]);
    expect(looksLikeName("Senior Associate")).toBe(false);
    expect(looksLikeName("Lélia Lecache")).toBe(true);
  });
});

describe("pickTeamPage", () => {
  it("prefers the company's own team page", () => {
    const hits = [
      { url: "https://www.linkedin.com/company/breega", title: "Breega" },
      { url: "https://www.breega.com/news/x", title: "News" },
      { url: "https://www.breega.com/team", title: "Team" },
    ];
    expect(pickTeamPage(hits, "breega.com")?.url).toBe("https://www.breega.com/team");
    expect(pickTeamPage([hits[0]], "breega.com")).toBeNull();
  });
});

describe("parseTeamJson", () => {
  it("keeps well-formed people only", () => {
    const raw = 'Here: {"people":[{"name":"Ana Diaz","title":"Partner"},{"name":"Bob","title":"CEO"},{"title":"x"}]}';
    expect(parseTeamJson(raw)).toEqual([{ fullName: "Ana Diaz", title: "Partner" }]);
    expect(parseTeamJson("no json")).toEqual([]);
  });
});
