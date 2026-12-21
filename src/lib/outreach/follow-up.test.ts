import { describe, expect, it } from "vitest";
import { followUpEmail, replySubject } from "./follow-up";

describe("followUpEmail", () => {
  const sentOn = new Date(2026, 11, 3);

  it("writes a short French follow-up with the user's own signature", () => {
    const { subject, body } = followUpEmail("fr", {
      prenom: "Dina",
      entreprise: "Breega",
      sentOn,
      subject: "Candidature spontanée | Stage VC | Jane Doe",
      signature: "Bien cordialement,\nJane Doe\n+33 6 00 00 00 00",
    });
    expect(subject).toBe("Re: Candidature spontanée | Stage VC | Jane Doe");
    expect(body).toContain("Bonjour Dina,");
    expect(body).toContain("mon message du 3 décembre");
    expect(body).toContain("Breega m'intéresse toujours autant");
    expect(body).toMatch(/Belle journée,\nJane Doe\n\+33/);
    expect(body).not.toContain("cordialement");
  });

  it("writes English for an English-speaking company, without a name if unknown", () => {
    const { body } = followUpEmail("en", {
      prenom: "",
      entreprise: "Acme",
      sentOn,
      subject: "Hello",
      signature: "Jane",
    });
    expect(body.startsWith("Hi,\n")).toBe(true);
    expect(body).toContain("my email from 3 December");
    expect(body.endsWith("Best,\nJane")).toBe(true);
  });
});

describe("replySubject", () => {
  it("never stacks prefixes", () => {
    expect(replySubject("Re: RE: Hello")).toBe("Re: Hello");
    expect(replySubject("Tr: Hello")).toBe("Re: Hello");
  });
});
