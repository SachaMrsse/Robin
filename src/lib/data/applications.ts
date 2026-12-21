import { getT } from "@/lib/i18n/server";
import "server-only";
import { companyKey } from "@/lib/outreach/company-key";
import { mergeDuplicateCompanies } from "./dedupe";
import { and, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { AppRow } from "@/lib/import/applications";
import type { Status } from "@/lib/stats/funnel";
import { NO_RESPONSE_DAYS } from "@/lib/outreach/targets";
import { upsertCompany } from "./companies";

const { applications, applicationEvents, companies, contacts } = schema;

// Statuses at or after which the application has been sent.
const SENT: Status[] = [
  "applied",
  "screening",
  "interview",
  "technical_interview",
  "final_interview",
  "team_matching",
  "offer",
  "accepted",
  "declined",
];

/** Applications of one kind, or all of them (Suivi shows both). */
export function listApplications(userId: string, kind?: "job" | "spontaneous") {
  return (
    db
      .select({
        id: applications.id,
        title: applications.title,
        status: applications.status,
        source: applications.source,
        sourceUrl: applications.sourceUrl,
        appliedAt: applications.appliedAt,
        createdAt: applications.createdAt,
        notes: applications.notes,
        salaryOffered: applications.salaryOffered,
        salaryTarget: applications.salaryTarget,
        deadline: applications.deadline,
        nextStepAt: applications.nextStepAt,
        nextStepNote: applications.nextStepNote,
        isDemo: applications.isDemo,
        companyId: applications.companyId,
        company: companies.name,
        contact: contacts.fullName,
        kind: applications.kind,
        matchScore: applications.matchScore,
        archivedAt: applications.archivedAt,
      })
      .from(applications)
      .leftJoin(companies, eq(companies.id, applications.companyId))
      .leftJoin(contacts, eq(contacts.id, applications.contactId))
      // A merged duplicate lives on inside its leader: never listed (nor counted) twice.
      .where(
        and(
          eq(applications.userId, userId),
          isNull(applications.mergedIntoId),
          kind ? eq(applications.kind, kind) : undefined,
        ),
      )
      .orderBy(desc(applications.updatedAt))
      .limit(1000)
  );
}

export interface NewApplication {
  kind: "job" | "spontaneous";
  title: string;
  companyName?: string;
  companyWebsite?: string;
  sourceUrl?: string;
  source?: string;
  status: Status;
  notes?: string;
  /** Fit with the profile, 0-100 (offers found by Robin). */
  matchScore?: number;
}

// A closed application ("Non") does not block a new one at the same company.
const CLOSED: Status[] = ["rejected", "withdrawn", "no_response"];

export class DuplicateApplicationError extends Error {}

// How far each status got: the furthest one leads when a company has several applications.
const RANK: Record<Status, number> = {
  accepted: 100,
  offer: 95,
  declined: 90,
  team_matching: 80,
  final_interview: 78,
  technical_interview: 76,
  interview: 74,
  screening: 60,
  applied: 50,
  preparing: 40,
  to_apply: 35,
  saved: 20,
  discovered: 10,
  no_response: 5,
  rejected: 4,
  withdrawn: 3,
};

const OTHERS_HEADER = "Autres offres dans cette entreprise :";
const shortDate = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** The leader's notes, with the list of the other offers at the same company rewritten at the end. */
function notesWithOthers(
  notes: string | null,
  others: {
    title: string;
    status: Status;
    appliedAt: Date | null;
    sourceUrl: string | null;
    matchScore?: number | null;
  }[],
  labels: Record<Status, string>,
) {
  const own = (notes ?? "").split(OTHERS_HEADER)[0].trim();
  if (others.length === 0) return own || null;
  const lines = others.map((o) =>
    [
      /^à compléter$/i.test(o.title.trim()) ? "Poste à préciser" : o.title,
      o.appliedAt ? `envoyée le ${shortDate(o.appliedAt)}` : null,
      o.matchScore != null && !o.appliedAt ? `${o.matchScore} %` : null,
      // "Envoyée" says nothing more than the date: only the other outcomes are worth a word.
      !["applied", "discovered", "saved"].includes(o.status) ? labels[o.status].toLowerCase() : null,
      o.sourceUrl,
    ]
      .filter(Boolean)
      .join(" · ")
      .replace(/^/, "- "),
  );
  return [own, `${OTHERS_HEADER}\n${lines.join("\n")}`].filter(Boolean).join("\n\n");
}

/**
 * One company, one card. When a company has several applications (two offers, a re-import, a
 * spontaneous one plus an offer), the furthest one leads; the others are merged into it: hidden
 * from Suivi, listed in its notes, and kept in the database (nothing is lost).
 */
async function mergeCompanyApplications(userId: string, companyId: string) {
  const { STATUS_LABELS } = await import("@/lib/stats/labels");
  const rows = await db
    .select({
      id: applications.id,
      title: applications.title,
      status: applications.status,
      appliedAt: applications.appliedAt,
      updatedAt: applications.updatedAt,
      sourceUrl: applications.sourceUrl,
      notes: applications.notes,
      matchScore: applications.matchScore,
      mergedIntoId: applications.mergedIntoId,
    })
    .from(applications)
    .where(
      and(
        eq(applications.userId, userId),
        eq(applications.companyId, companyId),
        // Archived for age stays archived; merged ones take part again (the leader may change).
        sql`(${applications.archivedAt} is null or ${applications.mergedIntoId} is not null)`,
      ),
    );
  if (rows.length < 2) return null;
  // Furthest first; at the same stage, a real job title beats an "À compléter" placeholder.
  const named = (item: string) => (/^à compléter$/i.test(item.trim()) ? 0 : 1);
  const [leader, ...others] = [...rows].sort(
    (a, b) =>
      RANK[b.status] - RANK[a.status] ||
      named(b.title) - named(a.title) ||
      (b.matchScore ?? 0) - (a.matchScore ?? 0) ||
      b.updatedAt.getTime() - a.updatedAt.getTime(),
  );
  await db.transaction(async (tx) => {
    await tx
      .update(applications)
      .set({ mergedIntoId: leader.id, archivedAt: sql`coalesce(${applications.archivedAt}, now())` })
      .where(
        and(
          eq(applications.userId, userId),
          inArray(
            applications.id,
            others.map((o) => o.id),
          ),
        ),
      );
    await tx
      .update(applications)
      .set({
        mergedIntoId: null,
        archivedAt: null,
        notes: notesWithOthers(leader.notes, others, STATUS_LABELS),
      })
      .where(eq(applications.id, leader.id));
  });
  return leader.id;
}

/** Runs the merge on every company that has more than one application in Suivi. */
export async function mergeAllDuplicates(userId: string) {
  const dup = await db
    .select({ companyId: applications.companyId })
    .from(applications)
    .where(
      and(
        eq(applications.userId, userId),
        sql`${applications.companyId} is not null`,
        sql`(${applications.archivedAt} is null or ${applications.mergedIntoId} is not null)`,
      ),
    )
    .groupBy(applications.companyId)
    .having(sql`count(*) > 1`);
  for (const d of dup) await mergeCompanyApplications(userId, d.companyId!);
  return dup.length;
}

export async function createApplication(userId: string, v: NewApplication) {
  let companyId: string | null = null;
  if (v.companyName) {
    // "Qonto SAS" is the "Qonto" already there: same key as the duplicate merge.
    const key = companyKey(v.companyName);
    const known = (
      await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.userId, userId))
    ).find((c) => companyKey(c.name) === key);
    const company =
      known ??
      (
        await upsertCompany(userId, {
          name: v.companyName,
          website: v.companyWebsite || null,
          source: "candidature",
        })
      ).company;
    companyId = company.id;
  }
  const app = await db.transaction(async (tx) => {
    const [app] = await tx
      .insert(applications)
      .values({
        userId,
        kind: v.kind,
        title: v.title,
        companyId,
        sourceUrl: v.sourceUrl || null,
        source: v.source || null,
        status: v.status,
        notes: v.notes || null,
        matchScore: v.matchScore ?? null,
        appliedAt: SENT.includes(v.status) ? sql`now()` : null,
      })
      .returning();
    await tx.insert(applicationEvents).values({ userId, applicationId: app.id, toStatus: v.status });
    return app;
  });
  // A second offer at the same company joins the first card instead of making a twin.
  const leaderId = companyId ? await mergeCompanyApplications(userId, companyId) : null;
  return { ...app, mergedInto: leaderId && leaderId !== app.id ? leaderId : null };
}

/** Changes the status and appends it to the history (which feeds the Sankey). */
export async function setApplicationStatus(userId: string, id: string, status: Status) {
  const [current] = await db
    .select({ status: applications.status, companyId: applications.companyId, calendarUid: applications.calendarUid })
    .from(applications)
    .where(and(eq(applications.userId, userId), eq(applications.id, id)));
  if (!current || current.status === status) return;
  const closing = CLOSED.includes(status);
  await db.transaction(async (tx) => {
    const [app] = await tx
      .select({ status: applications.status, appliedAt: applications.appliedAt })
      .from(applications)
      .where(and(eq(applications.userId, userId), eq(applications.id, id)))
      .for("update");
    if (!app || app.status === status) return;
    await tx
      .update(applications)
      .set({
        status,
        appliedAt: app.appliedAt ?? (SENT.includes(status) ? sql`now()` : null),
        // Closed: the follow-up date and its calendar event go too.
        ...(closing ? { nextStepAt: null, calendarUid: null } : {}),
      })
      .where(eq(applications.id, id));
    await tx.insert(applicationEvents).values({ userId, applicationId: id, fromStatus: app.status, toStatus: status });
  });
  if (closing && current.calendarUid) await removeCalendarEvent(userId, current.calendarUid);
  // The furthest application leads its company's card: a status change can swap the leader.
  if (current.companyId) await mergeCompanyApplications(userId, current.companyId);
}

/** Best effort: a calendar that cannot be reached does not block the change in Robin. */
async function removeCalendarEvent(userId: string, uid: string) {
  const { macCalendarFor, deleteMacEvent } = await import("@/lib/calendar/macos");
  if (!(await macCalendarFor(userId))) return;
  const { getCalendarName } = await import("./settings");
  await deleteMacEvent(await getCalendarName(userId), uid).catch((err) => console.error(err));
}

export interface ApplicationDetails {
  notes: string | null;
  sourceUrl: string | null;
  salaryOffered: number | null;
  salaryTarget: number | null;
  deadline: string | null;
}

export async function updateApplicationDetails(userId: string, id: string, d: ApplicationDetails) {
  await db
    .update(applications)
    .set({ ...d, updatedAt: new Date() })
    .where(and(eq(applications.userId, userId), eq(applications.id, id)));
}

export async function deleteApplication(userId: string, id: string) {
  const [gone] = await db
    .delete(applications)
    .where(and(eq(applications.userId, userId), eq(applications.id, id)))
    .returning({ calendarUid: applications.calendarUid });
  if (gone?.calendarUid) await removeCalendarEvent(userId, gone.calendarUid);
}

/**
 * Imports applications from a tracking spreadsheet. A row that matches an existing
 * application (same company, same title, same type) is skipped, so re-importing is safe.
 */
export async function importApplications(userId: string, rows: AppRow[]) {
  let created = 0;
  let duplicates = 0;
  // Same key as the duplicate merge, so "Qonto SAS" finds the "Qonto" it was merged into.
  const known = new Map(
    (
      await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.userId, userId))
    ).map((c) => [companyKey(c.name), c.id]),
  );
  for (const r of rows) {
    const knownId = known.get(companyKey(r.company));
    const company = knownId
      ? { id: knownId }
      : (await upsertCompany(userId, { name: r.company, website: r.website || null, source: "import" })).company;
    known.set(companyKey(r.company), company.id);
    const [existing] = await db
      .select({ id: applications.id })
      .from(applications)
      .where(
        and(
          eq(applications.userId, userId),
          eq(applications.companyId, company.id),
          eq(applications.kind, r.kind),
          sql`lower(${applications.title}) = lower(${r.title})`,
        ),
      )
      .limit(1);
    // Same row again. A second offer at the same company is merged into its card below.
    if (existing) {
      duplicates++;
      continue;
    }
    await db.transaction(async (tx) => {
      const [app] = await tx
        .insert(applications)
        .values({
          userId,
          kind: r.kind,
          title: r.title,
          companyId: company.id,
          sourceUrl: r.sourceUrl || null,
          source: r.source || "import",
          status: r.status,
          notes: r.notes || null,
          appliedAt: r.appliedAt ?? (SENT.includes(r.status) && !r.dateUnreadable ? sql`now()` : null),
        })
        .returning({ id: applications.id });
      await tx.insert(applicationEvents).values({ userId, applicationId: app.id, toStatus: r.status });
    });
    created++;
  }
  await mergeDuplicateCompanies(userId);
  await mergeAllDuplicates(userId);
  return { created, duplicates };
}

/**
 * Moves applications sent NO_RESPONSE_DAYS ago with no news to "no_response", dated at that deadline
 * so the dashboard periods stay right. Cheap (one query), run when a pipeline page opens.
 * A reply later is just a new status: the user moves it, nothing is lost.
 */
export async function sweepNoResponse(userId: string, skipIds: string[] = []) {
  const moved = await db
    .update(applications)
    .set({ status: "no_response" })
    .where(
      and(
        eq(applications.userId, userId),
        eq(applications.status, "applied"),
        skipIds.length ? notInArray(applications.id, skipIds) : undefined,
        sql`${applications.appliedAt} < now() - make_interval(days => ${NO_RESPONSE_DAYS})`,
        // Only once: if the user moved it back to "applied", that choice stays.
        sql`not exists (select 1 from ${applicationEvents} e where e.application_id = ${applications.id} and e.to_status = 'no_response')`,
      ),
    )
    .returning({ id: applications.id, appliedAt: applications.appliedAt });
  if (moved.length > 0) {
    await db.insert(applicationEvents).values(
      moved.map((m) => ({
        userId,
        applicationId: m.id,
        fromStatus: "applied" as const,
        toStatus: "no_response" as const,
        occurredAt: new Date(m.appliedAt!.getTime() + NO_RESPONSE_DAYS * 864e5),
        note: `Aucune réponse ${NO_RESPONSE_DAYS} jours après l'envoi`,
      })),
    );
  }
  return moved.length;
}

/** Days without news before an application leaves the pipeline (it stays under Archives). */
export const RETENTION = { early: 60, late: 150 } as const;
// Reached past the first HR call: worth keeping longer (a strong match that may come back).
const LATE_STAGES = ["technical_interview", "final_interview", "team_matching", "offer", "accepted", "declined"];
const TALKED = ["screening", "interview", ...LATE_STAGES];

/**
 * Keeps Suivi about what is alive. Runs when Suivi opens (one query, cheap):
 * - offers found but never applied to, and closed applications that never got past a first call:
 *   archived after 2 months without news;
 * - closed after later rounds (or an offer declined): archived after 5 months.
 * Archived is not deleted: notes and history stay under Archives. When someone talked with you,
 * their contact keeps a "Piste" note: a lead for a later offer.
 */
export async function sweepRetention(userId: string) {
  const lastNews = sql`greatest(${applications.updatedAt}, coalesce((select max(e.occurred_at) from ${applicationEvents} e where e.application_id = ${applications.id}), ${applications.createdAt}))`;
  const reached = (list: string[]) =>
    sql`exists (select 1 from ${applicationEvents} e where e.application_id = ${applications.id} and e.to_status::text in (${sql.join(
      list.map((x) => sql`${x}`),
      sql`, `,
    )}))`;
  const archived = await db
    .update(applications)
    .set({ archivedAt: sql`now()` })
    .where(
      and(
        eq(applications.userId, userId),
        isNull(applications.archivedAt),
        sql`(
          (${applications.status} in ('discovered', 'saved') and ${lastNews} < now() - make_interval(days => ${RETENTION.early}::int))
          or (${applications.status} in ('rejected', 'withdrawn', 'no_response', 'declined') and ${lastNews} < now() - make_interval(days => case when ${reached(LATE_STAGES)} then ${RETENTION.late}::int else ${RETENTION.early}::int end))
        )`,
      ),
    )
    .returning({
      id: applications.id,
      contactId: applications.contactId,
      companyId: applications.companyId,
      title: applications.title,
    });
  if (archived.length === 0) return 0;
  // The people met along the way stay as leads.
  const talked = await db
    .select({ id: applicationEvents.applicationId })
    .from(applicationEvents)
    .where(
      and(
        inArray(
          applicationEvents.applicationId,
          archived.map((a) => a.id),
        ),
        sql`${applicationEvents.toStatus}::text in (${sql.join(
          TALKED.map((x) => sql`${x}`),
          sql`, `,
        )})`,
      ),
    );
  const talkedIds = new Set(talked.map((entry) => entry.id));
  const month = new Date().toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  for (const a of archived) {
    if (!a.contactId || !talkedIds.has(a.id)) continue;
    await db
      .update(contacts)
      .set({
        notes: sql`concat_ws(E'\n\n', nullif(${contacts.notes}, ''), ${`Piste : échange pour « ${a.title} » (${month}). À recontacter pour une prochaine offre.`}::text)`,
      })
      .where(
        and(
          eq(contacts.userId, userId),
          eq(contacts.id, a.contactId),
          sql`coalesce(${contacts.notes}, '') not like '%Piste :%'`,
        ),
      );
  }
  return archived.length;
}

/** Out of Suivi now, kept under Archives ("Pas pour moi" on an offer). */
export async function archiveApplication(userId: string, id: string) {
  await db
    .update(applications)
    .set({ archivedAt: new Date() })
    .where(and(eq(applications.userId, userId), eq(applications.id, id)));
}

/** Puts an archived application back in Suivi (it counts as news: the 2-month clock restarts). */
export async function unarchiveApplication(userId: string, id: string) {
  await db
    .update(applications)
    .set({ archivedAt: null, updatedAt: new Date() })
    .where(and(eq(applications.userId, userId), eq(applications.id, id), isNull(applications.mergedIntoId)));
}

export interface NextStep {
  /** "reply": they answered, come back later. "call": a call or interview. "no": closed. */
  kind: "reply" | "call" | "no";
  /** "2026-12-01" or "2026-12-01T14:30" (local time); empty for "no". */
  when: string;
  note: string;
}

export type CalendarSync = { where: "mac" | "ics" | "none"; error?: string };

const STEP_STATUS: Record<NextStep["kind"], Status> = { reply: "screening", call: "interview", no: "rejected" };

/**
 * Records an answer: the status (Réponse, Appel or Non), the date of the next step, and the same
 * event in the user's own calendar (the Mac's Calendar app when Robin runs on a Mac, otherwise an
 * .ics file to open). A "no" removes the event. The application keeps the event's id, so moving
 * the date moves the event instead of adding a second one.
 */
export async function recordNextStep(userId: string, id: string, step: NextStep): Promise<CalendarSync> {
  const t = await getT();
  const { parseWhen, eventTitle } = await import("@/lib/calendar/ics");
  const { macCalendarFor, putMacEvent, deleteMacEvent } = await import("@/lib/calendar/macos");
  const { getCalendarName } = await import("./settings");

  const [app] = await db
    .select({
      id: applications.id,
      status: applications.status,
      title: applications.title,
      calendarUid: applications.calendarUid,
      company: companies.name,
      contact: contacts.fullName,
      email: contacts.email,
    })
    .from(applications)
    .leftJoin(companies, eq(companies.id, applications.companyId))
    .leftJoin(contacts, eq(contacts.id, applications.contactId))
    .where(and(eq(applications.userId, userId), eq(applications.id, id)));
  if (!app) throw new Error(t("Candidature introuvable."));

  const when = step.kind === "no" ? null : parseWhen(step.when);
  if (step.kind !== "no" && step.when && !when) throw new Error("Date illisible.");

  const status = STEP_STATUS[step.kind];
  // An answer or a call never pushes back an application already in talks (interview, final
  // round, offer): only its date and note change. Same status: nothing to record either.
  const keep = step.kind !== "no" && (laneOfStatus(app.status) === "talks" || app.status === status);
  if (!keep) await setApplicationStatus(userId, id, status);

  let sync: CalendarSync = { where: "none" };
  let uid = app.calendarUid;
  const calendar = await getCalendarName(userId);
  if (await macCalendarFor(userId)) {
    try {
      if (when) {
        uid = await putMacEvent(
          calendar,
          {
            uid: `robin-${id}`,
            title: eventTitle(step.kind === "call" ? "call" : "reply", app.company ?? app.title, app.contact),
            start: when.start,
            allDay: when.allDay,
            durationMin: 30,
            notes: [app.title, step.note, app.email].filter(Boolean).join("\n"),
          },
          app.calendarUid,
        );
        sync = { where: "mac" };
      } else if (app.calendarUid) {
        await deleteMacEvent(calendar, app.calendarUid);
        uid = null;
      }
    } catch (err) {
      sync = { where: "ics", error: err instanceof Error ? err.message : String(err) };
    }
  } else if (when) sync = { where: "ics" };

  await db
    .update(applications)
    .set({
      nextStepAt: when?.start ?? null,
      nextStepNote: step.note.trim() || null,
      calendarUid: uid,
      updatedAt: new Date(),
    })
    .where(and(eq(applications.userId, userId), eq(applications.id, id)));
  return sync;
}

function laneOfStatus(s: Status) {
  return ["interview", "technical_interview", "final_interview", "team_matching", "offer", "accepted"].includes(s)
    ? "talks"
    : "other";
}

/** The event as an .ics file, for calendars Robin cannot write to directly. */
export async function applicationIcs(userId: string, id: string): Promise<{ name: string; ics: string } | null> {
  const { buildIcs, eventTitle } = await import("@/lib/calendar/ics");
  const [app] = await db
    .select({
      title: applications.title,
      status: applications.status,
      nextStepAt: applications.nextStepAt,
      nextStepNote: applications.nextStepNote,
      company: companies.name,
      contact: contacts.fullName,
    })
    .from(applications)
    .leftJoin(companies, eq(companies.id, applications.companyId))
    .leftJoin(contacts, eq(contacts.id, applications.contactId))
    .where(and(eq(applications.userId, userId), eq(applications.id, id)));
  if (!app?.nextStepAt) return null;
  const d = app.nextStepAt;
  const allDay = d.getHours() === 0 && d.getMinutes() === 0;
  const kind = laneOfStatus(app.status) === "talks" ? "call" : "reply";
  return {
    name: `robin-${(app.company ?? "suivi").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`,
    ics: buildIcs({
      uid: `robin-${id}@robin.local`,
      title: eventTitle(kind, app.company ?? app.title, app.contact),
      start: d,
      allDay,
      durationMin: 30,
      notes: [app.title, app.nextStepNote].filter(Boolean).join("\n"),
    }),
  };
}
