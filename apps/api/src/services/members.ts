// People and their student profiles (ADR 0018). The portal says who is asking and whether they are a parent or a
// child here; this keeps one `users` row per person, for two things only:
//
//   - which student profile a child is (`child_id`), set by a parent in Settings → Children;
//   - a name for the history ("entered by …"), refreshed from the portal on each visit.
//
// The history columns point at these rows, so the logins from before ADR 0018 keep their rows: each is linked to its
// portal person on that person's first visit, by email and only when the role matches. The email link goes in the
// cleanup release, with the email column.

import type { FamilyMember, PortalPerson } from "@homeportal/client";
import type { Role } from "@homework/shared";
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { users } from "../db/schema.js";
import { log } from "../lib/logger.js";

/** The app database, or a transaction on it. */
type Db = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The portal's role as homework reads it: anything but parent is the least-privileged role. */
export function roleOf(person: { role: string | null }): Role {
  return person.role === "parent" ? "parent" : "child";
}

const row = { id: users.id, name: users.name, childId: users.childId };

/** Two first visits at once (a page asks several things) must not make two rows. */
async function lockPeople(tx: Db): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('homework.users'))`);
}

/**
 * This person's row: by portal ID; else, on a first visit, their login from before ADR 0018 (same email, same
 * role); else a new row. Their name is kept up to date with the portal's.
 */
export async function memberFor(
  db: Database,
  person: PortalPerson,
): Promise<{ id: string; childId: string | null }> {
  const [found] = await db.select(row).from(users).where(eq(users.personId, person.id));
  if (found) {
    if (found.name !== person.name) {
      await db
        .update(users)
        .set({ name: person.name, updatedAt: new Date() })
        .where(eq(users.id, found.id));
    }
    return { id: found.id, childId: found.childId };
  }

  return db.transaction(async (tx) => {
    await lockPeople(tx);
    const [again] = await tx.select(row).from(users).where(eq(users.personId, person.id));
    if (again) return { id: again.id, childId: again.childId };

    const role = roleOf(person);
    const [old] = await tx
      .update(users)
      .set({ personId: person.id, name: person.name, updatedAt: new Date() })
      .where(
        and(
          isNull(users.personId),
          eq(sql`lower(${users.email})`, person.email.trim().toLowerCase()),
          eq(users.role, role),
        ),
      )
      .returning({ id: users.id, childId: users.childId });
    if (old) {
      log.info(
        {
          event: "member.linked",
          user_id: old.id,
          person_id: person.id,
          role,
          child_id: old.childId,
        },
        "a login from before the portal linked to its person",
      );
      return old;
    }

    const [created] = await tx
      .insert(users)
      .values({ personId: person.id, name: person.name, role })
      .returning({ id: users.id, childId: users.childId });
    if (!created) throw new Error("users insert returned nothing");
    log.info(
      { event: "member.joined", user_id: created.id, person_id: person.id, role },
      "first visit",
    );
    return created;
  });
}

/** Who is this student profile, if anyone. `personId` is null for an old login whose person hasn't been back. */
export async function memberOfChild(
  db: Database,
  childId: string,
): Promise<{ personId: string | null; name: string } | null> {
  const [found] = await db
    .select({ personId: users.personId, name: users.name })
    .from(users)
    .where(eq(users.childId, childId));
  return found ?? null;
}

/** Which profile each person is, by portal ID, for the picker. */
export async function childOfEachPerson(db: Database): Promise<Map<string, string>> {
  const rows = await db
    .select({ personId: users.personId, childId: users.childId })
    .from(users)
    .where(sql`${users.personId} is not null and ${users.childId} is not null`);
  return new Map(rows.map((r) => [r.personId as string, r.childId as string]));
}

/**
 * `person` is this student profile from now on. Whoever was it before stops being it (an old login keeps its row,
 * so the history keeps its name), and so does any other profile this person was. The caller has checked with the
 * portal that `person` is an active child here.
 */
export async function linkChild(
  db: Database,
  childId: string,
  person: FamilyMember,
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockPeople(tx);
    await tx
      .update(users)
      .set({ childId: null, updatedAt: new Date() })
      .where(
        and(eq(users.childId, childId), or(isNull(users.personId), ne(users.personId, person.id))),
      );
    const [updated] = await tx
      .update(users)
      .set({ childId, name: person.name, updatedAt: new Date() })
      .where(eq(users.personId, person.id))
      .returning({ id: users.id });
    if (!updated) {
      await tx
        .insert(users)
        .values({ personId: person.id, name: person.name, role: "child", childId });
    }
  });
  log.info(
    { event: "member.child_linked", child_id: childId, person_id: person.id },
    "child linked",
  );
}

/** Nobody is this student profile any more. Their row stays, for the history. */
export async function unlinkChild(db: Database, childId: string): Promise<boolean> {
  const done = await db
    .update(users)
    .set({ childId: null, updatedAt: new Date() })
    .where(eq(users.childId, childId))
    .returning({ id: users.id });
  if (done.length > 0)
    log.info({ event: "member.child_unlinked", child_id: childId }, "child unlinked");
  return done.length > 0;
}
