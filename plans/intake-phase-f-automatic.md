# Intake Phase F: shadow mode, then automatic — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every draft is judged after reading (`would_create` and its reasons); a person's confirm records whether the system read it exactly right; an admin switches a client on beside those figures, and for a switched-on client a clean new order becomes an order by itself, exactly once, unless the company has paused it.

**Architecture:** A pure `rules.verdict()` turns a draft's facts into an ordered list of reasons (empty means it would create). `recheck` computes it on every check and writes it into the `checked` event; `reread` freezes it with the values read (`reasons`, `read_values`) while no person has touched the draft, and defers `intake.create_automatically` when it is empty, the client is switched on and the company is not paused. That job runs `confirm_draft` as the system actor with exactly the two capabilities it checks, so the existing lock order (assignment lock in `create_order`, then the draft locked and required open) makes every racer after the first roll back. A person's confirm sets `agreed` by comparing the confirmed values with `read_values`; the client page counts the last 50 drafts a person decided.

**Tech Stack:** Python 3.14, SQLAlchemy async, Alembic, Procrastinate, FastAPI; React 19 + zod/mini + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-12-02-automatic-mail-intake-design.md`, section "Phase F" (and "Anti-goals"). Built on the planned names of `plans/intake-phase-c-reading.md`, `plans/intake-phase-d-sorting.md` and `plans/intake-phase-e-learning.md`; read `backend/ARCHITECTURE.md` sections 3, 6 and 8.

## Global Constraints

- No tests during development (owner, 20 Nov): Tasks 1–3 run the gates and manual checks only; Task 4 writes and runs every test of this phase, each Review Focus test among them.
- No comments in code; smallest correct code; match neighbouring style; no new dependency.
- Backend rules (`backend/CLAUDE.md`): `intake/rules/` imports only the standard library; outside calls only from `jobs.py` with no transaction open; a service starts with `ctx.require(...)`; intake reaches `clients` and `company` only through their `__init__`; migrations use `migrations/helpers.py`.
- Contract additive (CI oasdiff): new fields `DraftOut.automatic`, `DraftOut.reasons`, `AddressOut.automatic_paused`, `ClientOut.intake_automatic`, `ClientUpdate.intake_automatic`; new paths `GET /api/intake/clients/{client_id}/shadow`, `POST /api/intake/automatic`; nothing changed or removed. Regenerate with `uv run python scripts/contract.py` from `backend/`.
- Must hold, verbatim from the spec: never two orders from one draft (retries, the sweep, a person and the automatic job racing); never automatic when DMARC is not `pass`, Claude did not run, the client is not switched on, or the company is paused. Only Resend's verdict counts: a message is trusted only when `provider == "resend"` and `dmarc == "pass"` (the generic hook's `dmarc` comes from a header anyone can write).
- Copy, verbatim: order activity "Created automatically from mail"; inbox "Done automatically today: N".
- Tests never call Claude or Resend: patch `titlecrm.infrastructure.claude.parse` in-process (`test_claude.py`'s `keyed` and `answering`, wrapping in `ClaudeMail` as Phase D left it); Resend's verdict is given through `jobs.Envelope(..., provider="resend", dmarc=...)`.
- Phases C, D and E land first. Use their names: `IntakeDraft.kind` (`DraftKind`), `note(..., draft_id=)`, `history(ctx, message_id, draft_id)`, `reread(ctx, message_id, claude=None, after=None, *, position=0, kind=None, several=False)`, `receiving.to_read()`. Migration `0091` has `down_revision = "0090"`; confirm with `uv run alembic heads`.
- Commit messages: one short imperative line, no AI tag. Branch `rahudr07/reducto-ocr`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/reducto-ocr`. Never push.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`. Web gate (from `web/`): `npm run lint && npm run typecheck && npm run knip && npm run build && npm run budget`.

## Decisions this plan makes (the spec left them open)

1. **Reasons**, in this order, as stored and sent: `kind` (not `new_order`), `client`, `product`, `county`, `address` (street, city or state empty), `to_check` (any reading `unsure`/`conflict`/`missing`/`unreadable`), `duplicate` (an open order alike; a revision is one), `claude` (Claude did not read it: no key, no answer, or not yet), `claude_disagreed`, `several` (one of several orders in a mail), `dmarc` (not Resend's `pass`), `touched` (a person changed, chose or confirmed something). The switch and the pause are not reasons; they decide only whether the job is queued and whether it creates.
2. **Claude agreed** means: for no field did Claude and the rules both read a value and differ (sure or not). A field only Claude read is not a disagreement (its quote is still checked against the text). A split mail is never automatic (`several`): its orders are read by Claude alone.
3. **The shadow snapshot** (`reasons`, `read_values`) is written at each reading while `corrected` is empty and frozen once a person touches the draft. `agreed` is set only when a person confirms; dismissals leave it empty. The figures count, per client *as read* (`read_values.client_id`), the last 50 drafts a person decided (`decided_by_id` set, snapshot present): `would_create` = empty reasons, `right` = empty reasons and `agreed`. Automatic creations are not counted (no person decided them).
4. **Compared values** for `agreed`: `client_id` and `rules.COMPARED` (file number, product, tier, the address, county, parcel, buyers, sellers, instruction texts), exact after `rules.plain`.
5. **The system actor's capabilities**: the job runs `confirm_draft` with `replace(ctx, capabilities=frozenset({"intake.manage", "orders.create"}))` and nothing else; if `create_order` refuses for another capability during Task 2's check, add exactly that one and name it in the decision record.
6. **No retroactive creation**: switching a client on, or resuming, creates nothing that already waits; it applies from the next reading.
7. **The pause** is a column `company_settings.intake_automatic_paused` written through intake's route `POST /api/intake/automatic` with `clients.manage` (the same people who switch clients on), offered in the inbox's More menu. Reading the figures needs `clients.view`.
8. **When the job does not create**, it writes `order_created` `skipped` with `{"reason": ...}` (`paused`, `off`, `not_ready`, the verdict's `reasons`, or the refusal's code); a draft already decided writes nothing. Its final failure writes `order_created` `failed` and the draft waits for a person.
9. **"Today"** on the inbox is the day of the inbox's own clock (`whenOf`, Eastern wall time, as its rows show). A draft counts once under each of its reasons; a failed mail counts as `problem`; a clean draft that waits counts as `off` (or `paused`).
10. **Order activity**: `create_order` gains `source` (as `revise_order` has), merged into the `created` event's data; the confirm path passes `{"from_intake": <draft id>}`; the web says "Created automatically from mail" when `from_intake` is set and there is no actor.

## Review Focus

1. **Everyone at once**: a person presses Create while the automatic job runs, the job runs twice, and the sweep re-reads — exactly one order and one `order_created done` event; the losers roll back with no partial order — `test_one_draft_becomes_one_order_whoever_races`.
2. **A forged `Authentication-Results: dmarc=pass`**: on the Resend path with Resend's verdict `unknown`, and on the generic hook, for a switched-on client with a clean reading — no job queued, running the job by hand creates nothing, reasons hold `dmarc` — `test_a_forged_dmarc_header_is_never_automatic`.
3. **Switched off, paused or touched after queueing**: the queued job creates nothing and the history says why (`off`, `paused`, `touched`); no job failure — `test_a_queued_creation_stops_when_switched_off_paused_or_touched`.
4. **Claude absent, silent, disagreeing, or a split**: never automatic, each with its reason in the `checked` event — `test_without_claude_agreeing_nothing_is_automatic`.
5. **The figures**: a corrected field makes `agreed` false; a dismissed would-create counts as not right; a misread client counts against the client read; automatic creations and drafts older than the last 50 are not counted — `test_the_shadow_figures_count_what_a_person_decided`.

---

### Task 1: Judge every draft, and keep what was read

**Files:**
- Create: `backend/migrations/versions/0091_intake_automatic.py`
- Create: `backend/src/titlecrm/modules/intake/rules/verdict.py`; Modify: `rules/__init__.py`, `rules/merge.py` (`_fold`, `Merged.disagreed`)
- Modify: `backend/src/titlecrm/modules/intake/models.py` (`IntakeDraft` columns, the index)
- Modify: `backend/src/titlecrm/modules/intake/loading.py` (`shadow_values`, `judge`, `recheck`, `present`, `address_out`)
- Modify: `backend/src/titlecrm/modules/intake/reading.py` (`reread`)
- Modify: `backend/src/titlecrm/modules/intake/service.py` (`confirm_draft`, `address`, `rotate_address`), `queries.py` (`shadow`), `schemas.py` (`DraftOut`, `AddressOut`, `ShadowOut`), `router.py`
- Modify: `backend/src/titlecrm/modules/clients/models.py`, `queries.py`, `schemas.py`, `__init__.py` (`intake_automatic`, `automatic_clients`)
- Modify: `backend/src/titlecrm/modules/company/models.py`, `queries.py`, `__init__.py` (`intake_automatic_paused`, `intake_paused`)
- Modify: `contracts/openapi.yaml` (regenerated)

**Interfaces:**
- Produces:
  - Migration `0091`: `intake_drafts` gains `claude_check text NULL` (check `ck_intake_drafts_claude_check`: `IN ('agreed', 'disagreed', 'several')`), `reasons jsonb NULL`, `read_values jsonb NULL`, `agreed boolean NULL`, and index `ix_intake_drafts_tenant_id_read_client` on `(tenant_id, (read_values->>'client_id'), created_at)`; `clients.intake_automatic boolean NOT NULL DEFAULT false`; `company_settings.intake_automatic_paused boolean NOT NULL DEFAULT false`. Downgrade drops them.
  - `rules/verdict.py`: `REASONS = ("kind", "client", "product", "county", "address", "to_check", "duplicate", "claude", "claude_disagreed", "several", "dmarc", "touched")`; `@dataclass(frozen=True, slots=True) class Judged: kind: str; values: Mapping[str, object]; readings: Mapping[str, Mapping[str, object]]; alike: bool; claude: str | None; trusted: bool; touched: bool`; `def verdict(judged: Judged) -> list[str]` — the reasons that hold, in `REASONS` order (`values` keys: `client_id`, `product_id`, `county_id`, `property_street`, `property_city`, `property_state`; `claude` `None` → `claude`, `"disagreed"` → `claude_disagreed`, `"several"` → `several`). Exported from `rules`.
  - `Merged.disagreed: tuple[str, ...]` (last field): the names where `_fold` met a Claude value for a field the rules had read in the same document and `not _same(...)`.
  - `IntakeDraft.claude_check: Mapped[str | None]`, `reasons: Mapped[list[str] | None] = mapped_column(JSONB)`, `read_values: Mapped[dict[str, Any] | None]`, `agreed: Mapped[bool | None]`.
  - `loading.shadow_values(draft) -> dict[str, object]`: `rules.plain` of `client_id` and each `rules.COMPARED` name, `instructions` as the list of their texts.
  - `loading.judge(ctx, draft, alike: bool) -> list[str]`: reads the message (`provider`, `dmarc`) and returns `rules.verdict(...)` with `trusted = provider == "resend" and dmarc == "pass"`, `touched = bool(draft.corrected)`. Reads only; never writes or flushes.
  - `recheck(ctx, draft) -> list[str]`: as Phase D left it, plus `reasons = await judge(ctx, draft, found is not None)`; the `checked` detail gains `"would_create": not reasons, "reasons": reasons`; returns `reasons`.
  - `reread`: sets `draft.claude_check` (`None` without `claude`, else `"several"` when `several`, else `"disagreed"` if `merged.disagreed` else `"agreed"`) before `recheck`; after it, when `not draft.corrected`, `draft.reasons = reasons` and `draft.read_values = shadow_values(draft)`.
  - `confirm_draft`: when `ctx.user_id is not None and held.read_values is not None`, `held.agreed = held.read_values == shadow_values(held)`; the `order_created` detail gains `"automatic": ctx.user_id is None`.
  - `clients`: `Client.intake_automatic: Mapped[bool]`; `ClientOut.intake_automatic: bool` (last); `ClientUpdate.intake_automatic: StrictBool | SkipJsonSchema[None] = None` and in `_never_null`; `async def automatic_clients(ctx) -> frozenset[UUID]` (active and switched on), exported.
  - `company`: `CompanySettings.intake_automatic_paused: Mapped[bool]`; `async def intake_paused(ctx) -> bool` (no row → `False`), exported.
  - `DraftOut` gains, last: `automatic: bool` (`status is CREATED and decided_by_id is None and not applied`), `reasons: list[str] | None`. `AddressOut` gains `automatic_paused: bool`; `address_out(ctx, found, paused: bool)`, both callers pass `await intake_paused(ctx)`.
  - `ShadowOut(BaseModel): decided: int; would_create: int; right: int; automatic: bool; paused: bool`. `SHADOW_WINDOW = 50`. `queries.shadow(ctx, client_id: UUID) -> ShadowOut`: `ctx.require("clients.view")`; the newest `SHADOW_WINDOW` drafts (`created_at`, `id` descending) with `read_values["client_id"].astext == str(client_id)`, `decided_by_id` set and `reasons` set. Route `GET /api/intake/clients/{client_id:uuid}/shadow` (`Query`).
- [ ] **Step 1:** Implement the above; `uv run python scripts/contract.py`.
- [ ] **Step 2:** `scripts/dev.sh`; `uv run alembic upgrade head`; `uv run alembic downgrade -1 && uv run alembic upgrade head`; backend gate; `uv run pytest tests/intake tests/clients -q`. Expected: round-trip clean; gate clean; existing tests pass (an assertion on an exact `checked` detail may now see two more keys: note it for Task 4, do not change it now); `git diff contracts/openapi.yaml` shows only the fields and the path above.
- [ ] **Step 3:** Manual, dev database, key set only in that process to a dummy value and `claude.parse` stubbed to agree with a synthetic `.example` form (as Phase D Task 2 Step 3): one mail through `scripts.intake_send` then `read_documents` and `read_with_claude`. Expected: the last `checked` detail has `would_create: false` and `reasons` holding `dmarc` (the script's provider is not Resend); `claude_check = 'agreed'`; `read_values->>'client_id'` is the client. Stub a disagreeing street: `reasons` holds `claude_disagreed`. `POST …/change` a field then `…/create-order`: `agreed` false, `reasons` unchanged since the change. `GET /api/intake/clients/<id>/shadow` → `decided: 1`.
- [ ] **Step 4:** Commit: `git commit -m "Judge every intake draft and keep what was read"`

### Task 2: Create clean orders automatically, exactly once

**Files:**
- Modify: `backend/src/titlecrm/modules/orders/service.py` (`create_order`)
- Modify: `backend/src/titlecrm/modules/company/service.py`, `__init__.py` (`pause_intake`)
- Modify: `backend/src/titlecrm/modules/intake/loading.py` (`AUTOMATIC`), `reading.py` (`reread` defers), `service.py` (`AUTOMATIC_CAPABILITIES`, `create_automatically`, `not_created`, `pause_automatic`, `confirm_draft`'s source), `jobs.py` (`create_automatically`, `automatic_gave_up`), `schemas.py` (`AutomaticChange`), `router.py`
- Modify: `contracts/openapi.yaml` (regenerated)

**Interfaces:**
- Consumes: `judge`, `automatic_clients`, `intake_paused`, `DraftOut.automatic` (Task 1).
- Produces:
  - `orders.create_order(ctx, body, source: dict[str, str] | None = None) -> OrderDetail`: the `created` event's data is `{number, due_at, tier, **(source or {})}`.
  - `company.pause_intake(ctx, paused: bool) -> None`: upserts `company_settings.intake_automatic_paused` (`insert … on_conflict_do_update` on `tenant_id`); no capability check of its own (the intake service checks), exported.
  - `confirm_draft` calls `create_order(ctx, wanted, {"from_intake": str(draft_id)})`.
  - `loading.AUTOMATIC = "intake.create_automatically"`.
  - `reread`: after the snapshot, when `not reasons`, `draft.client_id in await automatic_clients(ctx)` and `not await intake_paused(ctx)`: `await defer(ctx, AUTOMATIC, queueing_lock=f"intake.auto:{draft.id}", draft=draft.id)`.
  - `service.AUTOMATIC_CAPABILITIES = frozenset({"intake.manage", "orders.create"})`.
  - `service.create_automatically(ctx, draft_id: UUID) -> None`: `ctx.require("intake.manage")`; `find_draft` (no lock); a draft not open returns silently. Otherwise, with reads only (the assignment lock must be the transaction's first lock): the first of `paused` (`intake_paused`), `off` (client not in `automatic_clients`), `not_ready` (status not `READY`), then `judge(ctx, draft, <open_order_like is not None>)`; any found → `note(ORDER_CREATED, SKIPPED, {"reason": <it>} or {"reason": "not_ready", "reasons": [...]}, draft_id=draft.id)` and return; else `await confirm_draft(ctx, draft_id, DraftConfirm())`.
  - `service.not_created(ctx, draft_id: UUID, code: str) -> None`: `ctx.require("intake.manage")`; the draft locked; not open → nothing; else `order_created` `skipped` `{"reason": code}`.
  - `jobs.create_automatically(work: Work, draft: UUID)` registered `@task(AUTOMATIC, attempts=3, on_give_up=automatic_gave_up)`: in one `work.write()` runs `service.create_automatically(replace(ctx, capabilities=AUTOMATIC_CAPABILITIES), draft)`; on `Problem` (`core.errors`) opens a second `work.write()` and runs `service.not_created(<same replace>, draft, error.code)`. `automatic_gave_up(work, facts, error)` writes `order_created` `failed` `{"error": error}` for an open draft (`draft_id` set).
  - `AutomaticChange(BaseModel): paused: StrictBool`. `service.pause_automatic(ctx, body) -> AddressOut`: `ctx.require("clients.manage")`; `set_command("intake.pause_automatic" if body.paused else "intake.resume_automatic")`; `pause_intake`; returns the address. Route `POST /api/intake/automatic` (`Command`) → `AddressOut`.
- [ ] **Step 1:** Implement the above; `uv run python scripts/contract.py`.
- [ ] **Step 2:** Backend gate; `uv run pytest tests/intake tests/orders -q`. Expected: clean; `git diff contracts/openapi.yaml` adds the path and `AutomaticChange` only.
- [ ] **Step 3:** Manual, dev database: switch KEY on (`POST /api/clients/<KEY>/change {"intake_automatic": true}`); in `uv run python`, with the dummy key and the agreeing stub, pass a synthetic clean mail from `orders@keystonesettlement.example` through `jobs.receive_message(engine, jobs.Envelope(<address>, raw, "resend", <id>, "pass"))`, then `read_documents`, `read_with_claude`, and `jobs.create_automatically(Work(<company ctx>, engine), <draft id>)`. Expected: one `procrastinate_jobs` row for `intake.create_automatically` before the call; after it, the draft is `created` with `decided_by_id` null, its order exists with `created_by_id` null and a `created` event whose data has `from_intake`; no capability refusal (if one appears, apply decision 5). Run the job again: nothing new. Pause (`POST /api/intake/automatic {"paused": true}`), send a second mail: no job queued.
- [ ] **Step 4:** Commit: `git commit -m "Create clean orders from mail automatically for switched-on clients"`

### Task 3: The inbox, the client page and the order show it

**Files:**
- Create: `web/src/domain/intake/today.ts`
- Create: `web/src/features/production/orders/inbox/InboxToday.tsx`
- Create: `web/src/features/business/clients/detail/ClientIntake.tsx`
- Modify: `web/src/domain/intake/intake.api.ts`, `useIntakeServer.ts`, `useInbox.ts`, `takeIn.ts` (`chipOf`), `history.ts` (`stepLine`), `seedDrafts.ts`
- Modify: `web/src/features/production/orders/inbox/InboxPage.tsx`, `InboxHead.tsx`, `draftText.ts` (`statusLine`)
- Modify: `web/src/features/business/clients/detail/ClientDetailPage.tsx`
- Modify: `web/src/domain/clients/clients.api.ts` (`changeClient` body), `web/src/domain/orders/orders.map.ts` (`historyFrom`)

**Interfaces:**
- Consumes: the fields and routes of Tasks 1–2.
- Produces:
  - zod: `Draft` gains `automatic: z.boolean()`, `reasons: z.nullable(z.array(z.string()))`, `decided_at: z.nullable(z.string())`; `Address` gains `automatic_paused: z.boolean()`; `Shadow = { decided, would_create, right: number; automatic, paused: boolean }`; `fetchShadow(clientId)`, `pauseAutomatic(paused)` (schema `Address`). `changeClient(id, body: Partial<{ invoices_every_order: boolean; intake_automatic: boolean }>)`. Seed `BLANK` gains `automatic: false, reasons: null, decided_at: null`; two waiting seed drafts get `reasons: ['client']` and `['dmarc']`.
  - `today.ts`: `REASON_WORDS: Record<string, string>` = `kind` "Not a new order", `client` "Client not matched", `product` "Product not read", `county` "County not read", `address` "Address not read", `to_check` "Details to check", `duplicate` "Looks like an open order", `claude` "Not checked by Claude", `claude_disagreed` "Claude and the rules disagree", `several` "One of several orders", `dmarc` "Sender not verified", `touched` "Changed by a person", `off` "Client not switched on", `paused` "Automatic orders paused", `problem` "Mail could not be read". `todayOf(waiting: readonly WireDraft[], created: readonly WireDraft[], server: boolean, paused: boolean): { automatic: number; reasons: (readonly [string, number])[] }` per decision 9, reasons sorted by count descending, then by word.
  - `useInbox` returns `today` (from the waiting and created lists it already loads, or the seed's) and `paused` (`useIntakeAddress().data?.automatic_paused ?? false`).
  - `InboxToday({ today, paused, onOpen })`: a `Btn variant="ghost" size="sm"` "Done automatically today: {n}" calling `onOpen`; a 13 px line "Waiting today: {word} {n} · …" or "Nothing from today is waiting."; when paused, a `Note` "Automatic orders from mail are paused for the whole company." Rendered by `InboxPage` above the `Seg`; `onOpen` sets the view to `created`.
  - `InboxHead` More menu: "Pause automatic orders" / "Resume automatic orders" (by `automatic_paused`), refused without `useBook().caps.manageClients` ("Pausing needs permission to manage clients."), calling `pauseAutomatic` on the intake write queue with a toast "Automatic orders paused" / "Automatic orders resumed".
  - `chipOf`: an automatic created draft → `Done automatically · ${order_number}`. `statusLine`: → `Created automatically · order ${n}. The form and the email are saved on it.`
  - `stepLine`: `order_created` done with `d.automatic` → `Order ${n} created automatically`; `order_created` skipped → `Not created automatically: ${words}` (the `REASON_WORDS` of `d.reason` and `d.reasons`; `not_ready` "not ready", an `intake.*` code "it was refused"); `checked` with `d.would_create === true` → "Ready; clean enough to create automatically".
  - `historyFrom`: `created` with `e.data.from_intake` and no `actor_id` → `[at, 'Created automatically from mail', by, \`Starts in …\`]`.
  - `ClientIntake({ clientId })`: `Card` "Orders from mail"; with `decided > 0`: "Of the last {decided} mails from this client that a person decided, {would_create} could have become orders by themselves, and {right} of those were read exactly as the person confirmed."; else "No mail from this client has been decided by a person yet, so there is nothing to show."; a `Seg` "Create orders" with `[['off', 'A person confirms'], ['on', 'Automatically']]`, refused without `caps.manageClients` ("Switching this needs permission to manage clients."), writing `changeClient(clientId, { intake_automatic })` and invalidating `['intake']`, toasts "Clean new orders from this client's mail are now created automatically." / "A person confirms every order from this client's mail again."; when `paused`, a `Note` "Automatic orders are paused for the whole company; nothing is created by itself until they are resumed." Query enabled when `server && clientId && caps.viewClients`. Shown on "Contacts and notes" above Phase E's `ClientAliases` while `server && c.id`.
- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** Web gate. Expected: clean.
- [ ] **Step 3:** `npm run dev`: on the seed twin at 1280 px and 390 px, the inbox head shows "Done automatically today: 0" and "Waiting today: Client not matched 1 · Sender not verified 1"; against the dev API of Task 2 (`VITE_API_URL=http://localhost:8000`), the automatic draft sits under Created with "Done automatically · N", its history line "Order N created automatically", its order's activity "Created automatically from mail"; the KEY client page shows the figures and the switch; Pause from the More menu shows the paused note; no sideways scroll at 390 px.
- [ ] **Step 4:** Commit: `git commit -m "Show automatic intake in the inbox, the client page and the order"`

### Task 4: Tests, the decision record, docs and the full gates

**Files:**
- Create: `backend/tests/intake/test_automatic.py`
- Modify: `backend/tests/intake/conftest.py` (`deliver(..., provider: str = "test", dmarc: str | None = None)` passed to `jobs.Envelope`)
- Modify: `backend/tests/intake/test_rules.py`, `test_api.py` (`test_every_route_needs_its_permission` gains the two routes; any exact `checked` detail noted in Task 1)
- Create: `backend/decisions/intake-automatic.md`
- Modify: `docs/open-decisions.md`, `backend/ARCHITECTURE.md` (section 6's races, section 8), `backend/TASKS.md` (lines 28 and 660, BE-24 note), `docs/STATUS.md` (a dated line)

Helpers in `test_automatic.py` (synthetic `.example` mail only; clients from `world(http)`): `clean(http)` → a `mail(...)` from `orders@keystonesettlement.example` with a `Label: value` form PDF (file number, `Two Owner Search`, `Property Address: 12 Elm St, Dover, DE 19901`, `County: Kent`, buyer) and an agreeing `ClaudeMail(kind=new_order, orders=[answer(...)])`; `on(http, client)` posts `{"intake_automatic": true}`; `queued(engine) -> list[str]` reads the `draft` arg of `intake.create_automatically` rows in `procrastinate.procrastinate_jobs`; `run(engine, tenant, draft)` awaits `jobs.create_automatically(Work(company(tenant), engine), UUID(draft))`. Add Kent/DE to the counties these tests make.

- [ ] **Step 1:** Write the tests:
  - `test_a_clean_mail_for_a_switched_on_client_becomes_an_order` — `keyed`; KEY on; `deliver(..., provider="resend", dmarc="pass")`, read, Claude → `queued == [draft id]`; `run` → draft `created`, `automatic is True`, `decided_by_id is None`; the order's `created_by_id` is null and its activity `created` data has `from_intake == draft id`; history has `order_created` done with `automatic: true` and `by is None`; `POST /api/orders/<id>/cancel` with a reason succeeds.
  - `test_one_draft_becomes_one_order_whoever_races` (Review Focus 1) — as above up to the queue; `asyncio.gather(asyncio.to_thread(http.post, ".../create-order", json={}), run(...))`, then `run(...)` again, then `jobs.repair(engine, now + 1 h)` and a retry → exactly one order for KEY, one `order_created` done event; the person's answer is 201 or 409 `intake.draft_closed`; the job raises nothing.
  - `test_a_forged_dmarc_header_is_never_automatic` (Review Focus 2) — parametrised: raw prefixed `Authentication-Results: mx.example; dmarc=pass\r\n`, delivered (a) `provider="resend", dmarc="unknown"`, (b) `provider="test"` (the header reads `pass`) → `queued == []`; `run` writes `order_created` skipped with `"dmarc"` among its reasons; no order; the last `checked` has `would_create: false`.
  - `test_a_queued_creation_stops_when_switched_off_paused_or_touched` (Review Focus 3) — parametrised over switching KEY off, `POST /api/intake/automatic {"paused": true}`, and `POST …/change` of the file number, each after the job is queued → `run` creates nothing; skipped reason `off` / `paused` / `touched` (in `reasons`); `job_failures` empty; the draft still waits.
  - `test_without_claude_agreeing_nothing_is_automatic` (Review Focus 4) — parametrised: no key; `answering(None)`; Claude's street `14 Elm St` sure against the form's `12 Elm St`; a two-order `ClaudeMail` → reasons contain `claude`, `claude`, `claude_disagreed`, `several` respectively; `queued == []`.
  - `test_the_shadow_figures_count_what_a_person_decided` (Review Focus 5) — every mail delivered `provider="resend", dmarc="pass"` with its own file number and street (so none is alike); KEY off; 3 clean KEY mails: confirm one as read, change the file number of one and confirm, dismiss one; 1 clean mail from LIB's address corrected to KEY and confirmed → `GET …/clients/<KEY>/shadow` is `decided 3, would_create 3, right 1`, LIB's is `decided 1, would_create 1, right 0`; KEY on and one automatic creation → KEY's figures unchanged; KEY off, 50 more clean KEY mails confirmed as read → `decided 50, would_create 50, right 50`.
  - `test_verdict_lists_its_reasons_in_order` (`test_rules.py`, pure) — a clean `Judged` → `[]`; each reason alone; all at once → `list(REASONS)`.
  - `test_every_route_needs_its_permission` — the shadow route needs `clients.view`, the pause route `clients.manage`; `PATCH`-style `intake_automatic` on a client needs `clients.manage`.
  - `test_the_job_gives_up_on_the_row` — `create_order` patched in-process to raise `RuntimeError`; `automatic_gave_up(work, {"draft": id}, "RuntimeError")` → `order_created` failed, draft open.
- [ ] **Step 2:** `uv run pytest tests/intake -q`, the backend gate, then `uv run pytest -q`. Expected: all pass; no call leaves the process.
- [ ] **Step 3:** Web gate again. Expected: clean.
- [ ] **Step 4:** Docs. `backend/decisions/intake-automatic.md`: "Replaces the decision of 12 Nov 2026 that a person always confirms a draft, for clients an admin switches on (owner, 2 Dec 2026)", then a table of this plan's decisions 1–10 as built (migration 0091). `docs/open-decisions.md`: a section "Automatic orders from mail (2 Dec 2026)" with 109 "**Figures before switching on.** Should a client need a minimum (say 20 decided, 95% right) before an admin may switch it on? Today (as built): none; the admin decides from the figures." and 110 "**Mail through the generic hook.** Only Resend's DMARC verdict counts, so mail that still arrives by the generic hook is never created automatically. Keep that? Today (as built): never automatic."; 99 gains "A revision is never created automatically."; 101 gains "Automatic creation needs it." `ARCHITECTURE.md` section 8: the 12 Nov paragraph points to the decision record; the verdict and its reasons, the snapshot and `agreed`, the job and its two capabilities, the lock order and why every racer rolls back, the pause and the switch; section 6 lists the race "a person and the automatic job confirm one draft". `TASKS.md` lines 28 and 660 and the BE-24 note; `docs/STATUS.md` dated line.
- [ ] **Step 5:** Commit: `git commit -m "Test and document automatic intake"`
