# Orders redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the order page and the Orders list easy for each role to move, rate and finish work: one clear next step per person, QC able to see what the people they check are doing (Team now), holders able to set waiting statuses, QC sending work back, staff recording charges everyone on the order can see, and the whole thing working on a phone.

**Architecture:** One pure function, `nextStep()`, decides what each viewer sees and may do; the page renders it with existing shared components enhanced as the spec's section 12.2 lists, inside the navy band from `plans/visual-refresh.md`. Front-end phases ship first on what the server already sends; the backend then adds QC send-back, charges everyone sees, the defect sentence and the read fields, each switched on in the page as it lands. Holder waits, department access and the one QC score come from `plans/configurable-workflow.md`, which this plan is fitted to.

**Tech Stack:** React 19 + TanStack Query + zod/mini (web); FastAPI + SQLAlchemy async + Alembic + PostgreSQL RLS + procrastinate (backend); vitest, pytest, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-17-order-page-redesign-design.md` (sections 4 to 15 are the source of every rule below), as changed by `docs/superpowers/specs/2026-11-18-configurable-workflow-design.md` (waits, access, one score, no approvals). Mockup: https://claude.ai/artifact/BH2H8UggiA7ZA8nvUfjkry. Depends on `plans/visual-refresh.md` Tasks 1 to 8 (tokens, band, strip, tabs, panels, fields).

## Global Constraints

- The Commitment report is not touched (`web/src/features/production/commitment/`), and `npm run look:guard` passes after every task.
- No documents, findings, instruments or typed report in the app; the search lives in the shared box (owner, 17 Nov 2026).
- QC is one score: 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good (the company's words); a score at or under the defect line (seed 3) is a defect; a defect needs "What was wrong: field and page"; nobody rates their own work.
- Everyone who can open an order sees its charges and their amounts (owner, 17 Nov 2026, "for now"); the client's fee, the fee + charges total and billable stay behind the fees permission. Nobody approves a charge or a fee: no limit, no approval, no decision (owner, 18 Nov 2026); recording a charge never moves an order.
- Waiting statuses: Doc Req, Clarification, Fee Approval, Eff Date, Hold, an ordinary set. Who may set and lift each at each stage is the company's waiting grid (`plans/configurable-workflow.md`); the seed lets Search and Search QC holders set and lift all five and Typing, Typing QC and RTS holders none; leads set and lift any; a reason when the status needs one; no follow-up date; the lead is told.
- RTS delivery methods: Email (default), Qualia, Titleflow.
- Every time carries its zone (ET for client, IST for staff); dates through `fmtDT()` with `Zone`.
- Backend: rules in `rules.py` as pure functions; refusals are problem+json with a code; migrations pass squawk (`NOT VALID` then `VALIDATE` for checks); `uv run python scripts/contract.py` after any schema change, and the web zod schemas follow; import-linter edges declared in `ARCHITECTURE.md` and `tests/architecture/dependencies.py`.
- Web: no feature tests (tests live in `tests/repo`, `tests/domain`, `tests/lib`); logic in a `.ts` beside its page; files under 400 / 300 lines; screens use shared components only.
- No comments in code; one-line imperative commits, no AI tag; pull before push; never push unless asked.
- Gates per task: web `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`; backend `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest` (from `backend/`, as `backend/CLAUDE.md` lists it). Browser checks after each web phase: `SMOKE_DEMO=true npm run smoke`, `npm run journeys`, `npm run flows:orders`, `npm run check:pricing`, `npm run look:guard`.

## Execution order across both plans

This plan and `plans/configurable-workflow.md` (WF) run in this order; a later step may start once the steps it names are merged.

1. Tasks 1 and 2 — done.
2. **Task 2b** — before Task 3 finishes (Task 3 renders what `nextStep()` offers).
3. **Tasks 3, 4, 5** — web; Task 3's QC panel and charges as amended below.
4. **WF 1** (configuration tables, `GET /api/workflow`, revision 0063).
5. **WF 2** (one score, 0064), then **Task 7** (send back and the defect sentence on one score).
6. **WF 3** (holder waits by the grid, 0065) — in place of Task 6.
7. **WF 4** (works and sees).
8. **Task 8** (charges everyone sees, 0066) — any time after WF 3; it does not touch the workflow.
9. **WF 5** (`POST /api/workflow/change`).
10. **Task 9** (read fields, viewer block, alerts, 0067) — after WF 3 and WF 4.
11. **WF 6** (`useWorkflow()`) — after WF 1 and Task 2b; then **WF 7** (order screens read it) — after Tasks 3 and 4.
12. **Task 10** (switch onto server fields) — after Task 9 and WF 7.
13. **WF 8** (Company › Workflow editor) — after WF 5 and WF 6; **WF 9** (quality screens, one score) — after WF 2 and WF 6.
14. **Task 11**, then **WF 10** (record both).

## Review Focus

1. **A stale order (409) while a panel is open** — the page refetches and `nextStep()` re-derives; the half-typed note or scores survive. Task 3 keeps panel input in component state keyed by order id and stage, and `tests/domain/nextStep.test.ts` covers the re-derived step after a status change.
2. **The holder on leave or nobody on the stage** — the lead's primary becomes Assign and the holder panel never shows to an empty holder. Covered in Task 1's tests (`nobody holds the stage`).
3. **A QC who also worked the stage it checks** (rule r4) — Rate & pass is never offered; the line says why. Task 1 test `self-review is refused with the sentence`.
4. **The client's fee leaking with the charges** — charge amounts are open to everyone on the order, but the fee and the fee + charges total are not. Task 11 narrows `check:pricing`'s exception to the Charges section and charge entries in Activity, and keeps a case that fails on the fee.
5. **Waiting order resumed by someone else while the holder has the page open** — the holder's panel flips from the waiting band back to Start; the server refuses a second resume with `orders.status_changed`. `plans/configurable-workflow.md` Task 3 has the flow test for the double resume.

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

### Task 2b: `nextStep()` reads the waiting grid and prints one score

**Files:**
- Modify: `web/src/domain/orders/nextStep.ts`, `web/src/data/workflow.ts`
- Test: `web/tests/domain/nextStep.test.ts`

**Interfaces:**
- Produces in `src/data/workflow.ts` (seed values until `useWorkflow()` lands in `plans/configurable-workflow.md` Task 6, which reads them as its seed):
  ```ts
  export type WaitWho = 'holder' | 'department'
  export type WaitGrid = Readonly<Partial<Record<string, Readonly<Partial<Record<string, WaitWho>>>>>>
  export const WAITS: WaitGrid
  export const SCALE: readonly string[]
  ```
  `WAITS` is the owner's table, keyed stage → server status code: `search` and `search_qc` each `{ hold, doc_req, fee_approval, eff_date, clarification }: 'holder'`; nothing for `typing`, `typing_qc`, `rts`. `SCALE` is `['Critical', 'Non critical', 'MIS', 'Average', 'Good']`.
- Changes in `nextStep.ts`:
  - `StepContext` gains `waits?: WaitGrid` (default `{}`: leads only, so the server path keeps today's behaviour until the workflow plan's Task 3 lets holders wait), `works?: ReadonlySet<string>` (stages the viewer's departments work) and `scale?: readonly string[]` (default `SCALE`); `rated` scores are one integer 1 to 5.
  - `StepAction` gains `codes?: readonly string[]` on `wait`: the statuses the viewer may set now, server codes in `WAITING`'s order. A helper `waitCodes(stage, viewer, ctx, holds: boolean): string[]` returns every `WAITING` code for `orders.move`, else the codes whose cell is `holder` (when `holds`) or `department` (when `ctx.works` has the stage).
  - `workActions`, `rateStep` and the RTS branch of `holderStep` offer `wait` ("Move to waiting", with `codes`) when `waitCodes(...)` is not empty, in place of `v.caps.has('orders.move')`.
  - `viewStep` offers `wait` to a viewer who does not hold the stage when a `department` cell lets them (`waitCodes(stage, v, ctx, false)`).
  - `waitingStep`: `FEE_APPROVAL` and its special cases go. The viewer may lift when they lead, or `waitCodes(from, v, ctx, holds)` includes the current code. A holder who may lift gets `resume` "It is in: resume {stage}" (primary) and, when other codes are allowed, `wait` "Switch waiting status" with those codes; a lead who does not hold gets `resume` "Take off waiting" (primary) and `move-to`; anyone else nothing.
  - `ratingLine` prints `{Stage} rated {score} ({word}) by {name}`, the word from `scale[score - 1]`.

- [ ] **Step 1: Change and add the tests** (`WAITS` imported from `@/data/workflow`):

```ts
it('a Search holder is offered the five waits from the grid', () => {
  const s = nextStep(orderAt('search', { holder: SATHYA }), viewer(SATHYA), NOW, { waits: WAITS })
  expect(keys(s)).toEqual(['start', 'finish', 'wait'])
  expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification'])
})
it('a Typing holder is offered no wait', () => {
  expect(keys(nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN), NOW, { waits: WAITS }))).toEqual(['start', 'finish'])
})
it('a Search QC holder is offered waits without orders.move', () => {
  const s = nextStep(orderAt('sq', { holder: JP, worked: { search: SATHYA } }), viewer(JP, ['quality.rate']), NOW, { waits: WAITS })
  expect(keys(s)).toEqual(['rate-pass', 'start', 'wait'])
})
it('the Search holder takes Fee Approval off', () => {
  const s = nextStep(orderAt('fee', { holder: SATHYA, resume: 'search' }), viewer(SATHYA), NOW, { waits: WAITS })
  expect(primary(s)).toMatchObject({ key: 'resume', label: 'It is in: resume Search' })
  expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold', 'doc_req', 'eff_date', 'clarification'])
})
it('a Department cell offers the wait to a worker of the stage who does not hold it', () => {
  const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(OTHER), NOW, { waits: { typing: { hold: 'department' } }, works: new Set(['typing']) })
  expect(s.actions).toEqual([expect.objectContaining({ key: 'wait', codes: ['hold'] })])
})
```
  and change: `offers Move to waiting only with orders.move` becomes `without the grid, Move to waiting needs orders.move` (no `waits`; unchanged assertions); `a holder without orders.move cannot take it off` keeps its assertion with no `waits` and is renamed `without the grid, a holder cannot take it off`; `the holder cannot take Fee Approval off` is replaced by the Fee Approval test above; `a lead can take any off, Fee Approval included` expects `primary(s)?.label` `'Take off waiting'`; the RTS lines become `'Search rated 4 (Average) by JP Ramesh · Typing is not rated yet'` (`rated: { search: { score: 4, … } }`) and `'Search rated 4 (Average) by JP Ramesh · Typing rated 5 (Good) by Damodaran M'`.
- [ ] **Step 2:** `npx vitest run tests/domain/nextStep.test.ts` — FAIL.
- [ ] **Step 3:** Implement as above; no I/O; no new literal list of stages or statuses outside `nextStep.ts`'s existing constants and `src/data/workflow.ts`.
- [ ] **Step 4:** PASS; the five gates.
- [ ] **Step 5:** Commit `Offer waits from the waiting grid and print one QC score`.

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
- QC panel: one `Seg` of 1 to 5 with the company's words as captions (`StepContext.scale`, seed `SCALE`), the field "What was wrong: field and page" when the score is at or under the defect line (`useQualityServer().defectAt`, seed 3), Rate & pass disabled with `why` until there is a score and, on a defect, the sentence; the first score starts the QC's timer (decision g) via `startWork`. Until Task 10 it posts the score as `accuracy`, `completeness` and `format` alike, which the server reads as one score before and after `plans/configurable-workflow.md` Task 2.
- RTS panel: rating lines, Start upload, then Mark sent with a delivery `Seg` (Email default).
- Move to waiting renders only from `nextStep()`'s `wait` action and lists only its `codes`; the page decides nothing about who may wait. QC Send back renders only when `nextStep()` offers it (once Task 7 lands; until then only to `orders.move`).
- Charges (`OrderCharges.tsx`): every charge with kind, payee, amount, who recorded it and when, to everyone on the order; no status pill, no approval, no decide buttons; the fee and billable only with the fees permission.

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
- Produces: `facetCounts()` and `matchesFilters(order, filters, viewer, now): boolean` in `src/domain/orders/ordersFilter.ts`; `pillsFor(viewer): OrderPill[]` — Staff `mine-now | waiting | coming | finished` (QC: `to-check` first), Lead `open | late | due-soon | waiting | nobody | delivered`, `matchesPill(order, pill, viewer, now): boolean`. No charges-to-decide view: nobody decides a charge.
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

### Task 6: Holder waits — moved

Built as `plans/configurable-workflow.md` Task 3 ("Holder waits by the waiting grid"): the `order_waits` table (B3 without `follow_up_on` and `detail`), `own_move` reading the company's waiting grid, `OrderMove.waiting_on`, `OrderOut.waiting`, and the double-resume flow test of Review Focus 5. Nothing is built here.

### Task 7: Backend — QC send back and the defect sentence (B2, B11)

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/rules.py` (`own_move`, `rate`), `service.py` (`rate_order`)
- Test: `backend/tests/orders/test_rules.py`, `test_ratings_rules.py`, `backend/tests/flows/test_qc_send_back.py`

**Interfaces:**
- `own_move`: holder of a QC stage may move to the stage it checks (`RATED_STAGES` pairing), reason required (`orders.reason_required` when blank).
- `rate(facts)` refuses `quality.defect_needs_note` (422, "Say what was wrong, with the field and the page, before you pass a defect.") when `is_defect(score, threshold)` and `note` is blank (one score, `plans/configurable-workflow.md` Task 2, which runs first).

- [ ] **Step 1:** Failing tests for both rules and a flow (Typing QC sends back to Typing with a reason → Typing reopens, holder alerted once Task 9 lands).
- [ ] **Step 2–4:** Implement; PASS; contract.
- [ ] **Step 5:** Commit `Let QC send work back and require the defect sentence`.

### Task 8: Backend — charges everyone sees (B4, B6)

**Files:**
- Create: `backend/migrations/versions/0066_order_charges.py` (columns on `order_costs`; `orders.charges` through `helpers.add_capabilities()` in every production template)
- Modify: `orders/models.py`, `schemas.py` (`CostCreate` gains `kind`, `payee`, `paid_how`, `has_receipt`; `CostOut` gains those, `recorded_by_id`, `recorded_by_name`), `service.py` (`add_cost`, `remove_cost`), `modules/invoices` (billable charges become lines at cost)
- Test: `backend/tests/flows/test_order_charges.py`, `tests/migrations/test_migrations.py` (0066), `tests/permissions/` catalogue test

**Interfaces:**
- `add_cost` requires (`orders.charges` and holds the current stage) or the fees permission; a charge is recorded as sent, with no limit, no status, no approval and no decision; it never moves the order.
- `OrderDetail.costs`: everyone on the order, `amount` always set; `billable` only with fees (set by fees holders, default as today); the fee and totals only with fees.

- [ ] **Step 1:** Failing flow tests: staff records $4.50 → recorded, sees the amount; a colleague on the order sees the same row with its amount and no `billable`; the order's fee is still absent for staff; $280.00 is recorded the same way and the order's status does not change; staff without the stage → 403; the month's invoice carries the billable charge at cost.
- [ ] **Step 2–4:** Implement; PASS; contract (additive); web `orders.api.ts` zod follows.
- [ ] **Step 5:** Commit `Let staff record charges everyone on the order sees`.

### Task 9: Backend — read fields, names, viewer block, activity, alerts (B5, B7–B10)

**Files:**
- Modify: `orders/queries.py`, `loading.py`, `schemas.py`, `router.py`; `reports` dashboard query; `notifications` producers
- Test: `backend/tests/flows/test_order_reads.py`, `test_orders_dashboard.py`, notification tests

**Interfaces:**
- `GET /api/orders`: filters `waiting=true`, `mine=now|later|finished`; row fields `holder_name`, `holder_state`, `sent_back`, `waiting`, `charge_count`.
- `GET /api/dashboard`: `waiting {count, oldest_started_at}`.
- `*_name` beside every account id on events, notes, ratings and stages.
- `OrderDetail.viewer {targets: [{code, kind, needs_reason}], may_start, may_note, may_rate, may_add_charge, refusals: {action: sentence}}`; `targets` are what `own_move` allows, so the waits follow the company's grid (`plans/configurable-workflow.md` Tasks 3 and 4 run first).
- Event kinds `note_added`, `charge_recorded`, `wait_started`, `wait_ended` (check-constraint migration `0067`, NOT VALID then VALIDATE); `OrderMove.rating` optional (one score) so Rate & pass is one transaction.
- Alerts: lead on holder wait; holder on someone else's resume or send back. No alert on Fee Approval: it is an ordinary wait.

- [ ] **Step 1:** Failing tests per field and per alert.
- [ ] **Step 2–4:** Implement; PASS; contract.
- [ ] **Step 5:** Commit `Send the order page and list what they need to read`.

### Task 10: Switch the page onto the new server fields

**Files:**
- Modify: `web/src/domain/orders/orders.api.ts`, `orders.map.ts`, `useOrdersServer.ts`, `nextStep.ts` (prefer `viewer` when present; keep the local rule, fed by `useWorkflow()`, as the seed path), `useServerMoves.ts` (wait with `waiting_on`, send back, rate-with-move posting `score`, charges), the Task 3 and 4 screens
- Test: `web/tests/domain/nextStep.test.ts` (server `viewer` wins), `tests/domain/ordersMap.test.ts`

**Interfaces:**
- `nextStep()` takes the server's `viewer` block when the order carries it and uses its refusal sentences verbatim.

- [ ] **Step 1:** Failing tests; implement; PASS.
- [ ] **Step 2:** Run against the real backend: `cd backend && scripts/dev.sh`, `VITE_API_URL=http://localhost:8000 npm run dev`, sign in as each keystone-test role (searcher sathya.moorthy, Search QC jp.ramesh, typist pavan.kumar, Typing QC damodaran.m, RTS gowthami.k, lead ashok.s, admin harry.whitfield) and walk ORD-00001 from Search to Sent, a Doc Req wait set and lifted by sathya.moorthy, a send back, and a charge that every one of them sees.
- [ ] **Step 3:** Browser checks; commit `Wire the order page to the server's moves, waits and charges`.

### Task 11: Clean up and record

**Files:**
- Modify: `web/scripts/pricing.mjs` (one exception: dollar figures inside the order page's Charges section and charge entries in Activity; the fee and every other route still fail, Review Focus 4), `web/CLAUDE.md` (order page section of invariant 3, the waits, charges and `nextStep()`), `docs/STATUS.md`, `TASKS.md`, `backend/TASKS.md`, `docs/open-decisions.md` (remove answered items; record decisions a–g in `backend/decisions/`)
- Move: `plans/orders-redesign.md` → `.superpowers/archive/plans/` when done

- [ ] **Step 1:** Full run: web gates + `npm run budget` + all browser checks + `npm run look:guard`; backend gates.
- [ ] **Step 2:** Commit `Record the orders redesign`.
