import { describe, expect, it } from "vitest";
import { companyName, companyNamesFromText, parsePastedJson } from "./paste-list";

describe("companyNamesFromText", () => {
  it("reads a stock list and skips prices, tickers and flags", () => {
    const text = `favorite icon    1    Fisher & Paykel Healthcare logo
Fisher & Paykel Healthcare
FPH.NZ
$15.52 B
$26.38
1.51%        🇳🇿 New Zealand
favorite icon    2    Xero logo
Xero
XRO.AX`;
    expect(companyNamesFromText(text)).toEqual(["Fisher & Paykel Healthcare", "Xero"]);
  });

  it("reads a numbered ranking and drops legal suffixes", () => {
    expect(companyNamesFromText("1\nKiwibank Limited\n2\nOji Fibre Solutions (NZ) Ltd\n3\nKiwibank")).toEqual([
      "Kiwibank",
      "Oji Fibre Solutions",
    ]);
  });

  it("skips taglines, years and places of a startup database", () => {
    const text = `Halter logoH
Halter
Unicorn
AI-powered collars for virtual fencing and herd management.
2016    Auckland, New Zealand
$428M`;
    expect(companyNamesFromText(text)).toEqual(["Halter"]);
  });
});

describe("companyName", () => {
  it("keeps short names, even all caps", () => {
    expect(companyName("UBCO")).toBe("UBCO");
    expect(companyName("Dealroom profile unavailable")).toBeNull();
  });
});

describe("parsePastedJson", () => {
  it("keeps valid names and domains only", () => {
    expect(
      parsePastedJson(
        'Voici : [{"name":"Xero","domain":"xero.com"},{"name":"Halter","domain":"pas un site"},{"name":"x"}]',
      ),
    ).toEqual([
      { name: "Xero", domain: "xero.com" },
      { name: "Halter", domain: null },
    ]);
  });
});
