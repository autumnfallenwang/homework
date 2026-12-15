// ★ The access matrix (ADR 0004, ADR 0018), DB-free: EVERY route the real app
// registers is classified, then probed through `authorize` on a stub app — so
// no real handler runs (a parent-session probe of POST /api/app/reset against
// the real app would wipe whatever DATABASE_URL points at).

import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { asChild, asNobody, asParent, childOf } from "../test/sessions.js";
import {
  type AuthVariables,
  authorize,
  type ResolveSession,
  requiredRole,
  sessionFrom,
} from "./auth.js";

const ID = "00000000-0000-4000-8000-000000000001";

/** Every concrete API route of the real app (not middleware, not Better Auth's own). */
const routes = createApp({ resolveSession: asNobody })
  .routes.filter((r) => r.method !== "ALL" && r.path.startsWith("/api/"))
  .map((r) => ({ method: r.method, path: r.path.replace(/:[A-Za-z]+/g, ID) }));

function probe(resolveSession: ResolveSession) {
  const app = new Hono<{ Variables: AuthVariables }>();
  app.use("/api/*", sessionFrom(resolveSession));
  app.use("/api/*", authorize);
  app.all("*", (c) => c.text("reached"));
  return (method: string, path: string) => app.request(path, { method });
}

const kind = requiredRole;

/** A child the portal knows, whom no parent has linked to a profile yet. */
const unlinkedChild: ResolveSession = async () => ({ ...childOf(ID), childId: null });

describe("the access matrix", () => {
  it("covers the whole API — every route that existed before is parent-only", () => {
    const parentOnly = routes.filter((r) => kind(r.path) === "parent").map((r) => r.path);
    expect(routes.length).toBeGreaterThan(30);
    for (const path of [
      `/api/children/${ID}/password`,
      "/api/settings/" + ID,
      "/api/app/reset",
      "/api/digest/send",
      `/api/children/${ID}/fetch`,
      `/api/children/${ID}/member`,
      "/api/family",
      `/api/children/${ID}/homework-items`,
      `/api/children/${ID}/homework-classes`,
      `/api/homework-items/${ID}/photos/${ID}`,
      `/api/homework-items/${ID}/history`,
      `/api/homework-items/${ID}`,
    ]) {
      expect(parentOnly).toContain(path);
    }
  });

  it("covers the child's homework routes as child-only (ADR 0006)", () => {
    const childOnly = routes.filter((r) => kind(r.path) === "child").map((r) => r.path);
    for (const path of [
      "/api/child/homework",
      `/api/child/homework/${ID}`,
      `/api/child/homework/${ID}/photos/${ID}`,
      `/api/child/homework/${ID}/solution`,
      `/api/child/homework/${ID}/submit`,
      "/api/child/homework-classes",
    ]) {
      expect(childOnly).toContain(path);
    }
  });

  it("★ no session → 401 on every route: none is open", async () => {
    const call = probe(asNobody);
    for (const r of routes) {
      const res = await call(r.method, r.path);
      expect([r.method, r.path, res.status]).toEqual([r.method, r.path, 401]);
    }
  });

  it("the old sign-in, sign-up and invite routes are gone (ADR 0018)", () => {
    expect(routes.some((r) => r.path.startsWith("/api/auth/"))).toBe(false);
    expect(routes.some((r) => r.path.startsWith("/api/public/"))).toBe(false);
    const paths = routes.map((r) => r.path);
    expect(paths).not.toContain(`/api/children/${ID}/login`);
    expect(paths).not.toContain(`/api/children/${ID}/invites`);
    expect(routes.some((r) => r.method === "PATCH" && r.path === "/api/me")).toBe(false);
  });

  it("★ a child → 403 on every parent route; reaches /api/me and /api/child/*", async () => {
    const call = probe(asChild());
    for (const r of routes) {
      const res = await call(r.method, r.path);
      expect([r.method, r.path, res.status]).toEqual([
        r.method,
        r.path,
        kind(r.path) === "parent" ? 403 : 200,
      ]);
    }
  });

  it("★ a parent → reaches every parent route and /api/me; 403 on /api/child/*", async () => {
    const call = probe(asParent);
    for (const r of routes) {
      const res = await call(r.method, r.path);
      expect([r.method, r.path, res.status]).toEqual([
        r.method,
        r.path,
        kind(r.path) === "child" ? 403 : 200,
      ]);
    }
  });

  it("★ a child no parent has linked → /api/me only: 403 not_linked on /api/child/*", async () => {
    const call = probe(unlinkedChild);
    for (const r of routes) {
      const res = await call(r.method, r.path);
      const want = kind(r.path) === "any" ? 200 : 403;
      expect([r.method, r.path, res.status]).toEqual([r.method, r.path, want]);
      if (kind(r.path) === "child") expect(await res.json()).toEqual({ error: "not_linked" });
    }
  });

  it("/health and non-API paths are never gated", async () => {
    const call = probe(asNobody);
    expect((await call("GET", "/health")).status).toBe(200);
    expect((await call("GET", "/")).status).toBe(200);
  });
});
