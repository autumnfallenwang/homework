---
name: 00-overview
status: reference
created: 2026-05-30
---

# Migration overview — desktop → k3s

This is the roadmap index for porting **TeacherEase Parent Companion** (a Next.js + Tauri/Rust desktop app) to **homework** (a Turborepo full-stack web app on the home k3s cluster). The port itself (M01–M07) was a **1:1 functional port**; M08+ are post-migration work, starting with logging and the staged child-homework plan (accounts and roles from M09).

Milestones 01–07 are the port itself; 08+ are post-migration improvements. Each milestone below is a separate file with detailed scope, exit criteria, locked decisions, and open questions. Work them in order — each depends on the prior.

| # | Milestone | What ships | Depends on |
|---|-----------|-----------|------------|
| 01 | [Monorepo bootstrap](01-monorepo-bootstrap.md) | Turborepo skeleton, api/web/shared, dev loop, `/health` | — |
| 02 | [Data model & DB](02-data-model.md) | 9 tables → Drizzle/Postgres, migrations, seed | 01 |
| 03 | [Scraper & fetch](03-scraper-port.md) | cheerio scraper + `runFetch` server-side | 02 |
| 04 | [HTTP API surface](04-api-surface.md) | Hono routes (full IPC contract), shared schemas + attention engine | 02, 03 |
| 05 | [Scheduler & email](05-scheduler-email.md) | node-cron scheduler + nodemailer digests | 03, 04 |
| 06 | [Web frontend](06-web-frontend.md) | Port views, swap ipc→api, drop desktop-only features | 04, 05 |
| 07 | [Deploy & GitOps](07-deploy-gitops.md) | Dockerfiles, Helm, CI, arch-infra registration | 01–06 |
| 08 | [Logging house standard](08-logging-house-standard.md) | One JSON line per event (ADR 0003): level words, request/run context, crash + shutdown lines, web error line | 07 |
| 09 | [Accounts and roles](09-accounts-and-roles.md) | Stage 1 of child homework: Better Auth logins, parent + child roles, invite links (ADR 0004), placeholder cards for stages 2–4 | 08 |
| 10 | [Child homework entry](10-child-homework-entry.md) | Stage 2: per-child source switch, parent-owned class list, the child's list + Add/Edit pages with photos, parent Review + Today (ADR 0006) | 09 |
| 11 | [Solutions and change history](11-solutions-and-history.md) | The solution on the item page (Save homework / Save solution), free edits until 7 AM next morning, then a change history the parent views (ADR 0008) | 10 |
| 12 | [Credentials encrypted at rest](12-credentials-at-rest.md) | TeacherEase and SMTP passwords sealed with AES-256-GCM in the API, key derived from BETTER_AUTH_SECRET (ADR 0010) | 09 |
| 13 | [Homework grading](13-homework-grading.md) | Stage 4, parent side: each Submit graded by a vision model through llmgw; alert email when low or a retake is needed; grades in the daily digest; a retake request shown to the child too; Settings → Grading (ADR 0014) | 11, 12 |
| 14 | [Teacher grade matching](14-teacher-grade-matching.md) | Her items linked to TeacherEase assignments (class by name, assignment by a small model after each fetch, parent confirms the unsure ones); the teacher's grade beside the model's, in the item page and digest | 13 |
| 15 | [Hints for the child](15-hints-for-the-child.md) | The child sees a hint per question (never the score or the answers) right after Submit; the parent's grade card in parts, one row per question; the child's name to the model, no assumed pronouns (ADR 0017) | 13 |
| 16 | [Sign in through homeportal](16-sign-in-through-homeportal.md) | Everyone signs in to the family portal; `users` becomes the table of people (portal ID, child profile, name for the history); a parent picks who each child is; Better Auth, invites and the Account forms go (ADR 0018) | 09 |

## Cross-cutting decisions (locked)

- **Stack:** Turborepo + pnpm · Hono + Zod · Next.js App Router · Postgres + Drizzle · Vitest + Biome (follows homenews/homecal exactly).
- **Credentials at rest:** plaintext in Postgres (1:1 with desktop; LAN-only single-user). App-level encryption deferred to a future milestone. *(Done in M12 / ADR 0010: sealed with AES-256-GCM.)*
- **Feature cuts** (desktop-only, removed in M06): auto-updater, autostart + system tray, OS notifications.
- **i18n:** KEPT (fully-implemented pure module; cheaper to keep than remove) — see M06 if reconsidering.
- **No auth** — single-user, LAN-only. *(Superseded by M09 / ADR 0004: parent + child logins.)*

## Standing open questions (need your input before the relevant milestone)

1. **Cluster timezone** (M05/M07) — what `TZ` for correct digest/slot times? *(blocking for M05)*
2. **Parser test fixtures** (M03) — provide a scrubbed real-portal HTML sample, or rely on the source repo's existing `tests/` fixtures?
3. **UI prefs storage** (M06) — `ui.selectedChildId` + appearance: server settings (1:1) or browser localStorage (recommended)?
4. **arch-infra registration** (M07) — open a PR on the arch-infra repo myself, or hand you `apps/homework.yaml` to commit?

## How to work a milestone

Run `/devkit-task` — it reads `CLAUDE.md`, `docs/architecture.md`, and the highest-numbered open milestone, then plans → gates → implements → verifies. Use `/devkit-commit` to ship. `devkit-update-milestone` appends progress notes and closes a milestone when its exit criteria are met.
