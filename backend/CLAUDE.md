# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in `backend/`, the
production API (the root `CLAUDE.md` maps the rest of the repository).

# Title CRM backend

Python 3.14, FastAPI, SQLAlchemy 2.1 async on psycopg 3, PostgreSQL row-level security,
Procrastinate jobs. The skeleton (BE-01) is built; the database, jobs and modules are not. `TASKS.md` holds the task list, the settled decisions and
the library pins; start a task only when asked, and do the tasks it depends on first.

## Read `ARCHITECTURE.md` first when you

- add or split a module, or make one module call another: sections 3 and 7;
- add a table, a column or a migration: section 5;
- write a command, a preview or an endpoint: sections 4 and 11;
- add a job, a webhook or anything that calls an outside system: sections 7, 8 and 9;
- touch locking, numbering or anything two people can do at once: section 6;
- port a rule from `web/src/domain`: sections 12 and 13;
- write tests: section 14.

It is the single source for the design. When the code needs a rule it does not state, add the rule
there in the same change.

## Every change

- A table declares its access and audit with `table_args()` or `company_table_args()`, and its
  migration applies the same with `migrations/helpers.py` (`company_table()` for the common case).
- Code goes in the module that owns the table it writes. Another module is reached through its
  `__init__.py`; an upward or undeclared call is a queued job (`core.jobs.defer`).
- A request text field is `core.schemas.Text`, never a bare `str`.
- A route takes `Command` (a write) or `Query` (a read-only transaction) from
  `core/dependencies.py`, and passes the context to one service or query function.
- A service function starts with `ctx.require(...)`, never commits, and returns a schema built
  before the commit; a public `queries.py` function starts with `ctx.require(...)` too. The
  capability is a literal from the `capabilities` catalog (a new one arrives in a migration through
  `helpers.add_capabilities()`). A function another module calls through `__init__.py` skips the
  `require`: the caller's command already checked (`ARCHITECTURE.md` section 3).
- Rules in `rules.py` take frozen dataclasses and `now`, and return a change or a `Refusal`. They
  import only the standard library, `core.money`, `core.dates`, `core.refusal`, `core.words` and
  `core.floors` (the three hard floors, which no grant lifts).
- Outside systems are called only from `jobs.py` and the outbound modules, with no transaction
  open.
- Money is `Decimal` with a named rounding rule; moments are `timestamptz`; dates stay dates; the
  two zones are `Asia/Kolkata` (staff) and `America/New_York` (clients).
- Tests run as the app role in a fresh company against real PostgreSQL. A behaviour change comes
  with the test that shows it.
- No comments in code. The only exceptions are the functional directives the root `CLAUDE.md`
  lists; a reason that needs writing down goes in `ARCHITECTURE.md`.

The checks in `ARCHITECTURE.md` section 16 enforce these; when one fails, change the code, not the
check.

## Commands

Run everything from `backend/` with uv 0.12.18 or newer (`uv self update`).

| Command | Does |
| --- | --- |
| `uv sync` | installs the locked dependencies, dev tools included |
| `uv run uvicorn titlecrm.main:app --reload` | the API on port 8000 |
| `uv run procrastinate --app=titlecrm.worker.app worker --queues=default` | a worker; `--queues=pdf --concurrency=1` for the PDF worker |
| `docker build -t titlecrm-backend .` | the one image; its default command is the API |
| `uv run prek install` | the pre-commit hook for `backend/` (ruff, Pyrefly, import-linter) |
| `uv lock --upgrade` | moves every pin forward, within the 7-day cooldown |
| `uv run python scripts/contract.py` | rewrites `contracts/openapi.yaml` after an API change |
| `uv run alembic upgrade head` | migrates the database `TITLECRM_OWNER_DATABASE_URL` names; the release step |
| `uv run alembic revision --rev-id 0002 -m "add x"` | a new revision, written by hand |
| `uv run python -m scripts.seed --company keystone --scale small` | seeds a demo company through the services; `--scale design` for the full figures; never production, passwords only in development and test |
| `uv run python -m scripts.intake_send --company keystone file.eml` | feeds a raw message through email intake for one company and prints the draft; development and test only |

The gate, which CI (`.github/workflows/backend.yml`) runs on every change under `backend/`, then builds the image (CI runs `pytest` as five jobs, each with its own database container: the API contract fuzzing in `tests/api/test_contract.py` alone, and the other files split four ways):

    uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest

Settings come from `TITLECRM_*` environment variables (`core/config.py`); a missing or malformed one stops startup.
`TITLECRM_SESSION_SECRET` and `TITLECRM_PASSWORD_PEPPER` (secrets) sign the cross-site token and
pepper passwords; `TITLECRM_ALLOWED_ORIGINS` (a JSON list) names the front end's origins, and
`TITLECRM_PASSKEY_RP_ID` the passkey domain, which must not change once passkeys exist.
`TITLECRM_ALTCHA_ENABLED` (off by default in development and test, required in staging and production) turns on the self-hosted proof of work for sign-in and reset requests after `TITLECRM_ALTCHA_AFTER_FAILURES` (3) misses an hour; `TITLECRM_ALTCHA_COST` (1000) and `TITLECRM_ALTCHA_TTL_SECONDS` (300) tune it.
`TITLECRM_MASTER_KEYSET` (a Tink JSON keyset, a secret) opens the companies' encryption keys until
BE-11 binds the host's key service. `TITLECRM_APP_BASE_URL` (the front end's `https://` origin, no
trailing `/`) is where invite, reset, email-change and recovery links point; `TITLECRM_EMAIL_FROM`
and `TITLECRM_RESEND_API_KEY` (a secret) send auth mail through Resend. Without the last two, only
development and test send, to an in-memory console backend; staging and production refuse to start
the API or the worker without them. `TITLECRM_STORAGE_DIR` (default `var/storage`) is where the local-disk file storage keeps files; staging and production refuse to start on local disk unless `TITLECRM_STORAGE_ALLOW_LOCAL` is true. `TITLECRM_INTAKE_DOMAIN` (default `intake.titlecrm.localhost`) is the domain of the companies' intake addresses, and `TITLECRM_INBOUND_SIGNING_SECRET` (a secret) turns on `POST /hooks/v1/inbound/generic`, which answers 404 without it. `TITLECRM_RESEND_WEBHOOK_SECRET` (a secret, the `whsec_` signing secret of the Resend webhook) turns on `POST /hooks/v1/inbound/resend` the same way, and `TITLECRM_RESEND_API_KEY` fetches the received mail. `TITLECRM_PDF_READ_SECONDS` (60), `TITLECRM_PDF_READ_MEMORY_MB` (1024) and `TITLECRM_PDF_MAX_PAGES` (30) limit the child process that reads order PDFs and images. `TITLECRM_ANTHROPIC_API_KEY` (a secret, unset by default) turns on reading every intake mail, with its forms and scanned files, with Claude, on the model `TITLECRM_INTAKE_MODEL` (`claude-sonnet-5-5`); without it nothing is sent anywhere. The image carries LibreOffice, which converts Word order forms (`.doc`, `.docx`, `.rtf`, `.odt`) to PDF inside the reading child. `TITLECRM_LISTEN_DATABASE_URL` (defaults to `TITLECRM_DATABASE_URL`) is the direct connection the live listener holds, since `LISTEN` does not survive transaction pooling. `TITLECRM_SENTRY_DSN` is optional and turns on Sentry and tracing; `FORWARDED_ALLOW_IPS` (read by uvicorn, and by `core/config.py`) names the load balancer, and staging and production refuse to start with it unset or containing `*`.

The database tests start PostgreSQL 16 in Docker through testcontainers, so Docker must be running.

## Local development

`scripts/dev.sh` starts `compose.yaml` (PostgreSQL 16 on `localhost:5433`, Mailpit with SMTP on
`localhost:1025` and its inbox at `http://localhost:8025`), writes `.env.dev` with fresh secrets the
first time (git-ignored), migrates, and gives `titlecrm_app` a login, which BE-11 does in deployed
environments. `scripts/dev.sh company [slug name email name]` also provisions a company; its admin's
invite lands in Mailpit once a worker runs. Then, with `set -a; . ./.env.dev; set +a`, run the API
and a worker as in the table above. `TITLECRM_SMTP_URL` sends mail through SMTP in development only;
test keeps the in-memory console backend, and staging and production still need Resend.
