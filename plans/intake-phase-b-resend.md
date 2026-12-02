# Intake Phase B: real mail in through Resend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mail sent to a company's intake address arrives through Resend's `email.received` webhook, is fetched from Resend's API and becomes an inbox row like any other, with its DMARC result kept; a mail that cannot be fetched is still a row (`not_fetched`) that Try again completes in place.

**Architecture:** A new route `POST /hooks/v1/inbound/resend` verifies the Svix signature by hand (HMAC-SHA256, no new dependency), finds every company the mail reached and stores one `inbound_events` row per company through `core.inbound.receive`, whose handler is the new job `intake.fetch_resend`. The job reads the event's metadata, calls Resend with no transaction open (`infrastructure/email.received`), and passes the raw MIME to the existing `receive_message`. Its give-up handler stores a `failed` message with `problem = 'not_fetched'`; `receiving.record()` fills such a row in place when a later fetch succeeds. `intake_messages.dmarc` holds `pass`/`fail`/`unknown`, from Resend's `authentication` or from the raw mail's `Authentication-Results`.

**Tech Stack:** Python 3.14, FastAPI, SQLAlchemy async, Procrastinate, httpx2 (already used by `infrastructure/email.py`), PostgreSQL RLS, Alembic.

**Spec:** `docs/superpowers/specs/2026-12-02-automatic-mail-intake-design.md`, section "Phase B" (Phase A is built; read `backend/ARCHITECTURE.md` section 8 for what exists).

## Global Constraints

- No tests during development (owner, 20 Nov): Tasks 1–4 build and run the gate and manual checks without writing tests; Task 5 writes and runs this phase's tests. This overrides the TDD steps of the template.
- Tests never call Resend: patch `titlecrm.infrastructure.email.TRANSPORT` (an `httpx2.MockTransport`) or the function in-process; never set a real or fake key in the environment (`monkeypatch.setenv` of `TITLECRM_RESEND_*` is not allowed). Settings that need a value in a test are patched as a `settings().model_copy(update=...)` returned from a monkeypatched `settings` in the module under test.
- No comments in code (root `CLAUDE.md`); smallest correct code; match neighbouring style; no new dependency (Svix verification is ~15 lines of `hmac`/`base64`).
- Backend rules of `backend/CLAUDE.md`: outside calls only from `jobs.py` / `infrastructure` with no transaction open; services start with `ctx.require(...)`; migrations use `migrations/helpers.py`.
- The contract is additive (CI's oasdiff): one new route only; regenerate with `uv run python scripts/contract.py` from `backend/`.
- Settings: `TITLECRM_RESEND_WEBHOOK_SECRET` (secret, `whsec_` + base64; route answers 404 without it); `TITLECRM_RESEND_API_KEY` (exists) fetches received mail.
- Resend facts: the webhook body is `{"type": "email.received", "data": {"email_id", "to": [...], "received_for": [...], "from", "subject", "attachments": [...]}}`; headers `svix-id`, `svix-timestamp`, `svix-signature` (space-separated `v1,<base64>` entries) over `<svix-id>.<svix-timestamp>.<raw body>`; `GET https://api.resend.com/emails/receiving/{email_id}` returns `raw.download_url` (signed, expires) and `authentication.dmarc` in `pass|fail|gray|processing_failed|unknown`. The download URL is fetched fresh on every attempt and never with the API key.
- Commit messages: one short imperative line, no AI tag. Branch `rahudr07/reducto-ocr`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/reducto-ocr`. Never push.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`.

## Review Focus

1. Resend retries the same webhook (same `svix-id`) or sends `email.received` twice for one mail: one fetch per company and one row, never two — Task 5 `test_a_repeated_webhook_makes_one_row`.
2. One mail whose `to` and `received_for` name the same company twice, plus a second company's address and an unknown one: one row in each company reached, none doubled, no `intake.rejected` — Task 5 `test_one_row_per_company_reached`.
3. Resend is down for every attempt, then up: the row exists from the give-up with sender and subject and `problem = 'not_fetched'`; Try again fills that same row (one draft, `received done` after `received failed`), and the webhook's event is handled — Task 5 `test_an_unfetched_mail_is_a_row_and_try_again_fills_it`.
4. The refetched mail is the same as one that already arrived (same Message-ID, e.g. also sent through the generic hook): the `not_fetched` row becomes a duplicate and its draft is dismissed, with no unique-index error and no second open row — Task 5 `test_a_refetched_mail_that_came_already_is_not_doubled`.
5. A forged, stale or missing Svix signature is 401, a secret not set is 404, a type other than `email.received` is a 200 that stores nothing, and the API key is never sent to the download URL — Task 5 `test_resend_signature_rules` and `test_the_key_never_goes_to_the_download_url`.

---

### Task 1: DMARC on the message

**Files:**
- Create: `backend/migrations/versions/0087_intake_dmarc.py`
- Modify: `backend/src/titlecrm/modules/intake/models.py` (`IntakeMessage.dmarc`)
- Modify: `backend/src/titlecrm/modules/intake/parsing.py` (`Parsed.dmarc`, read in `_parsed`)
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`Incoming.dmarc`, `_row`, the `received` event detail)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`Envelope.dmarc`, `receive_message`)

**Interfaces:**
- Produces:
  - `IntakeMessage.dmarc: Mapped[str]`, server default `'unknown'`, check `dmarc IN ('pass', 'fail', 'unknown')`.
  - `def dmarc_of(results: str) -> str` in `parsing.py`: the first `dmarc=<word>` (case ignored) in the topmost `Authentication-Results` header; `pass` → `"pass"`, `fail` → `"fail"`, anything else or none → `"unknown"`. `Parsed.dmarc: str = "unknown"` is filled from it in `_parsed`, for partial parses too.
  - `Envelope.dmarc: str | None = None` (last field); `Incoming.dmarc: str`. `receive_message` uses `envelope.dmarc or parsed.dmarc`.

- [ ] **Step 1:** Migration `0087` (down_revision `0086`): `op.add_column("intake_messages", sa.Column("dmarc", sa.Text(), nullable=False, server_default="unknown"))` and the check constraint `ck_intake_messages_dmarc`, in the style of `problem` in `0085`; downgrade drops both.
- [ ] **Step 2:** Model, `dmarc_of`, `Parsed.dmarc`, `Envelope.dmarc`, `Incoming.dmarc`, `_row["dmarc"]`; the `received` event's detail gains `"dmarc"` on both branches of `record()`.
- [ ] **Step 3:** `scripts/dev.sh`, `uv run alembic upgrade head`, the backend gate; `uv run python -m scripts.intake_send --company keystone backend/var/intake-samples/<one>.eml`. Expected: migration applies, gate clean, `SELECT dmarc FROM intake_messages` shows a value (`pass` for a sample carrying `Authentication-Results: …; dmarc=pass`).
- [ ] **Step 4:** Commit: `git commit -m "Keep the DMARC result of each intake mail"`

### Task 2: The Resend client

**Files:**
- Modify: `backend/src/titlecrm/infrastructure/email.py`

**Interfaces:**
- Produces:
  - `RECEIVING = "https://api.resend.com/emails/receiving/"`.
  - `@dataclass(frozen=True, slots=True) class Received: raw: bytes; dmarc: str`.
  - `async def received(email_id: str, limit: int) -> Received`: `outside_transaction("email")`; `RuntimeError("TITLECRM_RESEND_API_KEY is not set")` without the key; `GET RECEIVING + quote(email_id, safe="")` with the bearer key (`TRANSPORT`, `TIMEOUT`), `raise_for_status()`; `raw.download_url` must start with `https://` else `RuntimeError`; download it in a **separate request with no `Authorization` header**, streamed, keeping at most `limit + 1` bytes (so the parser marks an oversize mail `too_large`); `dmarc` maps `authentication.dmarc` `pass`/`fail` as is and anything else, or a missing block, to `unknown`.

- [ ] **Step 1:** Implement as above, reusing the module's `TRANSPORT` hook so tests patch it.
- [ ] **Step 2:** Backend gate. Expected: clean.
- [ ] **Step 3:** Commit: `git commit -m "Fetch received mail from Resend"`

### Task 3: The webhook and the fetch job

**Files:**
- Modify: `backend/src/titlecrm/core/config.py` (`resend_webhook_secret: SecretStr | None = None`)
- Modify: `backend/src/titlecrm/core/inbound.py` (`svix_signed`)
- Modify: `backend/src/titlecrm/modules/intake/schemas.py` (`ResendMail`, `ResendEvent`)
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`FETCH`)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`_lookup`, `take_resend`, `fetch_resend`)
- Modify: `backend/src/titlecrm/modules/intake/router.py` (route `POST /inbound/resend`, declared before `/inbound/{provider}`)
- Modify: `contracts/openapi.yaml` (regenerated)

**Interfaces:**
- Consumes: `email.received` (Task 2); `Envelope.dmarc` (Task 1).
- Produces:
  - `def svix_signed(secret: str, message_id: str | None, timestamp: str | None, signatures: str | None, body: bytes, now: datetime) -> bool` in `core/inbound.py`: false when any header is missing, the timestamp fails the same digit checks as `signed`, or is more than `TOLERANCE` off; the key is `base64.b64decode(secret.removeprefix("whsec_"))` (a bad secret is false, not an error); expected `base64(HMAC-SHA256(key, f"{message_id}.{timestamp}.".encode() + body))`; true when any space-separated `v1,<sig>` entry matches under `hmac.compare_digest`.
  - `class ResendMail(BaseModel)`: `email_id: str` (1–200 chars), `to: list[str] = []`, `received_for: list[str] = []`, `sender: str = Field("", alias="from")`, `subject: str = ""`; extra keys ignored. `class ResendEvent(BaseModel)`: `type: str`, `data: ResendMail | None = None`.
  - `FETCH = "intake.fetch_resend"` in `receiving.py`.
  - `async def _lookup(ctx: RequestContext, recipient: str) -> Row | None` in `jobs.py`: the domain and `LOCAL` checks and `LOOKUP` that `_resolve` does today; `_resolve` uses it.
  - `async def take_resend(engine: AsyncEngine, svix_id: str, mail: ResendMail, now: datetime | None = None) -> int`: walks `received_for` then `to`, keeping the first address per `tenant_id` (anonymous scope, one transaction for the lookups); none found → `security.record(ctx, "intake.rejected", None, {"provider": "resend", "event_id": svix_id[:200], "recipients": <count>, "email_id": mail.email_id[:200]})` and 0; otherwise per company, in its own scope with `set_command("intake.receive")`, `receive(ctx, "resend.webhook", svix_id, {"email_id", "recipient", "address_id", "from", "subject"}, FETCH)`; returns the number of companies.
  - `@task(FETCH, attempts=5) async def fetch_resend(work: Work, event: UUID) -> None`: reads the event's `payload` (`InboundEvent`, read transaction); none → return. With no transaction: `found = await email.received(payload["email_id"], parsing.MAX_MESSAGE_BYTES)`; `await receive_message(work.engine, Envelope(payload["recipient"], found.raw, "resend", payload["email_id"], found.dmarc))`; then in a write transaction `handled(ctx, event)`.
  - Route `receive_resend(request: Request) -> InboundReceipt` at `POST /hooks/v1/inbound/resend`: 404 `intake.hook_not_found` without the secret; 401 `intake.bad_signature` unless `svix_signed`; 422 `intake.not_json` as the generic route; a body that does not validate is 422 `intake.bad_event` ("The event needs type and data.email_id."); a `type` other than `email.received` returns `{"received": true}` and stores nothing; else `take_resend(...)` and `{"received": true}`. `openapi_extra` names `ResendEvent` as the body, as the generic route does with `InboundMail`.

- [ ] **Step 1:** Setting, `svix_signed`, schemas, `FETCH`, `_lookup`, `take_resend`, `fetch_resend`, the route.
- [ ] **Step 2:** Backend gate; `uv run python scripts/contract.py`. Expected: gate clean, the contract adds one path.
- [ ] **Step 3:** Manual check against the dev API with `TITLECRM_RESEND_WEBHOOK_SECRET` set only in the shell running it (a throwaway `whsec_` value): sign a body with a short Python one-liner using `svix_signed`'s scheme and `curl` it with a recipient that is the company's intake address. Expected: 200, one `inbound_events` row with provider `resend.webhook` and a queued `intake.fetch_resend` job; without the secret the route is 404. Do not run a worker (it would call Resend).
- [ ] **Step 4:** Commit: `git commit -m "Take Resend's received-mail webhook and fetch the mail"`

### Task 4: A mail not fetched is still a row, and Try again fetches it

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`NOT_FETCHED`, `Unfetched`, `record_unfetched`, `_refill`, `record`)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`fetch_gave_up` on `fetch_resend`; `_recover`'s problem for `NOT_FETCHED`)
- Modify: `backend/src/titlecrm/modules/intake/service.py` (`retry_draft`)

**Interfaces:**
- Consumes: Task 3's `FETCH`, `fetch_resend`, the event payload keys.
- Produces:
  - `NOT_FETCHED = "The message could not be fetched from the mail provider."`
  - `@dataclass(frozen=True, slots=True) class Unfetched: address_id: UUID; recipient: str; email_id: str; sender: str; subject: str; error: str`.
  - `async def record_unfetched(ctx: RequestContext, unfetched: Unfetched) -> None`: `set_command("intake.receive")`; `receive(ctx, "resend", email_id, <the same payload keys as the webhook's>, EXTRACT)`; false → return. Else adds a `FAILED` `IntakeMessage` (provider `resend`, `provider_event_id` the email id, `from_address`/`from_name` from `email.utils.parseaddr(sender)` cut as `parsing` does, `subject`, `text_body=""`, `content_hash=sha256(email_id)`, `raw_size=0`, `failure_reason=NOT_FETCHED`), `new_draft(..., problem="not_fetched", documents=False)`, `note(RECEIVED, FAILED, {"reason": "not_fetched", "error": error})`.
  - `async def fetch_gave_up(work: Work, facts: dict[str, Any], error: str) -> None` in `jobs.py`: in one write transaction reads the event's payload, calls `record_unfetched`, and `handled(ctx, event)`. Registered as `on_give_up` of `fetch_resend`.
  - `record()`: when `receive()` returns false, `return await _refill(ctx, incoming)` instead of `DUPLICATE`. `_refill` locks the message with `provider == incoming.provider`, `provider_event_id == incoming.event_id`, status `FAILED` and a draft with `problem == "not_fetched"`; none → `DUPLICATE`. Too large or unreadable → its `failure_reason` and the draft's `problem` change to that reason, `note(RECEIVED, FAILED, …)`, `FAILED`. A Message-ID or hash that `_earlier` finds on another live message → the message becomes `DUPLICATE` with `duplicate_of_id`, `failure_reason=None`; the draft `DISMISSED` with reason "The same mail had already arrived."; `note(RECEIVED, SKIPPED, {"duplicate_of": str(id)})`; `DUPLICATE`. Otherwise the message takes `_row`'s mail fields (not `id`, `inbound_event_id`, `received_at`), status `NEW`, `failure_reason=None`; the attachments are added under the stored message's id; the draft gets `problem=None`, `reading` from `has_documents`; `note(RECEIVED, DONE, …)`; `defer(ctx, EXTRACT, event=message.inbound_event_id)`; `ACCEPTED`.
  - `retry_draft`: for `problem == "not_fetched"`, after `require_open`: 409 `intake.cannot_retry` when the message has no `inbound_event_id`; else `defer(ctx, FETCH, queueing_lock=f"intake.fetch:{message_id}", event=message.inbound_event_id)`, `note(RETRIED, DONE)` when queued, return the detail; the reading branch below is skipped.
  - `_recover` maps `failure_reason == NOT_FETCHED` to `problem="not_fetched"`.

- [ ] **Step 1:** Implement as above.
- [ ] **Step 2:** Backend gate. Then a manual check in a Python shell against the dev database: call `record_unfetched` for the keystone company, then `receive_message` with `Envelope(<address>, <a sample .eml>, "resend", <same email id>)`. Expected: one message, `new`, its draft's `problem` null, events `received failed`, `received done`.
- [ ] **Step 3:** Commit: `git commit -m "Keep a mail that could not be fetched and fetch it on Try again"`

### Task 5: Tests, docs and the full gates

**Files:**
- Create: `backend/tests/intake/test_resend.py`
- Modify: `backend/tests/intake/test_history.py` (the parked Phase A gap)
- Modify: `backend/tests/intake/test_parsing.py` (`dmarc_of`)
- Modify: `backend/ARCHITECTURE.md` section 8 (the Resend route and verifier, one event per company, `intake.fetch_resend`, `not_fetched` and the refill, `dmarc`; drop "the Resend verifier" from "Not built yet"), `backend/CLAUDE.md` (the `TITLECRM_RESEND_WEBHOOK_SECRET` sentence beside the inbound signing secret), `backend/TASKS.md` (BE-24 note), `docs/STATUS.md` (a dated line).

The Resend tests sign bodies with a module constant secret patched into `settings()` in-process, and answer Resend with `httpx2.MockTransport` set on `titlecrm.infrastructure.email.TRANSPORT` and a patched `settings` carrying a constant key (never the environment). The handler records each request so tests can assert on URLs and headers.

- [ ] **Step 1:** Write the tests:
  - `test_resend_signature_rules` — no secret → 404; good signature → 200; altered body, wrong secret, timestamp 6 minutes old, missing `svix-id` → 401 `intake.bad_signature`; two signatures in the header where the second is right → 200; `type: "email.sent"` → 200 and no `inbound_events` row.
  - `test_a_signed_event_is_fetched_into_a_row` — webhook for the company's address → one `resend.webhook` event; run `fetch_resend` → one draft from `plain_full.eml` with `client_file_number == "KS-2026-1184"`, the message's `provider == "resend"` and `dmarc == "pass"` (Resend said `pass`), the webhook event handled.
  - `test_a_repeated_webhook_makes_one_row` — the same `svix-id` twice → one event; a second webhook with a new `svix-id` for the same `email_id` → its fetch ends `DUPLICATE`; one draft.
  - `test_one_row_per_company_reached` — `received_for` and `to` hold company A's address twice, company B's once and an unknown one → `take_resend` returns 2, one event in each, no `intake.rejected` security event.
  - `test_an_unknown_recipient_is_rejected_and_answered_200` — 200 `{"received": true}`, no event, one `intake.rejected` security event with provider `resend`.
  - `test_an_unfetched_mail_is_a_row_and_try_again_fills_it` — Resend answers 503 on every attempt; run `fetch_resend` to its last attempt (as `test_a_jobs_last_failure_is_on_the_row` drives attempts) → one draft, `problem == "not_fetched"`, the message's `from_address` and `subject` from the webhook, the webhook event handled; Resend answers 200; Try again → 200 and `retried`, one `intake.fetch_resend` queued (a second press queues none); run it and `extract_all` → the same draft id, `problem` null, fields read, steps include `received failed` then `received done`.
  - `test_a_refetched_mail_that_came_already_is_not_doubled` — deliver `plain_full.eml` through `deliver()`, then make a `not_fetched` row for another email id and refill it with the same raw → that message `duplicate`, its draft `dismissed`, one open draft.
  - `test_the_key_never_goes_to_the_download_url` — the recorded download request has no `authorization` header; the API request has `Bearer <key>`; a `download_url` that is `http://` fails the fetch.
  - `test_an_oversize_fetched_mail_is_too_large` — a download longer than `MAX_MESSAGE_BYTES` (patched small, as `oversize` does) → the row's `problem == "too_large"`.
  - `test_dmarc_is_read_from_authentication_results` (in `test_parsing.py`) — `dmarc=pass` → `pass`, `dmarc=FAIL` → `fail`, `dmarc=bestguesspass` → `unknown`, no header → `unknown`, two headers → the topmost one's result.
  - `test_try_again_while_extract_is_pending_reads_the_email` (in `test_history.py`) — deliver with `extract=False` (message `new`, `intake.extract` queued, not run); Try again → 200; the message is `drafted`, its inbound event handled, steps end `retried`, `read_email done`; running the still-queued `extract` afterwards changes nothing (one `read_email done`).
- [ ] **Step 2:** Run: `uv run pytest tests/intake -q`. Expected: all pass. Then the backend gate with `uv run pytest` in full if time allows.
- [ ] **Step 3:** Docs as listed.
- [ ] **Step 4:** Commit: `git commit -m "Test and document mail in through Resend"`
