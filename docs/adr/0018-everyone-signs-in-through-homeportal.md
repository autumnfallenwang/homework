# 0018 — Everyone signs in through homeportal

- **Status:** accepted. The cleanup release went out 2026-12-15 (`7ea6066`).
- **Date:** 2026-12-14
- **Deciders:** project founder

## Context

The family's apps are moving to one sign-in, homeportal (its ADRs 0007–0013). The portal keeps people, passwords and
which apps each person may open, with a role per app; each app asks it, inside the cluster, who is behind a request.
homework offers two roles there, `parent` and `child`.

homework had its own logins ([ADR 0004](./0004-accounts-and-roles.md), [ADR 0005](./0005-email-sign-in-for-everyone.md)):
Better Auth, a first-run parent sign-up, invite and reset links for children, and its own Account page. On the day it
moved there was one parent login and one child login, linked to the one student profile. The child had entered all
the homework, so every `created_by` and `actor_id` in the history pointed at that child's `users` row.

Two things only homework knows: which student profile a child is (`users.child_id`), and a name for the history.

## Decision

**1. The portal decides who is asking and their role.** Every `/api/*` route runs `@homeportal/client`'s check
(`portal.ts`, `middleware/auth.ts`). Its refusals pass through: 401 `signed_out` with the portal's sign-in address,
403 `no_access`, 503 when the portal doesn't answer. Writes must come from homework's own web (the CORS origins). The
path rules stay: `/api/me` either role, `/api/child/*` child only, everything else parent only. Anything but `parent`
is the least-privileged role.

**2. `users` stays, as the table of people.** One row per person, found by `person_id` (the portal's ID), with
`child_id` and a `name` refreshed from the portal on each visit. Its row IDs are what the history points at, so no
history row was rewritten. A login from before this ADR links to its portal person on that person's first visit, when
the email (case-insensitive) **and** the role match; otherwise the person gets a new row. Two first requests at once
make one row (an advisory lock).

**3. A parent links each child once**, on the child's card in Settings → Children, from the people the portal gives
homework as an active child (its family list, with homework's app secret `HOMEPORTAL_APP_SECRET`). The old row that
held the profile keeps its row and name for the history; a person picked for a second profile moves there. A child
nobody has linked can open only `/api/me`; their area answers 403 `not_linked` and the web asks them to get a parent.
Deleting a profile unlinks its person (`ON DELETE SET NULL`); losing homework access in the portal deletes nothing.

**4. Sign-in, sign-up, invites, password changes and the reset command go.** The web's `/sign-in` redirects to `/`, the
gate sends a signed-out visitor to the portal and back, and the Account page shows the portal's name, email and role
with a link to its account page. The sidebar's sign-out became a link to the portal, where signing out happens. A
profile rename no longer renames the child: their name is the portal's.

**5. The credentials key keeps its value under a new name.** The TeacherEase and SMTP passwords are sealed with a key
derived from `BETTER_AUTH_SECRET` ([ADR 0010](./0010-credentials-encrypted-at-rest.md)). It is now
`CREDENTIALS_SECRET`, with the same value, so nothing is sealed again; the boot line `credentials.ready` with
`unreadable: 0` proves it. A copy is kept off the cluster in `cluster-secrets.env`.

**6. Two releases.** This one keeps Better Auth's tables, `invites`, the email and role columns, and
`BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` / `COOKIE_DOMAIN` in the chart: Argo CD applies the chart before CI bumps the
image, so the old image must still start, and a rollback is only the old image. Migration `0011_people_in_portal`
only loosens (drops the role check, makes `email` nullable, adds `person_id`, `child_id` set-null), so the old image
runs on it too. The cleanup release drops those tables and columns, the email link and the old variables.

Considered:

- **Move the history to portal IDs** (as homeparentcontrol did): rewrites 110 rows and their foreign keys for no gain;
  the row IDs already work.
- **Link only through the picker**: the child would be locked out until a parent acts. The email link makes the move
  invisible to them when the portal has the same email, and the picker covers everything else.
- **Drop the old tables in this release**: a rollback would then need the backup.

## Consequences

**Positive:** one password per person; a second parent is just a portal setting; children are added in the portal, and
the invite and reset machinery, the sign-up gate and the rate limiter are gone. The history keeps its names.

**Trade-offs:** homework needs the portal: when it doesn't answer, pages wait ("Sign-in isn't answering…") rather than
open; a yes is remembered for at most a minute. A new secret, `HOMEPORTAL_APP_SECRET`, is needed only for the picker.
The email link is a one-time bridge, removed in the cleanup.

## Notes

- Supersedes the sign-in parts of [ADR 0004](./0004-accounts-and-roles.md) and [ADR 0005](./0005-email-sign-in-for-everyone.md);
  their profile/login split and path rules stand.
- Implemented in [milestone 16](../milestones/16-sign-in-through-homeportal.md).
- The portal side: homeportal's `docs/app-migration.md` and its plan's M10.
