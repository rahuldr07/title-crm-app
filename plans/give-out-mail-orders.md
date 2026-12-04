# Give out mail orders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Orders made from mail are created with no one on them and wait until a lead or admin gives them out by the rules; Team shows what is waiting and who got what.

**Architecture:** A boolean `orders.give_out_pending` marks a mail order as waiting. Creation skips placement for it and every automatic placement path skips it. A batch endpoint previews or commits a give-out using the existing `place_order` with one shared `loads`, in tier/due/received order. A read endpoint lists placed stages for a day. The web adds two Team tabs, a one-order button on the order page and a line in the Inbox.

**Tech Stack:** FastAPI, SQLAlchemy async, Alembic, Postgres RLS (backend); React 19, TanStack Query/Router, `web/src/shared/ui` (web).

**Spec:** `docs/superpowers/specs/2026-12-04-give-out-mail-orders-design.md`

## Global Constraints

- No code comments in any folder. Commit messages: one short imperative line, no AI tag.
- Owner rule: no tests during Tasks 1-5; Task 6 is the one test pass.
- Smallest correct code: reuse `place_order`, `load_world`, `load_counts`, `write`, `record_event`, `lock_assignment`, `diagnose`/cause advice, `facts_of`, `open_for_placing`.
- Typed-in orders keep today's behaviour exactly.
- Give out never goes over a daily target: it always enforces the target (even when the company setting is off), respects the other `enforce_*` settings and the department `is_auto_assigned` switch, and ignores the company `auto_place` switch.
- Queue order: tier rush, priority, standard; then `due_at`; then `received_at`; then `id`.
- At most 200 orders per give-out press. Capability `assign.manage` for give-out and the waiting list; `assign.view` for the Given out list.
- Contract changes are additive; regenerate with `uv run python scripts/contract.py` in `backend/` and the web client per `web/CLAUDE.md`.
- Copy: "Waiting to be given out", "To give out", "Given out", "Give out", "Give out N orders". No other wording for the state.
- Web gates: from `web/`, `npm run lint && npm run typecheck && npm run knip && npm run build`. Backend gates: `uv run ruff check`, `uv run ruff format --check`, `uv run mypy`, `uv run alembic check`.

## Review Focus

- The nightly job (`replace_stale` via `open_work`'s `waiting` subquery) must not place a waiting order. Most likely regression.
- A move (`_replan` → `auto_place`) on a waiting order must not place it.
- A batch where two orders compete for one person: the rush order wins because loads are shared and rush goes first.
- Give out on an order already given out by another lead (race): skipped and reported, not placed twice.
- A stage no one can take: left unplaced with its cause, flag cleared, and it appears under Nobody on it.
- Checkpoints after give-out: start at the give-out time, never after `due_at`; a mail given out after its due time gets every checkpoint equal to `due_at`, not an error.

---

### Task 1: Mail orders wait

**Files:**
- Create: `backend/migrations/versions/0094_give_out_pending.py` (add `orders.give_out_pending boolean not null default false`; widen the `placement_source` check to `('auto','manual','replaced','given_out')`)
- Modify: `backend/src/titlecrm/modules/orders/models.py` (column; check constraint at :168)
- Modify: `backend/src/titlecrm/modules/orders/planning.py` (`plan_order(ctx, body, *, wait: bool = False)`: when `wait`, skip `load_world`, `load_counts` and `place_order`; `placed=[]`, `unplaced=[]`, `names={}`)
- Modify: `backend/src/titlecrm/modules/orders/service.py` (`create_order(..., *, wait: bool = False)` sets `give_out_pending=wait` and passes it to `plan_order`; `assign_all` sets `order.give_out_pending = False`; `_replan` is NOT changed, so `carry` still runs)
- Modify: `backend/src/titlecrm/modules/intake/service.py:327` (`confirm_draft` passes `wait=True`, for the automatic job and for a person pressing Create order alike)
- Modify: `backend/src/titlecrm/modules/orders/placement.py` (`auto_place` returns early on a waiting order. `open_work` keeps waiting orders, so a stage placed by hand on one is still carried and replaced; only the final placing of still-unplaced stages in `replace_stale` (`placement.py:306-308`) skips orders with `give_out_pending`)
- Modify: `backend/src/titlecrm/modules/orders/schemas.py` (`OrderOut.give_out_pending: bool`), and any list row the web reads for the stage owners column if it has a per-order shape
- Modify: `backend/src/titlecrm/modules/orders/queries.py` and `listing.py:229` (`_waiting` for exceptions and the `nobody` view exclude waiting orders, so they show only under To give out)
- Modify: `backend/src/titlecrm/modules/reports/queries.py:151,249` (dashboards gain a `to_give_out` count next to the unassigned count, so a lead's dashboard does not read 0 with mail waiting)

- Modify: `backend/src/titlecrm/modules/orders/service.py` `create_order`: when `wait` and `body.tier is Tier.RUSH`, `notify(ctx, await accounts_holding(ctx, "assign.manage") - {ctx.user_id}, Kind.ORDER_BREACHED, Notice("Rush order {number} is waiting to be given out", <client · product · due>, "/team?tab=give", f"rush-waiting:{order_id}"))`

- [ ] Step 1: migration and model; `uv run alembic upgrade head && uv run alembic check` clean.
- [ ] Step 2: creation path, `_replan`, `auto_place`, `open_work`, `assign_all`, exceptions and nobody exclusions as listed.
- [ ] Step 3: `grep -rn "auto_place(\|place_order(\|replace_stale(" backend/src` and confirm every automatic caller skips a waiting order (known: nightly job, `replace_now`, leave approval, staff department change, rule/level/settings requeue via `replace_stale`; move, resume, reopen via `auto_place`); list them in the report.
- [ ] Step 4: regenerate the contract; backend gates pass.
- [ ] Step 5: commit "Keep orders made from mail waiting until someone gives them out"

### Task 2: Give out endpoints

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/placement.py`: `waiting_orders(ctx, ids: Sequence[UUID] | None, *, lock: bool) -> list[Order]` (`give_out_pending`, status not in `CLOSED`, and not held by the same test `Sieve.nobody` uses, `listing.py:351`; sorted by tier rank, `due_at`, `received_at`, `id`; limit 200).
- Modify: `backend/src/titlecrm/modules/assignment/loading.py`: `level_names(ctx) -> dict[UUID, str]` keyed by account id (join `assignment_level_members.staff_member_id` to the member's account), used by the preview and the Given list.
- Modify: `backend/src/titlecrm/modules/orders/service.py`: `give_out(ctx, body: GiveOut, *, commit: bool) -> GiveOutOut`. Requires `assign.manage`; takes `lock_assignment`; world = `replace(await load_world(ctx), auto_place=True)`; loads from `load_counts(ctx, {world.plan_day})`; loops `place_order(world, facts_of(order, rows), loads, world.plan_day)` over the sorted orders with one shared `loads`, inline. On commit: `write(..., Placement(account, day, "given_out", trace_json(trace), reason, (), None))` per placed stage, `record_event(PLACED, data={"stage", "from": None, "to", "source": "given_out"})`, recompute `checkpoint_at` for every unfinished stage of each handled order: the order's SLA calendar in the client zone (as `plan_order` builds it), `calendar.checkpoints(ctx.now, order.turnaround_hours, order.product_id, order.tier.value)`, each clamped with `min(…, order.due_at)`; preview shows the new checkpoints; call `holders_moved` as the other placing paths do (`placement.py:171`), set `give_out_pending = False` on every order handled (also ones with only unplaced stages). Ids asked for but no longer waiting go to `skipped` with their number.
- Modify: `backend/src/titlecrm/modules/orders/schemas.py`: `GiveOutPreview {order_ids: list[UUID] | None (max 200; None = the first 200 waiting)}`, `GiveOut {order_ids: list[UUID] (1-200, required, the ids the lead previewed)}`; `GiveOutOut {orders: list[GiveOutOrder], skipped: list[str]}`; `GiveOutOrder {order_id, number, client_name, product_name, tier, due_at, stages: list[GiveOutStage]}`; `GiveOutStage {stage, checkpoint_at, department_name | None, person_id | None, person_name | None, level_name | None, load (the person's load before this press), target, day | None, reason | None, cause | None, advice | None}`. `WaitingOrder {order_id, number, client_name, product_name, tier, received_at, due_at, address}`; `WaitingOut {orders: list[WaitingOrder], total: int}`.
- Modify: `backend/src/titlecrm/modules/orders/router.py`: `GET /api/assignment/waiting` (assign.manage), `POST /api/assignment/give-out/preview`, `POST /api/assignment/give-out`.

- [ ] Step 1: pure `give_out` and `waiting_orders`.
- [ ] Step 2: service and schemas; preview calls the same code with `commit=False` and writes nothing.
- [ ] Step 3: routes; regenerate the contract; gates pass.
- [ ] Step 4: commit "Give out waiting orders by the rules, rush first"

### Task 3: Given out list

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/queries.py`: `given(ctx, day: date, person: UUID | None) -> GivenOut`: one row per unfinished `order_stages` row with `planned_on == day` and an assignee, on orders not in `CLOSED` (same key as Today's load and My work), joined to order, client, product, account name, `level_names`, placed-by name.
- Modify: `backend/src/titlecrm/modules/orders/schemas.py`: `GivenRow {order_id, number, client_name, product_name, tier, due_at, stage, department_id, department_name (the department that owns the row's stage), department_order: int (workflow order), person_id, person_name, level_name | None, source, placed_by_name | None, placed_at, reason | None}`; `GivenOut {rows, people: list[{person_id, person_name, level_name | None, count, load (whole-day load as Today's load uses, from load_counts), target}]}`.
- Modify: `backend/src/titlecrm/modules/orders/router.py`: `GET /api/assignment/given?day=&person=` (assign.view).

- [ ] Step 1: query, schema, route; regenerate contract; gates pass.
- [ ] Step 2: commit "List who was given what on a day"

### Task 4: Web: To give out

**Files:**
- Create: `web/src/domain/assignment/giveOut.api.ts` (hooks `useWaiting`, `useGiveOutPreview`, `useGiveOut`; the commit invalidates orders, team, exceptions and waiting queries)
- Create: `web/src/features/production/assignment/server/ServerGiveOut.tsx` (list with select all, tier chip, Give out button → preview modal → "Give out N orders"; result toast says how many were placed, how many went to Nobody on it, and which were skipped)
- Create: `web/src/features/production/assignment/server/GiveOutPreview.tsx` (per order: stages with person, level, load of target, reason; unplaced stages with advice)
- Modify: `web/src/features/production/assignment/team.ts` (`TeamTab` adds `'give'` and `'given'`; labels "To give out", "Given out"; `give` only for `assign.manage` on the server path)
- Modify: `web/src/features/production/assignment/TeamPage.tsx` (render the tab; count badge from `useWaiting().total`)
- Modify: the order page Stages card (`web/src/features/production/orders/detail/`): when `give_out_pending`, a line "Waiting to be given out" and a Give out button for this order (same preview modal)
- Modify: `web/src/features/production/orders/inbox/InboxPage.tsx` (one line with the waiting count linking to `/team?tab=give`, for `assign.manage`)

- [ ] Step 1: api hooks; Team tab and preview; order page; Inbox line.
- [ ] Step 2: web gates pass.
- [ ] Step 3: commit "Let a lead give out waiting orders from Team"

### Task 5: Web: Given out

Design: `.superpowers/sdd/give-out-mail-orders/tree-design.md` (Fable, 4 Dec) is binding for the tree. Owner chose "both, tree first": the tree is the main view; above it a compact summary flow graph (recharts `Sankey`, already a dependency) Client → Stage → Person for the day, an overview only (top clients/people, the rest grouped as "Others"), hidden under 640px, with a text alternative (the tree itself) and `aria-hidden` on the drawing. The Give out preview modal reuses the tree component with a first open branch "Nobody can take these".


**Files:**
- Create: `web/src/shared/ui/Branch.tsx` (nestable disclosure row with guide line, per tree-design.md)
- Create: `web/src/features/production/assignment/server/AssignTree.tsx` (Department → Person → Orders tree, shared by Given out and the Give out preview)
- Create: `web/src/features/production/assignment/server/AssignFlow.tsx` (summary Sankey)
- Create: `web/src/features/production/assignment/server/ServerGiven.tsx` (day picker defaulting to today; summary flow; tree; find box and chips All / Rush / Over target / Given out today; open state in the URL; Nobody on it branch from the existing exceptions count; `howPlaced` labels: given_out "Given out by X", auto "Automatic", manual "By hand", replaced "Replaced")
- Modify: `web/src/domain/assignment/giveOut.api.ts` (`useGiven(day, filters)`)
- Modify: `TeamPage.tsx` (render the tab)
- Docs: `web/CLAUDE.md` order page / Team paragraph; `docs/STATUS.md` line for 4 Dec; `docs/open-decisions.md` the open setting question; `backend/decisions/` a note with the four owner answers of 4 Dec.

- [ ] Step 1: tab, hook, docs; web gates pass.
- [ ] Step 2: commit "Show who was given what on Team"

### Task 6: Tests

**Files:**
- Test: `backend/tests/assignment/test_give_out.py` (service-level: rush before standard for one free person; shared loads across orders; target respected; level coverage; leave; block rule; self-review; department off leaves the stage)
- Test: `backend/tests/orders/test_give_out_api.py` (mail order created waiting with no stage holders; a stage placed by hand on a waiting order is carried by the nightly job and the rest stay unplaced; typed order placed as before; nightly `replace_stale` and a move leave a waiting order alone; preview writes nothing; commit places, clears the flag, records `given_out` events; second commit skips; unplaced stage lands in exceptions; processor gets 403; `auto_place` off still gives out; assign_all clears the flag; commit without ids refused; 201 ids refused; dashboard to_give_out count; checkpoints recomputed from give-out time and clamped to due; rush mail order notifies assign.manage holders once, typed rush order does not)
- Test: `backend/tests/orders/test_given.py` (rows keyed on planned_on incl. carried work, cancelled excluded, person filter, per-person counts, level name)
- Test: update intake tests that assert an automatic order has holders.
- Test: web unit tests for any pure helper added; `web/scripts/journeys.mjs` if it walks Team tabs.

- [ ] Step 1: write tests; run the backend suite for `tests/assignment tests/orders tests/intake` and the web `npm test`.
- [ ] Step 2: commit "Test giving out waiting orders"
