// Who may call what (ADR 0004, ADR 0018). Everyone signs in to homeportal; the portal says who is asking and whether
// they are a parent or a child here. The API is the enforcement point — the web's role routing is convenience, never
// security.
//
//   open          /health
//   either role   /api/me          a child not linked to a profile yet too, so the web can say so
//   child only    /api/child/*     the child is always the profile linked to them, never one from the request
//   parent only   every other /api/* route

import type { PortalEnv } from "@homeportal/client";
import type { Role } from "@homework/shared";
import type { MiddlewareHandler } from "hono";
import { db } from "../db/index.js";
import { log, withLogContext } from "../lib/logger.js";
import type { Portal } from "../portal.js";
import { memberFor, roleOf } from "../services/members.js";

export interface SessionUser {
  /** This person's `users` row: what the history columns point at. */
  id: string;
  /** The portal's ID for them. */
  personId: string;
  name: string;
  email: string;
  role: Role;
  /** The student profile a child is, once a parent has linked them. */
  childId: string | null;
}

/** Hono variables set once a request is authorised. */
export type AuthVariables = { user: SessionUser };
type Env = { Variables: AuthVariables };

/** Who is asking, from the portal, and their row here. The portal's refusals pass through as it gives them. */
export function portalSession(portal: Portal): MiddlewareHandler<Env> {
  type Both = { Variables: AuthVariables & PortalEnv["Variables"] };
  const check = portal.check as unknown as MiddlewareHandler<Both>;
  const handler: MiddlewareHandler<Both> = (c, next) =>
    check(c, async () => {
      const person = c.get("person");
      const member = await memberFor(db, person);
      c.set("user", {
        id: member.id,
        personId: person.id,
        name: person.name,
        email: person.email,
        role: roleOf(person),
        childId: member.childId,
      });
      await next();
    });
  return handler as unknown as MiddlewareHandler<Env>;
}

/** Resolves request headers to a signed-in user without the portal or a database — for route tests. */
export type ResolveSession = (headers: Headers) => Promise<SessionUser | null>;

/** A stand-in for `portalSession`: nobody is the portal's "signed out". */
export function sessionFrom(resolve: ResolveSession): MiddlewareHandler<Env> {
  return async (c, next) => {
    const user = await resolve(c.req.raw.headers);
    if (!user) return c.json({ error: "signed_out", signInUrl: "http://portal.test/sign-in" }, 401);
    c.set("user", user);
    return next();
  };
}

export function requiredRole(path: string): Role | "any" {
  if (path === "/api/me") return "any";
  if (path.startsWith("/api/child/")) return "child";
  return "parent";
}

/** After `portalSession`: the role each path needs, and a child linked to a profile for the child's routes. */
export const authorize: MiddlewareHandler<Env> = async (c, next) => {
  const path = c.req.path;
  const user = c.get("user");
  const need = requiredRole(path);
  if (need !== "any" && user.role !== need) {
    log.warn(
      { event: "auth.forbidden", user_id: user.id, role: user.role, path },
      "role not allowed here",
    );
    return c.json({ error: "Forbidden" }, 403);
  }
  if (need === "child" && !user.childId) {
    log.warn({ event: "auth.not_linked", user_id: user.id, path }, "child not linked to a profile");
    return c.json({ error: "not_linked" }, 403);
  }
  // Every line this request logs says who made it.
  return withLogContext({ user_id: user.id, person_id: user.personId }, next);
};
