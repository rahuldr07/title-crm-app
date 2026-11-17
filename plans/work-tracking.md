# Work tracking ("who is working on what") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A worker presses Start on the stage they hold and Pause when they stop; QC sees, live, what each person whose work they check is doing, and leads and admins see the same for their department or the company.

**Architecture:** The "on it" mark is one column on `order_stages` (`working_since`), set only by the stage's holder, cleared by every write that takes the stage away from them, with one row per person at most (partial unique index). Every start and stop is an order event (`work_started`, `work_stopped` with a reason), so time spent per order is the sum of those spans and needs no second table. The desk is one read in the orders module that joins the stage marks, the order history (last action), the staff roster and attendance, scoped by role as below.

**Tech Stack:** Backend Python 3.14, FastAPI, SQLAlchemy 2.1, PostgreSQL RLS, Alembic, pytest. Front end React 19, TypeScript, zod/mini, TanStack Query, `DataTable`, vitest, Playwright scripts.

**Spec:** the owner's request of 17 Nov 2026 ("QCs can check whether the searchers are doing work, on what order they are working") and the reply that proposed this design and that the owner approved ("Okay proceed"). Decisions taken with that approval: QC and leads see the desk; idle after 30 minutes on shift with work waiting; Start is how a person says they are working; staff are told their status is visible.

## Global Constraints

- No comments in code, any folder (root `CLAUDE.md`). Commit messages: one short imperative line, no AI tag.
- Backend: `ctx.require(...)` first in every service and public query function; request text is `core.schemas.Text`; outside systems only from `jobs.py`; moments are `timestamptz`; staff zone `Asia/Kolkata`, client zone `America/New_York` (`backend/CLAUDE.md`).
- A new event kind goes in `rules.EventKind` and the `ck_order_events_kind` check, changed in the migration with `replace_check` as in `0056`.
- `contracts/openapi.yaml` is regenerated (`uv run python scripts/contract.py`) in the same commit as an API change; only additions, never a removed or renamed field (CI's oasdiff).
- Front end: every time on screen carries its zone (staff times `IST`); server-decided figures read `wallNow()`, never `now()`; a disabled control says why; no grey text; no money; screens from `src/shared/ui` only; a `.tsx` under 400 lines, a `.ts` under 300 (`web/CLAUDE.md`).
- Gates: backend `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest`; web `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`, then `SMOKE_DEMO=true npm run smoke`, `npm run journeys`, `npm run flows:orders`, `npm run check:pricing` against `npm run preview`.

## Who may do what (the role rules)

| Action | Who | Checked by |
|---|---|---|
| Start work on a stage | the stage's holder only (`assignee_id == ctx.user_id`), holding `orders.work` at any scope, while the order's status is that stage (`STAGE_OF_STATUS[order.status_code] == stage`, order not paused, not sent or cancelled) | `start_work()` |
| Pause own work | the person whose mark it is | `pause_work()` |
| Stop someone else's work | nobody by hand; it stops by itself when the stage is finished, moved off, put on hold, cancelled, reassigned or unassigned, or the person starts another stage | the writes listed in Task 2 |
| See one's own status | everyone with `orders.view` | `work_desk()` |
| See the people one checks (QC) | a member of department Q whose `qc_of_department_id` is department S sees the members of S. No extra permission: it follows from the QC department, which the owner edits under Company › Departments | `work_desk()` |
| See one's department (lead) | `assign.view` at department scope: members of the viewer's departments and of the departments those departments check | `work_desk()` |
| See everyone (ops, admin) | `assign.view` at company scope | `work_desk()` |
| What the desk shows | name, department, state, the order number and address being worked, since when, its checkpoint, last action (kind and time), queue counts. Never fees, never punch locations, never the kind of leave (only "on leave") | `DeskPersonOut` |

A Staff role that holds `assign.view` (no template does) is treated as a lead for the desk. Sales and Accounts hold neither a QC department nor `assign.view`, so they see only themselves.

## Review Focus

1. A holder starts Search on ORD-A, then Search QC on ORD-B is reassigned to them and they start that: the ORD-A mark must end with reason `switched`, and the unique index must never be hit (Task 1 test `test_starting_another_stage_stops_the_first`).
2. A lead reassigns a stage while its holder is working it: the old holder's mark ends with `reassigned`; the new holder is not shown as working (Task 2 test `test_reassigning_stops_the_old_holders_work`).
3. The order goes to Doc Req or Hold while worked: the mark ends with `held`, and Start is refused until it comes back (Task 2 test `test_hold_stops_work_and_start_waits_for_return`).
4. Two tabs press Start at once: the second sees the order locked and either succeeds as a no-op or ends the first; never a 500 (Task 1 test `test_start_twice_is_idempotent`).
5. A QC in two departments, or a department with no QC pairing: the desk lists the union, each person once, and an empty pairing shows only self (Task 3 test `test_qc_sees_the_union_of_checked_departments_once`).

---

## Phase 1 — Start, Pause and "being worked by"

### Task 1: The mark, the events and Start / Pause

**Files:**
- Create: `backend/migrations/versions/0062_work_marks.py`
- Modify: `backend/src/titlecrm/modules/orders/rules.py` (`EventKind`, `StopReason`, `work_refusal()`)
- Modify: `backend/src/titlecrm/modules/orders/models.py` (`OrderStage.working_since`, partial unique index)
- Modify: `backend/src/titlecrm/modules/orders/schemas.py` (`StageOut.working_since`)
- Create: `backend/src/titlecrm/modules/orders/work.py` (`start_work`, `pause_work`, `stop_marks`)
- Modify: `backend/src/titlecrm/modules/orders/router.py`
- Modify: `backend/src/titlecrm/core/database.py` (`SCHEMA_REVISION = "0062"`)
- Test: `backend/tests/orders/test_work_marks.py`, `backend/tests/migrations/test_migrations.py`

**Interfaces:**
- Produces: `rules.EventKind.WORK_STARTED = "work_started"`, `rules.EventKind.WORK_STOPPED = "work_stopped"`; `class StopReason(StrEnum)`: `paused, switched, finished, held, moved, reassigned, unassigned, cancelled, checked_out, shift_ended`; `rules.work_refusal(holder: UUID | None, me: UUID, stage: Stage, status: str, paused: bool) -> Refusal | None`; `async def stop_marks(ctx, rows: Iterable[OrderStage], reason: StopReason) -> None` (clears `working_since`, records one `work_stopped` event per row with `data={"stage", "reason", "started_at", "seconds"}`); `POST /api/orders/{order_id}/stages/{stage}/start -> OrderOut`; `POST /api/orders/{order_id}/stages/{stage}/pause -> OrderOut`; `StageOut.working_since: Instant | None`.

- [ ] **Step 1: Write the failing tests** in `tests/orders/test_work_marks.py`, using the flow helpers of `tests/flows/test_orders_staff_follow.py` (`Desk`, `add`, `staff`, `fetch`):
  - `test_holder_starts_and_pauses`: holder POSTs `start` → 200, `stage.working_since` is set and equals the event's `occurred_at`; history has `work_started` with `data.stage == "search"`; `pause` → `working_since` is null, history has `work_stopped` with `data.reason == "paused"` and `data.seconds >= 0`.
  - `test_only_the_holder_may_start`: another staff member → 403 `orders.not_your_stage`; an admin who does not hold the stage → 403 `orders.not_your_stage`.
  - `test_start_needs_the_order_on_that_stage`: holder of Typing while the order is on Search → 409 `orders.stage_not_current`; order sent → 409 `orders.stage_not_current`.
  - `test_starting_another_stage_stops_the_first`: start A, start B → A's `working_since` null, A's last event `work_stopped` reason `switched`, B set.
  - `test_start_twice_is_idempotent`: start, start again → 200, one `work_started` event only, `working_since` unchanged.
  - `test_pause_without_a_mark_is_a_no_op`: pause → 200, no event.
  - Migration test in `test_migrations.py`: after 0062 `order_stages.working_since` exists, `uq_order_stages_working` exists, `ck_order_events_kind` accepts `work_started`; downgrade removes them.

- [ ] **Step 2: Run** `uv run pytest tests/orders/test_work_marks.py -q` — expected: fails (404 on the routes).

- [ ] **Step 3: Implement.**
  - Migration `0062`: add `working_since timestamptz NULL`; `CREATE UNIQUE INDEX uq_order_stages_working ON order_stages (tenant_id, assignee_id) WHERE working_since IS NOT NULL`; `replace_check("order_events", "kind", ...)` with the seven kinds plus the two new ones; downgrade clears marks first, then reverses.
  - `work_refusal()` in `rules.py` returns `Refusal("orders.not_your_stage", ...)` when `holder != me`, `Refusal("orders.stage_not_current", "This order is not on that stage now; start it when it reaches you.")` when the status's stage differs or the order is paused.
  - `start_work(ctx, order_id, stage)`: `ctx.require("orders.work")`, `set_command("orders.start_work")`, `lock_order`, rows via `stages_of`; refuse via `work_refusal`; if the row is already marked return `present`; otherwise lock and stop the caller's other mark (`select ... where assignee_id == me and working_since is not null for update`) with `switched`, flush, set `working_since = ctx.now`, record `work_started`, return `present(ctx, order)`.
  - `pause_work(ctx, order_id, stage)`: `ctx.require("orders.work")`, the row must be the caller's (`orders.not_your_stage` otherwise); if marked, `stop_marks(..., paused)`.
  - Routes beside `assign_stage` in `router.py`, both `Command`.

- [ ] **Step 4: Run** the new tests and `tests/migrations` — expected: pass. Regenerate the contract; `git diff contracts/` shows only additions.

- [ ] **Step 5: Commit** — `Let a stage's holder start and pause work on it`.

### Task 2: Every write that takes a stage away ends its mark

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/service.py` (`_touch_stages`, `_apply`, `_place_by_hand`, `unassign_stage`, `cancel_order`)
- Test: `backend/tests/orders/test_work_marks.py`

**Interfaces:**
- Consumes: `stop_marks(ctx, rows, reason)` and `StopReason` from Task 1.

- [ ] **Step 1: Write the failing tests:**
  - `test_finishing_stops_work`: start Search, holder moves the order to Search QC → mark null, reason `finished`.
  - `test_hold_stops_work_and_start_waits_for_return`: start, a lead moves the order to `hold` → reason `held`; start again → 409 `orders.stage_not_current`; lead resumes → start → 200.
  - `test_moving_back_stops_work`: start Search QC, lead moves the order back to Search → Search QC mark ends with `moved`.
  - `test_reassigning_stops_the_old_holders_work`: start, lead reassigns to another → reason `reassigned`, new holder not marked.
  - `test_unassigning_stops_work`: reason `unassigned`.
  - `test_cancelling_stops_work`: reason `cancelled`.

- [ ] **Step 2: Run** — expected: fail (marks survive).

- [ ] **Step 3: Implement.** In `_touch_stages`, after the stage updates, every marked row whose stage is not the stage of the new status is stopped: reason `finished` when it is in `change.finish_stages`, `cancelled` when `change.status == CANCELED`, `held` when `change.paused_at` is set, `moved` otherwise. In `_place_by_hand` stop the row's mark with `reassigned` before `write(...)` when the holder changes; in `unassign_stage` with `unassigned` before `clear(row)`.

- [ ] **Step 4: Run** `uv run pytest tests/orders tests/flows -q` — expected: pass.

- [ ] **Step 5: Commit** — `End a work mark whenever its stage is taken away`.

### Task 3 (front end): Start, Pause and the "being worked" line

**Files:**
- Modify: `web/src/domain/orders/orders.api.ts` (`startWork`, `pauseWork`; `working_since` on the stage schema)
- Modify: `web/src/domain/orders/orders.map.ts` (`ServerStage.workingSince: Date | null`)
- Modify: `web/src/data/types.ts` (`ServerStage.workingSince`)
- Modify: `web/src/domain/orders/useOrderWrites.ts` (or the file that holds `useOrderWrites`: `start(o, stage)`, `pause(o, stage)` on the group queue)
- Create: `web/src/features/production/my-work/WorkButton.tsx`
- Modify: `web/src/features/production/my-work/ServerMyWork.tsx`, `serverQueue.ts` (worked row first)
- Modify: `web/src/features/production/orders/detail/OrderDetailPage.tsx` (the line under the step line)
- Test: `web/tests/domain/orders.map.test.ts`, `web/tests/domain/orderWrites.server.test.ts`

**Interfaces:**
- Produces: `startWork(uuid: string, stage: string): Promise<WireOrder>`, `pauseWork(uuid: string, stage: string): Promise<WireOrder>`; `workingStage(o: Order): ServerStage | null` in `orders.map.ts`.

- [ ] **Step 1: Failing tests:** `orders.map` maps `working_since` to a `Date` and `null` to `null`; `workingStage()` returns the marked stage; the write test posts to `/orders/{uuid}/stages/search/start` and invalidates the orders key.
- [ ] **Step 2: Run** `npx vitest run tests/domain/orders.map.test.ts tests/domain/orderWrites.server.test.ts` — fail.
- [ ] **Step 3: Implement.** `WorkButton` shows **Start** (primary, outline when another row is on) or **Pause** with a running `mm:ss`/`h:mm` timer from `workingSince` against `wallNow()`, refreshed every 30 s; disabled with `why` when the order is not on that stage ("This order is not on your stage now."). My work: the worked row is first and carries `is-flagged`-style emphasis via `className`; the queue column "Your stage" gains the button (pinned end, 44 px on phone). Order page: "Being worked by {You | name} since {h:mm AM IST} · {elapsed}" under the step line when a stage is marked; nothing when none. My work sub line gains: "Your status (working, idle) is visible to QC and your lead."
- [ ] **Step 4: Run** the five web gates, then smoke, journeys, flows:orders, check:pricing — pass. Check as `uma.sankar` on `keystone-test` (Start, timer, Pause; history shows both events) at 1440 and 390 px.
- [ ] **Step 5: Commit** — `Add Start and Pause to My work and show who is working an order`.

## Phase 2 — The desk

### Task 4: Names on stages (also fixes the Owners column)

**Files:** Modify `backend/src/titlecrm/modules/orders/schemas.py` (`StageOut.assignee_name: str | None`), `loading.py` (`shape` takes names from `staff.colleagues` for the assignee ids of the rows shaped, one query per list); web `orders.api.ts`, `orders.map.ts` (owner initials from `assignee_name`, replacing "not on the server yet" in `OrdersPage`). Test: extend `test_staff_see_every_order_but_never_its_money` with `stage["assignee_name"]` equal to the holder's staff name.

- [ ] Failing test → implement → `uv run pytest tests/flows tests/orders -q` and web gates pass → commit `Name each stage's holder on the order`.

### Task 5: `GET /api/orders/desk`

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/rules.py` (`DeskState`, `IDLE_AFTER = timedelta(minutes=30)`, `desk_state()`)
- Create: `backend/src/titlecrm/modules/orders/desk.py` (`work_desk`)
- Modify: `backend/src/titlecrm/modules/orders/schemas.py` (`DeskOut`, `DeskPersonOut`, `DeskWorkOut`, `DeskFilter`)
- Modify: `backend/src/titlecrm/modules/attendance/queries.py` and `__init__.py` (export `shift_states(ctx, members: Collection[UUID]) -> dict[UUID, ShiftState]`, `ShiftState = Literal["on", "break", "off", "leave"]`, no `require`: the caller checked)
- Modify: `backend/src/titlecrm/modules/orders/router.py`
- Test: `backend/tests/orders/test_work_desk.py`

**Interfaces:**
- Produces: `GET /api/orders/desk?department_id=<uuid?>` → `DeskOut{as_of: Instant, departments: list[{id, name}], people: list[DeskPersonOut]}`; `DeskPersonOut{account_id, name, department_ids, state: "working"|"idle"|"waiting"|"break"|"off"|"leave"|"done", working: DeskWorkOut | None, last_action_at: Instant | None, last_action: str | None, to_do: int, behind: int, finished_today: int}`; `DeskWorkOut{order_id, number, address, stage, since, checkpoint_at}`.
- `desk_state(shift, working, to_do, last_action_at, now) -> DeskState`: `leave` / `off` / `break` from the shift; `working` when marked; `done` when on shift, nothing to do; `idle` when on shift, `to_do > 0` and nothing started or done for `IDLE_AFTER`; `waiting` otherwise (on shift, has work, active within 30 min).
- Who is listed follows the role table: self always; QC pairing through `Department.qc_of_department_id`; `assign.view` department or company scope. A `department_id` the caller may not see → 403 `orders.desk_not_yours`.
- `last_action`: the newest of the person's `order_events` today (actor = them) as `"{kind} · {number}"`.
- Before writing `attendance` exports, check `uv run lint-imports` and that `attendance` does not import `orders`; if it does, move `shift_states` behind `core.jobs`-free plain query in `staff` instead.

- [ ] **Step 1: Failing tests:** `test_staff_see_only_themselves`; `test_search_qc_sees_search_people` (JP sees Uma and Sathya, not Typing people); `test_qc_sees_the_union_of_checked_departments_once`; `test_lead_sees_their_department`; `test_admin_sees_everyone`; `test_a_department_out_of_reach_is_refused`; `test_states` (working with order number and address; idle after 31 minutes on shift with work; break; leave shows only `leave`); `test_desk_never_shows_fees` (no key containing `fee` in the payload).
- [ ] **Step 2: Run** — fail. **Step 3:** implement as above, `ctx.require("orders.view")` first, four queries at most (people, marks with orders, today's events, queue counts) plus attendance. **Step 4:** tests and the gate pass, contract additions only. **Step 5: Commit** — `Add the work desk: who is working on what, by role`.

### Task 6 (front end): The desk

**Files:** Create `web/src/domain/orders/desk.api.ts` (schema + `fetchDesk`), `web/src/domain/orders/desk.ts` (`deskWords(state)`, `deskTone(state)`, `needsALook(p)`), `web/src/shared/ui/WorkDesk.tsx` (the table, used by two features); modify `ServerMyWork.tsx` (a "Search desk" section, titled by the checked department, shown when the desk lists anyone but self) and the server Assignment page (a "Desk" tab for `assign.view`). Test `web/tests/domain/desk.test.ts`.

- [ ] Failing tests for `deskWords`/`needsALook` (idle, over checkpoint, working) → implement: `DataTable` with columns Person, State (`Pill`-style chip: Working green, Idle amber, Over checkpoint red, Break/Off/Leave neutral, Done), Order (number with copy, address), Since, Checkpoint (`Due` style, IST), Last action, To do · Behind · Done today; quick views **All / Needs a look**; `mobile="cards"`; polls every 60 s with `poll: true`; empty text "Nobody on shift in {department} yet." → web gates and browser scripts pass; check as `jp.ramesh` (sees Search), `ashok.s` (lead), `harry.whitfield` (all) at 1440 and 390 px → commit `Show QC and leads the work desk`.

## Phase 3 — Alerts and time spent

### Task 7: Marks end with the shift

**Files:** `backend/src/titlecrm/modules/attendance/service.py` (on check-out, `core.jobs.defer("orders.stop_work", account_id=..., reason="checked_out")`), `backend/src/titlecrm/modules/orders/jobs.py` (`stop_work` job; a nightly `stop_stale_marks` that ends marks older than 12 hours with `shift_ended`). Tests: check-out ends the mark; a 13-hour-old mark ends at the nightly run. Commit `End work marks at check-out and overnight`.

### Task 8: Idle and over-checkpoint alerts

**Files:** `backend/src/titlecrm/modules/notifications/jobs.py` (a 10-minute job: for each person `idle` for 30 minutes or working past the stage checkpoint, notify the QC members of the department that checks theirs and the department's `assign.view` holders, once per person per state per day), notification kinds `work.idle`, `work.over_checkpoint` with in-app and email preferences. Tests: one alert, not repeated; staff themselves are not alerted about themselves. Commit `Alert QC and leads to idle work and work past its checkpoint`.

### Task 9: Time spent

**Files:** `backend/src/titlecrm/modules/orders/queries.py` (`time_spent(ctx, PersonRange)`: sum of `work_stopped.data.seconds` by person, stage and day, own / department / company by `quality.view` scope as performance is today); web `ServerPerformance` adds "Time worked" and Reports › By staff adds "Hours on orders". Tests: two spans summed; a span crossing midnight IST split by day. Commit `Report time worked per person and stage`.

## Docs to update with the work

- `backend/ARCHITECTURE.md`: the mark, the stop reasons, the desk scope rule (in the orders and permissions sections).
- `web/CLAUDE.md`: the desk and Start/Pause in invariant 3's Orders paragraph.
- `docs/STATUS.md` after each phase.
