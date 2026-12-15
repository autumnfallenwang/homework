import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { config } from "./config.js";
import { db } from "./db/index.js";
import * as q from "./db/queries.js";
import {
  type AuthVariables,
  authorize,
  portalSession,
  type ResolveSession,
  sessionFrom,
} from "./middleware/auth.js";
import { requestLogger } from "./middleware/logger.js";
import { type Portal, realPortal } from "./portal.js";
import { appMetaApp } from "./routes/app-meta.js";
import { childrenApp } from "./routes/children.js";
import { digestApp } from "./routes/digest.js";
import { childFetchApp, fetchRunsApp } from "./routes/fetch-runs.js";
import { gradesApp } from "./routes/grades.js";
import { gradingApp } from "./routes/grading.js";
import { homeworkApp } from "./routes/homework.js";
import {
  childHomeworkAdminApp,
  childHomeworkApp,
  homeworkItemsApp,
} from "./routes/homework-entry.js";
import { childAreaApp, createMeApp } from "./routes/me.js";
import { createFamilyApp, createMembersApp } from "./routes/members.js";
import { scraperApp } from "./routes/scraper.js";
import { settingsApp } from "./routes/settings.js";

export interface AppOptions {
  /** homeportal: who is asking, and the family list. Route tests stand in for it (test/portal.ts). */
  portal?: Portal;
  /** Skips the portal and the `users` row: the request is this user. For route tests that need no DB. */
  resolveSession?: ResolveSession;
}

/** Build the Hono app. */
export function createApp(options: AppOptions = {}) {
  const portal = options.portal ?? realPortal();
  const app = new Hono<{ Variables: AuthVariables }>();

  // One `http.request` line per request; `req_id` on every line inside it.
  app.use("*", requestLogger);

  // The last resort for a THROWN error nothing else handled: the house's flat
  // `{ error }` and a 500. It does not log — the request line above already
  // carries `err` at `error` level, as one JSON line. Without it, Hono's
  // default printed a multi-line stack that Loki split into one entry per line
  // (ADR 0003). Routes hand-map their 400/404s as RETURNED responses, so this
  // swallows nothing; an HTTPException keeps its own response.
  app.onError((err, c) =>
    err instanceof HTTPException ? err.getResponse() : c.json({ error: "internal" }, 500),
  );

  // CORS — allow the web frontend origin(s)
  app.use(
    "*",
    cors({
      origin: config.corsOrigins,
      credentials: true,
    }),
  );

  // Health check
  app.get("/health", (c) => c.json({ status: "ok" }));

  // ── Who is asking (ADR 0004, ADR 0018) ─────────────────────────────────
  // Every /api/* route needs a portal session with homework access, and the
  // role its path asks for. The portal's own answers (signed out, no access,
  // unavailable) pass through for the web to act on.
  app.use(
    "/api/*",
    options.resolveSession ? sessionFrom(options.resolveSession) : portalSession(portal),
  );
  app.use("/api/*", authorize);
  app.route("/api/me", createMeApp(portal.webUrl));
  app.route("/api/child", childAreaApp);
  app.route("/api/child", childHomeworkApp);

  // Computed attention config (not under /settings/:key).
  app.get("/api/attention-config", async (c) => c.json(await q.getAttentionConfig(db)));

  // Resource routes. children / grades / homework / fetch all share the
  // /api/children prefix (each sub-app owns distinct sub-paths).
  app.route("/api/children", childrenApp);
  app.route("/api/children", gradesApp);
  app.route("/api/children", homeworkApp);
  app.route("/api/children", childFetchApp);
  app.route("/api/children", createMembersApp(portal));
  app.route("/api/family", createFamilyApp(portal));
  app.route("/api/children", childHomeworkAdminApp);
  app.route("/api/homework-items", homeworkItemsApp);
  app.route("/api/fetch-runs", fetchRunsApp);
  app.route("/api/settings", settingsApp);
  app.route("/api/grading", gradingApp);
  app.route("/api/scraper", scraperApp);
  app.route("/api/app", appMetaApp);
  app.route("/api/digest", digestApp);

  return app;
}
