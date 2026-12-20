import "server-only";
import { and, asc, eq, gte, notInArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { repliesWithin } from "@/lib/email/gmail-inbox";
import { RELANCE_DAYS, stageOf } from "@/lib/outreach/targets";
import type { Status } from "@/lib/stats/funnel";
import { laneOf } from "@/lib/stats/pipeline";
import { isSendable, spontaneousTargets } from "./companies";

/** What to do now, across offers and spontaneous applications, whatever the dashboard period. */
export async function todayActions(userId: string, now: Date) {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [apps, targets, upcoming] = await Promise.all([
    db
      .select({
        kind: schema.applications.kind,
        status: schema.applications.status,
        appliedAt: schema.applications.appliedAt,
        companyId: schema.applications.companyId,
      })
      .from(schema.applications)
      .where(and(eq(schema.applications.userId, userId), eq(schema.applications.isDemo, false))),
    spontaneousTargets(userId),
    // The next dates (answers to come back to, calls), the same ones as in the calendar.
    db
      .select({
        id: schema.applications.id,
        status: schema.applications.status,
        at: schema.applications.nextStepAt,
        note: schema.applications.nextStepNote,
        company: schema.companies.name,
        title: schema.applications.title,
      })
      .from(schema.applications)
      .leftJoin(schema.companies, eq(schema.companies.id, schema.applications.companyId))
      .where(
        and(
          eq(schema.applications.userId, userId),
          eq(schema.applications.isDemo, false),
          notInArray(schema.applications.status, ["rejected", "withdrawn", "no_response"]),
          gte(schema.applications.nextStepAt, startOfDay),
        ),
      )
      .orderBy(asc(schema.applications.nextStepAt))
      .limit(4),
  ]);
  const lane = (s: string) => laneOf(s as Status);
  // Sent applications whose company wrote back since (read from Gmail, cached a few minutes).
  const sent = apps.filter((a) => a.status === "applied" && a.appliedAt && a.companyId);
  const mail = sent.length
    ? await repliesWithin(userId, new Date(Math.min(...sent.map((a) => a.appliedAt!.getTime()))))
    : new Map<string, { at: Date }>();
  const answered = (a: (typeof apps)[number]) => {
    const r = a.companyId ? mail.get(a.companyId) : undefined;
    return Boolean(r && a.appliedAt && r.at > a.appliedAt);
  };
  return {
    replies: sent.filter(answered).length,
    talks: apps.filter((a) => lane(a.status) === "talks").length,
    offers: apps.filter((a) => lane(a.status) === "offers").length,
    // Same rule as the Suivi board: sent, no answer for RELANCE_DAYS days.
    followUps: apps.filter(
      (a) =>
        a.status === "applied" &&
        a.appliedAt &&
        !answered(a) &&
        now.getTime() - a.appliedAt.getTime() >= RELANCE_DAYS * 864e5,
    ).length,
    readyToSend: targets.filter(isSendable).length,
    toApply: apps.filter((a) => a.kind === "job" && lane(a.status) === "todo").length,
    emailToFind: targets.filter((t) => stageOf(t) === "people").length,
    peopleToFind: targets.filter((t) => stageOf(t) === "find").length,
    coreCount: targets.filter((t) => t.isCore).length,
    upcoming: upcoming
      .filter((u) => lane(u.status) !== "closed")
      .map((u) => ({ ...u, call: lane(u.status) === "talks", at: u.at! })),
  };
}
