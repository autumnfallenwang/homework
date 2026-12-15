// Who is signed in (ADR 0004, ADR 0018). `GET /api/me` answers both roles, and a child no parent has linked yet; the
// web uses it to route a parent to the app and a child to /child. Name, email and role are the portal's. `GET
// /api/child/profile` is what a child may read about their own profile — never its data sources.

import type { ChildProfile, Me } from "@homework/shared";
import { Hono } from "hono";
import { db } from "../db/index.js";
import * as q from "../db/queries.js";
import type { AuthVariables } from "../middleware/auth.js";

export function createMeApp(portalUrl: string) {
  return new Hono<{ Variables: AuthVariables }>().get("/", async (c) => {
    const user = c.get("user");
    const child = user.childId ? await q.getChild(db, user.childId) : null;
    const body: Me = {
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      // A parent's row may still carry a link from when the portal called them a child: it means nothing now.
      child:
        user.role === "child" && child ? { id: child.id, displayName: child.displayName } : null,
      portalUrl,
    };
    return c.json(body);
  });
}

export const childAreaApp = new Hono<{ Variables: AuthVariables }>();

childAreaApp.get("/profile", async (c) => {
  const { childId } = c.get("user");
  const child = childId ? await q.getChild(db, childId) : null;
  if (!child) return c.json({ error: "Not found" }, 404);
  const body: ChildProfile = {
    displayName: child.displayName,
    grade: child.grade,
    school: child.school,
    homeworkEntry: child.homeworkSource === "child",
  };
  return c.json(body);
});
