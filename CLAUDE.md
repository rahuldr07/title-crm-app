# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Title CRM — repository map

| Folder | What it is | Toolchain |
| --- | --- | --- |
| `web/` | The front end: React 19 + TypeScript + Vite, on bundled seed data. Also holds `web/server`, a TypeScript (Hono + Drizzle + Postgres RLS) API prototype that the real backend replaces. | Node 22, npm, run everything from `web/` |
| `mobile/` | The phone app for Android and iOS: Expo (React Native) + TypeScript + Expo Router, on the same backend through `contracts/openapi.yaml`, with demo data when no API is set. | Node 22, npm, run everything from `mobile/` |
| `backend/` | Not started. The production API, in its own language and toolchain. | its own |

`web/CLAUDE.md` carries the front end's rules, gates and invariants; read it before
touching anything under `web/`.

## Rules across folders

- Each folder owns its toolchain, lockfile and CI job. CI (`.github/workflows/ci.yml`)
  runs `web/` jobs only when `web/**` changes, `.github/workflows/mobile.yml` runs
  the `mobile/` gate only when `mobile/**` or `contracts/**` changes, and `.github/workflows/backend.yml` runs
  the `backend/` gate and image build only when `backend/**` or `contracts/**`
  changes. Nothing at the root installs or builds.
- The API contract between `web/` and `backend/` lives in one place, not in either
  codebase: `contracts/openapi.yaml`, written by the backend
  (`uv run python scripts/contract.py` in `backend/`). The backend's tests fail when
  it is stale and CI's oasdiff fails a breaking change; the front end generates its
  client from it. Screens not yet migrated still use `web/server/routes`.
- Postgres keeps row-level security: tenant isolation stays in the database, not
  in whichever language queries it (`web/server/db/rls.sql` is the reference).
  The backend takes over migrations and the RLS script; `web/server` is deleted
  once the screens no longer need it.
- The front end migrates to the backend one navigation group at a time
  (`web/CLAUDE.md`, invariant 3).
- No comments in code, in any folder. The only exceptions are the functional
  directives `web/CLAUDE.md` lists (`eslint-disable… -- reason`,
  `@ts-expect-error`, triple-slash references, generated-file markers).
- Commit messages are one short line in the imperative, like the history
  ("Name the package title-crm to match the repository"). No body unless a
  reader needs it, and never an AI tag: no `Co-Authored-By` trailer, no
  "Generated with" line, no mention of Claude or any other tool.
  `.claude/settings.json` turns Claude Code's attribution off.

# Start here

- `docs/STATUS.md`: where the project stands and what is next. Update it before calling a piece
  of work done.
- `docs/open-decisions.md`: questions only the owner answers. Keep today's behaviour until one is
  answered; once built, move the answer to `backend/decisions/` and delete the question.
- Task lists: `backend/TASKS.md` and `TASKS.md` (front end, with its library decisions). Plans for a
  large task go in `plans/` and move to `.superpowers/archive/plans/` when done.
- Each fact has one home; link to it instead of copying it.
