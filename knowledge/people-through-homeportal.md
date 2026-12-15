---
name: people-through-homeportal
description: ADR 0018 / M16 — everyone signs in to homeportal; the API asks it on every /api/* request (portal.ts, middleware/auth.ts); users = one row per portal person (person_id, child_id, name for the history); a parent links each child from the portal's family list; how tests stand in for the portal; local dev against the portal's check compose.
metadata:
  type: feedback
---

**Shape (ADR 0018).** homeportal says who is asking and their role here (`parent` | `child`; anything else is
treated as child). `apps/api/src/portal.ts` builds `@homeportal/client`'s `portalAuth` (with
`origins: config.corsOrigins`, so writes must come from homework's own web) and `family()`.
`middleware/auth.ts`: `portalSession(portal)` → `memberFor` (services/members.ts) sets `c.get("user")`
(`id` = the `users` row, `personId`, portal name/email/role, `childId`); then `authorize` applies the path rules
and answers `not_linked` for a child with no profile on `/api/child/*`.

**`users` is the table of people**, not logins. Its row IDs are what `created_by` / `actor_id` / `requested_by` point
at. A row from before ADR 0018 is linked on its person's first visit by email (case-insensitive) AND role — remove
that link in the cleanup release, with `email` / `role`. A parent sets `child_id` through `PUT
/api/children/:id/member` (validated against the portal's family list: active, role child).

**Why:** keeping the rows meant no history rewrite, and the email link made the move invisible to the child.

**How to apply:**
- Route tests that need no DB: `createApp({ resolveSession: asParent })` (test/sessions.ts) skips the portal and
  the row. Tests of the real path: `createApp({ portal: testPortal() })` (test/portal.ts) — the cookie
  `homeportal.session_token=<id>` is the person; `portal.family.fail = true` makes the family list throw.
- The web never signs anyone in: `lib/portal.ts` turns the API's 401 `signed_out` into the portal's sign-in (with
  `?return=`), 403 `no_access` into the gate's screen; a 503 is waited out (`session-retry.ts`), never a sign-in.
- Local dev: run homeportal's check compose (`homeportal/deploy/compose.yaml`, web :52100, API :52101), set
  Admin → Apps → Homework's URL to the local web, and give the API `HOMEPORTAL_API_URL`, `HOMEPORTAL_URL`,
  `HOMEPORTAL_APP_SECRET`. A fresh portal already has homework registered (POST /api/admin/apps is a 409; PATCH it).
  On localhost the portal's cookie reaches every port.
- The portal remembers a yes for up to a minute: a portal outage or a sign-out shows in homework only after that.
- Live data copied locally: blank `smtp.*`, `children.portal_password`, point `children.base_url` and
  `LLM_GATEWAY_URL` at a dead address and turn grading and the digest email off before starting the API — the
  scheduler runs at boot.

Related: [[credentials-at-rest]], [[hono-route-conventions]], [[wording-child]].
