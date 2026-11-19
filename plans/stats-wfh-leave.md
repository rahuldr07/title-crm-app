# Personal stats, WFH and monthly leave days: plan

**Spec:** `docs/superpowers/specs/2026-11-19-stats-wfh-leave-design.md`. Read it first: it is the authority, and it carries the Constraints.

Branch: `ui-redesign`. Worktree: `/home/rahul/projects/Title-CRM/.claude/worktrees/ui-redesign`.

Execution: one subagent per task (Sonnet), each reviewed by Opus.

## Global constraints

The spec's Constraints apply to every task. In particular:

- **Gates.** Run each gate from its own folder:
  - `backend/`: `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest`. Testcontainers need Docker; never use `localhost:5433`.
  - `web/`: `npm run lint`, `npm run typecheck`, `npx vitest run`. For UI tasks, also build, then run `npx vite preview --port 4197 --strictPort`, then smoke (`SMOKE_DEMO=true`), journeys, and `flows:hr`. Stop the preview by its pid; never `pkill -f`. Never touch `:5190`, `:4173` or `:4199`.
- **Contract.** After a backend API change, regenerate the contract with `uv run python scripts/contract.py` in `backend/`. Then regenerate the web client the way `web/CLAUDE.md` says, if the screens touched use the generated client.
- **Commits.** Small commits, built from a fresh index: `GIT_INDEX_FILE=$(mktemp -u); git read-tree HEAD; git add <files>; git diff --cached --stat HEAD`. Don't push.

## Task 1: the backend

**Work location on punches.** In the attendance module, a punch carries `location: office | home`. The default is `office`; the first punch of a day sets the day's location.

- Expose it in the read models for the day and the month.
- Allow a same-day change of the day's location by the person themselves.
- After that day, refuse the change and point to a punch correction. A correction can carry the location.

**Leave days per month.** In the leave module:
- a company default `days_per_month`, a decimal in steps of 0.5, defaulting to 1;
- a per-person override, `null` meaning "use the default".

Settable by admins only, which means the capability the module already uses for leave policy edits.

Monthly accrual of the monthly-earning type uses the person's effective figure. Keep today's carry-forward and lapse.

**The month read.** Only if no existing endpoint gives a person's month (days, punches, hours, leave, holidays) for stats, add a read endpoint guarded like the existing attendance reads:
- the person themselves;
- a lead for their departments;
- `attendance.view` for everyone.

**Tests.** Cover:
- the location default, the same-day change, and the refusal the day after;
- days-per-month accrual with and without an override;
- the permission refusals.

Migrations go through the module's migrations.

## Task 2: the web, WFH and leave settings

**Check-in.** The check-in control on My time (and wherever check-in happens: the timeclock or top bar) asks "Office or Home". It remembers the person's last choice and shows it on the day.

- A same-day switch is one tap.
- After the day, the existing punch correction form carries the location.
- Do this on both paths, with the seed data in the attendance domain.

**Where WFH shows.**
- A "Home" marker in Team time rows.
- A WFH count in Team time's summary and in My time's month card.

**Leave settings.**
- Settings › Leave: "Leave days per month", with the company default.
- People › person: "Leave days per month", either "Company default (N)" or a number. Admins only; anyone else sees a refusal naming the permission.
- Do both on both paths. Seed accrual follows the effective figure.

**Tests.** vitest for:
- the seed accrual using the override;
- the WFH counts.

Update the browser scripts the change makes stale. Add a journeys check: check in as Home, and see the day marked Home.

## Task 3: the web, Stats

A new "Stats" part in My time, as described in the spec, section 1. Build one `PersonStats({ personId, month })`, reused in:
- My time (self);
- People › person › Time tab;
- Team time (each row's name links to the person's stats).

Viewer rules are as in the spec, enforced with the existing permission helpers.

- **Domain.** Pure functions for the month: the tiles, the hours (expected from schedule and holidays), the day rows, and the work output reused from How I'm doing. Cover them with vitest.
- **Paths.** Both paths.
- **Layout.** Dense, per the new tokens:
  - shared Kpi tiles;
  - DataTable for the day rows (cards on phone);
  - the week bars through the shared chart piece.
- **Loading.** A page-shaped skeleton.
- **Checks.** Add Stats to smoke's routes, plus a journeys check for staff (own stats) and a lead (a team member's stats).

## Done

- Opus review per task, with the fixes applied.
- Docs updated:
  - `docs/STATUS.md`;
  - `web/CLAUDE.md` and `backend/` decision notes where rules changed;
  - `docs/open-decisions.md`, if anything is left open.
- Push for the preview.
