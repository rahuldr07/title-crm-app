# Overview and Inbox redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Rebuild the Overview to the owner's reference and tighten the Orders › Inbox review screen, per the spec.

**Architecture:** A scoped `variant="tile"` on `Kpis` and `tint` on `Kpi` give the reference card look without moving other screens. The server Overview is re-laid out from existing data plus one backend field. The Inbox keeps its logic and keyboard flow; only layout, copy and a few display rules change.

**Tech Stack:** React 19, TypeScript, Tailwind, `web/src/shared/ui`; FastAPI + Pydantic for the one backend field.

**Spec:** `docs/superpowers/specs/2026-12-04-overview-and-inbox-design.md` (the binding source for layout, copy, data sources and file references).

## Global Constraints

- No code comments. Mono only for money and counts. No new dependency. Commit messages one short imperative line, no AI tag.
- Owner rule: no new tests during Tasks 1-3; Task 4 runs the gates and updates any existing test or journey that names changed text.
- Both server and seed paths keep working. Keyboard flow in the Inbox unchanged (Enter, ↓/↑, j/k, O).
- Other screens using `Kpi`/`Kpis` must render exactly as before.
- Web gates from `web/`: `npm run lint && npm run typecheck && npm run knip && npm run build`. Backend gates from `backend/`: `uv run ruff check && uv run ruff format --check && uv run mypy src`.

## Review Focus

- A screen other than Overview using `Kpi` with `icon=` still shows its icon top-right.
- Server Overview with no `assign` capability: no workload card; with no pricing: no Money; with `billing` null: no billing row.
- A department with no people and no load still shows a workload row by its real name.
- Inbox: the last field row and FieldFix are reachable above the sticky bar at 1366×768.
- Inbox client shows the full name for a server client and still works on the seed path.

---

### Task 1: Late count per department

**Files:** `backend/src/titlecrm/modules/reports/schemas.py` (`DepartmentLoad.late_orders: int`), `backend/src/titlecrm/modules/reports/queries.py` (count running orders per department with `due_at < ctx.now`, same grouping as `open_orders`), `contracts/openapi.yaml` (regenerate with `uv run python scripts/contract.py`), the web generated client per `web/CLAUDE.md`.

- [ ] Step 1: field, query, contract, web client; backend gates pass.
- [ ] Step 2: commit "Count late orders per department on the overview"

### Task 2: Overview

**Files:** `web/src/shared/ui/Kpi.tsx`, the kit stylesheet that holds `.tf-kpis`/`.tf-metric` (`kit.css`), `web/src/features/production/dashboard/{ServerDashboard.tsx,DashboardPage.tsx,Overview.tsx,MoneyGlance.tsx,dashboard.ts}`, `web/src/domain/assignment/loadRows.ts` if a "can take more" wording helper belongs there.

- [ ] Step 1: `Kpis variant="tile"` and `Kpi tint`, scoped CSS exactly as the spec says.
- [ ] Step 2: server Overview sections 1-6 in the spec's order, data sources and links; drop "Room today" and the rainbow; Needs card; stage chips from `x.name` with "N late"; workload table (list under 640px); Money billing row plus Order value and Busiest clients cards; work anniversaries from `joined_on` (find the staff hook the People page uses on the server path; if none exposes `joined_on` to this viewer, leave the card out and say so in the report).
- [ ] Step 3: seed path uses the same pieces and order where it has the data (keeps birthdays).
- [ ] Step 4: web gates pass; commit "Lay the overview out as tiles, two cards, a workload table and money"

### Task 3: Inbox

**Files:** `web/src/features/production/orders/inbox/*` (InboxPage, InboxHead, InboxToday, InboxQueue, DraftSheet, history, useInbox and siblings as needed).

- [ ] Step 1: spec section B items 1-8, in order.
- [ ] Step 2: web gates pass; commit "Give the inbox its height back and match the order page's details"

### Task 4: Gates and tests

- [ ] Step 1: from `web/`, `npm test`; update tests and `web/scripts/journeys.mjs` that name changed copy ("Room today", "Done automatically today", "Edit" words, "Needs you now"). Backend: `uv run pytest tests/reports -q`.
- [ ] Step 2: `docs/STATUS.md` line for 4 Dec; `web/CLAUDE.md` if it describes the Overview or Inbox layout.
- [ ] Step 3: commit "Update tests and notes for the new overview and inbox"
