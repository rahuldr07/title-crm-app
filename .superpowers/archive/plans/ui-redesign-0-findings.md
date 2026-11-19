# ui-redesign 0: branch health findings (18 Nov)

Branch `ui-redesign` at c7a29d6 (navy-redesign 99467d4 plus one docs commit). Read-and-run only, nothing fixed.
Preview served by `npx vite preview --port 4190` (4173 was taken by another server), stopped afterwards.

## Web (`web/`)

| Command | Result |
| --- | --- |
| `npm ci` | pass (npm audit reports advisories, not a gate) |
| `npm run lint` | pass |
| `npm run typecheck` | pass |
| `npm test` | **FAIL**: 7 of 1378 tests, in 3 files |
| `npm run knip` | **FAIL**: 2 unused exported types |
| `npm run build` | pass |
| `npm run budget` | **FAIL**: initial JS 261.5 KB > 260.0 KB; CSS 28.4/40, vitals all ok |
| `npm run smoke` (SMOKE_DEMO=true) | pass |
| `npm run check:pricing` (PRICING_URL=:4190) | pass, 0 problems |
| `npm run journeys` | **FAIL**: admin journey stops at the Due filter |
| `npm run flows:orders` / `billing` / `hr` / `setup` | pass, all four |
| `npm run look:guard` | no baselines at first (8 missing); captured with `--save` (see below), then 8 of 8 unchanged |

Note: `check:pricing` reads `PRICING_URL` (default :5173, not `PREVIEW_URL`), and journeys read `JOURNEYS_URL`,
smoke reads `SMOKE_URL`. Set all of them, as CI does.

### npm test

1. `tests/domain/orders.map.test.ts:209` and `:227` (historyFrom)
   - `expected [['Moved to docreq', …]] to deeply equal [['Moved to doc_req', …]]` (and `Taken off docreq` vs `Taken off doc_req`)
   - Cause: `historyFrom` (`src/domain/orders/orders.map.ts:149`) passes `statusKey(code)` (doc_req becomes docreq) to
     `look.statuses`; the fixture's `statuses` is identity, so the right output is `docreq`. The tests were written in 971bcb0
     and never run. Fix: the test expectations, 2 lines.
2. `tests/domain/permissions.test.ts:125` x4 (admin, lead, search staff, QC staff)
   - `team for Harry Whitfield: expected true to be false`
   - Cause: `/team` is new (5615235). `visibleNav(p)` hides `team` unless the caller passes `team=true`
     (`src/domain/auth/permissions.ts:134`, data-driven: Sidebar passes `others.length > 0`). `mayVisit` allows it because
     `NAVPERM` has no `team` entry. Fix: either add `team` to the test's skip list next to mywork/mypay/myperf (1 line), or
     give `/team` a route rule so the URL is refused when the nav item is hidden. The second is a small product decision.
3. `tests/repo/registry.test.ts:28`
   - `src/domain/auth/registry.ts is stale; run npm run registry`
   - Cause: the contract gained `orders.charges` (addedIn 2026-11-18) and the generated registry was not regenerated. The diff is
     one added line. Fix: `npm run registry`, then rerun the tests: a new capability can move the role and nav tests.

### npm run knip

- `WireStage  type  src/domain/orders/orders.api.ts:163:13`
- `WireRating type  src/domain/quality/quality.api.ts:64:13`
- Cause: types exported and never imported, anywhere. Fix: delete the two lines (or drop `export`), trivial.

### npm run budget

- `FAIL  initial JS (26 files)  261.5 KB  ≤ 260.0 KB`
- Cause: the redesign grew the eager graph by about 15 KB since STATUS's 246.0 KB figure. The largest initial files (gzip) are react
  64.9, index 57.7, SessionProvider 38.1, look 32.1, router 26.7, query 11.6, orders 10.7. Fix: small to medium. Move one eager
  import (most likely in `index` or `SessionProvider`, for example a Team or workflow reader pulled into the shell) behind a lazy
  route. Measure with a bundle visualizer first. Update the STATUS figure afterwards.

### npm run journeys

- `the admin journey stopped: locator.click: Error: strict mode violation: getByRole('option', { name: /^Late/ }) resolved to 2 elements`
- `scripts/journeys.mjs:211`
- Cause: the Due chip now offers `Late` and `Later` (`src/domain/orders/ordersFilter.ts:37-42`), and `/^Late/` matches both.
  Fix: `/^Late\b/`, 1 line. The admin journey stops here, so its later steps (saving a new lead and a new order) are unverified
  until this is fixed and rerun.

### npm run look:guard

- The script has a documented capture mode: `node scripts/look-guard.mjs --save` writes `web/.look-guard/*.png`, which is
  gitignored (`web/.gitignore:42`). It shoots `/commitment` and `/commitment?tab=Preview` at 1440/390 in light and dark, so 8 PNGs.
- Done: 8 baselines saved into this worktree (uncommitted, ignored), and a rerun reports 8 of 8 unchanged, so the capture is
  deterministic.
- Caveat: these baselines come from this branch, so they guard against future drift only. They cannot show whether the navy work
  already changed the Commitment report. To check that, save baselines from a `main` build and run the guard against this build.

## Backend (`backend/`)

The gate is from `backend/CLAUDE.md`. The database tests use testcontainers (their own PostgreSQL 16, `tests/conftest.py`); the worktree
has no `.env*` file, and the dev database at :5433 was not touched.

| Command | Result |
| --- | --- |
| `uv run ruff format --check .` | pass |
| `uv run ruff check .` | pass |
| `uv run pyrefly check` | pass |
| `uv run lint-imports` | pass |
| `uv run pytest` | **FAIL**: 13 failed, 6537 passed (42 min) |

### pytest: one root cause covers 10 of the 13 failures (cancel and reopen of a waiting order answer 500)

- Error: `psycopg.errors.CheckViolation: new row for relation "orders" violates check constraint "ck_orders_canceled_has_reason"`
  (raised as a result of Query-invoked autoflush), from `service.py:558 reopen_order` → `:312 _apply` → `:251 _rewait`.
- Failing tests (all 500 on `/cancel` or `/reopen`):
  `test_business_verify2.py:154`, `test_order_waits.py:126` (`test_a_cancel_closes_the_open_wait`),
  `test_orders_doc_req_and_cancel.py:63`, `test_orders_reports_verify2.py:101, :124, :163, :191, :292`,
  `tests/orders/test_orders.py:318`.
- Cause: `cancel_order` (`src/titlecrm/modules/orders/service.py:529-533`) sets `cancelled_at`/`cancel_reason` and
  `reopen_order` (`:546-556`) clears them before `_apply` changes `status_code`. `_rewait` (new with order waits, 0065) runs a
  `select(OrderWait)` first. On a waiting order that query autoflushes the half-changed row, and
  `(status_code = 'canceled') = (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)` fails.
- Fix: small. Run `_rewait`'s lookup under `ctx.db.no_autoflush`, or set `order.status_code` before the wait query, in
  `_apply`/`_rewait`. One place, a few lines. Then rerun the 10 tests.

### pytest: `tests/flows/test_order_reads.py:21` and `:39` (2 failures)

- `403 orders.not_your_order "Only someone working this order can do that."` on `POST /orders/{id}/notes/add` by
  `desk.holder(order, "search")`. Raised at `src/titlecrm/modules/orders/loading.py:115` (`check_work`, which needs `orders.work`
  covering the holder: `_worked` matches `assignee_id` or `finished_by_id`).
- Cause: not pinned down. The note's author is the search assignee, so either the crew's built-in staff role does not hold
  `orders.work` in the test catalogue (0061 grants it and 0066 touches it: check `FOLLOWS = "orders.work"` in
  `migrations/versions/0066_order_charges.py`), or the placement now plans the stage without setting `assignee_id`. Fix: likely
  small, but needs a 15-minute trace first. Start from 0066's grant and `covers()` (`permissions/queries.py:462`).

### pytest: `tests/flows/test_orders_reports_verify2.py:353`

- `KeyError: 'thin_departments'`: no alert for a custom pipeline department (pipeline_position=6) with everyone off roster.
  The similar `test_orders_dashboard.py:103` passes.
- Cause (likely): the thin-department alert now follows the configurable workflow's per-department stage access (phases 1-4), not
  `pipeline_position`, so a department made by raw `UPDATE … pipeline_position=6` is not in the pipeline it reads. Fix: small,
  either a test update (give the department a stage in the workflow) or the alert's query. Decide which is the source of truth.

### pytest: `tests/migrations/test_migrations.py:123` (squawk)

- `constraint-missing-not-valid: Using NOT VALID and VALIDATE CONSTRAINT in the same transaction will block all reads`. 5 issues:
  `0066.sql:21` (`ck_order_costs_kind`), `:25` (`ck_order_costs_paid_how`), `:29` (`fk_order_costs_tenant_id_recorded_by_id_accounts`),
  `0069.sql:13` and `0070.sql:13` (`ck_order_events_kind`).
- Cause: migrations 0066, 0069 and 0070 add the constraint `NOT VALID` and validate it in the same transaction. Fix: small. Validate
  in a separate transaction (the pattern earlier migrations use, for example an autocommit block or a follow-up revision). They are
  unpushed, so they can be edited in place.

## Not run

- The real-backend walk (STATUS lists it) is out of scope for this run.
