import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Locale } from "@/lib/i18n/core";
import type { Status } from "@/lib/stats/funnel";

// Demo data is flagged with is_demo = true everywhere, shown with a banner in
// the UI, and removable in one click. Company names are fictional.

const COMPANIES = [
  ["Nordlys AI", "nordlys-ai.example", "IA", "11-50", "Paris"],
  ["Datavera", "datavera.example", "Data", "51-200", "Lyon"],
  ["Kestrel Robotics", "kestrel.example", "Robotique", "11-50", "Berlin"],
  ["Lumen Health", "lumen-health.example", "Santé", "201-500", "Paris"],
  ["Orbitale", "orbitale.example", "Spatial", "51-200", "Toulouse"],
  ["Cobalt Finance", "cobalt.example", "Fintech", "501-1000", "Londres"],
  ["Sylva Climate", "sylva.example", "Climat", "11-50", "Amsterdam"],
  ["Mosaic Labs", "mosaic.example", "IA", "1-10", "Paris"],
] as const;

// Spontaneous targets: one row per company, with a tier and a fictional decision-maker.
// Addresses use the reserved .example domain: they can never reach a real person.
const TARGETS = [
  ["Pollen Studio", "pollen.example", "emergente", "A", "France", "Inès Robert", "Cofondatrice et CEO", "found"],
  ["Halcyon Data", "halcyon.example", "emergente", "A", "France", "Hugo Lefèvre", "Talent Acquisition", "verified"],
  ["Tidewater", "tidewater.example", "emergente", "B", "Pays-Bas", "Sanne de Vries", "Head of People", "guessed"],
  [
    "Quartz Analytics",
    "quartz.example",
    "reconnue",
    "A",
    "France",
    "Chloé Bernard",
    "Responsable recrutement",
    "found",
  ],
  ["Arbor Capital", "arbor.example", "reconnue", "B", "Royaume-Uni", "James Whitfield", "Talent Partner", null],
  ["Fennec Mobility", "fennec.example", "reconnue", "C", "France", null, null, null],
  ["Atlas Group", "atlas-group.example", "tres_connue", "B", "France", "Marc Dubois", "DRH", "guessed"],
  ["Helios Energy", "helios.example", "tres_connue", "C", "Allemagne", null, null, null],
  [
    "Vector AI Lab",
    "vector-lab.example",
    "tech_labs",
    "A",
    "France",
    "Yasmine Haddad",
    "Research Recruiter",
    "verified",
  ],
  ["Prism Robotics", "prism.example", "tech_labs", "B", "Suisse", "Lukas Meier", "Technical Recruiter", "found"],
  ["Nimbus Cloud", "nimbus.example", "tech_labs", "B", "France", null, null, null],
  ["Ember Bio", "ember.example", "emergente", "B", "France", "Léa Garnier", "Office & People Manager", "found"],
] as const;

const TITLES = [
  "Stage Data Scientist",
  "Stage Data Analyst",
  "Stage ML Engineer",
  "Stage AI Engineer",
  "Alternance Data",
];

// The same demo in English: data words only (names stay as they are).
const EN: Record<string, string> = {
  IA: "AI",
  Robotique: "Robotics",
  Santé: "Health",
  Spatial: "Space",
  Climat: "Climate",
  Londres: "London",
  "Pays-Bas": "Netherlands",
  "Royaume-Uni": "United Kingdom",
  Allemagne: "Germany",
  Suisse: "Switzerland",
  "Cofondatrice et CEO": "Co-founder & CEO",
  "Responsable recrutement": "Recruiting Lead",
  DRH: "HR Director",
  "Stage Data Scientist": "Data Scientist Intern",
  "Stage Data Analyst": "Data Analyst Intern",
  "Stage ML Engineer": "ML Engineer Intern",
  "Stage AI Engineer": "AI Engineer Intern",
  "Alternance Data": "Data Apprentice",
  Démo: "Demo",
};

const OPEN: Status[] = ["applied", "interview", "technical_interview", "final_interview"];

// Small deterministic PRNG so the demo looks the same on every machine.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function demoPath(r: () => number): Status[] {
  const x = r();
  if (x < 0.06) return ["saved"];
  if (x < 0.12) return ["applied"];
  if (x < 0.55) return ["applied", "no_response"];
  if (x < 0.75) return ["applied", "rejected"];
  if (x < 0.78) return ["applied", "withdrawn"];
  const y = r();
  if (y < 0.3) return ["applied", "interview", "rejected"];
  if (y < 0.4) return ["applied", "interview"];
  if (y < 0.55) return ["applied", "interview", "technical_interview", "rejected"];
  if (y < 0.65) return ["applied", "interview", "technical_interview", "final_interview", "rejected"];
  if (y < 0.85) return ["applied", "interview", "technical_interview", "final_interview", "offer", "accepted"];
  return ["applied", "interview", "final_interview", "offer", "declined"];
}

export async function seedDemoData(userId: string, locale: Locale = "fr") {
  // One transaction: a failure leaves nothing behind, and a lock per user
  // serializes concurrent clicks instead of creating duplicates.
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"demo:" + userId}))`);
    await clearDemoData(userId, tx);
    await insertDemo(userId, tx, locale === "en" ? (x: string) => EN[x] ?? x : (x: string) => x);
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function insertDemo(userId: string, db: Tx, l: (fr: string) => string) {
  const r = rng(42);
  const companyRows = await db
    .insert(schema.companies)
    .values(
      COMPANIES.map(([name, domain, sector, sizeRange, location]) => ({
        userId,
        name,
        domain,
        website: `https://${domain}`,
        sector: l(sector),
        sizeRange,
        location: l(location),
        isDemo: true,
      })),
    )
    .returning({ id: schema.companies.id });

  // Followed targets for Spontanées, some with a decision-maker already found.
  const targets = await db
    .insert(schema.companies)
    .values(
      TARGETS.map(([name, domain, tier, priority, country]) => ({
        userId,
        name,
        domain,
        website: `https://${domain}`,
        tier,
        priority,
        country: l(country),
        location: l(country),
        isFavorite: true,
        source: l("Démo"),
        isDemo: true,
      })),
    )
    .returning({ id: schema.companies.id });
  const people = TARGETS.flatMap(([, domain, , , , fullName, title, emailStatus], i) => {
    if (!fullName) return [];
    const [first, ...last] = fullName.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(" ");
    return [
      {
        userId,
        companyId: targets[i].id,
        fullName,
        title: title && l(title),
        email: emailStatus ? `${first}.${last.join("-")}@${domain}` : null,
        emailStatus: emailStatus ?? "unknown",
        source: l("Démo"),
        isDemo: true,
      },
    ];
  });
  if (people.length) await db.insert(schema.contacts).values(people);

  // A few targets already written to: one waiting, one in talks, one draft ready.
  const sentTo: [number, Status[], number][] = [
    [3, ["preparing", "applied"], 9],
    [8, ["preparing", "applied", "screening", "interview"], 21],
    [1, ["preparing"], 1],
  ];
  for (const [i, path, daysAgo] of sentTo) {
    const start = new Date(Date.now() - daysAgo * 86_400_000);
    const [app] = await db
      .insert(schema.applications)
      .values({
        userId,
        companyId: targets[i].id,
        kind: "spontaneous",
        title: `Candidature spontanée, ${TARGETS[i][0]}`,
        status: path[path.length - 1],
        source: l("Démo"),
        appliedAt: path.includes("applied") ? start : null,
        isDemo: true,
        createdAt: start,
      })
      .returning({ id: schema.applications.id });
    await db.insert(schema.applicationEvents).values(
      path.map((status, step) => ({
        userId,
        applicationId: app.id,
        fromStatus: step === 0 ? null : path[step - 1],
        toStatus: status,
        occurredAt: new Date(start.getTime() + step * 4 * 86_400_000),
      })),
    );
  }

  for (let i = 0; i < 64; i++) {
    const daysAgo = Math.floor(r() * 150);
    let path = demoPath(r);
    // Recent applications are usually still open: stop them at an in-progress step.
    const open = path.filter((st) => OPEN.includes(st));
    if (daysAgo < 28 && open.length && r() < 0.8) {
      path = path.slice(0, path.indexOf(open[Math.floor(r() * open.length)]) + 1);
    }
    const start = new Date(Date.now() - daysAgo * 86_400_000);
    const sent = path[0] === "applied";
    const [created] = await db
      .insert(schema.applications)
      .values({
        userId,
        companyId: companyRows[Math.floor(r() * companyRows.length)].id,
        kind: r() < 0.35 ? "spontaneous" : "job",
        title: l(TITLES[Math.floor(r() * TITLES.length)]),
        status: path[path.length - 1],
        source: l("Démo"),
        appliedAt: sent ? start : null,
        isDemo: true,
        createdAt: start,
      })
      .returning({ id: schema.applications.id });

    await db.insert(schema.applicationEvents).values(
      path.map((status, step) => ({
        userId,
        applicationId: created.id,
        fromStatus: step === 0 ? null : path[step - 1],
        toStatus: status,
        occurredAt: new Date(start.getTime() + step * 6 * 86_400_000),
      })),
    );
  }
}

export async function clearDemoData(userId: string, tx: Tx | typeof db = db) {
  // Events cascade from applications.
  await tx
    .delete(schema.applications)
    .where(and(eq(schema.applications.userId, userId), eq(schema.applications.isDemo, true)));
  await tx.delete(schema.contacts).where(and(eq(schema.contacts.userId, userId), eq(schema.contacts.isDemo, true)));
  await tx.delete(schema.companies).where(and(eq(schema.companies.userId, userId), eq(schema.companies.isDemo, true)));
}

export async function hasDemoData(userId: string) {
  const rows = await db
    .select({ id: schema.applications.id })
    .from(schema.applications)
    .where(and(eq(schema.applications.userId, userId), eq(schema.applications.isDemo, true)))
    .limit(1);
  return rows.length > 0;
}
