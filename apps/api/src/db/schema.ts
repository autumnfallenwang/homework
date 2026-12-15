import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Ported from the TeacherEase Parent Companion desktop app's SQLite schema
// (src-tauri/src/migrations.rs, v1–v7). Two intentional divergences from a
// strict 1:1 port, per project decision: UUID primary keys (not integer
// autoincrement) and `raw_payloads.payload` as jsonb (not a text blob).
// TeacherEase's own numeric ids (te_class_id, te_cgpid, te_assignment_id)
// stay integer — they're upstream identifiers, not our PKs.

export const children = pgTable(
  "children",
  {
    id: uuid().primaryKey().defaultRandom(),
    displayName: text().notNull(),
    portalType: text().notNull().default("teacherease"),
    baseUrl: text().notNull(),
    username: text().notNull(),
    // Plaintext per the locked M02 decision (LAN-only, single-user). App-level
    // encryption is deferred to a future milestone.
    portalPassword: text(),
    grade: text(),
    school: text(),
    homeworkUrl: text(),
    // Where this child's homework comes from (ADR 0006): 'page' = the scraped
    // class homework page, 'child' = the child's own entries (homework_items).
    homeworkSource: text().notNull().default("page"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("children_homework_source_valid", sql`${table.homeworkSource} IN ('page', 'child')`),
  ],
);

// Global key-value store (single-user; no per-user scope).
export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: text().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const fetchRuns = pgTable(
  "fetch_runs",
  {
    id: uuid().primaryKey().defaultRandom(),
    childId: uuid()
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    runAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // 'success' | 'failed' | 'parser_error' — enforced app-level via Zod (M04),
    // matching homecal's no-DB-enums convention.
    status: text().notNull(),
    durationMs: integer(),
    errorMessage: text(),
    source: text().notNull().default("teacherease"),
  },
  (table) => [
    index("fetch_runs_child_run_idx").on(table.childId, table.runAt),
    index("fetch_runs_child_source_run_idx").on(table.childId, table.source, table.runAt),
  ],
);

// 1:1 with fetch_runs — the PK is the FK. Stores the full serialized
// grades-overview + class-details blob (jsonb).
export const rawPayloads = pgTable("raw_payloads", {
  fetchRunId: uuid()
    .primaryKey()
    .references(() => fetchRuns.id, { onDelete: "cascade" }),
  payload: jsonb().notNull(),
});

export const classes = pgTable(
  "classes",
  {
    id: uuid().primaryKey().defaultRandom(),
    childId: uuid()
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    teClassId: integer().notNull(),
    teCgpid: integer().notNull(),
    name: text().notNull(),
    instructor: text(),
    gradingScale: text(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("classes_child_idx").on(table.childId),
    unique("classes_child_te_class_unique").on(table.childId, table.teClassId),
  ],
);

export const standards = pgTable(
  "standards",
  {
    id: uuid().primaryKey().defaultRandom(),
    fetchRunId: uuid()
      .notNull()
      .references(() => fetchRuns.id, { onDelete: "cascade" }),
    classId: uuid().references(() => classes.id, { onDelete: "set null" }),
    // Self-reference for the hierarchical standards tree.
    parentId: uuid().references((): AnyPgColumn => standards.id, { onDelete: "cascade" }),
    name: text().notNull(),
    scoreNumeric: doublePrecision(),
    scoreLetter: text(),
    isMeeting: boolean(),
  },
  (table) => [
    index("standards_fetch_run_idx").on(table.fetchRunId),
    index("standards_class_fetch_run_idx").on(table.classId, table.fetchRunId),
  ],
);

export const grades = pgTable(
  "grades",
  {
    id: uuid().primaryKey().defaultRandom(),
    fetchRunId: uuid()
      .notNull()
      .references(() => fetchRuns.id, { onDelete: "cascade" }),
    classId: uuid().references(() => classes.id, { onDelete: "set null" }),
    className: text().notNull(),
    currentGrade: text(),
    status: text(),
    needsAttention: boolean().notNull().default(false),
    targetsMeeting: integer(),
    targetsNotMeeting: integer(),
    targetsNotAssessed: integer(),
  },
  (table) => [index("grades_fetch_run_idx").on(table.fetchRunId)],
);

export const assignments = pgTable(
  "assignments",
  {
    id: uuid().primaryKey().defaultRandom(),
    fetchRunId: uuid()
      .notNull()
      .references(() => fetchRuns.id, { onDelete: "cascade" }),
    classId: uuid().references(() => classes.id, { onDelete: "set null" }),
    className: text().notNull(),
    assignmentName: text().notNull(),
    teAssignmentId: integer(),
    name: text(),
    score: text(),
    scoreNumeric: doublePrecision(),
    scoreLetter: text(),
    maxScore: text(),
    status: text(),
    dueDate: text(),
    weight: integer(),
    isMissing: boolean().notNull().default(false),
    feedback: text(),
  },
  (table) => [index("assignments_fetch_run_idx").on(table.fetchRunId)],
);

export const homework = pgTable(
  "homework",
  {
    id: uuid().primaryKey().defaultRandom(),
    childId: uuid()
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    hwDate: text().notNull(),
    subject: text().notNull(),
    content: text().notNull(),
    dueDate: text(),
    dueDateInferred: boolean().notNull().default(false),
    scrapedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("homework_child_date_idx").on(table.childId, table.hwDate),
    unique("homework_child_date_subject_unique").on(table.childId, table.hwDate, table.subject),
  ],
);

// ─── People (ADR 0018) ──────────────────────────────────────────────────────
// Everyone signs in to homeportal; the portal says who they are and whether
// they are a parent or a child here. This table keeps what homework itself
// needs about them: which student profile a child is (`child_id`), and a name
// for the history. Its row IDs are the ones the history columns point at, so
// the logins from before ADR 0018 kept theirs (linked by email on their first
// visit). A PERSON is not a PROFILE: the student profile stays `children`.

export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    // The portal's ID for this person. Null only on a login from before
    // ADR 0018 that hasn't been back since.
    personId: uuid().unique("users_person_id_unique"),
    // The portal's name, refreshed on each visit; kept for the history.
    name: text().notNull(),
    // Before ADR 0018 the sign-in, now only what links an old login to its
    // portal person. Null for everyone added since. Dropped in the cleanup.
    email: text().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    // The old login's role, which the email link must match. The portal's
    // answer decides on every request; this column is dropped in the cleanup.
    role: text().notNull().default("child"),
    // The student profile this person is, when the portal says child. A parent
    // sets it in Settings → Children. Deleting the profile unlinks them.
    childId: uuid().references(() => children.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One person per profile.
    unique("users_child_id_unique").on(table.childId),
  ],
);

// ─── Before ADR 0018 ────────────────────────────────────────────────────────
// Better Auth's tables and the invite links. Nothing reads them since homework
// moved to the portal; they stay one release so the old image can come back,
// and the cleanup release drops them.

export const sessions = pgTable("sessions", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text().notNull().unique(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  ipAddress: text(),
  userAgent: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const accounts = pgTable("accounts", {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: text().notNull(),
  providerId: text().notNull(),
  accessToken: text(),
  refreshToken: text(),
  accessTokenExpiresAt: timestamp({ withTimezone: true }),
  refreshTokenExpiresAt: timestamp({ withTimezone: true }),
  scope: text(),
  idToken: text(),
  // The password HASH lives here, not on `users`.
  password: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const verifications = pgTable("verifications", {
  id: uuid().primaryKey().defaultRandom(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

// One-time links a parent hands to a child: 'join' creates the child's login for
// `child_id`, 'reset' sets a new password on it. Only the SHA-256 of the
// token is stored (ADR 0004).
export const invites = pgTable(
  "invites",
  {
    id: uuid().primaryKey().defaultRandom(),
    childId: uuid()
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    purpose: text().notNull(), // 'join' | 'reset' — Zod-enforced
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    usedAt: timestamp({ withTimezone: true }),
    usedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("invites_child_idx").on(table.childId)],
);

// ─── Child-entered homework (ADR 0006) ──────────────────────────────────────

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

// The parent-owned class list a child picks from (plus a fixed "Other", which
// is not a row). A removed class that items still use is archived, not deleted.
export const childClasses = pgTable(
  "child_classes",
  {
    id: uuid().primaryKey().defaultRandom(),
    childId: uuid()
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("child_classes_child_name_unique").on(table.childId, sql`lower(${table.name})`),
  ],
);

// One thing to do, entered by the child. Several per class per day.
export const homeworkItems = pgTable(
  "homework_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    childId: uuid()
      .notNull()
      .references(() => children.id, { onDelete: "cascade" }),
    // NULL = Other.
    classId: uuid().references(() => childClasses.id, { onDelete: "set null" }),
    kind: text().notNull().default("homework"),
    title: text().notNull(),
    details: text(),
    // The day it was given: the child picks it (today by default), never after
    // today and never after the due day.
    assignedOn: date({ mode: "string" }).notNull(),
    dueOn: date({ mode: "string" }).notNull(),
    // The child's finished work (ADR 0008): a note and/or solution photos.
    // Either one makes the item done.
    solutionNote: text(),
    solutionSavedAt: timestamp({ withTimezone: true }),
    // The last Submit (ADR 0011): set = done. Editing afterwards keeps it.
    submittedAt: timestamp({ withTimezone: true }),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("homework_items_child_due_idx").on(table.childId, table.dueOn),
    check(
      "homework_items_kind_valid",
      sql`${table.kind} IN ('homework', 'test', 'project', 'other')`,
    ),
    check("homework_items_given_by_due", sql`${table.assignedOn} <= ${table.dueOn}`),
  ],
);

// Photos of an item, shrunk in the browser (JPEG ≤ 1600 px). Never read by lists.
// `kind`: the homework sheet or the child's solution. Removed after the item's
// first day = hidden from the child, kept for the parent's history (ADR 0008).
export const homeworkPhotos = pgTable(
  "homework_photos",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => homeworkItems.id, { onDelete: "cascade" }),
    kind: text().notNull().default("sheet"),
    contentType: text().notNull(),
    byteSize: integer().notNull(),
    bytes: bytea().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    index("homework_photos_item_idx").on(table.itemId),
    check("homework_photos_kind_valid", sql`${table.kind} IN ('sheet', 'solution')`),
  ],
);

// Every change a child makes after an item's first day (ADR 0008). Append-only;
// goes only with its item.
export const homeworkItemEvents = pgTable(
  "homework_item_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => homeworkItems.id, { onDelete: "cascade" }),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    actorId: uuid().references(() => users.id, { onDelete: "set null" }),
    section: text().notNull(),
    action: text().notNull(),
    // Field → [old, new] for `edited`.
    changes: jsonb().$type<Record<string, [string | null, string | null]>>().notNull().default({}),
    photoId: uuid().references(() => homeworkPhotos.id, { onDelete: "set null" }),
  },
  (table) => [
    index("homework_item_events_item_idx").on(table.itemId, table.at),
    check("homework_item_events_section_valid", sql`${table.section} IN ('homework', 'solution')`),
    check(
      "homework_item_events_action_valid",
      sql`${table.action} IN ('edited', 'photo_added', 'photo_removed', 'submitted')`,
    ),
  ],
);

// The model's grade of one Submit (ADR 0014, M13). Append-only: a new Submit or
// the parent's Grade again adds a row; the newest row for the item's current
// `submitted_at` is the grade. `failed` rows count the tries (3 at most).
export const homeworkGrades = pgTable(
  "homework_grades",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => homeworkItems.id, { onDelete: "cascade" }),
    // The Submit this grade is for (the item's submitted_at when it was graded).
    submittedAt: timestamp({ withTimezone: true }).notNull(),
    status: text().notNull(),
    // 0–100, only when graded.
    score: integer(),
    summary: text(),
    // Per question (prompt v4+ adds result + hint; older rows lack them).
    findings: jsonb()
      .$type<
        {
          photoId: string | null;
          photoLabel: string | null;
          question: string | null;
          result?: "wrong" | "partly" | "blank" | "unreadable" | null;
          problem: string;
          fix: string | null;
          hint?: string | null;
        }[]
      >()
      .notNull()
      .default([]),
    // Questions that are right (labels) — prompt v4+.
    correctQuestions: jsonb().$type<string[]>().notNull().default([]),
    // One short, encouraging line for the child (ADR 0017) — no score.
    childNote: text(),
    stuck: boolean().notNull().default(false),
    // For the child, about the photos only; with any status.
    retakeReason: text(),
    retakePhotoIds: jsonb().$type<string[]>().notNull().default([]),
    // The assignment title printed on the sheet (M14 matches on it).
    sheetTitle: text(),
    // The photos the model saw.
    photoIds: jsonb().$type<string[]>().notNull().default([]),
    model: text(),
    promptVersion: integer().notNull(),
    durationMs: integer(),
    usage: jsonb().$type<{ promptTokens: number; completionTokens: number }>(),
    error: text(),
    // The parent who pressed Grade again (null = the sweep).
    requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    // The alert email went out / the daily digest listed it.
    alertedAt: timestamp({ withTimezone: true }),
    reportedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("homework_grades_item_idx").on(table.itemId, table.createdAt),
    check(
      "homework_grades_status_valid",
      sql`${table.status} IN ('graded', 'retake', 'not_gradable', 'failed')`,
    ),
    check(
      "homework_grades_score_valid",
      sql`(${table.status} = 'graded') = (${table.score} IS NOT NULL) AND (${table.score} IS NULL OR ${table.score} BETWEEN 0 AND 100)`,
    ),
  ],
);

// An item linked to a TeacherEase assignment (M14): there is no shared key, so a
// small model proposes links after each fetch and the parent confirms the unsure
// ones. The teacher's score is read from the latest fetch by te_assignment_id.
export const homeworkItemAssignments = pgTable(
  "homework_item_assignments",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => homeworkItems.id, { onDelete: "cascade" }),
    teAssignmentId: integer().notNull(),
    // A snapshot of the teacher's names, so a link reads well without a fetch.
    className: text().notNull(),
    assignmentName: text().notNull(),
    dueDate: text(),
    confidence: text(),
    reason: text(),
    source: text().notNull(),
    state: text().notNull(),
    // The teacher's score the digest last mentioned (null = none yet).
    teacherReportedScore: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("homework_item_assignments_item_te_unique").on(table.itemId, table.teAssignmentId),
    check(
      "homework_item_assignments_confidence_valid",
      sql`${table.confidence} IS NULL OR ${table.confidence} IN ('high', 'medium', 'low')`,
    ),
    check("homework_item_assignments_source_valid", sql`${table.source} IN ('model', 'parent')`),
    check(
      "homework_item_assignments_state_valid",
      sql`${table.state} IN ('suggested', 'confirmed', 'rejected')`,
    ),
  ],
);

// One matcher run for an item (M14): the candidate set it saw, so the next fetch
// only asks again when the teacher's list changed.
export const homeworkMatchAttempts = pgTable(
  "homework_match_attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid()
      .notNull()
      .references(() => homeworkItems.id, { onDelete: "cascade" }),
    candidatesHash: text().notNull(),
    model: text(),
    error: text(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("homework_match_attempts_item_idx").on(table.itemId, table.at)],
);

// Relations — used by the Drizzle relational query builder in M04.

export const childrenRelations = relations(children, ({ many }) => ({
  fetchRuns: many(fetchRuns),
  classes: many(classes),
  homework: many(homework),
  people: many(users),
  invites: many(invites),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  child: one(children, { fields: [users.childId], references: [children.id] }),
  sessions: many(sessions),
  accounts: many(accounts),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const invitesRelations = relations(invites, ({ one }) => ({
  child: one(children, { fields: [invites.childId], references: [children.id] }),
}));

export const fetchRunsRelations = relations(fetchRuns, ({ one, many }) => ({
  child: one(children, { fields: [fetchRuns.childId], references: [children.id] }),
  rawPayload: one(rawPayloads, {
    fields: [fetchRuns.id],
    references: [rawPayloads.fetchRunId],
  }),
  grades: many(grades),
  assignments: many(assignments),
  standards: many(standards),
}));

export const rawPayloadsRelations = relations(rawPayloads, ({ one }) => ({
  fetchRun: one(fetchRuns, {
    fields: [rawPayloads.fetchRunId],
    references: [fetchRuns.id],
  }),
}));

export const classesRelations = relations(classes, ({ one, many }) => ({
  child: one(children, { fields: [classes.childId], references: [children.id] }),
  grades: many(grades),
  assignments: many(assignments),
  standards: many(standards),
}));

export const standardsRelations = relations(standards, ({ one, many }) => ({
  fetchRun: one(fetchRuns, { fields: [standards.fetchRunId], references: [fetchRuns.id] }),
  class: one(classes, { fields: [standards.classId], references: [classes.id] }),
  parent: one(standards, {
    fields: [standards.parentId],
    references: [standards.id],
    relationName: "standard_parent",
  }),
  children: many(standards, { relationName: "standard_parent" }),
}));

export const gradesRelations = relations(grades, ({ one }) => ({
  fetchRun: one(fetchRuns, { fields: [grades.fetchRunId], references: [fetchRuns.id] }),
  class: one(classes, { fields: [grades.classId], references: [classes.id] }),
}));

export const assignmentsRelations = relations(assignments, ({ one }) => ({
  fetchRun: one(fetchRuns, { fields: [assignments.fetchRunId], references: [fetchRuns.id] }),
  class: one(classes, { fields: [assignments.classId], references: [classes.id] }),
}));

export const homeworkRelations = relations(homework, ({ one }) => ({
  child: one(children, { fields: [homework.childId], references: [children.id] }),
}));
