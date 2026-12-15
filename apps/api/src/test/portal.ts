// A stand-in for homeportal in route tests (ADR 0018). The request's cookie says who is asking:
//
//   const ivy = signedIn({ name: "Ivy", role: "child" });
//   app.request("/api/me", { headers: { cookie: ivy.cookie } });
//
// No cookie is someone signed out; `noAccess()` is someone without homework. Everyone signed in is on the family
// list too, unless `family.fail` is set. The real check, with the portal's answers, is covered by
// @homeportal/client's own tests.

import { randomUUID } from "node:crypto";
import type { FamilyMember, PortalEnv, PortalPerson } from "@homeportal/client";
import type { MiddlewareHandler } from "hono";
import type { Portal } from "../portal.js";

const COOKIE = "homeportal.session_token";

export type TestPortal = Portal & {
  /** A person signed in to the portal with homework access (a parent unless given another role). */
  signedIn(person?: Partial<FamilyMember>): FamilyMember & { cookie: string };
  /** A person signed in to the portal without homework. */
  noAccess(): { cookie: string };
  /** The family list throws, as when the portal is down or the app secret is wrong. */
  family: Portal["family"] & { fail?: boolean };
  people: Map<string, FamilyMember>;
};

export function testPortal(): TestPortal {
  const people = new Map<string, FamilyMember>();
  const outsiders = new Set<string>();

  const check: MiddlewareHandler<PortalEnv> = async (c, next) => {
    const id = /homeportal\.session_token=([^;]+)/.exec(c.req.header("cookie") ?? "")?.[1];
    if (id && outsiders.has(id))
      return c.json({ error: "no_access", portalUrl: "http://portal.test" }, 403);
    const person = id ? people.get(id) : undefined;
    if (!person?.active)
      return c.json({ error: "signed_out", signInUrl: "http://portal.test/sign-in" }, 401);
    const { active: _, ...asked } = person;
    c.set("person", asked satisfies PortalPerson);
    return next();
  };

  const family = Object.assign(
    async () => {
      if (family.fail) throw new Error("the portal is down");
      return [...people.values()];
    },
    { fail: false as boolean | undefined },
  );

  return {
    check,
    family,
    webUrl: "http://portal.test",
    people,
    signedIn(person = {}) {
      const id = person.id ?? randomUUID();
      const full: FamilyMember = {
        id,
        name: person.name ?? "A Parent",
        email: person.email ?? `person+${id}@homework.test`,
        role: person.role === undefined ? "parent" : person.role,
        active: person.active ?? true,
      };
      people.set(id, full);
      return { ...full, cookie: `${COOKIE}=${id}` };
    },
    noAccess() {
      const id = randomUUID();
      outsiders.add(id);
      return { cookie: `${COOKIE}=${id}` };
    },
  };
}
