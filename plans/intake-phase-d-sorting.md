# Intake Phase D: sorting and splitting — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every mail is sorted by kind (`new_order`, `change`, `cancel`, `question`, `not_order`), and a mail that orders several searches becomes one draft per order, each judged, shown and created on its own.

**Architecture:** `intake_drafts` gains `position` (unique with the message) and `kind`. Position 0 is made with the message as today; Claude's reading becomes `ClaudeMail{kind, orders[]}` and `record_claude` makes positions 1..n and reads each from its own order. What belongs to the mail (`reading`, `problem`, the mail-level history steps) stays shared: `reading` is always written for every draft of a message, `problem` exists only on failed mail, which is never split, and mail-level events carry no `draft_id`. What belongs to one order (fields, `kind`-based status, `checked`, a person's actions) is per draft. A change or cancel is linked through the existing `duplicate_of_order_id`.

**Tech Stack:** Python 3.14, SQLAlchemy async, Alembic, Procrastinate, Pydantic structured output through `infrastructure/claude.parse`; React 19 + zod/mini.

**Spec:** `docs/superpowers/specs/2026-12-02-automatic-mail-intake-design.md`, section "Phase D". Phase C (`plans/intake-phase-c-reading.md`) is built just before this; read `backend/ARCHITECTURE.md` section 8 for what exists.

## Global Constraints

- No tests during development (owner, 20 Nov): Tasks 1–3 run the gates and manual checks only; Task 4 writes and runs every test of this phase, including each Review Focus test.
- No comments in code; smallest correct code; match neighbouring style; no new dependency.
- Backend rules (`backend/CLAUDE.md`): outside calls only from `jobs.py` with no transaction open; migrations use `migrations/helpers.py` where it applies; `intake/rules/` stays standard-library only.
- Contract additive (CI oasdiff): three new fields on `DraftOut` only, no field changed or removed, no endpoint changed; regenerate with `uv run python scripts/contract.py` from `backend/`.
- Kinds, verbatim: `new_order`, `change`, `cancel`, `question`, `not_order`. Without Claude: `new_order` when the mail has a form or a property address, else `question`. Only `new_order` may ever become `ready`.
- Tests never call Claude and never set a real key: patch `titlecrm.infrastructure.claude.parse` in-process (`test_claude.py`'s `keyed` and `answering`).
- Phase C lands first in the same files. Use C's names: `receiving.to_read()`, `rules.senders()`, `IntakeDraft.ordered_by_address`/`ordered_by_name` (set in `reread`), `jobs._content(files, images, email: str)`. Migration `0089` has `down_revision = "0088"` (C's `0088_intake_ordered_by.py`); confirm with `uv run alembic heads`.
- Commit messages: one short imperative line, no AI tag. Branch `rahudr07/reducto-ocr`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/reducto-ocr`. Never push.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`. Web gate (from `web/`): `npm run lint && npm run typecheck && npm run knip && npm run build && npm run budget`.

## Review Focus

1. **A second reading of a split mail** (Try again, or files re-read): the same position keeps the same draft id and a person's corrections; a reading with fewer orders dismisses only the extra *open* drafts (by the system, with a reason, bringable back) and never touches a created one; no second row for a position — `test_a_second_reading_keeps_each_draft_and_closes_the_extra_ones` (Task 4).
2. **Dismissing one order of a mail** leaves the others waiting and the message `drafted`; only when every draft is dismissed is the message `dismissed`; bringing any back sets it `drafted` — `test_dismissing_one_order_of_a_mail_leaves_the_others` (Task 4).
3. **History per draft**: mail steps (received, read files, Claude) show on every draft of the mail; `checked`, `changed`, `order_created`, `dismissed`, `reopened` only on their own draft; a draft whose verdict equals its sibling's still gets its own `checked` — `test_each_draft_keeps_its_own_checks_and_shares_the_mail_steps` (Task 4).
4. **No order in the reading**: Claude answers `question` with `orders: []` for a mail that has a form → one draft, `kind = question`, `needs_review`, the rules' values kept; Claude gives no answer → the rules' kind (form → `new_order`; no form, no address → `question`) — `test_a_mail_without_orders_is_sorted_and_waits_for_a_person` (Task 4).
5. **A cancel or change for an open order**: same client and client file number (or address) → `duplicate_of_order_id` is that order and the draft is `needs_review` even when every field reads clean; no matched client → no link, still `needs_review`; dismissing it needs one call — `test_a_cancel_is_linked_to_the_open_order_and_waits` (Task 4).

---

### Task 1: One draft per order of a mail, each with its own history

Behaviour for today's one-order mail is unchanged; this task only makes several drafts per message possible and safe.

**Files:**
- Create: `backend/migrations/versions/0089_intake_batches.py`
- Modify: `backend/src/titlecrm/modules/intake/models.py` (`DraftKind`, `IntakeDraft.position`, `IntakeDraft.kind`, the unique key)
- Modify: `backend/src/titlecrm/modules/intake/history.py` (`note`, `history`)
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`new_draft`, `_refill`, `extract_draft`)
- Modify: `backend/src/titlecrm/modules/intake/loading.py` (`recheck`, `present_one`, `events_of`)
- Modify: `backend/src/titlecrm/modules/intake/service.py` (`change_draft`, `confirm_draft`, `apply_to_order`, `dismiss_draft`, `reopen_draft`, `retry_draft`)
- Modify: `backend/src/titlecrm/modules/intake/queries.py` (`order_documents`)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`read_with_claude`'s status read)
- Modify: `backend/scripts/intake_send.py:51`

**Interfaces:**
- Produces:
  - `class DraftKind(StrEnum)`: `NEW_ORDER = "new_order"`, `CHANGE = "change"`, `CANCEL = "cancel"`, `QUESTION = "question"`, `NOT_ORDER = "not_order"` (in `models.py`).
  - `IntakeDraft.position: Mapped[int] = mapped_column(server_default=text("0"))`; `IntakeDraft.kind: Mapped[DraftKind] = mapped_column(Choice(DraftKind), server_default=text("'new_order'"))`; table args: `UniqueConstraint("tenant_id", "message_id", "position")` replaces `UniqueConstraint("tenant_id", "message_id")`, plus `CheckConstraint("position >= 0", name="position")` and `one_of("kind", DraftKind)`.
  - Migration `0089`: add `position integer NOT NULL DEFAULT 0` and `kind text NOT NULL DEFAULT 'new_order'` to `intake_drafts`; checks `ck_intake_drafts_position` and `ck_intake_drafts_kind`; drop `uq_intake_drafts_tenant_id_message_id`, create `uq_intake_drafts_tenant_id_message_id_position`. Downgrade: delete drafts with `position > 0`, then reverse each step. `intake_stale_messages()` is not changed (see below).
  - `history.note(ctx, message_id, step, result, detail=None, draft_id: UUID | None = None) -> None`: no lookup any more; writes `draft_id` as given. Mail-level steps pass none: `received`, `read_email`, `read_files`, `read_with_claude`, `retried`, `recovered`, and every give-up / stopped failure. Draft-level steps pass the draft's id: `checked`, `changed`, `order_created`, `dismissed`, `reopened`.
  - `history.history(ctx, message_id, draft_id: UUID | None = None) -> list[IntakeEvent]`: with a `draft_id`, only events whose `draft_id` is null or equals it (so Phase A rows, which all carry their one draft's id, still show whole).
  - `loading.events_of(ctx, message_id, draft_id: UUID | None = None) -> list[EventOut]` passes it through; `present_one` passes `draft.id`; `queries.order_documents` passes `newest.id`.
  - `recheck(ctx, draft)`: "changed since last checked" compares with the last `checked` event of `history(ctx, draft.message_id, draft.id)` whose `draft_id == draft.id`; writes its `checked` with `draft_id=draft.id`.
  - `receiving.new_draft(...)`: inserts `position=0`, `ON CONFLICT DO NOTHING` on `["tenant_id", "message_id", "position"]`. `_refill`, `extract_draft` and `scripts/intake_send.py` select the draft with `IntakeDraft.position == 0`.
  - `dismiss_draft`: `message.status = MessageStatus.DISMISSED` only when no other draft of the message has a status other than `dismissed`; otherwise the message status is left as it is.
  - `retry_draft`: `reading = "reading"` is set with one `update(IntakeDraft).where(IntakeDraft.message_id == draft.message_id)` (every draft of the mail), not on the one draft.
  - `read_with_claude`: `status` becomes `wanted = exists().where(IntakeDraft.message_id == message, IntakeDraft.status.in_(OPEN))`; `closed` is skipped when not `wanted`.
  - The sweep keeps `intake_stale_messages()` as it is: `no_draft` means no draft at any position, which stays exact because position 0 is always made first (with the message, or by `_recover`) and drafts are never deleted; the `stuck` branch may name a split mail once per draft, and `_unstick` is a no-op the second time.

- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** `scripts/dev.sh`; `uv run alembic upgrade head`; `uv run alembic downgrade -1 && uv run alembic upgrade head`; backend gate; `uv run pytest tests/intake -q`. Expected: migration round-trips; gate clean; existing intake tests pass (none depends on mail-level events carrying a draft id; if one asserts it, note it for Task 4 and do not change the test now).
- [ ] **Step 3:** Commit: `git commit -m "Allow several intake drafts per mail, each with its own history"`

### Task 2: Claude sorts the mail and lists its orders

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/schemas.py` (`ClaudeMail`; `DraftOut.kind`, `position`, `orders_in_mail`)
- Modify: `backend/src/titlecrm/modules/intake/templates/claude_reading.txt`
- Modify: `backend/src/titlecrm/modules/intake/reading.py` (`MAX_ORDERS`, `FEWER`, `reread`, `record_claude`, `_add_drafts`, `_drop_extra`)
- Modify: `backend/src/titlecrm/modules/intake/loading.py` (`recheck`, `present`)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`read_with_claude` asks for `ClaudeMail`)
- Modify: `contracts/openapi.yaml` (regenerated)

**Interfaces:**
- Consumes: `DraftKind`, `IntakeDraft.position`/`kind`, `note(..., draft_id=)` (Task 1).
- Produces:
  - `class ClaudeMail(BaseModel): kind: DraftKind; orders: list[ClaudeReading]` (`ClaudeReading` stays the one-order model, so `_claude()` is unchanged). `read_with_claude` calls `claude.parse(system=PROMPT, content=content, output=ClaudeMail)`.
  - `DraftOut` gains, as its last fields: `kind: DraftKind`, `position: int` (0-based), `orders_in_mail: int` (drafts of the message in any status). `present()` fills `orders_in_mail` from one `select(IntakeDraft.message_id, func.count()).where(IntakeDraft.message_id.in_(ids)).group_by(IntakeDraft.message_id)`.
  - `reading.py`: `MAX_ORDERS = 20`; `FEWER = "A new reading of this mail found fewer orders."`.
  - `reread(ctx, message_id, claude=None, after=None, *, position: int = 0, kind: DraftKind | None = None, several: bool = False) -> None`: locks the draft at `position`. With `several`, the rules' readings are not used except the email's `client_id` (`email = rules.Read({k: v for k, v in email.fields.items() if k == "client_id"}, (), ())`, `found = {}`), so one form's address is never copied onto every order; file roles then only gain `"form"` for this draft's `merged.form` and are never cleared. Without `several`, roles are set as today. Kind: `draft.kind = kind` when given, else `NEW_ORDER if merged.form is not None or draft.property_street else QUESTION`.
  - `async def _add_drafts(ctx, message_id: UUID, count: int) -> None`: inserts positions `1..count-1` (`status=needs_review`, `reading="done"`, empty JSON as `new_draft`), `ON CONFLICT DO NOTHING` on `(tenant_id, message_id, position)`.
  - `async def _drop_extra(ctx, message_id: UUID, kept: int) -> None`: each *open* draft with `position >= kept` becomes `dismissed`, `dismiss_reason = FEWER`, `decided_at = ctx.now`, `decided_by_id = None`, with a `dismissed` event `{"reason": FEWER}` for its draft id.
  - `record_claude(ctx, message_id, reading: ClaudeMail | None, documents, unread=None)`:

    After setting `reading = "done"` on every draft of the message, and handling `reading is None` as today (a mail-level event), then:

    ```python
    orders = reading.orders[:MAX_ORDERS]
    reads = [await _claude(ctx, message_id, order, documents) for order in orders]
    await note(ctx, message_id, Step.READ_WITH_CLAUDE, Result.DONE,
               {"fields": sum(len(r.fields) for r in reads), "orders": len(reading.orders),
                "kind": reading.kind.value})
    await _add_drafts(ctx, message_id, len(reads))
    for position, read in enumerate(reads or [None]):
        await reread(ctx, message_id, read, position=position, kind=reading.kind,
                     several=len(reads) > 1)
    await _drop_extra(ctx, message_id, max(len(reads), 1))
    ```
  - `recheck`: `whole` also needs `draft.kind is DraftKind.NEW_ORDER`; the `checked` detail gains `"kind": draft.kind.value`. A `change` or `cancel` is linked by the existing `duplicate_of_order_id` (same client, same client file number or address, order open); there is no new link column.
  - Prompt: the second sentence becomes "An order arrives as an email, sometimes with no attachment at all, and often forwarded; one email may order several searches, or none." (keep C's forwarded-mail sentence after it). Insert before "For each detail, report:":
    > First sort the email. kind is "new_order" when it orders one or more new searches; "change" when it changes an order already placed (a revised form, a corrected name, address or product); "cancel" when it cancels an order; "question" when it asks about an order or the service without ordering; "not_order" for anything else, such as an invoice, an advertisement or an automatic reply. Then list under orders each search the email orders, one entry per property, in the order they appear; for a change or a cancel, the one entry it is about; no entry for a question or anything else. A detail given once for all the orders, such as the client file number, the speed or an instruction, goes on each order it applies to.

    and change "For each detail, report:" to "For each order and each of its details, report:".

- [ ] **Step 1:** Implement the above; `uv run python scripts/contract.py`.
- [ ] **Step 2:** Backend gate; `uv run pytest tests/intake -q --ignore=tests/intake/test_claude.py`. Expected: clean; `git diff contracts/openapi.yaml` adds `kind`, `position`, `orders_in_mail` to `DraftOut` (and the `DraftKind` enum) and nothing else. `test_claude.py` fails until Task 4 wraps its answers in `ClaudeMail`; say so in the report.
- [ ] **Step 3:** Manual check in `uv run python` against the dev database: key set only in that process to a dummy value, `titlecrm.infrastructure.claude.parse` replaced by a stub returning a `ClaudeMail(kind=new_order)` with three orders whose quotes are three lines of one synthetic body-only mail (three addresses on `.example` data), fed through `scripts.intake_send`'s path then `read_documents` and `read_with_claude`. Expected: three drafts at positions 0, 1, 2 with their own streets; one `read_with_claude` event with `orders: 3` and `draft_id` null; a `checked` event per draft. Run the stub again with two orders: position 2 is `dismissed` with `FEWER`; positions 0 and 1 keep their ids.
- [ ] **Step 4:** Commit: `git commit -m "Sort intake mail by kind and split one draft per order"`

### Task 3: The inbox shows the kind and the orders of one mail

**Files:**
- Modify: `web/src/domain/intake/intake.api.ts` (`Draft`)
- Modify: `web/src/domain/intake/takeIn.ts` (`KINDS`, `batchOf`, `chipOf`, `queueOf`)
- Modify: `web/src/features/production/orders/inbox/draftText.ts` (`statusLine`, `DISMISS_AS`)
- Modify: `web/src/features/production/orders/inbox/InboxQueue.tsx`, `DraftSheet.tsx`, `InboxPage.tsx`
- Modify: `web/src/domain/intake/history.ts` (`stepLine`)
- Modify: `web/src/domain/intake/seedDrafts.ts`, `seedHistory.ts`, `useInbox.ts` (`decided`)

**Interfaces:**
- Consumes: `DraftOut.kind`, `position`, `orders_in_mail` (Task 2).
- Produces:
  - zod `Draft`: `kind: z.enum(['new_order', 'change', 'cancel', 'question', 'not_order'])`, `position: z.number()`, `orders_in_mail: z.number()` (required; the seed's `BLANK` gets `kind: 'new_order', position: 0, orders_in_mail: 1`).
  - `batchOf(d: WireDraft): string | null` → `` `${d.position + 1} of ${d.orders_in_mail} in this mail` `` when `orders_in_mail > 1`, else `null`. Shown in `InboxQueue` as its own 13px line under the client line (and in the button's label), and in `DraftSheet`'s first line after `place`.
  - `queueOf`: after rush and `received_at`, ties break by `message.id`, then `position`, so a mail's orders sit together in order.
  - `chipOf`: after `created`, `dismissed`, `problem` and `reading`, a non-`new_order` kind gives: `change` → `Change to ${number}` / `Change to an order` (tone `r`); `cancel` → `Cancel ${number}` / `Cancel an order` (`r`); `question` → `A question` (`b`); `not_order` → `Not an order` (`n`), where `number` is `duplicate_of_order_number`.
  - `statusLine`, after the `reading` line, for a non-`new_order` open draft: `change` → "This mail asks to change order N." / "This mail asks to change an order, but no open order matches it."; `cancel` → "This mail asks to cancel order N. Cancel it on the order, then dismiss this mail." / "This mail asks to cancel an order, but no open order matches it."; `question` → "This mail asks a question; it is not an order. Answer it from your mail, then dismiss it."; `not_order` → "This mail does not look like an order. Dismiss it, or fill it in and create the order if it is one."
  - `DISMISS_AS: Record<'cancel' | 'question' | 'not_order', string>` = `{ cancel: 'Cancel request, handled on the order', question: 'A question, not an order', not_order: 'Not an order' }`.
  - `InboxPage` actions for an open draft: `question` / `not_order` → primary "Dismiss" calling `dismiss(DISMISS_AS[kind])` (one step, no dialog), with "Create order" as the outline button; `cancel` with a link → primary "Open order N" (navigate), outline "Dismiss" calling `dismiss(DISMISS_AS.cancel)`; `change` keeps today's revision/duplicate actions. Enter does the primary action.
  - `stepLine`: `read_with_claude` done adds `` ` · ${orders} orders` `` when `detail.orders > 1` and `` ` · sorted as ${KIND_WORD}` `` when `detail.kind` is not `new_order` (`a change`, `a cancellation`, `a question`, `not an order`); `checked` with a non-`new_order` `detail.kind` reads "Waiting for a person: <kind word>" (tone `warn`).
  - Seed twin: a batch mail `seed-bt-0412-1` / `seed-bt-0412-2` sharing one `message` (same `id`, `received_at`, one PDF of two orders), `position` 0 and 1, `orders_in_mail: 2`, each with its own street and Claude readings on page 1 and page 2; and a question `seed-q-0415` (`kind: 'question'`, no files, subject "Question about order 4192254-2", `missing` the required fields). `seedHistory` gives the batch `read_with_claude` `{fields, orders: 2}` and the question `{fields: 0, orders: 0, kind: 'question'}`; `decided()` in `useInbox` keeps a non-`new_order` draft `needs_review`.

- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** Web gate. Expected: clean.
- [ ] **Step 3:** `npm run dev`; open the Order inbox on the seed twin at 1280 px and 390 px. Expected: the two batch rows sit together, each with "1 of 2 in this mail" / "2 of 2 in this mail"; opening each shows its own address and the shared files; the question row shows the "A question" chip, its line, and Dismiss removes it in one press (it appears under Dismissed with "A question, not an order"); no horizontal scroll at 390 px.
- [ ] **Step 4:** Commit: `git commit -m "Show the kind and the orders of one mail in the inbox"`

### Task 4: Tests, docs and the full gates

**Files:**
- Modify: `backend/tests/intake/test_claude.py` (`answering` wraps a `ClaudeReading` as `ClaudeMail(kind=DraftKind.NEW_ORDER, orders=[found])`, a `ClaudeMail` passes through, `None` stays `None`)
- Create: `backend/tests/intake/test_sorting.py`
- Modify: `backend/tests/intake/test_history.py`, `test_api.py` (only where Task 1 changed what they assert)
- Modify: `backend/ARCHITECTURE.md` section 8, `backend/TASKS.md` (BE-24 note), `docs/STATUS.md` (a dated line)

Helpers in `test_sorting.py`: `mailed(*orders, kind="new_order")` builds a `ClaudeMail` from `test_claude.answer(...)` values; synthetic mail on `.example` domains only, clients from `world(http)` (`orders@keystonesettlement.example` is KEY).

- [ ] **Step 1:** Write the tests:
  - `test_three_orders_in_one_mail_become_three_drafts` — `keyed`; one PDF whose page 1, 2 and 3 each hold one order (`Property Address: 12 Elm St, Dover, DE 19901`, `14 Elm St…`, `16 Elm St…`), answered with three orders each quoting its own page → three drafts, positions `[0, 1, 2]`, streets `12/14/16 Elm St`, all `client_id == KEY`, `orders_in_mail == 3` on each in `GET /api/intake/drafts`; `GET …/documents` for each returns the same `message_id` and files; creating an order from position 1 leaves 0 and 2 open.
  - `test_a_second_reading_keeps_each_draft_and_closes_the_extra_ones` (Review Focus 1) — after the three-order reading, change draft 1's street by `POST …/change`, create an order from draft 0; answer again with two orders and retry draft 1 → draft ids at positions 0 and 1 unchanged, draft 1 keeps the person's street, draft 0 still `created`, draft 2 `dismissed` with `dismiss_reason == "A new reading of this mail found fewer orders."`; exactly three rows for the message; then answer with one order and retry: draft 1 is dismissed too, draft 0 untouched.
  - `test_dismissing_one_order_of_a_mail_leaves_the_others` (Review Focus 2) — three drafts; dismiss draft 2 → message status `drafted`, drafts 0 and 1 still listed as waiting; dismiss 0 and 1 → message `dismissed`; reopen 1 → message `drafted`.
  - `test_each_draft_keeps_its_own_checks_and_shares_the_mail_steps` (Review Focus 3) — two orders with identical readings except the street; `GET` each draft: both histories hold the `received`, `read_files` and `read_with_claude` events (`detail.orders == 2`); each has its own `checked`; a `changed` on draft 1 is absent from draft 0's history; draft 0 and draft 1 each have a `checked` even though their verdict details are equal.
  - `test_a_mail_without_orders_is_sorted_and_waits_for_a_person` (Review Focus 4) — parametrised: (a) `keyed`, `ClaudeMail(kind="question", orders=[])` for a mail with a `Label: value` form → one draft, `kind == "question"`, status `needs_review`, the form's street kept; (b) `keyed`, `answering(None)` for the same mail → `kind == "new_order"`; (c) no key, a body "Can you tell me when order 4192254-2 will be done?" with no file → `kind == "question"`, `needs_review`; (d) no key, the clean form mail → `kind == "new_order"` and `ready`. Then `POST …/dismiss` with `{"reason": "A question, not an order"}` on (c) succeeds in one call.
  - `test_a_cancel_is_linked_to_the_open_order_and_waits` (Review Focus 5) — create an open order for KEY with client file number `26-0412`; a mail from KEY answered `ClaudeMail(kind="cancel", orders=[<client_file_number 26-0412 and every required field read clean>])` → `duplicate_of_order_id` is that order, `kind == "cancel"`, status `needs_review`, the last `checked` detail has `kind == "cancel"`; the same mail from an unknown sender → no link, `needs_review`.
  - `test_more_orders_than_kept_are_noted` — 21 orders answered → 20 drafts; the `read_with_claude` event's `orders == 21`.
  - `test_the_sweep_leaves_a_split_mail_alone` — after a three-order reading, `jobs.repair(engine, now + 1 h)` makes no new draft and writes no `recovered` event.
- [ ] **Step 2:** Run `uv run pytest tests/intake -q`, then the backend gate, then `uv run pytest -q`. Expected: all pass, no call leaves the process (every Claude call goes to `answering`'s stub).
- [ ] **Step 3:** Web gate again. Expected: clean.
- [ ] **Step 4:** Docs: `ARCHITECTURE.md` section 8 — `position` and the unique key `(tenant_id, message_id, position)`; `kind` and how it is set (Claude, else the rules' rule), only `new_order` can be `ready`; a change or cancel is linked through `duplicate_of_order_id`; `ClaudeMail` and `record_claude`'s splitting, `MAX_ORDERS`, the fewer-orders dismissal; what a draft shares with its mail (`reading` written for all, `problem` only on unsplit failed mail, mail-level events with no `draft_id`) and what it keeps (`checked` and a person's steps); the message is dismissed only when all its drafts are; the sweep's `no_draft` unchanged and why; the receiving step 5 text's `ON CONFLICT` key. `TASKS.md` BE-24 note; `docs/STATUS.md` dated line.
- [ ] **Step 5:** Commit: `git commit -m "Test and document sorting and splitting intake mail"`
