# Search everything (the Ctrl K box) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Ctrl K box that finds orders by every field people remember (buyer, seller, parcel, lender, address, county, file number), people, clients, counties and invoices from one server endpoint, and pages, actions and settings instantly in the browser, explaining every match, with filter chips, a preview with actions, a phone layout and the same behaviour on the seed.

**Architecture:** A new read-only `search` module owns `GET /api/search`; it asks each owning module's exported `*_starting` / `search_*` function for its own results under that module's visibility, and `orders.search_orders` matches every word against its own fields plus the client, county and lender ids the others found. Postgres word-start matching on indexed expressions, `pg_trgm` only as an announced fallback. The browser reads the filter words with one fixed list, sends what is left plus structured filters, renders local groups at once and server groups after; the seed runs the same reader and matcher over bundled data.

**Tech Stack:** Python 3.14, FastAPI, SQLAlchemy 2.1 async, Alembic, PostgreSQL 16 with `pg_trgm`; React 19, TypeScript, Vite, TanStack Query and Router, zod/mini, cmdk (already a dependency), Tailwind and the `tf-*` kit.

**Spec:** `docs/superpowers/specs/2026-11-23-search-everything-design.md` (mockup `docs/superpowers/specs/2026-11-23-search-everything-mockup.html`). Read both before any task; section numbers below are the spec's.

Branch `ui-redesign`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/ui-redesign`. Run after `.superpowers/archive/plans/pdf-orders-and-order-form.md` is done (it owns migration 0080, the drafts' `lender`, and `/orders/$orderId/form`).

## Global Constraints

- No tests during development (owner, 20 Nov). Each task ends with fast checks only; Task 13 writes and runs the tests.
- Backend fast check, from `backend/`: `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`.
- Web fast check, from `web/`: `npm run lint && npm run typecheck && npm run build && npm run budget && npx knip`.
- Initial JS ≤ 260 KB gzip (258.6 KB now), CSS ≤ 48 KB, chunk ≤ 115 KB, in `web/scripts/budget.mjs`; never raise a cap. Nothing new is imported statically from `AppShell`, `TopBar`, `CommandPalette` or `paletteKey`; the box is `lazy(() => import('./search/SearchBox'))`.
- Never touch the dev database (`localhost:5433`), never start servers yourself (the gate scripts may), never use `git stash`.
- Pay, bank, ID numbers, CTC and leave reasons are never selected, matched or returned by any search code, for any role.
- Every new query runs in the request's `Query` transaction; no RLS bypass, no copied search table, no outside search service.
- `search` is in the `reports` group (may import any module's `__init__.py`); exported functions take `RequestContext`, return frozen dataclasses, never ORM objects, and skip `ctx.require` (the search query checks each capability before calling).
- The contract changes only additively (`uv run python scripts/contract.py` after each API change). `why.field` is a plain `str` in the contract, never an enum.
- The spaced form of a text is `' ' || regexp_replace(regexp_replace(lower(x), '[''’]', '', 'g'), '[^[:alnum:]]+', ' ', 'g')` and the stripped form `regexp_replace(lower(x), '[^[:alnum:]]+', '', 'g')`; queries and indexes use the same `core.orm` helpers so an index serves the query. Python (`core.words`) and TypeScript (`shared/lib/words.ts`) split the same way (apostrophes dropped, any other non-letter, non-digit run is a break).
- `pg_trgm` lives in schema `extensions`; its operator is called as `OPERATOR(extensions.<%)` and its opclass as `extensions.gin_trgm_ops`.
- No comments in code, in any folder. A rule that needs writing down goes in `backend/ARCHITECTURE.md` or `web/CLAUDE.md` in the same task.
- Time in the web through `now()` on the seed; the server path sends words (`received=tue`), never a browser-computed date.
- Copy is the spec's, word for word, where the spec quotes it.
- Keep the box's accessible names: dialog "Search", input a combobox, each group a `group` named by its heading (`scripts/journeys.mjs`, `scripts/pricing.mjs`). A change to them updates those scripts in the same commit.
- Commits: one short imperative line, no body, no AI tag, built from a fresh index (`GIT_INDEX_FILE=$(mktemp -u) git read-tree HEAD; git add <files>`). Do not push.

## Review Focus

Task 13 pins each line with a test; the owning task is named.

1. **A name typed differently from how it is stored**: "o'donnell", "odonnell" and "O’Donnell" (curly apostrophe) all find Margaret O'Donnell; "desai" and "kapoor" both find "Anita R. Desai-Kapoor"; "estate" finds "Estate of Harold Finch". (Tasks 1, 3, 11)
2. **An identifier typed with or without punctuation, or partly**: `12034567`, `12-034`, `12.034.567`, `hw-25-1187`, `HW251187`, `04821` and `4821` find the right order; `4821` puts ORD-4821 first with strength 5; a two-digit text matches no identifier. The seed journey's `4192254-2` still opens on Enter. (Tasks 3, 8, 11)
3. **Enter pressed before the server answers**: typing `4821` and Enter at once opens ORD-4821 (the box waits up to 1.5 s for a number-like text), and arrowing down then getting a late answer leaves the highlighted row where it was. (Task 8)
4. **Someone who must not see a thing**: a custom role without `orders.read_all` searching another holder's full order number gets no Orders hit and no message; a staff member without `pricing` never receives an invoice group or any `$`; a person without `leave.view`/`leave.approve` never receives `on_leave_today`; another company's buyer name finds nothing; "uma salary" sends `q=uma` only. (Tasks 2, 4, 7, 11)
5. **Filter words that are also ordinary words**: "late mark" finds Attendance rules and sites with no chip; "in typing" reads as a stage only when a stage of that name exists; "today lane" (an order on Today Lane, none due today) offers "Without "Due today": 1 result", which finds it; "@zz" naming nobody shows no orders but still finds a person named Zz… via People. (Tasks 7, 8)

---

### Task 1: Word helpers, the trigram extension and the indexes

**Files:**
- Create: `backend/src/titlecrm/core/words.py`
- Modify: `backend/src/titlecrm/core/orm.py` (beside `contains()`)
- Create: `backend/migrations/versions/0081_search_indexes.py` (take the next free number if 0081 exists)
- Modify: `backend/src/titlecrm/core/database.py` (`SCHEMA_REVISION = "0081"`)
- Modify (index declarations only): `backend/src/titlecrm/modules/orders/models.py` (`Order`, `OrderParty`), `clients/models.py` (`Client`), `counties/models.py` (`County`), `staff/models.py` (`StaffMember`), `leads/models.py` (`Lead`, `LeadContact`), `intake/models.py` (`IntakeDraft`)
- Modify: `backend/ARCHITECTURE.md` section 5 (a short "Extensions" paragraph: `pg_trgm` in `extensions`, why not `public`, the shared expressions)

**Interfaces:**
- Produces (`core/words.py`, standard library only):
  - `def words(text: str) -> tuple[str, ...]` lower-cased words, apostrophes dropped, split on any other non-alphanumeric run
  - `def bare(text: str) -> str` lower-cased letters and digits only
  - `def digits(text: str) -> str`
  - `def starts_word(text: str, word: str) -> bool` some word of `text` starts with `word`
  - `def closest(word: str, texts: Iterable[str]) -> str | None` the nearest word in `texts` within 1 edit (2 when `len(word) >= 7`); `None` when `word` has a digit or fewer than 4 letters
- Produces (`core/orm.py`):
  - `def spaced(expr: SQLColumnExpression[Any]) -> ColumnElement[str]`, `def stripped(expr: SQLColumnExpression[Any]) -> ColumnElement[str]` (the Global Constraints expressions)
  - `def word_start(expr: SQLColumnExpression[Any], word: str) -> ColumnElement[bool]` (`spaced(expr) LIKE '% word%'`, escaped as `contains()` does)
  - `def holds_bare(expr: SQLColumnExpression[Any], text: str) -> ColumnElement[bool]` (`stripped(expr) LIKE '%text%'`)
  - `def close_to(expr: SQLColumnExpression[Any], word: str) -> ColumnElement[bool]` (`literal(word).op("OPERATOR(extensions.<%)")(spaced(expr))`)
- Index names: `ix_<table>_<column>_words` (GIN on `spaced(col)`), `ix_orders_<column>_bare` (GIN on `stripped(col)`), all with `extensions.gin_trgm_ops`, each led by nothing else (trigram GIN takes one expression).

- [ ] **Step 1: Write `core/words.py` and the four `core/orm.py` helpers** with the signatures above.
- [ ] **Step 2: Write migration 0081** by hand: `CREATE SCHEMA IF NOT EXISTS extensions`, `CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions`, `GRANT USAGE ON SCHEMA extensions TO {APP_ROLE}` (`core.orm.APP_ROLE`), then the indexes with `op.create_index(..., postgresql_using="gin", postgresql_ops=...)` or `op.execute` with the exact expressions: words on `order_parties.full_name`, `orders.property_street`, `orders.property_city`, `clients.name`, `counties.name`, `staff_members.full_name`, `leads.company_name`, `lead_contacts.full_name`, `intake_drafts.lender`; bare on `orders.number`, `orders.parcel_number`, `orders.client_file_number`. Downgrade drops the indexes, then the extension and the schema. Plain builds, as `0077_order_list_indexes.py` (nothing is live).
- [ ] **Step 3: Declare the same indexes in the models** so the model/schema comparison matches, written as `ix_orders_delivered_moment` is (an `Index` over `text(...)`), and set `SCHEMA_REVISION`.
- [ ] **Step 4: Update `ARCHITECTURE.md` section 5.**
- [ ] **Step 5: Fast check** (backend). Expected: all four pass.
- [ ] **Step 6: Commit** `Add word matching helpers and trigram indexes for search`.

### Task 2: Each module's own search export

**Files:**
- Modify: `backend/src/titlecrm/modules/clients/queries.py`, `clients/__init__.py`
- Modify: `backend/src/titlecrm/modules/counties/queries.py`, `counties/__init__.py`
- Modify: `backend/src/titlecrm/modules/staff/queries.py`, `staff/__init__.py`
- Modify: `backend/src/titlecrm/modules/leads/queries.py`, `leads/__init__.py`
- Modify: `backend/src/titlecrm/modules/intake/queries.py`, `intake/__init__.py`
- Modify: `backend/src/titlecrm/modules/invoices/queries.py`, `invoices/__init__.py`

**Interfaces:**
- Consumes: Task 1's `word_start`, `close_to`, `holds_bare`.
- Produces (every one bounded to 200 rows, `fuzzy=True` swaps `word_start` for `close_to`, no `ctx.require`):
  - `ClientName(name: str, code: str, active: bool)`; `async def clients_starting(ctx: RequestContext, word: str, fuzzy: bool = False) -> dict[UUID, ClientName]` (name word-start, or code starting with `bare(word)`)
  - `CountyName(name: str, state: str)`; `async def counties_starting(ctx, word, fuzzy=False) -> dict[UUID, CountyName]` (name word-start, or `state` equal to the word upper-cased)
  - `PersonName(full_name: str, account_id: UUID | None, department_ids: frozenset[UUID])`; `async def people_starting(ctx, word, fuzzy=False) -> dict[UUID, PersonName]` (full name only; leavers left out, as `GET /api/staff` does)
  - `LeadName(company_name: str, contact: str | None, status: str)`; `async def leads_starting(ctx, word, fuzzy=False) -> dict[UUID, LeadName]` (company name or a contact's full name; won leads left out)
  - `async def lenders_starting(ctx, word, fuzzy=False) -> dict[UUID, str]` order id → lender, over drafts with an `order_id`
  - `InvoiceHit(id: UUID, number: str | None, client_id: UUID, period_month: str | None, status: str, total: Decimal)`; `InvoiceHits(total: int, hits: tuple[InvoiceHit, ...])`; `async def search_invoices(ctx, text: str, client_ids: Collection[UUID], limit: int) -> InvoiceHits` (`holds_bare(number, bare(text))` when `len(bare(text)) >= 3`, or `client_id` in `client_ids`; newest first; `status` worded as `GET /invoices/list` rows word it)
  - each dataclass `@dataclass(frozen=True, slots=True)` and re-exported from its `__init__.py`

- [ ] **Step 1: Write the six functions** with the signatures above, each in its module's `queries.py`, selecting only the named columns (never `StaffPay`, never a reason column).
- [ ] **Step 2: Export them** from each `__init__.py` (an export with no caller yet is fine until Task 4 lands; land Tasks 2 to 4 before the final tests).
- [ ] **Step 3: Fast check** (backend). Expected: all four pass.
- [ ] **Step 4: Commit** `Let each module answer a search word under its own rules`.

### Task 3: The orders search

**Files:**
- Create: `backend/src/titlecrm/modules/orders/searching.py`
- Modify: `backend/src/titlecrm/modules/orders/__init__.py`

**Interfaces:**
- Consumes: Task 1 helpers; `clients.active_products`; `listing.sieve_of`, `Sieve.late()`, `Sieve.due(DueWindow.TODAY)`, `Sieve.holders()`, `Sieve.open`, `Sieve.holder`, `Sieve.today_end`; `loading.visible_orders`; `staff.names_of_accounts`; `company.staff_zone`; `core.dates.start_of_day`, `zone`.
- Produces (exported):
  - `Named(clients: Mapping[UUID, str], counties: Mapping[UUID, str], lenders: Mapping[UUID, str])`
  - `OrderSearch(words: tuple[str, ...], text: str, rush: bool, due: Literal["late", "today", "tomorrow"] | None, received: date | None, with_: Literal["me", "nobody"] | None, holder: UUID | None, stages: tuple[str, ...], named: Mapping[str, Named], limit: int, fuzzy: bool)` (`text` is the whole leftover text; `named` is keyed by word)
  - `Why(field: str, value: str)`; `OrderHit(id: UUID, number: str, street: str, city: str, state: str, client_name: str, status_code: str, holder_name: str | None, due_at: datetime, delivered_at: datetime | None, tier: str, county_id: UUID | None, strength: int, why: tuple[Why, ...])`; `OrderHits(total: int, hits: tuple[OrderHit, ...])`
  - `async def search_orders(ctx: RequestContext, wanted: OrderSearch) -> OrderHits`

- [ ] **Step 1: The match.** Inside `visible_orders(ctx)` and the sieve's source: when `digits(text)` has at least four characters and `holds_bare(…, bare(text))` on number, parcel or client file number holds, the order matches by that alone; otherwise every word must hold one of: `word_start` on street, city, zip or instructions, `Order.product_id` in the products whose name or code `starts_word`s it (read once per search with `clients.active_products(ctx)`, matched in Python), a party's `full_name` (`EXISTS` on `order_parties`), `holds_bare(number, digits(word))` for an all-digit word, or `Order.client_id` / `Order.county_id` / `Order.id` in that word's `named` ids. With `fuzzy`, `close_to` replaces `word_start` on street, city and party names only. Filters: `rush` is `Order.tier == "rush"`; `due` is `sieve.late()`, `sieve.due(TODAY)`, or open and unpaused with `today_end <= due_at < today_end + 1 day`; `received` is the staff-zone day `[start_of_day(d), start_of_day(d + 1))`; `with_` is `sieve.holders([with_])`; `holder` is open and `sieve.holder == holder`; `stages` is `Order.status_code.in_(stages)`. No words and no filters returns `OrderHits(0, ())`.
- [ ] **Step 2: The order.** `strength` is 5 when `bare(text) == bare(number)` or `digits(text) == digits(number)`, 4 for an identifier match, else 1; order by strength desc, holder is me desc, open desc, `received_at >= ctx.now - 365 days` desc, `due_at` asc, `id`; `limit + 1` rows and one `count()` for `total`.
- [ ] **Step 3: The why.** In Python, per hit: load parties for the hit ids in one query; for each word in order, the first field in this order whose text `starts_word`s it gives a `Why` (`number` excluded from why when strength is 5; `address` and `client` never, since the title shows them): `client_file_number`, `buyer`, `seller`, `parcel`, `lender`, `county`, `product`, `instructions` (cut to 120 characters); an identifier match gives one `Why` for the field it held in, its whole value; at most two, no field twice.
- [ ] **Step 4: Export** `Named`, `OrderSearch`, `Why`, `OrderHit`, `OrderHits`, `search_orders` from `orders/__init__.py`.
- [ ] **Step 5: Fast check** (backend). Expected: all four pass.
- [ ] **Step 6: Commit** `Search orders by every field people remember`.

### Task 4: The search module and `GET /api/search`

**Files:**
- Create: `backend/src/titlecrm/modules/search/__init__.py` (empty), `search/rules.py`, `search/schemas.py`, `search/queries.py`, `search/router.py`
- Modify: `backend/src/titlecrm/main.py` (import and add `search_router` to `ROUTERS`)
- Modify: `backend/tests/architecture/dependencies.py` (`"search": "reports"` in `GROUPS`), `backend/tests/architecture/test_source.py` (`"search/queries.py"` in `HAND_WRITTEN_SCOPE`) — declarations, checked in Task 13
- Modify: `contracts/openapi.yaml` (regenerated)
- Modify: `backend/ARCHITECTURE.md` section 3 (a `search` row: read-only, owns no table, BE-39) and section 11 (a "Search" paragraph: one endpoint, per-module answers, filters, the fuzzy pass, the never-list)

**Interfaces:**
- Consumes: Tasks 2 and 3; `leave.on_leave`; `staff.department_names`; `company.staff_zone`; `core.dates.local_date`.
- Produces:
  - `rules.py`: `def day_of(received: str, today: date) -> date` (`yesterday` is today − 1; a weekday is the latest such day strictly before today); `def together[K, V](found: Sequence[Mapping[K, V]]) -> dict[K, V]` (keys in every mapping, values from the first); `def corrections(words: Sequence[str], texts: Iterable[str]) -> list[tuple[str, str]]` (each word with `closest()` in `texts`)
  - `schemas.py`: `SearchFilter` (query: `q: Text` 1–200, `rest: Text | None` ≤ 200, `rush: bool = False`, `due: Literal["late", "today", "tomorrow"] | None`, `received: Literal["yesterday", "mon", "tue", "wed", "thu", "fri", "sat", "sun"] | None`, `with_: Literal["me", "nobody"] | None` (alias `with`), `holder: Text | None` ≤ 60, `stage: list[str]` ≤ 10); `WhyOut(field: str, value: str)`; `OrderHitOut` (the `OrderHit` fields, instants as `core.schemas` instants, `why: list[WhyOut]`); `PersonHitOut(id, name, departments: list[str], on_leave_today: bool | None)`; `ClientHitOut(id, name, code, active)`; `ProspectHitOut(id, company_name, contact: str | None, status)`; `CountyHitOut(id, name, state)`; `InvoiceHitOut(id, number: str | None, client_name, period_month: str | None, status, total: Money)`; one `…HitsOut(total: int, hits: list[…])` per kind; `HolderOut(id: UUID, name: str)`; `CorrectionOut(typed: str, read: str)`; `SearchOut(orders, people, clients, prospects, counties, invoices: each …HitsOut | None, holder: HolderOut | None, corrected: list[CorrectionOut])`
  - `queries.py`: `async def search(ctx: RequestContext, wanted: SearchFilter) -> SearchOut`
  - `router.py`: `router = APIRouter(prefix="/api/search", tags=["search"])`, `GET ""` taking `Annotated[SearchFilter, fastapi.Query()]` and `Query`

- [ ] **Step 1: `search()`.** `ctx.require_member()`. One helper `allowed(ctx, *keys) -> bool` is the only `in ctx.capabilities` test. Words from `words(q)` (and `words(rest)` for orders), each word under 2 characters dropped. Per word, call only what the caller may see: `clients_starting` (`clients.view`, or always for order matching), `counties_starting`, `lenders_starting` (with `orders.view`), `people_starting` (`people.view`, and for resolving `holder` for anyone with `orders.view`: the first by name with an account), `leads_starting` (`leads.view`). Groups: orders (`orders.view`) from `search_orders` with `named` per word, limit 5; people, clients, prospects, counties (`counties.view`) as `together()` of the per-word maps, sorted by name, first 5 and the count; invoices (`invoices.view` and `pricing`) from `search_invoices(q, client ids of the clients group, 5)`. A group the caller may not see is `None`; a `holder` naming nobody makes orders `OrderHitsOut(0, [])`.
- [ ] **Step 2: The fuzzy pass.** When every group is empty and some word has four or more letters and no digit, run Step 1 again with `fuzzy=True`, keep only hits containing a `closest()` word, and fill `corrected` from `corrections()` over the hits' texts.
- [ ] **Step 3: Leave today.** With `leave.view` or `leave.approve`, `on_leave_today` comes from `leave.on_leave(ctx, ids, local_date(ctx.now, staff zone))` (true when present); otherwise `None`.
- [ ] **Step 4: Router, `main.py`, the two declarations, `ARCHITECTURE.md`**, then `uv run python scripts/contract.py`.
- [ ] **Step 5: Fast check** (backend). Expected: all four pass; `git diff contracts/openapi.yaml` only adds.
- [ ] **Step 6: Commit** `Add one search endpoint over every module's own answer`.

### Task 5: The lazy box and its wrapper

**Files:**
- Modify (rewrite): `web/src/shared/ui/Palette.tsx`; Create `web/src/shared/ui/PaletteRows.tsx` if it passes 400 lines
- Modify: `web/src/app/CommandPalette.tsx`
- Create: `web/src/app/search/SearchBox.tsx`; Delete: `web/src/app/SearchPalette.tsx`
- Create: `web/src/domain/search/recents.ts`
- Modify: `web/src/domain/auth/SessionProvider.tsx` (`forget()` calls `clearRecents()`)
- Modify: `web/src/styles/kit.css` (one `tf-search` block, guarded by `G`, replacing the palette's utilities)

**Interfaces:**
- Produces (`shared/ui/Palette.tsx`):
  - `PaletteItem { key: string; label: string; hint: string; sub?: string; why?: readonly { label: string; value: string; whole?: boolean }[]; pills?: readonly { text: string; tone?: 'bad' | 'warn' | 'ok' }[]; locked?: boolean }`
  - `PaletteGroup { heading: string; total: number; items: PaletteItem[]; more?: PaletteItem }`
  - `PaletteView { chips: readonly { label: string; onRemove: () => void }[]; tries: readonly { label: string; text: string }[]; notes: readonly { tone: 'info' | 'lock'; body: ReactNode }[]; groups: readonly PaletteGroup[]; pending: string | null; empty: ReactNode | null; marks: readonly string[] }`
  - `Palette(props: { open; onOpenChange; title: string; label: string; placeholder: string; landing: RefObject<HTMLElement | null>; onClosed?: () => void; search: string; onSearch: (s: string) => void; view: PaletteView; onPick: (key: string, second: boolean) => void; onMove?: () => void; preview?: (key: string | null) => ReactNode })`
- Produces (`domain/search/recents.ts`): `interface Recent { key: string; label: string }`; `recentsOf(personId: string): Recent[]`; `remember(personId: string, r: Recent): void` (front, unique by key, at most 20, key `titlecrm.recent.<personId>`, every access in try/catch); `clearRecents(): void` (removes every `titlecrm.recent.` key)

- [ ] **Step 1: Rewrite `Palette`** on the same `Command`/`Dialog` primitives: the input (search controlled by the caller), the chip row ("Read as" then each chip as a button "Remove <label>"), `tries` when there is no text, `notes`, the groups (heading `Heading · N`, each row label with `marks` highlighted, sub-line, up to two why-lines, pills; `more` as the last row), `pending` with two `tf-skeleton` rows, `empty` when there are no groups, the keyboard footer (↑ ↓ move, Enter open, Ctrl Enter second action, Esc clear). Enter calls `onPick(key, false)`, Ctrl/⌘ Enter `onPick(key, true)`; Escape clears a non-empty search and closes an empty one; `onMove` fires on the first arrow key. The `preview` slot is wired in Task 9 (render nothing yet).
- [ ] **Step 2: `SearchBox`** (default export) holds the search text and feeds `Palette` with today's `paletteGroups()` output mapped to `PaletteView`, so everything works as before; picks call `remember()` with an order's number or a page's key and label only.
- [ ] **Step 3: `CommandPalette`** lazy-loads `./search/SearchBox` and, while `enabled`, prefetches it once with `requestIdleCallback` (falling back to a 2 s timeout) so the first Ctrl K has no wait.
- [ ] **Step 4: `recents.ts`** and the `forget()` call.
- [ ] **Step 5: Fast check** (web). Expected: all pass; initial JS no higher than before plus the prefetch line.
- [ ] **Step 6: Commit** `Rebuild the Ctrl K box shell and keep recents on the device`.

### Task 6: Pages, actions and settings by meaning, and the useful empty box

**Files:**
- Create: `web/src/shared/lib/words.ts`
- Create: `web/src/app/search/localSearch.ts`; Delete: `web/src/app/palette.ts` (move what `SearchBox` still needs)
- Modify: `web/src/app/settingsFind.ts` (export the section words as `SECTION_WORDS`)
- Modify: `web/src/app/search/SearchBox.tsx`, `web/src/app/paletteKey.ts` (`searchScope` words, if they change)

**Interfaces:**
- Produces (`shared/lib/words.ts`): `words(text: string): string[]`, `bare(text: string): string`, `digits(text: string): string`, `startsWord(text: string, word: string): boolean` (same rules as `core.words`), `FILLER: ReadonlySet<string>` (spec section 8 list)
- Produces (`localSearch.ts`):
  - `interface LocalItem extends PaletteItem { kind: 'do' | 'page' | 'setting'; also: string }` (`also` holds the everyday words)
  - `localGroups(person: Person | undefined, text: string, account: PaletteAccount): PaletteGroup[]` → "Things you can do", "Pages", "Settings", each item matched when every non-filler word `startsWord`s `label + hint + also`, strength 3/2/1 (spec section 7) on `item.sub`-free label
  - `homeGroups(person: Person | undefined, recents: readonly Recent[], desk: readonly PaletteItem[], waiting: readonly PaletteItem[]): PaletteGroup[]` → On your desk now, Waiting to be assigned, Opened lately, Often used
  - `TRIES(lead: boolean): { label: string; text: string }[]` (spec section 11)
  - `actionOf(key: string): Go | undefined`, `SHORTCUT_HELP`, `RESET_DEMO`, `PaletteAccount` (moved unchanged)

- [ ] **Step 1: `words.ts`.**
- [ ] **Step 2: `localSearch.ts`**: today's actions, pages and sections (`actionsFor`, `menuPages`, `hostPages`, `otherPages`, `sectionPages`, `accountActions`) gain `also` words: the mockup's lists (`day off holiday vacation sick absent casual` for Apply for leave, `attendance punch clock login start` for Check in or out, `forgot missed fix wrong` for the punch correction, `loan money` for an advance, `reimbursement expense bill travel` for a claim, `salary pay slip payslip` for payslips, `create add` for New order, `new employee staff joiner hire` for Add a person, `dark mode night light theme` for Appearance, `email mail drafts` for Order inbox, `record website links` for Counties, `customers law firms` for Clients, `bills billing` for Billing, `staff team employees` for People, `attendance who is in` for Team time) and `SECTION_WORDS` for sections. Locked settings: for a person without a section in `APPLIES = ['attendance', 'leave', 'holidays', 'turnaround', 'loans']`, add it with `locked: true`, hint "Set by your admin".
- [ ] **Step 3: The empty box** in `SearchBox`: desk rows from `useOrdersList(viewQuery('mine-now', { limit: 5 }))` and, with `all`/`orders.view.all`, waiting rows from `viewQuery('nobody', { limit: 5 })` (`domain/orders/useOrdersList.ts`), recents from `recentsOf(me.id)`, tries from `TRIES`.
- [ ] **Step 4: Fast check** (web). Expected: all pass; knip finds nothing unused.
- [ ] **Step 5: Commit** `Find actions, pages and settings by everyday words`.

### Task 7: The filter words and chips

**Files:**
- Create: `web/src/domain/search/searchWords.ts`
- Modify: `web/src/domain/orders/ordersFilter.ts` (`valuesOf` `tier`: `o.srv ? [o.srv.tier] : o.tier ? [o.tier] : []`)
- Modify: `web/src/app/search/SearchBox.tsx`

**Interfaces:**
- Produces:
  - `type ChipKey = 'rush' | 'late' | 'due' | 'received' | 'mine' | 'unassigned' | 'holder' | 'stage'`
  - `interface Chip { key: ChipKey; label: string; source: string }`
  - `interface WordFilters { rush?: true; due?: 'late' | 'today' | 'tomorrow'; received?: 'yesterday' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'; with?: 'me' | 'nobody'; holder?: string; stage?: readonly string[] }`
  - `interface Reading { text: string; q: string; rest: string; chips: readonly Chip[]; filters: WordFilters; sensitive: boolean }`
  - `readWords(text: string, stages: readonly { key: string; code: string; name: string }[], today: Date): Reading` (the table in spec section 8; `today` only for the chip's day label; `q` drops filler and `SENSITIVE`; `rest` also drops what the chips took)
  - `withoutChip(text: string, chip: Chip): string`
  - `ordersAddress(r: Reading, holderId: string | undefined): { search: Record<string, string>; left: readonly Chip[] }` (`q`, `tier`, `dw`, `w`, `stage` as `features/production/orders/ordersView.ts` `FACET_KEY` names them)
  - `SENSITIVE: ReadonlySet<string>` (spec section 9)

- [ ] **Step 1: `readWords`** in the spec's table order (`@name` first, then rush, late, due/today/tomorrow, yesterday, last weekday, mine, unassigned, in <stage>), each match removed from the text before the next; `in <words>` only when a stage of `stages` has that name or starts with it (all such stages' codes).
- [ ] **Step 2: Chips in the box**: `SearchBox` reads with `useWorkflow()` stages and `now()`, shows chips (`onRemove` sets `withoutChip`), and the pay note when `sensitive` (spec section 9 copy, tone `lock`). Chips are dropped per the spec's "never forced" rule once results exist (Task 8 supplies the order count; until then chips show whenever read).
- [ ] **Step 3: The seed tier facet** in `ordersFilter.ts`.
- [ ] **Step 4: Fast check** (web). Expected: all pass.
- [ ] **Step 5: Commit** `Read plain filter words as removable chips`.

### Task 8: Server results, why-lines and the states

**Files:**
- Create: `web/src/domain/search/search.ts`, `web/src/domain/search/search.api.ts`, `web/src/domain/search/useFound.ts`
- Modify: `web/src/app/search/SearchBox.tsx`
- Delete: `web/src/app/useOrderHits.ts`

**Interfaces:**
- Consumes: Task 4's `SearchOut`; Task 7's `Reading`, `ordersAddress`.
- Produces:
  - `search.ts`: `WHY_LABEL: Record<string, string>` (`buyer` "Buyer", `seller` "Seller", `parcel` "Parcel", `lender` "Lender", `county` "County", `client_file_number` "Client’s file number", `product` "Product", `instructions` "Client’s instructions", `number` "Order number", `address` "Address", `client` "Client"; an unknown code shows as is); `interface OrderFound { key: string; number: string; uuid?: string; title: string; sub: string; why: { label: string; value: string; whole: boolean }[]; pills: { text: string; tone?: 'bad' | 'warn' | 'ok' }[]; strength: number; countyId?: string; address: string }`; `interface Found { orders: { total: number; hits: OrderFound[] } | null; people: …; clients: …; counties: …; invoices: … ; holder: { id: string; name: string } | null; corrected: { typed: string; read: string }[] }` (people, clients with prospects, counties, invoices as `PaletteItem`s with a `key` that is their address); `strengthOf(title: string, words: readonly string[]): number`; `ordered(groups: PaletteGroup[], strengths: Map<string, number>): PaletteGroup[]`
  - `search.api.ts`: `searchParams(r: Reading): URLSearchParams`; `fetchSearch(p: URLSearchParams)` (zod/mini schema of `SearchOut`, `http.get('/search?…')`); `foundOf(wire, names: { stage: (code: string) => string }): Found` (title `number · street, city`, sub `client · stage · holder first name`, pills Rush, Late, Due today or Due <date>, Sent; no money but an invoice's `usd()` total)
  - `search.ts` also: `interface SeedScope { person: (id: string) => boolean; clients: boolean; prospects: boolean; invoices: boolean; leaveToday: boolean }` (filled by `SearchBox`, read by Task 11)
  - `useFound.ts`: `useFound(r: Reading, scope: SeedScope): { found: Found | null; pending: boolean; offline: boolean }` (server when `useSession()` is authenticated; 150 ms debounce, `staleTime: 30_000`, `retry: false`, query key with account and tenant; `offline` when `navigator.onLine` is false or the read failed; with no server returns `{ found: null, pending: false, offline: false }` until Task 11); `useFoundWithout(r: Reading, scope: SeedScope, on: boolean): { chip: Chip; total: number }[]`, a total being the sum of every group's `total`

- [ ] **Step 1: `search.ts`, `search.api.ts`, `useFound.ts`.**
- [ ] **Step 2: Merge in `SearchBox`**: local groups at once; server groups when `found` arrives, sorted with `ordered()` while the cursor has not moved (`onMove`), else appended below; the Orders group's `more` is "See all N in Orders" to `/orders` with `ordersAddress(...)`, worded "See all in Orders, without <chip>" when `left` is not empty; drop the chips when `found.orders.total === 0` and another group has rows; `pending` copy "Looking in orders, people and clients…"; the offline note, the correction line and the nothing-found block word for word from spec section 13 (the "Without "Rush": n results" buttons: only while nothing is found (`on`), `useFoundWithout` reads `withoutChip` for each of the first three chips in one `useQueries` (the seed calls `seedSearch` per chip), and a button shows only for a total above 0).
- [ ] **Step 3: Enter while pending**: when the leftover text holds four or more digits and `pending`, Enter waits for `found` (at most 1.5 s) and opens a strength-5 hit if there is one, else the highlighted row.
- [ ] **Step 4: Fast check** (web). Expected: all pass; `useOrderHits` and `withAll` gone (knip clean).
- [ ] **Step 5: Commit** `Show server results with why each one matched`.

### Task 9: The preview pane and actions

**Files:**
- Create: `web/src/app/search/Preview.tsx`, `web/src/app/search/OrderPreview.tsx`, `web/src/app/search/actions.ts`
- Modify: `web/src/shared/ui/Palette.tsx` (render `preview(selectedKey)` beside the list when the box's own width is at least 900 px, an `@container` rule in the `tf-search` block)
- Modify: `web/src/app/search/SearchBox.tsx`, `web/src/styles/kit.css`

**Interfaces:**
- Produces:
  - `actions.ts`: `type Act = { label: string; go: Go } | { label: string; copy: string }`; `actsOf(key: string, found: Found | null, local: readonly LocalItem[], who: { assign: boolean; people: boolean; lead: boolean }): Act[]` (spec section 10 table; first is Enter's, second Ctrl Enter's; a locked setting has none)
  - `Preview({ itemKey, found, local, acts, onAct }: { itemKey: string | null; found: Found | null; local: readonly LocalItem[]; acts: Act[]; onAct: (a: Act) => void })` (the "What you can type" block when `itemKey` is null)
  - `OrderPreview({ hit, acts, onAct })`: after the row has been highlighted 150 ms, `useOrderDetail(hit.uuid, false)` on the server then `orderById(hit.number)`; on the seed `orderById` at once; draws with `KeyValues`, `Track`, `Chip`, `Btn`; the county's record websites from `useCoverage()` as `WebLink`s

- [ ] **Step 1: `actions.ts`** (copy uses `navigator.clipboard.writeText` with a toast "Copied: <text>"; Assign goes to `/orders/$orderId` with `search: { tab: 'assignment' }`; Client's form to `/orders/$orderId/form`; County websites to `/counties` with `search: { c: countyId }`).
- [ ] **Step 2: `Preview.tsx` and `OrderPreview.tsx`** per spec section 10; no fee, no money but an invoice's total.
- [ ] **Step 3: Wire** `onPick(key, second)` to `actsOf(...)[second ? 1 : 0]` and the preview slot.
- [ ] **Step 4: Fast check** (web). Expected: all pass; the chunk holding `SearchBox` stays under 115 KB.
- [ ] **Step 5: Commit** `Preview the highlighted result with what to do next`.

### Task 10: The phone layout and the bottom sheet

**Files:**
- Modify: `web/src/shared/ui/Palette.tsx` (and `PaletteRows.tsx` if split), `web/src/styles/kit.css`
- Modify: `web/src/app/TopBar.tsx` only if the Search icon's accessible name changes (it must stay)

**Interfaces:**
- Consumes: Task 9's `preview` slot.
- Produces: no new exports; `Palette` draws below 640 px (`max-width: 639.98px`) as a full-screen dialog with a Close button, rows at least 60 px, a "⋮" button per row named "More about <label>" that opens a nested `Dialog` drawn as a bottom sheet (`--radius-dialog`, `--shadow-modal`, `tf-sheet-in`-style rise) holding `preview(key)`.

- [ ] **Step 1: The layout and the sheet**, Escape and the scrim closing the sheet before the box, focus returning to the row's "⋮".
- [ ] **Step 2: Fast check** (web). Expected: all pass.
- [ ] **Step 3: Commit** `Make the search box a full screen with a bottom sheet on phones`.

### Task 11: The seed behaves like the server

**Files:**
- Create: `web/src/domain/search/seedSearch.ts`
- Modify: `web/src/domain/search/useFound.ts`, `web/src/app/search/SearchBox.tsx`

**Interfaces:**
- Consumes: `readWords`'s `Reading`; `ordersSeenBy`, `allOrders`, `partiesOf` (`domain/orders/orders.ts`); `seedDrafts(now())` (`domain/intake/seedDrafts.ts`, `order_number` and `lender`); `currentStaff()`, `currentClients()`, `currentLeads()`, `currentCounties()`, `invoicesNow()`; `onLeaveOn()` (`domain/leave/leave.ts`); `matchesFilters`, `ownerOf`, `nobodyOn` (`ordersFilter.ts`); `istDay()`.
- Produces:
  - `seedSearch(r: Reading, viewer: Person, at: Date, scope: SeedScope): Found` — the same match, identifier, strength, ordering (strength, mine, open, last 12 months, due), why fields and order, fuzzy pass and corrections as Tasks 3 and 4, over seed orders' `id`, `ref`, buyer and seller (`partiesOf(o)` then `o.buyer`/`o.seller`), `prop`, `co`, client code and name, product, `parcel`, `instr` and the drafts' lender; filters through the seed's due windows and holders; people by `scope.person`, invoices only with `scope.invoices`
- `SearchBox` (from Task 8 on) builds the `SeedScope` of `search.ts` from `personAccess(me.id, id, may).performance`, `CLIENT_CAPABILITY`, `pricing`, and `leave.view`/`leave.approve`.

- [ ] **Step 1: `seedSearch.ts`** (split by kind into `seedOrders.ts` if past 300 lines).
- [ ] **Step 2: `useFound` and `useFoundWithout`** return `seedSearch(...)` results with `pending: false` when there is no server session.
- [ ] **Step 3: Walk spec section 16 by hand on the seed** with seed names in place of the mockup's (pick them now and write them into Task 13's table): each line behaves as written.
- [ ] **Step 4: Fast check** (web). Expected: all pass.
- [ ] **Step 5: Commit** `Search the seed with the server's rules`.

### Task 12: Docs

**Files:**
- Modify: `docs/STATUS.md` (a Recent work entry, "Last updated", initial JS figure after the change)
- Modify: `backend/TASKS.md` (Phase 6: `BE-39 · Search` · depends on BE-15, BE-29 · **In review**, with migration 0081 and what is deferred)
- Modify: `TASKS.md` (Phase 4: `E6 · Search everything` · depends on BE-39 · **In review**)
- Modify: `web/CLAUDE.md` (the `Palette` paragraph in "7. Where code goes": the lazy box, `localSearch.ts`, `domain/search`, the filter reader, the two paths, recents on the device, the never-list; "Keyboard, theme and phones": Esc clears then closes, Ctrl Enter)
- Modify: `docs/open-decisions.md` only if Task 11 found a question for the owner

- [ ] **Step 1: Write the four updates**, linking rather than copying (spec and plan by path).
- [ ] **Step 2: Commit** `Record the search box in the status and task lists`.

### Task 13: Tests and the full gates

**Files:**
- Modify: `backend/tests/migrations/test_migrations.py` (`"0081": ("require-concurrent-index-creation", "require-concurrent-index-deletion")` in `EXCLUDED`, plus any rule the extension statement trips, named)
- Create: `backend/tests/search/__init__.py`, `backend/tests/search/test_rules.py`, `backend/tests/search/test_search_api.py`
- Create: `backend/tests/core/test_words.py` (or the folder `core` tests already use)
- Create: `web/tests/lib/words.test.ts`, `web/tests/domain/searchWords.test.ts`, `web/tests/domain/seedSearch.test.ts`
- Modify: `web/tests/repo/gallery.test.ts` only if `Palette`'s exports change name (`NOT_SHOWN` keeps `Palette`)

- [ ] **Step 1: Backend tests** (testcontainers only, never `localhost:5433`), at least:
  - `test_words`: `words("O’Donnell, Margaret")` is `("odonnell", "margaret")`; `bare("12-034-567-000")` is `"12034567000"`; `closest("whitlok", ["Hale & Whitlock LLP"])` is `"whitlock"`; `closest("abc", …)` and `closest("4821x", …)` are `None`.
  - `test_rules`: `day_of("yesterday", date(2026, 11, 23))` is 22 Nov; `day_of("tue", date(2026, 11, 23))` is 17 Nov; `day_of("mon", date(2026, 11, 23))` is 16 Nov; `together([{1: "a", 2: "b"}, {2: "c"}])` is `{2: "b"}`.
  - `test_search_api` in a fresh company with orders, parties, a draft lender, clients, counties, staff, a prospect and an invoice: each spec section 16 line (mockup names created as fixtures); Review Focus 1 and 2 cases; a staff account with `orders.read_all` finds another holder's order; a custom role with `orders.view` but no `read_all` searching that order's full number gets `orders.total == 0` and no other field mentioning it; no `invoices` group without `pricing`; `on_leave_today` is `None` without `leave.view`/`leave.approve` and true for a person on approved leave today with it; a second company's buyer name finds nothing; `holder=zz` gives `orders.total == 0` and `people` still lists a Zz…; `fuzzy` announces `{"typed": "whitlok", "read": "whitlock"}` only when the exact pass found nothing; the response never contains a key or value from `staff_pay` (assert on the JSON text for a seeded PAN and account number).
  - Migration upgrade and downgrade (the existing pytest-alembic suite), the catalog suite (no unpinned function in `public`), the architecture suite (`search` group, `HAND_WRITTEN_SCOPE`), the contract test.
- [ ] **Step 2: Web tests** (vitest), at least:
  - `words.test.ts`: the same four cases as `test_words`.
  - `searchWords.test.ts`: every row of spec section 8; "late mark" reads Late with `rest` "mark"; "in typing" with no stage named Typing reads no chip; "uma salary" gives `q` "uma" and `sensitive`; `withoutChip("rush due today", rush)` is "due today"; `ordersAddress` of Rush, Due tomorrow and Mine gives `{ tier: 'rush', w: 'me' }` and `left` Due tomorrow.
  - `seedSearch.test.ts`: the seed names chosen in Task 11 for each spec section 16 line (the table below, as constants); Review Focus 1, 2 and 5; a staff person finds an order held by someone else; a person without `pricing` gets `invoices: null`; the drop rule for "late mark".

    | Spec line | Seed text | Expected on the seed (viewer: an admin, at the pinned Mon 3 Aug 2026, IST) |
    | --- | --- | --- |
    | `delgado` | `garza` | 4192033-2 (Buyer: Rosa Garza, Martin Garza) and 4192337-1 (Seller: Ray Garza) |
    | `4821` | `4192345-1` (exact), `4192345` (identifier) | 4192345-1 first; Enter opens it (only `4192345-1` is the exact case, strength 5) |
    | `12034567`, `12-034` | `23014118`, `23-014` | 4192254-2, why Parcel: 23-014-118.000 |
    | `whitlok` | `vandarbilt` | "Showing results for vanderbilt", the prospect Vanderbilt American Title and the 4192401-1 order (Buyer: Vanderbilt Farms LLC) |
    | `rush due today` | `rush due today` | chips Rush and Due today; 4192337-1 |
    | `@uma late` | `@jp late` | chips With Jp and Late; 4192033-2 |
    | `late mark` | `late mark` | Attendance rules and sites; no chip |
    | `that rush order from hale whitlock last tuesday` | `that rush order from mgr last saturday` | chips Rush and Received Sat 1 Aug, words "mgr"; 4192410-1 |
    | `pruitt rush` | `pruitt rush` | no orders; "Without "Rush": 1 result" (4192361-1, Buyer: Dale Pruitt) |
    | `4790` (staff, `read_all`) | `4192361` (Ashok S) | 4192361-1, held by someone else, like anyone's |
    | `uma salary` | `uma salary` | Uma Reddy and Uma Sankar under People, the pay note, "Open my payslips" |
- [ ] **Step 3: Full gates.** Backend from `backend/`: `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest`. Web from `web/`: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip && npm run budget`, then `npm run preview` and against it `npm run smoke`, `npm run check:pricing`, `npm run journeys`, `npm run flows:orders` (stop the preview after). Expected: every one passes; the budget prints initial JS ≤ 260 KB.
- [ ] **Step 4: Commit** `Test the search box on both paths`.

## Self-review

1. **Spec coverage.** Goals 1–4 and section 14 matching: Tasks 1–4 (server), 11 (seed). Goal 5 and section 8: Task 7, the Orders link and drop rule in Task 8. Goal 6 and locked settings: Task 6. Goal 7 and section 10: Task 9; section 12: Task 10. Goal 8 and sections 11 and 13: Tasks 6 and 8. Goal 9: Task 11. Section 4 never-list: Global Constraints, Tasks 2, 4, 7, tested in 13. Section 5 budget: Task 5 and every fast check. Decisions 1–3: Tasks 3, 4, 11; decision 8 recents: Task 5; decision 9 preview: Task 9. Section 17 is not built.
2. **Step scan.** Every code step names its file, signature and the spec values it needs; the synonym lists and copy are quoted from the spec or mockup; the seed equivalents of the mockup's names are chosen once, in Task 11, and reused in Task 13.
3. **Type consistency.** `OrderSearch`/`OrderHit`/`OrderHits`/`Named`/`Why` (Task 3) are what Task 4 consumes; `SearchOut` (Task 4) is what `search.api.ts` (Task 8) parses; `Reading`, `Chip`, `WordFilters` (Task 7) feed `searchParams`, `useFound` and `seedSearch`; `Found` (Task 8) is what `actsOf`, `Preview` (Task 9) and `seedSearch` (Task 11) use; `PaletteItem`/`PaletteGroup`/`PaletteView` (Task 5) are what Tasks 6, 8 and 9 build; `Recent` (Task 5) is what `homeGroups` (Task 6) takes.
4. **Review Focus.** Five lines, each with its tests in Task 13 and its owning task named.
5. **Proportion.** Signatures, copy and test assertions only; no function bodies.
