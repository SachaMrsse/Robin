import { describe, expect, it } from "vitest";
import { applyPattern, companyPattern, detectPattern } from "./email-pattern";

describe("email patterns", () => {
  it("detects the format of a known address", () => {
    expect(detectPattern("bradley.lafond@fundora.fr", "Bradley Lafond")).toBe("{first}.{last}");
    expect(detectPattern("blafond@fundora.fr", "Bradley Lafond")).toBe("{f}{last}");
    expect(detectPattern("jeanmarc.dupont@x.fr", "Jean-Marc Dupont")).toBe("{first}.{last}");
    expect(detectPattern("contact@x.fr", "Jean Dupont")).toBeNull();
    expect(detectPattern("zz@x.fr", "Jean Dupont")).toBeNull();
  });
  it("applies it to a colleague, accents and apostrophes removed", () => {
    expect(applyPattern("{first}.{last}", "Hélène D'Arc", "Fundora.fr")).toBe("helene.darc@fundora.fr");
    expect(applyPattern("{f}{last}", "Loïc Melane", "fundora.fr")).toBe("lmelane@fundora.fr");
    expect(applyPattern("{first}.{last}", "Cher", "x.fr")).toBeNull();
  });
  it("keeps the most common format of the domain", () => {
    const p = companyPattern(
      [
        { email: "a.b@x.fr", fullName: "Anne Bo" },
        { email: "anne.bo@x.fr", fullName: "Anne Bo" },
        { email: "paul.ma@x.fr", fullName: "Paul Ma" },
        { email: "paul.ma@other.fr", fullName: "Paul Ma" },
      ],
      "x.fr",
    );
    expect(p).toEqual({ pattern: "{first}.{last}", seen: 2 });
  });
});

describe("mail engineering, the README example", () => {
  it("learns first name + last initial and applies it to a colleague", () => {
    const p = companyPattern([{ email: "jane.d@acme.com", fullName: "Jane Doe" }], "acme.com");
    expect(p?.pattern).toBe("{first}.{l}");
    expect(applyPattern(p!.pattern, "Tim Parker", "acme.com")).toBe("tim.p@acme.com");
  });
});

import { patternFromText } from "./email-pattern";

describe("patternFromText", () => {
  it("learns from a name next to the address", () => {
    expect(patternFromText("Contact Jane Doe (jdoe@acme.co.nz) for media", "acme.co.nz")?.pattern).toBe("{f}{last}");
  });
  it("reads an unambiguous shape, skips shared boxes", () => {
    expect(patternFromText("hello@acme.com · sam.lee@acme.com · kim.park@acme.com", "acme.com")).toEqual({
      pattern: "{first}.{last}",
      seen: 2,
    });
    expect(patternFromText("info@acme.com jobs@acme.com", "acme.com")).toBeNull();
  });
});

import { nameParts } from "./email-pattern";

describe("nameParts", () => {
  it("drops nicknames, titles and credentials", () => {
    expect(nameParts("Harkishan Singh (Harry)")).toEqual({ first: "harkishan", last: "singh" });
    expect(nameParts("Dr Jane Doe, MBA")).toEqual({ first: "jane", last: "doe" });
    expect(nameParts("Paul Ma")).toEqual({ first: "paul", last: "ma" });
  });
  it("gives nothing when the last name is an initial", () => {
    expect(nameParts("Ebony H.")).toBeNull();
  });
});

describe("patternFromText evidence", () => {
  it("never decides on one bare address", () => {
    expect(patternFromText("write to sam.lee@acme.com", "acme.com")).toBeNull();
    expect(patternFromText("sam.lee@acme.com sam.lee@acme.com", "acme.com")).toBeNull();
  });
});
