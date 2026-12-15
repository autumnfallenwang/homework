// Which person is each student profile (ADR 0018), on its card in Settings → Children. Parent-only via
// middleware/auth.ts.
//
//   GET    /api/family                 the people the portal gives homework as a child, for the picker
//   GET    /api/children/:id/member    who is this profile
//   PUT    /api/children/:id/member    { personId }: this person is the profile from now on
//   DELETE /api/children/:id/member    nobody is
//
// The family list needs homework's app secret. The portal decides who may be picked: only an active person it gives
// homework as a child.

import { type ChildMember, type FamilyChild, linkChildSchema } from "@homework/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db/index.js";
import * as q from "../db/queries.js";
import { log } from "../lib/logger.js";
import type { AuthVariables } from "../middleware/auth.js";
import type { Portal } from "../portal.js";
import { childOfEachPerson, linkChild, memberOfChild, unlinkChild } from "../services/members.js";

type Env = { Variables: AuthVariables };

const idSchema = z.string().uuid();

/** The portal's children for homework, or null when it couldn't be asked. */
async function familyChildren(portal: Portal) {
  try {
    return (await portal.family()).filter((p) => p.role === "child");
  } catch (err) {
    log.warn({ event: "family.unavailable", err }, "the portal's family list couldn't be read");
    return null;
  }
}

const FAMILY_UNAVAILABLE = {
  error: "The portal's family list can't be read right now. Try again in a minute.",
};

export function createFamilyApp(portal: Portal) {
  return new Hono<Env>().get("/", async (c) => {
    const people = await familyChildren(portal);
    if (!people) return c.json(FAMILY_UNAVAILABLE, 503);
    const childOf = await childOfEachPerson(db);
    const body: FamilyChild[] = people.map((p) => ({
      personId: p.id,
      name: p.name,
      active: p.active,
      childId: childOf.get(p.id) ?? null,
    }));
    return c.json(body);
  });
}

export function createMembersApp(portal: Portal) {
  return new Hono<Env>()
    .get("/:id/member", async (c) => {
      const id = c.req.param("id");
      if (!idSchema.safeParse(id).success || !(await q.getChild(db, id))) {
        return c.json({ error: "Not found" }, 404);
      }
      const body: ChildMember = { member: await memberOfChild(db, id) };
      return c.json(body);
    })
    .put("/:id/member", async (c) => {
      const id = c.req.param("id");
      if (!idSchema.safeParse(id).success || !(await q.getChild(db, id))) {
        return c.json({ error: "Not found" }, 404);
      }
      const parsed = linkChildSchema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) {
        return c.json({ error: "Validation failed", details: parsed.error.issues }, 400);
      }
      const people = await familyChildren(portal);
      if (!people) return c.json(FAMILY_UNAVAILABLE, 503);
      const person = people.find((p) => p.id === parsed.data.personId);
      if (!person) {
        return c.json({ error: "The portal doesn't give that person homework as a child." }, 409);
      }
      if (!person.active) {
        return c.json({ error: `${person.name} is paused in the portal.` }, 409);
      }
      await linkChild(db, id, person);
      const body: ChildMember = { member: await memberOfChild(db, id) };
      return c.json(body);
    })
    .delete("/:id/member", async (c) => {
      const id = c.req.param("id");
      if (!idSchema.safeParse(id).success || !(await unlinkChild(db, id))) {
        return c.json({ error: "Not found" }, 404);
      }
      return c.body(null, 204);
    });
}
