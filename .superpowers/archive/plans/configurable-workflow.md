# Configurable workflow (phases 1 to 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each company set, per stage, which waiting statuses a holder may set and lift, whether a reason is required, which departments work and see each stage, and the five QC words, with QC given as one score, while the five stages stay fixed.

**Architecture:** Three company tables (`waiting_rules`, `stage_access`, `workflow_settings`) and two grown ones (`order_statuses`, ratings) in the backend's `company` and `orders` modules; `rules.py` receives them as frozen dataclasses and never loads them. `GET /api/workflow` serves the whole configuration, `POST /api/workflow/change` saves it whole against a version. The web reads it through one reader, `useWorkflow()`, on the seed and server paths alike, and Company › Workflow edits it.

**Tech Stack:** FastAPI + SQLAlchemy 2.1 async + Alembic + PostgreSQL RLS (backend, Python 3.14, uv); React 19 + TanStack Query + zod/mini (web); pytest, vitest, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-18-configurable-workflow-design.md` (sections 0, 2 and 3 are the source of every rule below). Execution order with `plans/orders-redesign.md`: that plan's "Execution order across both plans" section; this plan's Task 3 replaces its Task 6.

## Global Constraints

- The five stages, their codes (`search`, `search_qc`, `typing`, `typing_qc`, `rts`), their order and who checks whom stay fixed: no `workflow_stages` table, no stage add, reorder or retire (spec section 8).
- Seed every company with: Search and Search QC holders may set and lift `hold`, `doc_req`, `clarification`, `eff_date`, `fee_approval`; Typing, Typing QC and RTS none; all five need a reason and pause the clock; waits on Doc Req client, Clarification client, Eff Date county, Hold lead, Fee Approval client; each department works the stage with its code; Search QC sees Search, Typing QC sees Typing; words 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good.
- Leads (`orders.move`) may set and lift any active waiting status at any stage; the grid binds holders and department members only. Nobody, lead included, enters a retired status.
- Nobody approves a fee or a charge; Fee Approval is an ordinary waiting status. Nothing is deleted: statuses are retired and reactivated. No follow-up date.
- QC is one score 1 to 5; a score at or under the defect line (seed 3) is a defect and needs "What was wrong: field and page"; nobody rates their own work; a three-criteria rating's score is the least of the three, and the three stay stored.
- Backend: rules in `rules.py` as pure functions over frozen dataclasses, importing only the standard library and `core.money`, `core.dates`, `core.refusal`, `core.floors`; a service starts with `ctx.require(...)` and never commits; request text is `core.schemas.Text`; refusals are problem+json with a code; tables through `company_table()` with RLS by `tenant_id`; a new module edge goes in `ARCHITECTURE.md` and `tests/architecture/dependencies.py` (none is needed: `orders` and `assignment` read `company` and `staff` through their `__init__.py`).
- Migrations pass squawk: a check is added `NOT VALID` then `VALIDATE`d; a column becomes `NOT NULL` through a validated check. Revision ids are taken in execution order (the numbers below assume the order in `plans/orders-redesign.md`); `test_the_code_expects_the_latest_revision` catches a clash.
- After any API change run `uv run python scripts/contract.py` from `backend/`; every change in this plan is additive and oasdiff stays green. The stage enum stays an enum.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest`.
- Web gates (from `web/`): `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`; after a screen changes: `npm run build && SMOKE_DEMO=true npm run smoke && npm run journeys && npm run flows:orders && npm run check:pricing && npm run look:guard`.
- The Commitment report (`web/src/features/production/commitment/`) is not touched and `npm run look:guard` prints 8 of 8 unchanged after every web task. The seed keeps its status codes (`commitment.ts` reads `canc`); `clients.map.ts`'s table is the one place seed and server codes meet.
- Every screen meets `.superpowers/sdd/orders-redesign/ui-quality-bar.md`: one fact per cell, no monospace dates, zone once in a header, no placeholder clutter, read as text and edit on Edit, one primary button, 8 px rhythm, colour only for state, one pill style, card lists at 390 px.
- Web: no feature tests (tests live in `tests/repo`, `tests/domain`, `tests/lib`); logic in a `.ts` beside its page; files under 400 / 300 lines; shared components only; a server group follows invariant 3 (`*.api.ts`, `*.map.ts`, a store with `server`, `caps`, `unread`, a `use*Server()` mounted in `src/app/ServerSync.tsx`).
- No comments in code in any folder (only the directives `web/CLAUDE.md` lists); commits are one short imperative line, no body unless needed, no trailer, no tool named; pull before push; never push unless asked.

## Review Focus

1. **Two admins save the editor at once.** The second save gets 409 `workflow.version_changed`, the editor says someone else saved, reloads, and nothing half-saves. Task 5 test `a stale version is refused and nothing is written`.
2. **A status retired while orders sit on it.** Those orders stay on it and can be lifted as usual (holder per the grid, or a lead); nobody enters it, a lead included. Task 3 tests `lifting a retired status is allowed` and `entering a retired status is refused, lead included`.
3. **A holder outside the grid calling the API directly** (Typing holder posts `to=hold`). Refused 403 `orders.wait_not_at_stage` naming the status and the stage; `nextStep()` never offered it. Task 3 test `typing holder cannot set hold`; orders-redesign Task 2b test `a Typing holder is offered no wait`.
4. **A department member who does not hold the stage.** Where the cell says Department, a member of a department that works the stage may set and lift; a member of a department that only sees it may not. Task 3 tests `department cell lets a worker of the stage set it` and `a department that only sees the stage cannot`.
5. **The last department that works a stage removed in the editor.** Refused `workflow.stage_unworked` with the stage named, so assignment never silently stops placing it. Task 5 test `a stage nobody works is refused`.

---

### Task 1: Workflow configuration tables and `GET /api/workflow`

**Files:**
- Create: `backend/migrations/versions/0063_workflow_rules.py`, `backend/src/titlecrm/modules/company/workflow.py` (the read query and its facts), `backend/tests/company/test_workflow.py`
- Modify: `backend/src/titlecrm/modules/company/models.py`, `schemas.py`, `router.py`, `__init__.py`, `queries.py` (`WorkflowStatus` gains two fields); `backend/src/titlecrm/main.py` (mount `workflow_router` where `statuses_router` is mounted); `backend/tests/migrations/test_migrations.py`; `backend/ARCHITECTURE.md` section 5 (the three tables)

**Interfaces:**
- Produces (models, `company/models.py`): `WaitWho(StrEnum)` `holder | department`; `StageAccessKind(StrEnum)` `works | sees`; `WaitingOn(StrEnum)` `client | county | lead`; `WorkflowStage(StrEnum)` with the five stage codes; `WaitingRule(status_id, stage: WorkflowStage, who: WaitWho)` unique (tenant, status, stage); `StageAccess(stage: WorkflowStage, department_id, access: StageAccessKind)` unique (tenant, stage, department), FK `(tenant_id, department_id)` → `departments`; `WorkflowSettings(version: int, scale_words: list[str])` unique tenant, check `cardinality(scale_words) = 5`; `OrderStatus.waiting_on: WaitingOn | None`, `OrderStatus.retired_at: datetime | None`.
- Produces (facts, `company/workflow.py`, exported from `company/__init__.py`):
  ```python
  @dataclass(frozen=True, slots=True)
  class WaitingRuleFact: status: str; stage: str; who: str
  @dataclass(frozen=True, slots=True)
  class StageAccessFact: stage: str; department_id: UUID; access: str
  async def waiting_rules(ctx: RequestContext) -> list[WaitingRuleFact]
  async def stage_access(ctx: RequestContext) -> list[StageAccessFact]
  async def workflow(ctx: RequestContext) -> WorkflowOut
  ```
  `WorkflowStatus` gains `waiting_on: str | None` and `retired: bool`.
- Produces (contract): `WorkflowOut {version: int, statuses: WaitingStatusOut[], waits: WaitRuleOut[], access: StageAccessOut[], scale: str[5]}`; `WaitingStatusOut {id, code, name, needs_reason, pauses_clock, waiting_on: WaitingOn | null, retired: bool}` (exception rows only, by position); `WaitRuleOut {status: str, stage: WorkflowStage, who: WaitWho}`; `StageAccessOut {stage: WorkflowStage, department_id: uuid, access: StageAccessKind}`. `GET /api/workflow` needs `orders.view`.
- Migration: the three tables with `company_table()`; the two columns; the seed (Global Constraints) for every company, access by department code match and sees from `qc_of_department_id`; `install_workflow_defaults(uuid)` re-created to also insert waiting rules, `waiting_on` and the settings row; `install_staff_defaults(uuid)` re-created to also insert the access rows.

- [ ] **Step 1: Write the failing tests** in `tests/company/test_workflow.py`:

```python
async def test_a_new_company_gets_the_owner_seed(member_client):
    body = (await member_client.get("/api/workflow")).json()
    held = {(w["status"], w["stage"]) for w in body["waits"] if w["who"] == "holder"}
    assert held == {(s, st) for s in ("hold", "doc_req", "clarification", "eff_date", "fee_approval") for st in ("search", "search_qc")}
    assert body["scale"] == ["Critical", "Non critical", "MIS", "Average", "Good"]
    assert {s["code"]: s["waiting_on"] for s in body["statuses"]}["eff_date"] == "county"
    assert all(s["needs_reason"] and not s["retired"] for s in body["statuses"])

async def test_qc_departments_see_the_stage_they_check(member_client, departments):
    access = (await member_client.get("/api/workflow")).json()["access"]
    assert {"stage": "search", "department_id": str(departments["search_qc"]), "access": "sees"} in access
    assert sum(a["access"] == "works" for a in access) == 5

async def test_workflow_stages_match_order_stages():
    assert [s.value for s in WorkflowStage] == [s.value for s in rules.Stage]

async def test_another_company_cannot_read_the_rules(two_companies): ...
```
  plus in `test_migrations.py`: `test_0063_seeds_existing_companies` (a company provisioned before 0063 has 10 holder rules, 5 works rows, 2 sees rows, one settings row with version 1).
- [ ] **Step 2:** `uv run pytest tests/company/test_workflow.py tests/migrations -q` — FAIL (no route, no tables).
- [ ] **Step 3:** Write the migration, models, `workflow.py`, `WorkflowOut` and friends, the router; mount it; add the tables to `ARCHITECTURE.md` section 5.
- [ ] **Step 4:** Tests PASS; backend gate; `uv run python scripts/contract.py` (additive only).
- [ ] **Step 5:** Commit `Store each company's waiting rules, stage access and QC words`.

### Task 2: One QC score

**Files:**
- Create: `backend/migrations/versions/0064_one_qc_score.py`
- Modify: `backend/src/titlecrm/modules/orders/rules.py` (QC section), `models.py` (`OrderRating.score`, `OrderRatingRevision.score`), `schemas.py` (`RatingCreate`, `RatingOut`, `RatingRevisionOut`, `RatingEntry`, `QualityFigures`), `ratings.py` (`revision_out`, `figures_of`, the averages), `service.py` (`rate_order`), `queries.py`, `privacy.py`; `backend/src/titlecrm/modules/reports/builders.py` (quality rows add the score)
- Test: `backend/tests/orders/test_ratings_rules.py`, `test_ratings.py`, `backend/tests/migrations/test_migrations.py`

**Interfaces:**
- `rules.check_score(score: int) -> Refusal | None` (`quality.score_range`, "A score is a whole number from 1 to 5."); `rules.score_of(scores: Scores) -> int` (the least); `rules.is_defect(score: int, threshold: int = DEFECT_AT) -> bool`; `rules.summarize(count, accuracy, completeness, format, score, defects) -> Summary` with `Summary.score: Decimal | None`. `lowest()` goes if nothing else calls it.
- `RatingCreate {stage, score?: 1..5, accuracy?, completeness?, format?, note?}`: either `score` alone (stored in all three criteria, `overall` = score) or all three criteria (stored as sent, `score` = the least); anything else is a 422 "Send one score, or all three criteria." `RatingOut`, `RatingRevisionOut`, `RatingEntry` gain `score: int`; `QualityFigures` gains `score` (the average score, same type as `overall`). Defect = `score <= defect_threshold`.
- Migration: `score smallint` on both tables, backfilled `least(accuracy, completeness, format)`, check `score BETWEEN 1 AND 5` and a not-null check `NOT VALID` then `VALIDATE`, `SET NOT NULL`, drop the not-null check.

- [ ] **Step 1: Write the failing tests:**

```python
def test_a_score_at_the_line_is_a_defect():
    assert rules.is_defect(3, 3) and not rules.is_defect(4, 3)

def test_three_criteria_take_the_least():
    assert rules.score_of(rules.Scores(5, 2, 4)) == 2

def test_a_score_outside_one_to_five_is_refused():
    assert rules.check_score(6).code == "quality.score_range"
```
  and in `test_ratings.py`: `test_one_score_is_stored_in_every_criterion` (post `{"stage": "search", "score": 4}` → `score == accuracy == completeness == format == 4`, `overall == "4.00"`, `defect is False`); `test_three_criteria_still_rate_with_the_least` (5, 2, 4 → `score == 2`, `defect is True`); `test_score_and_criteria_together_are_refused` (422); `test_figures_average_the_score`. In `test_migrations.py`: `test_0064_backfills_the_least_and_keeps_the_criteria` (a 5/2/4 rating → `score` 2, criteria unchanged, `defect` unchanged).
- [ ] **Step 2:** `uv run pytest tests/orders/test_ratings_rules.py tests/orders/test_ratings.py tests/migrations -q` — FAIL.
- [ ] **Step 3:** Implement the migration, rules, schemas, service and figures.
- [ ] **Step 4:** Tests PASS; backend gate; contract (additive: new optional request field, criteria now optional, new response fields).
- [ ] **Step 5:** Commit `Rate each checked stage with one score`.

### Task 3: Holder waits by the waiting grid (replaces orders-redesign Task 6)

**Files:**
- Create: `backend/migrations/versions/0065_order_waits.py`, `backend/tests/flows/test_order_waits.py`
- Modify: `backend/src/titlecrm/modules/orders/rules.py` (`Status`, `WaitRule`, `Mover`, `may_wait`, `allowed_targets`, `_destination`, `own_move`), `loading.py` (`load_statuses`, `load_waits`, `works_of`), `models.py` (`OrderWait`), `schemas.py` (`OrderMove.waiting_on`, `WaitOut`, `OrderOut.waiting`), `service.py` (`move_order`, `_apply`), `queries.py` (`waiting` on reads); `backend/src/titlecrm/modules/staff/queries.py` and `__init__.py` (`departments_of_account`)
- Test: `backend/tests/orders/test_rules.py`, `backend/tests/migrations/test_migrations.py`

**Interfaces:**
- Consumes: `company.waiting_rules`, `company.stage_access`, `WorkflowStatus.retired`, `.waiting_on` (Task 1).
- Produces (rules):
  ```python
  @dataclass(frozen=True, slots=True)
  class WaitRule: status: str; stage: Stage; who: Literal["holder", "department"]
  @dataclass(frozen=True, slots=True)
  class Mover: holder: UUID | None; me: UUID | None; works: frozenset[Stage]
  def may_wait(waits: tuple[WaitRule, ...], status: str, stage: Stage | None, mover: Mover) -> bool
  def own_move(state: OrderState, statuses: tuple[Status, ...], waits: tuple[WaitRule, ...], to: str | None, mover: Mover) -> Refusal | None
  ```
  `Status` gains `retired: bool = False`, `waiting_on: str | None = None`. `allowed_targets` leaves out retired exception statuses; `_destination` refuses a retired target first: `orders.status_retired` (409, "{name} is retired, so nobody can set it now."). `own_move`, with the stage = `stage_owning` of the status, or of `resume_status` when waiting: from a main status to an exception → `may_wait(to)` else 403 `orders.wait_not_at_stage` ("{status} cannot be set at {stage}; a lead or an admin can set it."); from an exception to its `resume_status` → `may_wait(current)`; to another exception → `may_wait(current) and may_wait(to)`; else the existing `orders.waiting_on_status`; one step on stays as today; anything else `orders.not_your_stage`.
- Produces (loading): `load_waits(ctx) -> tuple[rules.WaitRule, ...]`; `works_of(ctx, account: UUID | None) -> frozenset[rules.Stage]` (stages a department of the account works); `staff.departments_of_account(ctx, account) -> frozenset[UUID]`.
- Produces (contract): `OrderMove.waiting_on: WaitingOn | null` (default the status's `waiting_on`); `WaitOut {status, from_status, waiting_on, reason, started_at, set_by_id, set_by_name}`; `OrderOut.waiting: WaitOut | null`.
- `order_waits`: columns per spec 3.1, `company_table()`, FK to `orders` and `accounts`, partial unique index one open row per order (`ended_at IS NULL`); the migration opens a row for every order now on an exception status (`started_at` = `paused_at`, else `updated_at`). Entering a wait opens a row; switching closes it and opens the next; leaving closes it (`ended_at`, `ended_by_id`, `end_note` = the move's note).

- [ ] **Step 1: Write the failing rule tests** in `test_rules.py` (a `SEED_WAITS` fixture with the owner's ten holder cells):

```python
def test_search_holder_sets_any_of_the_five(): assert own_move(at("search"), S, SEED_WAITS, "fee_approval", holder_is_me()) is None
def test_search_qc_holder_lifts_fee_approval(): assert own_move(waiting("fee_approval", "search_qc"), S, SEED_WAITS, "search_qc", holder_is_me()) is None
def test_holder_switches_doc_req_to_hold(): assert own_move(waiting("doc_req", "search"), S, SEED_WAITS, "hold", holder_is_me()) is None
def test_typing_holder_cannot_set_hold(): assert own_move(at("typing"), S, SEED_WAITS, "hold", holder_is_me()).code == "orders.wait_not_at_stage"
def test_department_cell_lets_a_worker_of_the_stage_set_it(): ...  # who="department", holder is someone else, mover.works={TYPING}
def test_a_department_that_only_sees_the_stage_cannot(): ...      # same cell, mover.works=frozenset() → orders.wait_not_at_stage
def test_lifting_a_retired_status_is_allowed(): ...
def test_entering_a_retired_status_is_refused_lead_included(): assert move(at("search"), S_RETIRED_HOLD, seen(to="hold"), NOW).code == "orders.status_retired"
def test_non_holder_refused(): assert own_move(at("search"), S, SEED_WAITS, "hold", someone_else()).code == "orders.not_your_stage"
```
- [ ] **Step 2:** `uv run pytest tests/orders/test_rules.py -q` — FAIL.
- [ ] **Step 3:** Implement the rules; then the migration, model, loading, schemas, service and reads.
- [ ] **Step 4: Flow tests** in `test_order_waits.py`, as the keystone roles: sathya.moorthy (Search holder) sets Doc Req with a reason → open wait, `waiting.waiting_on == "client"`, clock paused; Doc Req with a blank reason → 422 `orders.reason_required`; sathya switches to Hold → one closed and one open row, `resume_status` still `search`; sathya resumes → wait closed, due moved by the paused time; a second concurrent resume → 409 `orders.status_changed`; pavan.kumar (Typing holder) posts `to=hold` → 403 `orders.wait_not_at_stage`; ashok.s (lead) sets Hold at Typing → allowed; `test_0065_opens_a_wait_for_orders_already_waiting` in `test_migrations.py`.
- [ ] **Step 5:** Backend gate; contract.
- [ ] **Step 6:** Commit `Let stage holders set and lift waiting statuses by the company's rules`.

### Task 4: Works and sees

**Files:**
- Modify: `backend/src/titlecrm/modules/assignment/rules.py` (`Person.departments` → `Person.stages`), `assignment/loading.py` (`load_world`), `backend/src/titlecrm/modules/orders/loading.py` (`visible_orders` becomes async; its callers await it), `orders/desk.py` (`_reach`)
- Test: `backend/tests/assignment/test_rules.py`, `backend/tests/flows/test_access_department_scope.py`, `backend/tests/orders/test_desk_rules.py` or a new `backend/tests/flows/test_stage_access.py`

**Interfaces:**
- Consumes: `company.stage_access` (Task 1), `staff.departments_of_account` (Task 3).
- `assignment.rules.Person.stages: frozenset[str]` (stages any of the person's departments works); every `stage in p.departments` becomes `stage in p.stages`.
- `async def visible_orders(ctx: RequestContext) -> Select[tuple[Order]]`: without `orders.view.all`, the orders the viewer worked, plus orders whose `status_code` or `resume_status_code` is a main status of a stage the viewer's departments see (`STAGE_OF_STATUS` gives the codes).
- `desk._reach`: "checked" = departments that work a stage the viewer's departments see; `qc_of_department_id` is no longer read.

- [ ] **Step 1: Failing tests:** `test_pool_follows_works_access` (a department coded `checkers` that works `typing_qc` puts its member in the Typing QC pool; a `typing_qc`-coded department without the row does not); `test_search_qc_sees_orders_on_search` (jp.ramesh lists an order on Search he never touched; it leaves his list once on Typing); `test_typing_sees_nothing_it_does_not_work`; `test_desk_follows_sees_access` (jp.ramesh's desk lists the Search people, as before).
- [ ] **Step 2:** Run them — FAIL.
- [ ] **Step 3:** Implement; every existing assignment, desk and access test still passes unchanged.
- [ ] **Step 4:** Backend gate (no contract change).
- [ ] **Step 5:** Commit `Give stages to the departments that work and see them`.

### Task 5: `POST /api/workflow/change`

**Files:**
- Create: `backend/src/titlecrm/modules/company/rules.py`, `backend/tests/company/test_workflow_rules.py`
- Modify: `backend/src/titlecrm/modules/company/service.py` (`change_workflow`), `schemas.py` (`WorkflowChange`, `WaitingStatusIn`), `router.py`
- Test: `backend/tests/company/test_workflow.py`

**Interfaces:**
- `WorkflowChange {expected_version: int, statuses: WaitingStatusIn[], waits: WaitRuleOut[], access: StageAccessOut[], scale: Text[5] (1–30 chars each)}`; `WaitingStatusIn {code, needs_reason: StrictBool, waiting_on: WaitingOn | null, retired: StrictBool}`. Returns `WorkflowOut`. Needs `settings.workflow.manage`; command `workflow.change`.
- `company.rules`:
  ```python
  @dataclass(frozen=True, slots=True)
  class WorkflowDraft:
      statuses: frozenset[str]
      waits: frozenset[tuple[str, str, str]]
      access: frozenset[tuple[str, UUID, str]]
      scale: tuple[str, ...]
  def check_workflow(draft: WorkflowDraft, saved: WorkflowDraft, stages: tuple[str, ...]) -> Refusal | None
  ```
  Refusals in this order: `workflow.no_delete` ("{name} is missing; retire a status instead of removing it."), `workflow.not_waiting_status` (a cell names a status that is not a saved waiting status), `workflow.stage_unworked` ("{stage} needs at least one department that works it."), `workflow.scale_words` ("The scale needs five different words."). The service refuses a stale `expected_version` with 409 `workflow.version_changed` before anything is written, replaces the rules and access rows, updates the status flags (`retired_at` set or cleared, never deleted), bumps `version`, and turns a foreign-key miss on `department_id` into 422 `workflow.unknown_department`.

- [ ] **Step 1: Failing tests:** rule tests for each refusal and `test_retiring_and_reactivating_is_allowed`; flow tests `test_an_admin_saves_and_the_version_moves` (version 1 → 2, a Department cell read back), `test_a_stale_version_is_refused_and_nothing_is_written` (Review Focus 1), `test_a_stage_nobody_works_is_refused` (Review Focus 5), `test_staff_cannot_change_the_workflow` (403), `test_the_save_is_in_the_audit_log` (`GET /api/audit?table=waiting_rules` rows carry `command == "workflow.change"`).
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** PASS; backend gate; contract.
- [ ] **Step 5:** Commit `Let admins change the waiting rules, stage access and QC words`.

### Task 6: `useWorkflow()` on seed and server

**Files:**
- Create: `web/src/domain/company/workflow.ts` (reader and pure helpers), `workflow.api.ts`, `workflow.map.ts`, `useWorkflowServer.ts`; `web/tests/domain/workflow.test.ts`
- Modify: `web/src/data/workflow.ts` (seed `STAGE_ACCESS` and `WAITING_ON` beside `WAITS` and `SCALE`, which orders-redesign Task 2b adds), `web/src/domain/company/companyStore.ts` (`workflow` slice), `web/src/app/ServerSync.tsx` (mount `useWorkflowServer()`), `web/src/domain/clients/clients.map.ts` (export its code table as `seedStatus(code)` / `serverStatus(code)`), `web/CLAUDE.md` invariant 3 (the workflow group)

**Interfaces:**
- Consumes: `GET /api/workflow` (Task 1); `WaitGrid`, `WAITS`, `SCALE` from `src/data/workflow.ts` (orders-redesign Task 2b).
- Produces:
  ```ts
  export type StageCode = 'search' | 'search_qc' | 'typing' | 'typing_qc' | 'rts'
  export type WaitingStatus = { code: string; name: string; needsReason: boolean; pausesClock: boolean; waitingOn: 'client' | 'county' | 'lead' | null; retired: boolean }
  export type StageAccess = { stage: StageCode; department: string; access: 'works' | 'sees' }
  export type Workflow = { version: number; statuses: readonly WaitingStatus[]; waits: WaitGrid; access: readonly StageAccess[]; scale: readonly string[]; server: boolean }
  export function useWorkflow(): Workflow
  export function currentWorkflow(): Workflow
  export function waitsAt(wf: Workflow, stage: StageCode, who: { holds: boolean; works: boolean; lead: boolean }): string[]
  export function worksOf(wf: Workflow, departments: readonly string[]): ReadonlySet<StageCode>
  ```
  Codes are the server's on both paths; a seed screen converts with `seedStatus()`. `waitsAt` leaves retired statuses out and returns every active status for a lead. Department ids are seed `DEPTLIST` ids on the seed path and uuids on the server.

- [ ] **Step 1: Failing tests** in `tests/domain/workflow.test.ts`: `the seed gives Search holders the five statuses` (`waitsAt(seed, 'search', {holds: true, works: true, lead: false})` equals `['doc_req', 'hold', 'fee_approval', 'eff_date', 'clarification']`, the statuses' position order); `Typing holders get none`; `a lead gets every active status at RTS`; `a retired status is never offered`; `a Department cell needs works, not holds`; `the server answer maps to the same shape` (a `WorkflowOut` fixture through `workflow.map.ts` deep-equals the seed `Workflow` except `version` and `server`).
- [ ] **Step 2:** `npx vitest run tests/domain/workflow.test.ts` — FAIL.
- [ ] **Step 3:** Implement the reader, the store slice, the zod schema, the map and the server hook; record the group in `web/CLAUDE.md` invariant 3.
- [ ] **Step 4:** PASS; web gates.
- [ ] **Step 5:** Commit `Read the company's workflow through one reader on both paths`.

### Task 7: The order screens read the workflow

**Files:**
- Modify: `web/src/features/production/orders/detail/OrderDetailPage.tsx` (passes `useWorkflow()` into `nextStep()`'s context), `WaitingBand.tsx` and its wait form (reason required and default "waits on" from the status), the QC panel in `WorkPanel.tsx` (words from `scale`), `web/src/features/production/orders/orderBoard.ts` (waiting lanes from active statuses)
- Test: `web/tests/domain/orderBoard.test.ts`

**Interfaces:**
- Consumes: `useWorkflow()`, `waitsAt()`, `worksOf()` (Task 6); `StepContext.waits`, `.works`, `.scale` (orders-redesign Task 2b); the page and panels of orders-redesign Task 3.
- The wait form posts `waiting_on` (Task 3's `OrderMove.waiting_on`), asks for a reason when `needsReason`, and lists only the action's `codes`.

- [ ] **Step 1:** Failing test `a retired status has no lane` in `orderBoard.test.ts`.
- [ ] **Step 2:** Implement; PASS.
- [ ] **Step 3:** Web gates and browser checks; on the real backend as sathya.moorthy set and lift Doc Req on ORD-00001, and as pavan.kumar see no Move to waiting.
- [ ] **Step 4:** Commit `Offer waits and QC words from the company's workflow`.

### Task 8: Company › Workflow editor

**Files:**
- Create: `web/src/features/configure/company/tabs/WaitingRules.tsx`, `StageAccessGrid.tsx`, `QcWords.tsx`, `workflowDraft.ts` (draft model beside the tab)
- Modify: `web/src/features/configure/company/tabs/WorkflowTab.tsx` (three cards under today's, one `DraftBar`), `web/src/domain/company/workflow.ts` (`saveWorkflow(actor, draft)` on the seed, `useWorkflowWrites()` on the server), `web/src/domain/company/statuses.ts` (`removeStatus` becomes `retireStatus`; no delete), `web/src/features/configure/company/tabs/DepartmentsTab.tsx` (the "checks" field becomes read-only text pointing to Workflow › Departments)
- Test: `web/tests/domain/workflowDraft.test.ts`

**Interfaces:**
- Consumes: `POST /api/workflow/change` (Task 5); quality settings (`defect_threshold`) through the existing call in `useQualityServer.ts`.
- `workflowDraft.ts`: `draftOf(wf: Workflow): Draft`, `changes(draft: Draft, wf: Workflow): number` (for "N unsaved changes"), `setWait(draft, status, stage, who: 'holder' | 'department' | null): Draft`, `setAccess(draft, department, stage, access: 'works' | 'sees' | null): Draft`, `draftRefusal(draft): string | null` (the same four sentences as Task 5, checked before posting).
- Cards (spec 4.1): Waiting statuses (rows: name, reason required, waits on, open orders on it, Retire / Reactivate; under them the grid of `Seg` Holder · Department · Leads only); Departments (grid of `Seg` Works · Sees · None); QC (five word inputs, the defect line, the sentence rule as text). Read as text until Edit; a 409 shows the server's sentence and reloads. Disabled with `why` without `settings.workflow.manage`.

- [ ] **Step 1:** Failing tests: `changes counts each changed cell once`; `removing the last works cell is refused with the stage named`; `a retired status keeps its cells`; `five words, all different`.
- [ ] **Step 2:** Implement; PASS.
- [ ] **Step 3:** Web gates and browser checks at 1440 and 390 px, light and dark; on the real backend as harry.whitfield give Typing holders Hold, then as pavan.kumar set Hold on a Typing order; retire Eff Date and see it leave the wait form while an order on it keeps its band.
- [ ] **Step 4:** Commit `Let admins edit waiting rules, stage access and QC words`.

### Task 9: Quality screens show one score

**Files:**
- Modify: `web/src/domain/quality/quality.api.ts` (`score` on ratings, entries and figures), `quality.map.ts` (`scoreOf(entry)`: the server's `score`, or the least of the three on the seed log), `web/src/features/insight/reports/quality/ServerQuality.tsx`, `web/src/features/production/my-performance/ServerPerformance.tsx`, the seed Quality report and My performance views that print the three criteria
- Test: `web/tests/domain/quality.map.test.ts`

**Interfaces:**
- Consumes: Task 2's fields; `scale` from `useWorkflow()` for the word beside a score.
- One column "Score" (average to one decimal, the word of its rounded value) in place of the three criteria; defect counts unchanged.

- [ ] **Step 1:** Failing tests: `scoreOf takes the least of three seed criteria`; `scoreOf prefers the server score`.
- [ ] **Step 2:** Implement; PASS; web gates and browser checks.
- [ ] **Step 3:** Commit `Show quality as one score`.

### Task 10: Record

**Files:**
- Create: `backend/decisions/configurable-workflow.md` (the owner's answers and the three assumptions, from spec sections 0 and 7)
- Modify: `docs/STATUS.md`, `docs/open-decisions.md` (remove what is answered), `backend/TASKS.md`, `TASKS.md`, `backend/ARCHITECTURE.md` (the snapshot rule for later), `web/CLAUDE.md`
- Move: `plans/configurable-workflow.md` → `.superpowers/archive/plans/`

- [ ] **Step 1:** Full run: backend gate; web gates, `npm run budget`, every browser check, `npm run look:guard` 8 of 8.
- [ ] **Step 2:** Commit `Record the configurable workflow`.
