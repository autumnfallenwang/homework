---
name: 16-sign-in-through-homeportal
status: in-progress
created: 2026-12-14
---

# Milestone 16 — Everyone signs in through homeportal

Parents and children sign in to the family portal; homework asks it who is asking and keeps only which student
profile each child is ([ADR 0018](../adr/0018-everyone-signs-in-through-homeportal.md)).

## Scope / deliverables

- API: `@homeportal/client` 0.2.0 on every `/api/*` route; `users` as the table of people (`person_id`, the email link
  for the logins from before); `GET /api/family`, `GET|PUT|DELETE /api/children/:id/member`; `/api/me` with
  `portalUrl`; Better Auth, invites, `/api/public/*`, `PATCH /api/me` and the reset command removed.
- `CREDENTIALS_SECRET` replaces `BETTER_AUTH_SECRET` as the credentials key, same value.
- Migration `0011_people_in_portal` (loosening only, so the old image runs on it).
- Web: the session gate (portal sign-in and back, "No access", "Ask a parent to link you", waits while the portal or
  API is down); the "who is this child" card; a read-only Account page; the portal link in the sidebar; `/join` gone,
  `/sign-in` redirects.
- Chart: `CREDENTIALS_SECRET` and `HOMEPORTAL_APP_SECRET` added; the old variables kept for this release.

## Exit criteria

- [x] Tests: the access matrix (no route open; an unlinked child reaches only `/api/me`), people through a stand-in
  portal (first visit, email + role link, history names, concurrent first visits, picker rules, unlink, profile delete,
  a role change), web refusal handling. Mutations of the role match, `not_linked`, the picker's role and paused
  checks and the name refresh each fail a test.
- [x] End to end on a restored copy of the live database (emails swapped, fetch, email and grading off) against the
  portal built from its tree: the parent and the child linked on their first visits with their row IDs, every item
  and history entry still theirs; an unlinked child and a person without access get their screens; the picker links
  a second child, who then reaches their own area; the portal down → "Sign-in isn't answering", then back by itself;
  signing out in the portal ends homework too; a change from another site is refused.
- [x] Released: the live parent and child linked on their first visits, `credentials.ready` with `unreadable: 0`,
  fetch and grading still running.
- [x] Cleanup release: drop `sessions`, `accounts`, `verifications`, `invites`, `users.email` / `email_verified` /
  `image` / `role`, the email link; `BETTER_AUTH_*` and `COOKIE_DOMAIN` out of the chart and the cluster secret.

## Progress notes

- 2026-12-14: The child was added to the portal (Homework: child) before the release, with the same email as their
  homework login, and set a portal password. Live database backed up to `private/backups/` before any change. Built and checked locally, as above.
  An integration test that showed a finished item only within 30 days of the real clock (teacher matching) now asks
  on its own fixed day. Released as `8bf0c29`: 12 migrations, `credentials.ready` with `unreadable: 0`, every route
  the portal's 401 when signed out.
- 2026-12-15: Both people had linked on their first visits, so the cleanup release went out (`7ea6066`): migration
  0012 dropped the old sign-in tables and columns, the email link went, and `BETTER_AUTH_*` / `COOKIE_DOMAIN` left the
  chart; `BETTER_AUTH_SECRET` was removed from the cluster secret after. Live: 13 migrations, `users` has six columns,
  every homework item kept, `credentials.ready` with `unreadable: 0` after a restart without the old key. The live
  database was backed up first.
