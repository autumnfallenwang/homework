// People end to end on live Postgres (ADR 0018): the portal's answer (a stand-in, test/portal.ts), the `users` row
// behind it, the email link for a login from before the portal, and the parent's "who is this child" picker. Gated
// on DATABASE_URL like the other integration tests.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { closeDb, db } from "./db/index.js";
import { children, users } from "./db/schema.js";
import { seedSettings } from "./db/seed-settings.js";
import { type TestPortal, testPortal } from "./test/portal.js";

const url = process.env.DATABASE_URL;

let portal: TestPortal;
let app: ReturnType<typeof createApp>;

function as(who: { cookie: string }) {
  return (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        cookie: who.cookie,
        origin: "http://localhost:3000",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
}

async function addProfile(displayName = "Ivy", homeworkSource = "child") {
  const [row] = await db
    .insert(children)
    .values({
      displayName,
      baseUrl: "https://te.example.com",
      username: "te-login",
      homeworkSource,
    })
    .returning({ id: children.id });
  if (!row) throw new Error("no child");
  return row.id;
}

/** A row from before the portal (ADR 0004) whose person never came back: no person, only a name for the history. */
async function oldLogin(values: { name: string; childId?: string }) {
  const [row] = await db.insert(users).values(values).returning({ id: users.id });
  if (!row) throw new Error("no user");
  return row.id;
}

const rowsOf = (personId: string) => db.select().from(users).where(eq(users.personId, personId));

describe.skipIf(!url)("people through the portal (live DB)", () => {
  beforeEach(async () => {
    await db.delete(users);
    await db.delete(children);
    await seedSettings(db);
    portal = testPortal();
    app = createApp({ portal });
  });

  afterAll(async () => {
    await db.delete(users);
    await db.delete(children);
    await closeDb();
  });

  it("★ nobody signed in → the portal's 401 with its sign-in page; no access → its 403; /health is open", async () => {
    const nobody = await app.request("/api/children");
    expect(nobody.status).toBe(401);
    expect(await nobody.json()).toEqual({
      error: "signed_out",
      signInUrl: "http://portal.test/sign-in",
    });
    const outsider = await as(portal.noAccess())("GET", "/api/me");
    expect(outsider.status).toBe(403);
    expect(await outsider.json()).toEqual({ error: "no_access", portalUrl: "http://portal.test" });
    expect((await app.request("/health")).status).toBe(200);
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it("★ a parent's first visit makes their row; /api/me is the portal's name, email and role", async () => {
    const parent = portal.signedIn({ name: "Alex", email: "alex@example.com" });
    const me = await as(parent)("GET", "/api/me");
    expect(me.status).toBe(200);
    const [row] = await rowsOf(parent.id);
    expect(await me.json()).toEqual({
      user: { id: row?.id, name: "Alex", email: "alex@example.com", role: "parent" },
      child: null,
      portalUrl: "http://portal.test",
    });
    expect(row).toMatchObject({ name: "Alex", childId: null });
    expect((await as(parent)("GET", "/api/children")).status).toBe(200);
    // A second visit finds the same row.
    await as(parent)("GET", "/api/me");
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it("★ a child nobody has linked: /api/me says so; their area is 403 not_linked; parent routes 403", async () => {
    const child = portal.signedIn({ name: "Sam", role: "child" });
    const me = await as(child)("GET", "/api/me");
    expect(((await me.json()) as { child: unknown }).child).toBeNull();
    const area = await as(child)("GET", "/api/child/profile");
    expect(area.status).toBe(403);
    expect(await area.json()).toEqual({ error: "not_linked" });
    expect((await as(child)("GET", "/api/child/homework")).status).toBe(403);
    expect((await as(child)("GET", "/api/children")).status).toBe(403);
  });

  it("★ a row from before the portal no longer links by email (the cleanup): the person gets a new row", async () => {
    const profile = await addProfile("Sam");
    const old = await oldLogin({ name: "Sam (old)", childId: profile });
    const sam = portal.signedIn({ name: "Sam", email: "sam@example.com", role: "child" });
    const me = (await (await as(sam)("GET", "/api/me")).json()) as {
      user: { id: string };
      child: { id: string } | null;
    };
    expect(me.user.id).not.toBe(old);
    expect(me.child).toBeNull();
    const [kept] = await db.select().from(users).where(eq(users.id, old));
    expect(kept).toMatchObject({ personId: null, name: "Sam (old)", childId: profile });
  });

  it("several first requests at once make one row", async () => {
    const parent = portal.signedIn();
    const statuses = await Promise.all(
      Array.from({ length: 6 }, () =>
        Promise.resolve(as(parent)("GET", "/api/me")).then((r) => r.status),
      ),
    );
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200]);
    expect(await rowsOf(parent.id)).toHaveLength(1);
  });

  it("a name changed in the portal reaches the row on the next visit", async () => {
    const parent = portal.signedIn({ name: "Aaron" });
    await as(parent)("GET", "/api/me");
    portal.people.set(parent.id, { ...parent, name: "Dad" });
    await as(parent)("GET", "/api/me");
    expect((await rowsOf(parent.id))[0]?.name).toBe("Dad");
  });

  it("★ the picker lists only the portal's children, with the profile each one is", async () => {
    const parent = portal.signedIn({ name: "Aaron" });
    const ivy = portal.signedIn({ name: "Ivy", role: "child" });
    const paused = portal.signedIn({ name: "Sam", role: "child", active: false });
    const profile = await addProfile("Ivy");
    const linked = await as(parent)("PUT", `/api/children/${profile}/member`, { personId: ivy.id });
    expect(linked.status).toBe(200);

    const res = await as(parent)("GET", "/api/family");
    expect(res.status).toBe(200);
    const listed = (await res.json()) as Array<{ personId: string }>;
    expect(listed).toEqual(
      expect.arrayContaining([
        { personId: ivy.id, name: "Ivy", active: true, childId: profile },
        { personId: paused.id, name: "Sam", active: false, childId: null },
      ]),
    );
    expect(listed.map((p) => p.personId)).not.toContain(parent.id);
  });

  it("★ a parent links a child, who then reaches their area; the old login keeps its row for the history", async () => {
    const parent = portal.signedIn();
    const profile = await addProfile("Sam");
    const oldSam = await oldLogin({ name: "Sam", childId: profile });
    const sam = portal.signedIn({ name: "Sam", email: "sam@example.com", role: "child" });
    // Before the link: their own row, no profile.
    expect((await as(sam)("GET", "/api/child/profile")).status).toBe(403);

    expect(await (await as(parent)("GET", `/api/children/${profile}/member`)).json()).toEqual({
      member: { personId: null, name: "Sam" },
    });
    const linked = await as(parent)("PUT", `/api/children/${profile}/member`, { personId: sam.id });
    expect(linked.status).toBe(200);
    expect(await linked.json()).toEqual({ member: { personId: sam.id, name: "Sam" } });

    expect((await as(sam)("GET", "/api/child/profile")).status).toBe(200);
    const [old] = await db.select().from(users).where(eq(users.id, oldSam));
    expect(old).toMatchObject({ childId: null, personId: null, name: "Sam" });
  });

  it("★ only an active child of the portal can be picked; the family list down is a 503", async () => {
    const parent = portal.signedIn();
    const other = portal.signedIn({ role: "parent" });
    const paused = portal.signedIn({ name: "Sam", role: "child", active: false });
    const profile = await addProfile();
    const pick = (personId: string) =>
      as(parent)("PUT", `/api/children/${profile}/member`, { personId });

    expect((await pick(other.id)).status).toBe(409);
    expect((await pick(paused.id)).status).toBe(409);
    expect((await pick("00000000-0000-4000-8000-000000000999")).status).toBe(409);
    expect((await pick("x")).status).toBe(400);
    const child = portal.signedIn({ role: "child" });
    portal.family.fail = true;
    expect((await pick(child.id)).status).toBe(503);
    expect((await as(parent)("GET", "/api/family")).status).toBe(503);
    expect(await db.select().from(users).where(eq(users.childId, profile))).toHaveLength(0);
  });

  it("★ picking a child for another profile moves them; unlinking ends their area; deleting a profile unlinks", async () => {
    const parent = portal.signedIn();
    const child = portal.signedIn({ role: "child" });
    const first = await addProfile("Ivy");
    const second = await addProfile("Sam");
    await as(parent)("PUT", `/api/children/${first}/member`, { personId: child.id });
    await as(parent)("PUT", `/api/children/${second}/member`, { personId: child.id });
    const firstNow = await as(parent)("GET", `/api/children/${first}/member`);
    expect(await firstNow.json()).toEqual({ member: null });
    const me = (await (await as(child)("GET", "/api/me")).json()) as { child: { id: string } };
    expect(me.child.id).toBe(second);

    expect((await as(parent)("DELETE", `/api/children/${second}/member`)).status).toBe(204);
    expect((await as(parent)("DELETE", `/api/children/${second}/member`)).status).toBe(404);
    expect((await as(child)("GET", "/api/child/profile")).status).toBe(403);

    await as(parent)("PUT", `/api/children/${first}/member`, { personId: child.id });
    expect((await as(parent)("DELETE", `/api/children/${first}`)).status).toBe(204);
    const [row] = await rowsOf(child.id);
    expect(row?.childId).toBeNull();
  });

  it("★ a person the portal now calls a parent is a parent, whatever their row says", async () => {
    const profile = await addProfile();
    const once = portal.signedIn({ name: "Ivy", role: "child" });
    const parent = portal.signedIn();
    await as(parent)("PUT", `/api/children/${profile}/member`, { personId: once.id });
    portal.people.set(once.id, { ...once, role: "parent" });
    const me = await (await as(once)("GET", "/api/me")).json();
    expect(me).toMatchObject({ user: { role: "parent" }, child: null });
    expect((await as(once)("GET", "/api/child/profile")).status).toBe(403);
    expect((await as(once)("GET", "/api/children")).status).toBe(200);
  });

  it("a child can't see the family list or change who a profile is", async () => {
    const child = portal.signedIn({ role: "child" });
    const profile = await addProfile();
    const tryIt = as(child);
    expect((await tryIt("GET", "/api/family")).status).toBe(403);
    expect(
      (await tryIt("PUT", `/api/children/${profile}/member`, { personId: child.id })).status,
    ).toBe(403);
    expect((await tryIt("DELETE", `/api/children/${profile}/member`)).status).toBe(403);
  });
});
