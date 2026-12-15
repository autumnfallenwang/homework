# Project knowledge

This file is the **index** of team-shared knowledge for this project. It loads at every session start (via `CLAUDE.md`'s `@knowledge/KNOWLEDGE.md` import). The first ~200 lines are visible to Claude on session start; topic files load on demand.

## How knowledge entries work

Each entry is a separate file in this directory: `<slug>.md`. Use kebab-case for the slug.

**File format:**

```markdown
---
name: <short-kebab-case-slug>
description: <one-line summary — used for relevance recall>
metadata:
  type: user | feedback | project | reference
---

<body — for feedback/project, structure as: rule/fact, then **Why:** and **How to apply:** lines.
Link related entries with [[other-slug]].>
```

**Types:**

- `user` — who the user is (role, expertise, preferences)
- `feedback` — corrections + confirmed approaches the agent should follow
- `project` — ongoing work, goals, constraints not derivable from code or git
- `reference` — pointers to external resources (URLs, dashboards, tickets)

**Lifecycle:** entries are **deletable when stale**. Unlike ADRs (immutable history), knowledge entries are a live cache of what's currently relevant. If a captured rule turns out to be wrong, delete the file and remove its line from this index.

**Relation to Claude Code's auto-memory:** this directory is the **committed, team-visible** counterpart to Claude Code's per-machine auto-memory at `~/.claude/projects/<slug>/memory/`. The two are complementary — auto-memory is per-developer; this is shared across the team.

## How to capture

- Say "remember this" or "capture this as knowledge" in conversation.
- Or invoke `/devkit-knowledge-capture` directly.

The skill picks a slug, writes the file with the right frontmatter, and updates this index.

---

## Index

- [project-profile](project-profile.md) — what this project is + stack at a glance
- [biome-tailwind-css](biome-tailwind-css.md) — biome.json needs `tailwindDirectives` + `$schema` pinned to the installed CLI version
- [schema-uuid-jsonb](schema-uuid-jsonb.md) — DB uses uuid string PKs + jsonb payload (not the source's int ids / text blob)
- [drizzle-kit-generate-prompt](drizzle-kit-generate-prompt.md) — run `drizzle-kit generate` with `< /dev/null --name` to avoid the rename-prompt loop
- [drizzle-casing-onconflict](drizzle-casing-onconflict.md) — set `casing: "snake_case"` in both drizzle configs or upserts throw duplicate-key
- [drizzle-sql-select-alias](drizzle-sql-select-alias.md) — bare `sql` in a `.select({...})` projection needs `.as("alias")` or tsc TS2769
- [hono-route-conventions](hono-route-conventions.md) — manual zod safeParse, flat `{error,details}`, `*App` mounted under `/api`, parent-only by default (ADR 0004)
- [scheduler-nodecron-slots](scheduler-nodecron-slots.md) — node-cron singleton: one task per shared computeSlots→slotToCron slot, timezone:config.tz, skipped under NODE_ENV=test
- [smtp-tls-port-rule](smtp-tls-port-rule.md) — nodemailer secure:true only on port 465; SMTP config from settings table, English-only digest
- [next-extensionalias-workspace](next-extensionalias-workspace.md) — web next.config needs transpilePackages + webpack extensionAlias (.js→.ts) or the build fails on shared/.js imports (typecheck stays green)
- [logging-pino-loki](logging-pino-loki.md) — one JSON line per event (ADR 0003): level words, static msg, req_id/job+run_id context, Drizzle params scrubbed; Loki cheat-sheet + post-deploy log check
- [deploy-helm-arch-infra](deploy-helm-arch-infra.md) — M07 deploy: homecal-pattern Dockerfiles + chart (api Recreate, gated migrate Job) + CI→GHCR + apps/homework.yaml in arch-infra; TZ/LOG_LEVEL; secrets incl. CREDENTIALS_SECRET + HOMEPORTAL_APP_SECRET; web needs public/.gitkeep
- [people-through-homeportal](people-through-homeportal.md) — M16 / ADR 0018: everyone signs in to homeportal; users = one row per portal person (person_id, child_id, history name); the parent links each child from the family list; test stand-ins (resolveSession, testPortal); local dev against the portal
- [wording-child](wording-child.md) — say "child"/"children" everywhere (never the other word); child PROFILE = `children` row, child LOGIN = user with role `child`
- [child-homework-entry](child-homework-entry.md) — M10–M11 / ADR 0006–0008, 0011, 0012: per-child `homework_source` switch, parent-owned class list, child-picked given-on day (≤ due via CHECK, ≤ today via API), solution on the item (done = has a solution), free edits until the next 7 AM then recorded changes + Given on locked + no child delete (the parent can delete any item, ADR 0012); bytea photos (sheet/solution, soft-removed); access + pitfalls
- [credentials-at-rest](credentials-at-rest.md) — M12 / ADR 0010: portal + SMTP passwords stored `enc:v1:` (AES-256-GCM, key = HKDF(CREDENTIALS_SECRET), the value BETTER_AUTH_SECRET had); seal/open only in the query helpers; boot logs `credentials.ready`; unseal script before rollback/rotation
- [font-size-rem-not-zoom](font-size-rem-not-zoom.md) — font size scales the root font size (ADR 0013): text in rem (`text-[0.8125rem]`), never `text-[Npx]` or CSS zoom; test floating UI at font 1.25 + Chrome zoom + pinch
- [homework-grading](homework-grading.md) — M13–M14 / ADR 0014–0015: each Submit graded via llmgw (minute sweep, DB queue), email only for low scores (retakes → app + digest), child sees hints per question + retake (never score/answers), no assumed pronouns; teacher-grade matching after fetches; pitfalls (turbo drops DATABASE_URL, prompt versions, real-data dry runs)
