# Orders redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the order page and the Orders list easy for each role to move, rate and finish work: one clear next step per person, QC able to see what the people they check are doing (Team now), holders able to set waiting statuses, QC sending work back, staff recording charges everyone on the order can see, and the whole thing working on a phone.

**Architecture:** One pure function, `nextStep()`, decides what each viewer sees and may do; the page renders it with existing shared components enhanced as the spec's section 12.2 lists, inside the navy band from `plans/visual-refresh.md`. Front-end phases ship first on what the server already sends; the backend then adds holder waits, QC send-back, charges with approval, the defect sentence and the read fields, each switched on in the page as it lands.

**Tech Stack:** React 19 + TanStack Query + zod/mini (web); FastAPI + SQLAlchemy async + Alembic + PostgreSQL RLS + procrastinate (backend); vitest, pytest, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-17-order-page-redesign-design.md` (sections 4 to 15 are the source of every rule below). Mockup: https://claude.ai/artifact/BH2H8UggiA7ZA8nvUfjkry. Depends on `plans/visual-refresh.md` Tasks 1 to 8 (tokens, band, strip, tabs, panels, fields).

## Global Constraints

- The Commitment report is not touched (`web/src/features/production/commitment/`), and `npm run look:guard` passes after every task.
- No documents, findings, instruments or typed report in the app; the search lives in the shared box (owner, 17 Nov 2026).
- QC scale: 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good; a 3 or below on any criterion is a defect; a defect needs "What was wrong: field and page"; nobody rates their own work.
- Everyone who can open an order sees its charges and their amounts (owner, 17 Nov 2026, "for now"); the client's fee, the fee + charges total and billable stay behind the fees permission. Charge limit is a company setting, default `25.00` USD; over it the charge is `needs_approval` and the order may go to Fee Approval.
- Waiting statuses: Doc Req, Clarification, Fee Approval, Eff Date, Hold; the holder may set any with a reason and a follow-up day and lift its own (not Fee Approval); the lead is told.
- RTS delivery methods: Email (default), Qualia, Titleflow.
- Every time carries its zone (ET for client, IST for staff); dates through `fmtDT()` with `Zone`.
- Backend: rules in `rules.py` as pure functions; refusals are problem+json with a code; migrations pass squawk (`NOT VALID` then `VALIDATE` for checks); `uv run python scripts/contract.py` after any schema change, and the web zod schemas follow; import-linter edges declared in `ARCHITECTURE.md` and `tests/architecture/dependencies.py`.
- Web: no feature tests (tests live in `tests/repo`, `tests/domain`, `tests/lib`); logic in a `.ts` beside its page; files under 400 / 300 lines; screens use shared components only.
- No comments in code; one-line imperative commits, no AI tag; pull before push; never push unless asked.
- Gates per task: web `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`; backend `uv run ruff check . && uv run mypy && uv run pytest -q` (from `backend/`). Browser checks after each web phase: `SMOKE_DEMO=true npm run smoke`, `npm run journeys`, `npm run flows:orders`, `npm run check:pricing`, `npm run look:guard`.

## Review Focus

1. **A stale order (409) while a panel is open** — the page refetches and `nextStep()` re-derives; the half-typed note or scores survive. Task 3 keeps panel input in component state keyed by order id and stage, and `tests/domain/nextStep.test.ts` covers the re-derived step after a status change.
2. **The holder on leave or nobody on the stage** — the lead's primary becomes Assign and the holder panel never shows to an empty holder. Covered in Task 1's tests (`nobody holds the stage`).
3. **A QC who also worked the stage it checks** (rule r4) — Rate & pass is never offered; the line says why. Task 1 test `self-review is refused with the sentence`.
4. **The client's fee leaking with the charges** — charge amounts are open to everyone on the order, but the fee and the fee + charges total are not. Task 11 narrows `check:pricing`'s exception to the Charges section and charge entries in Activity, and keeps a case that fails on the fee.
5. **Waiting order resumed by someone else while the holder has the page open** — the holder's panel flips from the waiting band back to Start; the server refuses a second resume with `orders.status_changed`. Task 6 has a flow test for the double resume.

---

### Task 1: `nextStep()` — who sees what

**Files:**
- Create: `web/src/domain/orders/nextStep.ts`
- Test: `web/tests/domain/nextStep.test.ts`

**Interfaces:**
- Consumes: `Order`, `ServerStage` (`src/data/types.ts`); `workChoice()`, `ownTargets()`, `stageOfStatus()` (`src/domain/orders/orderMoves.ts`); `rateChance()`.
- Produces:
  ```ts
  export type StepKind = 'work' | 'rate' | 'deliver' | 'lead' | 'waiting' | 'view' | 'sent' | 'cancelled'
  export type StepAction = { key: 'start' | 'pause' | 'finish' | 'rate-pass' | 'send-back' | 'wait' | 'resume' | 'upload' | 'mark-sent' | 'move-on' | 'move-to' | 'assign' | 'reopen'; label: string; why: string | null; primary?: true }
  export type NextStep = { kind: StepKind; stage: Stage | null; title: string; line: string; actions: StepAction[] }
  export function nextStep(order: Order, viewer: { id: string; caps: ReadonlySet<string> }, now: Date): NextStep
  ```
  Titles and lines are the spec's section 5 table, word for word ("Your stage: Typing", "Check Pavan Kumar's typing", "View only. Search is with … It reaches you at Typing.", "Delivered on time, …, by email").

- [ ] **Step 1: Write the failing tests** — one per row of spec section 5's viewer table, plus Review Focus 2 and 3:

```ts
it('holder of Search, working: primary is finish to Search QC', () => {
  const s = nextStep(orderAt('search', { holder: SATHYA, working: true }), viewer(SATHYA), NOW)
  expect(s.kind).toBe('work')
  expect(s.actions.find((a) => a.primary)?.label).toBe('Finish & pass on to Search QC')
})
it('QC who worked the stage is refused with the sentence', () => {
  const s = nextStep(orderAt('sq', { holder: SATHYA, worked: { search: SATHYA } }), viewer(SATHYA), NOW)
  expect(s.actions.find((a) => a.key === 'rate-pass')?.why).toMatch(/never rate your own work/)
})
it('nobody holds the stage: a lead is offered Assign', () => {
  const s = nextStep(orderAt('typing', { holder: null }), viewer(LEAD, ['orders.move', 'assign.manage']), NOW)
  expect(s.actions.find((a) => a.primary)?.key).toBe('assign')
})
```

  plus: holder not started → `start` primary; RTS → `upload` then `mark-sent` with `why` naming an unrated stage; order on Doc Req → `waiting` with `resume` for the holder, none on Fee Approval; on the order but not holder → `view` with no actions; sent; cancelled with `reopen` only under `orders.reopen`.
- [ ] **Step 2:** Run `npx vitest run tests/domain/nextStep.test.ts` — expect FAIL (module missing).
- [ ] **Step 3:** Implement `nextStep()` in `nextStep.ts`, reading only the helpers above; no I/O.
- [ ] **Step 4:** Run the test — expect PASS; then the five gates.
- [ ] **Step 5:** Commit `Add nextStep: one rule for what each viewer may do on an order`.

### Task 2: Component enhancements (spec 12.2)

**Files:**
- Modify (one prop each, as spec 12.2): `web/src/shared/ui/Track.tsx` (`who`, `meta`, `onPick`, `tone: 'waiting'`, `end`, current step `aria-current="step"`), `WorkButton.tsx` (`size="lg"`, `display="timer"`, exposes `state` via a render prop `children?: (s: WorkState) => ReactNode`), `Tabs.tsx` `Seg` (`caption`, digit keys `1`–`5` when focused, `tone: 'danger'` already), `Timeline` (`kind`, `quote`, `action`), `DataTable.tsx` (`DataRow.tone: 'waiting' | 'late'`, `groupBy`), `QuickViews`/`Pill` (`tone: 'waiting'`), `Kanban.tsx` (`lanes`, `onMove` may return `{ ask: ReactNode }`), `Kpi.tsx` (`icon: 'pause'`), `WorkDesk.tsx` (`summary="stages"`), `Banner.tsx` (children below, `role`), `RowActions.tsx` (`hint`, `group`), `Card.tsx` (`collapsible`, `defaultOpen`; `CardHead.eyebrow`), `Due.tsx` (`both`, paused wording), `DecideButtons.tsx` (`inline`), `Form.tsx` (`SaveState` built on new `ActionBar {children}`), `OrderPeek.tsx` (waiting facts)
- Modify: `web/src/app/Gallery.tsx` (a case per enhancement)
- Test: `web/tests/lib/` for any pure helper split out (Seg digit-key handling goes in `src/shared/lib/digitKeys.ts` with `tests/lib/digitKeys.test.ts`; Kanban lane placement in `src/shared/lib/kanban.ts`'s existing tests)

**Interfaces:**
- Produces exactly the props named above; defaults keep every existing caller unchanged.
- `WorkState = { working: boolean; since: Date | null; busy: boolean; why: string | null }`.

- [ ] **Step 1:** For each pure helper, write its failing test (e.g. `digitKey('3', ['1','2','3','4','5'])` → `'3'`; non-digit → `null`; `laneOf(item, lanes)` places a Doc Req order in the Waiting lane's `docreq` column).
- [ ] **Step 2:** Run them — FAIL.
- [ ] **Step 3:** Implement helpers and the props; add Gallery cases.
- [ ] **Step 4:** Tests PASS; five gates; `npm run dev` → `/gallery` each case in light, dark and 390 px.
- [ ] **Step 5:** Commit `Grow the shared components the order page needs`.

### Task 3: The order page on the band

**Files:**
- Modify: `web/src/features/production/orders/detail/OrderDetailPage.tsx` (thin composer)
- Create: `web/src/features/production/orders/detail/WorkPanel.tsx`, `WaitingBand.tsx`, `OrderCharges.tsx`, `orderView.ts` (seed and server adapters to one view model), `activityFeed.ts`
- Test: `web/tests/domain/activityFeed.test.ts` (move `activityFeed()` to `src/domain/orders/` if a second feature reads it)
- Delete after the page no longer imports them: `OrderDetailsTab.tsx`, `OrderAssignmentTab.tsx`, `OrderHistoryTab.tsx`, `OrderNotesTab.tsx`, `OrderCountyLinksTab.tsx`, `OrderDocumentsTab.tsx`, `TabPicker.tsx`, `ServerAssignmentTab.tsx`, `ServerNotesTab.tsx` (their content moves into the sections; knip reports leftovers)

**Interfaces:**
- Consumes: `nextStep()` (Task 1); `PageHead {band, aside, copy}` and the band styles (visual-refresh Task 3); `Track`, `WorkButton`, `Seg`, `Timeline`, `Card collapsible`, `Due both`, `ActionBar`, `DecideButtons inline` (Task 2); `useServerMoves.ts` writes.
- Layout (spec section 4): band = number with copy, status chip, address, client · product · tier · file, due block in `aside` (ET, IST, time left; paused wording), `Track` rail with holders and `onPick` for `assign.manage`; body = work panel + Activity on the left, Charges, Order, Property and parties, County links, Turnaround, Fee (fees permission only) on the right; phone order: head, rail (scrolls), work panel, Activity, sections (collapsible), `ActionBar` with the primary action above `BottomNav`.
- `activityFeed(events, notes, costs, filter: 'all' | 'notes' | 'moves' | 'charges' | 'waiting'): FeedEntry[]` newest first; a charge entry carries kind, payee and amount.
- Old `?tab=` values map to section ids and scroll there (`details→order`, `assignment→rail`, `quality→work`, `costs→charges`, `history|notes→activity`, `county→links`, `documents→order`).
- QC panel: three `Seg` score rows, overall with band word (Excellent ≥ 4.5, Room to improve ≥ 4, else Needs attention), defect sentence field when any score ≤ 3, Rate & pass disabled with `why` until complete; first score starts the QC's timer (decision g) via `startWork`.
- RTS panel: rating lines, Start upload, then Mark sent with a delivery `Seg` (Email default).
- Holder Move to waiting and QC Send back render only when `nextStep()` offers them (they are offered once Tasks 6 and 7 land; until then only to `orders.move`).

- [ ] **Step 1:** Write `tests/domain/activityFeed.test.ts` (filters; newest first; a cost event shows kind, payee and amount) — FAIL.
- [ ] **Step 2:** Implement `activityFeed()`; PASS.
- [ ] **Step 3:** Build the page and the three feature-local pieces; keep panel input in state keyed by `order.id + stage` (Review Focus 1).
- [ ] **Step 4:** Update `scripts/journeys.mjs` and `scripts/flows-orders.mjs` where they click old tabs (they find controls by role and name).
- [ ] **Step 5:** Gates, then `npm run build && SMOKE_DEMO=true npm run smoke && npm run journeys && npm run flows:orders && npm run check:pricing && npm run look:guard` — all pass.
- [ ] **Step 6:** Commit `Rebuild the order page around the next step`.

### Task 4: Orders list, board and overview

**Files:**
- Modify: `web/src/features/production/orders/OrdersPage.tsx`, `ordersView.ts`, `OrdersBoard.tsx`, `orderBoard.ts`, `OrderPeek.tsx`
- Modify: `web/src/domain/orders/ordersFilter.ts` (`ORDER_PILLS` per role)
- Modify: `web/src/features/production/dashboard/` and `my-work/` (Waiting tile, Waiting on someone, My waiting orders)
- Test: `web/tests/domain/ordersFilter.test.ts` (views per role and counts)

**Interfaces:**
- Produces: `facetCounts()` and `matchesFilters(order, filters, viewer, now): boolean` in `src/domain/orders/ordersFilter.ts`; `pillsFor(viewer): OrderPill[]` — Staff `mine-now | waiting | coming | finished` (QC: `to-check` first), Lead `open | late | due-soon | waiting | nobody | delivered`, plus `charges-to-decide` with fees; `matchesPill(order, pill, viewer, now): boolean`.
- Columns (spec 8.1): Order, Property, Stage (+ checkpoint and on track / behind / sent back, or waiting line), With (holder + desk state), Due to client, Signals; `DataRow.tone` `late` / `waiting`; band head with `QuickViews` in `tabs`.
- Board: lanes In work and Waiting (spec 8.2); a drop on a waiting column returns `{ask}` with the reason form.
- Filters (spec 8.1 "Filters"): `FilterBar` gains `mode="chips"` (up to five facet chips always out, the rest under More), option counts from `facetCounts(orders, filters, facet): Record<string, number>` (counts with the other filters applied), removable `tags`, Clear all, "Showing N of M", sort, and `saveView(name)` kept in `tablePrefs.ts` per person; saved views join the band's tabs. Other screens keep the tucked default.

- [ ] **Step 1:** Failing tests for `pillsFor` and `matchesPill` (mine-now vs coming-to-me; waiting includes all five statuses; nobody = current stage has no holder), and for `facetCounts` (Due: Late counts 2 of the fixture's 5 while Stage = Typing leaves 1; With: Me resolves to the viewer) and `matchesFilters` (search matches client file number).
- [ ] **Step 2:** Implement; PASS; wire the screens.
- [ ] **Step 3:** Browser checks (as Task 3 Step 5).
- [ ] **Step 4:** Commit `Show orders by what each role needs next`.

### Task 5: Team — QC sees what the people they check are doing

**Files:**
- Create: `web/src/features/production/assignment/TeamPage.tsx` and `team.ts` (inside the existing `assignment` feature, beside the Desk tab it replaces; a new feature folder would need a `FEATURES` entry in `eslint.config.js`, which is closed to edits)
- Modify: `web/src/app/router.tsx` (route `/team`), `web/src/shared/lib/navMenu.ts` (item Team after My work, shown when the desk returns others), `web/src/app/badges.ts` (badge = Needs a look count), the Assignment Desk tab (becomes a link to `/team`), `web/src/domain/orders/desk.ts` (counts)
- Modify: `web/src/shared/ui/WorkDesk.tsx` only to share its row rendering; no new shared component
- Test: `web/tests/domain/desk.test.ts` (extend; `teamCounts` and `teamView` live in `src/domain/orders/desk.ts` so they are tested there)

**Interfaces:**
- Consumes: `useDesk()` / `GET /api/orders/desk` (built; role scope in `backend/src/titlecrm/modules/orders/desk.py`), `needsALook()`, `deskSort()`, `deskWords()`, `deskTone()`, `timeSummary()`; `PageHead {band, figures, tabs}`, `Kpis strip`.
- Produces: `teamCounts(rows: readonly DeskPerson[], now: Date): { working: number; look: number; idle: number; doneToday: number }` and `teamView(rows, view: 'look' | 'all' | 'working' | 'idle', now): DeskPerson[]` (Needs a look first, then `deskSort()`).
- The sidebar item shows only when the desk returns at least one person other than the viewer (QC, leads, owners); `/team` for anyone else shows the one-line note about their own status. Spec section 8.5 is the layout: head "Team · <department checked>", strip Working / Needs a look / Idle / Done today, views Needs a look · Everyone · Working · Idle, rows Person, Now, State, Checkpoint (IST, red when past), Today, Open order; Needs a look rows `tone: 'late'`; phone cards; polled every 60 s.

- [ ] **Step 1:** Failing tests: `teamCounts` on a fixture of five people (2 working on time, 1 idle 45m, 1 working past checkpoint, 1 off) → `{working: 3, look: 2, idle: 1, …}`; `teamView(rows, 'look')` lists the two needing a look, in `deskSort()` order.
- [ ] **Step 2:** Run `npx vitest run tests/domain/desk.test.ts` — FAIL; implement; PASS.
- [ ] **Step 3:** Build `TeamPage.tsx`, the route, the nav item and its badge; check as jp.ramesh (Search QC) on the real backend that Search people show with their orders, and as sathya.moorthy that the sidebar item is absent.
- [ ] **Step 4:** Browser checks; commit `Give QC a Team page of the people they check`.

### Task 6: Backend — waits table and holder waits (B1, B3)

**Files:**
- Create: `backend/migrations/versions/0063_order_waits.py`
- Modify: `backend/src/titlecrm/modules/orders/models.py` (`OrderWait`), `rules.py` (`own_move`), `schemas.py` (`WaitIn`, `WaitOut`, `OrderMove.wait`, `OrderOut.waiting`, `OrderDetail.waiting`), `service.py` (`move_order`), `router.py` (`POST /orders/{id}/wait/change`)
- Test: `backend/tests/orders/test_rules.py`, `backend/tests/flows/test_order_waits.py`, `backend/tests/migrations/test_migrations.py` (0063)

**Interfaces:**
- `order_waits` columns as spec B3; RLS by `tenant_id` like `order_costs`; partial unique index one open row per order (`ended_at is null`).
- `rules.own_move(state, statuses, to, holder, actor) -> Refusal | None` now allows: holder of the current stage → any exception status (reason required by the status's `needs_reason`); holder from an exception other than Fee Approval → back to `resume_status` when they hold that stage. Fee Approval keeps `orders.waiting_on_status`.
- `WaitIn = {waiting_on: Literal['client','county','accounts','lead'], follow_up_on: date | None, detail: dict[str, str]}`.
- Move into a wait inserts the open row; leaving closes it (`ended_at`, `ended_by_id`, `end_note` = the move's note).

- [ ] **Step 1:** Failing rule tests: holder → `docreq` allowed; holder → `feeapproval` allowed; holder off `feeapproval` refused `orders.waiting_on_status`; holder off `hold` to resume allowed; non-holder refused `orders.not_your_stage`.
- [ ] **Step 2:** `uv run pytest tests/orders/test_rules.py -q` — FAIL.
- [ ] **Step 3:** Implement rule; migration (squawk-clean); model; service; router; contract.
- [ ] **Step 4:** Flow tests in `test_order_waits.py`: holder sets Doc Req with follow-up → open wait, clock paused; holder resumes → wait closed, due moved by paused time; second concurrent resume → 409 `orders.status_changed` (Review Focus 5); lead takes off Fee Approval.
- [ ] **Step 5:** `uv run ruff check . && uv run mypy && uv run pytest -q` — PASS; `uv run python scripts/contract.py`.
- [ ] **Step 6:** Commit `Let stage holders set and lift waiting statuses`.

### Task 7: Backend — QC send back and the defect sentence (B2, B11)

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/rules.py` (`own_move`, `rate`), `service.py` (`rate_order`)
- Test: `backend/tests/orders/test_rules.py`, `test_ratings_rules.py`, `backend/tests/flows/test_qc_send_back.py`

**Interfaces:**
- `own_move`: holder of a QC stage may move to the stage it checks (`RATED_STAGES` pairing), reason required (`orders.reason_required` when blank).
- `rate(facts)` refuses `quality.defect_needs_note` (422, "Say what was wrong, with the field and the page, before you pass a defect.") when `is_defect(scores)` and `note` is blank.

- [ ] **Step 1:** Failing tests for both rules and a flow (Typing QC sends back to Typing with a reason → Typing reopens, holder alerted once Task 9 lands).
- [ ] **Step 2–4:** Implement; PASS; contract.
- [ ] **Step 5:** Commit `Let QC send work back and require the defect sentence`.

### Task 8: Backend — charges with approval (B4, B6)

**Files:**
- Create: `backend/migrations/versions/0064_order_charges.py` (columns on `order_costs`, `charge_approval_limit` on the company settings table, default `25.00`)
- Modify: `orders/models.py`, `schemas.py` (`CostCreate` gains `kind`, `payee`, `paid_how`, `has_receipt`; `CostOut.amount: Decimal | None`, `status`; `CostDecision`), `service.py` (`add_cost`, `remove_cost`, new `decide_cost`), `router.py` (`POST …/costs/{cost_id}/decide`), the permission catalogue (`orders.charges` in every production template), `modules/invoices` (approved billable charges become lines at cost)
- Test: `backend/tests/flows/test_order_charges.py`, `tests/migrations/test_migrations.py` (0064), `tests/permissions/` catalogue test

**Interfaces:**
- `add_cost` requires (`orders.charges` and holds the current stage) or the fees permission; over the limit → `status='needs_approval'`.
- `OrderDetail.costs`: everyone on the order, `amount` always set; `billable` omitted without fees; the fee and totals only with fees.
- `decide_cost(ctx, order_id, cost_id, body: CostDecision{approve: bool, billable: bool | None})`; deciding the charge the open Fee Approval wait points at resumes the order in the same transaction.

- [ ] **Step 1:** Failing flow tests: staff records $4.50 → recorded, sees amount; a colleague on the order sees the same row with its amount and no `billable`; the order's fee is still absent for staff; $28.00 → needs_approval; fees approves → order leaves Fee Approval; staff without the stage → 403; invoice for the month carries the approved billable charge at cost.
- [ ] **Step 2–4:** Implement; PASS; contract; web `orders.api.ts` zod follows.
- [ ] **Step 5:** Commit `Let staff record charges and accounts approve them`.

### Task 9: Backend — read fields, names, viewer block, activity, alerts (B5, B7–B10)

**Files:**
- Modify: `orders/queries.py`, `loading.py`, `schemas.py`, `router.py`; `reports` dashboard query; `notifications` producers
- Test: `backend/tests/flows/test_order_reads.py`, `test_orders_dashboard.py`, notification tests

**Interfaces:**
- `GET /api/orders`: filters `waiting=true`, `mine=now|later|finished`; row fields `holder_name`, `holder_state`, `sent_back`, `waiting`, `charge_count`, `charge_pending`.
- `GET /api/dashboard`: `waiting {count, oldest_started_at, overdue_follow_ups}`.
- `*_name` beside every account id on events, notes, ratings and stages.
- `OrderDetail.viewer {targets: [{code, kind, needs_reason}], may_start, may_note, may_rate, may_add_charge, refusals: {action: sentence}}`.
- Event kinds `note_added`, `charge_recorded`, `charge_decided`, `wait_started`, `wait_ended` (check-constraint migration `0065`, NOT VALID then VALIDATE); `OrderMove.rating` optional so Rate & pass is one transaction.
- Alerts: lead on holder wait; holder on someone else's resume or send back; fees holders on Fee Approval.

- [ ] **Step 1:** Failing tests per field and per alert.
- [ ] **Step 2–4:** Implement; PASS; contract.
- [ ] **Step 5:** Commit `Send the order page and list what they need to read`.

### Task 10: Switch the page onto the new server fields

**Files:**
- Modify: `web/src/domain/orders/orders.api.ts`, `orders.map.ts`, `useOrdersServer.ts`, `nextStep.ts` (prefer `viewer` when present; keep the local rule as the seed path), `useServerMoves.ts` (wait, send back, rate-with-move, charges), the Task 3 and 4 screens
- Test: `web/tests/domain/nextStep.test.ts` (server `viewer` wins), `tests/domain/ordersMap.test.ts`

**Interfaces:**
- `nextStep()` takes the server's `viewer` block when the order carries it and uses its refusal sentences verbatim.

- [ ] **Step 1:** Failing tests; implement; PASS.
- [ ] **Step 2:** Run against the real backend: `cd backend && scripts/dev.sh`, `VITE_API_URL=http://localhost:8000 npm run dev`, sign in as each keystone-test role (searcher sathya.moorthy, Search QC jp.ramesh, typist pavan.kumar, Typing QC damodaran.m, RTS gowthami.k, lead ashok.s, admin harry.whitfield) and walk ORD-00001 from Search to Sent, a Doc Req wait and resume, a send back, and a $28.00 charge to approval.
- [ ] **Step 3:** Browser checks; commit `Wire the order page to the server's moves, waits and charges`.

### Task 11: Clean up and record

**Files:**
- Modify: `web/scripts/pricing.mjs` (one exception: dollar figures inside the order page's Charges section and charge entries in Activity; the fee and every other route still fail, Review Focus 4), `web/CLAUDE.md` (order page section of invariant 3, the waits, charges and `nextStep()`), `docs/STATUS.md`, `TASKS.md`, `backend/TASKS.md`, `docs/open-decisions.md` (remove answered items; record decisions a–g in `backend/decisions/`)
- Move: `plans/orders-redesign.md` → `.superpowers/archive/plans/` when done

- [ ] **Step 1:** Full run: web gates + `npm run budget` + all browser checks + `npm run look:guard`; backend gates.
- [ ] **Step 2:** Commit `Record the orders redesign`.
