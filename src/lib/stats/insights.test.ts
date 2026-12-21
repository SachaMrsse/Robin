import { describe, expect, it } from "vitest";
import { answered, rates, tips, type SentEmail } from "./insights";

const row = (o: Partial<SentEmail>): SentEmail => ({
  status: "applied",
  sector: "VC",
  country: "France",
  role: "recruit",
  weekday: 2,
  ...o,
});

describe("answered", () => {
  it("counts yes, no and later, not silence", () => {
    expect(answered("interview")).toBe(true);
    expect(answered("rejected")).toBe(true);
    expect(answered("applied")).toBe(false);
    expect(answered("no_response")).toBe(false);
  });
});

describe("rates", () => {
  it("drops groups too small to mean anything and sorts by rate", () => {
    const rows = [
      ...Array.from({ length: 4 }, (_, i) => row({ sector: "VC", status: i < 2 ? "screening" : "applied" })),
      ...Array.from({ length: 4 }, () => row({ sector: "SaaS" })),
      row({ sector: "Retail", status: "interview" }),
    ];
    expect(rates(rows, (r) => r.sector)).toEqual([
      { label: "VC", sent: 4, replied: 2, rate: 0.5 },
      { label: "SaaS", sent: 4, replied: 0, rate: 0 },
    ]);
  });
});

describe("tips", () => {
  it("stays silent with too few emails", () => {
    expect(tips([row({})])).toEqual([]);
  });

  it("points to the sector and the people who answer most", () => {
    const rows = [
      ...Array.from({ length: 8 }, (_, i) =>
        row({ sector: "VC", role: "lead", status: i < 4 ? "screening" : "applied" }),
      ),
      ...Array.from({ length: 8 }, () => row({ sector: "SaaS", role: "recruit" })),
    ];
    const t = tips(rows);
    expect(t.length).toBeGreaterThan(0);
    expect(t.some((x) => x.values[0] === "VC")).toBe(true);
    expect(t.some((x) => x.values[0] === "Associés et fondateurs")).toBe(true);
  });
});
