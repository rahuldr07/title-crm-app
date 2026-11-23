# PDF orders and the client's order form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Read order PDFs (typed by rules, scanned by Claude when configured), keep where every value came from, and show the client's form beside the details on the Order inbox and on the order page, shaped for each stage.

**Architecture:** `intake` keeps owning every file. A `pdf`-queue job reads each attachment in a child process (pypdfium2, Pillow) into page images and text lines with boxes; the existing rules read those lines like the email body and a merge step writes the draft's values plus a `readings` map (source, page, box, quote, state). An optional Claude job adds a second reading, checked against the text layer. The web gets one lazy-loaded document viewer used by a rewritten inbox and new order-page parts, on both the seed and server paths.

**Tech Stack:** Python 3.14, FastAPI, SQLAlchemy 2.0 async, Alembic, Procrastinate, pypdfium2 5.13.0, Pillow, anthropic `>=1.8,<2`; React 19, TypeScript, Vite, TanStack Query and Router, zod/mini, Tailwind and the `tf-*` kit.

**Spec:** `docs/superpowers/specs/2026-11-23-pdf-orders-and-order-form-design.md` (mockup `docs/superpowers/specs/2026-11-23-order-form-view-mockup.html`). Read both before any task.

Branch `ui-redesign`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/ui-redesign`.

## Global Constraints

- No tests during development (owner, 20 Nov). Each task ends with fast checks only; Task 13 writes and runs the tests.
- Backend fast check, from `backend/`: `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`.
- Web fast check, from `web/`: `npm run lint && npm run typecheck && npm run build && npm run budget`.
- Initial JS ≤ 260 KB (about 258.3 KB now) and CSS ≤ 48 KB gzip, both in `web/scripts/budget.mjs`; never raise a cap. The viewer is `lazy(() => import('@/shared/ui/DocViewer'))`; no PDF library in the web.
- Never touch the dev database (`localhost:5433`), never start servers (the gate scripts may: `npm run budget` starts `vite preview` and Chromium; Task 13 Step 3 starts and stops its preview), never use `git stash`.
- Tenant isolation is Postgres RLS: every new table through `company_table()` / `company_table_args()`, or, for an append-only table that is not audited, `enable_tenant_rls()` + `grant_app()` as `0059_email_intake.py` did for attachments; storage keys through `storage.key_for(tenant_id, ...)`.
- The contract changes only additively (`uv run python scripts/contract.py` after each API change); oasdiff fails a breaking change. No enum gains a value, no field changes type.
- `orders` never imports `intake`; `intake → orders` is the only edge. Every public read and write in `queries.py` / `service.py` calls `ctx.require(...)` first, as `create_order` does (`orders/service.py:106`; `tests/architecture/test_source.py` checks it); an exported function never returns an ORM object.
- Rules files import only the standard library and `core.money`, `core.dates`, `core.refusal`, `core.floors`. Outside systems are called only from `jobs.py` with no transaction open.
- No comments in code, in any folder. `backend/ARCHITECTURE.md` section 8 is updated in the same task as the rule it states.
- `classic.css` and the Commitment report are not touched. Colours are tokens from `tokens.css`.
- Time in the web through `now()`; `wallNow()` only for server-decided figures.
- Copy is the spec's, word for word, where the spec quotes it.
- The form toggle key is `o` (not the mockup's `F`; `f` finishes a stage app-wide).
- Commits: one short imperative line, no body, no AI tag, built from a fresh index (`GIT_INDEX_FILE=$(mktemp -u) git read-tree HEAD; git add <files>`). Do not push.

## Review Focus

The final task (13) pins each line with a test; the owning task is named.

1. **A bad file**: encrypted, corrupt, a 500-page PDF, a decompression bomb, a `.pdf` that is really HTML. Expect the attachment marked `locked`, `unreadable` or `pages_kept = 30`, the worker alive, the draft `done` and usable from the email. (Tasks 1, 2)
2. **A scanned fax with Claude off**: no call is made, the form's fields are `unreadable`, Create says how many to check, the viewer outlines the page and says the exact line cannot be marked. (Tasks 3, 4, 9)
3. **A person fixes a field while the reading job is still running**: the correction survives the later re-read, and Create waits on "Still reading the form…" rather than creating from the email alone. (Tasks 3, 8)
4. **Someone who may not see the order asks for its form**: a page image, attachment or document list of an order outside `visible_order_ids()`, or of another company, answers 404, never the file. (Task 6)
5. **Names that do not fit LAST, FIRST**: "Estate of Walter P. Nunn", "Anita R. Desai-Kapoor", "Margaret O'Donnell", "John A. Smith Jr.", "First Sample Bank", "Hale Family Trust". Expect `NUNN, WALTER P` (estate), `DESAI-KAPOOR, ANITA R`, `O'DONNELL, MARGARET`, `SMITH, JOHN A JR`, and the last two as written in upper case. (Task 7)

---

### Task 1: Read a file in an isolated process

**Files:**
- Modify: `backend/pyproject.toml`, `backend/uv.lock` (`uv add pypdfium2==5.13.0 pillow`; Pillow at the newest version the 7-day cooldown allows)
- Modify: `backend/src/titlecrm/core/config.py`
- Create: `backend/src/titlecrm/infrastructure/pdf_reading.py`
- Modify: `backend/ARCHITECTURE.md` (section 2 `infrastructure/`, section 8 "Not built yet"), `backend/CLAUDE.md` (settings paragraph)

**Interfaces:**
- Produces:
  - `Settings.pdf_read_seconds: int = 60`, `Settings.pdf_read_memory_mb: int = 1024`, `Settings.pdf_max_pages: int = 30`
  - `type Box = tuple[float, float, float, float]` (fractions of the page, top-left origin)
  - `@dataclass(frozen=True, slots=True) class Line: text: str; box: Box`
  - `@dataclass(frozen=True, slots=True) class Page: number: int; width: float; height: float; image: bytes; thumb: bytes; lines: tuple[Line, ...]; scanned: bool`
  - `class ReadState(StrEnum)`: `READ = "read"`, `SCANNED = "scanned"`, `PARTLY_SCANNED = "partly_scanned"`, `UNREADABLE = "unreadable"`, `LOCKED = "locked"`, `NOT_A_DOCUMENT = "not_a_document"`
  - `@dataclass(frozen=True, slots=True) class FileReading: state: ReadState; page_count: int; pages: tuple[Page, ...]`
  - `async def read_file(data: bytes, content_type: str, filename: str) -> FileReading`

- [ ] **Step 1: Add the settings** to `core/config.py` with the defaults above (positive integers, `Field(gt=0)`).
- [ ] **Step 2: Write `read_file`.** It decides the kind (PDF by type or `.pdf` name and a `%PDF-` head; image by `image/png|jpeg|tiff` and Pillow; anything else `NOT_A_DOCUMENT` without starting a child). It runs `sys.executable -I -m titlecrm.infrastructure.pdf_reading <kind> <tmpdir> <max_pages> <memory_mb> <seconds>` with `asyncio.create_subprocess_exec`, the bytes on stdin, the memory and CPU limits on argv (no `preexec_fn`: it is unsafe with the worker's threads), and `asyncio.wait_for(..., pdf_read_seconds)`; on timeout it kills the child. A non-zero exit, a timeout or bad output gives `FileReading(UNREADABLE, 0, ())`. It reads `pages.json` and the PNGs from the temp directory, then removes it. Calls `outside_transaction("pdf")` first.
- [ ] **Step 3: Write the child** (`main()` under `if __name__ == "__main__"`), which first calls `resource.setrlimit` for `RLIMIT_AS` (memory) and `RLIMIT_CPU` (seconds) from its argv: PDF through `pypdfium2.PdfDocument` (a password error prints `locked`), each page rendered to 1600 px wide and 160 px wide PNGs (`render(scale=...).to_pil()`), lines from `get_textpage()` rectangles (`count_rects`, `get_rect`, `get_text_bounded`) merged when their vertical centres are within half a line height, sorted top to bottom then left to right, boxes converted to fractions; images through Pillow, each frame one page, no lines. A page with fewer than 20 non-space characters is scanned. State: all pages scanned `SCANNED`, some `PARTLY_SCANNED`, none `READ`. Pages past `max_pages` are counted in `page_count` but not rendered.
- [ ] **Step 4: Update `ARCHITECTURE.md`** (the reader, its limits, why a child process) and the settings paragraph in `backend/CLAUDE.md`.
- [ ] **Step 5: Fast check** (backend). Expected: all four pass.
- [ ] **Step 6: Commit** `Read order files in a limited child process`.

### Task 2: Store pages and run the reading job

**Files:**
- Create: `backend/migrations/versions/0080_intake_documents.py`
- Modify: `backend/src/titlecrm/modules/intake/models.py`, `backend/src/titlecrm/core/database.py` (`SCHEMA_REVISION = "0080"`)
- Create: `backend/src/titlecrm/modules/intake/reading.py`
- Modify: `backend/src/titlecrm/modules/intake/jobs.py`, `backend/src/titlecrm/modules/intake/receiving.py`, `backend/src/titlecrm/modules/intake/loading.py` (`recheck`)
- Modify: `backend/ARCHITECTURE.md` section 8

**Interfaces:**
- Consumes: `read_file`, `FileReading`, `ReadState` (Task 1).
- Produces:
  - Table `intake_pages` (tenant RLS, append-only, not audited; model `company_table_args(..., access="append", audited=False)`): `attachment_id` (FK to `intake_attachments` on `(tenant_id, id)`, cascade), `number int >= 1`, `width real`, `height real`, `image_key text`, `thumb_key text`, `scanned bool`, `lines jsonb` (`[{"t": str, "b": [x0, y0, x1, y1]}]`); unique `(tenant_id, attachment_id, number)`. Model `IntakePage`.
  - `intake_attachments` adds `role text null` (`form`, `other`, `file`), `read_state text null` (the six `ReadState` values), `page_count int null`, `pages_kept int null` (`len(FileReading.pages)`).
  - `intake_drafts` adds `parcel_number text null`, `legal_description text null`, `lender text null`, `former_names jsonb '[]'`, `instructions jsonb '[]'`, `readings jsonb '{}'`, `reading text not null default 'done'` (`reading`, `done`), `applied bool not null default false`. `readings` is audited with the draft (one audit row per re-read; accepted).
  - Job `intake.read_documents(message: UUID)` on queue `pdf`, attempts 3.
  - `reading.record_pages(ctx: RequestContext, message_id: UUID, found: dict[UUID, tuple[FileReading, tuple[tuple[str, str], ...]]]) -> None` (attachment id → reading and its `(image_key, thumb_key)` per page).
  - Storage keys `<tenant>/intake/<message id>/pages/<position>-<n>.png` and `...-<n>-thumb.png`.

- [ ] **Step 1: Write migration 0080** by hand: create `intake_pages`, then `enable_tenant_rls("intake_pages")` and `grant_app("intake_pages", "append")` (as `0059_email_intake.py:207-208`; deletes come by cascade; `company_table()` always audits), `op.add_column` for the new columns with the checks above.
- [ ] **Step 2: Add the model fields** to `IntakeAttachment` and `IntakeDraft`, and the `IntakePage` model.
- [ ] **Step 3: Queue the job.** In `receiving.extract_draft`, when the message has attachments, set `draft.reading = "reading"` and `core.jobs.defer(ctx, "intake.read_documents", queueing_lock=f"intake.read:{message.id}", message=message.id)`.
- [ ] **Step 4: Write the job** in `jobs.py`: load the attachments' keys in one read, then outside a transaction `storage.get`, `read_file`, `storage.put` each page's PNGs; then one transaction calls `reading.record_pages`, which writes the pages (insert with `on_conflict_do_nothing`, so a retry after a commit is harmless) and attachment states and sets the draft's `reading = "done"` (left `"reading"` when it queues Claude, Task 4). A failure deletes the written PNGs, as `receive_message` does.
- [ ] **Step 5: `recheck`** keeps a draft `needs_review` while `reading == "reading"`.
- [ ] **Step 6: Update section 8** (the job, the table, the keys, the states).
- [ ] **Step 7: Fast check** (backend).
- [ ] **Step 8: Commit** `Store the pages of order attachments`.

### Task 3: Rules over the form's text, with page and box

**Files:**
- Delete: `backend/src/titlecrm/modules/intake/rules.py`
- Create: `backend/src/titlecrm/modules/intake/rules/__init__.py`, `rules/finders.py`, `rules/merge.py`
- Modify: `backend/src/titlecrm/modules/intake/reading.py`, `receiving.py`, `loading.py`, `schemas.py`, `service.py` (`change_draft`)
- Modify: `backend/ARCHITECTURE.md` section 8 (the extraction table gains parcel, lender, legal description, instructions, former names; the merge steps; `ready`)
- Regenerate: `contracts/openapi.yaml`

**Interfaces:**
- Consumes: `IntakePage.lines`, `IntakeAttachment.read_state` (Task 2).
- Produces (all in `rules`, frozen dataclasses with slots):
  - `Where(document: str, page: int | None, box: tuple[float, float, float, float] | None, line: int | None)`; `document` is an attachment id or `"email"`; `line` is the 0-based index of the raw email body line (`EmailOut.lines`), `None` for the subject and "From:".
  - `Source(document: str, kind: Literal["email", "file"], lines: tuple[str, ...], wheres: tuple[Where, ...], scanned: bool)`
  - `Found(value: object, where: Where, quote: str, sure: bool = True)`
  - `Instruction(text: str, where: Where | None, stages: tuple[str, ...] = ())`
  - `Read(fields: dict[str, Found], instructions: tuple[Instruction, ...], former_names: tuple[str, ...])`
  - `Merged(values: dict[str, object], readings: dict[str, dict[str, object]], instructions: list[dict[str, object]], former_names: list[str], form: str | None)`
  - `def read_source(source: Source, mail: Mail, clients: list[ClientFact], products: list[ProductFact], counties: list[CountyFact]) -> Read`
  - `def merge(email: Read, files: dict[str, Read], scanned: frozenset[str], corrected: frozenset[str], previous: Mapping[str, dict[str, object]], claude: Read | None = None) -> Merged`
  - `EXPECTED = (*REQUIRED, "parcel_number")`; `READING_STATES = ("read", "unsure", "conflict", "missing", "unreadable", "confirmed", "chosen", "typed", "left_for_searcher")`
  - `def ready(readings: dict[str, dict[str, object]]) -> bool`
  - Finders now return `tuple[value, int] | None`, the int an index into the lines they were given (`Source.wheres[i]` gives its place; `lines_of` drops blank and quoted lines, so the index is not the body line).
  - `rules/__init__.py` re-exports every name callers use today: `Tier`, `REQUIRED`, `missing`, `same_text`, `extract`, `Mail`, `ClientFact`, `ProductFact`, `CountyFact`.
  - `reading.reread(ctx: RequestContext, message_id: UUID, claude: rules.Read | None = None) -> None`
  - `DraftOut` adds `parcel_number`, `legal_description`, `lender`, `former_names: list[str]`, `instructions: list[InstructionOut]`, `readings: dict[str, ReadingOut]`, `reading: Literal["reading", "done"]`; `ReadingOut(state, source: SourceOut | None, options: list[OptionOut], by: Literal["rules", "claude"])`, `SourceOut(document, page, box: list[float] | None, line, quote)`, `OptionOut(value: str | list[str], from_: Literal["form", "email", "other"] (alias "from"), source: SourceOut)`, `InstructionOut(text, source: SourceOut | None, only_in_email: bool, stages: list[str])`.
  - `DraftChange` adds `parcel_number`, `legal_description` (≤ 2000), `lender` (≤ 200), `confirm: list[FieldName] = []`, `leave_for_searcher: list[FieldName] = []`, where `FieldName` is a `Literal` of the draft's value fields. `former_names` and `instructions` stay as read: `/change` does not take them.

- [ ] **Step 1: Move the rules** into `rules/finders.py` unchanged in behaviour except the index return, and add the five finders of spec section 4 (parcel, lender, legal description, instructions, former names; "(left blank)" counts as not given).
- [ ] **Step 2: Write `merge`** with spec section 4's seven steps: the form is the file whose `Read` has the most fields; equal text (`same_text`) is `read` with the form's source; different text is `conflict` with both options and no value; a missing `EXPECTED` field takes another file's value as a suggestion option; on a scanned form a field found nowhere is `unreadable`; `corrected` fields are copied from `previous` (the draft's existing readings) untouched; `claude` merges as a further source where a rules value that agrees keeps the rules' `Where`.
- [ ] **Step 3: Write `reread`**: return at once for a draft not in `OPEN`; build the email `Source` (subject plus body lines, `Where("email", None, None, n)`) and one `Source` per attachment from its pages' lines, call `read_source` and `merge`, write values (never over `corrected`), `readings`, `instructions`, `former_names`, `evidence` (the quote per field, as today) and the attachments' `role`, then `recheck`. `record_pages` calls it; `extract_draft` uses it for the email-only first reading.
- [ ] **Step 4: `recheck`** uses `rules.ready(readings)` beside the duplicate check and the `reading` flag.
- [ ] **Step 5: `change_draft`**: a sent value sets its reading to `chosen` when it equals an option's value, else `typed`; `confirm` sets `confirmed`; `leave_for_searcher` sets `left_for_searcher` (refused with 422 `intake.cannot_leave` for a field in `REQUIRED`); all are added to `corrected`.
- [ ] **Step 6: Extend the schemas and `loading.present`**, regenerate the contract, update section 8.
- [ ] **Step 7: Fast check** (backend). The existing `tests/intake/test_rules.py` breaks on the index return until Task 13 rewrites it; expected, the fast check runs no pytest.
- [ ] **Step 8: Commit** `Read order details from attached forms with their place on the page`.

### Task 4: Claude reading behind configuration

**Files:**
- Modify: `backend/pyproject.toml`, `backend/uv.lock` (`uv add "anthropic>=1.8,<2"`)
- Modify: `backend/src/titlecrm/core/config.py`
- Create: `backend/src/titlecrm/infrastructure/claude.py`
- Create: `backend/src/titlecrm/modules/intake/templates/claude_reading.txt`
- Modify: `backend/src/titlecrm/modules/intake/schemas.py`, `jobs.py`, `reading.py`, `rules/merge.py`
- Modify: `backend/ARCHITECTURE.md` section 8, `backend/CLAUDE.md` (settings)

**Interfaces:**
- Consumes: `rules.Read`, `rules.Found`, `reading.reread(..., claude=...)` (Task 3); stored page PNGs (Task 2).
- Produces:
  - `Settings.anthropic_api_key: SecretStr | None = None`, `Settings.intake_model: str = "claude-sonnet-5-5"`
  - `async def parse[T: BaseModel](*, system: str, content: list[dict[str, object]], output: type[T], max_tokens: int = 8000) -> T | None` in `infrastructure/claude.py`: `AsyncAnthropic(api_key=...)`, `messages.parse(model=settings().intake_model, max_tokens=..., system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}], messages=[{"role": "user", "content": content}], output_format=output, inference_geo="us")`; returns `response.parsed_output`, or `None` (logged, never the content) when `stop_reason` is `refusal` or `max_tokens`. Calls `outside_transaction("claude")`.
  - `schemas.ClaudeField(value: str | None, document: int, page: int | None, quote: str | None, sure: bool)`, `ClaudeInstruction(text, document, page, quote, stages: list[Literal["search", "typing", "qc"]])`, `ClaudeReading` with one `ClaudeField` per field of spec section 3, `buyers`, `sellers`, `former_names: list[str]`, `instructions: list[ClaudeInstruction]`.
  - `rules.check(found: Found, page_lines: tuple[str, ...] | None, page_wheres: tuple[Where, ...] | None) -> Found`: on a page with text, a quote found (case and spacing ignored) takes that line's `Where`; not found gives `sure=False` and a page-level `Where`; on a scanned page (`None`) the `Where` is page-level and `sure` is Claude's.
  - Job `intake.read_with_claude(message: UUID)`, default queue, attempts 3, queued by `record_pages` only when `settings().anthropic_api_key` is set and the message has a `form` or any scanned page; `record_pages` then leaves `reading = "reading"`, and this job sets `"done"` on every outcome (a reading, a refusal, `None`, a caught and logged exception).

- [ ] **Step 1: Settings and the client** (`infrastructure/claude.py` as above).
- [ ] **Step 2: The prompt** in `templates/claude_reading.txt`: static text, no dates or ids, asking for each field as written, the document number (attachments in the order sent, the email last), page, exact quote, `sure`, and stage suggestions for instructions.
- [ ] **Step 3: The job**: outside a transaction, load the files (PDF bytes inline as base64 `document` blocks; non-PDF files as `image` blocks from the stored page PNGs), call `parse(..., output=ClaudeReading)`; in a transaction, convert to `rules.Read` (client from the sender through `match_client` as today, which reads only `Mail.from_address`; product and county through `find_product`, `find_county` over Claude's text), `check` every quote against the stored lines, and `reread(ctx, message, claude=read)`. `Found.sure=False` becomes `unsure` in `merge`; `by` is `claude`.
- [ ] **Step 4: Update section 8** (when Claude runs, what is sent, `inference_geo`, the quote check, no key means no call) and the settings paragraph.
- [ ] **Step 5: Fast check** (backend).
- [ ] **Step 6: Commit** `Read scanned order forms with Claude when it is configured`.

### Task 5: Revisions: what changed, and applying them

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/queries.py`, `service.py`, `__init__.py`
- Modify: `backend/src/titlecrm/modules/intake/rules/merge.py`, `loading.py`, `service.py`, `schemas.py`, `router.py`
- Modify: `backend/ARCHITECTURE.md` section 8 ("Deciding") and section 3 (the cross-module flows row "Draft order confirmed" gains "Draft applied to an order")
- Regenerate: `contracts/openapi.yaml`

**Interfaces:**
- Produces:
  - `orders.OrderFacts` (frozen): `id, number, status_code, lock_version, created_at, client_file_number, product_id, tier, property_street, property_city, property_state, property_zip, county_id, parcel_number, instructions, buyers: tuple[str, ...], sellers: tuple[str, ...]`
  - `async def order_facts(ctx: RequestContext, order_ids: Collection[UUID]) -> dict[UUID, OrderFacts]` (orders `queries.py`, exported; one query for all)
  - `async def revise_order(ctx: RequestContext, order_id: UUID, body: OrderChange, source: dict[str, str]) -> OrderDetail` (orders `service.py`, exported with `OrderChange`): starts with `ctx.require("orders.edit")`, then `change_order`'s body, its event data `{"fields": [...], **source}`; `change_order` calls the same private helper.
  - `rules.changes(draft: Mapping[str, object], order: Mapping[str, object]) -> list[tuple[str, str | None, str | None]]` over file number, product, tier, address parts, county, parcel, buyers, sellers, instructions (compared through `numbered`).
  - `rules.numbered(instructions: Sequence[str]) -> str | None` in `rules/merge.py`: the list as `1. …` lines, cut to the order's 2000-character note; used by `changes`, `confirm_draft` and `apply_to_order`.
  - `DraftOut` adds `changes: list[ChangeOut]` (`field`, `order`, `draft`), `applied: bool`, `duplicate_of_order_status: str | None`, `duplicate_of_order_version: int | None`, `duplicate_of_order_created_at: Instant | None`.
  - `DraftApply(expected_status: Code, lock_version: int)`; `service.apply_to_order(ctx, draft_id: UUID, body: DraftApply) -> OrderDetail`; route `POST /api/intake/drafts/{draft_id}/apply-to-order`.
  - `REVISABLE = ("client_file_number", "property_street", "property_city", "property_state", "property_zip", "parcel_number", "instructions", "buyers", "sellers")`

- [ ] **Step 1: `order_facts` and `revise_order`** in `orders`, exported.
- [ ] **Step 2: `changes`** in the rules, and `loading.present` fills `changes` and the duplicate's status, version and creation time for drafts with `duplicate_of_order_id` (one `order_facts` call for all of them).
- [ ] **Step 3: `apply_to_order`**: `ctx.require("intake.manage")`, `ctx.require("orders.edit")`, `set_command("intake.apply_draft")`, refuse a draft that is not open or has no duplicate (409 `intake.nothing_to_apply`); build `OrderChange` from the `REVISABLE` fields that differ, with the sent `expected_status` and `lock_version`; `revise_order(..., source={"from_intake": str(draft.id)})`; then lock the draft, set `status = created`, `order_id`, `applied = True`, `decided_by_id`, `decided_at`. Instructions through `numbered`.
- [ ] **Step 4: `confirm_draft`** writes `parcel_number` and `numbered(instructions)` into `OrderCreate`.
- [ ] **Step 5: Route, schemas, contract, section 8 and section 3.**
- [ ] **Step 6: Fast check** (backend).
- [ ] **Step 7: Commit** `Apply a revised order from the inbox to the order it revises`.

### Task 6: The documents API for the inbox and the order page

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/queries.py`, `schemas.py`, `router.py`
- Modify: `backend/ARCHITECTURE.md` section 8 ("An attachment" paragraph becomes "Documents")
- Regenerate: `contracts/openapi.yaml`

**Interfaces:**
- Consumes: `orders.visible_order_ids` (exported), `permissions.covers`.
- Produces:
  - `PageOut(id: UUID, number: int, ratio: float, scanned: bool)`; `FileOut(AttachmentOut)` plus `role: Literal["form", "other", "file"] | None`, `read_state: str | None`, `page_count: int | None`, `pages_kept: int | None`, `pages: list[PageOut]`; `EmailOut(from_address, from_name, subject, received_at, lines: list[str])`; `DocumentsOut(message_id: UUID, email: EmailOut, files: list[FileOut])`; `OrderDocumentsOut(messages: list[DocumentsOut], readings: dict[str, ReadingOut], instructions: list[InstructionOut], legal_description: str | None, lender: str | None, former_names: list[str], applied_at: Instant | None)`
  - `GET /api/intake/drafts/{draft_id}/documents -> DocumentsOut` (`intake.view`)
  - `GET /api/intake/orders/{order_id}/documents -> OrderDocumentsOut` (`orders.view`, the order in `visible_order_ids()`, else 404 `orders.not_found`); `messages` newest first; the other fields from the newest draft; an order with no draft answers `messages: []`.
  - `GET /api/intake/pages/{page_id}/image?size=full|thumb` → `image/png`, `content-disposition: inline`, `nosniff`, `cache-control: private, max-age=86400, immutable`.
  - private `queries._may_open(ctx, message_id: UUID) -> bool`: `covers(ctx, "intake.view", own=False)`, or a draft of the message has an `order_id` in `visible_order_ids()`. The attachment query, the page-image query and the order-documents query start with `ctx.require("orders.view")` (`intake.view` follows `orders.view`), then call `_may_open`, answering 404 when false.

- [ ] **Step 1: The queries and schemas** above (`ratio = width / height`; email `lines` are the body split on newlines, the same numbering as `Where.line`).
- [ ] **Step 2: The routes**, files read from storage after the transaction closes (as `download_attachment` does).
- [ ] **Step 3: Contract and section 8.**
- [ ] **Step 4: Fast check** (backend).
- [ ] **Step 5: Commit** `Serve an order's client documents to the people on it`.

### Task 7: Web data: the wire, the seed drafts and the search forms

**Files:**
- Modify: `web/src/domain/intake/intake.api.ts`, `web/src/domain/intake/useIntakeServer.ts`
- Create: `web/src/domain/intake/takeIn.ts`, `web/src/domain/intake/searchForms.ts`, `web/src/domain/intake/useInbox.ts`, `web/src/domain/intake/useDocuments.ts`, `web/src/domain/intake/seedDrafts.ts`, `web/src/domain/intake/seedDocs.json`
- Modify: `web/src/domain/orders/intakeMail.ts` (the seed decisions store now keys drafts by id)
- Create: `web/src/shared/lib/docView.ts` (the viewer's types, used here and by Task 8; `src/domain` may not import `shared/ui`)
- Create: `web/src/domain/orders/orderFromDraft.ts` (`orderFromDraft` and its `Draft` type moved from `features/production/orders/newOrder.ts` and `fromMail.ts`, which import them back; `src/domain` may not import `features`)

**Interfaces:**
- Consumes: the API of Tasks 3, 5, 6.
- Produces:
  - `docView.ts`: `type Box = readonly [number, number, number, number]`; `interface DocPage { id: string; number: number; ratio: number; image: string | null; thumb: string | null; scanned: boolean; lines: readonly { t: string; b: Box }[] }`; `interface Doc { id: string; tab: string; tag: string; kind: 'form' | 'email' | 'other'; pages: readonly DocPage[]; text: readonly string[]; download: { href: string; name: string } | null; note: string | null }`; `interface DocSet { docs: readonly Doc[]; files: readonly { href: string; name: string }[] }`; `interface Target { key: string; label: string; document: string; page: number | null; box: Box | null; line: number | null }`; `zoomed(z: number, step: -1 | 1): number` (0.7 to 2, steps of 0.15); `sayWhere(t: Target | null, set: DocSet): string` (the yellow line's words from spec section 9).
  - `intake.api.ts`: schemas `Source`, `Reading`, `Option`, `Instruction`, `Change`, `Documents`, `OrderDocuments`; `WireDraft` gains Task 3 and 5 fields; `DraftChange` gains `parcel_number`, `legal_description`, `lender`, `confirm`, `leave_for_searcher`; `fetchDraftDocuments(id)`, `fetchOrderDocuments(orderUuid)`, `applyToOrder(id, { expected_status, lock_version })`, `pageImageHref(pageId, size: 'full' | 'thumb')`.
  - `takeIn.ts`: `type FieldKey = 'client' | 'file' | 'product' | 'due' | 'address' | 'county' | 'parcel' | 'sellers' | 'buyers' | 'lender'`; `GROUPS: readonly { title: 'Order' | 'Property' | 'People'; keys: readonly FieldKey[] }[]` in the spec's order; `interface FieldRow { key: FieldKey; label: string; value: string | null; state: string; target: Target | null; options: readonly { value: string; from: 'form' | 'email' | 'other'; target: Target }[]; wire: readonly string[] }`; `rowsOf(d: WireDraft, names: { client: (id: string) => string; product: (id: string) => string; county: (id: string) => string }, set: DocSet | null): FieldRow[]`; `problemsOf(rows: FieldRow[]): FieldKey[]`; `chipOf(d: WireDraft): { text: string; tone: 'v' | 'r' | 'b' | 'n' }`; `queueOf(ds: readonly WireDraft[]): WireDraft[]` (rush first, then oldest); `docSetOf(d: Documents, pageHref: typeof pageImageHref): DocSet`.
  - `searchForms.ts`: `lastFirst(name: string): { text: string; note: 'estate' | null }`; `parcelForms(p: string): string[]` (as written, then without `-`, `.` and spaces when different); `streetAlone(street: string): string`; `interface BoardRow { key: string; label: string; values: readonly { text: string; note: string | null }[]; target: Target | null }`; `searchRows(o: OrderForm): BoardRow[]`, `typeRows(o: OrderForm): BoardRow[]`, `checkRows(o: OrderForm): BoardRow[]`, where `OrderForm` is the order's facts plus the documents' `readings`, `instructions`, `legal_description`, `lender`, `former_names`.
  - `useInbox(view: 'waiting' | 'created' | 'dismissed'): { drafts: WireDraft[]; loading: boolean; server: boolean; writes: { change, create, apply, dismiss, reopen } }`, the server path over `useIntakeServer`, the seed path over `seedDrafts.ts` and `intakeMail.ts` (create through `addOrder` and `orderFromDraft` from `@/domain/orders/orderFromDraft`, as `NewOrderPage` does today).
  - `useDocuments.ts`: `useDraftDocuments(draft: WireDraft | null): DocSet | null`, `useOrderDocuments(o: Order): { set: DocSet | null; form: OrderForm | null }`; the seed path imports `seedDocs.json` dynamically.
  - `seedDrafts.ts`: the mockup's four emails (clean rush Hale & Whitlock, Bluewater conflict and missing parcel with the prior deed, Kessler fax, the Hale & Whitlock revision of a seed order), as `WireDraft`s dated from `now()`; `seedDocs.json`: their pages as text lines with boxes, no images; one existing seed order linked to the clean form.

- [ ] **Step 1: The wire** (`intake.api.ts`, `useIntakeServer.ts`).
- [ ] **Step 2: `docView.ts`, `takeIn.ts`, `searchForms.ts`** as above; spec section 8 fixes the name rules.
- [ ] **Step 3: The seed fixtures and `useInbox`, `useDocuments`.**
- [ ] **Step 4: Fast check** (web). Expected: lint, typecheck, build pass; budget's initial JS unchanged (nothing imports these yet).
- [ ] **Step 5: Commit** `Shape the inbox drafts and order documents for the new screens`.

### Task 8: The document panel

**Files:**
- Create: `web/src/shared/ui/DocViewer.tsx` (default export; loaded lazily), `web/src/shared/ui/DocDock.tsx`
- Create: `web/src/features/production/orders/FormWindow.tsx`
- Modify: `web/src/app/router.tsx` (`/orders/$orderId/form`, `/orders/inbox/$draftId/form`), `web/src/app/AppShell.tsx` (the two `/…/form` routes render the panel alone, without the app chrome), `web/src/shared/lib/shortcuts.ts` (`o`: "Show or hide the client's order form"), `web/src/styles/kit.css` (only what utilities cannot do: the highlight box, the sharpen filter, the drag bar), `web/scripts/smoke.mjs` (the two routes)

**Interfaces:**
- Consumes: `shared/lib/docView.ts` (Task 7).
- Produces:
  - `DocViewer({ set, target, spots, onPoint }: { set: DocSet; target: Target | null; spots: readonly Target[]; onPoint: (key: string) => void }): JSX.Element` — tabs, thumbnails, zoom, Sharpen (scanned pages only), the yellow line (`sayWhere`), the highlight box or whole-page outline, the lit email line, `spots` drawn as hover areas that call `onPoint`.
  - `DocDock({ set, target, spots, onPoint, open, onOpen, popOut, children }: { set: DocSet | null; target: Target | null; spots: readonly Target[]; onPoint: (key: string) => void; open: boolean; onOpen: (open: boolean) => void; popOut: string | null; children: ReactNode }): JSX.Element` — main content beside the panel; the drag bar (280 px to 70%, width and closed state in `localStorage` under `titlecrm.docs.<personId>` with try/catch, as `shortcuts.ts:22-40`; `persistedStore` saves nothing on the server path); phones are Task 11; Pop out opens `popOut` with `window.open` and posts `target` on `BroadcastChannel('titlecrm.form')`.
  - `FormWindow`: the panel alone, following the channel.

- [ ] **Step 1: `DocViewer`.** Images through `<img loading="lazy">`; a seed page without an image draws its `lines` at their boxes on a white sheet with the page's ratio. A file with `note` shows it with the download link.
- [ ] **Step 2: `DocDock`**, with `const DocViewer = lazy(() => import('@/shared/ui/DocViewer'))` and a skeleton while it loads.
- [ ] **Step 3: Pop-out routes, the `o` shortcut, smoke routes.**
- [ ] **Step 4: Fast check** (web). Expected: initial JS still ≤ 260 KB and the viewer in its own chunk.
- [ ] **Step 5: Commit** `Add the client document panel`.

### Task 9: The Order inbox

**Files:**
- Modify: `web/src/features/production/orders/inbox/InboxPage.tsx` (one screen for both paths), `InboxHead.tsx`, `draftText.ts`
- Create: `web/src/features/production/orders/inbox/InboxQueue.tsx`, `DraftSheet.tsx`, `FieldFix.tsx`
- Delete: `web/src/features/production/orders/inbox/ServerInbox.tsx`, `DraftForm.tsx`, `draftSchema.ts` and anything else `knip` finds unused after this task (`inboxCount.ts`, `web/src/data/intake.ts`'s `MAILBOX` and `MailItem` if nothing else reads them)
- Modify: `web/src/features/production/orders/NewOrderPage.tsx`, `newOrder.ts`, `fromMail.ts` (drop the `mail` search parameter: the inbox creates orders itself)
- Modify: `web/src/app/router.tsx` (the `mail` search parameter's validator, `:69-72`)
- Modify: `web/scripts/journeys.mjs`, `web/scripts/flows-orders.mjs` where they walk the inbox

**Interfaces:**
- Consumes: `useInbox`, `useDraftDocuments`, `rowsOf`, `problemsOf`, `chipOf`, `queueOf` (Task 7); `DocDock`, `Target` (Task 8).
- Produces: `InboxQueue({ drafts, current, onPick })`, `DraftSheet({ draft, rows, set, onPoint, onFix })`, `FieldFix({ row, draft, set, onDone })`; `onFix` calls `writes.change` with the value, `confirm` or `leave_for_searcher`.

- [ ] **Step 1: The layout** of spec section 7: queue (248 px; a horizontal strip below 1040 px), details, `DocDock` with the draft's `DocSet`; views Waiting, Created, Dismissed as today; the "n waiting · Rush first, then oldest" head.
- [ ] **Step 2: The details sheet**: the status line, the duplicate banner with `changes` (and "Product changed … Ask a lead to change it on the order." for product, speed and county), the three groups and Client instructions, "Not given" for blank optional rows, source tags, ✓ Checked, Edit on every row; hover and focus set the dock's `target`.
- [ ] **Step 3: `FieldFix`** for `conflict`, `unsure`, `missing` (type, the other document's suggestion, Leave for the searcher), `unreadable`; the enlarged piece is the page image cropped to the box with a margin, or the page at its width when there is no box.
- [ ] **Step 4: Actions and keys**: Create (disabled with "n to check first"; "Still reading the form…" while `reading`), Update order X for a revision (`writes.apply` with the order's status and version; a 409 is the usual "someone else changed it" toast and a refetch through `failureOf()`), Skip, Not an order (reason, then dismiss), Order form; ↑ ↓ `j` `k`, Enter, `o`; after a fix, focus to the next problem or Create; after Create or Update, the toast from the spec and the next waiting draft.
- [ ] **Step 5: Journeys and flows** follow the renamed controls.
- [ ] **Step 6: Fast check** (web).
- [ ] **Step 7: Commit** `Rebuild the Order inbox around the client's form`.

### Task 10: The order page: Read this first, the stage board and the form

**Files:**
- Create: `web/src/features/production/orders/detail/ReadThisFirst.tsx`, `StageBoard.tsx`, `OrderDetails.tsx`
- Create: `web/src/domain/orders/orderChecks.ts` (the Used and QC ticks per person per order, in `localStorage` under `titlecrm.orderChecks.<personId>` with try/catch, as `shortcuts.ts:22-40`)
- Modify: `web/src/features/production/orders/detail/OrderDetailPage.tsx`, `web/src/domain/orders/orders.map.ts`
- Modify: `web/scripts/journeys.mjs` if a control it finds by name moves

**Interfaces:**
- Consumes: `useOrderDocuments`, `searchRows`, `typeRows`, `checkRows`, `lastFirst` (Task 7); `DocDock` (Task 8).
- Produces: `useOrderChecks(orderId: string): { used: ReadonlySet<string>; ticked: ReadonlySet<string>; use: (key: string) => void; tick: (key: string, on: boolean) => void }`; `ReadThisFirst({ order, form, stage, onPoint })`; `StageBoard({ order, form, stage, onSee, onPoint })` with `stage: 'search' | 'typing' | 'qc'`; `OrderDetails({ order, form, onPoint })`.

- [ ] **Step 1: `ReadThisFirst`** per spec section 8.1 (rush and due in both zones, this stage's instructions, "n more for other stages", only-in-email items, an applied revision (its fields from the order's `changed` activity event whose `data.from_intake` is set), the closing line; the one quiet line when empty).
- [ ] **Step 2: `StageBoard`**: Search with, Type from, Check against the form; the stage follows the order's current stage (Received, Upload, Sent and Canceled show Search), with a "See as" `Seg`; copying marks ✓ Used; QC ticks count "n of N ticked." and never block Rate & pass (decision 98).
- [ ] **Step 3: `OrderDetails`** replaces the Details `FactCard` with the four groups and Copy; order fields win over the form's.
- [ ] **Step 4: Place them** in `OrderDetailPage` (Read this first, the board, then today's parts, then All order details), wrapped in `DocDock` (open by default at 1280 px and wider when there is a form, closing remembered per person); the head's Order form button, disabled with the spec's sentence when there is no form; with the panel open the page body is one column.
- [ ] **Step 5: `orders.map.ts`** (`:159-162`) words a `changed` event with `from_intake` as "Updated from the client's revised order: <fields>."
- [ ] **Step 6: Fast check** (web).
- [ ] **Step 7: Commit** `Show what is different, the stage's values and the client's form on the order page`.

### Task 11: Phones

**Files:**
- Modify: `web/src/shared/ui/DocDock.tsx`, `web/src/features/production/orders/inbox/InboxPage.tsx`, `web/src/features/production/orders/detail/OrderDetailPage.tsx`
- Modify: `web/scripts/flows-orders.mjs` (one 390 px step: open an order, tap a source tag, the form opens at that page)

**Interfaces:**
- Consumes: `DocDock` (Task 8).

- [ ] **Step 1: Below 820 px**: the fixed "Order form" button sits above `BottomNav` (and above the page's existing bottom spacer), the overlay traps focus and closes with Escape and its ✕, and a source tag opens the overlay at its target. No sideways scroll at 390 px on the inbox and the order page.
- [ ] **Step 2: Fast check** (web).
- [ ] **Step 3: Commit** `Open the client's form over the page on phones`.

### Task 12: Docs

**Files:**
- Modify: `docs/STATUS.md` (recent work, initial JS figure after the build), `backend/TASKS.md` (BE-24: built now, still deferred; the PDF reading and AI extraction rows), `TASKS.md` (the front-end entry), `web/CLAUDE.md` (invariant 3's Orders paragraph: the inbox and order documents; invariant 7: `DocViewer` lazy; Keyboard: `o`), `docs/open-decisions.md` only if a question changed while building

- [ ] **Step 1: Write the four updates**, each fact in its one home and linked elsewhere.
- [ ] **Step 2: Commit** `Note the client form work in the status and task lists`.

### Task 13: The tests, then the full gates

**Files:**
- Create: `backend/tests/intake/fixtures/` (typed form PDF, two-page PDF, scanned-only PDF, encrypted PDF, corrupt PDF, multi-page TIFF, an `.pdf` that is HTML, and `.eml` files carrying them; generate the PDFs with pypdfium2 in a fixture-building script under `backend/tests/intake/`, never commit client data)
- Modify (rewrite): `backend/tests/intake/test_rules.py`; `backend/tests/migrations/test_migrations.py` (`"0080"` in `EXCLUDED` for the squawk rules its `ADD COLUMN … CHECK` and FK trip)
- Create: `backend/tests/intake/test_reading.py`, `test_claude.py`, `test_revision.py`, `test_documents_api.py`, `test_migration_0080.py` (or the module's existing migration test pattern)
- Create: `web/tests/domain/takeIn.test.ts`, `web/tests/domain/searchForms.test.ts`, `web/tests/lib/docView.test.ts`

Backend tests run against PostgreSQL in testcontainers only (`backend/tests/conftest.py`), as the app role in a fresh company; never `localhost:5433`. Claude is replaced by a fake `parse` (monkeypatched in `infrastructure.claude`); no test calls the network.

- [ ] **Step 1: Backend tests.** At least:
  - `test_bad_files_never_fail_the_message` (Review Focus 1): encrypted → `locked`; corrupt and HTML-as-PDF → `unreadable`; a 40-page PDF → `page_count == 40`, `pages_kept == 30`; a child killed by the memory limit → `unreadable`; in every case the draft ends `reading == "done"` with the email's values.
  - `test_typed_form_fields_have_page_and_box`: parcel, sellers, buyers, lender and legal description read from the PDF with `page == 1` and a box inside `[0, 1]`.
  - `test_form_and_email_disagree_is_a_conflict` (the Bluewater sample): product `conflict` with two options, draft `needs_review`.
  - `test_missing_parcel_suggests_the_prior_deed`, and `leave_for_searcher` on parcel makes the draft `ready`; on `client_id` it answers 422 `intake.cannot_leave`.
  - `test_scanned_form_without_claude_is_unreadable` (Review Focus 2): no call to `parse`, fields `unreadable`, draft `needs_review`.
  - `test_correction_survives_a_later_reading` (Review Focus 3): change `sellers`, then run `reread` → `sellers` and its `typed` state kept; Create refused while `reading == "reading"`.
  - `test_claude_quote_not_on_the_page_is_unsure` and `test_claude_ids_are_matched_not_trusted`; `test_claude_refusal_keeps_the_rules_reading`.
  - `test_revision_lists_changes_and_applies` (the Hale & Whitlock sample): `changes == [("buyers", "Anita Desai", "Anita R. Desai-Kapoor")]`; apply needs `orders.edit`; the order's buyers change; one `changed` event with `from_intake`; a stale `lock_version` answers 409 `orders.version_changed`; a product change is listed but not applied.
  - `test_documents_only_for_visible_orders` (Review Focus 4): a staff member on the order gets the documents and page images without `intake.view`; one not on it, and another company, get 404 for the documents, the image and the attachment.
  - The migration upgrade and downgrade, and the contract test the backend already runs (stale contract fails).
- [ ] **Step 2: Web tests.** At least: `rowsOf` keeps the fixed order and "Not given" for blank lender and buyers; `problemsOf` on the four seed drafts gives 0, 2, 3 and 0; `chipOf` words; `queueOf` puts rush first then oldest; `lastFirst` gives the five Review Focus 5 outputs and `HALE, ROBERT T`; `parcelForms('07-032.20-118')` is `['07-032.20-118', '0703220118']`; `zoomed` stays within 0.7 and 2; `sayWhere` gives the page-level sentence when `box` is null.
- [ ] **Step 3: Run them.** `backend/`: `uv run pytest tests/intake -q` then the full gate `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest`. `web/`: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip && npm run budget`, then `npx vite preview --port 4197 --strictPort` and `SMOKE_DEMO=true PREVIEW_URL=http://localhost:4197 npm run smoke`, `npm run journeys`, `npm run flows:orders`; stop the preview by its pid. Expected: everything passes, initial JS ≤ 260 KB.
- [ ] **Step 4: Update `docs/STATUS.md`** with the test results and the final initial JS figure.
- [ ] **Step 5: Commit** `Test reading order forms and the order form screens`.
