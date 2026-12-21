import { describe, expect, it } from "vitest";
import { badFormats, bouncedAddresses, nextGuess, rejectedFromNotes } from "./bounce";

describe("bouncedAddresses", () => {
  it("prefers the X-Failed-Recipients header", () => {
    expect(bouncedAddresses("Dina.Asdaghi@acme.com", "see mailer-daemon@googlemail.com")).toEqual([
      "dina.asdaghi@acme.com",
    ]);
  });

  it("falls back to the text, without system addresses", () => {
    expect(
      bouncedAddresses(
        "",
        "Address not found. Your message wasn't delivered to tim.p@acme.com. mailer-daemon@google.com",
      ),
    ).toEqual(["tim.p@acme.com"]);
  });
});

describe("nextGuess", () => {
  it("tries the next common format that was not rejected", () => {
    expect(nextGuess("Tim Petersen", "acme.com", ["tim.petersen@acme.com"])).toBe("tim@acme.com");
    expect(nextGuess("Tim Petersen", "acme.com", ["tim.petersen@acme.com", "tim@acme.com"])).toBe("tpetersen@acme.com");
  });

  it("gives up when every format bounced", () => {
    const all = ["tim.petersen", "tim", "tpetersen", "timpetersen", "t.petersen"].map((l) => `${l}@acme.com`);
    expect(nextGuess("Tim Petersen", "acme.com", all)).toBeNull();
  });
});

describe("rejectedFromNotes", () => {
  it("reads the rejected addresses back", () => {
    expect(rejectedFromNotes("Hello\nAdresse rejetée le 20/12/2026 : Tim@acme.com")).toEqual(["tim@acme.com"]);
  });
});

describe("formats a company refused", () => {
  it("reads them from the tags and skips them", () => {
    const bad = badFormats(["enrich-tried", "bad-format:{first}", "bad-format:{first}.{last}"]);
    expect(bad).toEqual(["{first}", "{first}.{last}"]);
    expect(nextGuess("Tim Petersen", "acme.com", [], bad)).toBe("tpetersen@acme.com");
  });
});
