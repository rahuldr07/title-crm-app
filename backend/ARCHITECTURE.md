# Title CRM backend architecture

How the backend is built: where code goes, how a request becomes a committed change, how
companies are kept apart, how work leaves the request, and which check enforces each rule.
The skeleton (BE-01) is built: `core`, the checks, the image and CI. `TASKS.md` in this folder holds the task list, the settled decisions and
the library pins; this file holds the design those tasks implement. When the two disagree, fix
the one that is wrong in the same change; neither overrides the other silently.

The design was settled on 25 Sep 2026 after three passes: a map of the TypeScript rules in
`web/src/domain`, a scenario review that walked real workflows through a first draft, and research
into how Polar, PostHog, Tracecat, Saleor and Kraken structure the same problems. Where this file
rejects an approach, the reason is given next to the rule, so the question does not need to be
reopened.

## 1. The system in one picture

```
 browser (web/) ──HTTPS──▶  api            FastAPI, Uvicorn
          ▲                  │
          └── SSE (chat) ────┤◀── LISTEN chat, chat_access (one direct connection per process)
                             │
 Resend, Zapier ──hooks───▶  │   one PostgreSQL 16+ database, row-level security per company
 QuickBooks                  ▼
                        ┌──────────┐
                        │ Postgres │◀── worker --queue default   email, webhooks, notifications,
                        └──────────┘                              intake, schedules, re-placement
                             ▲
                             └───── worker --queue pdf       payslips, invoices, order reports

 workers ──▶ Resend, Claude, S3-compatible storage, Slack, QuickBooks
```

One codebase, one Docker image, one database. The image runs as three kinds of process: the API,
the default worker and the PDF worker. They differ only in the command they start with, and each
scales on its own. Migrations run once per release as a separate step, never at startup.

The scale decides a lot of what follows: about 90 orders a day per company, 5 stages each, up to
about 100 companies and 28 staff per company. That is roughly 9,000 orders a day in total and
0.1 writes a second from orders. The heaviest load is the badge poll (28 people × 100 companies
every 30 seconds, about 93 requests a second), not the business writes. Nothing here needs a
cache, a message broker, a read replica or a second service. Adding them would buy nothing and
cost correctness: each one is a place where row-level security does not reach.

Chat lives in the same processes. A message write calls `pg_notify` in its transaction, and each
API process holds one `LISTEN` connection (`core/live.py`) that wakes the open chat streams whose
company and conversations match. The wake-up carries ids only; the browser then reads through
`GET /api/chat/sync` under row-level security.

## 2. Repository layout

```
backend/
├── ARCHITECTURE.md            this file
├── CLAUDE.md                  what an agent must know before touching backend/
├── TASKS.md                   tasks, settled decisions, library pins
├── pyproject.toml             dependencies and every tool's settings (ruff, pyrefly, pytest,
│                              import-linter, alembic)
├── uv.lock
├── Dockerfile                 one image for the API and both workers
├── migrations/
│   ├── env.py                 runs as the owner role, sync psycopg
│   ├── helpers.py             enable_tenant_rls(), grant_app(), audit(), company_table()
│   ├── sql/                   vendored third-party schema (Procrastinate), comments stripped
│   └── versions/
├── scripts/
│   ├── seed.py                demo companies, people and orders for local and staging
│   └── export_goldens.ts      runs the old TypeScript rules and writes tests/golden/
├── src/titlecrm/
│   ├── main.py                builds the FastAPI app: routers, middleware, error handlers
│   ├── worker.py              builds the Procrastinate app, imports every jobs.py
│   ├── metadata.py            imports every module's models.py for Alembic and the catalog tests
│   ├── core/
│   ├── infrastructure/
│   └── modules/
└── tests/
    ├── conftest.py
    ├── factories.py
    ├── architecture/
    ├── migrations/
    ├── golden/
    └── <module>/
```

`src/` layout, package name `titlecrm`, matching the repository name. The contract the
front end is generated from is not in this folder: it lives at `contracts/openapi.yaml` at the
repository root (root `CLAUDE.md`), exported from FastAPI and committed.

### `core/`

Plumbing every module uses. It holds no business rule and imports no module.

| File | Holds |
| --- | --- |
| `config.py` | `Settings` (pydantic-settings), read once at startup; secrets come from the secret store through the environment |
| `database.py` | `create_engine()` (UTC sessions, `lock_timeout` 5 s, `statement_timeout` 30 s), `transaction(engine, ctx, read_only=)` which opens a `CompanySession` whose `after_begin` listener sets the scope, `lock_assignment()`, `refuse_privileged_role()`, `outside_transaction(system)`; every connection's `search_path` is `public, procrastinate` |
| `context.py` | `RequestContext`: scope, tenant, actor (`UserActor` or `SystemActor`), capabilities, `now`, request id, `db`, `require()`, `require_member()` (a signed-in member of the company), `require_step_up()` (5 minutes), `await set_command()` |
| `catalogue.py` | the permission catalogue of `plans/rbac.md` (73 permissions with area, level, scopes, sensitive, step-up, passkey, implied view, `added_in`; the 16 areas), `LEGACY` (each `capabilities` key to the permissions and scopes it stands for) and `grants_of()`; standard library only; in `core` because `auth` and `permissions` both read it and foundation modules cannot import each other |
| `dependencies.py` | `identity` (BE-08 fills it from the session through `app.state.identify`, and BE-09's `app.state.resolve` replaces its capabilities with the resolved set), and the `Command` and `Query` request dependencies, which open the write and the read-only transaction with `scope="function"` |
| `middleware.py` | pure-ASGI middleware: the request id and the security headers, the body limit (1 MiB, and 14 MiB under `/hooks/v1/` for a raw message in base64; 413) and the flood limit (600 a minute per client, 429); the cross-site check on unsafe `/api/` requests (`Sec-Fetch-Site` and the `Origin` allowlist) |
| `observability.py` | `configure_logging(json=)` (structlog over the standard library, with redaction), `configure_sentry(dsn, environment)`, `scrub()` |
| `errors.py` | `Problem` and its five kinds `Unauthorized`, `Forbidden`, `NotFound`, `Conflict`, `Invalid`; `refused()`, which turns a rule's `Refusal` into the matching one; the problem+json handlers, which send a problem's own headers (`Retry-After`); mapping of PostgreSQL error codes |
| `refusal.py` | `Refusal(kind, code, detail)` and `RefusalKind`: what a rule returns instead of raising; standard library only, so rules can import it |
| `live.py` | `publish(ctx, channel, payload)`, a `pg_notify` on `chat` or `chat_access` sent at commit, ids only, refused over 1 KB; `Hub`, one autocommit `LISTEN` connection per process on `TITLECRM_LISTEN_DATABASE_URL` (a direct connection, never through transaction pooling), which wakes each subscriber whose company and conversations match through a queue of 100 (a `presence` wake, which `attendance` sends on a punch and `orders` on a work start or stop, reaches only subscribers who share a conversation with that account, from the peers each subscriber loads with its conversations; a `member` wake reloads only the subscribers with member rows in that conversation, so a join or leave in Announcements reloads nobody else, and wakes that land during a reload run it once more) (an overflow becomes one `resync`), reconnects after 1, 2, 5, then 10 s with a `resync` to all, logs `pg_notification_queue_usage()` each minute and warns above half, and on shutdown closes every subscription with a `retry` of 1 to 5 s |
| `jobs.py` | the Procrastinate `app`; `task(name, queue=, attempts=)`, which registers a job function taking a `Work` (its company context and `read()`/`write()` transactions) and typed facts checked by Pydantic; `defer(ctx, name, queueing_lock=, **facts)`; the stalled-job retry |
| `schedules.py` | `dispatch_due(engine, now)` and the one-minute periodic task that runs it |
| `inbound.py` | `receive()`, `handled()` and the check for events unhandled after 10 minutes; `sign()` and `signed()`, the HMAC-SHA256 check of a generic signed webhook (timestamp and body, 5 minutes of tolerance, compared in constant time) |
| `money.py` | the named rounding rules (`Rounding`, `USD_CENTS`, `INR_RUPEE`, `INR_UP`, `INR_TEN`); standard library only, because rules import it |
| `schemas.py` | the shared wire types: `Money` (a fixed-point string), `Instant` (UTC with `Z`), `Day`, `MonthKey`, and `Text`, which every request text field uses (it refuses a NUL, which PostgreSQL cannot store); `core`'s only Pydantic file, which rules may not import |
| `dates.py` | `ZoneInfo` handling, date-only helpers, month keys, business-day arithmetic used by more than one module |
| `models.py` | the infrastructure tables: `tenant_counters`, `schedules`, `inbound_events`, `company_keysets` |
| `crypto.py` | `seal()`, `unseal()` and `fingerprint()` over each company's Tink keysets, opened with the master key |
| `orm.py` | `Base` with the constraint naming convention and type map (`str` is `text`, `datetime` is `timestamptz`, `Decimal` is `numeric(14,2)`); `Record` and `CompanyRecord` (UUIDv7 `id`, `tenant_id`, `created_at`, `updated_at`); `table_args()` and `company_table_args()`, which declare a table's access and audit; `Choice` and `one_of()` for enumerations; `APP_ROLE` |
| `counters.py` | `next_number(ctx, kind)` |
| `security.py` | `record(ctx, kind, account, detail)`, which writes the security log through `record_security_event()`; in `core` because `auth` and `permissions` both write it and foundation modules cannot import each other |
| `floors.py` | the three hard floors (`own_request`, `own_box`, `hard_block`), pure checks returning a `Refusal`; standard library and `core.refusal` only, so rules can import them |

### `infrastructure/`

One thin client per outside system. Each refuses to run while a database transaction is open
(section 7).

| File | Talks to |
| --- | --- |
| `http_client.py` | any HTTP API, through httpx2 with stamina retries and timeouts. The county link checker fetches addresses a company typed, so it follows redirects itself and, before every hop, resolves the host and refuses anything but `http`/`https` to globally routable addresses (no loopback, private, link-local, site-local, carrier-grade NAT or metadata ranges, and no IPv6 form that embeds a non-global IPv4 address: mapped, compatible, NAT64, 6to4 or Teredo). Each address gets 30 seconds in all, across redirects and retries, and the lookup 5; a body is read raw and decompressed only up to 64 KiB, so a compressed bomb is cut off; one address that cannot be fetched is recorded as broken and never stops the others; the per-host limit is taken before the global one, so one slow host cannot starve the rest; and the nightly job writes its results 200 at a time. The connection itself goes through a network backend that resolves and vets the host again and dials only the vetted address, keeping the real name for the `Host` header and for TLS SNI and certificate checks, so a DNS answer that changes after the first check (rebinding) never reaches a private address; the checker therefore ignores `HTTP(S)_PROXY`, and an egress proxy from BE-11 stays a second layer |
| `email.py` | Resend (send) through its REST endpoint with httpx2 and the idempotency key; in development and test only, a console backend that keeps the message in memory |
| `pwned.py` | Have I Been Pwned's padded range API (the only client a request calls directly: section 10) |
| `storage.py` | file storage behind one small interface: `put(key, data, content_type)`, `get(key)`, `delete(key)`, with keys from `key_for(tenant_id, *parts)`, so every key starts with its company's id. One driver so far, local disk under `TITLECRM_STORAGE_DIR` (written to a temporary name and renamed; a key is plain segments, never `..`, a leading dot, a backslash or an absolute path, and the resolved path must stay under the root; 25 MiB a file). The owner chooses the provider later: an S3, R2 or GCS driver is another class behind `driver()`, chosen by `TITLECRM_STORAGE_DRIVER`, and no caller changes. Staging and production refuse to start, and to store, on local disk unless `TITLECRM_STORAGE_ALLOW_LOCAL` is set |
| `ai.py` | Claude through the anthropic SDK: structured outputs, US inference, cached prompt |
| `pdf.py` | WeasyPrint in a child process with time and memory limits; pikepdf encryption |
| `pdf_reading.py` | pypdfium2 and Pillow in a child process: `read_file(data, content_type, filename)` turns a PDF (by type or a `.pdf` name, with `%PDF-` in its first 1 KiB) or a PNG, JPEG or TIFF (by its first bytes, whatever its type) into page images (1600 px and 160 px wide PNGs) and text lines with boxes as fractions of the rendered page (top-left origin, mapped through pdfium's page-to-device transform, so `/Rotate` and an offset CropBox are honoured); anything else is `not_a_document` without starting a child. The child is `python -I -m titlecrm.infrastructure.pdf_reading`, given the file on stdin and its limits on argv, and sets them itself (no core dumps, `RLIMIT_AS` from `TITLECRM_PDF_READ_MEMORY_MB`, 1024, and `RLIMIT_CPU` from `TITLECRM_PDF_READ_SECONDS`, 60), because `preexec_fn` is unsafe in the worker's threads; the parent kills it after the same seconds of wall clock. A malformed file, a decompression bomb or a renderer crash then costs one child, never the worker: any limit, crash or bad output reads as `unreadable`, and a password as `locked`. Pages past `TITLECRM_PDF_MAX_PAGES` (30) are counted, not rendered. Lines are pdfium's text rectangles joined when their vertical centres are within half a line height, top to bottom then left to right; a page with fewer than 20 non-space characters is scanned, and the file is `read`, `scanned` or `partly_scanned` from its pages |

### `modules/`

Twenty-three packages, one per business concept. Section 3 lists them.

### `tests/`

| Folder | Holds |
| --- | --- |
| `conftest.py` | the Postgres container, the template database, the app-role engine, `tenant`, `ctx`, `run_jobs`, the clock |
| `factories.py` | builders for rows, one per table that tests create |
| `architecture/` | the import rules, the module dependency list, the database-catalog checks, the job registry check |
| `migrations/` | upgrade from the previous release, data preservation, old and new code against the same schema, interrupted-migration restart |
| `golden/` | JSON cases exported from the TypeScript rules, one file per ported function |
| `<module>/` | `test_rules.py`, `test_service.py`, `test_router.py`, plus any `test_<topic>.py` the module needs |

Tests mirror the modules instead of being split into `unit/`, `integration/` and `api/`. A change
to leave then touches one test folder, the same way it touches one source folder. The kinds of
test that cut across modules are pytest markers (section 13).

## 3. Modules

### The list

Every table has exactly one owning module. Only the owner writes it; other modules reach it
through the owner's `__init__.py`.

| Module | Group | Owns | Built in |
| --- | --- | --- | --- |
| `tenants` | foundation | companies (workspaces), plans, seats, suspension, retention and scheduled deletion, company exports (`company_exports`), the owner console, usage functions | BE-12, BE-32, BE-37 |
| `auth` | foundation | accounts, identities, sessions, credentials (passwords, TOTP seeds, passkeys, recovery codes), login challenges, one-time tokens, admin second-factor reset requests, failure counters, device cookies, the security log | BE-08 |
| `permissions` | foundation | capabilities, roles, role and department membership, grants by role, department and person, the resolver views, permission-change events | BE-09 |
| `audit` | foundation | the audit trigger, the partitioned `audit_log`, the audit screen's reads | BE-09 |
| `company` | master data | company profile and settings (`staff_tz`, `client_tz`, date format), departments and QC pairing, statuses and stage names, holiday calendars | BE-12, BE-14 |
| `staff` | master data | staff records (department membership is `permissions`'s, written through a `permissions` export from BE-13), pay identity (PAN, UAN, ESIC number, bank account, IFSC, encrypted), CTC, joining date, tax regime | BE-13 |
| `clients` | master data | clients, contacts, products, effective-dated rate cards and tier surcharges | BE-14 |
| `counties` | master data | counties, links, link types, link checks and their schedule | BE-29 |
| `attendance` | business | sites, shifts, roster, punches, corrections, swaps, overtime claims, late marks, time rules | BE-25 |
| `leave` | business | leave types, policy, requests and decisions, the accrual ledger, comp-offs, absence patterns | BE-26 |
| `loans` | business | loans and advances, schedules, recoveries | BE-28 |
| `petty_cash` | business | boxes, the ledger, blind counts | BE-28 |
| `recruitment` | business | openings, candidates, the hiring pipeline | BE-28 |
| `payroll` | business | effective-dated statutory tables, salary structures, pay runs, payslip and run snapshots, statutory file data, full-and-final settlements | BE-27 |
| `sla` | business | SLA rules, client promise rules, stage budgets, clock settings and pause statuses; due dates and checkpoints | BE-14, BE-16 |
| `assignment` | business | assignment rules, levels, coverage and qualification; the placement engine | BE-17 |
| `orders` | business | orders, stages (assignee, `planned_on`, `checkpoint_at`), order events, notes, costs, documents, QC ratings and QC rules, commitment reports | BE-15, BE-18, BE-19 |
| `intake` | business | forwarding addresses (`intake_addresses`), received messages and their attachments (`intake_messages`, `intake_attachments`; the bytes are in file storage), learned names (`intake_aliases`), drafts (`intake_drafts`, with the evidence line of every field and the fields a person corrected) | BE-24 |
| `leads` | business | leads, contacts, notes | BE-23 |
| `invoices` | business | issued invoices and their lines (frozen), payments, credit notes | BE-22 |
| `chat` | business | conversations (direct, department room, group, Announcements, order thread), counters (`last_seq`), membership, each member's read pointer, mute, pin and hide, messages with their mentions, orders, revisions and reactions, the chat settings | team chat |
| `privacy` | business | retention settings and the nightly clean-up's run records, data requests (access, correction, erasure) | BE-36 |
| `notifications` | outbound | in-app notifications, preferences, outgoing email messages (frozen) | BE-31, frontend C10 |
| `integrations` | outbound | connections (Slack, QuickBooks, Zapier subscriptions, mailboxes), webhook endpoints, webhook deliveries (frozen) | BE-31 |
| `reports` | read-only | `report_exports` only (finished export files as bytea, kept 7 days, until object storage exists); the dashboard, alerts, badge counts and the report tables are read-only queries | BE-21, BE-30 |
| `search` | read-only | no table; `GET /api/search` asks each module's own search export and puts the answers together | BE-39 |

`sla` stays a module of its own rather than a file inside `orders`. It has its own tables, its own
settings screen and the largest calendar logic in the system (business hours, two holiday
calendars, two time zones, pauses), and `orders` is already the largest module. Moving it later is
cheap if that judgement proves wrong.

`reports` owns the dashboard and the alerts because both read across modules (orders, counties,
leads, staff), and only the read-only group (`reports`, `search`) is allowed to.

### The groups and who may import whom

The groups describe dependency direction, not folders: all twenty-four packages sit side by side
under `modules/`.

| From | May import |
| --- | --- |
| `infrastructure` | `core` |
| foundation | `core` |
| master data | foundation, `core` |
| business | master data, foundation, `core`, and the business modules it declares |
| outbound | any module's `__init__.py`, `infrastructure`, `core` |
| `reports`, `search` | any module's `models.py` and `__init__.py`, `core` |

Business modules declare their business dependencies in one place,
`tests/architecture/dependencies.py`, which also assigns every module its group, and a test
compares the declaration with the real import graph in both directions: an undeclared import fails, and so does a declared one nothing uses. The
starting declaration:

| Module | Uses |
| --- | --- |
| `attendance`, `loans`, `petty_cash`, `recruitment`, `sla`, `leads` | no business module |
| `leave` | `attendance` |
| `payroll` | `attendance`, `leave`, `loans` |
| `privacy` | `attendance`, `orders` |
| `assignment` | `attendance`, `leave`, `sla` |
| `orders` | `sla`, `assignment`, `attendance`, `leave` (the work desk reads who is on the clock and on leave) |
| `intake` | `orders` |
| `invoices` | `orders` |
| `chat` | `attendance` (who is checked in, for `@here` and presence), `leave` (who is on leave, for presence), `orders` (work marks, order cards, which orders the viewer sees, a message saved to notes, stage holders) |

Three placements look arbitrary and are not:

- Absence patterns live in `leave`, not `attendance`. They need leave and attendance both, and
  comp-off credit already makes `leave` read attendance; putting patterns in `attendance` would
  close a cycle.
- A loan's cap reads the monthly salary from `staff` (the CTC is a staff fact), not from
  `payroll`, because `payroll` reads `loans` for recoveries.
- `orders` owns the stage rows and writes the assignee; `assignment` is the planner and its
  settings. `orders` passes the current load into the planner, so `assignment` never reads
  `orders` and the pair has no cycle. The TypeScript had exactly this cycle (engine ↔ orders).

Why declared edges and not a numbered order of all packages: an order of twenty-four packages
makes every new package a question of where to insert it, and moving one changes the validity of
the others. Why not "any business module may import any other": that is acyclic but lets the
modules grow into a mesh nobody chose. Declared edges are local, reviewed when they change, and
checked.

### Files inside a module

A module has only the files it needs. No file is required.

| File | Holds | Rules |
| --- | --- | --- |
| `__init__.py` | the functions other modules may call | re-exports only; every exported name has a caller outside the module |
| `router.py` | HTTP endpoints | parses input, calls one service or query function, returns a schema; no SQL, no rules |
| `schemas.py` | Pydantic request and response models | the only place Pydantic appears (with `core/schemas.py`, whose types it uses for money and time); names end in `Create`, `Update`, `Out`, `Preview`, `Filter` |
| `models.py` | SQLAlchemy tables | relationships only to this module's tables, always `lazy="raise"` |
| `service.py` | commands: permission, load, rules, write, queue | never commits; never calls an outside system |
| `queries.py` | reads, including the visibility filter (`visible_orders(ctx)`) | returns rows or schemas; writes nothing; a public function starts with `ctx.require()`, as in `service.py` |
| `rules.py` | pure logic and its frozen input and output dataclasses | standard library, `core.money`, `core.dates`, `core.refusal`, `core.floors` and `core.words` only; becomes a `rules/` folder past about 400 lines |
| `jobs.py` | background jobs | the only file in a business module that may use `infrastructure` |
| `dependencies.py` | FastAPI dependencies such as `order_or_404` | |
| `templates/` | Jinja templates for PDFs and email | |

A typical module with screens has `router.py`, `schemas.py`, `models.py` and `service.py`.
`reports` has `router.py`, `schemas.py` and `queries.py`. `integrations` is mostly `jobs.py`.
There is no `utils.py`, `helpers.py`, `constants.py` or per-module `exceptions.py`: a helper
belongs to the file that uses it or to `core`, and errors are the five in `core/errors.py`,
each carrying a code (section 11).

### What `__init__.py` exports

```python
from titlecrm.modules.staff.service import create_staff, deactivate_staff
from titlecrm.modules.staff.queries import staff_for_placement, monthly_ctc
```

An exported function takes the caller's `RequestContext` and returns ids, plain values or frozen
dataclasses. It never returns an ORM object: an ORM object crossing a boundary carries lazy-load
and session state with it, and lets the caller write another module's table without its owner
knowing.

Exported functions do not check the actor's capabilities. The caller's command already checked its
own. A Lead approving leave has `assign` for leave but not for placement; when the approval
triggers re-placement, re-placement must not refuse. The check belongs where the actor's intent
is: the command the route called.

### When one module needs another

| The other module is | Do this | Example |
| --- | --- | --- |
| allowed by the table above, and both changes must succeed or fail together | call its exported function in the same transaction | a recruit marked Joined calls `staff.create_staff`; a won lead calls `clients.create_client`; confirming a draft calls `orders.create_order`; approving a pay run calls `loans.record_recoveries` |
| not allowed (it would import upward or sideways without a declared edge) | queue a job by name through `core.jobs` | approving or cancelling leave queues `orders.replace_unavailable_staff` |
| outbound | queue a job by name | finishing a stage queues `notifications.stage_finished` |
| able to answer by reading at the time it is asked | compute it, write nothing | "delivered, not yet invoiced" is a query, not an invoice row created on delivery |

A job is queued in the same transaction as the change that caused it (section 7), so the change
and the job commit or roll back together. Calling upward through a job costs a few seconds of
delay and nothing in correctness.

There is no in-process event bus. An event bus hides who runs after a change, runs handlers inside
the command's transaction where their failures fail the command, and adds nothing the two paths
above do not already give. Kraken, Polar and PostHog, at far larger scale, do not use one either.

### The cross-module flows, decided

| Flow | Mechanism |
| --- | --- |
| Leave approved, cancelled or changed | `leave` queues `orders.replace_unavailable_staff(staff_id, from, to)`; the job re-checks availability, so it is safe to run twice or after a cancellation |
| Staff deactivated or removed | `staff` queues `orders.replace_unavailable_staff`, plus the clean-up jobs BE-13 specifies for future leave, open loans and assignment levels; the leave one is `leave.cancel_after_leaving(staff_id)`, which reads the person's last day when it runs (nothing once they are reactivated, and the latest day if the leaving was recorded again before it ran), cancels waiting and approved requests that start after it, re-sequences unpaid days, queues re-placement and declines waiting comp-off claims, and is safe to run twice |
| A person taken out of a department | `staff` queues `orders.replace_unavailable_staff(staff_id)` (queueing lock per person) when a change leaves someone with an account out of a department they were in; department membership is a hard block, so the job moves their placed stages in that department and keeps the rest |
| Level, coverage or assignment rule changed | `assignment` queues `orders.replace_unavailable_staff` for the stages the change affects |
| Order delivered | nothing is written; `invoices` finds delivered, uninvoiced orders by query |
| Invoice issued | `invoices` locks, takes the next number, writes the frozen invoice and its lines (unique per order) |
| Lead won | `leads` calls `clients.create_client` in the same transaction; the client stores the lead id under a unique constraint, and starts with the main contact's email and phone and, when the actor holds `pricing`, the lead's expected value as its deal value |
| Recruit joined | `recruitment` calls `staff.create_staff` in the same transaction; the staff record stores the candidate id under a unique constraint |
| Leave over balance | `payroll` reads unpaid leave from `leave` when it computes a run; the attendance month reads the same per-day allocation through `GET /api/leave/days`, because `attendance` cannot import `leave` |
| Reimbursement claim approved | nothing is written to a run: `payroll` reads the month's approved claims as reimbursements when it computes the draft, and approval freezes them with the rest of the payslip; once the claimant's full and final is approved, a claim for its month, or for a later month whose run the person is not in, is refused (409 `payroll.claim_after_settlement`, declining still works), because the frozen settlement pays nothing more; someone brought back (no last day, or a later one) is in the later runs again, so their claims for those months are approved as usual. `ClaimOut.can_approve` says whether approval would pass this check, beside `can_decide` |
| Pay run approved | `payroll` writes the snapshots, calls `loans.record_recoveries`, and queues one `payroll.render_payslip` per payslip on the `pdf` queue; `record_recoveries` also stamps the month as `last_run_period` on every open loan of the run's people, paused ones included, so a loan's next instalment month and schedule skip a month approved while it was paused (`loans` cannot read `payroll`'s runs) |
| Chat message saved to an order's notes | `chat` checks the order is visible, then calls `orders.note_from_chat` in the same transaction, which checks that the actor works the order and writes the note and its event |
| Chat presence and order chips | `chat` reads `attendance.on_the_clock`, `attendance.next_shift`, `leave.pay_leave` and `orders.working_now`, and shows an order's number or card only for orders in `orders.visible_order_ids` (cards through `orders.order_cards`) |
| Draft order confirmed, or draft applied to an order | `intake` calls `orders.create_order`, or `orders.revise_order` for a revision, in the same transaction |

## 4. A request, start to finish

### The order things happen in

1. Middleware: request id, security headers, the cross-site request check (`Sec-Fetch-Site`
   same-origin or an allowed `Origin`, plus the header carrying an HMAC of the session id), the
   request-flood limit. The request id is the server's (`req_` and a UUIDv7), returned in
   `X-Request-ID` on every response, errors included; an id the client sends is ignored, because the
   audit log records it.
2. The session dependency validates the cookie in its own short transaction and touches the session
   at most once a minute. A request marked as a poll never touches it, so polling does not keep an
   idle session alive.
3. The context dependency builds `RequestContext`: scope, tenant, actor, the resolved capability
   set, `now` (read once, so every rule in the request sees the same instant) and the request id.
4. The `Command` or `Query` dependency (`Depends(..., scope="function")`) opens the tenant
   transaction, read-only for `Query`.
   Its exit commits before FastAPI sends the response. Without `scope="function"` FastAPI runs the
   exit after the response is sent, and a failed commit would follow a 200.
5. The route calls one service function or one query function and returns its result.

### A command

```python
async def finish_stage(
    ctx: RequestContext,
    order_id: UUID,
    stage: Stage,
    expected_status: Status,
    reason: str | None = None,
) -> OrderOut:
    ctx.require("orders.work")
    await ctx.set_command("orders.finish_stage", reason)
    order = await lock_order(ctx, order_id)
    state = await load_order_state(ctx, order)
    change = rules.finish_stage(state, stage, expected_status, ctx.now)
    await apply_change(ctx, order, change)
    await jobs.defer(
        ctx,
        "notifications.stage_finished",
        order_id=order_id,
        stage=stage,
        actor_id=ctx.user_id,
        at=ctx.now,
    )
    return OrderOut.from_state(change.state)
```

In words:

1. `require` checks the capability and raises `Forbidden` naming it.
2. `set_command` records the command name and the user's reason in the transaction, where the
   audit trigger reads them (section 6).
3. `lock_order` selects the row `FOR NO KEY UPDATE`. A row the actor cannot see is `NotFound`,
   never `Forbidden`, so the response does not reveal that it exists.
4. `load_order_state` turns ORM rows into a frozen dataclass. The rule never sees an ORM object,
   so it cannot trigger a query, and its golden tests need no database.
5. The rule returns a change or a `Refusal(kind, code, detail)`. The service raises
   `refused(refusal)`, the matching error from `core/errors.py`. `expected_status` is how the rule notices that someone else moved the order first: the
   client sends the state it saw, and a mismatch is a `Conflict`.
6. `apply_change` writes the rows and the order's event row.
7. `defer` inserts the job row in the same transaction.
8. The response schema is built before the commit. After the commit a lazy load would run in a
   new transaction with no tenant set.

### Transactions

- One session per request or job. One transaction per command.
- Services call `flush()` when they need database-generated values; they never call `commit()`.
- Reads also run in a transaction, because the tenant setting lives only as long as one. A read
  endpoint uses a read-only transaction.
- A long export does not hold a transaction while it streams. It runs as a job that writes a file
  to storage, and the user downloads the file. A person holds at most five queued report exports;
  one counts while its job is still waiting or running (`core.jobs.in_flight`), however old.
- The session check (step 2) and the security log use their own short transactions, because their
  writes must survive the command's rollback: a failed login still counts. For the same reason
  password sign-in claims its failure counters, and step-up and unlock claim their session's
  counter, in transactions of their own before the answer is checked, and never take `Command`.

### Previews

The browser never computes a business rule. A preview endpoint (new-order due date and price,
payroll settings, leave "days would remain", loan limits) calls the same plan function and the same
loader the command uses:

```python
async def preview_new_order(ctx, draft: OrderCreate) -> OrderPreview:
    ctx.require("orders.create")
    inputs = await load_new_order_inputs(ctx, draft)
    return OrderPreview.from_plan(rules.plan_new_order(inputs, ctx.now))

async def create_order(ctx, draft: OrderCreate) -> OrderOut:
    ctx.require("orders.create")
    await lock_assignment(ctx)
    inputs = await load_new_order_inputs(ctx, draft)
    plan = rules.plan_new_order(inputs, ctx.now)
    ...
```

A preview requires the same capability as its command, like every public service function
(section 10). A parity test per preview runs both on the same data and compares the results. The TypeScript
drifted exactly here: the preview checked availability at the current moment and the day run at
the order's received time.

A savepoint that runs the real command and rolls it back is used only for rules that live in SQL,
such as the permission-change impact preview. For Python rules it would take the assignment lock on
every keystroke, consume counter numbers, fire the audit trigger and require write permission.

## 5. The database

### Roles

| Role | Used by | Can |
| --- | --- | --- |
| owner | migrations, the release step | owns every table, function and policy |
| `titlecrm_app` | the API and the workers | the grants each table declares; owns nothing; `NOBYPASSRLS` |

The first migration creates `titlecrm_app` without `LOGIN` if it is missing, so the owner needs
`CREATEROLE`, and it must own the database, since `public` belongs to `pg_database_owner` from
PostgreSQL 15. The deployment (BE-11) gives the app role `LOGIN` and a password from the secret
store. Roles belong to the cluster, so no downgrade drops it. `provision_tenant()` is the first
allowlisted function: callable only in the platform scope, it inserts the company row.

There is no third role that bypasses row-level security. Reads across companies go through a short
list of `SECURITY DEFINER` functions (below), and a bypass role would make every query that used
it able to see every company.

The API refuses to start if its role owns a table or can bypass row-level security.

### Setting the company on every transaction

```python
@event.listens_for(Session, "after_begin")
def set_scope(session, transaction, connection):
    ctx = session.info["ctx"]
    connection.execute(
        text(
            "select set_config('app.scope', :scope, true),"
            " set_config('app.tenant_id', :tenant, true),"
            " set_config('app.user_id', :user, true),"
            " set_config('app.request_id', :request, true)"
        ),
        ctx.settings(),
    )
```

The listener refuses to run a tenant-scope transaction without a tenant. The setting is
transaction-local (`true`) and parameterised; nothing ever sets a session-level value, because a
pooled connection would carry it into the next request. `set_config` is used rather than
`SET LOCAL` because psycopg 3 sends parameters separately and `SET` cannot take one.

### Policies

Every table with a `tenant_id`:

```sql
alter table orders enable row level security;
create policy tenant_isolation on orders
  using (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid))
  with check (tenant_id = (select nullif(current_setting('app.tenant_id', true), '')::uuid));
```

- The policy is not `FORCE`d. The owner serves no request (the API refuses to start as a role that
  owns a table or bypasses the policies), and both of its jobs cross companies: migrations and
  their backfills, and the allowlisted `SECURITY DEFINER` functions below. `FORCE` would hide every
  row from both. What `FORCE` would still guard against, a view that runs with its owner's rights,
  is ruled out instead: every view is `security_invoker`, which the catalog tests check.
- `NULLIF(..., '')` because a transaction-local setting that has expired reads as `''`, not NULL,
  on a reused connection. Without it the cast fails only on pooled connections, which is the
  hardest kind of bug to reproduce; with it, a missing tenant matches no rows.
- The `(select ...)` wrapper makes PostgreSQL evaluate the setting once per query instead of once
  per row.
- `WITH CHECK` stops a write from moving a row into another company. A failing `USING` silently
  filters; a failing `WITH CHECK` raises.
- `migrations/helpers.py` has `enable_tenant_rls(table)`, which writes all of the above. No
  migration writes a policy by hand.

Two named exceptions add to that one policy. The first is the platform tables, whose policy
admits the platform scope alone. The second is chat: nine chat tables carry a second,
`RESTRICTIVE` policy, `chat_membership`, so a row is visible only inside a conversation the person
is in, written in migration 0081:

- The policy reads `conversation_id = ANY ((SELECT chat_my_conversations())::uuid[])`, a SQL
  `SECURITY DEFINER` function that Postgres runs once per statement. It returns the conversations
  with a current member row (`left_at IS NULL`), the company's Announcements, and conversations the
  person made that have no member rows yet, so the creator can add the first one. It returns
  nothing in a support session (`app.impersonator` set) or with no user, so neither support nor a
  company job (the export among them) reads a conversation.
- `app.chat_system = 'on'`, set only by `chat/jobs.py`, admits everything; only it makes rooms,
  Announcements and order threads, or changes a conversation's kind, pair, department or order
  (`chat_fixed()`, SQLSTATE `CHT01`; a direct member outside the pair is `CHT02`).
- `chat_member_state` also admits the person's own rows, so a read pointer left over from a
  conversation they left can exist. Lists and unread counts therefore start from the
  conversations (current membership), never from `chat_member_state` alone.
- It is not `FORCE`d, for the reasons above. `chat_conversations` and `chat_members` grant no
  DELETE (access `edit`): leaving sets `left_at`.
- A new conversation is inserted with a client-side id and no `RETURNING` (the creator is not yet
  a member when the row's check runs), then the creator's member row, then the others, then it is
  read back. `ON CONFLICT DO NOTHING` names no arbiter there, since naming one applies the select
  policy to the new row.
- Sync is by transaction watermark, not by clock. `chat_counters`, `chat_messages`,
  `chat_members` and `chat_member_state` carry `changed_xid xid8` (default
  `pg_current_xact_id()`), set again by every write another tab or person must see: a send, edit,
  removal or reaction (the message and its counter), a rename or membership change (the counter
  and the member row), a read, mute, pin or hide (the member's state row). The cursor is
  `pg_snapshot_xmin(pg_current_snapshot())` taken first in the reading transaction; the next sync
  returns rows with `changed_xid >= x`. A transaction still open at that moment has an id at or
  above `x`, so it is picked up later however long it ran, and app and database clocks never meet.
  The cursor is one number, whatever the number of conversations. A conversation the person has
  left is no longer visible to them, so leaving also stamps their own state row, which they can
  still read, and `gone` comes from those rows.

### Keys

- Primary keys are `id uuid`, generated in the service with Python 3.14's `uuid.uuid7()`
  (time-ordered, so inserts stay at the end of the index). Rules never generate ids.
- Every foreign key to a company's table is composite: `(tenant_id, x_id)` referencing
  `(tenant_id, id)`. Foreign-key checks bypass row-level security, so without the tenant in the
  key a row could reference another company's row.
- Every unique constraint on a company's table begins with `tenant_id`. A unique index is checked
  across all companies, so a constraint without the tenant would tell one company, through a
  violation, that a value exists in another.
- Global reference tables (capabilities, the statutory rate tables' shared rows, time zones) have
  no `tenant_id` and are read-only to the app role. `tests/architecture/` names them.
- SQLAlchemy's `MetaData(naming_convention=...)` names every constraint and index, so Alembic
  generates stable names.

### Three scopes

Every transaction has one scope, set by the `after_begin` listener:

| Scope | Used for | Reaches |
| --- | --- | --- |
| `tenant` | everything a company does | that company's rows through the policies |
| `platform` | the owner console | only the allowlisted functions, and the platform tables (`platform_*`, `job_failures`), whose policy admits this scope alone |
| `anonymous` | sign-in, invite and reset links, inbound webhooks | only the allowlisted functions |

The allowlisted functions are `SECURITY DEFINER`, set `search_path = pg_catalog, public, pg_temp`
(`pg_temp` last, so a temporary table cannot stand in for a real one; every function, the audit
trigger included, pins the same path), are not executable by `PUBLIC`, return
only what their caller needs, and are listed in `tests/architecture/`. A test reads every
`SECURITY DEFINER` function from `pg_proc` and fails on one that is not on the list. The expected
members: account lookup by email for sign-in, token lookup for invites and resets, tenant lookup by
inbound address for intake (`intake_tenant_by_address()`, anonymous scope only: the active address's
company and id, and nothing for a retired address or a suspended company), tenant lookup by endpoint secret for webhooks, the usage aggregates
and the suspend and plan changes for the owner console (`platform_tenants()`, `platform_change_plan()`, `platform_set_status()`, `platform_usage()`), provisioning a new company, and the
four that let the platform-scope jobs cross companies: `claim_due_schedules()`,
`advance_schedule()`, `count_unhandled_events()` and `extend_audit_partitions()`. Each refuses to
run outside the platform scope. `provision_tenant()` also runs `install_default_roles()`, a plain
function nobody may execute, which gives the new company its admin, lead and staff roles and the
default grants from `capabilities.default_roles`.
Sign-in adds `find_accounts()`, `session_by_token()`, `touch_session()`, `challenge_by_token()`
and `link_by_token()` (anonymous scope only) and `record_security_event()` (any scope).
Search adds `search_order_ids()`, `search_order_idents()` and `search_draft_lender_ids()` (company scope, ids only; Extensions below).
Support access adds `start_impersonation()` and `end_impersonation()` (company scope, section 10).
`session_by_token()` returns the session's ids, times and sign-in `method`, nothing about the
person. `link_by_token()` returns an invite, reset, email-change, recovery or second-factor-reset
link's company, account,
purpose, expiry, use, revocation and failures, with the account's status and invitation start, and
nothing about the person; it returns spent links too, because an expired invitation may still be
renewed. The failure counters, known
devices, step-up and unlock add none: each read or write runs in the company one of these functions
named, under row-level security.

### Extensions

`pg_trgm` is the one extension, installed by migration 0081 into its own schema, `extensions`, on
which the app role has `USAGE` only. It stays out of `public` so that `public` keeps only functions
that pin their `search_path`; it is therefore always named in full, the operator as
`OPERATOR(extensions.<%)` and the operator class as `extensions.gin_trgm_ops`. Search matches a
text in one of two forms, built once in `core/orm.py`: `spaced()`, the lower-cased text with
apostrophes dropped, every other run of characters that are not letters or digits made one space,
and one space in front (so `LIKE '% word%'` is "a word starts with"); and `stripped()`, the
lower-cased letters and digits alone, for order numbers, parcels and file numbers. `word_start()`,
`holds_bare()` and `close_to()` query through them, and the trigram GIN indexes are declared over
the same expressions (`words_index()`, `bare_index()`), so an index serves the query only while
both go through these helpers. `core/words.py` splits a text the same way in Python.
Search narrows candidates in SECURITY DEFINER functions that return only ids, because RLS blocks
trigram index use (non-leakproof operators); RLS and visible_orders recheck every id. They are
`search_order_ids()`, `search_order_idents()` and `search_draft_lender_ids()` (migration 0083), each
filtered on `app.tenant_id` and empty without it, and their bodies repeat the `spaced()` and
`stripped()` expressions, which `tests/architecture/test_search_functions.py` pins. The trigram indexes are not tenant-prefixed, so a function's run time depends faintly on
how often a word occurs in other companies' data; this is accepted as a coarse timing signal, and the
fix if it is ever needed is `(tenant_id, expr)` indexes through `btree_gin`.

### What is stored and what is computed

Store facts, identifiers from outside systems, decisions, and any value that must not change when a
rule changes later. Compute values that exist only for display.

Stored:

- source facts: an order as received, a punch, a leave request, a payment;
- outside identifiers: Resend message ids, QuickBooks ids, Claude request ids;
- decisions and when they were made: status changes and their times, approvals, ratings;
- values a later rule change must not rewrite: an order's `fee` and its price build-up (what the
  preview showed at creation), the rates, taxes and settings used by a closed pay run or an issued
  invoice;
- values the badge counts and lists filter on, written in the same transaction as the change that
  moves them: `orders.due_at`, `order_stages.checkpoint_at`, `order_stages.planned_on`.

Computed at read time: invoice status (paid, overdue, part-paid, open), staleness of a lead, a
leave balance, "at risk", "delivered 3h late", every percentage and total on a report.

### Where a day was worked, and leave days per month

- A punch is append-only, so where a day was worked (`office` or `home`) is a row in
  `attendance_work_places`, one per person and work day. The first punch of a day writes it and
  never overwrites a choice already made that day; `POST /api/attendance/location` changes it on
  the person's current work day only. A day with no punches reads `location: null` whatever the row
  says. After the day, the change is a punch correction that carries `location` (any kind; with no
  claimed times it changes only the location, and needs the day to have punches). A response enum
  never grows (section 11), which is why the correction carries a field and not a new kind.
- Leave days per month is `leave_policy.days_per_month` (steps of 0.5, default 1) with a per-person
  override. Every change is also written to `leave_rate_changes` as a figure that applies from the
  month it was made, so earlier months keep what they earned; the first company change writes the
  old figure as the starting row. The leave type flagged `earns_monthly_days` (a partial unique
  index allows one live per company) earns the figure of each month while its accrual is `monthly`;
  its `days_per_year` is kept at the company figure times 12 whenever the policy changes and cannot
  be edited directly. Installing the defaults adds only Casual leave, not encashable (decision 95 of
  21 Nov 2026), flagged only when no other live kind is (otherwise it is a plain monthly kind with
  the company figure times 12 as its quota);
  the flag is not set through the API, and the flagged kind cannot be retired. Migration 0073 sets
  each existing company's figure from its Paid type, rounded to the nearest half day a month (18 a
  year is exactly 1.5; a quota that is not a multiple of 6 moves to the nearest half step), and 0079
  flags each company's live monthly Paid type, else its monthly Casual one, sets its
  `days_per_year` to the company figure times 12, and makes every Casual type not encashable.
- Leave counts working days only (decision 93 of 20 Nov 2026). A person's days off in a span come
  from `attendance.working_days`, the rule `available_on` uses: a day counts when the roster gives
  the person a shift and it is not a staff holiday. A person with no roster at all (no weekly
  pattern and no roster entry on any date) falls back to the policy's `weekly_off_mask` and the
  staff holidays, so someone not yet rostered can still file. The choice is made per person, never
  per span, so every caller counts a request alike whatever range it reads. `leave.rules.off_days`
  turns either into the off set and `counted_days` keeps the rest; filing, the preview, approval
  (which re-counts and stores the days, so a roster changed since filing is honoured), the balance,
  `pay_leave` (payroll's unpaid days) and the absence patterns read it. The policy's
  `exclude_weekly_offs` and `exclude_holidays` stay in the contract so it does not break, always
  read `true` and are ignored on write; drop them with the next breaking change. Stored `days` of
  requests approved before the change keep their count; no migration recomputes them, because the
  default policy already left out Sundays and staff holidays and nothing is deployed. A known limit:
  the balance and encashment read the `days` stored at approval, while `pay_leave` and the
  attendance views re-count against today's roster, so a roster edit or swap after approval makes
  them differ; nothing re-counts an approved request yet.

### Frozen records

Issued invoices, approved pay runs and payslips are frozen. Each lives in a table the app role may
`INSERT` into and `SELECT` from, and nothing else; the grant is the enforcement, not a convention.
A row holds `{schema_version, inputs, outputs}` as JSONB beside plain columns for what screens
search and filter on (number, client or person, period, total). A correction is a new row: a
credit note, a supplementary payslip. The TypeScript lost exactly this property: a closed pay run
read today's overtime rate, so editing the rate rewrote months already paid.

### Workflow configuration

Three company tables in `company`, which owns `order_statuses`; `orders` and `assignment` read them through
`company/__init__.py` (`waiting_rules()`, `stage_access()`, both in pipeline order), and
`GET /api/workflow` (`orders.view`) returns them with the waiting statuses. The five stages stay fixed: each table that
names a stage carries the same five-value check as `order_stages`.

| Table | Columns | Rule |
| --- | --- | --- |
| `waiting_rules` | `status_id` (FK `order_statuses`), `stage`, `who` (`holder` \| `department`) | Unique (tenant, status, stage); no row means leads only |
| `stage_access` | `stage`, `department_id` (FK `departments`), `access` (`works` \| `sees`) | Unique (tenant, stage, department) |
| `workflow_settings` | `version` (the editor's optimistic lock), `scale_words` (the five QC words) | One row per company; exactly five words |

`order_statuses` gains `waiting_on` (`client` \| `county` \| `lead`, the form's default) and
`retired_at`; a status is retired, never deleted. Migration 0063 seeds every company, and
`install_workflow_defaults()` and `install_staff_defaults()` seed a new one: Search and Search QC
holders may set and lift the five waiting statuses, the other stages none; each department works
the stage with its code, and a QC department sees the stage it checks (`qc_of_department_id`); the
words are Critical, Non critical, MIS, Average, Good. The assignment pool for a stage is the members
of the departments that work it (`rules.Person.stages`); auto-placement, the stage's name and the
self-review pairs follow the same rows (a department that works S and sees T pairs S with T). Only
the department screens and the `pair_stage_access` trigger (migration 0067) read
`qc_of_department_id`: creating a department with a pairing, or changing its pairing, replaces that
department's `sees` rows with the stages the department it checks works, and bumps the version.
`POST /api/workflow/change` (`settings.workflow.manage`, command `workflow.change`) saves the whole
draft against `expected_version` (409 `workflow.version_changed`, nothing written) and replaces the
rules and access rows; `company/rules.py` refuses a dropped status, a cell on a status that is not
waiting, a stage no department works and repeated scale words, and an unknown department is 422.

An order keeps the stages it started with; only the rules follow the live settings
(`backend/decisions/configurable-workflow.md` W7). Today that is its five `order_stages` rows. When
stages become editable (phase 5, spec `2026-11-18-configurable-workflow-design.md` section 8),
`order_stages` takes a snapshot at creation of each stage's position, the stage it checks and its
share, and every rule about an order's path reads those rows, never the live stage list; a retired
stage stays on the orders that have it.

QC rates a stage with one `score` (1 to 5) on `order_ratings` and `order_rating_revisions`; a
score at or under `defect_threshold` is a defect. A rating sends `score` alone, stored in the three
criteria too, or the three criteria, whose least is the score. Migration 0064 gave every older
rating and revision the least of its three, so no defect flag or count moved; the criteria stay. A
defect needs the note saying what was wrong, with the field and the page (422
`quality.defect_needs_note`); a score above the line needs none.

An order on a waiting status has one open `order_waits` row (`status_code`, `from_status_code`,
`reason`, `waiting_on`, `started_at`, `set_by_id`; a partial unique index keeps one per order with
`ended_at` null). Entering a wait opens a row, switching to another closes it and opens the next,
leaving it (resume or cancel) closes it with `ended_by_id` and the move's note as `end_note`.
`from_status_code` (`WaitOut.from_status`) is the main status the wait resumes to, the order's
`resume_status_code`, also after a switch from one wait to another. `OrderOut.waiting` is the open
row; a move's `waiting_on` overrides the status's default, and `waiting_on` on a move to a main
status is 422 `orders.waiting_on_needs_wait`. A move that touches no wait (main to main) reads no
row. Opening and closing a row adds a `wait_started` or `wait_ended` event beside the `moved` one.
Migration 0065 opened a row for every order already waiting (`started_at` = `paused_at`, else
`updated_at`; `set_by_id` only when the account exists), before the table took its audit trigger.
A retired status is not offered and nobody enters it (409 `orders.status_retired`, leads
included); an order on one is lifted as usual.

The order page and list read what they show from the server (migration 0069):

- Activity. `order_events` also records `note_added` (`note_id`, `visibility`), `charge_recorded`
  (`cost_id`, `description`, `amount`, `kind`), `charge_removed` (migration 0070), `wait_started`
  and `wait_ended` (`wait_id`, `status`, `resume_status`, `waiting_on` or `started_at`).
  `OrderDetail.events` keeps the nine published kinds, because oasdiff counts a value added to a
  response enum as breaking; `OrderDetail.activity` is every event with the actor's name and
  `kind` as plain text, so a new kind is not a contract break. A `charge_recorded` entry carries
  `removed: true` once its charge is gone. Charges are added and removed under a `FOR UPDATE` lock
  on the order, and a draft holds its orders `FOR SHARE` before it reads their charges.
- Names. `actor_name`, `author_name`, `assignee_name`, `finished_by_name`, `placed_by_name`,
  `rated_name` and `rater_name` sit beside their account ids.
- Rows. `OrderOut` carries `holder_id` and `holder_name` (the holder of the stage that owns the
  status or the resume status), `holder_state` (the desk state, on the list and the page only),
  `sent_back` (the last main-to-main move went back a stage into the status the order is on or
  resumes to, so a wait and a resume keep it) and `charge_count`.
  `GET /api/orders` takes `waiting` (on a waiting status or not) and `mine`: `now` (I hold the
  stage that owns the status or resume status, unfinished), `later` (I hold an unfinished later
  stage) or `finished` (I finished a stage); `now` and `later` leave out Sent and Canceled, and
  `mine` without a signed-in person lists nothing.
- Viewer. `OrderDetail.viewer` (on `GET /orders/{id}`) lists the move targets `rules.move` and,
  without `orders.move`, `rules.own_move` allow, each with its kind and `needs_reason` (the status
  needs one, or the move goes back a stage) and `needs_rating` (`missing_ratings` refuses it
  without a rating, so the page sends `OrderMove.rating`; a target is left out when the viewer
  cannot rate); `may_start` (`rules.work_refusal` and `orders.work`),
  `may_note`, `may_rate` (`rules.rate` passes for a stage with a top score) and `may_add_charge`;
  `refusals` holds the sentence for each action that is off.
- Rate and pass. `OrderMove.rating` (`score`, `note`) rates the stage the current QC stage checks
  in the move's transaction, under `quality.rate.own` and the rating rules, before the rating
  check; off a QC stage it is 422 `orders.nothing_to_rate`.
- Dashboard. `DashboardOut.waiting` counts the open waits on the orders the viewer sees and gives
  the oldest `started_at`.

### Counters

`next_number(ctx, kind)` takes the next value from one `tenant_counters` row with a single upsert
(`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`) and gives
each company its own gap-free sequence for order numbers and invoice numbers. PostgreSQL sequences
are shared across companies and leave gaps. The row lock serialises numbering within a company,
which at 90 orders a day costs nothing. A draft order gets its number when it is confirmed, not
when the email arrives.

### Invoice numbers

An invoice has no number while it is a draft. Issuing takes `next_number(ctx, INVOICE)` after locking
the invoice row, so a rolled-back issue hands its number out again and issued numbers have no gaps.
The number is `INV-<issue year>-<4 digits>`; the sequence does not restart each year. Credit notes
use their own counter, `CN-<4 digits>`. Payments and credit notes are checked against the balance
while the invoice row is locked, so two payments cannot overpay it.

### Billing figures

The to-bill list, the billing glance, ageing, the money summary and a client's statement are reads,
computed from the same invoice summaries the register uses, each day taken in the client's own zone.
An invoice is one day late on the day after `due_on`; the ageing buckets close on days 0, 30, 60 and
90 (`invoices/rules.py`, from `aging.ts`). The statement lists issued invoices as charges and payments
and credit notes as credits, in date order with a day's charges first, and its last running balance
is what the client owes. The to-bill list groups delivered, uninvoiced orders by client and delivery
month (one group for a client invoiced per order) and names the open draft that would turn a new
draft for that month into 409 `invoices.already_billed`. Marking an invoice sent stores `sent_at`,
`sent_to` (the client's billing email at that moment) and `sent_by_id`; they sit outside the frozen
columns and are refused for a draft and for a client with no billing email. They are written once:
`guard_issued_invoice` (migration 0057) refuses any change to the three once `sent_at` is set, as it
does for the frozen columns. Sending the email itself waits on BE-31. A draft's line copies its
order's product code and name (`product_code`, `product_name`, read through `clients.product_labels`)
beside the description, so an issued invoice keeps them when the product is renamed; lines written
before 0057 have none. The invoice detail's `by_product` merges the lines with the same product and
unit price into one (quantity, amount), in product-code order with lines of no product last, then
by unit price (`rules.group_lines`, from `linesOf` in `billing.ts`). Code order is the catalogue's
order on the server (`GET /api/products` lists it so): a product has no hand-set position, so the
demo's fixed `PRODUCTS` order, which `linesOf` follows, has nothing to read from (open decision
73). The billing glance also gives the client's `lifetime_orders`, every order not cancelled
(`orders.order_count`), and the dashboard's money adds
the company's to-bill, owed and overdue figures from `invoices.billing_glance` for a viewer who holds
`invoices.view` as well as `pricing`. A client is removed only when no row refers to it: the
row is locked `FOR UPDATE` first, so a second removal at the same moment answers 404, then the
delete runs in a savepoint and a foreign-key refusal answers 409 `clients.in_use`. A deal value
takes the same range as the lead's expected value it is copied from (`numeric(14,2)`, not
negative), so winning any lead the API accepted cannot fail on it.

### Money and time columns

- Money: `numeric(14,2)`, `Decimal` in Python, a fixed-point string on the wire (`"13945.90"`).
  Never a float anywhere.
- Moments: `timestamptz`, UTC on the wire with `Z`.
- Dates: `date`, `YYYY-MM-DD` on the wire. A date-only value is never converted to midnight UTC.
- Month keys: `YYYY-MM`.
- `created_at` and `updated_at` on every table, `created_by` where the author matters.
- `tests/architecture/` fails on a `timestamp without time zone` column. The prototype had 34.

### ORM conventions

- One `models.py` per module; `titlecrm/metadata.py` imports every one, so Alembic and the
  catalog tests see the whole metadata.
- Every table declares its access for the app role (`crud`, `edit` with no delete, `append` or
  `read`) and whether it is audited, through `table_args()` or `company_table_args()` in
  `core/orm.py`; a company table also gets its `(tenant_id, id)` key from
  `company_table_args()`. The migration writes the same thing with the helpers in
  `migrations/helpers.py`, and the catalog tests fail when the database and the declaration
  differ.
- Enumerations are `text` with a `CHECK` (`Choice` and `one_of()`), never a native enum or a
  `varchar(n)`, so adding a value is one expand step.
- Relationships only between a module's own tables, always `lazy="raise"`; load them with
  `selectinload`. Across modules, write the query.
- Lists and loaders order by a stable key (`ORDER BY created_at, id`). The assignment engine's
  tie-break depends on the order people are listed in, as the TypeScript's stable sort did.
- JSONB only for custom fields, provider payloads and frozen snapshots.
- `deleted_at` only where recovering a deleted row is a requirement. Staff leave with `left_on`,
  not a delete.
- Partial indexes on the rows screens actually filter: open orders, pending requests, unhandled
  inbound events.

### Personal data

PAN, Aadhaar, bank account numbers and TOTP seeds are encrypted per company. Each company has two
Tink keysets in `company_keysets`, an AES-256-GCM one and a RAW HMAC-SHA-256 one, stored only
encrypted under the master key with `"titlecrm/company-keyset/v1:<company>:<purpose>"` as associated
data. A keyset is read first; a missing one is created in its own committed transaction, so a
rolled-back or read-only caller never holds a key the database lacks. The app role may insert and
read keysets, never change or delete them. Opened keysets are cached per process for five minutes;
`crypto.forget(company)` drops them at offboarding. The master key is one AEAD behind
`crypto.master()`: a local keyset from `TITLECRM_MASTER_KEYSET` until BE-11 binds the host's key
service; staging and production refuse to start without it. `seal(ctx, value, table, column, row)`
binds the ciphertext to `"<table>.<column>:<row id>"`, so a ciphertext copied to another row or
column does not open. A searchable field has a second column holding `fingerprint(ctx, value,
field)`, a MAC of the field name and the value after NFKC, trimming and case folding; callers
canonicalise formats first (digits only for Aadhaar and account numbers). The same value has
different fingerprints in different fields and different companies; rotating the MAC key means
re-fingerprinting. The audit trigger leaves `company_keysets.keyset` out and records only that it
changed. Revealing a value needs step-up re-authentication and writes a security-log row, both from
BE-08. Personal data never appears in job arguments, logs, Sentry events, error bodies
or URLs.

### Audit

Two layers, because they answer different questions.

- **What changed.** A generic PL/pgSQL trigger on every audited table writes the table, row id,
  operation and old and new values (encrypted columns excluded) to `audit_log`, with the actor,
  request id, command and reason read from the transaction's settings. `ctx.set_command()` is what
  puts the command and reason there. The trigger catches every write, including jobs and changes
  made in SQL during an incident. `audit_log` is partitioned by month; the app role may insert
  into it and read it (the audit screen), never update or delete. Sixteen months, from the one the
  database was created in, exist beside a default partition, so an audited write never fails for want of one. A change to an
  excluded column still writes a row: its value stays out, and its name goes in `redacted_changes`. BE-09's daily
  `audit.extend_partitions` job (03:17 UTC, `SET LOCAL lock_timeout = '5s'`) calls
  `extend_audit_partitions(12)`, which creates each missing month up to 12 ahead with `CREATE
  TABLE` then `ATTACH PARTITION` (a share-update-exclusive lock on the parent, so audited writes
  never queue behind it), skips a month whose rows already sit in the default partition, and
  returns how many rows the default partition holds; the job logs an error when that is not 0. The
  audit screen reads through two indexes on the parent, `(tenant_id, at, id)` for the newest-first
  page and `(tenant_id, table_name, row_id)` for one row's history; each new partition gets them on
  ATTACH. They were built on the parent without `CONCURRENTLY` (impossible on a partitioned table;
  0011 is excused from Squawk's rule for that alone) while `audit_log` held only test data. A column
  the trigger must not copy (a ciphertext) is named in `audit(table, exclude=...)`. So are money
  columns (`invoices`, `invoice_lines`, `payments`, `credit_notes`, `orders.fee` and
  `fee_breakdown`, `leads.expected_value`, `clients.deal_value`, `staff_pay_details.annual_ctc`), because `audit.view` does
  not imply `pricing`. History that has to be kept is a table of its own: `staff_ctc_history` is
  append-only and read only with `people.pay.view`.
- **DDL and role changes.** pgaudit, set up by BE-11 on the managed database:
  `shared_preload_libraries` includes `pgaudit`, `pgaudit.log = 'ddl, role'`,
  `pgaudit.log_relation = off`, output to the host's log sink. The test image cannot load it.
- **What happened, in business terms.** Each module keeps the history its screens show in its own
  event table: `order_events` (status changes, reassignments, product changes with the old and new
  values and the SLA they re-read), leave decisions with their reasons. These are written by the
  service in the same transaction and are part of the product, not a log.

The security log (`auth`) is separate again: sign-in attempts, step-up, reveals, permission changes,
impersonation. It is written in its own transaction and kept at least 13 months. Like `audit_log`,
the app role may insert into it and read it (the device list, the anomaly check), never update or
delete.

### Migrations

Changes that affect running code go through expand and contract:

1. add the new column or table, compatible with the running code;
2. deploy code that reads and writes both;
3. backfill;
4. switch reads and writes to the new shape;
5. drop the old shape in a later release.

Migrations run once per release as a separate step with the owner's credentials, before the new
code rolls out. The API's readiness check fails while the database is behind the revision the code
expects. A downgrade is written for simple reversible changes and not required for destructive
ones: fixing forward is safer than rolling back a production schema.

Revisions are numbered and hand-written (`uv run alembic revision --rev-id 0002 -m "..."`);
autogenerate output is a draft to read, not a migration. The test gate runs pytest-alembic (one
head, upgrade through every revision, up and down again, and the models matching the migrated
schema) and Squawk over the offline SQL of every revision. A revision that must break a Squawk
rule names the rule against its number in `EXCLUDED` in `tests/migrations/test_migrations.py`,
never in a comment inside its SQL. A constraint added `NOT VALID` to a table that holds rows is
validated by the next revision, so a failed validation leaves the version on the revision that
added it. Once a book holds real rows, an index on a busy table is created with
`postgresql_concurrently=True` inside `op.get_context().autocommit_block()` (the plain build of
0060, 0068 and 0077 blocks writes while it runs, which only an empty book allows). Each migration sets `lock_timeout` to 5 seconds and
`statement_timeout` to 60, so it fails fast rather than queueing the API behind it.

### Retention and data requests

`privacy` owns `retention_settings` (days to keep per kind, one row per company and kind, absent
meaning the default), `retention_runs` (append-only: what each nightly run removed) and
`data_requests`. Minimums live in `privacy.rules.POLICIES`: security events and audit log 397 days
(13 months, P7, also a table check), auth mail 30, login challenges 1, account links 7, notifications
30, inbound raw email 30. Notifications and inbound email are listed with `enforced: false`: BE-24
added the intake tables and their files, and the clean-up for them is still to be written.

`privacy.run_retention` runs per company from the `schedules` table at 02:30 Asia/Kolkata (every
company gets the row from `install_privacy_defaults`, called by `provision_tenant`). It deletes
oldest first in batches of 1000, each batch its own short transaction, at most 100 batches per kind,
and stops a kind early when a batch comes back short. The two logs are append-only for the app role,
so a `SECURITY DEFINER` function, `purge_logs(kind, before, limit)`, is the only way to remove their
rows; it runs only in a company's scope and only deletes that company's rows. The run writes a
`retention_runs` row (counts, batches, whether a ceiling cut it short) and a security event, so a
clean-up is visible in both places. A deleted audit row of `retention_runs` is not itself audited
(append-only, not an audited table).

A data request names a subject (account, staff member or both) and a filer. A person files about
themselves only; `privacy.requests.manage` files about anyone. An admin processes it: access builds a
JSON export through the owning modules' exports (`auth.export_account`, `staff.export_person`,
`attendance.export_person`, `orders.export_person`, `audit.export_activity`), each scoped to the one
person; sealed pay values appear only when the processor holds `people.pay.view` and has stepped up,
and that reveal writes a security event. Correction applies the named detail changes through
`staff.correct_person` and renames the account. Erasure is planned by `privacy.rules.plan_erasure`
and never applied while the person is employed. After they leave, contact details and the sign-in
account (credentials removed, email replaced, disabled) are anonymised, while the employment and pay
records are kept for 8 years after leaving (payroll and statutory duty) and anonymised after that;
every part kept is listed with its reason and end date in the request's `result`. A request that
anonymises nothing is stored as refused. Nobody processes an erasure or correction about
themselves. Every filing, processing and export writes a security event beside the audit trigger on
`data_requests`.

### Company export and offboarding

`tenants` owns `company_exports` (a finished ZIP as bytea, capped at 50 MB, kept 7 days, with its
SHA-256). `tenants.run_export` reads every table that has a `tenant_id`, plus the company's own
`tenants` row, under that company's row-level security, and writes one JSON file per table with
a manifest and a README. Columns that hold sealed pay values (`*_encrypted`, `*_lookup`), every
binary column, and password or code hashes are omitted and never decrypted; tables that hold only
sign-in secrets or the company's keys (`SKIPPED_TABLES`) are not exported. The requester alone can
read the file: a company admin (`company.export`, passkey-only, step-up) through `/api/company/exports`,
a platform operator through `/api/platform/tenants/{id}/exports`, whose rows are reached only
through `SECURITY DEFINER` functions and keyed on the platform account.

A suspension stamps `tenants.suspended_at`; `retention_days` (default 90, 30 to 3650) is the
contract period after it. Deletion is explicit: `deletion/mark` (passkey session, suspended past
retention), then `deletion/confirm` (passkey session, the company's slug typed, and a finished,
unexpired, downloaded export made after the suspension). `tenants.offboarding_sweep` (hourly)
only flags overdue companies as `due`. Confirming queues `tenants.delete_company`, which runs
`platform_erase_batch` in short transactions until nothing is left. That function refuses unless
both steps are on the row, the company is suspended past retention and is not the platform's own,
so no other path deletes a company. Deletion switches off the audit trigger and the frozen-record
guards for that company's rows only, while the function runs; the platform events record the mark,
the confirmation (with the export's hash) and the deletion, and the `tenants` DELETE audit row
stays.

## 6. Concurrency

### Locks, and the order they are taken in

| Case | Mechanism |
| --- | --- |
| Changing an order | `lock_order()`: `SELECT ... FOR NO KEY UPDATE` on the order, first thing in every order command |
| Moving an order through the pipeline | the client sends the state it expects to move from and the order's `lock_version`; a mismatch in either is a 409 |
| Placing or re-placing work | `lock_assignment(ctx)`: `pg_advisory_xact_lock` keyed on the company, taken before any other lock in the transaction |
| Settings saved as a whole (rate cards, salary structures, leave policy, SLA settings) | a `version` column; the client sends the version it loaded |
| Leave coverage in "block" mode | the department rows locked `FOR NO KEY UPDATE` (`staff.lock_departments`) and then the person's advisory lock while filing and approving, so two requests cannot both pass the minimum-cover check; approval counts approved leave only |
| Seat limit | the company's plan row locked while adding staff |
| Numbers | the `tenant_counters` row |

`FOR NO KEY UPDATE`, not `FOR UPDATE`: a plain `FOR UPDATE` on a parent row blocks every insert into
its child tables, because foreign-key checks take `KEY SHARE` locks. `NO KEY UPDATE` still
serialises the commands that matter.

The assignment lock is transaction-scoped, never session-scoped: a session-level advisory lock
survives a rollback and leaks into the next request that gets the pooled connection. It must be the
first lock in its transaction. `lock_assignment()` checks that the transaction has written or
locked nothing yet and raises if it has, and a trigger on `order_stages.assignee_id` refuses a
change made without the lock held. Taking it after an order lock would deadlock against a
placement run that holds it and then locks orders.

Why the `version` column is not the default for everything: on a row several people edit field by
field it raises conflicts between edits that do not collide, and under row-level security a
version mismatch looks the same as a row the user cannot see. State changes carry the expected
state instead; whole-object saves carry the version.

### Timeouts

Every transaction sets `lock_timeout` to 5 seconds and a `statement_timeout`. A lock timeout
(`55P03`) or a deadlock (`40P01`) becomes a 409 with `code: busy` that the client may retry. A
request never waits behind the nightly re-placement for longer than that.

### The races this design is tested against

- Two QC staff finish the same stage within 200 ms. The first commits; the second's
  `expected_status` no longer matches and gets 409. Without the expected state, the second click
  would finish the next stage.
- Leave is approved while the nightly re-placement runs. The re-placement job and the command
  queue behind the same company lock; whichever runs second sees the other's result.
- Two people in one department file leave at the same moment in "block" mode. The department lock
  makes one of them see the other's request.
- A reimbursement claim is decided while its month's run is approved. Deciding locks the claim and
  then the month's run row, which approval holds, so the claim is either on the frozen payslip or
  refused with 409 `payroll.claim_month_closed`. Two admins making the same month's run at once get
  one run and one 409 `payroll.run_exists` from the unique index.
- A leaver's claim is approved while their settlement is approved. Approving a claim locks the
  claim, the month's run, then the claimant's `payroll.settlement:<company>:<person>` advisory lock
  and their settlement row; approving a settlement takes the same advisory lock before its row and
  holds both while it recomputes. So either the claim is refused with 409
  `payroll.claim_after_settlement` or the settlement is refused as stale and drafted again with the
  claim in it, also when the claim was approved before any settlement row existed. Drafting takes no
  lock, because approval recomputes the draft.
- A settlement is approved or discarded while its month's run is approved. Approving or discarding
  a settlement locks that month's run row first, then the settlement advisory lock and its row (the
  order a claim decision uses), so the two never disagree about whether salary is paid in the run.
  Two drafts for one person at once get one draft and one 409 from the unique index.
- A day is claimed as both comp-off and overtime pay. Both claims take the person's
  `attendance:<company>:<person>` advisory lock; a comp-off is refused (claim or approval) once the
  day carries a live overtime claim, and a pay run leaves out overtime on a day already taken as an
  approved comp-off, because `attendance` cannot read `leave`.
- A person and the automatic job confirm one draft. Both go through `confirm_draft`: the assignment
  lock, then the draft row, which must still be open, so the second to commit rolls back with 409
  `intake.draft_closed` (a job that loses writes nothing) and the order made by the first stays alone. The
  automatic path checks for a like open order again right after the assignment lock, so two jobs
  for drafts with the same details make one order.

### The assignment engine

- `order_stages` holds the placement (`assignee_id`, `planned_on`, source, trace, override reason). A
  trigger refuses a change to either column unless `lock_assignment()` is held in the transaction, and
  `create_order`, a move that starts a stage, the manual place commands and the replace job take it first.
- `assignment` is the planner and owns rules, levels and settings. `load_world(ctx)` reads them, the
  roster (`staff.placement_roster`) and `leave.available_on` for the plan day, and returns a frozen
  `World`. `orders.placement` reads the stages and the per-person per-day load and calls the pure
  `assignment.rules`. `assignment` never reads `orders`, and does not use `sla`.
- Assignment is simple by the owner's decision of 12 Nov 2026 (migration 0058). A person works in
  one department: `staff_departments` is unique on the company and the person, and the staff edit,
  the hire and the import refuse a second one with 422 `staff.one_department`. The filters run in a
  fixed order: department, custom rules (oldest first), the product list for Search, availability,
  daily target, self-review; the pick is whoever has most room. A level is a name, a note, a
  product list (or every product) and its members, and it limits the Search stage only. There is no
  state or county coverage. A custom rule is `cover` (only these people may take it) or `block`
  (these people never take it; one that names nobody stops every match), conditioned on stage,
  client and product, and it needs at least one of the three. Custom rules have no order of their
  own, because every matching rule narrows the pool and the outcome does not depend on which runs
  first.
- Hard blocks (department membership, self-review in both directions) go through
  `core.floors.hard_block` and have no override path. Soft blocks (availability, daily target,
  product coverage, custom block and cover rules) answer 409 `assignment.soft_block` with
  the codes in `confirm`; the resend carries the codes and a reason, stored on the stage and in the event.
  The stage's `overridden` keys a custom rule as `assignment.rule_blocked:<rule name>`, so the replace job
  still re-places a stage that breaks a custom rule added later; an older bare code covers every custom rule.
- The verb carries the state the lead saw: `assign` expects the stage unplaced and answers 409
  `assignment.already_placed` when someone placed it first (two leads working one exceptions list),
  `reassign` and `unassign` expect it placed (409 `assignment.not_placed`). `assign`, `reassign`
  and `unassign` (an optional body) also take an optional `expected_assignee_id`, the holder the lead
  saw (an account id, as the stage shows it); a different holder answers 409
  `assignment.holder_changed`. The assignment lock
  serialises two leads reassigning one stage, so the second sees the first's holder and is refused
  rather than overwriting it. A client that leaves the field out keeps the last write. A Sent or
  Canceled order refuses every placement change, unassign included, with 409 `orders.locked`.
- Load is one definition: stages placed on a person for a staff-zone day on orders that are not
  cancelled, finished or not. The pick is the lowest load over target as an exact fraction, then roster
  order (`staff_members.created_at, id`), so it is deterministic. A target of 0 never takes work
  from the engine; when the target filter is off or lifted (a hand placement, Assign all) it ranks
  last.
- `visible_orders` (async) shows holders of `orders.view.all` or `orders.read_all` every order and everyone
  else the orders where they hold or finished a stage, plus those whose status or resume status is a
  main status of a stage their departments see (`stage_access`). Reports (`visible_order_ids`, async)
  count the same orders the lists show. `orders.read_all` ("See every order read-only", a switch at
  company scope, migration 0078, owner 20 Nov 2026) is what the Staff and QC templates hold instead of
  `orders.view` at company scope (migration 0061, 13 Nov, is undone for roles still on the template):
  `orders.view` is back at own scope, so an admin can take the switch from a role in Settings > Roles
  and the role falls back to its own orders and its departments' stages. The Team lead template holds
  it too, beside `orders.view` at department scope (migration 0082, owner 24 Nov 2026), so a lead
  searches every order whatever its department. Seeing grants no write.
  Every write checks the actor, never visibility: the stage's holder (`check_work`, `may_charge`,
  `own_move`, `not_holder`, `rules.rate`) or a lead capability (`orders.edit`, `orders.cancel`,
  `orders.reopen`, `orders.create`, `assign.manage`), and `tests/architecture/test_source.py` fails a
  public function in `orders/service.py`, `work.py` or `charges.py` that calls none of them.
  `tests/flows/test_orders_read_all.py` holds one case per order write route: a staff identity with
  only `orders.read_all` is refused (403, not 404), the assignee or a lead is allowed, and a test
  fails when a new write route has no case. A note or a charge is removed only by someone who still
  reaches the order the same way as adding one (`check_work`, `may_charge`) and, for staff, wrote
  it. The past-due badge (`orders.past_due_count`) counts, for someone who moves only their own
  stages (`orders.move` at own scope), only the orders they work. Views: `GET /orders/list` counts
  `all, open, late, due_soon, waiting, nobody, delivered` for `orders.view.all`; for `orders.read_all`
  without `orders.view.all` those plus the personal feeds `mine_now, to_check, coming, finished`;
  for everyone else the personal set `all, mine_now, to_check, waiting, coming, finished`. `waiting`
  is company-wide for anyone who sees every order; the personal waiting list is `view=waiting` with
  `with=me`. Neighbours, detail, ratings and activity follow the same visibility.
- One "waiting on a person" rule: every unfinished stage with no assignee on an order that is not Sent or
  Canceled is waiting, held orders included. The exceptions list shows each under the engine's cause,
  or under `unplaced` (naming the engine's pick) when someone could take it now, after an unassign, a
  reopen or an arrival when nobody was free. Groups and their rows run earliest due first, then by
  checkpoint, so a past-due order leads. `orders.waiting_count` is the same filter as one SQL count on
  the partial index `ix_order_stages_waiting`; `reports` serves it as the Assignment badge
  (`/api/badges` `exceptions`) and the dashboard's `unassigned`, each null for a viewer without
  `assign.view`, the capability of the list they stand for. A cancelled order leaves the list, the queues and the load at once.
- Assign all (decision U1) plans an order's remaining stages with `place_order` over
  `assignment.by_hand(world)`: automatic placement and the target filter are lifted, every other filter
  stays, and each pick becomes a holder before the next, so department and self-review hold across the
  plan. A pick goes past target when the person's load before it, counting earlier picks of the same
  plan, has reached their target; the command then answers 409 `assignment.soft_block` with
  `confirm: ["assignment.over_target"]` naming each person, load and target, and needs a reason, stored
  as the override only on those stages. Placements are `manual`, each with a `placed` event whose
  `source` is `assign_all`. The preview runs the same `placement.rest_of` without the lock.
- A reopen, or a move back to an earlier stage, takes the assignment lock and carries each reopened
  stage's `planned_on` forward to the plan day (`placement.carry`, the nightly carry), so its holder
  sees it in today's queue rather than after the next night.
- The replace job and the rule dry run (`POST /api/assignment/rules/preview`) share one planner,
  `placement.plan_replace`, over in-memory stage facts. The dry run builds the world with the draft rule
  in place (`assignment.draft_world`) and reports, strict and without writing, what a rerun would
  place, move, keep or clear. It checks the draft's client, product and people as saving the
  rule does (`assignment.loading.check_references`, `check_people`), so it refuses what the save
  refuses. The route sits on `orders`' assignment router because `assignment` never reads `orders`.
- A person off work on a day is away for one reason, in this order: a staff holiday, approved
  whole-day leave (`leave.on_leave`), or off the roster. Capacity shows it; the planner only needs
  "not available". `assignment.departments_without_cover` lists which of the departments it is given
  (`reports` passes every pipeline department, built-in or not) have nobody available today; `reports` raises the `thin_departments` alert ("{departments} has nobody
  available") for a pipeline department with nobody in it or nobody available today.
- A stage's checkpoint is the order's receipt plus the stage's cumulative share of the window
  (`sla.rules.stage_checkpoints`), a fact of the order and not of who holds the stage or the day
  it is planned, so placing, re-placing, carrying or reassigning a stage leaves `checkpoint_at` as
  it is; only a pause moves it.
- While an order sits in an exception status, the holder of the stage it will resume to is refused
  with 409 `orders.waiting_on_status`, which names the status and says a lead or an admin clears it.

## 7. Jobs

### Queueing

Jobs are Procrastinate rows. `core.jobs.defer()` inserts the row on the same database connection as
the business change, so the job and the change commit or roll back together: the job table is the
outbox. Polar, Saleor and PostHog dispatch after commit and can lose a job if the process dies in
between; this design cannot.

```python
await jobs.defer(ctx, "orders.replace_unavailable_staff",
                 staff_id=staff_id, from_date=start, to_date=end)
```

- The name must be a registered task; a test checks every name passed to `defer` in the codebase.
- Arguments are typed facts: `UUID`, `int`, `date`, `datetime` or a `StrEnum`. `defer` rejects
  anything else at runtime, which keeps personal data out of the job table. The facts are the
  ones true when the job was queued (`stage`, `actor_id`, `at`), so a job does not re-read a value
  that may have changed since.
- A job for a company carries `tenant_id` implicitly from `ctx`; the task wrapper opens the job's
  own tenant context with a `SystemActor` named after the job.
- `queueing_lock` (one pending job per key, for example one re-placement per person) raises inside
  the business transaction when a job is already pending. `defer` wraps it in a savepoint and
  treats that case as done.

### Running

A job that talks to an outside system runs in three steps:

```python
@task("intake.parse_message")
async def parse_message(work: Work, message_id: UUID) -> None:
    async with work.read() as ctx:
        message = await load_message(ctx, message_id)
    extraction = await ai.extract_order(message.raw_text, message.attachments)
    async with work.write() as ctx:
        await save_draft(ctx, message_id, extraction)
```

No transaction is open while Claude, Resend, the PDF renderer or a webhook endpoint is working:
a 30-second call inside a transaction holds a pooled connection and every lock the transaction
took. Every client in `infrastructure/` calls `outside_transaction("<system>")` first, which raises
whenever `transaction()` is open, in every environment: a request that fails loudly is better than
one that holds its locks for half a minute.

Procrastinate's tables live in their own `procrastinate` schema, created from the vendored
`migrations/sql/procrastinate_3_9_0.sql`, so a fresh database always gets the schema the code was
written for; upgrading Procrastinate means vendoring its migration SQL in a new revision. Every
Procrastinate function pins `search_path = pg_catalog, procrastinate, pg_temp`. `defer()` inserts
the job through the session's own psycopg connection inside a psycopg savepoint, so the job commits
or rolls back with the change, and a pending job under the same `queueing_lock` is a no-op rather
than an aborted transaction.

### Retries and failure

- `task(attempts=n)` means n tries in all: Procrastinate retries n - 1 times, backing off 5, 25,
  125 seconds and so on. After the last attempt the job is marked failed, which is the dead-letter
  state; every failure is logged with the job's name, id and attempt, the last one as "giving
  up" (Sentry picks it up with BE-06), and failed jobs appear on the owner console's jobs page.
- Every job is safe to run twice: it checks state before acting and relies on unique constraints
  (`loan_recoveries` unique per loan and period, one document row per payslip, one draft per
  message). Procrastinate delivers at least once.
- A job whose worker died mid-run is found by its missing heartbeat and retried by a periodic task.

### Queues and processes

| Process | Command | Runs |
| --- | --- | --- |
| API | `uvicorn titlecrm.main:app` | HTTP |
| default worker | `procrastinate --app=titlecrm.worker.app worker --queues=default` | email, webhooks, notifications, intake extraction, re-placement, schedules, link checks |
| PDF worker | `procrastinate --app=titlecrm.worker.app worker --queues=pdf --concurrency=1` | payslips, invoices, order reports; concurrency 1 per process, rendering in a child process |

The workers start through Procrastinate's CLI, which also serves `schema`, `healthchecks` and `defer`. A `python -m titlecrm.worker` entry point would load `worker.py` twice, as `__main__` and as `titlecrm.worker`, with two apps.

The PDF worker is separate because rendering is heavy on CPU and memory; a run of 28 payslips must
not delay a password-reset email. It is the same image and the same code.

### Scheduled work

Procrastinate's periodic tasks, which run from the workers without duplicating, handle schedules in
UTC: the stalled-job check, the security-log anomaly check (every minute), the dispatcher below,
the audit partition job.

Work that runs at a company's local time (the nightly re-placement, the daily link check, reminders)
comes from the `schedules` table: company, job, local time, days, time zone, `next_run_at`. A
periodic dispatcher runs every minute in the platform scope, takes due rows through
`claim_due_schedules()` (`FOR UPDATE SKIP LOCKED`), queues one job per company and advances
`next_run_at` through `advance_schedule()` to `next_occurrence()` from `core/dates.py`, in the same
transaction. A local time that falls in the skipped hour runs an hour later on the wall clock; one
in the repeated hour runs once, the first time. A schedule that names no registered job is logged
and still advanced. Each occurrence runs
exactly once; after downtime it catches up once rather than once per missed minute. Tests pin the
behaviour around 8 Mar and 1 Nov 2026, when New York changes clocks. One job per company means one
company's bad data cannot stop the others.

## 8. Inbound: webhooks and email intake

### Webhooks

Resend, Zapier and QuickBooks (and Titleflow, once it documents an API) call `/hooks/v1/<provider>`:

1. Verify the signature over the raw body (Standard Webhooks for Resend through Svix; each
   provider's own scheme otherwise) and the timestamp tolerance. Reject a body that is not
   `application/json` with 422.
2. In the anonymous scope, find the company through the allowlisted lookup (the recipient address
   for email, the endpoint secret for the others).
3. In that company's scope, insert into `inbound_events` (unique on company, provider and event
   id) with `ON CONFLICT DO NOTHING`, and queue the handling job only if the row was new.
4. Return 200 at once. Providers retry for up to a day; the insert makes every retry a no-op.

`core/inbound.receive()` does steps 3 and 4's database half; the handling job calls `handled()` in
the same transaction as its effect. A periodic check counts events still unhandled after 10 minutes
across companies, through `count_unhandled_events()`, and logs an error when there are any.

### Email intake

Decided on 12 Nov 2026: mail arrives through one forwarding address per company (connecting a Gmail
or Outlook mailbox comes later), the file storage provider is chosen later (section 2,
`infrastructure/storage.py`), and a person always confirms: a message becomes a draft, never an
order by itself. For a client an admin switches on, a clean draft becomes an order by itself
(`decisions/intake-automatic.md`, below).

**The address.** `intake_addresses` holds one active row per company (a partial unique index). The
local part is the company's slug, a hyphen and 12 random characters from a 31-letter alphabet
without look-alikes; the domain is `TITLECRM_INTAKE_DOMAIN`. Rotating retires the row
(`active = false`, `rotated_at`) and issues a new one, so the old address stops resolving at once.
The table's unique key is `(tenant_id, local_part)`, as every company table's must be; an address
is unique across companies by construction (a unique slug and about 59 random bits), and the lookup takes
the oldest active match.

**Receiving.** `intake.jobs.receive_message(engine, Envelope(recipient, raw, provider, event_id))`
is the one way in, whatever delivers the mail:

1. In the anonymous scope, `intake_tenant_by_address()` finds the company. An unknown, retired or
   suspended recipient writes a company-less `intake.rejected` security event (provider, event id,
   a hash of the recipient, the size) and ends there; the caller cannot tell it from success.
2. The raw MIME is parsed in a thread with the standard library's `email` package under the default
   policy with defects tolerated (`intake/parsing.py`): at most 10 MiB a message, 200 parts, 20
   attachments of 8 MiB each (the rest are dropped and counted), 200,000 characters of text.
   `text/plain` is preferred; HTML is reduced to text by a tag stripper that drops `script`,
   `style` and `head` and fetches nothing. An attached `message/rfc822` part is written into the
   text after the body, as a `---------- Forwarded message ---------` block with its `From`, `Date`,
   `Subject` and `To` lines and then its own text (its files are attachments of the message; the
   `.eml` part itself is not). An attachment's name loses its path, control characters
   and anything outside a short safe set, and is never part of a storage key.
3. With no transaction open, the raw message goes to `<tenant>/intake/<message id>/raw.eml` and each
   attachment to `.../attachment-<n>`.
4. In the company's scope, one transaction: `core/inbound.receive()` (a retried event id stops
   here), then the message row. A message whose Message-ID or SHA-256 already belongs to a live
   message is stored as `duplicate` with `duplicate_of_id`, no files and no draft; a partial unique
   index on `(tenant_id, rfc_message_id) WHERE status <> 'duplicate'` settles a race. A message over
   the size limit is stored as `failed` with its headers only. Files written for a message that
   was not accepted are deleted after the transaction; a crash between the write and the row leaves
   an unreferenced file, never a row without one.
5. The same transaction makes the row: `receiving.new_draft()` inserts the draft with the message
   (`ON CONFLICT DO NOTHING` on `(tenant_id, message_id, position)`, position 0), so every accepted mail is on the inbox
   at once as `needs_review`, `reading = 'reading'` when it has an attachment that could be a
   document (a PDF or PNG, JPEG or TIFF image, by type or name, or any `application/octet-stream`
   file, since the reader decides by the file's first bytes) and `done` otherwise. A mail stored as
   `failed` gets its draft too, with `problem` `too_large` or `unreadable` (a check on the column
   also allows `not_fetched`, unused yet), `reading = 'done'` and a `received failed` event; a
   person can still fill it in and create the order by hand, and Try again is refused for it.
6. `intake.extract(event)` reads the email into that draft and marks the event handled in one
   transaction; it does nothing for a message that is no longer `new` and creates no draft. A draft
   still `reading` gets `intake.read_documents(message)` queued; the draft's first values are the
   email's, through `reading.reread()`, which writes `read_email` before `checked`.

**History.** `intake_events` (migration 0085; append-only, not audited, company row-level security)
holds one row per step of a message: `step` (`received`, `read_email`, `read_files`,
`read_with_claude`, `checked`, `changed`, `order_created`, `retried`, `dismissed`, `reopened`,
`recovered`), `result` (`done`, `failed`, `skipped`), `detail` (JSON: counts, a reason, or
`{error: <exception class>}`, never a message) and `actor_id` (a person's step; none for a job's).
`intake.history.note()` writes one inside the transaction that does the work and `history()` reads
them in order; the draft detail and the order's documents return them as `history`. A Claude
reading is `skipped` with a reason (`no key`, `closed`, `nothing to send`), `failed` with the error
class or `no answer`, or `done` with the field count; the job runs without a key and sends
nothing.

**Sorting and splitting a mail** (migration 0091). A mail can hold no order, one or several, so a
draft has a `position` (0 for the draft made with the message; the unique key is `(tenant_id,
message_id, position)`) and a `kind`: `new_order`, `change`, `cancel`, `question` or `not_order`.
Claude sets the kind; without its answer the rules' rule applies (`new_order` when the mail has a
form or a property address, else `question`). Only a `new_order` can be `ready`; any other kind is
`needs_review`, and a change or a cancel is linked to the client's open order through
`duplicate_of_order_id` (same client and file number or address), so a person sees the order it
concerns. With no matched client there is no link. Claude answers a `ClaudeMail` (`kind` and
`orders`, one `ClaudeReading` each); `reading.record_claude()` keeps the first `MAX_ORDERS` (20)
and writes the full count on the `read_with_claude` event (`orders`, `kind`), makes positions
1..n, and rereads each draft from its own order; once a mail is split, the rules' own values
for the mail are dropped (only the client stays) because they cannot tell the orders apart. A second reading of the same mail
(Try again, files re-read) keeps the draft at each position and a person's corrections; when it
finds fewer orders, only the extra drafts that are still open are dismissed by the system with
the reason "A new reading of this mail found fewer orders." (a person can reopen one), and a
created draft is never touched. When a lower position is already closed (created, or dismissed
by a person), the extras are left open for a person, because the count cannot tell which order
went. A later reading that finds those orders again brings back the drafts the system dismissed
(a `reopened` event "Found again on a new reading of this mail."). Drafts of a split mail are
identified by position, so a re-reading that lists the orders in a different sequence can mix
corrected fields between drafts; the person checks each draft. Orders of one mail are not
duplicates of each other: an open order created from another draft of the same message counts as
alike only when the address matches, not on the file number alone. Locks are taken in one order,
the message row first and then its drafts, by a person's action and by every job that updates all
the drafts of a mail. What a draft shares with its mail: `reading` (written for every
draft of the message), `problem` (only on a failed mail, which is never split) and the mail-level
events (`received`, `read_email`, `read_files`, `read_with_claude`, `retried`, `recovered`), which
carry no `draft_id` and show on every draft. What it keeps for itself: `checked` (written for each
draft, even when two verdicts are equal) and a person's `changed`, `order_created`, `dismissed`
and `reopened`. The message is `dismissed` only when every one of its drafts is, and any draft
brought back sets it `drafted`. The sweep still looks for a message with no draft at all
(`no_draft`); a split mail always has its position 0, so it is left alone.

**A job's last failure.** `core.jobs.task(..., on_give_up=)` runs its handler in its own
transaction after the final attempt is recorded in `job_failures`. The three intake jobs' handler
(`jobs.gave_up`) sets the draft's `reading` to `done` and writes `<step> failed` with the error
class, so a person sees the failure and can try again; a handler that raises is logged and never
changes the job's own failure.

**The sweep.** `intake.sweep` (every 5 minutes, `jobs.repair()`) asks `intake_stale_messages()`
(migration 0086, platform scope, a definer function) for two kinds of row. A message created more
than 10 minutes ago that is `new` or `failed` and has no draft gets its draft through `new_draft()`
(so it never doubles a row), the email read, `DRAFTED` and, with documents, a queued reading, and a
`recovered` event. A draft whose own `updated_at` is more than 10 minutes old, still `reading`, with
no `intake.read_documents` or `intake.read_with_claude` job `todo` or `doing`, gets `reading =
'done'` and `read_files failed {error: "stopped"}`; a draft whose message is still `new` is left
alone, since `intake.extract` has not run yet. Each row is its own transaction, and one failing is
logged and skipped.

**Trying again.** `POST /api/intake/drafts/{id}/retry` (`intake.manage`) queues what is actually
missing: `intake.read_documents` when some attachment still has `read_state IS NULL`, otherwise
`intake.read_with_claude`, under the queueing locks `intake.read:<message>` and
`intake.claude:<message>` (so a second press queues nothing). It also re-reads the email when no
`read_email` event is done, sets `reading = 'reading'` and writes `retried`. When
`intake.read_documents` finds nothing left to read it still ends like `record_pages()`: it queues
Claude when a form or a scanned file is wanted, else sets `reading = 'done'`, so no path leaves
`reading` stuck. A closed draft is 409 `intake.draft_closed`; a mail with a `problem` is 409
`intake.cannot_retry`.

**Reading the files.** `intake.read_documents` runs on the `pdf` queue (3 attempts, one job per
message through the queueing lock `intake.read:<message id>`). It loads the message's attachments
not yet read (`read_state IS NULL`), then, with no transaction open, gets each file, reads it with
`infrastructure/pdf_reading.read_file()` in the limited child process, and stores each kept page as
`<tenant>/intake/<message id>/pages/<attachment position>-<page n>.png` and
`...-<page n>-thumb.png`. One transaction (`reading.record_pages()`) then inserts one
`intake_pages` row per page (size, `scanned`, the image and thumbnail keys, `lines` as
`[{"t": text, "b": [x0, y0, x1, y1]}]` in fractions of the page with a top-left origin;
`ON CONFLICT DO NOTHING` on the attachment and page number), sets each attachment's `read_state`
(`read`, `scanned`, `partly_scanned`, `unreadable`, `locked`, `not_a_document`), `page_count` and
`pages_kept`, reads an open draft again with `reread()`, and sets the draft's `reading` to `done`
unless it queues the Claude reading below. A bad file is a state on its attachment, never a failed
job; when the job does fail, the images it wrote are deleted, and a retry skips the attachments
already recorded. A job that gave up leaves its files unread (`read_state` NULL) and sets its
draft's `reading` to `done` (above); "still reading" is still worked out where it is read, since a
draft can be `reading` while its job waits or runs: `loading.still_reading()` holds when `reading`
is `reading` and a `todo` or `doing` `intake.read_documents` or `intake.read_with_claude` job for
the message exists (`core.jobs.in_flight`). The stored status leaves reading out, and a `ready`
draft that is still reading is shown and filtered as `needs_review` (`loading.shown_status()`), and
the draft's `reading` field says `reading` only while
`still_reading()` holds. `intake_pages` is append-only and not audited (`enable_tenant_rls()` and
`grant_app()`); its rows go with their attachment. The draft's `applied` is not filled yet.

**Extraction** (`intake/rules/`) is deterministic; a Claude reading, when configured, is merged
over it (below).
`rules.read_source()` reads one source at a time, line by line: the email (the subject, then the
innermost forwarded body, then the notes of those who forwarded it, outermost last, never a
forward block's own header lines; blank lines dropped; a run ends at its first quoted reply, `>` or
`On ... wrote:`, but a forward marker never ends it) and each read attachment (every page's lines in
order). Each line keeps its place (`Where`: the document, the 1-based page and the line's box for a
file, the body line's 0-based index for the email), so every value found keeps its place and the
exact line it was read from (an email line's index is its line in the stored text, whatever order
the lines are read in). `rules.forwards()` finds the forward blocks: a marker line (`---------- Forwarded
message ---------`, `-----Original Message-----`, a line of ten or more underscores, `Begin forwarded
message:`) followed by header lines (`From`, `Date` or `Sent`, `Subject`, `To`, `Cc`, a long one
wrapped onto the next line) with a `From` that holds an address; a marker without such headers is
prose, not a block. A block's headers must end within 12 lines (`MAX_HEADERS`) and end at the first blank line or the first line that is neither a header nor the fold of one, so reading is linear and a block never swallows the body after it; the chain is computed once per `rules.Mail` and reused. A header run with no marker, after a blank line, that starts with a `From` holding an address and has `Sent` or `Date` and `Subject` within the cap (Outlook plain text, also `*From:*`) is a block too. When the subject starts with `RE:`, `AW:` or `SV:`, only the Gmail `---------- Forwarded message ---------` marker makes a forward; the other markers and an unmarked header run are quotes, cut like `>` and never in the sender chain. `rules.senders()` gives the sender of each block, innermost first, then the
mail's own sender. Labels are found anywhere in a line, so a form row that holds two
pairs ("Borrower Name John Smith Seller Name Mary Jones", as pdfium merges columns on one
baseline) gives both; a value runs to the next label. In the email a label needs a colon; on a
form it may stand without one at the start of a line, or mid-line when it starts with a capital,
has text on both sides and is a party, lender, parcel or legal-description label (bare "Owner"
never, so "Two Owner Search" stays a product), or `State` before a state code or `Zip` before five
digits. City, county, property and address words never split a line mid-way, so "First State
Bank" and "Carson City Holdings LLC" stay whole. On a form line with tick boxes (☒ ☑ ✓ ✔ `[X]`
`(X)` against ☐ `[ ]` `( )`, or a bare `X` among them), the tier and the product are read only
from the text after a ticked box (before it, when the line ends in a box, as in "Rush [X] Standard
[ ]"), and from nothing when none is ticked.
"(left blank)", "left blank", "n/a" and an empty value count as not given.

| Field | Rule |
| --- | --- |
| client | each sender of the chain, innermost forward first, then the mail's own sender: for each in turn, an address equal to one active client's `billing_email`, or, for a domain that is not a public mail provider, a domain equal to the domain of exactly one client's; the first sender that matches decides; the sender it came from is the quote (`From: ...` for the mail's own sender, `Forwarded from: ...` for one inside a forward block). The draft's `client_via` says how it matched (`sender`: the mail's own sender; `forward`: only a sender inside a forward block; null: none, or a person chose the client), and `forwarded_by_client` is true when the mail's own sender itself matches a client (migration 0090); a learned address (see Learning) is tried after the billing and domain rules and keeps the same `client_via` (an alias on the mail's own sender is `sender`, on one inside a forward only is `forward`). The draft's `ordered_by_address` and `ordered_by_name` (migration 0088) are the innermost sender, the mail's own sender when nothing is forwarded |
| file number | a labelled value (`File`, `Order`, `Loan`, `Escrow`, `Ref`, `Case`, with `No`, `Number` or `#`) holding a digit |
| product | an active product's name anywhere, or its code as an exact upper-case word, never inside the address; a `Product:` or `Search type:` line first, then a line with a ticked box, then the subject, then the rest |
| tier | `rush` wins over `priority`, `expedite`, `urgent` and `ASAP`; `no rush` is not a rush |
| address | a house number, capitalised words and a street suffix, with `City, ST 12345` on the same or the next line (a "city" that starts with the word City is a label, not a city), or `City`, `State` and `Zip` labels; a labelled property line wins over an earlier address |
| county | a `County` label's value, then `<Name> County` or `County: <Name>`, matched to the company's counties within the property's state; never guessed when the state is unknown and two states share the name |
| buyers, sellers | `Borrower`, `Buyer` or `Purchaser`, and `Seller` or `Owner` (with `Current`, `Record`, `Vested`, `Name`, `(s)`) labels, split on `and`, `&`, `;` and ` / `; a former name after a name is cut off |
| parcel | `Parcel`, `Tax ID`, `Tax parcel`, `APN`, `PIN` (in capitals, or any case before `:` or `#`) or `Parcel / Tax ID` (with `No`, `Number`, `ID` or `#`) followed by a value holding a digit, up to the next label, a comma or a bracket (spaces kept: `L9 6 1A 0205`) |
| lender | a `Lender` or `Mortgagee` label |
| legal description | the text after a `Legal description` label, and the lines below it when the label ends its line, up to the next label, a heading (a short line in capitals or ending in a colon) or instructions, at most 2,000 characters; its source is the first line of the text |
| instructions | on a form, the numbered or bulleted lines under `Special instructions`, `Instructions` or `Notes` (a plain line starts an item when none is open and continues one when it starts in lower case); in the email, only an `Instructions:` line. A line that is only a pointer to the email ("See email.", "As per email.") is not an instruction. The number or bullet is dropped, so `1. …` numbering is added in one place when the list is written to an order |
| former names | `formerly known as`, `f/k/a`, `a/k/a`, `aka` or `formerly` between two capitalised names (a name ends at a full stop that ends a sentence, not after an initial or `Jr.`, `Sr.`, `St.`, `Esq.` and the like), and an `Also known as` label |

`rules.merge()` then joins the email's reading and the files':

1. The order form is the attachment whose reading has the most fields (a scanned one counts even
   with none); the others are other documents. Its attachment's `role` is `form`, the others
   `other`, and a file that is not a document `file`.
2. A field found in the form and the email with the same text (`same_text()`; names in any order,
   each compared by its sorted words, so "Smith, John" is "John Smith") is
   `read` with the form as its source; different text is a `conflict` holding both as options, and
   the draft's value is left empty (`standard` for the tier) until a person chooses.
3. A field found in only one of them is `read`.
4. An expected field (the five required ones, and the parcel number when the order came with a
   form; an email-only order keeps the five) found in neither but in another document is `missing` with that value as a suggestion, never applied by itself.
5. An expected field found nowhere is `missing`, or `unreadable` when the form has scanned pages.
6. An instruction in the email that is not on the form is marked `only_in_email` (only when there
   is a form).
7. A field in `corrected` keeps its value and its reading from before; no later reading overwrites
   either.

The draft stores the values, `readings` (per field: `state`, `source` with the document, page, box,
line and quote, `options` and `by`), `instructions`, `former_names` and `evidence` (the quote per
field read, as before). `reread()` does this for an open draft each time something new is read,
and never for a created or dismissed one.

A draft is `ready` when it has a client, a product, a street, a city and a state, no reading is
`conflict`, `unsure`, `missing` or `unreadable` (`rules.ready()`, the fields from
`rules.to_check()`), it matches no open order and it
is not still reading its files, and `needs_review` otherwise, with whatever was found.
`duplicate_of_order_id` is set when the client has an open order (not sent, not cancelled) with the
same file number or the same street, city and state, and is worked out again after every
correction. The golden cases are the `.eml` files in `tests/intake/fixtures/` with `expected.json`.

**Word files.** A `.doc`, `.docx`, `.rtf` or `.odt` file (by type or ending, with the format's first
bytes) is converted to a PDF by LibreOffice (`soffice --headless --convert-to pdf`) inside the same
limited child, under the same seconds, memory and page limits, and then read like a PDF. LibreOffice
runs in the child's own session, which the parent kills as a group. The Python child starts with
`pdf_reading.child_env()`: `PATH`, `LANG` and `HOME` (the run's temporary folder) only, no
`TITLECRM_*` variable, and sets `RLIMIT_FSIZE` (256 MB), memory, CPU and no core
files (no `RLIMIT_NPROC`: it counts every process of the user, so a busy host would refuse to start
LibreOffice; cap processes with the container's pids limit at deploy). Each run's LibreOffice profile gets a `registrymodifications.xcu` (`write_profile()`) with
macro security at its highest level (3), macro execution and active content off, untrusted referer
links blocked, and link updates never (Writer `Update/Link` 2, Calc `Update/Link` 1: the two schemas number
"never" differently). This is containment, not a sandbox: LibreOffice can still open a
file the document names, so network egress must be blocked at deploy for the `pdf`-queue worker (a
deploy requirement, not enforced in code). A conversion that fails or times out marks the file
`unreadable`. The image grows by about 380 MB with LibreOffice.

**Who the client is, and what Phase F may trust.** A forwarded body is written by whoever sent the mail, so a forged inner `From` can name any client. The draft therefore records how the client was matched (`client_via`, `forwarded_by_client`). Phase F (automatic creation) refuses to create an order by itself unless `client_via = sender`, or `client_via = forward`, `forwarded_by_client` is true and the inner client is the outer sender's own client; any other draft goes to a person.

**Reading with Claude.** Only when `TITLECRM_ANTHROPIC_API_KEY` is set; without it nothing is
sent anywhere, and the fields of a scanned form stay `unreadable` for a person to type. With the key
set every mail is read with Claude, with or without attachments: `receiving.to_read()` makes a draft
`reading` when it has documents or the key is set, and a mail with no document goes through
`intake.read_documents`, which concludes at once, to `intake.read_with_claude`, whose request then
holds only `Document 1 (the email)` (the lines `email_source()` gives, as the rules read them). The
rules still go first and Claude's values are checked against the text as before.
`reading.conclude()` (called by `record_pages()` and by `intake.read_documents` when nothing is left
to read) queues `intake.read_with_claude(message)` (default queue, 3 attempts, the queueing lock
`intake.claude:<message id>`) for an open draft when the key is set, whatever the message holds, and
without the key only when it has a form or a scanned attachment, and leaves `reading` as `reading`. The job does nothing but finish a draft that is no
longer open, and skips the call (`skipped`, with a reason) when the message's `dmarc` is `fail`
(`sender not verified`; the rules still read it) or when there is no subject, no body and no file
(`nothing to send`). Otherwise, with no transaction open, it sends one request through
`infrastructure/claude.parse()`: `beta.messages.create` on `TITLECRM_INTAKE_MODEL`
(`claude-sonnet-5-5`, `max_tokens` 16,000) with `output_config.format` built from the Pydantic
`schemas.ClaudeReading`, `inference_geo="us"`, and the static prompt
`intake/templates/claude_reading.txt` as a cached system block. The beta client is used only
because the stable one does not take `inference_geo` yet, and `create` rather than `parse` so a
`refusal` or `max_tokens` stop is seen and logged before the answer is validated
(`model_validate_json`). The content numbers every read attachment in order with a `Document N`
line, and only the form and the scanned attachments follow their line: a PDF inline as a base64
`document` block when all its pages were kept, otherwise its stored page PNGs as `image` blocks.
Any other file, and any file that would take the request past about 24 MB of base64 or 100 images,
is `Document N (not included)`; when that is the form itself, Claude is not called and the draft
just finishes. The email's subject and text come last. Nothing else about the
company goes out: no ids, no client, product or county lists. A stop, an answer without text or
any error is logged by its kind only (never the content, the pages or the key) and leaves the
rules' reading in place; on every outcome the job sets `reading` to `done`, and with a reading it
calls `reread(..., claude=...)`, which skips a draft that is no longer open.

Claude's reading is not stored on its own: every call of `reread()` after it must pass it as
`claude=`, or its values are dropped and the rules' come back. Today only `extract_draft()` (before
the files are read) and `record_pages()` (which queues Claude after) call `reread()` without it.

Claude's answer is never trusted as an id or a place. For each field it gives the value as written,
the document number, the page, the exact quote and `sure`; the client stays the sender's
(`match_client`), and the product, county and tier go through `find_product`, `find_county` (within
Claude's state once it passed as a state code) and `find_tier` over Claude's text; the state must
be a state code and the zip five or nine digits. A quote (at most 2,500 characters) counts only
when it holds the value as written (each name for buyers and sellers, the text for an instruction)
as whole words, with case ignored and runs of spaces taken as one, so "07-032.20-11" does not
match "07-032.20-118" nor "John Smith" "John Smithson";
otherwise it is dropped and the field is `unsure` with a page-level source. `rules.check()` then
tests the quote: on a page with text, case and spacing ignored, against the page's lines joined in
order; found, the value takes the box of the line where the quote starts and is sure; not found,
its source is the page alone and it is `unsure`. On a scanned page the source is the page and
`sure` is Claude's. A quote naming the email is checked against the email's lines the same way; a
page that was not kept gives a document-level, `unsure` source. `merge()` folds Claude's fields
over the rules' per document: a value both agree on keeps the rules' box, a different one is
Claude's (`by: claude`), and an unsure one is `unsure`. Claude's instructions that are sure, with
their suggested stages, replace the rules' when there are any; its former names are added to
theirs. A person's corrections stay as they are.

**Deciding.** `POST /api/intake/drafts/{id}/change` corrects fields and records their names in
`corrected` (the base of the accuracy figures). A changed value's reading, or the reading of a value
sent unchanged while it is `conflict`, `missing`, `unsure` or `unreadable` (so a tier conflict can be
settled as `standard`), becomes `chosen` when it equals one of the reading's options and `typed`
otherwise; `confirm` marks fields `confirmed` (only a `read`, `unsure` or `unreadable` reading that has a
value; anything else is 422 `intake.cannot_confirm`, since a conflict or a missing field is settled
only by sending a value; confirming a field sent in the same request, or one already confirmed,
changes nothing), and
`leave_for_searcher` marks them `left_for_searcher` (422 `intake.cannot_leave` for a required
field). Former names and instructions stay as read. `.../create-order` builds an `OrderCreate` (received
at the moment the mail arrived) and calls `orders.create_order` in the same transaction, so it
needs `orders.create` beside `intake.manage`; a draft still reading its files is 409
`intake.still_reading` ("Still reading the form…"), a draft with readings still to check is 422 `intake.to_check` naming
them, an incomplete draft is 422
`intake.draft_incomplete` naming the fields, and a matching open order is 409
`intake.duplicate_order` until the request sends `confirm_duplicate`. `create_order` takes the
assignment lock, which must be a transaction's first lock, so the draft row is locked after it and
checked again; a second confirmation waits on that lock, finds the draft `created` and rolls back
its order. The draft keeps `order_id`, and the stored files stay under the message: the documents
module (BE-19) finds an order's intake files through `intake_drafts.order_id` and
`intake_attachments.message_id`. The order gets the draft's parcel and its instructions as
numbered `1. …` lines (`rules.numbered()`, cut to the order's 2000-character note); drafts keep
instructions unnumbered. `.../dismiss` needs a reason; `.../reopen` returns a dismissed
draft to review.

**Revisions.** A draft matching an open order (`duplicate_of_order_id`) also returns that order's
status, lock version and creation time (one `orders.order_facts()` read for a page of drafts) and
`changes`: each field of file number, product, tier, address, county, parcel, buyers, sellers and
instructions (`rules.changes()`) where the draft holds a value that differs from the order's, with
names equal when their sorted words match and instructions compared numbered. A field the draft
leaves empty is not a change: a revision that does not mention a detail does not clear it; the
tier counts only when it has a reading, since an unread tier is the `standard` default.
`order_facts()` reads only orders the person may see, so an order outside `visible_orders()` is no
match: no changes, and apply answers as for no match rather than 404.
`POST /api/intake/drafts/{id}/apply-to-order` (`intake.manage` and `orders.edit`, the order's
`expected_status` and `lock_version`) locks the draft first (`change_order` takes no assignment
lock), is 409 `intake.nothing_to_apply` for a draft that is not open or matches no order, refuses
like `.../create-order` while reading or with readings to check, and is 409
`intake.nothing_to_apply` again when no file number, address, parcel, instructions, buyers or
sellers changed. Those go through `orders.revise_order()`, which is `change_order` recording
`from_intake` (the draft id) beside the field names in the `changed` event; changed instructions
replace the order's whole note. Product, tier and county are listed but not applied, since a lead
changes those on the order. The draft becomes `created` with `order_id` set and `applied` true (no
new status, so the contract keeps its enum); a stale lock version is the order's usual 409. A
person types a parcel of at most 60 characters, the order's limit.

**Learning.** `intake_aliases` (migration 0092; company row-level security, `kind` `client_address`,
`product` or `county`, `client_id` null for everyone's, `text` normalised, `target_id`,
`learned_from_draft_id`, `by_id`, and for an address `learned_via` (`sender` when it was the learning
mail's own sender, `forward` when it came from inside a forward) and `learned_dmarc`) is unique on
company, kind, client and text. `change_draft` learns, in the same transaction, for a field the
person typed (state `typed`, not a picked option, a confirmation or a clearing) whose value now
differs from before. `client_id` learns the draft's `ordered_by_address` as an address of the chosen
client, only when the person changes the client itself, and never an address of the company's own
accounts or one the plain rules (billing address or domain) already give to a client; when the
address is already an alias of another client it is deleted instead (the address serves two
clients), and the `changed` event says so in `forgotten`. `product_id` and `county_id` learn only the
text of the draft's `said` that the replaced reading's quote contains, or the one text said when the
field was not read, for the draft's client and only when it has one; a county text the plain rules
already resolve to a county is not learned. The `changed` event gains `learned` (the field names).
Lookup is exact after `rules.normal` (collapsed spaces, case-folded; no punctuation folding, no
fuzzy step, no domain step): an address alias is tried after the plain billing and domain rules, so an
admin's setting wins, and a product or county alias comes before the finder's own rule, the client's
own row before everyone's, per sender for the client (innermost first), only when the target is
still active, and a county only inside the property's state. A draft whose client came through an
alias keeps its id in `client_alias_id` (null when the alias is removed). A hit that sets a field the
person has not corrected writes a `matched` event (`field`, `text`, `learned_from`). `GET
/api/intake/aliases?client_id=` (`clients.view`) lists a client's learned names, a product that is
inactive with "(inactive)", and the addresses that lead to it, and `POST
/api/intake/aliases/{id}/remove` (`clients.manage`) deletes one, 404 `intake.alias_not_found` for
any other company's.

**Permissions.** `intake.view` and `intake.manage` (migration 0059) sit in the orders area at
company scope: the admin and ops templates hold both, sales and accounts hold `intake.view`, and
every existing role that held `orders.view` for the whole company got `intake.view`, and every one
that held `orders.create` got `intake.manage`.

**The webhook.** `POST /hooks/v1/inbound/{provider}` takes
`{"event_id", "recipient", "raw_mime"}` (the message in base64) and no session. The one provider
so far is `generic`: `X-Titlecrm-Timestamp` (Unix seconds) and `X-Titlecrm-Signature`
(`v1=` and the hex HMAC-SHA256 of `<timestamp>.<body>` under `TITLECRM_INBOUND_SIGNING_SECRET`),
refused with 401 when missing, wrong or more than 5 minutes off. Without the secret, or for
another provider, the route answers 404. It answers `{"received": true}` for a known and an
unknown recipient alike, logs the provider, the outcome and the message id, never the body, and
sits behind the flood limit like every route. A provider with its own scheme is one more entry
beside `generic` with its own verifier.

**Mail in through Resend.** `POST /hooks/v1/inbound/resend` is its own route, ahead of the
`{provider}` one. `core.inbound.svix_signed` checks the Standard Webhooks headers `svix-id`,
`svix-timestamp` and `svix-signature` (any one `v1,` entry may match, 5 minutes of tolerance)
against `TITLECRM_RESEND_WEBHOOK_SECRET`; without it the route answers 404. The webhook must be
subscribed to `email.received` only: another type is answered 200 and ignored, but one without
`data.email_id` is a 422 that Resend retries. `take_resend` makes one `resend.webhook` event per
company reached (the addresses in `received_for` and `to`, keyed on `svix-id`), and an address
that belongs to nobody is logged as `intake.rejected` and answered 200 like a known one. The
`intake.fetch_resend` job (5 attempts) gets the mail with `infrastructure.email.received`: the API
call carries `TITLECRM_RESEND_API_KEY`, the raw download goes to the `https` link Resend gives
without the key, and the size is capped at `MAX_MESSAGE_BYTES`. Resend's DMARC verdict is kept in
`intake_messages.dmarc` (`pass`, `fail` or `unknown`; `unknown` lets the raw mail's own
`Authentication-Results`, parsed by `parsing.dmarc_of`, decide). A fetch that gives up leaves a
`not_fetched` row (a failed message and its draft, with the sender and subject from the webhook);
Try again queues `intake.fetch_resend` again and `_refill` fills that same row from the raw mail
(a mail that had already arrived through another event becomes a dismissed duplicate), and a repeated
give-up adds another `received failed` note to the same row.
`uv run python -m scripts.intake_send --company <slug> file.eml` feeds a file through the same
`receive_message` in development and test only.

**Documents** stay owned by `intake`; an order's documents are the messages of every draft whose
`order_id` points at it. `GET /api/intake/drafts/{id}/documents` (`intake.view`) gives the email
(its body split on newlines, numbered as a source's `line`) and each file with its role, read
state and pages (`ratio` is width over height). `GET /api/intake/orders/{id}/documents` needs
`orders.view` and the order in `orders.visible_order_ids()`, else 404 `orders.not_found`; it lists
the messages newest first with the newest draft's readings, instructions, legal description,
lender, former names and `applied_at`, and `messages: []` for an order with no draft. A file
(`GET /api/intake/attachments/{id}`) or a page image (`GET /api/intake/pages/{id}/image?size=full|thumb`)
needs `intake.view` or `orders.view`, and then either `intake.view` at company scope or a draft of its message on an
order the caller can see; anything else, another company's file included, answers 404, never the
file. An attachment is always `Content-Disposition: attachment`, the stored type only when it is
on a short list (PDF, common images, text, CSV, Office files, zip) and `application/octet-stream`
otherwise; a page image is `image/png`, `inline`, `private, max-age=86400, immutable`; both carry
`nosniff`. Files are read from storage after the request's transaction has closed.

**Automatic orders (2 Dec 2026, migration 0093).** `rules/verdict.py` turns a `Judged` draft into
the reasons it is not clean, in the order of `REASONS`; `loading.judge` builds it (it needs the
database, the rules stay standard-library only) and `recheck` writes it into the `checked` event.
A reading with no person's correction stores the verdict as `reasons` and the values as
`read_values`; a person's decision sets `agreed` when the confirmed values equal them, and
`queries.shadow` counts the last 50 decided drafts. `intake.create_automatically` is deferred from
`reread` when the verdict is empty, the client is switched on and the company is not paused, with
`intake.auto:<draft>` as its queueing lock. It runs with `intake.manage` and `orders.create`, judges
again, and either calls `confirm_draft` or writes `order_created` skipped. Trust is Resend's own
DMARC `pass` only; `forwarded`, `alias_unverified` and `not_in_latest_reading` hold a draft whose
client came from a forward, an unverified learned address or an order the latest reading dropped.
`POST /api/intake/automatic` pauses every automatic creation of the company.

**Not built yet:** mailbox connections; the confirmation mail to the client; the accuracy report over
`corrected`; retention of inbound mail (`privacy` lists it with `enforced: false`, and its files
are not yet removed with the rows or at offboarding); message text and files are stored as
received, not sealed.

Onboarding note for companies on Microsoft 365: external auto-forwarding is blocked by default and
has to be allowed for the intake address.

## 9. Outbound: notifications, email, integrations

- An in-app notification is a row in `notifications` written by a `notifications.*` job. Outbound
  is the one group that may import business modules, so the producers (broken links after a link
  check, late orders and lead follow-ups on a nightly schedule) are jobs in `notifications` that
  read the other modules through their `__init__.py`; the business module never imports
  `notifications`. Every producer passes a dedupe key, unique per recipient, so a retried or
  repeated job notifies once. `notify(ctx, recipients, kind, Notice)` writes the in-app row and the
  email row for each recipient according to that person's saved preference (per kind: in app,
  email), falling back to the kind's default, in the caller's transaction.
- Late orders (`notifications.announce_breaches`) go in full to the people who run production,
  `permissions.accounts_reaching_all(ctx, 'orders.move')` (a department or company grant), and to
  every other holder of `orders.view` only for the late orders where they hold or finished a stage,
  so staff who see every order are not told about every breach.
- Order alerts (`notifications.order_alert`, queued by `orders.move_order` with the order, the
  `OrderAlert`, the move's time and the holder): a wait set by someone without `orders.move` (the
  holder or the stage's department; Fee Approval included) goes to
  `accounts_reaching_all(ctx, 'orders.move')`; a resume or a send back goes to the holder of the
  stage the order lands on when someone else made the move. The job reads the `moved` event at that
  time for the words, never tells the person who moved, and dedupes per order, alert and time.
  They use the `order_breached` kind, relabelled "Orders that need you: past due, waiting or sent
  back": a new kind would add a value to `NotificationOut.kind`, a breaking change.
- An email is a frozen row in `outgoing_emails` (recipient, subject, rendered body) written by
  `notify` and queued as `notifications.send_email` in the same transaction. The job reads the row,
  sends outside any transaction under the key `notification-email/<row id>`, then stamps
  `sent_at`. A retry sends exactly the same content under the same key and a sent row is skipped.
- An outgoing webhook is a frozen row in `integrations` (endpoint, event type, payload, signature
  per Standard Webhooks), delivered by a job with backoff. A retry sends the same payload.
- Sign-in mail (invites, resets, email changes, recovery and their notices) does not go through
  `notifications`: `auth` is foundation and may not import an outbound module, and the link, its
  email and the job must commit together. `auth` keeps its own frozen outbox, `auth_emails`, which
  the `auth.send_email` job sends through `infrastructure/email.py` under the key
  `auth-email/<row id>`; section 10 has the rest.
- Slack messages, QuickBooks syncs and Zapier REST hooks are jobs in `integrations`. QuickBooks is
  driven by its webhooks and change-data-capture, never by polling, because its reads are metered.

## 10. Sign-in and permissions

Sign-in follows "Sign-in design" in `TASKS.md` exactly: admin-created accounts, email-first login,
Argon2id with a pepper, 2FA with passkeys at launch (optional per company until its sign-in policy
requires it, `TASKS.md` decision 5), server-side sessions in PostgreSQL
under `__Host-Http-tcrm_sid`, step-up for payroll approval, PII reveal and permission changes,
per-account failure counters, invites and resets with single-use hashed tokens after `#`. That
section is the specification; this file adds only where it sits:

- sign-in details decided by the owner on 7 Oct 2026. **Email code on a new browser:** with the
  policy's `email_code_new_devices` on (the default) and no second factor in play, a right
  password from a browser not in `known_devices` opens a login challenge whose only method is
  `email_code` (answer `next: email_code`) and mails a 6-digit code through `auth_emails` (kind
  `sign_in_code`, the code sealed like a link token). The code is stored as an HMAC under
  `TITLECRM_SESSION_SECRET` bound to the challenge id, lasts 10 minutes, works once, is resent at
  most once a minute (`POST /api/auth/sign-in/email-code/resend`, 429 `auth.sent_recently`), and
  a miss counts like any second-factor miss (5 end the challenge, and each also adds one to the
  account's `sign_in_guards` count, so the account wait applies across challenges). An account
  opens at most 10 email-code challenges an hour (429 `auth.too_many_codes` with `Retry-After`,
  checked after the password matched). **Strict policy:** an unknown browser on an account with no factor gets the email code first, whatever
  the company's `email_code_new_devices` says;
  answering it turns the same challenge into `enrol` (`next: enrol_second_factor` in the
  `SignedInOut` answer), so `/enrol/*` answers 409 `auth.wrong_step` until the code is used.
  **Unlock and step-up** run inside the network limit; a password unlock is refused only when the password is
  disabled (401 `auth.password_disabled`), never during an account wait, so someone who only knows an email
  cannot take a person's open session away; the session's own five-wrong-tries revoke and the network limit
  bound guessing. **Challenge kind:** every `login_challenges` row carries
  the stage it was opened for, `email_code` (a new browser, only the email code finishes it),
  `second_factor` (the account has a factor or the policy requires one: authenticator, passkey or
  recovery code) or `enrol` (no factor yet: `/enrol/*`). Each challenge endpoint and `finish()`
  accept only their own kind and answer 409 `auth.wrong_step` otherwise, so a password alone
  cannot enrol an authenticator through a pending email code, and resend or the email code cannot
  stand in for a second factor. The known-browser cookie is set and the browser remembered only
  by `finish()`, once the code or factor is proven. Success issues a `password`
  session, remembers the browser and mails a `new_device` notice. It is not a second factor for
  passkey-only capabilities. **Remember me:** the sign-in body's `remember` is kept on the
  challenge and the session; a remembered session cookie gets a `Max-Age` of the session's remaining life, 24 hours at
  sign-in (and recomputed from `expires_at` when step-up, unlock or a password change rotates the
  token, so the cookie never outlives the row), otherwise it ends with the browser. **Logs:**
  every security event carries the client address, a device label from the user agent
  (`core/devices.py`), the session and the request id, read from the request through
  `core.middleware.ORIGIN`; sessions store the same address, device and remember flag, and a
  `revoked_reason` (signed out, everywhere, others, revoked, admin, credentials changed, replaced
  by a sixth sign-in, too many tries), each also a `session.revoked` event. `GET /api/auth/sign-ins`
  is one's own last 90 days (no capability), `GET /api/auth/security-events` the company's log
  (`audit.view`), both newest first by `(created_at, id)`; `POST /api/auth/sessions/sign-out-others`
  ends every other session; an admin lists and ends one session of another account with
  `GET /api/auth/accounts/{id}/sessions` and `POST .../sessions/{session}/revoke`
  (`auth.sessions.revoke`);
- the company's sign-in policy is one `sign_in_policies` row (none means off). With it off, a
  correct password for an account with no second factor issues the session at once (method
  `password`, answer `next: signed_in`) instead of opening a login challenge; step-up and unlock
  take the password (`POST /api/auth/step-up/password`, refused with 403
  `auth.second_factor_needed` once the account has a factor or the policy is on); a reset needs no
  factor from an account without one; the last factor may be removed, taking the recovery codes
  with it, unless the person holds a passkey-only capability; and passkey-only capabilities are
  not withheld, since no sign-in in that company can be asked for a passkey. `session_by_token()`
  returns the policy with the session, so the resolver reads it without another query, and the
  recovery-link refusal (`flows.privileged`) always judges as if the policy were on. Turning the
  policy on takes effect on each person's next request and next sign-in;
- all of it lives in `auth`; its tables (`accounts`, `account_sessions`, `login_challenges`,
  `sign_in_guards`, `known_devices`, `account_links`, `auth_emails`, `security_events`,
  `second_factor_resets` and the factor tables) are company tables,
  reached before sign-in only through the anonymous-scope functions `find_accounts()`,
  `session_by_token()`, `challenge_by_token()` and `link_by_token()`;
- an account is a company row, unique on (company, email). One email may sign in to several
  companies: the password is checked against each, and only when it matches more than one does the
  answer (409 `auth.choose_company`) name them, so nothing reveals whether an email exists;
- the flows that run before anyone is signed in (password sign-in, the login challenge, issuing and
  revoking sessions) and signed-in self-service (the device list, revoking one's own sessions,
  signing out everywhere, step-up and unlock, and managing one's own second factors in
  `auth/second_factors.py`) live in `auth/flows.py`, `auth/guards.py`, `auth/second_factors.py`
  and the router, outside `service.py` and its `ctx.require()` rule: before sign-in no identity or
  capability exists, and every signed-in person may manage their own sessions, so each of those
  statements names the owner in its WHERE clause instead (BE-09 settled that managing one's own
  sessions needs no capability);
- `auth.dependencies.identify` is what `core.dependencies.identity` calls (through
  `app.state.identify`): it reads `__Host-Http-tcrm_sid`, looks the token's SHA-256 up in its own
  short anonymous transaction, answers 401 `auth.session_expired` for a session older than 24
  hours and `auth.session_idle` for one idle for 30 minutes (the front end offers unlock for that
  one), passes the session's `step_up_at` on to the context, and whether it signed in with a
  passkey (`session_by_token()` returns the session's `method`, which only `issue_session()`
  writes), touches it at most once a minute and never for a request sent with `X-Poll: 1`, and on an unsafe
  method requires `X-CSRF-Token` equal to the HMAC of the session id under
  `TITLECRM_SESSION_SECRET` (`GET /api/auth/csrf` returns it), compared as bytes in constant time;
- passwords are Argon2id (64 MiB, 3 passes, parallelism 4) over an HMAC-SHA-256 of the NFC password
  under `TITLECRM_PASSWORD_PEPPER`, stored as `p1$<argon2 hash>` so the pepper can be rotated;
  hashing runs on at most four worker threads, a hash with outdated parameters is replaced at
  sign-in (under the account lock, only while it is still the hash that was verified; a sign-in
  that lost that race to a rehash, a reset or a change answers 401 and is not counted), and every
  sign-in costs three hashes whether
  the email matches none, one or several accounts (at most three companies are tried), so timing
  reveals nothing. `weakness()` refuses fewer than 12 or more
  than 128 characters, the company's, the person's or the product's name, and a zxcvbn score below
  3 (scored on the first 72 characters, under a lock), and `passwords.screened()` then asks Have
  I Been Pwned (below);
- the security log is written through `record_security_event()`, in its own transaction where a
  failure must survive the rollback; a failed attempt is logged in each company the email belongs
  to, with the client's address, and one for an unknown email has no company. The function writes
  no company only from the anonymous scope and otherwise only the caller's own, and the app role
  reads only its own company's rows;
- a session is issued only after a second factor. A matching password opens a login challenge
  (`__Host-Http-tcrm_login`, 10 minutes) and answers with the methods the account has; an account
  with none must enrol an authenticator or a passkey through the challenge, and only then (the
  check locks the account row, so two enrolments cannot both succeed). Every
  step finds the challenge through `challenge_by_token()`, five wrong answers end it, and a right
  one claims it with one conditional UPDATE before the session is issued. The flows live in
  `auth/challenges.py` beside `flows.py`; `auth/factors.py` wraps the libraries;
- authenticator seeds are sealed with `crypto.seal()`; a code is accepted within one 30-second
  step either side, and only for a step later than the last accepted one, which a conditional
  UPDATE stores, so a code works once;
- passkeys use py_webauthn against `TITLECRM_PASSKEY_RP_ID` and the allowed origins, require user
  verification, must belong to the account, answer the challenge stored for this sign-in (single
  use), and refuse a sign count that does not move forward (read under a row lock, so two answers
  carrying one count cannot both pass); a credential already registered in the company, or any
  malformed answer, is a failed attempt;
- enrolling returns ten recovery codes, 80 bits each, shown once and stored as Argon2id hashes;
  each works once, in any case and spacing;
- a signed-in person manages their own second factors under `/api/auth/second-factors`: list them
  (passkeys, whether an authenticator is set up, recovery codes left), set up an authenticator
  (a pending seed beside the confirmed one, swapped for it in one step when a code confirms it, so
  an account never passes through "no authenticator"; two partial unique indexes allow one of
  each), remove it, add a passkey (at most 10, registration options exclude the account's own
  keys, the challenge lives on the session row and is cleared only on success), rename or remove
  one, and regenerate the recovery codes. Every write needs a step-up and none a capability. Every
  write except a rename locks the account row first and then re-reads its own session, answering
  401 `auth.signed_out` if a reset or recovery ended it while the write waited (an email-change
  request does the same), so a write queued behind a reset cannot give the stripped account new
  factors; an account always keeps a passkey or a confirmed authenticator (409
  `auth.last_factor`; recovery codes do not count), checked under that lock. Every change except
  a rename revokes every open link, cancels an open admin reset, records a security event and
  mails a notice (`second_factors_changed`, filled only from fixed text), and is limited like
  links by `may_send` over those notices (429 `auth.sent_recently`), checked under the lock
  before recovery codes are hashed, so no one can queue Argon2 work or mail without limit.
  Someone else's passkey, in this company or another, answers 404;
- failed sign-ins are counted per account in `sign_in_guards` (unaudited: the security log already
  records every attempt). Password sign-in claims an attempt on each candidate account, with one
  `INSERT … ON CONFLICT DO UPDATE … WHERE failures < 50 AND (wait_until IS NULL OR wait_until <=
  now)`, and commits it before Argon2 runs, so a burst cannot outrun the count. The first 5
  failures are free; from the 5th the next attempt waits 30 seconds, doubling to 60 minutes
  (`rules.wait_for`, whose exponent stops at 7 doublings, because the hour is reached there and an
  uncapped `timedelta` overflows near 40 failures). `wait_until` stays NULL while no wait applies,
  so concurrent requests, each gated on its own `now`, cannot refuse one another by lock order. At
  50 the password is disabled, which is `failures >= 50` and no separate status. A refused claim
  gets the decoy hash and the same 401 as a wrong password; an unknown email runs one `SELECT 1`
  transaction where a known one runs its claim, so the answer and the number of transactions
  before Argon2 match. Second-factor, step-up and unlock misses, and reset, recovery and admin
  reset misses, add one without a gate. Only a completed sign-in or a completed reset resets the count; a claim whose
  password matched stays counted until then, and a matched sign-in gives back the claims of the
  other companies the email belongs to;
- a completed sign-in sets `__Host-Http-tcrm_device` (a year, one token per browser) and remembers
  its SHA-256 in `known_devices` for that account, at most 10 per account. A password reset, a
  recovery, an admin sign-out and a password change delete the account's `known_devices` rows
  (`flows.forget_devices`; a password change keeps the caller's own browser, as signing out
  everywhere does). A known browser skips the account's wait and its disable and has 5 failures of
  its own before it falls back to them, so an outsider who knows the email can lock only unknown
  browsers out;
- the address stored with sessions and security events (`client_address`) is the plain IPv4 or
  IPv6 literal: an IPv4-mapped address is stored as IPv4 and an IPv6 zone id (`fe80::1%eth0`) is
  dropped, because `CAST(... AS inet)` refuses it. A stored `user_agent` is cut to 512
  characters with control characters removed (`core/devices.clean_user_agent`). The address and
  `X-Forwarded-For` come from uvicorn's proxy-headers handling of `FORWARDED_ALLOW_IPS`, so the
  load balancer named there must overwrite `X-Forwarded-For`, not append to it, or a client could
  choose its own logged address;
- migration 0015 replaced `record_security_event(uuid, uuid, text, jsonb)` with the 8-argument
  function in one step, so the release step runs migrations with the API drained (no old pod
  calls the dropped 4-argument signature while it is gone);
- every client (`client_key`: IPv4, an IPv4-mapped address as IPv4, IPv6 by /64) may fail sign-in
  or a second factor 100 times an hour, counted in memory per process by `guards.ClientFailures` on
  `app.state`; an attempt still running counts as a failure until it ends, so a burst cannot get
  past the limit before its failures are counted. Past that the answer is 429
  `auth.too_many_attempts` with `Retry-After`. It is the only throttle answer sign-in gives, and it
  is keyed on the network, not the account, so anyone behind the same address can use up that hour
  for everyone there. Step-up and unlock misses count toward it but are never refused by it: the
  session's own counter bounds them, and a colleague behind the same address must not be able to
  block payroll approval;
- step-up is an authenticator code, a passkey or a recovery code answered inside the session. It sets
  `step_up_at`, which `ctx.require_step_up()` honours for 5 minutes (401 `auth.step_up_required`
  otherwise); a service calls it right after `ctx.require()`. An idle session unlocks with the
  password or a passkey. Both rotate the token (the session id, and so the cross-site token, stay)
  with a conditional UPDATE on the old token hash, so of two at once only one wins. Both are gated
  only by the session's own `reauth_failures`: a wrong answer is 422, the 5th revokes the session,
  and the account's counter never blocks them. Only a step-up sets that count back to 0, so the
  password at unlock cannot buy more guesses at the second factor; a successful unlock gives back
  only the try it claimed itself, so unlocking again and again never locks the session out. The first transaction claims
  that counter and reads the password hash, Argon2 runs with no transaction open, and the second
  takes the account row lock, then records the outcome; a 5th miss revokes the session before it
  adds to the account's counter. The passkey challenge for both
  lives on the session row, single use. Unlock and `POST /api/auth/sign-out` need the session
  cookie but not `X-CSRF-Token`, which an idle session cannot fetch; the cross-site check still
  applies. An idle session can sign out, so a password alone cannot bring back a session its owner
  left;
- `GET /api/auth/sessions` lists the caller's live sessions, marking the current one and the idle
  ones; a session is revoked with `POST /api/auth/sessions/{id}/revoke`, and
  `POST /api/auth/sign-out-everywhere` ends the account's open login challenges first, then every
  session, the current one included, forgets its known devices except the browser that asked, and
  revokes any pending email-change link, so an owner who reacts to an attack keeps one browser that
  can still sign in and a stolen session cannot still move the address. An admin signs out every
  session of another account with `POST /api/auth/accounts/{id}/sign-out`
  (`auth.sessions.revoke`, no step-up, because incident response must be fast): it ends that
  account's open login challenges and sessions through `flows.end_sign_ins()`, revokes any pending
  email-change link, since that link goes to whichever address the session holder chose, and logs
  `sessions.revoked_by_admin`, but keeps the account's known devices and its reset and recovery
  links, which are the owner's own defence; an account in another company is a 404, like a missing
  one. Locking someone out for good is disabling the account (BE-13);
- invites, resets, email changes and recovery use one-time links in `account_links`
  (unaudited: it holds token hashes, and the security log records what happened). A token is
  `secrets.token_urlsafe(32)`, stored only as its SHA-256, has one purpose (`invite`, `reset`,
  `email_change`, `recovery`, `second_factor_reset`), and is found through `link_by_token()`. It
  sits after `#` in a link built from `TITLECRM_APP_BASE_URL` (`/invite`, `/reset-password`,
  `/confirm-email`, `/recover`, `/reset-second-factors`), so mail scanners never send it; `POST /api/auth/links/check` and the reset's passkey
  options read a link without consuming it, and only the form submit claims it, with one
  conditional UPDATE on `used_at`, `revoked_at`, `expires_at` and `failures`. A newer link revokes
  the older unused ones of its purpose, and any password, email or second-factor change (including
  every enrolment, through `issue_recovery_codes()`) revokes them all. Revoking sets `revoked_at`
  and never moves `expires_at`, so a claim whose request clock started earlier still fails. Each
  account gets at most one link of a purpose a minute, five an hour and ten a day
  (`rules.may_send`): silently for anonymous callers, 429 `auth.sent_recently` for an admin. A
  dead link answers 410 `auth.link_expired`, never 401, which the front end keeps for "sign in";
- the link flows (`auth/links.py`) sit beside `flows.py` and `challenges.py`, outside the
  `ctx.require()` rule: their authority is the link token, or the caller's own session plus the
  current password or a step-up. Only the admin side, `auth/service.py` and `auth/queries.py`,
  requires a capability: `auth.accounts.invite` for inviting and resending,
  `auth.sessions.revoke` for signing another account out, `auth.second_factors.reset` for
  requesting, approving and listing admin resets (all granted to the admin role by default);
- an admin invites with `POST /api/auth/accounts`: an `invited` account (unique on company and
  email; a concurrent twin gets 409 `auth.email_taken`) with no password, which cannot sign in or
  hold a session, and a 24-hour link. `POST /api/auth/accounts/{id}/invite` resends it and restarts
  the 14-day invitation window (`accounts.invited_at`); inside that window the invitee can renew an
  expired link with `POST /api/auth/invite/renew`, which answers 202 either way. Accepting sets the
  password, makes the account `active` and does not sign in;
- forgot-password (`POST /api/auth/password-reset`) and recovery (`POST /api/auth/recovery`)
  answer 202 before any lookup and do the work in `BackgroundTasks`, so status, body and time are
  the same for every email; there each client may ask 10 times an hour (`rate_hits` in PostgreSQL, and
  ALTCHA below), and each company the email belongs to gets its own
  link. A reset link lasts 30 minutes and needs an authenticator code, a passkey (its challenge
  kept on the link, never in a login challenge) or a recovery code, except for an account that has
  never enrolled a factor and never held a session, which the link alone may reset. The reset
  screens the new password first, then locks the account, re-reads the link under that lock and
  checks it before any factor, so at most 5 factor checks ever run on one link; a spent link then
  answers exactly like a wrong factor (422 `auth.second_factor_failed`) and consumes no code. A
  miss adds to the link's `failures` and to the account's counter and survives the 422. A reset
  ignores the account's wait, sets the password, clears the counter (so a password disabled at 50
  failures works again), ends every session and open login challenge, revokes every link, never
  signs in, and mails a notice;
- the recovery link is for someone who lost every second factor: it lasts 24 hours and, with the
  account's current password and a new one (`POST /api/auth/recovery/complete`), sets the new
  password, removes every authenticator, passkey and recovery code, ends every session and login
  challenge, clears the account's counter, revokes every link and mails a notice, all in one
  transaction under the account lock. It never signs in; the next sign-in enrols a factor again.
  The new password must differ from the current one (422 `auth.same_password`) and is screened
  first, like a reset's, so someone who knows the password and sent the link cannot sign in once
  the owner completes it. Before checking the current password it claims an attempt exactly as
  sign-in does (429 `auth.wait` while the account waits or its password is disabled at 50
  failures; a known browser is exempt). A wrong password counts on the link's `failures` and keeps
  the claimed attempt, and a spent link answers like a wrong password. It lowers 2FA to mailbox
  plus password, which the spec allows. It is refused to an account that holds any passkey-only
  capability (below; an admin), by the owner's decision of 28 Sep 2026: the request still answers
  202, but such an account gets a notice (`recovery_refused`, at most as often as a link) saying
  admins recover through another admin's reset, and completion re-checks this under the account
  lock, so a link sent before a promotion answers like a spent one (410 `auth.link_expired`),
  gives back the attempt it claimed and consumes nothing;
- `POST /api/auth/password` changes a signed-in person's password given the current one. It
  screens the new password, claims an attempt on the account's counter (429 `auth.wait` while the
  account waits; a known browser is exempt), and on success gives the attempt back, ends every
  other session and every open login challenge, revokes every link and mails a notice. It depends
  on `Identity`, not `Command`, so no transaction is open while Argon2 or Have I Been Pwned runs;
- an email change needs a step-up. `POST /api/auth/email-change` answers 202 whatever happens,
  sends a 24-hour link only to the new address, and changes nothing until
  `POST /api/auth/email-change/confirm`, which needs no session, moves the email (a concurrent
  twin gets 409 `auth.email_taken`) and mails a notice to the old address. The request refuses
  display-name and list syntax, so the stored address is exactly where Resend delivers;
- every password set (accept, reset, recovery, change) is screened by `weakness()` and then by
  Have I Been Pwned's padded range API (`infrastructure/pwned.py`, the one outside call a request
  makes, from `auth.passwords` only, with no transaction open and a 3-second timeout, through one
  client per process that the app opens at startup and closes at shutdown). A breached
  password is refused (422 `auth.breached_password`); if the service fails, the password is
  accepted and `accounts.password_checked_at` stays NULL. Every password sign-in attempt starts the same
  lookup, in parallel with the three Argon2 verifications, whether the email exists, the password is right or
  not, and decides only afterwards: a right password that is listed answers exactly as a wrong one (401
  `auth.sign_in_failed`, counted as a failure and toward the 50 that disable the password), records `sign_in.password_breached` and emails the
  account to change it (`password_breached`, limited by `may_send`), until a reset. It then
  re-reads the account `FOR UPDATE` with the hash it verified: if a reset or change won the race,
  the answer is 401 and the attempt is given back;
- the lock rule: the account row lock comes first. Every transaction that writes or row-locks more
  than one of an account's links, reset requests, factor rows, login challenges, sessions or
  guard rows takes the account row lock before any of them (every challenge step at the top of
  `challenged()`, the second transaction of step-up and unlock, every factor change, reset,
  recovery and admin reset), so those run one after another for that account and the order they
  touch rows in after it does not matter. The transactions without it either lock one row and
  wait for nothing afterwards (`claim_reauth`, `touch_session`, a sign-in guard claim, revoking
  one's own session, passkey options, renaming a passkey), or are sign-out-everywhere and admin
  sign-out, which take login challenges, then sessions, then email-change links; no path locks a
  link and then a session of the same account without the account lock (adding a passkey takes
  the session row before `revoke_links()`), so no cycle can form;
- admins must use passkeys, enforced when capabilities are resolved, not at sign-in or at role
  grant: `capabilities.needs_passkey` marks the passkey-only capabilities (`permissions.view`,
  `permissions.manage`, `audit.view`, `auth.accounts.invite`, `auth.second_factors.reset`,
  `loans.approve`, `payroll.approve`, `payroll.publish`; `add_capabilities(..., passkey=True)` sets
  it on a new one). `permissions.capabilities_of` holds them back from a session that did not sign
  in with a passkey (`method = 'password+passkey'`; a passkey step-up or unlock never changes
  `method`), whether they come from a role, a department or a person grant, and denies still win.
  `ctx.require()` answers 403 `auth.passkey_required` for a held-back capability, and
  `GET /api/auth/me` lists them as `withheld`. Lead approvals and `auth.sessions.revoke` stay
  unflagged: the production floor has not tested passkeys, and incident response must work from an
  admin's phone. The views, `holders`, `account_permissions`, the change command and the
  Owner floor read the unfiltered set, because holding a capability does not depend on how
  one signed in. An admin without a passkey signs in with an authenticator, steps up, adds a
  passkey and signs in with it; once an account whose session withholds capabilities has a
  passkey, passkeys are added or removed only from a passkey session (403
  `auth.passkey_required`), so a phished password and authenticator cannot enrol an attacker's
  key. The first passkey is trusted on first use;
- an admin resets someone else's second factors with
  `POST /api/auth/accounts/{id}/second-factor-resets` (`auth.second_factors.reset`, a step-up and a
  written identity check, which becomes the command's audit reason and must never hold ID
  numbers). It refuses one's own account (403 `auth.own_reset`), a missing or other company's
  account (404) and an inactive one (409 `auth.not_active`), keeps one open request per account
  (`second_factor_resets`, audited without `code_hash`), which only its own requester may replace
  while it is unexpired (409 `auth.reset_open`), and limits requests per target like links (429
  `auth.sent_recently`). It answers once with an 8-digit code for the admin to read out, stored
  only as an Argon2id hash and never emailed, logged or audited (`reset_code` is scrubbed). When
  the target holds a passkey-only capability (resolved through `app.state.resolve` as a
  non-passkey session, reaching `auth` as the `core.dependencies.Resolver` dependency), the target
  gets only a "reset started" notice until a second admin approves with
  `POST /api/auth/second-factor-resets/{id}/approve`, which refuses the requester and the target
  through `floors.own_request` (a `parties` CHECK backs it) and sends the link; otherwise the link
  goes out at once. A request's `expires_at` is its one window: 24 hours for approval, then the
  link's expiry. `GET /api/auth/second-factor-resets` lists the open, unexpired ones without codes.
  The user completes it with `POST /api/auth/second-factor-reset/complete`: the link, the code and
  a new password (screened first like a reset's; by the owner's decision of 28 Sep 2026 the
  current password is not asked, so someone who lost every factor and the password has a way
  back). The code is checked with no transaction open, against the decoy hash when no request is
  open; then, under the account lock, a right code on a live link for the same open request sets
  the password, removes every factor, ends every session and login challenge, clears the
  counter, revokes every link, completes the request and mails a notice, and never signs in. Like
  a reset it ignores the account's wait and a password disabled at 50 failures; each wrong code
  counts on the link (5 misses end it) and on the account, and answers the same 422
  `auth.reset_failed` as a spent link or a replaced request. If the target became an admin after a
  request that needed no approval, completion instead makes it need approval (a fresh 24-hour
  window), revokes its link, removes nothing and answers 409 `auth.reset_needs_approval`; a second
  admin's approval then sends a new link for the same code. Any password, email or second-factor
  change by the target cancels an open request;
- **Refused requests are logged by one hook.** `core.dependencies` wraps the `Command` and `Query`
  transactions: a `Problem` carrying `permissions.missing`, `auth.passkey_required`,
  `auth.step_up_required` or `auth.impersonation_blocked` is written to the security log by
  `core/refusals.py` in its own short transaction after the request's has rolled back, as
  `permission.refused`, `step_up.required` or `impersonation.blocked`, with the code, the capability
  (`Forbidden.about()`, set by `ctx.require()`), the route and the method. A per-process limit of 20
  a person every 10 minutes keeps a flood of refusals from flooding the log; a failure to write is
  logged and never changes the answer;
- **Support access (impersonation).** Platform staff sign in to the one company marked
  `tenants.is_platform` (a partial unique index allows one; its sessions always resolve as if a
  second factor were required). `platform.impersonate` is passkey-only, granted to nobody by
  default. A company admin with `auth.support_access.manage` (passkey, step-up) opens a
  `support_access_grants` row for 1 to 168 hours with `POST /api/auth/support-access/grant`, and revokes all open ones, ending live support
  sessions, with `POST /api/auth/support-access/revoke`. `POST /api/auth/impersonation` (company
  scope, needs `platform.impersonate`, a passkey session, a step-up, a reason of at least 10
  characters and 1 to 60 minutes, 30 by default) calls `start_impersonation()`, a `SECURITY DEFINER`
  function that checks the caller is in the platform company, the grant is open, and the target is
  an active account of a non-platform company; it ends the caller's earlier support session, writes
  an `account_sessions` row for the target with `method = 'impersonation'` and an `impersonation`
  JSON (`by`, `tenant`, `name`, `reason`) that expires at the shorter of the time box and the
  grant, and logs `impersonation.started` in both companies. The cookie is the target company's;
  the staff member's own session is untouched. `session_by_token()` returns the JSON and stops
  resolving it when the staff account is disabled. `RequestContext.impersonation` carries it:
  `ctx.require()` refuses `permissions.manage`, pay management, payroll and loan approval, factor
  resets, invites, the sign-in policy and support access itself with 403
  `auth.impersonation_blocked`, `ctx.require_step_up()` refuses everything that needs a step-up
  (pay reveal, factor changes, email change), and sign-in changes, sign-out-everywhere and password
  change refuse too. `GET /api/auth/me` answers `impersonation` (`by_name`, `reason`, `ends_at`) so
  the front end can show the banner. Every request in a support session logs
  `impersonation.action` (the client-supplied `x-poll` header is ignored, and the row is written in
  the request's own transaction for commands), `impersonation.started` queues the tenant security
  watch at once, `session_by_token` also needs a live grant, `start_impersonation` locks the live
  grants `FOR SHARE`, privacy processing, retention changes, leaving and reactivation and report
  exports are refused, downloads of an export log `reports.downloaded` (a privacy export `privacy.downloaded`), every security event carries `impersonator`, and the
  `app.impersonator` setting makes the audit trigger fill `audit_log.impersonator_id`.
  `POST /api/auth/impersonation/end` and the ordinary sign-out end it and log `impersonation.ended`
  in both companies;
- **ALTCHA.** `auth/proofs.py` implements the ALTCHA v2 proof of work in the standard library:
  PBKDF2-SHA-256 challenges (`parameters` plus an HMAC-SHA-256 `signature` over the sorted JSON,
  keyed from `TITLECRM_SESSION_SECRET`), a solution of `counter` and `derivedKey`, the payload as
  base64 JSON, and the server re-derives the key once to verify. Beyond the library, a challenge is
  bound to a purpose (`sign_in`, `reset`, `recovery`) and the client address in its signed `data`,
  expires after `TITLECRM_ALTCHA_TTL_SECONDS` (300), and each nonce is accepted once, across every instance (`spent_proofs`).
  Unknown parameters, a different algorithm or a cost above 1,000,000 are refused before any
  hashing. Off by default in development and test, and required to start in staging and production
  (`TITLECRM_ALTCHA_ENABLED`); when on, `GET /api/auth/proof-challenge`
  answers `{required, challenge}` and sign-in, forgot password and recovery take an optional
  `proof` and answer 422 `auth.proof_required` for sign-in when the client has used up
  `TITLECRM_ALTCHA_AFTER_FAILURES` (3, per hour; 0 means always) failed sign-ins without one, and
  for forgot password and recovery on every request. The cost is `TITLECRM_ALTCHA_COST` (1000 iterations, a counter chosen between cost
  and twice the cost). The failure windows and spent nonces live in two anonymous-scope tables, `rate_hits(key,
  created_at)` and `spent_proofs(nonce, expires_at)` (migration 0075, policy `anonymous_only`, no
  tenant), shared by every instance and purged every ten minutes by `auth.purge_limits`. The
  per-client sign-in failure limit (300 an hour, a hard block that means an attack: an office behind one
  address meets a proof of work after 3 failures an hour, which the browser solves in under a second, and is
  never blocked below that; with in-flight attempts reserved so a burst cannot
  slip past it), the per-client-per-account limit (10 an hour, past which the attempt is answered
  as throttled and adds nothing to the account's own counter, so one network cannot drive a person's
  password to the 50-failure disable), the 10 an hour link requests and the proof-of-work failure
  window all count there. `FloodLimitMiddleware` (600 requests a minute a client) stays in memory
  per process, as a coarse guard behind the load balancer's own rate limit;
- **Anomaly alerts.** `auth/anomalies.py` runs bounded queries over `security_events` (the
  `(tenant_id, created_at)` and `(tenant_id, account_id, created_at)` indexes) and `auth/rules.py`
  decides: five failed sign-ins for one person from three networks in an hour, ten refused actions
  by one person in an hour, ten sessions ended by sign-out-everywhere, sign-out-others or admin
  sign-out in an hour, a sign-in from a /24 (IPv4) or /48 (IPv6) block the person has not used in
  90 days (never for a person with no history), and every `impersonation.started`.
  `notifications.watch_security` (looks back 2 hours) is queued by `core.security.record()` after a
  watched kind, with a queueing lock per company so a burst queues one, and
  `notifications.sweep_security` (26 hours) runs nightly at 02:30 from the company's schedule.
  Both call `notify` with kind `security_alert` for everyone holding `audit.view`, keyed so the same
  finding notifies once.
- the link row, its email row in `auth_emails` and the `auth.send_email` job commit together. The
  email body is frozen when queued, with the marker `[[token]]` where the token goes; the raw token
  is sealed into `sealed_token` (bound to table, column and row) and is nowhere else: not in job
  arguments, events or logs. The job unseals it, sends the identical text under the key
  `auth-email/<row id>` with no transaction open, and wipes `sealed_token` in the UPDATE that sets
  `sent_at`. Without `TITLECRM_RESEND_API_KEY` and `TITLECRM_EMAIL_FROM` only development and test
  send, to the console backend; elsewhere the job fails and retries, and the worker refuses to
  start;
- staging and production refuse to start without `TITLECRM_ALLOWED_ORIGINS`,
  `TITLECRM_PASSKEY_RP_ID`, `TITLECRM_EMAIL_FROM` or `TITLECRM_RESEND_API_KEY`, with
  `TITLECRM_APP_BASE_URL` not on `https://` or ending in `/`, with
  `TITLECRM_SESSION_SECRET` or `TITLECRM_PASSWORD_PEPPER` missing or shorter than 32 characters,
  or with `FORWARDED_ALLOW_IPS` unset or containing `*`: behind a load balancer every client would
  otherwise share one address and one failure limit, and `*` would let anyone forge it.

Permissions:

- A capability is a string named `<module>.<verb>` or `<module>.<noun>.<verb>` (`leave.approve`,
  `auth.sessions.revoke`), listed in the global `capabilities` table, which only migrations change:
  a module adds its own with `migrations/helpers.add_capabilities()` and its downgrade calls
  `remove_capabilities()`. Since migration 0048 the role grants `add_capabilities()` still writes
  to `grants` resolve to nothing: an old key is held only through the permissions its `LEGACY`
  entry names (below), which the test pinning `LEGACY` to the table forces a new key to state.
- `permissions` owns `roles` (three built in per company: the Owner, keyed `admin` and named
  Company admin, `lead` and `staff`), `role_members`, `department_members`, `role_grants`, the
  append-only `permission_events`, and `grants`, which since migration 0048 holds only person
  grants of `platform.impersonate`; `capability_sources` and `effective_capabilities` resolve those
  for `start_impersonation()`. A disabled or invited account appears in no resolver view.
- Default roles follow decision 38: the Owner holds everything; Lead holds the Team lead template
  (department scope: it approves leave, overtime, corrections and swaps for its departments, moves,
  edits, cancels and reopens orders, rates and places work) and Staff the Processor template (own
  scope: work, move and rate; `orders.view` at company scope since migration 0061). Against the old keys Lead loses `reports.export` and
  gains `orders.cancel`, `orders.reopen`, `quality.view` and `recruitment.view`, and every member
  gains the member reads (`company.view`, `counties.view`, `departments.view`,
  `settings.workflow.view`); tests pin both differences. `orders.move.own` and `quality.rate.own`
  are the own scope of `orders.move` and `quality.rate`: the assignee of the stage that owns the
  order's status moves it one step on, the QC stage's assignee may also send it back to the stage it
  checks with a reason (422 `orders.reason_required` without one), and rates that stage. The
  waiting grid (`waiting_rules`) decides waits at the stage that owns the status, or the
  `resume_status` while waiting: a `holder` cell lets the stage's assignee, a `department` cell
  anyone in a department that works the stage, enter that status, lift it, or switch to another
  status the stage allows them; otherwise 403 `orders.wait_not_at_stage` (or
  `orders.not_your_stage` for someone with no part in the stage), and a holder who may not lift
  gets 409 `orders.waiting_on_status`; a
  finished stage's worker is its assignee, else the mover. A wider scope holds the own key too.
- The first admin of a company comes from provisioning: BE-12's platform-scope call that creates
  the first account also inserts its `role_members` row for the Owner role (primary), in the
  same transaction, and tests that the account holds every permission. Nothing else can make the
  first Owner.
- `core.dependencies.identity` resolves the caller's set once per request, after `identify`, in
  one short read-only company transaction through `app.state.resolve`, which `main.py` binds to
  `permissions.capabilities_of`. It returns the held set, the passkey-only capabilities it held
  back, the grants, the live roles and the access version (`core.context.Resolved`, below); they
  replace whatever `identify` returned, and with no hook the caller holds nothing. Nothing is
  cached across requests, so a change applies
  on the person's next request without a new token (the documented deviation from "rotate the
  token on privilege change" in `TASKS.md`). `ctx.require(cap)` is the check; there is no second
  place permissions are decided in Python.
- Every public function in a `service.py` or a `queries.py` calls `ctx.require()` before anything
  else, and every `require` names a catalog capability as a literal; tests check both. Exported
  cross-module functions and jobs do not (section 3); the test skips every name the module's
  `__init__.py` re-exports.
- `POST /api/permissions/changes` (with `POST /api/permissions/changes/preview`, which runs the
  same code and always rolls back) edits role grants by old key and role memberships for the
  screens not yet migrated; the role editor and access endpoints below are the new way. It
  needs `permissions.manage`, a step-up and a reason. A department membership edit is refused with
  422 `permissions.department_via_staff`: departments change only through the staff edit, which
  writes `department_members` and `staff_departments` together. It takes the advisory lock
  `permissions:<company>`, then reads the committed effective set and refuses with 403 if the
  caller no longer holds `permissions.manage` (a manager demoted while waiting cannot undo it),
  applies the edits in order inside a SAVEPOINT, reads the set again and refuses with 409
  `permissions.last_owner` when no active account would be left in the Owner role. A change writes a
  `permission_events` row (the change, what was gained and lost), a security event and the audit
  rows carrying its command and reason, all in one transaction. A role or person from another
  company answers 404 like a missing one. Account disabling and role deletion take the same lock
  and run the same Owner floor.
- People (BE-13): `staff_members` may exist without an account; inviting calls `auth.create_invited_account`
  (seat check under the seats lock), then `permissions.set_role` and `set_departments`. Any role other than
  `staff` needs `permissions.manage` and a step-up; `set_role` replaces only the primary
  membership, keeping a second role. Placing someone (`membership.place`, behind `set_role` and the
  access command) deletes and inserts only the memberships that change, so a kept second role keeps
  its end date and who gave it, even one that has ended but the hourly job has not removed yet. Leaving or deleting a custom role runs inside
  `permissions.run_guarded`: the `permissions:<company>` lock, a SAVEPOINT, and the Owner floor.
  Reactivating someone who left checks the reactivator's reach over the person's live roles
  (`permissions.check_restored`, 403 `permissions.beyond_own`), since the account gets them back,
  at once or when an invited one accepts.
  Leaving disables the account, ends its sessions and drops its department membership, records `left` and
  `cleanup_marked` events and sets `cleanup_requested_at`; the jobs that unassign open stages, future leave,
  open loans and levels read that marker when their modules exist. Pay identifiers are sealed per column and
  row, fingerprinted per field, never returned; `POST /api/staff/{id}/pay/reveal` needs `people.pay.view` and a
  step-up and writes a staff event and a security event.
- `GET /api/permissions/capabilities/{capability}/holders` answers who holds an old key and through
  which roles; `GET /api/permissions/accounts/{id}` lists one account's roles, memberships (primary,
  end date), departments, old keys and effective access: each permission at its widest scope with
  the roles it comes from and their end dates. Both need `permissions.view`. An account with no
  membership, department or person grant in the company answers 404 `permissions.unknown_subject`,
  as another company's account does; `permissions` may not read `auth`'s accounts, and every
  account a company makes is given a job role.
- **Roles by area and scope (RBAC phase 2 and 4, decisions 28, 29, 38).** `plans/rbac.md` is the
  design. Migration 0048 adds the global, migration-written `permission_catalogue`,
  `permission_scopes` and `role_templates` (the eight templates of the plan's 6.5, versioned, the
  same content as `core.catalogue.TEMPLATES`; a test pins the tables to the code), `roles.is_owner`
  (one per company, a unique partial index), `template_key`, `template_version` and `reviewed_at`,
  `role_members.is_primary`, `ends_at` and `given_by` (a primary row has no end; two partial unique
  indexes allow one primary and one second role per account), and the company table `role_grants`
  (role, permission, scope; a foreign key to `permission_scopes`, so only an offered scope can be
  granted). Its backfill makes `admin` the Owner, gives `lead` the Team lead template and `staff`
  the Processor template, maps a custom role's allow grants through `LEGACY` at the widest scope,
  keeps the earliest membership as primary and the next as second, and writes one
  `permission_events` row per company listing every person or department grant, every deny and
  every third membership it then deletes (decision 29). Only person allow grants of
  `platform.impersonate` stay in `grants`: support access is a platform flag, read by
  `start_impersonation()` through `effective_capabilities`.
- Migration 0049's `security_invoker` views resolve them: `grant_sources` lists every live
  membership (`ends_at` NULL or later than `now()`) of an active account with each grant it brings,
  the Owner role bringing every catalogue permission at its widest scope, future ones included;
  `effective_grants` keeps the widest scope per permission across at most two live roles. An
  expired second role gives nothing from the moment it ends, whether or not the job has run.
  `install_default_roles()` now writes the Owner and the two templates' grants.
- `permissions.capabilities_of` reads `grant_sources` once per request and returns
  `core.context.Resolved` with the grants (`{permission: scope}`), the live roles and an access
  version. The old keys every route still requires are computed from the grants by
  `core.catalogue.capabilities_from()`, the reverse of `LEGACY`: an old key is held when every
  permission it stands for is held at its scope or wider, a department grant standing for a
  company-wide key until the screens enforce department scope (open decision 61), and the
  self-service keys going to every account with a live role. `leads.view` and `leads.manage`
  (`CUT_BY_SCOPE`) are held at any scope, because `leads` cuts every read and write by the scope:
  `visible_leads` is `permissions.scoped(ctx, 'leads.view', own=owner is me)`, a write on a lead
  outside the `leads.manage` scope answers 403 `leads.not_yours`, a lead made at own scope is owned
  by its maker and cannot be given away, and importing and the staleness settings need company scope
  (403 `leads.company_only`). So a role from the Sales template works the leads it owns, and the
  follow-up notice for unowned leads goes only to `permissions.accounts_reaching_all(ctx,
  'leads.manage')`, the accounts whose grant reaches every lead. Values
  stay behind `pricing` until `leads.value` is enforced per lead. `RequestContext.grants` and
  `ctx.scope_of(permission)` read them (a context built with old keys only, as the tests' injected
  identities are, derives them through `grants_of()`); `ctx.scope` was already the transaction's
  scope, hence `scope_of`. A support session never sees `pay.view`, `people.personal`,
  `people.reveal_ids`, the exports or the new names of the blocked keys (decision 37), and
  `payroll.view` and `people.pay.view` join `BLOCKED_IN_SUPPORT`. Passkey-only permissions are held
  back per key, old and new.
- The access version is a digest of the resolved grants, the live roles with their names and end
  dates, and the support flag (a renamed role changes it, since `GET /api/auth/me` names the roles), not the `accounts.access_version` counter of the plan's 7.5: it changes the
  moment any of them does, an expiry included, with no write on every role or grant change and no
  column to keep in step. `core.dependencies.identity` sends it as `X-Access-Version` on every
  response the identity resolves for, and `GET /api/auth/me` returns it with `roles` (id, name,
  primary, end) and `grants`; `capabilities` keeps the old keys for `web/server` and the screens not
  yet migrated.
- Every change runs in `membership.guarded()`: the `permissions:<company>` lock, a SAVEPOINT, the
  effective grants of every account before and after, and two checks. Beyond-own
  (`rules.check_reach`, 403 `permissions.beyond_own`) compares (permission, scope) pairs for
  every gain, loss and narrowing, so taking away needs holding too, and placing someone in a role
  checks that role's grants even while the account is still invited; the invite default role's
  template grants are exempt, so anyone allowed to hire can place a new person in it. Leaving and
  disabling check only gains. The Owner floor (`rules.check_owners`, 409 `permissions.last_owner`)
  refuses a change that leaves no active account in the Owner role; it replaces the last-manager
  check, and only an Owner can make an Owner, since only the Owner holds everything. The lock is
  taken by `membership.lock()`, which then resolves the caller's own access again and answers 409
  `permissions.access_changed` when its digest, worked out with the role names the request started
  with, no longer matches the one the request started with: someone demoted while their change
  waited for the lock cannot act on the access they had (two Owners demoting each other at once
  leave one), while a rename alone, which changes no one's reach, does not interrupt its holders.
  `membership.place()` takes the lock before its own reach check, so a stale caller is told their
  access changed rather than that the change is beyond them. Creating, renaming and removing a role take the
  lock before reading the role, so two renames to one name answer 409
  `permissions.role_name_taken`, not a unique-key crash. A change that renames a role and edits
  its grants saves the name after the grants.
- Role editor: `GET /api/permissions/templates`; `POST /roles/add` from a template, as a copy or
  with explicit `grants`, and `/roles/{id}/change` with `grants`, each needing a step-up and a
  reason when it grants anything and refusing a permission or scope the catalogue does not offer
  (422); the Owner role's grants answer 409 `permissions.owner_fixed`, its name stays editable;
  saving stamps `reviewed_at`, and `RoleOut.new_permissions` lists those added after it.
  `POST /roles/preview` reports gains, losses and narrowings per holder, sensitive first.
  `/roles/{id}/remove` needs `move_to` while the role has holders (422
  `permissions.move_to_needed`); only the Owner and the invite default role are protected. A
  person whose job role is removed while `move_to` is already their second role keeps that role
  as their job role, with no end date. A role name is trimmed and may not be blank. The role list,
  a role's holders and a person's memberships show live memberships only: an ended second role
  drops out at its end date, not when the expiry job runs.
  `POST /api/permissions/accounts/{id}/access` (and `/preview`) sets the job role and at most one
  second role with an optional end date, refusing the Owner as a second role, a second role equal
  to the job role, a past date (`rules.check_second`) and one's own access. `/changes` stays for
  the old screens and edits role grants by old key only; person and department grants (422
  `permissions.roles_only`) and denies (422 `permissions.no_deny`) are gone. Its membership edits
  apply removals before additions, so a swap works in either order; they refuse the Owner as a
  second role (409 `permissions.owner_second`) and a change that leaves someone a second role but
  no job role (409 `permissions.job_role_needed`). Every change writes a
  `permission_events` row naming its roles (the history filters on `role_id`) and a security event.
- `permissions.expire_roles` runs at :07 every hour in the platform scope: the allowlisted
  `expired_role_members()` names the companies with an ended second role, and for each the job
  deletes the ended rows under the permissions lock and writes `role_expired` permission and
  security events naming who gave the role. It queues `notifications.role_expired` (the person's
  `account_id`, `role_id`, `ends_at` and `given_by` when known), which tells the person and the
  giver through `notify` (by default in app and by email; the end date read in the staff zone; one
  notice each per role and end date). The notice uses the `security_alert` kind: a kind of its own would add a value to
  `NotificationOut.kind`, a breaking change to the contract. A process that has not loaded the
  outbound jobs writes only the events, as `core.security.watch()` does for its job.
- The permission catalogue (`core/catalogue.py`) is the role model `plans/rbac.md` moves to. Until
  its phase 2 renames the keys, it sits beside `capabilities` and enforces nothing: the old keys
  share names with new ones of a different meaning (`orders.view`, `leave.manage`), so both cannot be
  rows of one table. `GET /api/permissions/catalogue` (any member, `ctx.require_member()`) returns
  it, and the same data is the operation's `x-catalogue` in the contract, from which the front end
  generates its registry. `MeOut.grants` maps each permission to the widest scope (own, department,
  company) the account's held capabilities stand for through `LEGACY`, each action adding its
  implied view at the same scope; `MeOut.capabilities` keeps the old keys. A test pins that
  `LEGACY` names exactly the `capabilities` table, so a new capability needs its mapping.
- Visibility inside a company ("which orders may this person open") is a query filter in
  `queries.py` (`visible_orders(ctx)`), used by the list, the detail, the badge count and every
  write's `lock_order`. Row-level security keeps companies apart; it does not encode roles. The
  shared filter that replaces the hand-written ones is `permissions.scoped(ctx, permission, own=,
  department=)`, a `ColumnElement[bool]`: none for no grant, the caller's own expression at own
  scope, own or the caller's department expression at department scope, everything at company
  scope; `permissions.covers()` is the same rule in Python for one record. Permissions cannot read
  business tables, so each caller passes its own and department expressions. A department grant
  with no department expression passed works company-wide (open decision 61, "whole company
  today"). Staff personal details follow it (decision 36: `people.personal` at company scope, at
  department scope with a shared department, or one's own record); leave and attendance decide at
  company scope from `ctx.scope_of('leave.approve')` or `('attendance.approve')`, and otherwise for
  the decider's departments. A grep test refuses new `in ctx.capabilities` tests outside
  `permissions` beyond today's allow-listed files, which move as each group adopts `scoped()`.
- The hard floors no grant can lift (overriding a hard block, approving your own request, a
  petty-cash custodian counting their own box) live in `core/floors.py` as pure checks that take
  account ids, never capabilities, and return a `Refusal`; the rules of leave, attendance, loans,
  petty cash and assignment call them. Callers pass account ids on both sides (mapping staff to
  account), or `own_request` silently passes. The fourth, `own_work`, refuses an approver who
  prepared or last changed the thing approved (decision 33; payroll calls it at run approval). A
  test pins exactly four.
- `GET /api/audit/entries` (`audit.view`) pages the audit log newest first by the `(at, id)` pair,
  since every row one transaction writes shares its `at`; a cursor sends both halves or neither
  (422 otherwise), and `table`, `row_id` and `actor_id` filter it.
- Money figures are hidden from callers without `pricing` by the response schema itself: the same
  `OrderOut` omits `fee` for them, on the list, the detail and the preview alike.

## 11. The API

### Paths

| Prefix | For | Versioned |
| --- | --- | --- |
| `/api/...` | the front end in `web/`, deployed together with the backend | no |
| `/public/v1/...` | external callers, when there are any | yes |
| `/hooks/v1/...` | providers calling in | yes |

The internal API is not versioned because it has one client, released together with it, and the
breaking-change check in CI stops an incompatible change before it merges. External paths are
versioned from their first release because their callers cannot be released with us.

### Shape

- Resources are plural nouns: `/api/orders`, `/api/orders/{id}`, `/api/leave/requests`.
- Business actions are POSTs on the resource: `/api/orders/{id}/stages/{stage}/finish`,
  `/api/leave/requests/{id}/approve`, `/api/payroll/runs/{id}/approve`. A generic `PATCH` of a
  status field is not offered; every state change is an action with its own rule.
- A list answers a bare JSON array, newest first. Its filter subclasses `core.schemas.Page`
  (`before_at`, `before_id`, `limit` from 1 to 200, default 200) and its query goes through
  `core.orm.paged(query, at, id, wanted.cursor, wanted.limit)`, ordered by `(at, id)` descending.
  Every row carries both fields; the next page sends the last row's, and one without the other is
  a 422. A list keyed by an integer (the job queue) takes `before_id` alone.
- A create is `POST …/add` and answers 201 with the `*Out` record (202 when a job finishes it); a
  change answers the updated `*Out`; a remove answers 204.
- An audited download is a POST action, `…/download`: a GET never writes, since the client
  retries GETs.
- An id in a path uses the `:uuid` converter, so a malformed id is a 404.
- `POST /public/v1/...` requires an `Idempotency-Key`, stored with the response in the same
  transaction. The internal API does not: the front end retries only GETs, and the natural keys in
  section 7 make the retried writes that matter safe.

### Errors

Every error is `application/problem+json` (RFC 9457), with the standard members and four
extensions:

```json
{
  "type": "/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "The order moved to Typing QC after you opened it.",
  "instance": "/api/orders/0192.../stages/typing/finish",
  "code": "orders.status_changed",
  "request_id": "req_01J...",
  "fields": {},
  "confirm": []
}
```

| Status | When | Front end (`web` task A5) |
| --- | --- | --- |
| 401 | not signed in (`Unauthorized`); `code: auth.step_up_required` when a fresh sign-in is needed | unauthorized |
| 403 | missing capability, a hard floor, an action blocked during impersonation | forbidden |
| 404 | not found, or not visible to the caller (never distinguished) | notFound |
| 409 | wrong state (an export not ready yet, a job that has not failed), stale version, a unique conflict, busy, or a soft block the user may confirm | conflict |
| 410 | gone for good, such as an expired export | validation |
| 413 | a request body over the limit | validation |
| 422 | invalid fields, keyed by path; the submitted values are never echoed | validation |
| 429 | too many requests; `Retry-After` says when | validation |
| 500 | anything else | server |

`code` is stable, namespaced by module and written in snake case; the codes `core` raises itself have no namespace: `invalid`, `not_found`, `method_not_allowed`, `busy`, `server_error`, `content_too_large`, `too_many_requests`, and on `/health/` (503) `database_unreachable` and `migration_pending`; `platform.only` is core's too (`require_platform`). A soft block (a hand assignment
past someone's daily target) is a 409 with `confirm: ["orders.over_target"]`; the client resends
the request with that code in its `confirm` list. `detail` names the cause and the fix, as the
product rule "explain, don't hide" requires.

FastAPI's default 422 handler echoes the submitted input, which would put passwords and PAN numbers
in responses and logs; it is replaced.

### Lists the screens page through

`GET /api/orders/list` and `GET /api/invoices/list` answer one page with everything the screen shows:
the rows, the matched `total`, the facet `counts` and, for invoices, the money `totals`. Search,
every filter and the sort run in the database; the old keyset routes stay for callers that page
through the whole book. An order list's `view` and facets port `web/src/domain/orders/ordersFilter.ts`:
open is any status but `sent` and `canceled`; late, due soon and paused are `rules.standing`
(`SOON_HOURS`, the clock pause); the due windows split the open, unpaused orders at the end of the
staff zone's day; waiting is an exception status; the holder is the assignee of the stage that owns
the order's status (its resume status while it waits), found with one outer join on
`order_stages`. Counts for a facet leave that facet's own filter out and keep the view; the view
counts keep every facet and leave the view out. A keyset cursor is opaque and valid only for the
query that made it; `offset` pages the records. The sort keys are never null (a null holder or
delivery time sorts by a stand-in) so a cursor compares plainly, and `id` closes every sort.

### Search

`GET /api/search` is the one search endpoint (the Ctrl K box). The `search` module owns no table
and writes nothing: it splits `q` into words (`core.words.search_words`, words under two
characters dropped) and asks each module's export for its own answer, under that module's own
visibility, only for what the caller holds: orders (`orders.view`, `orders.search_orders` with the
client, county and lender ids the other modules found per word of `rest`), people
(`people.view`), clients (`clients.view`), prospects (`leads.view`), counties (`counties.view`)
and invoices (`invoices.view` and `pricing`, matched by number or by every client a word names,
whether or not the caller holds `clients.view`). A kind the caller may not search is `null`, with
no count and no hint. Each group is the records every word found, at most five hits, and its total.
Lender words name orders without a visibility check, so their order ids pass through
`visible_order_ids` before they reach the orders search. The filters are the browser's reading of
section 8 of the search spec: `rush`, `due`, `received` (`yesterday` or the latest such weekday
before today, in the staff zone), `with`, `holder` (the first person by name with an account
whose name starts with every word; naming nobody answers no orders) and `stage`. When every group
is empty and a word has four or more letters and no digit, the search runs again with trigram
matching (`fuzzy`), keeps only hits holding a word within one edit of a typed word (two from seven
letters, `core.words.closest`) and lists each correction in `corrected`. On leave today shows on a
person only to holders of `leave.view` or `leave.approve`, and is otherwise `null`. Search never
selects or matches pay, bank, ID numbers, CTC, contact details or leave reasons, and no hit
carries money except an invoice's amount.

### The contract

FastAPI generates OpenAPI 3.1. Operation ids are `<tag>_<function>` (`orders_finish_stage`), so
every route carries its module's name as its tag (building the app fails without one), and every
operation declares the ten problem responses (400, 401, 403, 404, 409, 410, 413, 422, 429, 500) with the `ProblemOut` schema as
`application/problem+json`. Every path begins `/api/`, `/public/v1/`, `/hooks/v1/` or `/health/`.
Tests check all three.

`uv run python scripts/contract.py` writes `contracts/openapi.yaml` at the repository root, and the
test gate fails when the committed file differs from the app. CI runs oasdiff (pinned by digest)
against the contract of the pull request's base, or of the commit before the push, and fails on a
breaking change; a base that cannot be found fails the step rather than skipping it. Schemathesis generates
requests for every operation in-process, against the test database. A rule the contract cannot
state answers 422 to a request the schema allows (the 366-day issue window of
`/api/invoices/matrix` and `/summary` spans two fields), so such a route is on the fuzz's list of
operations allowed to refuse valid data in `tests/api/test_contract.py`. A published `pattern` names
the characters it refuses rather than using `\s`: the server matches with Rust's Unicode classes,
the fuzzer generates as if `\s` were ASCII and the front end reads the pattern as ECMA-262, so
`\s` means three different sets (the email pattern refuses `@`, the C0 and C1 controls, space,
no-break space and the Unicode spaces by code point). A text field the schema trims
(`strip_whitespace`) is stored as the schema left it; a service never trims it again, since
Python's `str.strip()` also removes separators such as U+001F that the schema keeps, which turned
a valid one-character name into an empty one the table refuses. oasdiff counts a value added to a
response enum and a pattern added to a request field as breaking, so a published enum or field
never grows that way: a new state is a new field. Work marks are stored as order events (`Logged.WORK_STARTED`,
`WORK_STOPPED`) but left out of an order's published history, whose `EventKind` keeps its seven
values; the work desk and time worked read them. A candidate marked withdrawn (decision U3) is
closed out as `rejected`, with the reason, `left_stage` and reopening as for a rejection, and
`withdrawn_at` and `withdrawn_by_id` set; the event history still records the move as
`withdrawn`. Dates in `leave`, `attendance` and `recruitment` publish as plain `format: date`, as
they always did, while the server refuses a date outside 1900 to 2200 with 422 like every other
`IsoDay`. Reads of one's own attendance (`days`, `late`, `punches`) name no `staff_member_id`, as
leave's do; naming a person needs `view` unless it is the caller, and an account with no staff
record that holds `view` may name anyone it can see. The front end generates its client and types
from the committed file (`web` task A1).

## 12. Time and money in rules

### Time zones

Every company has two zones, stored in `company` settings as IANA names:

- `staff_tz`, `Asia/Kolkata`: shifts, punches, late marks, attendance days, leave days, payroll
  periods, daily targets, `planned_on`.
- `client_tz`, `America/New_York`: order receipt days, SLA due dates and checkpoints, business
  hours for the SLA clock.

The offset between them is 9.5 hours in summer and 10.5 in winter; it is never written as a
number. Rules receive `now` and any `on` date as arguments; `datetime.now()`, `date.today()`,
`time.time()`, `uuid4`, `uuid7` and `random` are banned in `rules.py` by lint. A shift is a start
and a duration, so a 15:30–00:30 shift works across midnight. A duration in days is calendar
arithmetic in a zone, never multiples of 86,400 seconds.

The SLA clock is round the clock by default. A company may switch `sla_settings.clock_mode` to
`business_hours`: working time is the daily window between `business_start` and `business_end` on
the working weekdays, read in `client_tz`, minus the `client` holidays; `staff` holidays never
move a deadline. A pause counts the working time between `paused_at` and the move out, so a
weekend hold costs nothing in business mode and its wall time in the round-the-clock mode.

Pausing and returning are two separate things on an order. `resume_status_code` is set whenever
an order moves from the main chain into any exception status, is kept while it moves from one
exception to another, and is cleared only on a return to the main chain, so an exception whose
`pauses_clock` is off never strands the order. `paused_at` is the pause: entering a pausing status
from a non-pausing one starts it, leaving for a non-pausing status ends it and credits the time,
and moving between two pausing statuses leaves it running.

An order's details beyond pricing and the clock are plain data. `orders.edit` (admin and lead)
changes the file number, the property address, parcel, effective date, instructions and the
buyers and sellers (`order_parties`, a name and a role each) under the same stale-status and
version check as a move, and refuses Sent and Canceled; client, product, tier, county and the
received time stay fixed because price, due date and placement are worked out from them. Each edit
adds a `changed` event naming the fields. A note (`order_notes`) needs `orders.work` reaching the
order: at own scope only on an order where the person holds or finished a stage, wider on any order
they see (403 `orders.not_your_order` otherwise); only the author removes one. Charges (`order_costs`, `orders/charges.py`, migration 0066) show to
everyone who reaches the order, read-only viewers included, description, amount and `billable`
included, as does the `amount` of their activity entries (owner, 18 Nov 2026, confirmed 20 Nov);
the fee, rates, price and invoices stay behind `orders.fees` as before. A charge is recorded by someone with
`orders.charges` reaching the order (at own scope: holding the current stage, 403
`orders.not_your_stage` otherwise) or with `orders.fees`; it has no limit, status or approval and
never moves the order. Only `orders.fees` records one as not billable. The recorder holding the stage, or a fees holder,
removes one. Nobody adds or removes a charge on a Sent or Canceled order (422
`orders.charges_closed`): a delivered order is the one invoices draft, and a reopen is refused while
it is invoiced, so a charge never changes after it is billed. A billable charge becomes its own
invoice line at cost when the order is drafted, read under a share lock; the line carries no
`order_id`, because `invoice_lines` keeps one line per order for the fee, and names its charge in
`cost_id` (unique, migration 0068), so a charge is billed once and a void frees it for the next
draft. Charge lines stay out of `by_product`; the unbilled list (`charges`), the to-bill amounts and
the billing glance count fee plus billable charges. A move to Sent records `delivery_method` (email by default, or Qualia or
Titleflow); reopening clears it.

A stage's holder says they are working it with `POST /orders/{id}/stages/{stage}/start` and stops
with `/pause` (`orders/work.py`). Start needs `orders.view` and `orders.work` reaching the order,
the caller to hold the stage (403 `orders.not_your_stage`) and the order to be on that stage, not
paused (409 `orders.stage_not_current`); a second start is a no-op. The mark is
`order_stages.working_since`: at most one per person (`uq_order_stages_working`), never on a
finished or unheld stage (`ck_order_stages_working_needs_holder`). Nobody stops another person's
mark by hand; every write that takes the stage away ends it through `stop_marks()` with a
`StopReason`: `switched` (they started another), `paused`, `finished`, `held` (the order went to an
exception status), `moved` (it moved off the stage any other way), `cancelled`, `reassigned` and
`unassigned`. Checking out queues `orders.stop_work` (attendance may not import orders), which ends
the person's mark with `checked_out` at the check-out time; the next check-in queues it too, so a
mark left open by someone who never checked out ends with `shift_ended`, counted only up to their
last punch. `GET /orders/time-worked` sums the `work_stopped` spans by person and stage (seconds,
spans, orders) over IST days, a span counting on the day it ended; it follows the quality rule
(`person_scope()`): `quality.view` reads anyone, everyone else only themselves. Each start and stop is an order event (`work_started`, `work_stopped` with the stage,
the worker, when it began and the seconds worked), so time spent is the sum of the stops and needs
no table of its own.

`GET /orders/desk` (`orders/desk.py`) is the work desk: who is working on what, today. It needs
`orders.view`. Who is listed follows the role: everyone sees themselves; a member of a department
that sees a stage (`stage_access`, `sees`) follows the members of the departments that work it, with no extra permission; `assign.view` at department scope
adds the viewer's own departments, and at company scope every department. `department_id` narrows
to one of those (403 `orders.desk_not_yours` otherwise). Each person's state is
`rules.desk_state()`: `working` with a mark, else `leave`, else `off` when not on the clock
(`attendance.on_the_clock`), else `done` with nothing waiting, else `idle` when nothing happened
for `IDLE_AFTER` (30 minutes) since the later of check-in and their last order event today, else
`waiting`. The desk carries the order number, address, stage, since and checkpoint of the mark,
the last action, and counts (to do on the stage the order is on now, behind its checkpoint,
finished today); never fees, punch locations or the kind of leave.

The credit is worked out with the clock in force when the pause started. Starting a pause stores
that clock (mode, business hours, working days, client holidays and zone) in `orders.pause_clock`;
the resume reads the working time and pushes `due_at` and the unfinished checkpoints with that
snapshot, so changing the settings or the holiday list during a pause cannot change what it
costs. `orders.paused_working_seconds` adds up every credited pause; the SLA standing subtracts
it from both the time used and the window, so a long hold does not make an order look at risk.
A window of no working time reads as on track until the order is late.

An order is dated in one zone: the client's own `clients.timezone` (it defaults to New York).
The rate card is chosen by the order's receipt day in that zone, the due date, the checkpoints
and the standing use the same zone, and the zone is stored as `orders.deadline_zone` so a later
change to the client does not move deadlines already promised. The company `client_tz` still
sets the zone shown with the clock settings and the zone of the holiday calendar. Arithmetic on
instants is always done in UTC, so a value that carries a zone cannot shift an hour across a DST
change. `received_at` may be at most 7 days back unless the caller holds `orders.backdate`, can
never be before 2000, and can never be in the future.

A stage finishes when the order enters a status that belongs to a later stage, or Sent. WIP
(search started) belongs to Search and Upload (RTS uploading) belongs to RTS, so moving
Search to WIP or RTS to Upload finishes nothing, and Search finishes on entering Search QC. A
move back into an earlier stage reopens that stage and every later one.

A cancel keeps the main status the order left in `resume_status_code` (its status, or the one an
exception would resume to), and ends a running pause with its credit like any other move out of a
pausing status, so an order canceled on Hold or a held Doc Req comes back with the paused time
added; the time it spends canceled is not credited (open decision 5). `orders.reopen` brings a Sent order back on any main status (the last
by default) and a Canceled one on the status it left or an earlier one (that status by default;
409 `orders.reopen_forward` past it; with none on record, only the first), never forward and never
into an exception. The reopen clears the cancellation fields, whose reason and note stay on the
`cancelled` event, reopens the target's stage and every later one, and re-places them under the
assignment lock.

An attendance day is the staff-zone date of the shift's start. A punch is stored with that `work_on`: the nearest rostered shift whose window, widened by four hours on each side, holds the moment, else the staff-zone date of the punch. Worked minutes, late minutes and overtime are computed from the punches and the roster on read and never stored.

### Rounding

Every rounding in a rule names its rule from `core.money`:

| Rule | Does | Used for |
| --- | --- | --- |
| `USD_CENTS` | half up to 0.01 | invoice amounts, fees, costs |
| `INR_RUPEE` | half up to 1 | salary components, EPF, tax |
| `INR_UP` | up to the next rupee | ESI contributions |
| `INR_TEN` | half up to 10 | taxable income |

Components are rounded and then summed, in the order the rules state. Every rate, ceiling and slab
comes from the effective-dated statutory tables in `payroll`, never from code, and each is confirmed
with the payroll provider or CA before go-live (`TASKS.md`, "Payroll and statutory facts").

Payroll rules the code states (BE-27):

- A rate row is `(kind, state, effective_on)`; the row in force on the last day of the month is used,
  and a month with no row for a needed table is refused (409 `payroll.rate_missing`) rather than
  computed with a default. Each row carries `confirm_with_ca`, which editing raises again.
- One function (`pay.compute`) builds a payslip from `Inputs`. A draft run calls it on every read; approval
  calls it once and freezes the inputs and outputs, so a snapshot can be audited by re-running the
  same inputs. Nothing else computes pay.
- ESI coverage is decided when a contribution period (Apr to Sep, Oct to Mar) starts, from the structure
  gross, and is read back from the first payslip of the period afterwards.
- TDS is the projected annual tax less tax already deducted, over the months left in the financial
  year; earlier months not yet approved are assumed at the structure gross and listed in the snapshot.
- A payslip, its document and an exported file are append-only; an approved run and an approved
  settlement are frozen by triggers; the bank file shows sealed numbers only to a caller with
  `people.pay.view` and a step-up, and logs that it did without logging a number.
- Nobody approves an adjustment or a settlement that pays them (`core.floors.own_request`, checked
  against the account and the staff id). A run's ordinary salary lines are not an adjustment: an admin
  who is also on the payroll may approve the month, because otherwise a one-admin company cannot run
  payroll. An approved reimbursement claim of the month counts as an extra that pays its claimant.
- Nobody approves a run they prepared or changed (`core.floors.own_work`, decision 33): the
  creator of the run and everyone who added an adjustment to it are its workers.
- A reimbursement claim goes to the first pay month still open: the earliest month with a draft
  run up to the staff-zone month, otherwise the staff-zone month moved past every approved or
  published one. It is decided once, by someone other than the claimant, while that month's run is
  still a draft or not yet made; once the run is approved the claim is settled and is filed again
  for the next month. A leaver is out of the runs from their settlement month on, so the settlement
  pays their approved claims of that month (unless its approved run already paid them) and of every
  later month.
- A payslip figure is stored as `numeric(14,2)` and shown as `Money`, both under 10^12. So one
  person's adjustments and approved claims for a month stay under 10^11 (409
  `payroll.extras_too_large` when an adjustment is added or a claim approved), which leaves room for
  a salary of any `Money` CTC. Amounts in words go past a thousand crore by naming crores of crores
  ("One Lakh Crore").

## 13. Porting the TypeScript rules

The rules in `web/src/domain` (6,118 lines in 61 files) are not pure: nearly every function reads a
module-level store, the seed arrays or the pinned clock. Only `people/celebrations.ts`,
`people/people.ts`, `payroll/amountInWords.ts`, `payroll/fiscalYear.ts` and most of
`loans/loans.ts` take everything as arguments. The port therefore turns every hidden input into an
argument, and splits the work in three:

| Tier | Modules | Approach |
| --- | --- | --- |
| Port | people validation and celebrations, amount in words, fiscal year, loans, invoice date ranges, lead staleness, quality statistics, qualification, rule text, permission checks | golden files must match exactly |
| Port with explicit inputs | payroll (structure, payslip, settlement), leave (check, balance), attendance, SLA plans and checkpoints, status moves, ratings, company settings | golden files, with the defects below fixed on purpose |
| Redesign from a specification | the assignment engine, the order pipeline, the flows that do not exist yet (section 3) | written to a spec agreed in BE-15 and BE-17, with its own tests; no parity |

The tier of every exported function, and the golden file or reason behind it, is in
[`docs/rule-port.md`](docs/rule-port.md).

### Golden files

The tests that covered these rules (57 files, 7,167 lines) were removed in `d941705`; the last
commit that has them is `d941705^`. They are imperative, not tables, so they are not converted by
hand. `scripts/export_goldens.ts` runs the TypeScript functions at `d941705^` in Node over fixed
inputs (a pinned `now`, a fixture company) and writes `tests/golden/<module>/<function>.json`, a
list of `{input, output}` cases. The seed-wide checks become per-record cases: a payslip for every
person and month, a pool for every order and stage. Pytest parametrises over the files.

`scripts/goldens.sh` runs the exporter against a worktree of `d941705^` and commits the output,
so pytest never needs node. The assignment goldens are the exception: the seed engine was changed
with the backend (one department, product list for Search only), so
`scripts/export_assignment_golden.mjs` loads `scripts/goldens/assignment.ts` through Vite against
the repository's own `web/`. `tests/golden/test_golden.py` calls the Python port through
`tests/golden/adapters.py` for every file; a file with no adapter fails the suite unless it is listed
as pending with its reason.

Normalisation: dates and instants as ISO strings, money as strings, ids as strings. A case whose
Python result is meant to differ carries `python` (the expected value) and `why` (the defect it
fixes) beside `output`, so every divergence is written down where it is tested.

### Defects fixed on purpose

- `toIst()` adds a fixed 9.5 hours, wrong in winter; zones come from `zoneinfo`.
- `worked()`, `lateBy()` and `restCheck()` use same-day arithmetic, so the overnight US shift works
  0 hours; shifts become start plus duration.
- JavaScript's `Math.round` rounds halves towards +∞ (−2.5 → −2) and `Math.round(n*100)/100` turns
  1.005 into 1.00; `Decimal` with the named rules replaces both.
- Leave accrues over the calendar year while the fiscal year starts in April; the leave year
  becomes a policy setting.
- A closed pay run reads the live overtime rate, attendance, claims and arrears; all of them are
  frozen in the run.
- `compOffEarned` reads the seed instead of the live requests.
- A cancelled order is not "done" and counts as late; cancellation becomes terminal for moves,
  and only a reopen brings the order back, on the stage it left or an earlier one.
- The SLA pause for exception statuses is configured and never applied; it is applied.
- `previewAssign` checks availability now while `runDay` checks it at receipt; one rule takes
  `on: date`.
- Two definitions of a person's load disagree; there is one, per person per staff-zone day.
- A daily target of 0 makes the engine's sort key NaN; it is guarded.
- `wouldSelfReview` reads the global QC pairs and ignores the context it is given.
- `setRunState` does not check the state it moves from.
- New ids are "highest + 1" or list length, which collide under concurrent writes; ids are UUIDv7
  and numbers come from counters.
- User-defined "block", "prefer" and "cover" assignment rules are stored and never executed;
  BE-17 runs block and cover, and prefer was dropped (section 6, the assignment engine).
- The web treats the `upload` status as past every stage (`PAST_EVERY_STAGE`), so an uploading
  order has no current stage there. The workflow gives `upload` to the RTS stage
  (`STAGE_OF_STATUS`), and the server follows it: the RTS holder sees an `upload` order under
  `mine_now`, not `finished`; with nobody on RTS it shows under `nobody`. The order list's holder,
  `nobody`, `with` and staff views use that map, and the web's seed path aligns to it.
- The web splits the due windows (`today`, `later`) at the browser's day; the server splits them at
  the end of the staff zone's day (`company_settings.staff_tz`), which is the same day for every
  staff member today. `docs/open-decisions.md` asks the owner whether the client's day should
  count instead.

## 14. Tests

### How the database is set up

- One PostgreSQL container per test session (testcontainers), migrated once by a non-superuser
  owner role. When the suite grows enough to need pytest-xdist, each worker will clone a migrated
  template instead; until then a template buys nothing.
- Every test connects as the app role, creates a fresh company through the provisioning function,
  and commits for real. Row-level security keeps the tests apart, so there is no truncation and no
  rollback trick; a rollback per test would hide a missing tenant setting, the bug these tests
  exist to catch.
- One event loop for the session (pytest-asyncio with session loop scope).
- The clock is controlled with time-machine; rules take `now` directly.
- `run_jobs(tenant)` runs the company's queued jobs in order, so a test can follow a command
  through its side effects.

### What each module tests

- `test_rules.py`: golden cases and Hypothesis properties (rounding never drifts, a transition
  table has no dead ends, a due date never falls in a pause).
- `test_service.py`: commands against the real database: permissions, refusals, the rows written,
  the jobs queued.
- `test_router.py`: status codes, the error body, fields hidden without `pricing`.

### Across modules, by marker

- `concurrency`: the races in section 6, run with `asyncio.gather` behind a barrier.
- `security`: for every company table, a read and a write from another company fail; the
  sign-in suite from `TASKS.md` (pytest, Playwright, OWASP ZAP).
- `jobs`: every job run twice, and a job failing between its steps.
- Preview parity: one test per preview endpoint.
- Schemathesis against the whole API.
- `tests/migrations/`: pytest-alembic, upgrade from the previous release's schema with data,
  old code against the new schema.

Nothing mocks PostgreSQL. The things that go wrong here (policies, locks, constraints,
transactions) are PostgreSQL's behaviour.

## 15. Operations

- **Logs.** structlog over the standard `logging` module, so library and uvicorn lines share one
  format: JSON in staging and production, plain text in development and tests. The request
  middleware binds `request_id`, the `Command`/`Query` dependencies bind `tenant_id` and
  `user_id`, and the job wrapper binds `job`, `job_id` and `tenant_id`, through structlog's context
  variables. `scrub()` replaces the value of any key named in `observability.SECRET` (passwords,
  `otp`, `code`, `recovery_code`, `reset_code`, tokens, cookies, `pan`, `aadhaar`, bank details, `database_url`) at any
  depth, and any key ending `_token`, `_secret`, `_password`, `_key` or `database_url`, in logs,
  Sentry events and Sentry transactions alike. uvicorn's loggers are routed through the same
  format; httpx2 logs only warnings, because its request lines carry URLs such as the Have I Been
  Pwned range, the first five characters of a password's SHA-1. The engine hides bound SQL parameters from its errors; PostgreSQL's own message can still
  quote a value it could not parse, so database errors in logs are treated as sensitive.
- **Traces.** When `TITLECRM_SENTRY_DSN` is set, Sentry's OTLP integration receives OpenTelemetry
  spans from FastAPI and SQLAlchemy; carrying the trace into jobs and outside calls comes with the
  first job that makes one (BE-24, BE-31).
- **Errors.** Sentry only when `TITLECRM_SENTRY_DSN` is set, with `include_local_variables=False`,
  `send_default_pii=False` and the same `scrub()` as `before_send`. Expected conflicts are 409s and
  never reach Sentry as errors.
- **Metrics.** Request latency by route, queue delay and failed jobs by task, database connections,
  slow queries from `pg_stat_statements`.
- **Health.** `/health/live` answers while the process runs. `/health/ready` answers 503 with
  `database_unreachable` or `migration_pending` unless the database answers and its revision is at
  or past `database.SCHEMA_REVISION` (which a test holds equal to the newest migration): a database
  already migrated for the next release keeps the running one ready, so a release never drains the
  fleet. Readiness counts against the flood limit; liveness does not, and neither names the
  revision. `/docs`, `/redoc` and `/openapi.json` are served only in development and test.
- **Uvicorn.** uvloop, `--timeout-graceful-shutdown 30`, `--timeout-keep-alive 75` (longer than a load balancer's usual 60 s idle
  timeout), `--proxy-headers`, and `FORWARDED_ALLOW_IPS` set to the load balancer's range so the
  client address the flood limit and the sign-in failure limit count is the real one. Staging and
  production refuse to start with it unset or containing `*`; `127.0.0.1` suits a proxy on the
  same host.
- **Chat stream.** Each API process holds one `LISTEN` connection on
  `TITLECRM_LISTEN_DATABASE_URL`, a direct connection, since `LISTEN` does not survive transaction
  pooling. The edge serves HTTP/2, so one stream per browser does not use up the six connections
  HTTP/1.1 allows per origin, and the proxy's idle timeout is 60 s or more (the stream pings every
  25 s). `GET /api/chat/stream` sends `wake` (ids only: `k` kind, `c` conversation, `a` author),
  `resync` (first, on open, and whenever the hub lost track), `ping` and `close`; `id:` counts per
  stream and `Last-Event-ID` is ignored, because the client resumes from its sync cursor. It holds
  no transaction: `identity` checks once at open, and `identify(request, touch=False)` again only
  at the session's end or idle deadline, so a stream never keeps a session alive. A `chat_access`
  notification (session revoked or signed out, permissions changed, company suspended) ends it at
  once, and the client's reconnect settles access. It is left out of tracing.
- **Shutdown.** uvicorn runs the lifespan shutdown only after open connections close, so the hub
  also wraps uvicorn's SIGTERM and SIGINT handlers: on the signal every stream gets `close` with a
  `retry:` of 1–5 s, jittered, and ends, and clients reconnect to the next instance. Deploys run
  uvicorn with `--timeout-graceful-shutdown 30` (the image's command does), which bounds the wait
  for anything still open.
- **Uploads.** The API refuses a body over 1 MiB with 413, by its declared length or while it
  streams; the proxy should refuse earlier.
  Files go from the browser to storage through pre-signed URLs; the API records the key.
- **Backups.** Point-in-time recovery on the managed database, and a restore rehearsed every
  quarter onto a scratch instance, with the time it took written down.
- **Alerts.** Stuck or failed jobs, webhooks unhandled after 10 minutes, security-log anomalies,
  readiness failures, slow queries past a threshold.
- **Secrets and supply chain.** Secrets from the secret store, rotated; uv's cooldown on new
  releases, a hashed lockfile, osv-scanner, gitleaks, zizmor, SBOMs, actions pinned by SHA
  (`TASKS.md`, stack table).

## 16. What enforces what

A rule that only lives in this file will be broken. Each rule below has a check that fails CI.

| Rule | Check |
| --- | --- |
| `core` imports no module; `infrastructure` imports only `core`; rules import no ORM, Pydantic, web framework or outside client | import-linter contracts in `pyproject.toml` |
| Group directions; other modules reached only through `__init__.py` (`reports` may also read `models.py`); `infrastructure` only from `jobs.py` and outbound modules, plus the one synchronous call from `auth.passwords` to `infrastructure.pwned` (a password cannot be queued); business modules import exactly what they declare; no cycles | `tests/architecture/test_modules.py`, reading the import graph with grimp against `dependencies.py` |
| No clock, random or id generation in rules | ruff banned-API settings scoped to `**/rules.py` and `**/rules/` |
| Every public service or query function calls `ctx.require()` (or `require_member()` or `require_self()`) first, except those other modules call through `__init__.py`; every `ctx.require()` names a catalog capability as a literal and every `ctx.scope_of()`, `permissions.scoped()` and `permissions.covers()` a catalogue permission; no new `in ctx.capabilities` test outside `permissions` beyond the files allow-listed in `HAND_WRITTEN_SCOPE`; exported functions return no ORM objects; every exported name has an outside caller | `tests/architecture/`, reading the source with `ast` (the capability check also reads `capabilities`) |
| Every order write checks the actor (assignment to the stage or a lead capability), not only that the order is visible | `tests/architecture/test_source.py` (calls to the actor checks in `orders/service.py`, `work.py`, `charges.py`) and `tests/flows/test_orders_read_all.py` (one refusal case per write route) |
| Every job name passed to `defer` is registered; job arguments are the allowed types | `tests/architecture/` (from BE-05, which writes `defer`) and a runtime check in `defer` |
| Row-level security enabled (not forced) on every company table with exactly the tenant policy, `USING` and `WITH CHECK` alike; views run with the caller's rights; every function pins its `search_path` with `pg_temp` last; composite foreign keys; unique keys lead with `tenant_id`; the app role owns nothing and cannot bypass; frozen tables and the two logs take only `INSERT` and `SELECT`; `SECURITY DEFINER` functions match the allowlist; no `timestamp without time zone` | `tests/architecture/test_catalog.py`, reading the models and the PostgreSQL catalog |
| `reports` never writes | its transactions are read-only; PostgreSQL refuses the write |
| No outside call inside a transaction | the check in every `infrastructure/` client |
| No stale or broken API contract | the export check and oasdiff in CI |
| Safe migrations | `tests/migrations/`: pytest-alembic and Squawk, in the test gate |
| No code comments or docstrings | `tests/architecture/test_source.py`, reading tokens and the syntax tree of every file in `backend/`; the web hygiene test covers `web/` |

## 17. Not doing, and why

| Not doing | Because |
| --- | --- |
| Repository classes | SQLAlchemy's session already is the data-access layer; a repository per table adds a file and an indirection per query |
| A unit-of-work wrapper | the session is the unit of work; the request dependency owns the commit |
| A dependency-injection container | FastAPI's `Depends` covers the request; the job wrapper covers jobs |
| An event bus | section 3: it hides control flow and adds nothing to direct calls and queued jobs |
| Microservices | one team, one database, 9,000 orders a day; every split adds a network hop row-level security cannot follow |
| Redis, Kafka or another broker | Procrastinate on PostgreSQL gives transactional queueing, which a broker cannot |
| A cache or read replica | the reads are small indexed queries; a cache is another copy that row-level security does not govern |
| Materialized views | PostgreSQL cannot put a row-level policy on one, so it would leak across companies |
| `SERIALIZABLE` isolation | retry loops around every command for races that locks and expected states already handle |
| A state-machine library | the order pipeline is a transition table in `orders/rules.py`: plain data, easy to read and test |
| tach | import-linter already enforces the boundaries; revisit if CI time becomes a problem |
| A role that bypasses row-level security | the allowlisted functions do the few cross-company reads without exposing everything |
| A separate scheduler process | Procrastinate's periodic tasks run in the workers without duplicates |
| Architecture decision records in `docs/adr/` | the decisions are in `TASKS.md` and the reasons are in this file; a third place would drift |

## 18. Left to product decisions

The architecture does not decide these; the tasks that depend on them wait for the owner.

- Who approves leave, overtime, corrections, swaps, loans, payroll and publishing (BE-09, BE-25 to
  BE-28).
- The conflict rule for a person in several departments (BE-09).
- One invoice per delivered order or one per client per month, and how invoices reach clients
  (BE-22).
- Business hours and whose holidays drive the SLA clock (BE-16).
- The custom assignment-rule grammar, the salary-file banks, where the on-time target is set,
  client document formats (BE-17, BE-27, BE-21, BE-19).
- Hosting (BE-11), which decides the key service, the secret store, object storage and the write-
  once log storage.
