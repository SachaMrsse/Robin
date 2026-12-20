// The whole spontaneous loop on a real, empty database: format learned from one address,
// the company ready to write to, a follow-up prepared then scheduled, the stats.
// Runs with `pnpm test:db` (CI starts its own Postgres). No external API is called.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSendable, spontaneousTargets } from "@/lib/data/companies";
import { fillFromPatterns } from "@/lib/data/email-patterns";
import { sentEmails } from "@/lib/data/insights";
import { db, schema } from "@/lib/db";
import { dueFollowUps, pendingFollowUps, prepareFollowUps, scheduleFollowUps } from "@/lib/outreach/follow-ups";

const userId = `test-${randomUUID()}`;
let companyId = "";

beforeAll(async () => {
  await db.insert(schema.user).values({ id: userId, name: "Jane Doe", email: `${userId}@example.test` });
  const [c] = await db
    .insert(schema.companies)
    .values({ userId, name: "Acme Ventures", domain: "acme.test", country: "France", sector: "VC", isFavorite: true })
    .returning({ id: schema.companies.id });
  companyId = c.id;
  await db.insert(schema.contacts).values([
    {
      userId,
      companyId,
      fullName: "Dina Asdaghi",
      title: "Partner",
      email: "dina.asdaghi@acme.test",
      emailStatus: "verified",
    },
    { userId, companyId, fullName: "Tim Petersen", title: "Head of Talent" },
  ]);
});

afterAll(async () => {
  await db.delete(schema.user).where(eq(schema.user.id, userId));
});

describe("spontaneous loop", () => {
  it("learns the company's format from one real address", async () => {
    expect(await fillFromPatterns(userId, { companyId })).toBe(1);
    const [tim] = await db.select().from(schema.contacts).where(eq(schema.contacts.fullName, "Tim Petersen"));
    expect(tim.email).toBe("tim.petersen@acme.test");
    expect(tim.emailStatus).toBe("guessed");
  });

  it("proposes the company in round 3", async () => {
    const [target] = await spontaneousTargets(userId);
    expect(isSendable(target)).toBe(true);
  });

  it("prepares and schedules one follow-up after 10 days without answer", async () => {
    const twelveDaysAgo = new Date(Date.now() - 12 * 864e5);
    const [app] = await db
      .insert(schema.applications)
      .values({
        userId,
        companyId,
        kind: "spontaneous",
        title: "Candidature spontanée, Acme Ventures",
        status: "applied",
        appliedAt: twelveDaysAgo,
      })
      .returning({ id: schema.applications.id });
    const [dina] = await db.select().from(schema.contacts).where(eq(schema.contacts.fullName, "Dina Asdaghi"));
    await db.insert(schema.emailDrafts).values({
      userId,
      companyId,
      contactId: dina.id,
      applicationId: app.id,
      toEmail: dina.email,
      subject: "Candidature spontanée | Stage VC | Jane Doe",
      body: "Bonjour Dina, …",
      status: "sent",
      sentAt: twelveDaysAgo,
    });

    expect(await dueFollowUps(userId)).toHaveLength(1);
    expect(await prepareFollowUps(userId)).toMatchObject({ prepared: 1, left: 0 });
    const [draft] = await pendingFollowUps(userId);
    expect(draft.subject).toBe("Re: Candidature spontanée | Stage VC | Jane Doe");
    expect(draft.body).toContain("Bonjour Dina,");
    expect(draft.body).toContain("Acme Ventures m'intéresse toujours autant");

    expect(await scheduleFollowUps(userId)).toBe(1);
    const [scheduled] = await pendingFollowUps(userId);
    expect(scheduled.status).toBe("scheduled");
    // Never on a Monday or a weekend (Paris time).
    const day = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" }).format(
      scheduled.scheduledAt!,
    );
    expect(["Tue", "Wed", "Thu", "Fri"]).toContain(day);
    expect(await dueFollowUps(userId)).toHaveLength(0);
  });

  it("counts the email in What works", async () => {
    const rows = await sentEmails(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sector: "VC", role: "lead" });
  });
});
