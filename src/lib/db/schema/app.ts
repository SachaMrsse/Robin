// Robin domain tables. Every row belongs to one user (user_id), which keeps
// the schema multi-user ready. Authorization is enforced in the server layer.
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const owner = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const applicationStatus = pgEnum("application_status", [
  "discovered",
  "saved",
  "to_apply",
  "preparing",
  "applied",
  "screening",
  "interview",
  "technical_interview",
  "final_interview",
  "team_matching",
  "offer",
  "accepted",
  "declined",
  "rejected",
  "withdrawn",
  "no_response",
]);

// "job" = applied to a published offer; "spontaneous" = unsolicited outreach.
export const applicationKind = pgEnum("application_kind", ["job", "spontaneous"]);

export const integrationStatus = pgEnum("integration_status", [
  "not_configured",
  "connected",
  "connection_error",
  "invalid_credentials",
  "requires_authorization",
]);

export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  headline: text("headline"),
  summary: text("summary"),
  // Detailed background (experiences, projects, education) in plain text/markdown.
  // The AI reads this instead of the full CV text, which keeps prompts small.
  background: text("background"),
  location: text("location"),
  // Places where the user wants to work (several allowed).
  targetLocations: text("target_locations")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  phone: text("phone"),
  // How to reach that number: "mobile" (calls/SMS) or "whatsapp".
  phoneKind: text("phone_kind").notNull().default("mobile"),
  professionalEmail: text("professional_email"),
  linkedinUrl: text("linkedin_url"),
  websiteUrl: text("website_url"),
  targetRoles: text("target_roles")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  targetSectors: text("target_sectors")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  // What the user is looking for, written at the end of every email. `availability` is the
  // sentence built from the parts below (kept as text so old profiles keep working).
  availability: text("availability"),
  searchType: text("search_type"),
  searchDetail: text("search_detail"),
  searchStart: text("search_start"), // "YYYY-MM"
  searchDuration: text("search_duration"),
  // Which ways to be reached go in the email signature: phone, email, linkedin, website.
  signatureFields: text("signature_fields")
    .array()
    .notNull()
    .default(sql`'{phone,linkedin}'::text[]`),
  skills: text("skills")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  languages: text("languages")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  ...timestamps,
});

// Uploaded CVs. The file lives on disk (STORAGE_DIR), never in git or the DB;
// the extracted text feeds the AI. The original is never modified.
export const resumes = pgTable(
  "resumes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    label: text("label").notNull(),
    fileName: text("file_name").notNull(),
    storagePath: text("storage_path").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    extractedText: text("extracted_text"),
    isDefault: boolean("is_default").notNull().default(false),
    // "cv", or "attachment": another document joined to every outreach email (a recommendation letter).
    kind: text("kind").notNull().default("cv"),
    ...timestamps,
  },
  (t) => [index("resumes_user_idx").on(t.userId)],
);

export const userSettings = pgTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  locale: text("locale").notNull().default("fr"),
  // Dashboard widget ids the user chose to hide.
  hiddenWidgets: text("hidden_widgets")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  preferences: jsonb("preferences")
    .notNull()
    .default(sql`'{}'::jsonb`),
  ...timestamps,
});

// One row per user and provider. Secrets are AES-256-GCM encrypted; only the
// last 4 characters are kept in clear for display.
export const integrationCredentials = pgTable(
  "integration_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    provider: text("provider").notNull(),
    encryptedSecret: text("encrypted_secret"),
    secretHint: text("secret_hint"),
    config: jsonb("config")
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: integrationStatus("status").notNull().default("not_configured"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastError: text("last_error"),
    ...timestamps,
  },
  (t) => [uniqueIndex("integration_credentials_user_provider_idx").on(t.userId, t.provider)],
);

export const companies = pgTable(
  "companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    name: text("name").notNull(),
    // Normalized domain (e.g. "mistral.ai") used to prevent duplicates.
    domain: text("domain"),
    website: text("website"),
    description: text("description"),
    sector: text("sector"),
    sizeRange: text("size_range"),
    location: text("location"),
    country: text("country"),
    // Spontaneous targeting: emergente | reconnue | tres_connue | tech_labs (see lib/outreach/tiers.ts).
    tier: text("tier"),
    // The track this company is a target for (GTM, VC, Finance...), priority A/B/C and a 0-100 score.
    target: text("target"),
    priority: text("priority"),
    score: integer("score"),
    careersUrl: text("careers_url"),
    // Address format of the company, e.g. "{first}.{last}" (from Hunter or a known address).
    emailPattern: text("email_pattern"),
    // What the company does and why it matters, extracted from its site (Exa).
    intel: text("intel"),
    intelUpdatedAt: timestamp("intel_updated_at", { withTimezone: true }),
    notes: text("notes"),
    // exa, import, manual...
    source: text("source"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    isFavorite: boolean("is_favorite").notNull().default(false),
    // "Cœur": a company worth a paid Hunter lookup (the monthly quota is small).
    isCore: boolean("is_core").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("companies_user_domain_idx")
      .on(t.userId, t.domain)
      .where(sql`${t.domain} is not null`),
    index("companies_user_name_idx").on(t.userId, t.name),
    index("companies_user_tier_idx").on(t.userId, t.tier),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    title: text("title"),
    linkedinUrl: text("linkedin_url"),
    email: text("email"),
    phone: text("phone"),
    // "mobile" (calls/SMS) or "whatsapp": decides which link the app shows.
    phoneKind: text("phone_kind").notNull().default("mobile"),
    // unknown = still to find, provided = given by the user (import), found = seen on public
    // pages (e.g. Hunter sources), guessed = pattern-based, verified = confirmed by a check,
    // invalid = the check failed. A guessed or found email is never shown as verified.
    emailStatus: text("email_status").notNull().default("unknown"),
    source: text("source"),
    // Provider confidence score (0-100) and the public pages the address was seen on.
    confidence: integer("confidence"),
    department: text("department"),
    sources: jsonb("sources"),
    notes: text("notes"),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    isDemo: boolean("is_demo").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("contacts_user_company_idx").on(t.userId, t.companyId),
    uniqueIndex("contacts_user_email_idx")
      .on(t.userId, sql`lower(${t.email})`)
      .where(sql`${t.email} is not null`),
  ],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    kind: applicationKind("kind").notNull().default("job"),
    title: text("title").notNull(),
    status: applicationStatus("status").notNull().default("discovered"),
    source: text("source"),
    sourceUrl: text("source_url"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    notes: text("notes"),
    // Monthly gross pay in euros: what was offered, and what to aim for in the negotiation.
    salaryOffered: integer("salary_offered"),
    salaryTarget: integer("salary_target"),
    // Last day to apply, when the offer gives one.
    deadline: date("deadline", { mode: "string" }),
    // The next thing that happens ("they answer in December", "call on the 12th"), mirrored in the
    // user's own calendar app. calendarUid is the event's id there, to update it instead of adding a twin.
    nextStepAt: timestamp("next_step_at", { withTimezone: true }),
    nextStepNote: text("next_step_note"),
    calendarUid: text("calendar_uid"),
    // Offers Robin found: how well they fit the profile (0-100), filled by the job finder.
    matchScore: integer("match_score"),
    // Out of the pipeline (old, closed, or merged into another application of the same company).
    // Never deleted: the notes and history stay readable under "Archives".
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    // A duplicate at the same company: it lives on inside this application (its notes list it).
    mergedIntoId: uuid("merged_into_id"),
    isDemo: boolean("is_demo").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("applications_user_status_idx").on(t.userId, t.status),
    index("applications_user_applied_idx").on(t.userId, t.appliedAt),
  ],
);

// Append-only history of status changes. Powers the Sankey diagram: it shows
// every stage an application went through, not only its current status.
export const applicationEvents = pgTable(
  "application_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    fromStatus: applicationStatus("from_status"),
    toStatus: applicationStatus("to_status").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note"),
  },
  (t) => [index("application_events_app_idx").on(t.applicationId, t.occurredAt)],
);

// Audit trail of what agents were asked to do and what happened.
export const agentRuns = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    action: text("action").notNull(),
    agentId: text("agent_id").notNull(),
    status: text("status").notNull().default("pending"),
    input: jsonb("input"),
    output: jsonb("output"),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("agent_runs_user_idx").on(t.userId, t.startedAt),
    // One background batch at a time per user: a second start is refused by the database itself.
    uniqueIndex("agent_runs_one_batch_idx")
      .on(t.userId)
      .where(sql`${t.agentId} = 'carin-batch' and ${t.status} = 'running'`),
  ],
);

// Personalized outreach emails. "draft" lives only in Robin; "in_mailbox"
// means it was saved to the user's Drafts folder. Robin never sends.
export const emailDrafts = pgTable(
  "email_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: owner(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    applicationId: uuid("application_id").references(() => applications.id, { onDelete: "set null" }),
    resumeId: uuid("resume_id").references(() => resumes.id, { onDelete: "set null" }),
    toEmail: text("to_email"),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    language: text("language").notNull().default("fr"),
    status: text("status").notNull().default("draft"),
    generatedBy: text("generated_by"),
    mailboxFolder: text("mailbox_folder"),
    savedToMailboxAt: timestamp("saved_to_mailbox_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    // Status "scheduled": Robin sends it itself at this time (best slot for the company).
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    // Why the last automatic send failed (the draft goes back to "draft").
    lastError: text("last_error"),
    // "first": the application email. "followup": the one reminder, sent in the same thread.
    kind: text("kind").notNull().default("first"),
    ...timestamps,
  },
  (t) => [index("email_drafts_user_company_idx").on(t.userId, t.companyId)],
);
