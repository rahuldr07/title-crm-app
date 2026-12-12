# Intake Phase E: learning from a person's corrections — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a person changes a draft's client, product or county away from what was read, the words the mail used are remembered for that value, and the next mail that uses the same words is matched to it; an admin sees and removes what was learned on the client page.

**Architecture:** A company table `intake_aliases` (RLS like every intake table) holds `(kind, client_id, text) → target_id`, one row per key, the latest correction winning. Every reading stores on the draft the raw texts it saw for the product and the county (`intake_drafts.said`); the client's text is Phase C's `ordered_by_address`. `change_draft` learns from those texts when a person picks a value that is not one the reading offered. The rules stay pure: `reread` and `_claude` load the company's aliases once and hand `rules.aliases(...)` (already narrowed to the draft's client and to active targets) to `match_client`, `find_product`, `find_county` and Claude's `_value`, which try it before anything else, exactly, after `rules.normal()`. A value set by an alias writes a draft-level `matched` event.

**Tech Stack:** Python 3.14, SQLAlchemy async, Alembic (PostgreSQL 16 `NULLS NOT DISTINCT`), FastAPI; React 19 + zod/mini + TanStack Query.

**Spec:** `docs/superpowers/specs/2026-12-02-automatic-mail-intake-design.md`, section "Phase E" (Phase A built; read "Phase C" and "Phase D" too). Built on the planned names of `plans/intake-phase-c-reading.md` and `plans/intake-phase-d-sorting.md`.

## Global Constraints

- No tests during development (owner, 20 Nov): Tasks 1–3 run the gates and manual checks only; Task 4 writes and runs every test of this phase, each Review Focus test among them.
- No comments in code; smallest correct code; match neighbouring style; no new dependency.
- Backend rules (`backend/CLAUDE.md`): `intake/rules/` imports only the standard library; `intake` reaches clients and counties only through their `__init__` (`client_contacts`, `active_products`, `county_names`, `require_references`, `county_exists`); a service starts with `ctx.require(...)`; migrations use `migrations/helpers.py`.
- Contract additive (CI oasdiff `--fail-on ERR`): two new paths, a new `AliasOut`, and `matched` added to the response enum `Step` (a warning, not an error). `ReadingOut.by` stays `rules`/`claude`; `DraftOut` unchanged. Regenerate with `uv run python scripts/contract.py`.
- Aliases are company rows: `enable_tenant_rls` and `grant_app` through `company_table()`; nothing reads another company's.
- Matching is exact after `normal(text) = " ".join(text.split()).casefold()`: no punctuation folding, no fuzzy step, no domain step for an alias.
- Tests never call Claude and never set a real key: `test_claude.py`'s `keyed` and `answering` (wrapping in `ClaudeMail` as Phase D left it).
- Phases C and D land first. Use their names: `rules.senders()`, `IntakeDraft.ordered_by_address`, `reread(..., position=, kind=, several=)`, `note(..., draft_id=)`, `history(ctx, message_id, draft_id)`. Migration `0090` has `down_revision = "0089"`; confirm with `uv run alembic heads`.
- Commit messages: one short imperative line, no AI tag. Branch `rahudr07/reducto-ocr`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/reducto-ocr`. Never push.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`. Web gate (from `web/`): `npm run lint && npm run typecheck && npm run knip && npm run build && npm run budget`.

## Decisions this plan makes (the spec left them open)

1. **The text that was read.** Client: the draft's `ordered_by_address` (the innermost sender, Phase C), never the outer forwarder. Product: the value after a product label (`PRODUCT_LABEL`) and the text of a ticked box, from the form and from the email, plus Claude's `product.value`. County: the county names the rules already collect (`county:` pair values, "X County", "County of X"), from the form and the email, plus Claude's `county.value`. All of them, de-duplicated by `normal()`, at most 3 per kind, each stripped of spaces and `,.;:` and cut to 200 (addresses 320). Never the whole evidence line.
2. **Not learned:** the value cleared to empty; the same value as before the change; a value picked from the reading's own options (`chosen`) or only confirmed; no text was read for that kind; an address that is some active client's `billing_email` (the admin's setting stays the truth, and a forwarder that is a client is never aliased); a product or county while the draft has no client. "Typing a free value" does not arise: the three fields are picked from lists, so "learned" means the reading state became `typed`.
3. **Scope.** Product and county aliases belong to the draft's client at the moment of the change (`client_id` set). Address aliases are everyone's (`client_id` null), since the client is what they find. Lookup: everyone's rows, then the client's own over them. Nothing in this phase writes an everyone's product or county row; the lookup still reads them, as the spec orders.
4. **Conflicts.** One row per `(kind, client_id, text)` (`NULLS NOT DISTINCT`); a new correction of the same text replaces its target, `learned_from_draft_id` and `by_id` (latest wins). Two clients may map the same product text differently.
5. **Order of matching.** Client: for each sender of `senders(mail)`, innermost first: alias, then `billing_email`, then the private domain. Product and county: alias before every rule. A county alias applies only when the county is in the state read (or no state was read). An alias whose target is no longer active (deactivated product, inactive or removed client, removed county) is skipped.
6. **Shown as.** The reading looks like any rule hit (`state: read`, `by` as the path that read it, the source the line with the text). The history gains `matched` (`{"field", "text", "learned_from"}`, draft-level), written only when an alias changes the draft's value; the `changed` event gains `"learned": [kinds]`. The web says "Matched the product from a learned name: “two owner”" and "… · remembered for next time".
7. **Capabilities.** Learning rides on `intake.manage` (the change itself). Listing on the client page needs `clients.view`; removing needs `clients.manage`. Routes live in the intake module (`/api/intake/aliases`), which owns the table. Server only: the seed client page shows no card.

## Review Focus

1. **A forward through a forwarder that is itself a client** (FirstKey shape): correcting the client learns the ordering company's address, never the forwarder's; a later forward from the same forwarder for a different ordering company is not pulled to the corrected client; correcting a mail whose innermost address is a client's `billing_email` learns nothing — `test_a_client_correction_learns_the_ordering_address_not_the_forwarder`.
2. **Same words, two clients**: "Two Owner" corrected to Full Search for KEY does not change LIB's reading of "Two Owner"; KEY's own alias beats an everyone's row for the same text — `test_a_learned_product_belongs_to_its_client`.
3. **Two companies**: an alias learned in one company never matches, lists or removes in another — `test_aliases_never_cross_companies`.
4. **Corrected twice, and near text**: the same text corrected to TO then FS leaves one row pointing at FS; `"  TWO   owner "` matches `two owner`, `"two owners"` does not; a removed alias stops applying at the next reading — `test_the_latest_correction_wins_and_matching_is_exact`.
5. **What must not be learned or applied**: a cleared county, a conflict settled by picking one of its options, a confirm, a re-pick of the same value, a draft with no client (product), a deactivated product's alias, a county alias whose state differs from the address read; and a re-read after learning never overwrites the person's corrected value — `test_what_is_not_learned_or_applied`.

---

### Task 1: The table, and matching through it

**Files:**
- Create: `backend/migrations/versions/0090_intake_aliases.py`
- Modify: `backend/src/titlecrm/modules/intake/models.py` (`AliasKind`, `IntakeAlias`, `Step.MATCHED`, `IntakeDraft.said`)
- Modify: `backend/src/titlecrm/modules/intake/rules/finders.py`, `rules/__init__.py`
- Create: `backend/src/titlecrm/modules/intake/learning.py` (`known`)
- Modify: `backend/src/titlecrm/modules/intake/reading.py` (`reread`, `_claude`, `_value`, `_matched`)

**Interfaces:**
- Produces:
  - Migration `0090`: table `intake_aliases` — `id`, `tenant_id`, `kind text`, `client_id uuid NULL`, `text text`, `target_id uuid`, `learned_from_draft_id uuid NULL`, `by_id uuid NULL`, `stamps()`, `company_keys(..., account=False)`; FKs `(tenant_id, client_id) → clients ON DELETE CASCADE`, `(tenant_id, learned_from_draft_id) → intake_drafts ON DELETE SET NULL (learned_from_draft_id)`, `(tenant_id, by_id) → accounts`; checks `kind IN ('client_address', 'product', 'county')`, `length(text) BETWEEN 1 AND 320`, `kind <> 'client_address' OR client_id IS NULL`; unique index `uq_intake_aliases_tenant_id_kind_client_id_text` on `(tenant_id, kind, client_id, text)` `NULLS NOT DISTINCT`; index `ix_intake_aliases_tenant_id_target_id`; `company_table("intake_aliases")`. Also `intake_drafts.said jsonb NOT NULL DEFAULT '{}'`, and `ck_intake_events_step` recreated with `'matched'` added. Downgrade: delete `matched` events, restore the check, drop the column and the table.
  - `class AliasKind(StrEnum)`: `CLIENT_ADDRESS = "client_address"`, `PRODUCT = "product"`, `COUNTY = "county"`. `IntakeAlias(CompanyRecord)` mirroring the migration (`UniqueConstraint(..., postgresql_nulls_not_distinct=True)`, `one_of("kind", AliasKind)`). `Step.MATCHED = "matched"`. `IntakeDraft.said: Mapped[dict[str, Any]]` (`{"product": [str], "county": [str]}`).
  - In `finders.py` (exported from `rules`):
    - `def normal(text: str) -> str`.
    - `@dataclass(frozen=True, slots=True) class Alias: target: UUID; learned_from: UUID | None`.
    - `@dataclass(frozen=True, slots=True) class Aliases: addresses: Mapping[str, Alias]; products: Mapping[str, Alias]; counties: Mapping[str, Alias]`; `NO_ALIASES = Aliases({}, {}, {})`.
    - `@dataclass(frozen=True, slots=True) class Learned: kind: str; client_id: UUID | None; text: str; target: UUID; learned_from: UUID | None` (`text` already normal).
    - `def aliases(learned: Sequence[Learned], mail: Mail, clients, products, counties, client: UUID | None = None) -> Aliases`: keeps rows whose target is in the matching facts list; addresses from `client_address` rows; when `client` is `None` it is `match_client(mail, clients, <the address aliases>)`'s id, if any; products and counties are the `client_id is None` rows overlaid by that client's rows.
    - `Read.said: tuple[tuple[str, str], ...] = ()` — `(kind, text)` pairs.
    - `def said_product(lines: list[str], ticked: Sequence[int] = ()) -> list[tuple[str, int]]`: for each `PRODUCT_LABEL` line, the text after the label; then each ticked line not labelled, whole; stripped of spaces and `,.;:`, cut to `MAX_VALUE`, empties dropped.
    - `def said_county(lines: list[str], held: list[Pair]) -> list[tuple[str, int]]`: today's `named` list in `find_county`, moved out.
    - `match_client(mail, clients, aliases: Aliases = NO_ALIASES)`: per sender, `aliases.addresses.get(normal(address))` first (same quote as today), then today's two rules.
    - `find_product(lines, products, ticked=(), aliases: Aliases = NO_ALIASES)`: first hit of `said_product(lines, ticked)` in `aliases.products` → `(target, index)`; else today.
    - `find_county(lines, counties, state, held, aliases: Aliases = NO_ALIASES)`: first hit of `said_county` in `aliases.counties` whose county has `state` (when given) → `(target, index)`; else today over the same list.
    - `read_source(source, mail, clients, products, counties, aliases: Aliases = NO_ALIASES)` passes it on and fills `said` with `("product", t)` for `said_product(chosen, ticked)` and `("county", t)` for `said_county(lines, held)`.
  - `learning.known(ctx: RequestContext) -> list[rules.Learned]`: every row of `intake_aliases`.
  - `reading._value(name, text, state, products, counties, aliases: rules.Aliases)`: for `product` and `county`, `aliases.products/counties.get(rules.normal(text))` first (county only when in `state` or no state), else today. `_claude` loads `known` and `client_contacts`, builds `rules.aliases(learned, mail, ...)`, and returns `Read(..., said=(("product", t), ("county", t)) for Claude's non-empty values)`.
  - `reread`: loads `known` once; `aliases = rules.aliases(learned, mail, clients, products, counties, draft.client_id if "client_id" in draft.corrected else None)`; passes it to every `read_source`. After `merge`, sets `draft.said` = for each kind, the de-duplicated (by `normal`) texts of `claude.said`, then the form's `found[merged.form].said`, then `email.said`, at most 3 (with `several`, Claude's only). Before the values are set, `_matched(...)` notes, for each of `client_id`/`product_id`/`county_id` not corrected, whose new value differs from the draft's and equals an alias target reached by one of its texts (client: `rules.senders(mail)` addresses; product, county: the new `said`), a `matched` event `{"field": name, "text": <the text>, "learned_from": str | None}` with `draft_id=draft.id`.
- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** `scripts/dev.sh`; `uv run alembic upgrade head`; `uv run alembic downgrade -1 && uv run alembic upgrade head`; backend gate; `uv run pytest tests/intake -q`. Expected: round-trip clean; gate clean; existing tests pass (no aliases exist, so every reading is as before).
- [ ] **Step 3:** Manual, dev database, as the owner role in `psql`: insert a `product` alias `('two owner plus', <TO id>)` for KEY, feed a synthetic mail from `orders@keystonesettlement.example` whose body has `Product: Two Owner Plus` with `scripts.intake_send`. Expected: `product_id` is TO, `said->'product'` is `["Two Owner Plus"]`, and the history has one `matched` event; re-run the read (retry): no second `matched`. Delete the row.
- [ ] **Step 4:** Commit: `git commit -m "Match intake mail through learned names first"`

### Task 2: Learning from a change, and the client page's routes

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/learning.py` (`KINDS`, `learn`, `remove_alias`)
- Modify: `backend/src/titlecrm/modules/intake/service.py` (`change_draft`)
- Modify: `backend/src/titlecrm/modules/intake/queries.py` (`aliases`), `schemas.py` (`AliasFilter`, `AliasOut`), `router.py`
- Modify: `contracts/openapi.yaml` (regenerated)

**Interfaces:**
- Consumes: `IntakeAlias`, `rules.normal`, `draft.said`, `draft.ordered_by_address` (Task 1, Phase C).
- Produces:
  - `KINDS = {"client_id": AliasKind.CLIENT_ADDRESS, "product_id": AliasKind.PRODUCT, "county_id": AliasKind.COUNTY}`.
  - `async def learn(ctx, draft: IntakeDraft, names: Collection[str]) -> list[str]`: for each name, texts = `[draft.ordered_by_address]` (dropped when it equals any `client_contacts` `billing_email`, case-insensitive) for the client, else `draft.said.get(kind, [])` (nothing when `draft.client_id is None`); normalised, de-duplicated; one `insert(IntakeAlias)...on_conflict_do_update(index_elements=["tenant_id", "kind", "client_id", "text"], set_={target_id, learned_from_draft_id, by_id, updated_at})` per text, `client_id` null for addresses else `draft.client_id`, `target_id = getattr(draft, name)`, `learned_from_draft_id = draft.id`, `by_id = ctx.user_id`. Returns the kinds that wrote at least one row.
  - `change_draft`: captures `before = {n: getattr(draft, n) for n in KINDS}` before applying `sent`; after the loop, `learned = await learn(ctx, draft, [n for n in changed if n in KINDS and getattr(draft, n) is not None and getattr(draft, n) != before[n] and readings[n]["state"] == "typed"])`; the `changed` event's detail gains `"learned": learned` when non-empty.
  - `AliasFilter(BaseModel): client_id: UUID`. `AliasOut(BaseModel): id: UUID; kind: AliasKind; text: str; target_id: UUID; target_name: str | None; learned_at: Instant; by: str | None`.
  - `queries.aliases(ctx, wanted: AliasFilter) -> list[AliasOut]`: `ctx.require("clients.view")`; rows with `client_id == wanted.client_id`, or `kind == client_address and target_id == wanted.client_id`, ordered by kind then text; `target_name` from `active_products` (name) / `county_names` (`"Name, ST"`) / `None` for an address; `learned_at` is `updated_at`; `by` from `names_of_accounts`.
  - `learning.remove_alias(ctx, alias_id: UUID) -> None`: `ctx.require("clients.manage")`, `set_command("intake.remove_alias")`, deletes the row or raises `NotFound("intake.alias_not_found", "There is no such learned name.")`.
  - Routes: `GET /api/intake/aliases` (`Query`, `Annotated[AliasFilter, fastapi.Query()]`) → `list[AliasOut]`; `POST /api/intake/aliases/{alias_id:uuid}/remove` (`Command`, 204).
- [ ] **Step 1:** Implement the above; `uv run python scripts/contract.py`.
- [ ] **Step 2:** Backend gate; `uv run pytest tests/intake -q`. Expected: clean; `git diff contracts/openapi.yaml` shows the two paths, `AliasOut`, `AliasFilter`'s query parameter, `AliasKind`, and `matched` in `Step`, nothing else.
- [ ] **Step 3:** Manual, dev API: feed a mail whose `Product: Two Owner Plus` reads as missing; `POST …/change {"product_id": <TO>}`; `GET /api/intake/aliases?client_id=<KEY>` lists `two owner plus → Two Owner Search`; feed the same mail again with a new Message-ID: ready-or-review with product TO and a `matched` event; `POST …/remove`; a third copy reads missing again.
- [ ] **Step 4:** Commit: `git commit -m "Learn intake names from a person's corrections"`

### Task 3: What was learned, on the client page and in the history

**Files:**
- Modify: `web/src/domain/intake/intake.api.ts` (`Alias`, `fetchAliases`, `removeAlias`)
- Modify: `web/src/domain/intake/useIntakeServer.ts` (`useClientAliases`, `useAliasWrites`)
- Modify: `web/src/domain/intake/history.ts` (`GERUND.matched`, `stepLine`)
- Create: `web/src/features/business/clients/detail/ClientAliases.tsx`
- Modify: `web/src/features/business/clients/detail/ClientDetailPage.tsx`

**Interfaces:**
- Consumes: `GET /api/intake/aliases`, `POST /api/intake/aliases/{id}/remove` (Task 2).
- Produces:
  - zod `Alias = { id, kind: enum('client_address','product','county'), text, target_id, target_name: nullable(string), learned_at, by: nullable(string) }`; `fetchAliases(clientId)`, `removeAlias(id)`.
  - `useClientAliases(clientId: string | null)`: query key `['intake', 'aliases', clientId, account_id, tenant_id]`, enabled when `clientId` and `useBook().server` and `useBook().caps.viewClients`. `useAliasWrites().remove(id)` on the intake write queue, invalidating `['intake']`, returning the error sentence or `null`.
  - `ClientAliases({ clientId, name })`: a `Card` "Learned from mail", one row per alias: the kind word (`Address`, `Product`, `County`), the text in quotes, "→ target_name" for a product or county, a 13 px line "Learned {fmtDT(learned_at, ET)} by {by ?? 'a person'}", and a `Btn size="sm" variant="outline"` "Remove" only with `caps.manageClients` (a toast "Removed; the next mail is read without it"). Empty: "Nothing learned yet. When someone corrects the client, product or county on a mail from this client, the words the mail used are remembered here." A failed read: "What was learned could not be read." Shown on the "Contacts and notes" tab under `ClientContacts` while `server && c.id`.
  - `stepLine`: `matched` → `` `Matched the ${words([d.field])[0]} from a learned name: “${text(d.text)}”` ``; `changed` appends `" · remembered for next time"` when `d.learned` is a non-empty array.
- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** Web gate. Expected: clean.
- [ ] **Step 3:** `npm run dev` with `VITE_API_URL=http://localhost:8000` against the dev API of Task 2 at 1280 px and 390 px: the client page's Contacts and notes tab lists the alias; Remove (as an admin) removes it; an account with `clients.view` only sees no Remove; the draft sheet's history shows the `matched` and "remembered" lines; no sideways scroll at 390 px.
- [ ] **Step 4:** Commit: `git commit -m "Show and remove learned intake names on the client page"`

### Task 4: Tests, docs and the full gates

**Files:**
- Create: `backend/tests/intake/test_learning.py`
- Modify: `backend/tests/intake/test_rules.py`, `test_api.py` (`test_every_route_needs_its_permission` gains the two routes)
- Modify: `backend/ARCHITECTURE.md` (section 3's module table row for `intake`; section 8), `backend/TASKS.md` (BE-24 note), `docs/STATUS.md` (a dated line)

Synthetic mail on `.example` domains only; clients, products and counties from `world(http)` (KEY, LIB; TO "Two Owner Search", FS "Full Search"; `PA/Bucks`, `NJ/Camden`); a forwarder `helpdesk@forwarder.example` made a client `FWD` where a test needs it, with `forms.gmail_forward`.

- [ ] **Step 1:** Write the tests:
  - `test_a_client_correction_learns_the_ordering_address_not_the_forwarder` (Review Focus 1) — forward `helpdesk@forwarder.example` (client FWD) → `orders@oldrep.example`; draft matches FWD; change client to KEY → one `client_address` row `orders@oldrep.example` → KEY; a second forward from the helpdesk with inner `orders@other.example` → FWD; a third from `orders@oldrep.example` → KEY with a `matched` event `{"field": "client_id", "text": "orders@oldrep.example"}`; a direct mail from `orders@keystonesettlement.example` corrected to LIB learns nothing.
  - `test_a_learned_product_belongs_to_its_client` (Review Focus 2) — KEY mail `Product: Two Owner` corrected to FS → row with `client_id == KEY`; next KEY mail → FS; LIB mail with the same line → TO (today's rule); an everyone's row (inserted directly) `two owner → TO` loses to KEY's own for KEY.
  - `test_aliases_never_cross_companies` (Review Focus 3) — as `test_api.py`'s `test_another_company_sees_none_of_it`: learn in company 1; in company 2 the same mail reads TO, `GET /api/intake/aliases?client_id=<company 1's KEY>` is `[]`, removing company 1's alias id is 404.
  - `test_the_latest_correction_wins_and_matching_is_exact` (Review Focus 4) — corrected to TO, then on a later draft to FS → one row, target FS; `Product:   TWO   owner` → FS; `Product: Two Owners` → not FS; after `POST …/remove` the next copy reads as before learning.
  - `test_what_is_not_learned_or_applied` (Review Focus 5) — county cleared → no row; a form/email product conflict settled by picking the email's option → no row; `confirm: ["product_id"]` → no row; re-picking the same product → no row; a mail from an unknown sender (no client) corrected product → no row; deactivate FS → a KEY mail with the learned text reads TO again; a county alias for `PA/Bucks` on a mail whose address is in NJ → not Bucks; after learning, retry a draft whose product the person set: the person's value stays, no `matched` event.
  - `test_claude_names_are_learned_and_matched` — `keyed`; `answering` gives product "Two Owner Deluxe" (no product matches) → `product_id` missing, `said["product"] == ["Two Owner Deluxe"]`; change to TO → row; a second mail answered the same → TO, `matched` event; `answering`'s calls are the only calls.
  - `test_finders_try_aliases_first` (`test_rules.py`, pure) — `said_product` for a labelled line and a ticked line; `match_client` alias before `billing_email` per sender, innermost first; `find_county` alias held to the state; `aliases()` drops inactive targets and overlays the client's own.
  - `test_every_route_needs_its_permission` — list needs `clients.view`, remove needs `clients.manage`.
- [ ] **Step 2:** Run `uv run pytest tests/intake -q`, then the backend gate, then `uv run pytest -q`. Expected: all pass; no call leaves the process.
- [ ] **Step 3:** Web gate again. Expected: clean.
- [ ] **Step 4:** Docs: `ARCHITECTURE.md` section 3 (`intake` owns `intake_aliases`) and section 8 — the table and its key, what text each kind learns and when it is not learned, the lookup order (alias first; per sender for the client; the client's own over everyone's; active targets only; county held to the state), `said`, the `matched` step and the `learned` detail, the two routes and their capabilities; the client row of the rules table names aliases. `TASKS.md` BE-24 note; `docs/STATUS.md` dated line.
- [ ] **Step 5:** Commit: `git commit -m "Test and document learning from intake corrections"`
