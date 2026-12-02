# Intake Phase A: nothing lost, and a history — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every mail that reaches a company's intake address is an Order inbox row from the moment it is stored, every step writes its outcome to a history, a job's final failure or a stuck step is visible and can be retried.

**Architecture:** The draft is created in the same transaction as the message (`receiving.record`); an append-only `intake_events` table holds the history; `core.jobs.task` gains an `on_give_up` hook; a periodic sweep repairs what is stuck; a retry endpoint re-queues reading. The API adds `history` and `problem`; the web shows a timeline on the draft sheet and on the order page.

**Tech Stack:** Python 3.14, FastAPI, SQLAlchemy 2.1 async, Procrastinate, PostgreSQL RLS, Alembic; React 19 + TypeScript, zod/mini.

**Spec:** `docs/superpowers/specs/2026-12-02-automatic-mail-intake-design.md`, section "Phase A".

## Global Constraints

- No tests during development (owner, 20 Nov): Tasks 1–6 build and run the gates without writing tests; Task 7 writes and runs this phase's tests. This overrides the TDD steps of the template.
- No comments in code (root `CLAUDE.md`); smallest correct code; match neighbouring style.
- Backend rules of `backend/CLAUDE.md`: a table declares access with `company_table_args()` / migration helpers; services start with `ctx.require(...)` and never commit; outside calls only from `jobs.py`; rules import only the standard library and the listed `core` modules.
- The contract is additive (CI's oasdiff): new fields and a new route only; regenerate with `uv run python scripts/contract.py` from `backend/`.
- Web: no raw `<button>`/`<input>` etc. outside `src/shared/ui`; times carry their zone (staff IST); no text under 12 px; one source per fact (`web/CLAUDE.md`).
- Commit messages: one short imperative line, no AI tag. Branch `rahudr07/reducto-ocr`. Never push.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`. Web gate (from `web/`): `npm run lint && npm run typecheck && npm run knip && npm run build`.

## Review Focus

1. The same mail delivered twice (same Message-ID or content hash) still makes one draft, not two — Task 7 `test_a_repeated_mail_makes_one_row`.
2. The sweep and a running `intake.extract` reach the same message together: still one draft — Task 7 `test_the_sweep_never_doubles_a_row`.
3. Try again on a created or dismissed draft is refused; on an open draft with a job already queued it queues nothing new — Task 7 `test_try_again_rules`.
4. A give-up handler that itself fails must not hide the job's own failure or stop the retry machinery — Task 7 `test_a_failing_give_up_handler_is_logged_not_raised`.
5. A too-large mail's row can be completed by hand and confirmed into an order — Task 7 `test_a_failed_mail_can_become_an_order_by_hand`.

---

### Task 1: The history table and the draft's problem

**Files:**
- Create: `backend/migrations/versions/0085_intake_history.py`
- Create: `backend/src/titlecrm/modules/intake/history.py`
- Modify: `backend/src/titlecrm/modules/intake/models.py` (new `IntakeEvent`, `IntakeDraft.problem`)

**Interfaces:**
- Produces:
  - `class Step(StrEnum)`: `RECEIVED="received"`, `READ_EMAIL="read_email"`, `READ_FILES="read_files"`, `READ_WITH_CLAUDE="read_with_claude"`, `CHECKED="checked"`, `CHANGED="changed"`, `ORDER_CREATED="order_created"`, `RETRIED="retried"`, `DISMISSED="dismissed"`, `REOPENED="reopened"`, `RECOVERED="recovered"` (in `history.py`).
  - `class Result(StrEnum)`: `DONE="done"`, `FAILED="failed"`, `SKIPPED="skipped"`.
  - `async def note(ctx: RequestContext, message_id: UUID, step: Step, result: Result, detail: dict[str, object] | None = None) -> None` — inserts one `IntakeEvent` with `draft_id` looked up from the message (null if none yet), `at=ctx.now`, `actor_id` = the account id when `ctx.actor` is a person, else null.
  - `async def history(ctx: RequestContext, message_id: UUID) -> list[IntakeEvent]` ordered by `at`, then `id`.
  - `IntakeDraft.problem: Mapped[str | None]`, one of `too_large`, `unreadable`, `not_fetched` (check constraint).

- [ ] **Step 1:** Migration `0085` (revision `0085`, down_revision `0084`): create `intake_events` (`id` uuid pk, `tenant_id`, `message_id` → `intake_messages`, `draft_id` → `intake_drafts` nullable, `at` timestamptz, `step` text with a check over the `Step` values, `result` text check over `Result`, `detail` jsonb default `{}`, `actor_id` → accounts nullable) as an append-only, unaudited company table set up like `intake_pages` in `0080` (`enable_tenant_rls()`, `grant_app()` with insert and select only); index `(tenant_id, message_id, at)`. Add `intake_drafts.problem` text null with the check above.
- [ ] **Step 2:** Model `IntakeEvent` in `models.py` beside `IntakePage` (same table-args pattern), and `IntakeDraft.problem`.
- [ ] **Step 3:** `history.py` with `Step`, `Result`, `note`, `history` as above.
- [ ] **Step 4:** Run `uv run alembic upgrade head` against the dev database (`scripts/dev.sh` first) and the backend gate. Expected: migration applies, gate clean.
- [ ] **Step 5:** Commit: `git commit -m "Add the intake history table and a draft's problem"`

### Task 2: The row exists from the moment the mail is stored

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`record`, `extract_draft`)

**Interfaces:**
- Consumes: `history.note`, `Step`, `Result`, `IntakeDraft.problem` (Task 1).
- Produces: `async def new_draft(ctx: RequestContext, message: IntakeMessage, *, problem: str | None, documents: bool) -> None` in `receiving.py` — adds the draft with `status=NEEDS_REVIEW`, `evidence={}`, `corrected=[]`, `readings={}`, `reading="reading" if documents else "done"`, `problem=problem`, inserted with `ON CONFLICT (tenant_id, message_id) DO NOTHING` so a second caller is a no-op.

- [ ] **Step 1:** In `record()`: the `failed` branch adds the message, flushes, calls `new_draft(..., problem=TOO_LARGE-or-UNREADABLE as "too_large"/"unreadable", documents=False)` and `note(RECEIVED, FAILED, {"reason": ..., "bytes": size})`. The accepted branch, after the attachments are added, flushes and calls `new_draft(..., problem=None, documents=<the DOCUMENT_TYPES/DOCUMENT_ENDINGS test now in extract_draft>)` and `note(RECEIVED, DONE, {"attachments": n, "dropped": attachments_dropped})`. A duplicate makes no draft and no event.
- [ ] **Step 2:** `extract_draft()` no longer adds the draft: it finds the message's draft, defers `READ` when the draft is `reading`, runs `reread`, sets `DRAFTED`, calls `handled`, and writes `note(READ_EMAIL, DONE, {"fields": <count of filled REQUIRED fields>})`. For a `FAILED` message it only calls `handled`.
- [ ] **Step 3:** Backend gate; feed each sample in `backend/var/intake-samples/` through `uv run python -m scripts.intake_send --company keystone <file>` against the dev database and run a worker once. Expected: each prints a draft; `SELECT step, result FROM intake_events` shows `received` and `read_email` per message.
- [ ] **Step 4:** Commit: `git commit -m "Make the inbox row when the mail is stored"`

### Task 3: Every step writes its outcome, and a job's last failure is recorded

**Files:**
- Modify: `backend/src/titlecrm/core/jobs.py` (`task`)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`extract`, `read_documents`, `read_with_claude`)
- Modify: `backend/src/titlecrm/modules/intake/reading.py` (`record_pages`, `record_claude`)
- Modify: `backend/src/titlecrm/modules/intake/service.py` (change, confirm, apply, dismiss, reopen)
- Modify: `backend/src/titlecrm/modules/intake/loading.py` (`recheck`)

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces:
  - `task(name, *, queue="default", attempts=5, on_give_up: GiveUp | None = None)` with `type GiveUp = Callable[[Work, dict[str, Any], str], Awaitable[None]]` (the job's facts and the error class name). Called only when `final` is true, after `note_failure`, inside `try/except Exception` that logs `"give-up handler of %s failed with %s"` and never raises; the original `RuntimeError` is still raised.
  - `async def gave_up(work: Work, facts: dict[str, Any], error: str) -> None` in `intake/jobs.py`: for `extract` the key is `event` (find the message by `inbound_event_id`), for the read jobs `message`; in one write transaction set the draft `reading="done"` and `note(<the job's step>, FAILED, {"error": error})`.

- [ ] **Step 1:** Add `on_give_up` to `task` as above.
- [ ] **Step 2:** Register `gave_up` on `intake.extract` (step `READ_EMAIL`), `intake.read_documents` (`READ_FILES`) and `intake.read_with_claude` (`READ_WITH_CLAUDE`).
- [ ] **Step 3:** Success events: `record_pages` writes `READ_FILES DONE` with `{"files": n, "pages": n, "states": {state: count}}`; `record_claude` writes `READ_WITH_CLAUDE DONE` with `{"fields": n}` when a reading came back, `FAILED` with `{"error": "no answer"}` when it did not, and `SKIPPED` with `{"reason": "no key"}` when `settings().anthropic_api_key` is unset (decide in `read_with_claude`, pass through). `recheck` writes `CHECKED DONE` with `{"status": <ready|needs_review>, "missing": [...], "problems": [field names in PROBLEMS], "duplicate_of": <order number or null>}` only when the status or the lists changed from the last `CHECKED` event.
- [ ] **Step 4:** Person events in `service.py`: `change_draft` → `CHANGED` `{"fields": [...]}`; `confirm_draft` → `ORDER_CREATED` `{"order_id", "order_number"}`; `apply_to_order` → `ORDER_CREATED` `{"order_id", "order_number", "applied": true}`; `dismiss_draft` → `DISMISSED` `{"reason"}`; `reopen_draft` → `REOPENED`.
- [ ] **Step 5:** Backend gate; rerun the samples as in Task 2. Expected: each message's events read `received, read_email, read_files, read_with_claude (skipped), checked`.
- [ ] **Step 6:** Commit: `git commit -m "Write every intake step to the history and record a job's last failure"`

### Task 4: The sweep and Try again

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (new periodic `sweep`)
- Modify: `backend/src/titlecrm/modules/intake/service.py` (new `retry_draft`)
- Modify: `backend/src/titlecrm/modules/intake/router.py` (new route)

**Interfaces:**
- Consumes: `new_draft` (Task 2), `note` (Task 1), `in_flight` and `defer` from `core.jobs`, `READ`, `CLAUDE` from `loading.py`.
- Produces:
  - `@periodic("intake.sweep", "*/5 * * * *") async def sweep(context: JobContext, timestamp: int) -> None`. It finds stale rows across companies the way `core.inbound.unhandled` counts unhandled events, through a narrow `SECURITY DEFINER` function `intake_stale_messages(before timestamptz)` returning `(tenant_id, message_id, kind)` (`kind` `no_draft` for a `new`/`failed` message with no draft, `stuck` for a draft `reading` with no job in flight), then repairs each in that company's own scope: `no_draft` → `new_draft(...)` + `note(RECOVERED, DONE)`; `stuck` → `reading="done"` + `note(<READ_FILES>, FAILED, {"error": "stopped"})`. Threshold: older than 10 minutes.
  - `async def retry_draft(ctx: RequestContext, draft_id: UUID) -> DraftDetail` (`intake.manage`): refuses a draft not in `OPEN` with 409 `intake.not_open` (the existing `require_open`); sets `reading="reading"`, defers `READ` (queueing lock `intake.read:{message_id}`) when the message has documents else `CLAUDE` (lock `intake.claude:{message_id}`), writes `RETRIED`; returns the detail.
  - Route `POST /api/intake/drafts/{draft_id}/retry` → `retry_draft`, a `Command`.

- [ ] **Step 1:** Add `intake_stale_messages` (`SECURITY DEFINER`, `search_path` pinned, execute granted to the app role) to migration `0085`, following `count_unhandled_events` in `core`'s migration.
- [ ] **Step 2:** `sweep`, `retry_draft` and the route as above. A draft whose message is `failed` with `problem` `too_large`/`unreadable` is refused by `retry_draft` with 409 `intake.cannot_retry`, "This mail could not be read; ask the client to send it again."
- [ ] **Step 3:** Backend gate; `uv run python scripts/contract.py` and commit the contract change with the code.
- [ ] **Step 4:** Commit: `git commit -m "Sweep stuck intake rows and let a person try again"`

### Task 5: The API shows the history and the problem

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/schemas.py` (`EventOut`, `DraftOut.problem`, `DraftDetail.history`, `OrderDocumentsOut.history`)
- Modify: `backend/src/titlecrm/modules/intake/queries.py` / `loading.py` (fill them)

**Interfaces:**
- Produces: `class EventOut(BaseModel): at: datetime; step: Step; result: Result; detail: dict[str, Any]; by: str | None` (the person's name, null for the system). `DraftOut.problem: str | None`. `DraftDetail.history: list[EventOut]`. `OrderDocumentsOut.history: list[EventOut]` (the events of the message the order came from; empty when none).

- [ ] **Step 1:** Add the fields; build `history` with one query per draft (join accounts for `by`).
- [ ] **Step 2:** Backend gate; `scripts/contract.py`.
- [ ] **Step 3:** Commit: `git commit -m "Return an intake row's history and problem"`

### Task 6: The timeline on the draft sheet and the order page

**Files:**
- Modify: `web/src/domain/intake/intake.api.ts` (zod: `Event`, `Draft.problem`, `DraftDetail.history`, order documents `history`)
- Create: `web/src/domain/intake/history.ts` (words for each step and result)
- Create: `web/src/shared/ui/IntakeHistory.tsx` (the timeline; used by two features, so `shared/ui`)
- Modify: `web/src/features/production/orders/inbox/DraftSheet.tsx`, `InboxQueue.tsx` (problem in the row), `web/src/domain/intake/takeIn.ts` (`chipOf`: `problem` → "Couldn't read: too large" / "Couldn't read the mail" / "Not fetched yet")
- Modify: `web/src/features/production/orders/detail/OrderSections.tsx` (a folded "From the mail" card with the timeline when the order has history)
- Modify: `web/src/domain/intake/seedDrafts.ts` (each seed draft gets a history; one more seed draft with `problem: "too_large"`), `useInbox.ts` seed retry write
- Modify: the draft sheet actions: a **Try again** button (`Btn`) on an open draft whose last event of a reading step is `failed`, calling `POST /intake/drafts/{id}/retry` through `useIntakeServer.ts`, and the seed twin.

**Interfaces:**
- Consumes: the API of Task 5.
- Produces: `function stepLine(e: IntakeEvent): { text: string; tone: 'ok' | 'warn' | 'bad' }` in `history.ts`, e.g. `received`+`done` → "Received from {from}", `read_files`+`done` → "Read {files} files, {pages} pages", `read_with_claude`+`skipped` → "Not checked with Claude (not switched on)", `checked`+`done` with status `ready` → "Ready to create", with problems → "{n} to check: {fields}", any `failed` → "{step words} failed: {error}", `order_created` → "Order {order_number} created by {by}", `recovered` → "Recovered after a stop". Times shown with `fmtDT` in IST.

- [ ] **Step 1:** zod, `history.ts`, `IntakeHistory.tsx` (an `<ol>` with each line's time, words and a tone dot; `ActivityFeed` look-alike from the kit, no new CSS rule unless a token-only one), wire into the sheet, the row chip and the order page.
- [ ] **Step 2:** Seed twin as above, so `npm run dev`, smoke and the gallery show a history and a failed row with no server.
- [ ] **Step 3:** Web gate, then `npm run budget` (initial JS ≤ 260 KB, CSS ≤ 48 KB).
- [ ] **Step 4:** Commit: `git commit -m "Show an intake row's history on the inbox and the order"`

### Task 7: Tests, docs and the full gates

**Files:**
- Create: `backend/tests/intake/test_history.py`
- Modify: `web/tests/domain/` (a test of `stepLine` and `chipOf` with `problem`)
- Modify: `backend/ARCHITECTURE.md` section 8 (the row at once, history, give-up hook, sweep, retry), `backend/TASKS.md` (BE-24 note), `docs/STATUS.md`, `web/CLAUDE.md` invariant 3 intake paragraph (history and Try again).

- [ ] **Step 1:** Backend tests through testcontainers (never the dev database), feeding raw mail with `receive_message` as `tests/intake` already does:
  - `test_every_mail_is_a_row_at_once` — an accepted mail has a draft before any job runs; events `received`.
  - `test_a_too_large_mail_is_a_row_with_its_problem` — `problem == "too_large"`, status `needs_review`, event `received failed`.
  - `test_a_repeated_mail_makes_one_row` — same Message-ID twice → one draft.
  - `test_the_sweep_never_doubles_a_row` — run `extract` and `sweep` for the same message; one draft.
  - `test_the_sweep_recovers_a_row_and_a_stuck_reading` — delete the draft (owner engine) → sweep makes it with `recovered`; set `reading` with no job → sweep sets `done` with a `failed` event.
  - `test_a_jobs_last_failure_is_on_the_row` — make `read_documents` raise on every attempt; after the last, the draft is `reading == "done"` and has `read_files failed`.
  - `test_a_failing_give_up_handler_is_logged_not_raised` — a handler that raises; the job still records its own failure.
  - `test_try_again_rules` — open draft → 200 and `retried`; created → 409 `intake.not_open`; too-large → 409 `intake.cannot_retry`; twice quickly → one queued job.
  - `test_a_failed_mail_can_become_an_order_by_hand` — change the too-large draft's fields, confirm → order and `order_created`.
  - `test_people_actions_are_in_the_history` — change, dismiss, reopen, confirm each write their event with `by`.
- [ ] **Step 2:** Run: `uv run pytest tests/intake -q`. Expected: all pass. Then the backend gate and the full `uv run pytest` in CI's shards' way only if time allows; CI runs it on push.
- [ ] **Step 3:** Web: `npm test`, `npm run lint`, `npm run typecheck`, `npm run knip`, `npm run build`, `npm run budget`, and `SMOKE_DEMO=true npm run smoke` against `npm run preview`.
- [ ] **Step 4:** Docs as listed; `docs/STATUS.md` gets a dated line.
- [ ] **Step 5:** Commit: `git commit -m "Test and document the intake history"`
