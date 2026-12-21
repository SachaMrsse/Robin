import { describe, expect, it } from "vitest";
import { mailText, parseJudgement } from "./reply-judge";

describe("parseJudgement", () => {
  it("keeps a valid call with its date and time", () => {
    expect(
      parseJudgement('Sure: {"kind":"call","day":"2027-01-12","time":"14:30","note":"Call with Dina, Meet link"}'),
    ).toEqual({ kind: "call", day: "2027-01-12", time: "14:30", note: "Call with Dina, Meet link" });
  });

  it("drops dates on a refusal and bad values everywhere", () => {
    expect(parseJudgement('{"kind":"no","day":"2027-01-12","note":"Pas de poste"}')).toEqual({
      kind: "no",
      day: "",
      time: "",
      note: "Pas de poste",
    });
    expect(parseJudgement('{"kind":"maybe","day":"next week","time":"2pm"}')).toEqual({
      kind: "reply",
      day: "",
      time: "",
      note: "",
    });
    expect(parseJudgement("no json").kind).toBe("reply");
    expect(parseJudgement('{"kind":"none","day":"2027-01-01","note":"Newsletter"}')).toMatchObject({
      kind: "none",
      day: "",
    });
  });
});

describe("mailText", () => {
  it("turns HTML into text and cuts the quoted original", () => {
    const html =
      "<div>Bonjour Sacha,<br>Recontactez-moi en janvier.</div><style>p{}</style><p>Le 3 déc. 2026, Sacha a écrit :</p><p>old</p>";
    const text = mailText({ contentType: "html", content: html });
    expect(text).toContain("Recontactez-moi en janvier.");
    expect(text).not.toContain("old");
    expect(text).not.toContain("p{}");
  });
});
