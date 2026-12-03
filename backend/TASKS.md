# Title CRM — backend tasks

The backend plan for an agent, written on 25 Sep 2026 from the owner's planning discussion (PRD review,
language choice, library research, sign-in design, architecture review). Nothing here is built yet.
The design the tasks implement is `ARCHITECTURE.md` in this folder. The frontend's own list is the root
`TASKS.md`; the repository map and cross-folder rules are in the root `CLAUDE.md`, and the front end's
invariants are in `web/CLAUDE.md`.

## How to use this list

- Work is `backend/` only, plus `contracts/` for the API contract. The backend takes over database
  migrations and the row-level-security script from `web/server` (see root `CLAUDE.md`).
- Start a task only when asked. Do the tasks a task depends on first.
- Status is one of: Not started, In progress, Blocked, In review, Done. Update it here when it changes.
- Build every task to `ARCHITECTURE.md`. A task that needs a rule the architecture does not state adds
  it there in the same change.
- The decisions below are settled; build on them rather than reopening them. Library versions are the
  pins researched on 25 Sep 2026: re-check the latest release and security advisories before installing.
- The owner gave Claude a free hand on library choices: when a new library is needed, research it
  (PyPI, GitHub, official docs, advisories), pick one with a pinned version and a named runner-up, and
  flag anything too new for production. Ask the owner only about non-library decisions (hosting, spend).

## Product context

- Title CRM is a multi-tenant B2B SaaS for US title-search and abstract companies whose production team
  (about 28 people per company) works from India. Scope document: `Title-CRM-PRD.pdf` (17 Sep 2026),
  written against the prototype.
- Modules: order intake from email (AI extracts fields; a person confirms, or the order is made by itself for a client an admin switched on); the order pipeline
  (Search → Search QC → Typing → Typing QC → RTS, with exception branches Doc Req, Hold, Fee Approval,
  Eff Date, Clarification, Canceled); a rules-based assignment engine; the SLA clock; invoicing in USD;
  leads; a full India HRMS (attendance, leave, payroll with PF/ESI/PT/TDS, payslips, statutory files,
  full-and-final, loans, petty cash, recruitment); county link monitoring; reports; integrations;
  company settings; a platform-owner console with plans and seats.
- Scale: about 90 orders a day per company, 5 stages each, up to about 100 companies. Users are mostly
  in India; data is hosted in the US.
- Current state: `web/` is the React 19 + TypeScript front end, running on bundled seed data. The
  business rules live in `web/src/domain` (6,118 lines in 61 files: assignment engine, orders,
  payroll, attendance, leave and more) and must move to Python. Their tests (57 files, 7,167 lines)
  were removed in commit `d941705` ("Keep only the repository-rule tests"); the last commit that has
  them is `d941705^`, and BE-10 reads them from there. The rules read module-level stores, seed
  arrays and a pinned clock rather than their arguments, so most of the port is a rewrite with
  explicit inputs, not a transliteration (`ARCHITECTURE.md` section 13).
  `web/server` is a Hono + Drizzle + Postgres RLS prototype API that the backend replaces;
  `web/server/db/rls.sql` is the row-level-security reference.

## Decisions (settled)

1. **Language: Python 3.14 with FastAPI.** The owner chose it. Research had scored TypeScript highest
   (8/10) because the rules could move to the server unchanged; FastAPI scored 6/10, mainly for the
   rule port. So the port is done with golden-file parity tests (BE-10).
2. **All business logic runs on the server.** Browser previews (new-order due date and price, payroll
   settings, leave "days would remain", loan limits) call server preview endpoints, so each rule has
   one implementation.
3. **Company isolation stays in PostgreSQL row-level security**, set per transaction.
4. **Sign-in is built in-house**, with accounts created only by an admin. No hosted identity provider
   (WorkOS was dropped: no client company needs SSO yet). SSO comes later through Keycloak as a broker.
5. **2FA is optional at launch, per company** (owner decision, 29 Sep 2026; it was "required for
   everyone"). Each company has a sign-in policy, `second_factor_required`, off by default: with it
   off, someone who has no second factor signs in with the password alone, and anyone may still set
   up an authenticator or passkey, which is then always asked for. An admin turns the policy on
   (`POST /api/auth/sign-in-policy/change`, capability `auth.sign_in_policy.manage`, step-up); from then on
   everything below applies. Requiring it for everyone is planned for a later version. Passkeys still
   ship at launch.
6. **Hosting is undecided but will not be AWS.** It must run an API container, a job worker and a PDF
   worker, managed PostgreSQL 16+ in a US region, and an S3-compatible bucket.
7. **Structure:** a modular monolith. One codebase and one image, run as the API, a default worker
   and a PDF worker. Twenty-three modules, one per business concept (tenants, auth, permissions,
   audit, company, staff, clients, counties, attendance, leave, loans, petty_cash, recruitment,
   payroll, sla, assignment, orders, intake, leads, invoices, notifications, integrations, reports),
   in dependency groups with declared edges and no cycles. Inside a module: `router.py` → `service.py`
   (permission, load, pure rules, write, queue jobs) → `rules.py` (pure) and `models.py`; other
   modules only through `__init__.py`. No repositories, unit of work, DI container or event bus.
   The full design, with the reason for each rule and the check that enforces it, is
   `ARCHITECTURE.md`.
8. **Frozen records:** approved pay runs, payslips and issued invoices are stored as immutable
   snapshots in insert-only tables; corrections are new rows. Store facts, outside identifiers,
   decisions and values a later rule change must not rewrite; compute display values at read time.
9. **Two time zones per company:** `staff_tz` (`Asia/Kolkata`) for shifts, attendance, leave, payroll
   and daily targets; `client_tz` (`America/New_York`) for order receipt and the SLA clock.
10. **Side effects are transactional jobs:** a job is queued on the same connection as the business
    write (Procrastinate), carries only typed facts, and calls outside systems with no transaction
    open. Outgoing email and webhooks keep a frozen payload so a retry sends the same content.

## Stack (pins as of 25 Sep 2026)

| Area | Pick | Notes · runner-up |
|---|---|---|
| Runtime | Python 3.14 (supported to Oct 2030), uv 0.12.19 (≥0.12.18) | Lockfile with hashes; `exclude-newer = "7 days"` cooldown against supply-chain attacks |
| Web framework | FastAPI 0.141.1 (pin exactly), Starlette 1.6.0 (pin `>=1.6.0` ourselves) | Uvicorn 0.54.0 `[standard]` (uvloop 0.22.1, httptools 0.8.0), Uvicorn's own worker supervisor, no Gunicorn · runner-up Granian 2.8.3 |
| Validation | Pydantic 2.13.5 only (no msgspec), pydantic-settings 2.15.0 | Request/response models separate from ORM models |
| Database | SQLAlchemy 2.0.54 (`>=2.0.54,<2.1`) until a 2.1.x patch release has aged, then 2.1 async, on psycopg 3.3.6 (`psycopg[c]` in production) | SQLAlchemy's own pool; psycopg_pool 3.3.3 only for Procrastinate; no pooler at launch, PgBouncer 1.26.0 in transaction mode later · runner-up asyncpg 0.31.0 |
| Migrations | Alembic 1.20.0 (sync psycopg in `env.py`, configured in `pyproject.toml`) | in-house helpers in `migrations/helpers.py` for row-level security, grants and the audit trigger, checked by the catalog tests; Squawk 2.65 and pytest-alembic 0.12.1 in the test gate · runner-up Atlas Pro |
| Jobs and schedules | Procrastinate 3.10.0 (`==3.10.*`) | Enqueue on the SQLAlchemy connection so jobs commit with the business write; cron is UTC-only; no dashboard · runner-up DBOS 3.1.0 |
| Permissions and audit | Built in PostgreSQL (no library) | See BE-09 · runner-up Cedar via cedarpy 4.12.1; OpenFGA 1.21.0 only if relationship-based sharing appears |
| API contract → React | FastAPI OpenAPI 3.1 → Hey API `@hey-api/openapi-ts` 0.99.0 (pin exactly; run with TypeScript 6.0.3, it crashes on TypeScript 7) | oasdiff 1.32.1 breaking-change gate (`review: false`), Schemathesis 4.28.0 in-process · runner-up Orval 8.37.0. The frontend list (A1) currently says openapi-typescript: reconcile in BE-04 |
| Money, time, calendars | stdlib `decimal` + PostgreSQL `numeric(14,2)`; `zoneinfo` + tzdata 2026.4 (pinned); Babel 2.18.0 for en_IN lakh/crore formatting | holidays 0.105 only as seed data for editable holiday tables; SLA calendar and payroll rules in-house; amount-in-words in-house · runner-up whenever 0.10.5 (inside the SLA engine only) |
| PDFs | WeasyPrint 70.0 + Jinja2 3.1.6 + pikepdf 10.13.0 (payslip encryption and merging) | Own worker process, concurrency 1 or a process pool, never threads; allow-list URL fetcher; no Ghostscript in the image · runner-up Typst |
| PDF reading | pypdfium2 5.13.0 (text, page images) and Pillow (images, built in BE-24); pypdf 6.19.0 (split, merge, decrypt) when needed | Run in isolated processes with time and memory limits; Claude reads scanned pages; OCRmyPDF 17.12.1 only if searchable archives are needed · runner-up docling 2.130.0 |
| Spreadsheets | XlsxWriter 3.2.9 (write, `strings_to_formulas=False`), python-calamine 0.8.2 (read) | openpyxl 3.1.5 only to fill existing templates; xlwt 1.3.0 only for the ESIC `.xls` file |
| Email | Resend (Python SDK 2.47.0) for sending and receiving | Templates: MJML via mrml 0.2.4 → Jinja2 → css-inline; parse inbound MIME with the stdlib `email` package, recursing into attached messages · runner-up Postmark |
| AI extraction | anthropic `>=1.8,<2` (1.17.0 locked), model `claude-sonnet-5-5` | Structured outputs (a JSON schema through the beta `messages.create`, the only one that takes `inference_geo`), inline PDFs, `inference_geo="us"`, cached static prompt, no agent framework; pydantic-evals 2.50.0 (dev) for accuracy · runner-up PydanticAI |
| HTTP and retries | httpx2 2.13.1 (≥2.12; the anthropic SDK uses it), stamina 26.1.0 (honours `Retry-After`) | Instrument httpx2, not httpx; don't use niquests |
| Integrations | Slack: slack-bolt 1.30.0 + slack-sdk 3.44.1; QuickBooks Online, Gmail (google-auth 2.58.1) and Microsoft Graph (msal 1.39.0): thin async clients on httpx2 | Zapier: REST-hook endpoints + zapier-platform-cli 19.1.0; outgoing webhooks: standardwebhooks 1.1.0, delivered by Procrastinate · runner-up Svix |
| Testing | pytest 9.1.1, pytest-asyncio 1.4.0 (one shared loop), testcontainers 4.15.0, polyfactory 3.3.0, hypothesis 6.168.1, schemathesis 4.28.0, inline-snapshot 0.35.4, time-machine 3.5.1 | Playwright and OWASP ZAP for sign-in end-to-end tests |
| Code quality | ruff 0.16.9, Pyrefly 1.3.1 with a committed preset, import-linter 2.15, prek 0.5.3 | runner-up basedpyright 1.40.1; re-evaluate ty when it reaches 1.0 |
| Observability | OpenTelemetry 1.44.0 / 0.65b0 (FastAPI instrumentation ≥0.64b0), sentry-sdk 2.70.0 with `OTLPIntegration` (≥2.63.0, `include_local_variables=False`), structlog 26.1.0 | runner-up Logfire 5.1.0 as backend |
| Field encryption | Tink 1.16.1: per-tenant keysets wrapped by the host's key service, HMAC lookup indexes | For PAN, Aadhaar, bank details and TOTP seeds; if the host has no key service, OpenBao or Infisical holds the master key · runner-up cryptography 50.0.1 AES-GCM envelope |
| Rate limiting | limits 5.8.0 (request floods only, in memory; Valkey later) | Login failure counters live in PostgreSQL (BE-08) |
| Secrets and supply chain | Infisical (unless the host has a secret store), read through pydantic-settings; osv-scanner 2.6.0 + Dependabot; syft 1.52.0 SBOMs; gitleaks 8.30.1; zizmor 1.30.1 | Pin GitHub Actions by commit SHA |
| Object storage | Any S3-compatible bucket (for example Cloudflare R2) | Client library to be chosen with the host (BE-11) |

**The cooldown decides the installed version.** `exclude-newer = "7 days"` resolves every pin to the
newest release at least a week old, so a pin published in the last week installs its predecessor
until it ages in. On 25 Sep 2026 that meant Procrastinate 3.9.0, Starlette 1.6.0, Uvicorn 0.53.0,
psycopg 3.3.5 and ruff 0.16.8; `pyproject.toml` pins with ranges that admit both, and `uv lock
--upgrade` moves forward on its own. Never exempt a package from the cooldown. The security
minimums below are uv `constraint-dependencies`.

**Security minimums:** Starlette ≥1.3.1, python-multipart ≥0.0.31, h11 ≥0.16.0, anyio ≥4.14.2,
uv ≥0.12.18, pyasn1 ≥0.6.4, cryptography ≥50.0.1, cbor2 ≥6.1.4, PyJWT ≥2.13 if ever used,
Authlib ≥1.7.1 when SSO arrives (1.8.0 moved to httpx2).

**Rejected, with the reason:** sqlalchemy-declarative-extensions (no row-level-security policies,
and a second declaration of grants beside the migration that the catalog tests already check);
SQLModel (cannot install with SQLAlchemy 2.1); Advanced Alchemy (open 2.1
bugs); sqlalchemy-tenants and fastapi-rls (wrong model or immature); alembic_utils (unmaintained);
pgroll and migra (stalled or deprecated); Celery, Dramatiq, SAQ, ARQ (Redis, no transactional enqueue;
ARQ maintenance-only); SQLAlchemy-Continuum (requires SQLAlchemy < 2.1); Cerbos (deny precedence wrong for
this model); Permit.io, Topaz, Casbin (vendor or maintenance risk); supa_audit (archived); PyMuPDF and borb
(AGPL); unstructured (no Python 3.14); marker (model licence); num2words (versions 0.5.15 and 0.5.16 were
malware); simpleeval and asteval (sandbox escapes; use cel-python if tenant formulas are ever needed);
python-quickbooks, google-api-python-client, msgraph-sdk (dormant, synchronous or oversized);
openapi-fetch and openapi-react-query (maintenance mode); Optic (archived); fastapi-users (maintenance
mode, stores raw tokens, no MFA); starsessions (session-fixation fix unreleased); passlib (unmaintained).

## Sign-in design (built in-house)

Baseline: OWASP ASVS 5.0.0 Level 2 plus 12 Level 3 items, with NIST SP 800-63B-4 supplying the
numbers. Every rule maps to GLBA (16 CFR 314.4), SOC 2 CC6/CC7, India's DPDP Rules 6–8 and CERT-In.

- **Accounts:** created only by an admin; no public sign-up. Email-first login, using a narrow
  `SECURITY DEFINER` lookup function because the tenant is unknown before sign-in. Every India staff
  member needs their own mailbox. An identities table (provider, issuer, subject) lets SSO be added
  later; SSO users are keyed by (issuer, subject), never by email. The session row records how the user
  signed in, and each tenant has a sign-in policy.
- **Passwords:** pwdlib 0.3.1 on argon2-cffi 25.1.0 / argon2-cffi-bindings 26.1.0. Argon2id with explicit
  parameters: 64 MiB memory, 3 passes, parallelism 4, 16-byte salt, 32-byte hash. Hash in worker threads
  behind `CapacityLimiter(4)`. Pepper: HMAC-SHA-256 with a key held in the host's key service, key version
  stored in the hash string (a small custom pwdlib hasher). Rehash on login with `verify_and_update` and a
  conditional UPDATE. Rules: NFC normalisation; 12–128 characters (owner, 7 Oct 2026); no composition rules, no expiry;
  reject context words (tenant name, "titlecrm", the user's name or email) plus digits and symbols;
  reject passwords in Have I Been Pwned (padded range API; if it is down, accept and re-check at the next
  sign-in); reject zxcvbn scores below 3 (zxcvbn 4.5.0 errors above 72 characters and keeps shared state,
  so lock around it); a @zxcvbn-ts/core 4.2.0 strength meter in React; disable the password after 50
  consecutive failures. Argon2id is not NIST-approved: record it as a documented deviation.
  Runner-up: cryptography 50.0.1 Argon2id. Better Auth hashes can be verified with `hashlib.scrypt`
  (N=16384, r=16, p=1, NFKC, `maxmem` ≥64 MiB), but no real users exist to migrate.
- **2FA:** optional per company until a later version (decision 5); with the company's policy on,
  required for everyone and no "remember this device" skip.
  - Passkeys at launch: `webauthn` (py_webauthn) 3.0.0 on the server, `@simplewebauthn/browser` 14.0.0
    in React. Require user verification and check the credential belongs to the user. Admins and
    platform staff must use passkeys or security keys. Freeze the passkey RP ID now. Before making passkeys
    mandatory for staff, test on the India production floor (phone passkeys need Bluetooth on the desktop;
    remote desktop and VDI need WebAuthn redirection). Runner-up: python-fido2 2.2.1.
  - Authenticator codes: pyotp 2.10.0 plus an in-house replay check (store the last accepted time step);
    seeds encrypted with Tink.
  - Recovery codes: 10 codes of 80 bits each, hashed with Argon2id.
  - QR codes: segno 1.6.6 as inline SVG. Code input: input-otp 1.5.0 in React.
  - No SMS (India requires DLT registration). Email codes are not a sign-in factor; an emailed recovery
    link valid up to 24 hours combined with the password is allowed.
  - Admin reset of someone's 2FA: identity check, an emailed link plus a code the admin reads out, plus
    the user's password. Resetting another admin's 2FA needs a second admin to approve.
- **Sessions:** server-side in PostgreSQL. A random 256-bit token; only its SHA-256 hash is stored.
  Cookie `__Host-Http-tcrm_sid`: Secure, HttpOnly, `SameSite=Strict`, non-persistent (it ends with the browser) unless "Stay signed in on this computer (up to 24 hours)" is on, when its `Max-Age` is the session's remaining life. A session is issued
  only after 2FA succeeds; a short-lived hashed login-challenge cookie holds the in-between state.
  Timeouts: 30 minutes idle (owner, 7 Oct 2026; a tenant may set 15 to 60), 24 hours absolute (owner, 20 Nov 2026); unlock after idle with the
  password or a passkey. Step-up re-authentication, valid 5 minutes, for approving payroll, revealing PAN,
  Aadhaar or bank details, and changing permissions. At most 5 concurrent sessions per user; background
  polling does not extend the idle timer; rotate the token at sign-in and on privilege change;
  sign-out-everywhere, a device list and admin revocation. Documented deviation (BE-09): a change
  to someone else's permissions does not rotate their token. Capabilities are resolved on every
  request, so a grant or deny applies on that person's next request; a session exists only after
  2FA under a `__Host-` cookie, so there is no planted token to escalate; rotating another person's
  cookie would sign them out; and the actor's own token rotates at step-up. Commit the session before sending
  `Set-Cookie`. No JWT sessions (JWT libraries had 20+ advisories in 2025–26; joserfc only for SSO later).
- **Cross-site request protection:** a small pure-ASGI middleware. State-changing requests need
  `Sec-Fetch-Site: same-origin`, or an `Origin` in a configured allowlist; never compare against the
  Host header or `request.url` (Starlette CVE-2026-48710 and CVE-2026-54282 let them be spoofed). Plus a
  request header carrying an HMAC of the session id. Keep FastAPI's `strict_content_type` on.
- **Invites, resets, email change:** tokens from `secrets.token_urlsafe(32)`, SHA-256 hash stored, one
  purpose each, single use (claimed with one atomic UPDATE), invalidated by any password, email or 2FA
  change. Put the token after `#` in the link and consume it only when the form is submitted, so email
  link scanners (Microsoft Safe Links) cannot burn it. Invites last 24 hours, with a "send me a new link"
  button inside a 14-day invitation window. Resets last 30 minutes, also require an authenticator code,
  passkey or recovery code, sign out every session, and never log the user in. Email changes send only
  to verified addresses. Responses and timing never reveal whether an account exists. Links are built
  from a configured base URL, never from the request. Magic-link sign-in is not allowed.
- **Abuse protection:** per-account failure counters in PostgreSQL: 5 free failures, then a challenge and
  a wait starting at 30 seconds, doubling up to 60 minutes; the password is disabled at 50 consecutive
  failures. Device cookies keep a user's known browsers working during an attack on their account.
  Per-IP rules count failures, group IPv6 by /64, and stay generous because an office or a mobile carrier
  can share one IP. ALTCHA (widget 3.2.3, Python library 2.1.0, self-hosted, MIT): always on for forgot
  password and recovery, risk-based on login, and the API refuses to start in staging or production
  without it; the per-IP counters and spent proofs are shared in PostgreSQL; runner-up Cloudflare Turnstile. Set Uvicorn's `forwarded_allow_ips` to
  the load balancer's range.
- **Security log:** an append-only PostgreSQL table (the app role may INSERT and SELECT, never UPDATE or DELETE), kept 13 months, with a
  daily export to write-once storage at the host; a Procrastinate job checks for anomalies every minute
  and alerts through Sentry.
- **Impersonation:** only platform support staff, only with the tenant's permission; fresh 2FA and a
  written reason; at most 60 minutes; a visible banner; payroll approval, PII reveal and permission
  changes are blocked. Tenant admins get a "view as role" preview instead.
- **Compliance operations:** an annual external penetration test by a CERT-In-empanelled firm;
  vulnerability scans every 6 months; incident reporting within CERT-In 6 hours, DPDP 72 hours,
  NYDFS/NAIC 72 hours and FTC 30 days (the last two through client contracts); logs kept at least 1 year
  (DPDP, from 13 May 2027), which also covers CERT-In's 180 days.
- **SSO later:** Keycloak 26.7.4 as the broker when two or more tenants need SAML or SCIM, and only with
  the capacity to apply critical patches within 72 hours. Use pysaml2 7.5.5, not python3-saml.

## Rules for all backend code

- **Tenant per transaction:** a SQLAlchemy `after_begin` listener runs
  `select set_config('app.tenant_id', :tid, true)` (plus `app.user_id` and the request id) and refuses to
  run without a tenant. Policies read `NULLIF(current_setting('app.tenant_id', true), '')::uuid` inside a
  scalar subquery (the setting becomes `''`, not NULL, on a reused connection). Every tenant table has
  ENABLE row-level security, deliberately not FORCE (`ARCHITECTURE.md` section 5). The app role owns no tables and has no BYPASSRLS; migrations run
  as the owner.
- **Tenant id in every foreign key:** foreign-key checks bypass row-level security, so composite keys
  include `tenant_id`.
- **Timestamps are `timestamptz`** everywhere (the prototype had 34 columns without a time zone).
- **Commit before responding:** use `Depends(..., scope="function")`; FastAPI otherwise runs cleanup after
  the response is sent. Build response objects before commit (lazy loads after commit run without the tenant).
- **Tests connect as the app role with real commits:** the testcontainers default user is a superuser and
  bypasses row-level security, and rollback-per-test hides a missing tenant setting. Each test creates
  a fresh company; each parallel worker gets a database cloned from one migrated template.
- **Assignment placement** runs under a per-tenant advisory lock.
- **Money** is never a float: Decimal, serialized as fixed-point strings, rounded in validators by named
  rounding rules. Dates and instants travel as strings (`AwareDatetime` in UTC with `Z`); never convert
  date-only values to midnight UTC in the client.
- **PII** (PAN, Aadhaar, bank details) never goes in job arguments or logs; extend Sentry's scrubbing
  to `new_password`, `current_password`, `otp` and `recovery_code`; replace FastAPI's default 422 handler so
  submitted input is never echoed.
- **Uploads:** FastAPI 0.141.1 ignores `max_body_size`; enforce limits at the proxy and in the endpoints.
  Parse attachments in isolated processes.
- **Webhooks in** (Resend, Zapier, QuickBooks, and Titleflow once it documents an API) must send `application/json`; other content types get a 422.
- **Uvicorn:** keep-alive longer than the load balancer's idle timeout; keep uvloop (Python 3.14's stdlib
  asyncio can leak context variables between requests).
- **Supply chain:** pinned lockfile, uv cooldown, actions pinned by SHA, zizmor, osv-scanner. Recent
  compromises to remember: num2words 0.5.15/0.5.16 (Jul 2025), LiteLLM via a rewritten Trivy action
  (Mar 2026), `@7nohe/openapi-react-query-codegen` (Aug 2026).

## Payroll and statutory facts to encode

Keep every rate, ceiling and form in effective-dated tables, never in code; confirm each with the
payroll provider or CA before go-live.

- PF wage ceiling ₹25,000 from 17 Sep 2026 (was ₹15,000). ESI wage ceiling ₹21,000; coverage is fixed for
  each contribution period (Apr–Sep, Oct–Mar); employer ESI 3.25%. Company cost includes employer ESI and
  PF admin/EDLI charges.
- Income-tax Act 2025 from 1 Apr 2026: TDS on salary is section 392 (was 192); Form 24Q is now Form 138
  and Form 16 is now Form 130; FVU 1.2 validates the new forms.
- Labour Codes in force since 21 Nov 2025: wages must be at least 50% of remuneration, which changes the
  base for PF, ESI and gratuity.
- Overtime is at least twice the normal rate (Code on Wages s.14); the PRD's 1× default is non-compliant.
- Professional tax is slab-based: Karnataka exempts salaries under ₹25,000 a month (a flat ₹200 is wrong).
- Wages are due by the 7th of the following month.
- Gratuity needs 5 years of service (fixed-term employees qualify after 1 year under the Code on Social
  Security); 15/26 of last basic per completed year; statutory ceiling applies.
- Interest-free or concessional staff loans above ₹20,000 are a taxable perquisite for TDS.
- The ESIC monthly file is still `.xls` (whether ESIC still enforces this is unconfirmed).
- Recording staff location needs consent under DPDP.
- Rounding: USD cents half-up; EPF to the nearest rupee; ESI to the next higher rupee; taxable income to
  the nearest ₹10; tax to the nearest rupee.

## PRD issues the backend depends on

Settled by the owner on 25 Sep 2026, for BE-09 and the HRMS tasks:

- **Default approvers:** the department lead approves leave, overtime, attendance corrections and shift
  swaps for their department; the company admin approves loans, payroll runs and publishing payslips.
  These are starting grants of capabilities (`leave.approve` and so on) that an admin may re-grant.
- **A person in several departments:** any deny beats any allow, the resolver rule in
  `ARCHITECTURE.md` section 10.
- **Hard floors:** exactly three: overriding a hard assignment block, approving your own request, and a
  petty-cash custodian counting their own box.

Settled by the owner on 29 Sep 2026 (`backend/decisions/PRD-corrections.md`, P1 to P5 and P9):

- **Stages (P1):** five working stages, each a department: Search → Search QC → Typing → Typing QC →
  RTS. WIP (search started), Upload (RTS uploading) and Sent (done) are statuses, not departments.
- **Stage budgets (P2):** the buffer (default 10%) is held back first; the stage percentages split
  the remaining time and total 100% of it.
- **Hard and soft blocks (P3):** department membership and self-review (both directions) are hard
  blocks no one overrides. Daily target, availability and county/state/product coverage are soft
  blocks a Lead or Admin may override with a recorded reason; "Assign anyway" appears only for them.
- **How staff get in (P4):** through hiring (Joined → staff record), an admin adding someone, or a
  bulk import. Each staff record records which.
- **Turnaround tiers (P5):** Priority halves the promise, Rush quarters it, never below 4 hours;
  editable per client.
- **Seats (P9):** one seat is one account that can sign in (active or invited); the plan caps them.

Settle these with the owner before building the affected area; the PRD is a scope-lock document.

- Who approves leave, overtime, corrections, swaps, loans, payroll and publishing is not defined (the
  prototype has Lead approving leave; its API required admin).
- Hard floors RBAC can never grant: overriding a blocking rule, approving your own request, a petty-cash
  custodian counting their own box.
- A person in several departments: conflict rule when one department grants and another denies.
- Invoices: one per delivered order or monthly per client; how invoices reach the client.
- Assigning all 5 stages on arrival: what re-places a stage when leave is approved later; the nightly
  re-placement job.
- Undefined: the custom assignment-rule grammar, business hours and whose holidays for the SLA clock,
  which banks' salary files, where the on-time target is set, client document formats.
- §9 excludes anything not listed, which omits: My work, My performance, the order/lead/client/loan/
  payslip/staff detail pages, the stage-finishing and QC-rating workflow, sign-in screens, and the payroll
  identity fields (PAN, UAN, ESIC number, bank account, IFSC, joining date, tax regime).
- No non-functional requirements (security, backups, uptime, data residency, retention).
- Titleflow has no public API; the integration needs their documentation.

## Tasks

"Waits on" names the PRD issue above that the owner must settle before the task can finish; the rest
of the task can start without it.

### Phase 0 · Foundation

- **BE-01 · Backend skeleton** · depends on — · **In review**
  `backend/` with uv and Python 3.14 in the `src/titlecrm` layout (`ARCHITECTURE.md` section 2):
  `main.py`, `worker.py` (queues `default` and `pdf`), `core/`, `infrastructure/`, `modules/`;
  pydantic-settings config; one Dockerfile for all three processes. Ruff (with the banned-API rule for
  rules), Pyrefly, prek. The first form of every check in `ARCHITECTURE.md` section 16: import-linter
  contracts for `core`, `infrastructure` and rules, `tests/architecture/dependencies.py` with the grimp
  test for groups, `__init__.py`-only access and declared edges, the `ast` checks for `ctx.require` and exports, the comment and docstring check. A CI job
  with its own `backend/**` path filter (root `CLAUDE.md`). Record the commands and gates in
  `backend/CLAUDE.md`.
- **BE-02 · Database baseline** · depends on BE-01 · **In review**
  The database machinery and the two tables everything else stands on: `core/orm.py` (naming
  convention, `text`/`timestamptz`/`numeric(14,2)` type map, UUIDv7 ids, `Record` and `CompanyRecord`,
  declared access and audit, `Choice` enumerations); `titlecrm/metadata.py`; Alembic configured in
  `pyproject.toml` with a numbered, hand-written baseline that creates `titlecrm_app`, the partitioned
  `audit_log` with the `audit_row()` trigger, and `tenants`; `migrations/helpers.py`; the catalog
  checks in `tests/architecture/test_catalog.py`; pytest-alembic and Squawk in `tests/migrations/`;
  the release step (`alembic upgrade head`) in the image. Each module's own tables arrive with its
  task, designed from `web/server/db/schema.ts` as a reference rather than ported: 25 of its 30
  tables are shapes their task redesigns (staff for `people`, punches for `attendance`, frozen
  payslips and invoices, the grant model for `roles`), and there is no data to carry over.
- **BE-03 · Tenant plumbing and isolation tests** · depends on BE-02 · **In review**
  Async engine; the `after_begin` listener setting scope, tenant, user and request id with
  parameterised transaction-local `set_config`; the three scopes (tenant, platform, anonymous) and the
  `SECURITY DEFINER` allowlist with its catalog test; `RequestContext`; the command-session dependency
  (`scope="function"`); `lock_timeout`, `statement_timeout` and the 409 mapping for `55P03` and
  `40P01`; `lock_assignment()` with its first-lock check; `next_number()`. Test harness: one container,
  a migrated template cloned per xdist worker, a fresh company per test, the app role, real commits.
  Port the isolation suite from `d941705^:web/tests/db/isolation.test.ts` and the relevant cases in
  `d941705^:web/tests/db/api.test.ts`.
- **BE-04 · API contract pipeline** · depends on BE-01 · **In review**
  `contracts/openapi.yaml` exported from FastAPI with `generate_unique_id_function` and declared error
  responses, committed, with a CI check that it is current; oasdiff breaking-change gate; Schemathesis
  in-process. The problem+json error model (RFC 9457 members plus `code`, `request_id`, `fields`,
  `confirm`), the replacement 422 handler, and the `/api`, `/public/v1`, `/hooks/v1` prefixes. Agree the
  client generator with the frontend owner (frontend A1 names openapi-typescript; research picked Hey
  API 0.99.0).
- **BE-05 · Job infrastructure** · depends on BE-03 · **In review**
  Procrastinate worker with `default` and `pdf` queues. `core.jobs.defer()` on the psycopg connection
  underneath the SQLAlchemy session, with an integration test that a rolled-back transaction leaves no
  job row (Procrastinate documents a native psycopg connection, not SQLAlchemy 2.1's handoff, so the
  test pins it). The argument-type check; `queueing_lock` inside a savepoint; the task wrapper that
  opens a job's company context; the job-name registry check in `tests/architecture/`; the retry policy, failed-job alert and stalled-job recovery; the
  `infrastructure/` check against outside calls inside a transaction. The `schedules` table and the
  one-minute dispatcher, with daylight-saving tests on 8 Mar and 1 Nov 2026. `inbound_events` and the
  webhook pattern in `ARCHITECTURE.md` section 8.
- **BE-06 · Observability and HTTP hardening** · depends on BE-01; the log-archive job on BE-05 and BE-11 · **In review** (the log archive waits on BE-11)
  structlog, OpenTelemetry, Sentry with the extended scrubbing list; security headers;
  `forwarded_allow_ips`; upload limits; request-flood limiting with `limits`; `/health/live` and
  `/health/ready` (database and migration revision); a log-archive job to object storage.
- **BE-07 · Field encryption** · depends on BE-02 · **In review** (`ctx.require_step_up()` exists (BE-08c); the reveal endpoint lands with the first PII module (BE-13); the key-service binding with BE-11)
  Tink keysets per company; HMAC lookup columns for searchable fields; reveal with step-up and a
  security-log row. The master key sits behind one interface with a local keyset in development and
  staging, so hosting does not hold up BE-08 and BE-13; binding it to the host's key service (or
  OpenBao or Infisical) is part of BE-11.
- **BE-08 · Sign-in** · depends on BE-03, BE-07 · **In progress** (08a accounts, passwords, sessions and cross-site checks done; 08b authenticator codes, passkeys and recovery codes in review; 08c failure counters, device cookies, the per-client limit, step-up, unlock after idle and the device list in review; 08d invites, resets, the emailed recovery link, password and email change, the auth outbox and Have I Been Pwned in review; admin revocation of another account's sessions landed with BE-09; 08e in review: managing one's own second factors while signed in, step-up with a recovery code, passkey-only admin capabilities held back from non-passkey sessions (`capabilities.needs_passkey`, `withheld`, 403 `auth.passkey_required`), and the admin reset of someone's second factors with a read-out code and a second admin's approval for an admin. Owner decisions of 28 Sep 2026: the emailed recovery link is refused to accounts holding a passkey-only capability, which recover through another admin's reset instead; and an admin reset completes with the link, the code and a new password, without the current one, so someone who lost every factor and the password has a way back. Review fixes of 14 Oct 2026: login challenges carry a kind (migration 0020) and every step accepts only its own, email-code misses count against the account guard with 10 code challenges an hour, known devices go on reset, recovery, admin sign-out and password change, and stored addresses and user agents are normalised)
  Accounts, identities, sessions, credentials and security-log tables; passwords; TOTP with replay check
  and recovery codes; passkeys; sessions and cross-site request protection; invite, reset and
  email-change flows; failure counters and throttling; step-up; the security test suite (pytest,
  Playwright, ZAP). Exactly as in "Sign-in design" above, placed as `ARCHITECTURE.md` section 10 says.
- **BE-09 · Permissions and audit** · depends on BE-08 · **In review** (capabilities catalog, built-in roles, grants by role, department and person, the two resolver views, `ctx.require()` wired through `app.state.resolve`, the change command and its preview under the per-company lock with the last-manager rule, permission events, the "why" reads, the hard floors in `core/floors.py`, admin sign-out of another account (`auth.sessions.revoke`), `auth.accounts.invite` for the admin role, `/api/auth/me` capabilities, the audit read and its indexes, and the partition roll-forward job built; managing one's own sessions needs no capability; visibility filters go to BE-15, pgaudit to BE-11, the roles, catalog and history reads to BE-13)
  Roles by area and scope (RBAC phases 2 and 4 of `plans/rbac.md`, decisions 28, 29, 33, 36,
  37, 38; migrations 0048 to 0050): the global `permission_catalogue`, `permission_scopes` and
  versioned `role_templates` (the eight templates); `role_grants` (permission and scope, only an
  offered scope); `roles.is_owner` (one per company), `template_key`, `template_version`,
  `reviewed_at`; `role_members.is_primary`, `ends_at`, `given_by`, with at most one job role and
  one second role per account. The backfill makes Company admin the Owner, Lead the Team lead
  template and Staff the Processor template, maps custom roles through `LEGACY`, and records in one
  permission event per company every person or department grant, deny and third membership it
  removes (decision 29); only person grants of `platform.impersonate` stay. `grant_sources` and
  `effective_grants` resolve live memberships (an ended second role gives nothing at once; the
  Owner holds every permission at its widest scope, future ones included); the resolver returns
  grants, roles and an access version beside the old keys, which `capabilities_from()` derives so
  every route and `web/server` keep working; `ctx.scope_of()`, `ctx.require_self()`;
  `GET /api/auth/me` adds `roles` and `access_version`, sent on every response as
  `X-Access-Version`. Beyond-own compares (permission, scope) for gains, losses and narrowings;
  the Owner floor (409 `permissions.last_owner`) replaces the last-manager rule. Role editor:
  templates, create from a template, as a copy or with grants, change grants (Owner fixed, 409
  `permissions.owner_fixed`), impact preview per holder with sensitive changes first, step-up and
  reason, the "New" list, remove with `move_to`, history by role. Access: job role plus a second
  role until a date, with preview and refusals, effective access with the source roles, and the
  hourly `permissions.expire_roles` job with `role_expired` events. Shared filter
  `permissions.scoped()`/`covers()`, used for personal details (decision 36: `people.personal`) and
  leave and attendance decisions at company scope; support sessions read no pay, IDs, personal
  details or exports (decision 37); the fourth floor `own_work` (decision 33). The setup checklist
  is `GET /api/setup` in `reports` (profile, staffed pipeline departments, priced clients, invited
  staff, held roles, promise rules, this year's holidays, each calendar's year read in its own
  zone). When a second role ends, `notifications.role_expired` tells the person and whoever gave it
  (a `security_alert` notice, since a new kind would break the contract). Changing a job role
  rewrites only the memberships that change, so a second role keeps its end date and giver; a
  renamed role changes the access version, but the permissions lock compares the caller's access
  with the role names the request started with, so a rename alone does not refuse its holders'
  changes, and `place()` locks before its reach check, so a demoted caller gets 409
  `permissions.access_changed` rather than 403; another company's account, or an unknown one, answers
  404 on `GET /api/permissions/accounts/{id}`. Flows: `tests/flows/test_access_*.py`, with the edge
  cases in `test_access_adversarial.py`.
  Deferred: the sensitive-data row policies of phase 3; renaming the old keys at each `require`
  (phases 6 to 11, one module at a time, so `orders`, `loans`, `petty_cash`, `leads`, `reports`
  and the rest keep the files `HAND_WRITTEN_SCOPE` allow-lists until they adopt `scoped()`, which
  `leads` already reads its own scope through); a timing
  test on the design-scale seed. Department scope works company-wide wherever no department
  filter exists yet (open decision 61), so the Team lead template now also cancels and reopens
  orders as the demo does, and the production flow tests refuse a staff member there instead.
  Payroll calls `floors.own_work` at run approval (BE-27).
  Capabilities and grant tables by role, department and person; one resolver view where any deny beats
  any allow; `ctx.require()` and the check that every service function calls it; visibility filters in
  `queries.py`; reverse lookup with a "why" column; impact preview inside a SAVEPOINT that is rolled
  back; permission-change event rows in the same transaction; admin revocation of another
  account's sessions (`ctx.require("auth.sessions.revoke")`, then `auth.flows.end_sign_ins`)
  and whether managing one's own sessions needs a capability; the audit trigger into a
  monthly-partitioned `audit_log`, reading actor, request id, command and reason from the transaction
  (`ctx.set_command()`); pgaudit for DDL and roles; the hard floors as rule checks with tests; the
  `auth.accounts.invite` capability for the admin role (08d's invite and resend); admin reset of
  someone's 2FA (08d's link machinery: a `second_factor_reset` link purpose sent with
  `auth.links.send_link`; a second admin approves for admins).
- **BE-10 · Rule-port harness** · depends on BE-01 · **In review** (`scripts/export_goldens.ts` and `scripts/goldens/*.ts` run through `scripts/goldens.sh` against a worktree of `d941705^` with `TZ=UTC` and a pinned `now`, and write 32 files under `tests/golden/<module>/<function>.json` (2,835 cases, committed, so pytest needs no node); `tests/golden/test_golden.py` parametrises over them through `tests/golden/adapters.py`, fails on a file with no adapter and on a `python` without a `why`; 284 cases diverge on purpose, each citing its section 13 defect; the tier of every domain export is in `docs/rule-port.md`, linked from section 13. One real bug found and fixed: `payroll.rules.pay.structure_of` rounded the monthly CTC and took basic from the rounded figure, so basic, HRA, special and gross drifted by a rupee on some CTCs; it now rounds once from the annual figure, with a test. Deferred: goldens for `restCheck` and invoice list ranges are exported but pending an adapter, because the break rule (BE-25) and the invoice list ranges (BE-33) have no Python port yet; assignment, order pipeline and loans are not parity targets (`narrow_pool` is kept as a regression floor)).
  `scripts/export_goldens.ts` runs the TypeScript rules at `d941705^` (HEAD made some of them private
  and removed `setClock`) over fixed inputs with a pinned `now`, and writes
  `tests/golden/<module>/<function>.json` as `{input, output}` cases, one per record for the seed-wide
  checks (a payslip per person and month, a pool per order and stage). A pytest loader that
  parametrises over them, with a `python` and `why` override for each deliberate divergence. Put every
  function in one of the three tiers of `ARCHITECTURE.md` section 13: port, port with explicit inputs
  (fixing the listed defects), or redesign. A ported module passes its golden files before its screens
  switch to the API.
- **BE-11 · Deployment skeleton** · depends on BE-01 · **Blocked** (hosting not chosen)
  One image run as the API, the default worker and the PDF worker, each scaled on its own; staging and
  production; migrations as a release step with the owner's credentials; managed PostgreSQL 16+ in a US
  region with point-in-time recovery; an S3-compatible bucket and its client library; write-once log
  storage; the key-service binding for BE-07; Resend domain setup; the alerts in `ARCHITECTURE.md`
  section 15; pgaudit for DDL and role changes (from BE-09: `shared_preload_libraries`,
  `pgaudit.log = 'ddl, role'`, `pgaudit.log_relation = off`, output to the host's log sink).

### Phase 1 · Company setup

- **BE-12 · Workspaces and company profile** · depends on BE-09 · **In review** (company settings, holidays with soft removal, plan and seats with a locked seat check on invite, `titlecrm.provision` creates a company and invites its first admin)
  Companies, provisioned through the allowlisted function; company profile and settings (`staff_tz`,
  `client_tz`, date format); holiday calendars; plan and seat fields and the seat-limit lock.
  Provisioning also creates the company's first account and, in the same platform-scope
  transaction, its `role_members` row for the admin role, with a test that the first account holds
  `permissions.manage` (BE-09 hands this over: nothing else can make a company's first manager).
- **BE-13 · People, departments, roles** · depends on BE-09, BE-07 · **In review** (migration 0023: `departments` seeded per company with the five stages and their QC pairing, `staff_members` with no account needed, `staff_departments`, `staff_pay_details` with PAN, Aadhaar, UAN, ESIC number and bank account sealed plus HMAC lookups unique per company, append-only `staff_events`, foreign keys from `department_members` and `grants` to `departments`; capabilities `people.view`, `people.manage`, `people.pay.view`, `people.pay.manage`, `departments.view`, `departments.manage`; `/api/staff` (add, change, invite, role, notice, leave, reactivate, history, pay, pay/set, pay/reveal, CSV import with a per-row report), `/api/departments`, and `/api/permissions/roles`, `/capabilities`, `/changes` with role add, change and remove. Leaving disables the account, ends its sessions, drops membership under the permissions lock with the last-manager check, writes `left` and `cleanup_marked` events and stamps `cleanup_requested_at`. Deferred: the clean-up jobs themselves wait for BE-17, BE-26 and BE-28, which read `cleanup_requested_at`; shift, level and site columns; per-person visibility filters)
  With RBAC phase 2: assigning a job role replaces only the primary membership and keeps a second
  role; departments carry no grants any more (decision 29), so moving people between departments
  needs only `people.manage`; personal details are returned with `people.personal` at company
  scope, at department scope for a shared department, or for one's own record, and never in a
  support session (decisions 36 and 37).
  HR flows (no migration): `GET /api/staff/{id}/checklist` (`people.manage`) ports the web's joining checklist to `staff.rules.joining_steps`: nine steps (work email, department, joining date, CTC, bank account and IFSC, PAN, UAN, Aadhaar, emergency contact) for 90 days after joining and none once someone has left; the five pay steps read only whether the sealed value is stored and come back `null` (unknown) without `people.pay.view`. Recording someone's leaving also queues `leave.cancel_after_leaving`, which reads the last day when it runs, so a reactivation before it runs keeps the person's leave.
  Staff records including the payroll identity fields (PAN, UAN, ESIC number, bank account and IFSC
  encrypted; joining date; date of birth; tax regime; CTC); departments with QC pairing; role and grant
  APIs. Specify what deactivating or removing a person does to their stages, future leave, open loans
  and levels (the prototype leaves their ids dangling), and queue those jobs. From BE-09: a
  person's role is set at invite through a `permissions` export shipped with its caller, and any
  role other than staff needs `permissions.manage` and a step-up; department membership is written
  through a `permissions` export too; add the foreign keys from `department_members.department_id`
  and `grants.department_id` to `departments`; account disabling and custom-role deletion take the
  `permissions:<company>` lock and run `permissions.rules.check_managers` on the effective set read
  inside a SAVEPOINT, as the change command does; role create, rename and delete, and the roles,
  catalog and change-history reads (`GET /api/permissions/roles`, `/capabilities`, `/changes/history`).
- **BE-14 · Clients, rates and SLA settings** · depends on BE-12 · **In review**
  Clients and products; effective-dated rate cards by client × product with tier surcharges; client
  promise rules; stage budgets (percentages of the time left after the buffer); clock settings and
  pause statuses; statuses and stage naming.
  Built: clients, products, rate cards (client x product, effective-dated, tier surcharges, `rate_for`
  lookup), promise rules with a provisioned 24h fallback, and 14 seeded statuses per company
  (migration 0016). Deferred: stage budgets and clock settings (`sla_settings`), budget splits, client
  contacts, `delivery_method`.
  Business flows (migration 0054): `clients.billing_email` (lower-cased), `phone` and `deal_value`
  (shown and set only with `pricing`, 403 `permissions.missing` otherwise, and kept out of the audit
  log); `POST /api/clients/{id}/remove` deletes a client nothing refers to and answers 409
  `clients.in_use` ("mark it inactive instead") when an order, invoice, rate card, promise rule or
  lead conversion does. Still deferred: order-number prefixes (they route email intake, BE-24),
  several contacts per client, and rate cards edited in place versus a new card per change (open
  decision 3).

### Phase 2 · Production

- **BE-15 · Orders and stages** · depends on BE-14, BE-10 · **In review** (first slice built: migration 0018 with `orders`, `order_stages` (exactly five rows per order, unique on order and stage) and the append-only `order_events`; capabilities `orders.view`, `orders.create`, `orders.move`, `orders.cancel`, `orders.reopen` and `pricing`, granted to admin; `POST /api/orders/add` prices through `clients.quote` (rate card, `price_for`, per-client divisors) and dates through `sla.promised_hours` with the P5 tier rule (priority half, rush a quarter, never below 4 hours, never slower than standard, per-client divisors and rush minimum), stores `rate_card_id`, `fee`, `fee_breakdown`, `promise_hours`, `due_at`, takes `ORD-00001` from `next_number`; `POST /api/orders/{id}/move`, `/cancel` and `/reopen` under `lock_order` with 409 on a stale status or `lock_version`; the transition table, `needs_reason`, terminal Sent and Canceled, clock pause and resume that pushes `due_at`, and an event per change in `orders/rules.py`; `GET /api/orders` with status, client and `q` (number, file number, address) filters and a keyset page, and `GET /api/orders/{id}` with stages and events; the fee is omitted without `pricing`)
  Orders and stages; order numbers from `next_number()` at confirmation; the pipeline as a transition
  table in `orders/rules.py` (moves allowed per capability, Sent and Canceled terminal, pause flags,
  reasons required for exception branches), replacing the scattered checks of the prototype;
  `lock_order()` and the expected-state 409 on every move; order events, notes, costs; `fee` and its
  price build-up stored at creation.
  Remains, blocked: the per-company number prefix (today `ORD-`; open decision 1); documents and
  the commitment report (BE-19); channel and intake links and the Doc Req or Clarification email
  thread (BE-24). Waiting on the owner and kept as built: Doc Req as a held step with its own holder
  (decision M1 against the demo, open decisions 40 and 50), revising ratings, notes and costs on a
  sent order (4), the due date on reopen (5), finishing a stage nobody
  holds (27) and an order already late when paused (50).
  A canceled order comes back as the demo (redesign-navy `cde2c35`) brings it back: a cancel keeps
  the main status it left in `resume_status`, and `POST /api/orders/{id}/reopen` (`orders.reopen`)
  returns it there by default or to an earlier status, never forward (409 `orders.reopen_forward`),
  clearing the cancellation fields (the reason stays on the `cancelled` event) and re-placing the
  reopened stages; one canceled before this kept no status and comes back only at the start. The
  demo also lets a canceled order go straight onto Hold or another exception; the backend reopens
  into a main status only (422 `orders.reopen_target`). A cancel ends a running pause with its
  credit, as any move out of a pause does, so an order canceled on Hold comes back with the paused
  time added (the time spent canceled waits on open decision 5). Not built: a department-scope order grant
  still reads every order, because `capabilities_from` maps department scope to `orders.view.all`
  and `visible_orders` has no department filter yet (open decision 61, RBAC phase 2).
  Flows pass (migration 0053): a holder whose order sits in an exception status is told
  `orders.waiting_on_status` ("ORD-00012 is on Hold, so Typing waits until a lead or an admin takes
  it off Hold."), from the status names `company.workflow_statuses` now carries; a reopen or a move
  back carries the reopened stages to today's queue under the assignment lock; the golden owed for
  `orderState` is `tests/golden/orders/state.json` (a cancelled order is canceled, not late: a
  section 13 divergence). `tests/flows/test_orders_*.py` drive every production journey through the
  API as the real admin, lead and staff roles: a new order to placement, each stage worked to Sent,
  hold and resume, the lead's exception loop, Doc Req and cancel, reopen, leave and roster, the
  dashboard and My work.
  Order details (migration 0046): parcel, effective date, instructions, buyers and sellers on
  create and in the detail; `POST /api/orders/{id}/change` (`orders.edit`, admin and lead); notes
  (`/notes/add`, `/notes/{id}/remove`, author only); costs (`/costs/add`, `/costs/{id}/remove`,
  `pricing`); `delivery_method` recorded on the move to Sent (P16).
  Review fixes (migration 0021): stage finishing follows P1, so WIP belongs to Search and Upload to RTS and a stage finishes only when the order enters a later stage's status or Sent (Search to WIP and RTS to Upload finish nothing; Search finishes on Search QC); `resume_status_code` is set on every move into an exception and cleared only on return to main, with the pause (`paused_at`) tracked apart from it; `orders.paused_working_seconds` and `orders.pause_clock` (the clock snapshot taken when a pause starts) and `orders.deadline_zone` (the client's own zone) are new; `orders.backdate` (admin) is needed for a receipt more than 7 days back, and a receipt before 2000 is always refused; `rate_card_id` follows `pricing`; the per-client rush minimum holds after the priority clamp; a status flag change is refused on Sent and Canceled and `pauses_clock` on a main status; a missing `sla_settings` row is installed lazily and a missing `company_settings` row answers 409; `set_split` is one upsert.
  Orders redesign and configurable workflow (18 Nov 2026, migrations 0063 to 0070; decisions in
  `decisions/orders-redesign.md` and `decisions/configurable-workflow.md`; how, in `ARCHITECTURE.md`
  section 5, "Workflow configuration"): the company's waiting grid, department works and sees
  access and QC words (`GET /api/workflow`, `POST /api/workflow/change`); holder waits per the grid
  with `order_waits`; retired statuses refused; QC send back with a reason and the defect sentence;
  charges with kind, payee, paid how and receipt, seen by everyone on the order, billed once at
  cost as their own invoice line and refused once Sent, Canceled or invoiced; `OrderDetail.viewer`
  and `activity`, holder and desk state, `sent_back` and `charge_count` on rows, `waiting` and
  `mine` list filters, the dashboard's waiting count. Not run: the full pytest and oasdiff (owner
  stopped testing; `docs/STATUS.md`). Open: decisions 78 and 79.
- **BE-16 · SLA engine** · depends on BE-15 · **In review** (decision P11 approved: the clock is 24/7 by default; a company may switch to business hours, default Mon–Fri 09:00–18:00 in the client zone, editable start, end and working weekdays; only the `client` holiday calendar moves deadlines, the `staff` calendar never does)
  Built: migration 0019 with `sla_settings` (one row per company, installed for every existing company and by `provision_tenant` through `install_sla_defaults`; `clock_mode` always|business_hours, `business_start`, `business_end`, `business_weekdays`, `buffer_bps` 1000, `at_risk_bps` 8000, the five stage shares in basis points 5000/1100/2500/1000/400 from the web seed, total checked to 10000), `product_budget_splits` (optional share override per product, per tier or both, most specific wins, then the company default) and `order_stages.checkpoint_at`. Capabilities reuse `settings.workflow.view` and `settings.workflow.manage` (admin already holds both): the clock is workflow configuration beside promise rules, so no new keys. Endpoints: `GET /api/sla/settings`, `POST /api/sla/settings/change`, `GET /api/sla/splits`, `POST /api/sla/splits/set`, `POST /api/sla/splits/{id}/remove`.
  `sla/rules.py` is pure: `add_working_hours`, `add_working_time`, `working_hours_between`, `working_time_between` (zoneinfo, so DST is exact, holidays a `set[date]` in the client zone), `stage_windows` (window minus buffer, split by share, whole seconds, half up), `stage_checkpoints`, `shares_for`, `standing` (on_track, at_risk, breached, paused) and `settled`. Orders: `due_at` and every `order_stages.checkpoint_at` are written at create from the clock (`fee_breakdown.clock` records the mode); a move out of a pausing status extends `due_at` and the unfinished stages' checkpoints by the WORKING time paused and the event data records `paused_at`, `paused_working_seconds`, `clock`, `due_at_was`, `due_at`; order reads carry `sla_standing` computed with `ctx.now` and each stage carries `checkpoint_at`.
  Tests: unit and hypothesis property tests (monotonic in hours and in start, add then between returns the hours, between is additive, 24/7 equals plain elapsed time whatever the holidays and zone, stage windows sum to the window minus the buffer), Friday 17:00 + 4h = Monday 12:00 ET, holiday Monday, both DST weekends, overnight; Postgres tests for a Friday-afternoon order skipping a weekend and a client holiday, a staff holiday not moving anything, pause and resume in both modes, checkpoints, splits, capability refusal and tenant isolation.
  Deferred: breach prediction from stage progress (`orderPlan.doomed` in `sla.ts`) waits for assignments (BE-17); the on-time target (P12) and alert lists (BE-21); holidays are not pre-filled (C4) so a business-hours company must add its client holidays; checkpoints of a finished or reopened stage keep their stored time, and a checkpoint is a fact of the order rather than of its placement, so re-placing a stage leaves it (`ARCHITECTURE.md` section 6); the receipt-time clock start option (`clock_starts`) and a per-company deadline zone other than the client zone are not stored.
- **BE-17 · Assignment engine** · depends on BE-15, BE-16 · **In review** (migration 0030; decisions P3 and P18)
  Built: stored placements on `order_stages` (`assignee_id`, `planned_on` in the staff zone, `placed_by_id`, `placed_at`, `placement_source` auto|manual|replaced, `placement_reason`, `override_reason`, `overridden` codes, `placement_trace`), a trigger that refuses a change to `assignee_id` or `planned_on` unless the company's assignment advisory lock is held, and a `placed` order event. New tables `assignment_settings` (one row per company, installed lazily with the nightly schedule: enforce availability, target, place and product, `auto_place`, `on_change`), `assignment_rules` and `assignment_rule_people` (block, prefer, cover with optional stage, client, product, county and state conditions, enabled, order), `assignment_levels` with `assignment_level_products`, `assignment_level_counties` and `assignment_level_members` (coverage per person, no level means no limit). Per-person daily targets are `staff_members.daily_target_count`.
  Rules (`assignment/rules.py`, pure): hard blocks are department membership and self-review (refused with 403 `permissions.hard_block`, through `core/floors.hard_block`, never overridable); soft blocks are availability on the planned day, daily target, state and county coverage, product coverage and every custom block or cover rule (409 `assignment.soft_block` with `confirm` codes, then a recorded `override_reason`, 422 `assignment.reason_required` without one). Self-review is checked in both directions against the holder of the paired stage (finisher, else assignee) for a checker and for the checked stage. A "block" rule removes the named people (naming nobody blocks every match), a "cover" rule keeps only the named people, a "prefer" rule only orders the final tie. Load is one number per person per staff-zone day (placed, unfinished or finished, stages of non-cancelled orders); a target of 0 is a person who never takes work and ranks last when the target rule is switched off; the pick is the lowest load over target as an exact fraction, then roster order (`staff_members.created_at, id`), so the choice is deterministic. Each pick returns a trace (department, each custom rule, coverage, availability, target, self-review, the final pick), stored on the stage.
  Orders: `create_order` and moves that make a stage current take `lock_assignment` first and call `placement.auto_place`; `POST /api/orders/{id}/stages/{stage}/assign|reassign|unassign` (`assign.manage`), `POST /api/assignment/replace`, `GET /api/assignment/exceptions` (unplaced stages grouped by cause: no_candidate, all_blocked, coverage, unavailable, at_target, self_review, awaiting), `/capacity`, `/my-work` (`assign.own`; another person's needs `assign.view`). `orders.replace_unavailable_staff` (job) re-places open stages whose holder left, was disabled, is not at work on the planned day, or (when rules changed and `on_change` is `rerun`) now breaks a soft rule they were not overridden on; it clears a stage nobody can take, carries a stale `planned_on` forward, retries unplaced stages, and is queued by `staff` leaving (queueing lock per person) and by every rule, level and settings change, and runs nightly at 00:30 in the staff zone from the `schedules` table. Assignment endpoints under `/api/assignment` for settings, rules (add, change, order, remove) and levels (add, change, move person, remove). Capabilities `assign.view`, `assign.manage` (lead, admin), `assign.rules.manage` (admin), `assign.own` (all roles), `orders.view.all` (lead, admin); `orders.view` is now also granted to staff, and `visible_orders` shows staff without `orders.view.all` only the orders where they hold or finished a stage. Availability comes from `leave.available_on` (attendance availability: active, rostered, not a company staff holiday, then approved whole-day leave).
  Tests: rule units with hypothesis (determinism under input order, never past a target, even spread), placement through the API, hard and soft blocks, both self-review directions, target 0, level coverage, custom rules, the replace job, schedule, concurrency (`concurrency` marker), the lock trigger, tenant isolation and capability matrix.
  Simplified (owner, 12 Nov 2026; migration 0058; `ARCHITECTURE.md` section 6): one department per person (`staff.one_department`), no state or county coverage, the product list limits Search only, custom rules are block or cover on stage, client and product, and prefer rules, rule order and `POST /api/assignment/rules/order` are gone. Whatever above says otherwise is history.
  Flows pass (migration 0053, `ix_order_stages_waiting`): one "waiting on a person" rule, so `GET /api/assignment/exceptions` lists every unassigned unfinished stage of an open order, a stage someone could take now under the new cause `unplaced` ("Not given to anyone yet", naming the engine's pick), groups and rows earliest due first; `orders.waiting_count` is its count for the badge. Assign all (decision U1): `POST /api/orders/{id}/stages/assign-all/preview` (Query) and `/assign-all` (Command), both `assign.manage`, place the remaining stages with automatic placement and the target lifted and every other filter kept, count earlier picks of the plan against the target, and need `confirm: ["assignment.over_target"]` and a reason, stored only on the stages past target. `POST /api/assignment/rules/preview` (`assign.rules.manage`) dry-runs a new or changed rule through the same planner as the replace job and writes nothing; it reports what the rules would do to every placed stage even when `on_change` is `new` (the spec's "reports what the rules would have done"), and saying so is the screen's job. Capacity rows carry `away` (`holiday`, `leave`, `off_roster`); `assignment.departments_without_cover` lists departments with nobody available today. Approved leave re-places the person's stages through the job (tested end to end).
  Deferred: the web screens for rules and levels; the `commit: hold` option of the prototype; breach prediction from placements (`orderPlan.doomed`, BE-21); a closest-people list per exception row (the web derives it from `/capacity`); the web reassign call does not send `expected_assignee_id` yet, so until it does two leads reassigning one stage still end with the last write. Built since: `reports` serves `orders.waiting_count` as the Assignment badge (`/api/badges` `exceptions`) and the dashboard's `unassigned`, null without `assign.view`, and `assignment.departments_without_cover` in the nobody-available alert; `staff` queues `orders.replace_unavailable_staff` when a change takes someone out of a department, so their stages there move; `assign` and `reassign` take an optional `expected_assignee_id` and answer 409 `assignment.holder_changed` when the holder changed, and `unassign` takes it in an optional body; stage checkpoints stay as placed, since a checkpoint belongs to the order, not the placement (a flow test reassigns, unassigns and assigns all and finds every checkpoint where it was); `departments_without_cover` checks the departments it is given, so the alert also flags a custom pipeline department whose people are all away. Handed on: the Lead grants for `orders.create` and `orders.cancel` follow the RBAC phase (`plans/rbac.md` section 6.5, decision 38).
- **BE-18 · QC ratings and quality** · depends on BE-15 · **In review** (decision P19)
  Built: migration 0024 with `order_ratings` (one row per order and rated stage, search or typing: rated person = the stage finisher, rater = the QC stage finisher, accuracy, completeness and format 1 to 5, `overall` numeric(14,2) half up, `defect`, note, `rated_at`, `revision`; checks 1 to 5 and `rater_id <> rated_id`), `order_rating_revisions` (append only history of each revised rating) and `quality_settings` (one row per company, lazily installed: `rating_required` default true, `defect_threshold` default 3, so 3 or below is a defect). New `rated` order event kind. Capabilities: `quality.rate` and `quality.view` (admin), `quality.own` (admin, lead, staff). Endpoints: `POST /api/orders/{id}/ratings/rate`, `GET /api/orders/{id}/ratings`, `GET /api/quality/settings` and `POST /api/quality/settings/change` (`settings.workflow.view` and `.manage`), `GET /api/quality/people`, `/departments`, `/clients`, `/entries` over `since` and `until` (staff-zone days) and optional `stage`; a person without `quality.view` sees only their own people rows and entries, departments and clients need `quality.view`.
  Rules (`orders/rules.py`, pure): `rate` (work finished, QC stage open or finished, no self rating, after the QC stage finishes only its finisher may revise), `overall`, `is_defect`, `lowest`, `unrated` and `rating_required`, `summarize` (Decimal averages and defect rate). A rating revised by the same or another QC person keeps the earlier scores in `order_rating_revisions`. `orders.move` refuses with 409 `quality.rating_required` when a move finishes a QC stage, or goes to Sent, and the checked stage lacks a rating whose rated person is the stage's worker (its assignee, else the mover) and whose rater is the QC stage's worker; while the QC stage is open only its assignee rates, or with no assignee a holder of `quality.rate` (never the worker). The check lives in `orders/ratings.py` and is called from `move_order`.
  Deferred: statistics per person do not yet carry department membership (people rows are keyed by account, departments are the search and typing stages); the "all" capability rater of the prototype and the web QC rules screen (`mand` rule is now `rating_required`); admin rating without holding the QC stage is not allowed; weekly trends and over-budget figures wait for BE-17 and BE-21.
  One score (migration 0064, decision W4): a rating sends `score` alone; older ratings took the
  least of their three criteria, which stay as history; figures add the average score.
- **BE-19 · Documents and commitment report** · depends on BE-15, BE-11 · **Not started** · waits on: client document formats
  Uploads to object storage through pre-signed URLs, the delivery checklist, commitment-report capture
  and its PDF on the PDF worker.
- **BE-20 · New-order preview** · depends on BE-16, BE-17 · **In review** (no migration)
  Built: `POST /api/orders/preview` (same body as `/orders/add`, `orders.create`, read-only transaction). `orders/planning.py` holds `plan_order`, which never writes and is the only planner: received check, county, rate quote, promise, tier plan, due time, checkpoints and the assignment `load_world` plus `place_order` over the five stages. `create_order` calls it and then writes the order, the stages and the placements it returned, so preview and create cannot drift. The response gives due time in UTC, the client zone and the staff zone, the fee and its build-up (only with `pricing`, otherwise `null`), checkpoints, the predicted assignee of every stage with its trace (or the cause it stays unplaced), `first_assignee`, and the county (exists, links with health, failing count). `counties` exports `coverage_of` and `FAILING`.
  Tests: parity of due, fee, breakdown, checkpoints and first assignee across all tiers, no write, both zones, fee hidden, capability, county, validation errors identical to create.
  Deferred: the preview does not take the assignment advisory lock, so a prediction can differ from a placement made a moment later by a concurrent order.
- **BE-21 · Dashboard, alerts and badge counts** · depends on BE-16 · **In review** (decision P12, migration 0028)
  In `reports`: the dashboard; the alerts (broken links, link check due, past due, lead follow-up,
  departments with nobody available); the badge counts, each one SQL count over the same visibility
  filter as its list, on partial indexes. Polls send the header that keeps them from touching the
  session.
  Built: `reports` module with no tables (read only, `Query` transactions). `GET /api/dashboard` (`dashboard.view` and `orders.view`): orders received and delivered today and this week in the staff zone (week from Monday), on-time rate over 30 days in basis points against the target, open orders by status, past due, due within 4 hours, at-risk from the SLA standing, load per pipeline department (open orders whose first unfinished stage is that department, and people in it), top five clients by volume over 30 days; `money` (open value, delivered this week) and each client's revenue only with `pricing`. `GET /api/alerts` (`dashboard.view`): broken links, link check due, past due, lead follow-ups, departments with nobody in them, each with `kind`, `severity`, `count`, `names` and a `target` route, and each one only when the viewer holds the capability of its list. `GET /api/badges` (`badges.view`): `past_due`, `follow_ups`, `broken_links`, `unbilled`, each null when the viewer lacks the list's capability (`unbilled` also needs `pricing`). Each count is one SQL count through the owning module's export (`orders.past_due_count`, `leads.follow_up_total`, `counties.failing_link_count`, `invoices.unbilled_total`, `sla.on_time_target`). `X-Poll: 1` already keeps a request from touching the session.
  P12: `sla_settings.on_time_target_bps` (default 9800, 1 to 10000), set through `POST /api/sla/settings/change` and returned by `GET /api/sla/settings`. Migration 0028 adds it, capabilities `dashboard.view` (admin, lead) and `badges.view` (admin, lead, staff), and partial indexes `ix_orders_open_due`, `ix_orders_delivered`, `ix_leads_open`, `ix_county_links_failing`.
  Deferred: the link check is due when the last check is older than a day and two hours (the nightly schedule), since the check interval is not stored per company; department load by open stage waits for BE-17 placements; the "could not be placed" figure, celebrations and the where-the-time-went breakdown are not served. Built since: `DashboardOut.unassigned` and `BadgesOut.exceptions` (`orders.waiting_count`, the exceptions list's count, null without `assign.view`), and the departments alert flags a pipeline department with nobody in it or nobody available today (`assignment.departments_without_cover`: roster, staff holidays, approved leave).

### Phase 3 · Business

- **BE-22 · Invoicing and payments** · depends on BE-15 · **In review** (migration 0025)
  Built: `invoices`, `invoice_lines` (unique per order), `payments` and `credit_notes` (append-only),
  with a trigger that freezes an issued invoice and its lines; `clients.payment_terms_days` (default
  30); counter kind `credit_note`; capabilities `invoices.view`, `invoices.manage`, `payments.record`,
  each also needing `pricing`. "Delivered, not yet invoiced" is a query over `orders.delivered_at`
  (`GET /api/invoices/unbilled`). A draft is one client and month (or one order when the client
  invoices every order); issuing takes the next number under the counter row lock and freezes
  the lines, totals and a client snapshot. Credit notes (partial or full, never above what is owed),
  payments (409 `invoices.overpayment`), draft voiding, statuses computed at read time in the
  client's zone, the client × month matrix and a synchronous CSV export. All amounts are `Decimal`
  rounded with `USD_CENTS`.
  Deferred: sending an invoice by email and the PDF (BE-31 and the `pdf` queue), QuickBooks ids,
  invoice-level cost lines, voiding a payment, and a credit note that returns its orders to the
  unbilled list.
  Business flows (migration 0055): `GET /api/invoices/to-bill` (delivered, uninvoiced orders per
  client and delivery month, or per client invoiced for every order, with count, amount, oldest
  delivery and the open draft that blocks a new one), `/glance` (unbilled orders, amount and clients
  to bill, then invoices, orders, billed, paid, credited, owed, overdue and overdue invoices, for the
  company or one `client_id`), `/ageing` (not yet due, 1–30, 31–60, 61–90 and over 90 days per
  client in its zone, with totals), `/summary` (the same figures by invoice month or by client,
  issue window of at most 366 days) and `/statement?client_id=` (charges and credits in date order
  with a running balance, open invoices with days late, owed and overdue), all with
  `invoices.view` and `pricing`. `POST /api/invoices/{id}/mark-sent` (`invoices.manage`,
  `pricing`) records `sent_at`, `sent_to` and `sent_by_id` once, refusing 409
  `invoices.not_issued`, `invoices.already_sent` and `invoices.no_billing_email`; the register and
  the export filter by `sent`. `tests/flows/test_business_*.py` drive the seven order-to-cash
  journeys through the API as admin, lead, staff and leads given only the sales or billing
  permissions. Migration 0057: a draft's lines keep their order's product code and name and the
  invoice detail adds `by_product` (lines merged by product and unit price); `/glance` adds the
  client's `lifetime_orders` (`orders.order_count`, cancelled orders left out); `GET /api/dashboard`
  `money.billing` gives to-bill, owed and overdue from `invoices.billing_glance` with
  `invoices.view` and `pricing`; `sent_at`, `sent_to` and `sent_by_id` are written once in the
  database too. Still deferred: the email and PDF; open decisions 8, 9, 20/32, 52, 53, 54, 55 and 73
  keep today's behaviour.
  `tests/flows/test_business_adversarial.py` tries to break these flows: a second company, the
  client's zone against UTC and the staff zone at midnight and month ends, the ageing edges, cents,
  steps run twice, an issued and sent invoice after its client and rate change, the accounts
  template and legacy keys, and races on send, win, draft, settle and remove. It fixed a 500 on
  winning a lead worth 100000000000.00 or more (the deal value now takes the lead's range) and a
  client removed twice at once (the row is locked first, so the second answers 404), and the email
  pattern now names U+0085 and U+FEFF, so the contract's `\s` (ECMA) and the server's (Rust) refuse
  the same addresses.
- **BE-23 · Leads** · depends on BE-12 · **In review**
  Leads, contacts, statuses, staleness computed at read time, import. A won lead calls
  `clients.create_client` in the same transaction, unique on the lead id (missing in the prototype).
  Done: tables `leads`, `lead_contacts`, `lead_activities` (append-only), `lead_conversions` (unique
  on lead and on client), `lead_settings` (amber 14 and red 30 days); capabilities `leads.view` and
  `leads.manage`, with the expected value hidden and unsettable without `pricing`; staleness, days
  idle and follow-up due computed at read time in the staff zone; a follow-up count for the sidebar
  badge; CSV import as a dry run with a per-row report, then an all-or-nothing commit; win creates
  the client through `clients.add_client` (needs `clients.manage` too) and answers 409 the second
  time; lose keeps a reason. Deferred: a reason catalog for lost leads (free text for now), lead
  reassignment in bulk, and the web wiring.
  Business flows (no migration): `GET /api/leads/export.csv` (the seed's columns with the owner's
  email, the value column only with `pricing`, formulas defused, 422 `leads.export_too_large` past
  5000; gated on `leads.view` until RBAC phase 2 moves it to `leads.export`),
  `GET /api/leads/duplicates?company_name=&email=` (leads and clients the seed's `sameCompany` word
  match finds, and leads sharing a live contact's email; a warning, never a block),
  `GET /api/leads/pipeline` (count and expected value per status, the value null without
  `pricing`), and the list's `q` also matches the location and every live contact's name and email.
  A win copies the main contact's email (or the `billing_email` sent) and phone to the new client,
  and the expected value as its deal value when the actor holds `pricing`. Leads are cut by the
  actor's scope (`permissions.scoped`): at own scope, as the Sales template grants, a person sees
  and works only the leads they own, a lead they add is theirs, import and the settings need
  company scope, and the follow-up notice for unowned leads skips them. Still deferred: who sees Leads (open decision 24), department-scoped lead
  visibility (a department grant works company-wide, open decision 61), `leads.value` per lead
  (values stay behind `pricing`) and `leads.export` (the export stays on `leads.view`).

### Phase 4 · Order intake

- **Review fixes for BE-13, BE-18, BE-22 and BE-23** · **In review** (migration 0034)
  BE-13: moving a linked account into or out of a department that carries grants (change, invite, reactivate) needs `permissions.manage` and a step-up and writes a permission event; `set_pay` needs a step-up for sealed and bank fields, locks the member `FOR NO KEY UPDATE`, maps a number clash by exact constraint name and returns `PayOut` only with `people.pay.view`; leaving or reactivating an account with a non-default role, a granting department or `permissions.manage` needs `permissions.manage` and a step-up, nobody records their own leaving, the last day is bounded to today and joining cannot pass it; CTC history is append-only `staff_ctc_history` (read with `people.pay.view` at `/pay/history`), chosen over un-redacting `annual_ctc` in the audit log because the audit log is read with `audit.view`, which does not imply pay access; the log scrubber hides `uan`, `esic_number`, `bank_ifsc`, `bank_account_name`, `annual_ctc` and `csv`; a QC pairing to a retired department is refused; personal fields (phone, personal email, address, emergency contact, date of birth) are returned only to `people.manage` holders and the person.
  BE-18, BE-22, BE-23: money columns are excluded from the audit log; the invoice-lines trigger also runs on insert and checks the new invoice, and `void_note`, `created_by_id` and `issued_by_id` freeze with the invoice; an order's ratings are limited to the rater and the rated person without `quality.view`; a rating older than the stage's latest finish no longer counts after a redo; an order on an issued invoice cannot be reopened until the invoice is fully credited (a trigger, answered as 409 `orders.invoiced`) and issuing holds the orders `FOR SHARE`; lead CSV import answers 422 on `csv.Error`; invoices gain a `credited` status and a `partly_paid` flag that survives overdue; issue dates may not pass before the start of last month, and payments and credit notes may not pre-date the invoice; the CSV formula guard looks past leading whitespace and control characters; invoice filters run in SQL and the export is capped at 5000 invoices; `lock_lead` uses `FOR NO KEY UPDATE`; a closed lead cannot be re-flagged.
  Deferred: a department code race on concurrent creation, and the web screens for the credited status, CTC history and the `partly_paid` flag.
- **BE-24 · Email intake** · depends on BE-15, BE-05, BE-11 · **In review (first cut)** (migrations 0059, 0080, 0093)
  Decided 12 Nov 2026: a forwarding address per company first, the storage provider chosen later, and
  a person always confirms a draft (replaced for switched-on clients, 2 Dec 2026:
  `backend/decisions/intake-automatic.md`). Built: `infrastructure/storage.py` (one interface, a local-disk
  driver, keys under the company's id); `intake_addresses`, `intake_messages`, `intake_attachments`
  and `intake_drafts`; `intake.receive_message` (company from the recipient, an unknown one logged
  and answered like any other; dedupe by event id, Message-ID and content hash; size and attachment
  caps; raw MIME and attachments to storage); the `intake.extract` job with rule-based extraction
  that keeps the evidence line of every field; duplicate detection against the client's open orders
  by file number or address; `POST /hooks/v1/inbound/generic` with an HMAC signature and a 5-minute
  window; `/api/intake` (address and rotate, drafts list, count and detail, change, create-order,
  dismiss, reopen, attachment download) and `intake` in `/api/badges`; capabilities `intake.view` and
  `intake.manage`, two catalogue permissions in the orders area; `scripts/intake_send.py` for local
  trials. `ARCHITECTURE.md` section 8 has the design.
  Nothing lost, and a history (2 Dec 2026, migrations 0085, 0086): every accepted mail is a draft at
  store time (a mail too large or unreadable too, with its `problem`), every step is an
  `intake_events` row returned as `history`, a job's last failure lands on the row, `intake.sweep`
  repairs a row or a reading that stopped, and `POST /api/intake/drafts/{id}/retry` tries again.
  Design in `ARCHITECTURE.md` section 8.
  Forwarded mail and Word forms (2 Dec 2026, migration 0088): the rules read the innermost forwarded
  body first and take the client from each sender of the chain, innermost first; the draft returns
  `ordered_by_address` and `ordered_by_name`; an attached forward is written into the text; Word
  order forms are converted by LibreOffice in the reading child; Claude reads every mail when the
  key is set. Tested in `tests/intake/test_forwards.py`, `test_office.py` and the rules, parsing and
  API tests; the Word cases need `soffice` and are skipped without it.
  Sorting and splitting (3 Dec 2026, migration 0091): a draft has a `position` and a `kind`
  (`new_order`, `change`, `cancel`, `question`, `not_order`); Claude's answer is a `ClaudeMail`, one
  draft per order (at most 20), a change or cancel is linked to the open order and waits for a
  person, a second reading keeps each position and closes only the extra open drafts; `DraftOut`
  gains `kind`, `position` and `orders_in_mail`. Tested in `tests/intake/test_sorting.py`.
  Learning (3 Dec 2026, migration 0092): `intake_aliases` keeps the text a person corrected a client,
  product or county from; `GET /api/intake/aliases` and `POST /api/intake/aliases/{id}/remove`; the
  rules try learned names first; `matched` and `learned` in the history. Tested in
  `tests/intake/test_learning.py`; design in `ARCHITECTURE.md` section 8.
  Mail in through Resend (2 Dec 2026, migration 0087): `POST /hooks/v1/inbound/resend` with the Svix
  verifier, `intake.fetch_resend`, a `not_fetched` row that Try again fills, and `dmarc` on each message.
  Client order forms (23 Nov 2026, migration 0080; spec
  `docs/superpowers/specs/2026-11-23-pdf-orders-and-order-form-design.md`, the design in
  `ARCHITECTURE.md` section 8, web side in `TASKS.md` D4): `intake.read_documents` on the `pdf` queue
  reads each PDF or image attachment in a child process with time, memory and page limits
  (`infrastructure/pdf_reading.py`, `TITLECRM_PDF_*` settings) into page images and text lines with
  boxes in `intake_pages`, marking a file `locked`, `unreadable` or `not_a_document` without failing
  the message; the rules read the form's lines like the email and a merge keeps a `readings` map per
  field (source, page, box, quote, state), ticked choices and conflicts with the email included;
  `intake.read_with_claude` sends the form and scanned files to Claude (`infrastructure/claude.py`,
  `TITLECRM_INTAKE_MODEL`, default `claude-sonnet-5-5`, `inference_geo="us"`), keeps a value's
  place only when its quote holds the value and is found on the page, and never overrides a person's
  correction; Create answers 409 `intake.still_reading` while a reading job runs and 422
  `intake.to_check` while a field needs a person; `POST /api/intake/drafts/{id}/apply-to-order`
  applies a revision (`orders.edit`, one `changed` event with `from_intake`; product, speed and
  county are listed, not applied); the documents of a draft or an order and their page images are
  served to `intake.view` or to someone who may see the order, 404 otherwise. Claude runs only with
  `TITLECRM_ANTHROPIC_API_KEY` set (open decision 101); without it scanned pages are left unreadable
  for a person. What is not yet tested: `docs/STATUS.md`, 23 Nov.
  Deferred: server-side refusal fallbacks on the Claude call (owner's call); a retry after the
  record step fails calls Claude again and pays twice; the static prompt is below the smallest
  cacheable size, so its cache mark saves nothing yet; the Resend (Standard Webhooks) verifier and
  the provider's inbound route; Gmail and Outlook mailboxes; the confirmation mail to the client;
  matching a reply to an existing order; accuracy figures from `corrected`; retention of inbound
  mail, its files and their page images (nightly clean-up and offboarding); an object-storage
  driver (pages sit on the local-disk driver); sealing message text and files. Tenant onboarding
  note: Microsoft 365 blocks external auto-forwarding by default.

### Phase 5 · HRMS

- **BE-25 · Attendance and time** · depends on BE-13 · **In review** (migration 0029: `attendance_sites`, `attendance_shifts` (start time plus duration, so 15:30 for 540 minutes ends 00:30), weekly `attendance_roster_days`, dated `attendance_roster_entries` (planned, swap, change), append-only `attendance_punches` with consent-gated location and a flag for outside-site or no-location (flagged, never refused), `attendance_corrections`, `attendance_overtime_claims`, `attendance_shift_swaps`, `attendance_late_reviews`, `attendance_settings` (late grace 10, overtime minimum 15, monthly cap 1200, approval required, rate 2x); capabilities `attendance.punch`, `attendance.view`, `attendance.manage` beside the existing three approve capabilities; `/api/attendance` for sites, shifts, roster, punch, today, days, punches, late logins, corrections, overtime, swaps and settings. Day records are computed, never stored: worked minutes pair the punches, late is measured against the shift start past the grace, overtime is the time beyond the shift length, an unpaired punch is `missing_punch`. A punch belongs to the shift day whose window (four hours either side) holds it, so a 00:10 out ends the previous evening's shift. Approver is the lead of the person's department or an admin (`attendance.manage`), never a party to the request, checked in `rules.check_decider` with `core.floors.own_request`. A swap needs the cover's agreement, then the lead approves and the two roster entries are exchanged. `attendance.available_on(ctx, member_ids, day)` is the export for assignment and leave: active, rostered on that staff-zone day, and not on a staff holiday. Deferred: rest and break rules from the prototype (restAfterMins, permPerMonth), the absence-pattern tab (waits on BE-26 leave data), the overtime rate applied to pay (BE-27 reads `overtime_rate_bps` and approved claims), per-department visibility filters beyond lead scoping)
  HR flows (no migration): the weekly pattern takes its day numbers as JSON object keys (the strict integer key refused every JSON body); a claim made while approval is off is approved at once with "Approval is not required." and reaches `pay_facts` (tested). Leave is not an attendance status: the month view overlays `GET /api/leave/days`. Deferred: a wrong punch time cannot be corrected (a correction only fills a missing punch; the late reason and waiver cover "really there from 15:30"). Second pass (migration 0056 is recruitment's and loans'): `days`, `late` and `punches` without `staff_member_id` show the caller's own records to someone without `attendance.view` (everyone they can see with it), and an account with no staff record that holds `view` may name a person instead of getting 422 `no_staff_record` (leave's reads likewise); dates in attendance, leave and recruitment requests outside 1900 to 2200 get 422 (the module `IsoDay` wrappers never applied the core check, so `GET /api/leave/days?first=0002-01-01` was an `OverflowError` 500), while the contract keeps the plain `format: date` it published.
  Punches with location (with consent), sites and geofence flagging, shifts stored as start plus
  duration (the prototype's overnight shift works 0 hours), roster, holidays, corrections, overtime
  claims, shift swaps, late logins, all in `staff_tz`.
- **BE-26 · Leave** · depends on BE-25 · **In review** (migration 0032)
  Built: tables `leave_types` (paid or unpaid, half days allowed, document required beyond N days, yearly quota with monthly or annual accrual, carry-forward cap, one compensatory type per company with an expiry, encashable flag, retired never deleted), `leave_policy` (one row per company saved whole under a `version`: leave year start month, notice days, longest request, half days, minimum cover and cover mode `warn`, `ask_reason` or `block`, weekly-off mask, whether weekly offs and holidays are excluded, backdating limit, absence-pattern thresholds, compensatory minutes), `leave_cover_rules` (per-department override of minimum and mode), `leave_requests`, `leave_comp_offs` and append-only `leave_adjustments`; capabilities `leave.request` (everyone), `leave.view` (lead, admin) and `leave.manage` (admin) beside the existing `leave.approve`. `/api/leave`: types (add, install-defaults, change, retire), policy and policy/change, cover-rules and cover-rules/set, balances, adjustments/add, preview, requests (list, add, decide, cancel), calendar, patterns, comp-offs (list, eligible, claim, decide).
  Balances are never stored: earned comes from the quota, the join month and the leave year as of today (monthly accrual is quota x months reached / 12 rounded down to half a day, annual grants the prorated year at once), plus adjustments, plus the carry-forward chain from earlier years capped per type, less approved days and waiting days. Changing a quota or the year start moves every balance at once. Days beyond the balance are recorded as `unpaid_days` when the request is approved (the figure payroll reads); a half day counts 0.5; weekly offs and staff holidays are excluded through the policy; a request cannot cross a leave-year boundary. The preview (`POST /api/leave/preview`) runs the same `scene` loader and `rules.plan_request` as the command, so "days would remain" equals what filing stores. Cover per department counts team members who have joined, less other people's approved and waiting leave on each counted day (half days weigh 0.5) and keeps the worst day; in block mode the department rows are locked `FOR NO KEY UPDATE` through `staff.lock_departments` while filing and approving, and approval counts only approved leave, so two racing approvals cannot both pass. Approver is the lead of the person's department or an admin (`leave.manage`), never a party to the request (`core.floors.own_request`, checked for both the account and the staff id). Absence patterns flag short absences (up to two counted days) that start on a Monday, end on a Friday or touch a staff holiday, over a window, once they reach a threshold. Compensatory days are earned from attendance through the new `attendance.extra_work` export (a worked staff holiday or rostered-off day, or approved overtime), claimed by the person, approved by the lead, spent oldest-expiry first by requests of the compensatory type, and lapse after the type's expiry. `leave.available_on(ctx, members, day)` extends attendance availability so approved whole-day leave makes a person unavailable (half days leave them available). Approval and cancellation of approved leave queue `orders.replace_unavailable_staff(staff_id, from_date, to_date)` when that job is registered (BE-17); until it is, nothing is queued and a warning is logged.
  Deferred: the web wiring; documents are a reference string only (storage waits for BE-11); a leave encashment or expiry ledger (payroll BE-27 reads `unpaid_days` and encashable); notifications to the approver; a leaver's requests drop out of the leave reads, which list only people who have not left.
  HR flows (no migration): `GET /api/leave/days?first&last&staff_member_id` lists approved leave per person and day (type, weight, unpaid share) from the allocation payroll reads (`pay_leave`), own with `leave.request` and the department or company with `leave.view`; `leave.on_leave(ctx, members, day)` returns the approved weight per person for the Assignment Capacity row's "On leave" (in `AWAITING_CALLER` until the orders or assignment side reads it); the `leave.cancel_after_leaving` job cancels waiting and approved requests that start after a leaver's last day, re-sequences unpaid days, queues re-placement and declines waiting comp-off claims, and is safe to run twice. `GET /api/leave/balances?on=` takes the leave module's day, so a day outside 1900 to 2200 is a 422 (0001-01-01 and 9999-12-31 were a 500).
- **BE-27 · Payroll** · depends on BE-26 · **In review** (migration 0037; waits on: approvers, salary-file banks)
  Built: tables `payroll_rates` (every statutory figure as an effective-dated row per kind, `pf`, `esi`, `professional_tax` per state, `tds_new`, `tds_old`, `gratuity`, `labour_code` (wage floor 50%), `overtime` (minimum 2x); each carries a source note and a `confirm_with_ca` flag that stays up until someone confirms it, and editing a row raises it again), `payroll_structures` (company default or per person, effective-dated: basic %, HRA % of basic, gratuity %, PF on full basic, salary credit day), `payroll_settings` (versioned: state for professional tax, calendar or fixed day basis, overtime base, encashment on or off and its divisor), `payroll_declarations` (old-regime deductions per person per financial year), `payroll_runs` (draft, approved, published), `payroll_adjustments` (arrears, reimbursements and recoveries on a draft run), `payroll_payslips` (the frozen inputs, outputs and statutory workings per person), `payroll_documents` (one per payslip, written by the `payroll.render_payslip` job on the `pdf` queue), `payroll_settlements` (full and final) and `payroll_exports` (a checksum and row count for each file made). Capabilities `payroll.view`, `payroll.manage` (admin), `payslips.own` (everyone) beside the existing `payroll.approve` and `payroll.publish`. Seeded per company by `install_payroll_defaults()`, which `provision_tenant()` calls: PF ceiling Rs 15,000 from 2014-09-01 and Rs 25,000 from 2026-09-17 (12% employee and employer, 8.33% pension inside the employer share, EDLI 0.5%, administration 0.5%), ESI ceiling Rs 21,000 (0.75% and 3.25%, periods Apr to Sep and Oct to Mar), Karnataka professional tax (nothing under Rs 25,000, then Rs 200 and Rs 300 in February) and Telangana, TDS slabs for both regimes with section 192 naming before 1 Apr 2026 and section 392, Form 138 and Form 130 from it, gratuity (5 years, 1 year for fixed term, 15/26, ceiling Rs 20 lakh), the 50% wage floor and the 2x overtime minimum.
  `/api/payroll`: rates (list, add, change, confirm), structures (list, set), settings (get, change, preview), declarations, runs (list, add, get, delete, adjustments add and remove, approve, publish, payslip, register, register.csv, cost, files/bank, files/ecr, files/esi), forms/138, settlements (list, preview, add, discard, approve, pay); `/api/payslips` for a person's own published payslips.
  A draft run is computed live; approving it writes the snapshot, so nothing about an approved run moves when a rate, a setting or attendance changes later. Both go through one code path (`rules/pay.py`), so a live figure and a frozen one cannot drift. Pay: the structure splits CTC into basic (never under the labour-code floor of 50% of CTC, flagged when lifted), HRA, special allowance, with employer PF and gratuity taken out of the CTC. Days: loss of pay is the person's unpaid leave days (`leave.pay_leave`, the `unpaid_days` allocated to the days of the request, half days weighing 0.5) plus attendance absences (`attendance.pay_facts`; a day with approved leave is never counted twice); days before joining or after leaving are not paid; the day basis is the calendar month or a fixed number. Overtime is the approved claim minutes at the hourly rate (gross or basic over the day basis and the standard day) times the attendance rate, never under the 2x table minimum. Rounding: EPF to the nearest rupee, ESI to the next higher rupee, taxable income to the nearest Rs 10, tax to the nearest rupee, money to the paisa. ESI coverage is decided once per contribution period from the structure gross and carried forward from the earlier payslip of that period. TDS spreads the projected annual tax (the year's earlier gross, this month and the structure for the months left) less tax already deducted over the months left, with the 4% cess and the new-regime rebate and marginal relief as table settings. Approval needs `payroll.approve` and a step-up, and refuses an approver who has arrears or reimbursements entered for themselves in the run (nobody approves their own; a salaried admin may approve the month their ordinary salary is in, because a company with one admin could not run payroll otherwise, and the owner may tighten this), writes one payslip row per person and the run totals, and queues one `payroll.render_payslip` per payslip; publishing needs `payroll.publish`, is refused while any payslip lacks its document (also enforced by a database trigger), and every transition checks the state it moves from (409 `payroll.run_state`). Snapshots, documents and approved runs are frozen by triggers and the app role has no UPDATE or DELETE on payslips, documents or exports. The bank file (generic NEFT CSV, name, sealed account number, IFSC, amount, narration, value date from the salary credit day) is made on demand from the snapshot with `payroll.view`, `people.pay.view` and a step-up, is audited in `security_events` and `payroll_exports` (no number is logged), and leaves out people with no bank details, listing them. The ECR (EPFO `#~#` text), the ESI monthly file (CSV, with a note: no spreadsheet library is installed, so the `.xls` is deferred) and the Form 138 quarter summary follow the same rules. Full and final: pro-rata salary to the last day (paid in a pay run or in the settlement, not both), leave encashment at basic over the divisor for encashable paid leave left (a setting), gratuity at 15/26 of last basic per completed year rounded up past six months, ceiling applied, recoveries and additions, drafted, approved by someone else with a step-up, then paid. The settings preview (`POST /api/payroll/settings/preview`) runs the same plan with a proposed settings row, structure or rate rows and returns last month's totals and each person's net before and after without saving.
  Deferred: the PDF itself (no PDF library is a dependency, so the document is the structured payslip and `pdf_state` stays `deferred` until BE-11 and `infrastructure/pdf.py`); `loans.record_recoveries` and loan EMIs (BE-28 owns loans; recoveries go in as run adjustments until then); the `.xls` ESIC file; the Form 138 official FVU layout and Form 130 (data only); labour welfare fund; professional tax slabs beyond Karnataka and Telangana (add rows); the web wiring; notifications on approve and publish.
  HR flows (migration 0052): reimbursement claims in `payroll_claims`: a person files one (what, amount above zero) with `payslips.own` at `POST /api/payslips/claims/add` and reads their own at `GET /api/payslips/claims`; it goes to the first pay month still open (`rules/claims.claim_month`); payroll lists them at `GET /api/payroll/claims?month&status` (`payroll.view`) and decides one at `POST /api/payroll/claims/{id}/decide` (`payroll.manage`, never the claimant, refused once that month's run is approved, the run row locked so approval and a decision cannot cross). The draft reads the month's approved claims as reimbursements (`Claim: <what>`), outside earnings and gross, so net carries them and approval freezes them; an approver with an approved claim in the month is refused like one with an adjustment. Approving a run is refused to whoever created it or added an adjustment to it (`core.floors.own_work`, decision 33). Tests: earnings add up to gross and net is gross less deductions plus reimbursed over random inputs; an approved correction turns an absent day paid in the draft; leave and a correction decided after approval leave the payslip as approved. Adversarial pass (`tests/flows/test_hr_adversarial.py`): a claim label is trimmed in the schema (a blank one was a 500); one person's adjustments and approved claims for a month stay under 10^11 (409 `payroll.extras_too_large`), since a larger payslip failed the draft views and the approval insert with a 500; amounts in words name crores of crores past a thousand crore; two admins making the same month's run at once get one run and a 409 `payroll.run_exists` instead of a 500. A settlement pays the leaver's approved claims that no run pays (the last month's, unless that month's approved run already paid the person, and every later month's), since the leaver is out of those runs. Deferred: settlement approval keeps only the own-request floor (decision 33 names pay runs). Second pass: once a leaver's settlement is approved, approving their claim for its month or later is refused with 409 `payroll.claim_after_settlement` (declining still works; the claimant's settlement row is locked so the two approvals cannot cross); `loans.record_recoveries` stamps each approved month on the open loans of the run's people (`loans.last_run_period`, migration 0056, backfilled from payslips), so `next_period` and the schedule of a loan paused across an approved month name the next open month. Third pass: someone brought back after their settlement (no last day, or a later one) has claims approved as usual for the months whose run they are in, and only the settled month stays refused; approving a claim and approving a settlement take the person's `payroll.settlement` advisory lock before the settlement row, so a claim approved before any settlement row existed makes that settlement's approval stale instead of being paid nowhere; `ClaimOut.can_approve` tells the screen when approval would be refused while declining still works.
- **BE-28 · Loans, petty cash, recruitment** · depends on BE-27 · **In review** · waits on: approvers, hiring as the only way in
  Done (migration 0039): loans with request, approve, reject, pause, resume, withdraw, preview and a payroll recovery hook, settings for limits, term and perquisite benchmark; petty cash boxes, vouchered ledger, entry ceiling and counts with variance; recruitment openings and a candidate pipeline whose join step creates the staff member. Capabilities `loans.*`, `petty_cash.*`, `recruitment.*`, granted to admin. Nobody decides their own loan. The loans, petty cash and recruitment screens read the server and keep the demo-mode fallback. Deferred: notifications on decisions, document storage for offers, per-department visibility filters.
  HR flows (migration 0051): recruitment moves a candidate back one stage (`POST /candidates/{id}/back`, not before Applied, never for joined, rejected or withdrawn) and marks one withdrawn with a reason (`POST /candidates/{id}/withdraw`), as decision U3 asks; rejecting or withdrawing stores the stage left (`left_stage`, backfilled from the events for rejected rows) and reopening returns there; the reason check covers both; `CandidateOut.stage_since` is the latest event's time. `LoanOut.next_period` names the month the next instalment comes off (the month after today's staff-zone month while requested, the first unpaid schedule month while open). Counts and boxes name the counter (`counted_by_name`, `last_counted_by_name`). `tests/flows/test_hr_*.py` drive hiring (opening to first sign-in and own records), attendance, leave, payroll, claims, loans, petty cash and the leaver through the API as the right roles, with refusals for the wrong role, department and version. Second pass (migration 0056): "withdrawn" is no longer a `stage` value, since adding it to the published enum broke the contract (seven oasdiff errors); a withdrawn candidate is `rejected` with `withdrawn_at` and `withdrawn_by_id` set (existing rows moved, the date and actor taken from the withdrawal event), the reason, `left_stage` and reopening work as before, refusals still say "withdrawn", and the event history keeps the `withdrawn` move.
  Loans and advances (limits from the CTC on the staff record, EMI into payroll, recoveries unique per
  loan and period, perquisite value) and the loan-limit preview; petty-cash ledger and blind counts
  with the custodian floor; recruitment pipeline where Joined calls `staff.create_staff` in the same
  transaction, unique on the candidate id.
  Review fixes 1 to 12 (migration 0044): loan preview returns no schedule when the request has problems or runs past the policy term, and starts in the staff zone month; pause and resume apply the own-request floor; loan recovery locks the open loans before computing and clamps to the outstanding balance; positive and non-negative Money types (`PositiveMoney`, `NonNegativeMoney`) on loans, petty cash and payroll inputs, and IntegrityErrors are mapped by constraint name; full and final adds the open loan balance as a recovery line, closes the loan on approval, and approval recomputes and refuses a stale draft; pay_settlement and publish_run need step-up, pay_settlement applies the own-request floor, and a draft that carries a month's salary cannot be discarded after that month's run; approval is refused while a rate in force is unconfirmed, the confirmer must differ from the last editor (`payroll_rates.edited_by_id`), a row used by an approved run cannot change, and `rate_sources` stores the rate values; the loan perquisite enters TDS as taxable-only income (`Adjustments.perquisite`, projected over the months left); petty cash enforces the float as a ceiling, a 7 day backdate limit, a dated-ledger overdraft check, no counts on retired boxes, a custodian with a login, and no custodian change while a count is due; guard_pay_run freezes created_by_id and published_by_id; the bank file runs account and IFSC through safe().
  Confirm with CA: ESIC wages exclude overtime by default (`esi` rate setting `include_overtime`, default false); confirm that treatment and the monthly perquisite method with the CA. Seeded rates are no longer approvable until each is confirmed by someone other than its last editor.
  Skipped: UNIQUE(tenant, staff_member_id) on settlements still blocks a second full and final for a rehired person (needs a product decision on reopening); concurrency tests for join and petty cash are not added.

### Phase 6 · Reference, reports, integrations, platform

- **BE-29 · Counties and link monitor** · depends on BE-12, BE-05 · **In review**
  Counties, link types, the link checker on each company's schedule (httpx2 + stamina, per-host limits;
  detects broken, moved, login-required and slow), notifications.
  Built: migration 0017, `counties` module (counties, county_links, rules, job `counties.check_links`, nightly
  schedule created with the first link, `/api/counties`, `/api/link-checks`), `infrastructure/http_client.py`.
  Deferred: link types as a table (kinds are free text), the check interval and notify settings, notifications.
- **BE-30 · Reports** · depends on BE-17, BE-22 · **In review**
  Read-only transactions; SQLAlchemy Core aggregations over a 90-day window; CSV and XLSX exports run as
  jobs that write a file.
  Done (migration 0038): `GET /api/reports/{kind}` for `received_delivered` (by day), `turnaround`
  (by client, product or stage: delivered, late, on-time basis points, average hours taken and promised),
  `productivity` (by person), `quality` (by person or stage, needs `quality.view`), `revenue` (by client
  or month, needs `pricing`), `aging` (open orders in age buckets with past-due counts, value only with
  `pricing`) and `sla_breaches` (late deliveries plus open overdue orders per deadline day). Each
  returns typed columns, rows and a totals row; windows default to 90 days in staff time and refuse
  more than 366; `client_id` and `product_id` filter; every figure respects `visible_order_ids`.
  Exports: `POST /api/reports/exports/add` (202) queues `reports.run_export`, which runs the same builder
  with the requester's frozen capabilities and writes CSV (UTF-8 BOM, formula cells neutralised) or XLSX
  (openpyxl, a CSV with a note when it is missing) into `report_exports.content` (bytea, capped at 5 MB,
  kept 7 days, swept on the next request); `GET /api/reports/exports`, `/exports/{id}` to poll and
  `/exports/{id}/file` to download (410 once expired). Exports are visible to their requester only.
  Capabilities `reports.view` and `reports.export` for admin and lead. Deferred: object storage for the
  files (waits on hosting, then `content` moves to a key), scheduled and emailed reports, staff
  productivity targets, web wiring of the reports screens.
  Review fixes (migration 0043): failed export jobs mark the row failed, illegal control characters are stripped, queued rows older than 15 minutes leave the pending cap and the cap runs under an advisory lock; downloads recheck live capabilities; `reports.purge_exports` runs nightly per company from `schedules`; numeric XLSX cells and the formula guard on text columns only; unpriced top clients rank by count then code; the aging file is named for the day; the preview trace needs `assign.view`; assignment settings commands take the assignment lock and map level foreign-key races to 409; a rule update cannot leave cover or prefer rules without people.
- **BE-31 · Notifications and integrations** · depends on BE-05 · **In review (notifications half)**
  `notifications`: in-app notifications, preferences, frozen outgoing email with Resend idempotency
  keys; the backend for frontend C10. `integrations`: Slack; Zapier REST hooks; signed outgoing webhooks
  with frozen payloads; QuickBooks Online (webhooks and change-data-capture, never polling, because
  reads are metered); optional Gmail and Microsoft Graph mailbox connections (Gmail read scopes need
  Google's annual CASA assessment); Titleflow is blocked on their documentation.
  Done (notifications): tables `notifications` (unique per recipient and dedupe key), `notification_preferences`
  (per account and kind: in app, email) and `outgoing_emails` (frozen, sent by `notifications.send_email`
  through `infrastructure/email.py` under `notification-email/<row id>`, no transaction open); capability
  `notifications.own` for admin, lead and staff; `notify(ctx, recipients, kind, Notice)` writes both
  channels per preference in the caller's transaction; endpoints to list (cursor paged, unread count),
  unread count, mark one or all read, get and set preferences, each limited to the caller's own rows.
  Producers as `notifications` jobs: broken county links after each link check, late orders and lead
  follow-ups on nightly schedules (08:30 and 08:00 staff time, installed for every company by
  `install_notification_defaults`), and a second role's end (`notifications.role_expired`, queued
  by `permissions.expire_roles`, to the person and whoever gave it). Deferred: the `integrations` module (Slack, Zapier hooks, signed
  outgoing webhooks, QuickBooks Online, Gmail and Microsoft Graph mailboxes, Titleflow), which all need
  credentials and external setup; a per-company recipient setting for link alerts (counties.manage
  holders for now); the web wiring of C10.
- **BE-32 · Platform-owner console** · depends on BE-12 · **In review**
  Tenant directory, plans, seat enforcement, suspend and reactivate, usage, all through the allowlisted
  functions; a jobs page over Procrastinate's tables, which only this module may read.
  Done (migration 0036): `/api/platform` routes for the directory, one company, provisioning with
  the first admin invite (queued as `auth.first_invite`), plan and seat changes (a limit below the
  seats in use is refused under the seat lock), suspend and reactivate with a reason (suspension
  revokes every session in one statement and the existing lookups already refuse a suspended
  company), monthly usage (orders, active accounts, storage fixed at 0 and flagged unmeasured), the
  jobs page (counts, recent failures with their error, retry of a failed job) and a platform event
  log; four platform-only `SECURITY DEFINER` functions; platform accounts sign in only with a
  passkey (`platform_accounts`, `platform_passkeys`, `platform_sessions`, invited by
  `python -m titlecrm.platform_account`); `job_failures` stores each failed attempt's error; the
  import-linter contract keeps `tenants/queue.py` the only reader of the job tables (the counties
  running check moved behind `tenants.job_running`); webauthn helpers moved to `core/passkeys.py`.
  Deferred: real storage measurement, plan catalogue and billing (S1), platform account recovery and
  passkey management, impersonation (BE-34).
- **BE-33 · Retire web/server** · depends on frontend D4 · **Not started**
  Once every navigation group reads from the backend, delete `web/server`; the backend owns migrations
  and RLS.
- **BE-39 · Search** · depends on BE-15, BE-29 · **In review** (`plans/search-everything.md`, spec `docs/superpowers/specs/2026-11-23-search-everything-design.md`)
  `GET /api/search` answers the Ctrl K box in one call, each module under its own rule and permission, and the Orders list's `q` reads orders the same way. Migrations: 0081 (trigram search indexes), 0082 (Team lead template gains `orders.read_all`) and 0083 (zip and instructions indexes and the SECURITY DEFINER search functions that return order ids only; the outer query keeps RLS and `visible_orders`).
  Lender words find orders in the search box but not on the Orders list until orders carry the lender (intake fills it on create).
  Deferred: the lender column, email bodies and the client's form text, the legal description, text of finished reports, "search older" (open decision 102), locked settings that start a message to an admin, and a private list of searches that found nothing.
- **BE-40 · Team chat** · depends on BE-09, BE-36 · **In review (merged into `main` locally, not pushed)** (migration 0084)
  Direct messages, department rooms, groups, Announcements and order threads (spec
  `docs/superpowers/specs/2026-11-23-team-chat-design.md` sections 10 and 11, plan
  `plans/team-chat.md`, owner answers `backend/decisions/team-chat.md`). Built: `modules/chat`
  (rules, service, queries, router, `stream.py`, `jobs.py`, `privacy.py`); `core/live.py`, the
  `NOTIFY` publisher and the per-process `LISTEN` hub on `TITLECRM_LISTEN_DATABASE_URL`; ten chat
  tables with the restrictive `chat_membership` policy and the `chat_fixed()` trigger
  (`ARCHITECTURE.md` section 5); the four `chat.*` permissions, blocked in support sessions; sync by
  transaction watermark; `GET /api/chat/stream` (`ARCHITECTURE.md` section 15, with
  `--timeout-graceful-shutdown 30`); presence published by attendance punches and the work desk;
  `chat.sync_rooms` (queued by staff, auth and tenants, nightly at 01:30), `chat.leave_company` on
  a disabled account, `chat.rejoin_company` on a re-enabled one and `chat.sync_order_thread`;
  `privacy.include_chat` with the unaudited `data_request_attachments`. Migration 0084 has run only
  on throwaway databases. Tested (Task 16 of the plan, `tests/chat`); the bugs it and the final
  review found are in `docs/STATUS.md`, 24 Nov, all fixed. The limits people will see: `docs/STATUS.md`, 24 Nov. Deferred: a break
  punch for presence (open decision 105); chat for new custom roles (open decision 107); chat membership in the audit log (open decision 108); lead
  changes in the permissions module (Open items); `orders/queries.py` reaching into a private
  `_holders`, and `working_now` keeping one arbitrary mark when someone works several stages.
  Deferred UI minors (web): "Seen by N of M" does not open the names; the panel takes focus again
  when it remounts while saved open; two Details are mounted below 68 rem (duplicate ids); no
  Unhide in Details, and Add people still shows when a group is full; focus is lost after Hide or
  Leave on the `/chat` page; Edit or cancel drops a half-typed draft; the first message in an empty
  conversation is not announced; the reply quote is missing for a message outside the loaded page;
  each bullet line is its own list; the mention list's avatar is not hidden from screen readers and
  the composer lacks `aria-multiline`; reaction labels repeat the emoji; the composer flashes for
  non-workers while an order card loads; held toasts are not re-checked for mute when they fold.

### Before the first client goes live

- **BE-34 · Go-live security** · depends on BE-08, BE-09 · **In review** (the in-code parts: refused-request logging, support access, ALTCHA, anomaly alerts, runbooks, scan CI)
  Impersonation, ALTCHA, anomaly alerts, the external penetration test, vulnerability scanning, the
  incident-response runbook with the reporting deadlines, SOC 2 readiness. From BE-08e: the
  owner console accepts only passkey sessions (platform staff must use passkeys; company admins
  already do, through the resolver); impersonation blocks permission changes; one generic hook that logs every
  refused `permissions.missing` attempt to the security log in its own transaction.
  Done (migration 0035, `ARCHITECTURE.md` section 10): the refusal hook (`core/refusals.py`,
  rate limited per account); support access (`tenants.is_platform`, `support_access_grants`,
  `start_impersonation()` and `end_impersonation()`, `platform.impersonate` and
  `auth.support_access.manage` as passkey-only capabilities, a banner in `GET /api/auth/me`,
  `audit_log.impersonator_id`, blocks on permission changes, pay reveal, factor, password, email and
  session changes); a stdlib ALTCHA v2 proof of work (`auth/proofs.py`, off by default); anomaly
  alerts (`security_alert` notifications from `notifications.watch_security` and a nightly
  `notifications.sweep_security`); `backend/docs/incident-response.md`,
  `backend/docs/soc2-readiness.md`, `backend/docs/vulnerability-scanning.md`, osv-scanner 2.6.0 pinned
  in `backend/scripts/scan.sh` and `.github/workflows/security.yml`. Deferred: the owner console
  that marks the platform company and its staff (BE-32), the web banner, ALTCHA widget and
  support-access screens, gitleaks, zizmor and syft in CI, and the owner actions (external
  penetration test by a CERT-In empanelled firm, six-monthly scans, counsel's sign-off on the
  notification deadlines, the SOC 2 process controls).
- **BE-34a · Sign-in review follow-ups** · depends on BE-34 · **In review**
  Built 20 Nov 2026 (`.superpowers/sdd/auth/security-fix-report.md`, `security-rereview.md`): shared
  PostgreSQL limits, uniform breach lookup, the web client's proof-of-work solver and enrol step. Left:
  the load balancer's own rate limit in front of the per-process flood limiter; recovery has no request
  screen in the web client yet (the solver is ready for it); L8 (unmount the app behind the lock) and the
  `style-src 'unsafe-inline'` CSP wait for the shell rebuild; decisions 89 (demo identity) and 90 (trust a
  browser separately) are the owner's.

- **BE-35 · Backups and restore** · depends on BE-11 · **Not started**
  Point-in-time recovery confirmed on the managed database; a restore rehearsed onto a scratch instance
  with the time it took recorded; repeated every quarter.
- **BE-36 · Retention and data requests** · depends on BE-09 · **In review** (migration 0033)
  Built: `retention_settings`, `retention_runs` (append-only) and `data_requests`; capabilities
  `privacy.request` (everyone) and `privacy.requests.manage` (admin); `/api/privacy` for retention
  settings and runs, run-now, and requests (file, list, get, export, cancel, process). The nightly
  `privacy.run_retention` job (02:30 Asia/Kolkata per company, on `schedules`, installed by
  `provision_tenant`) deletes oldest-first in 1000-row batches, one transaction each, for security
  events and audit log (13 months floor, `purge_logs` definer function and a table check), auth mail,
  login challenges and account links, and records the counts in `retention_runs` and a security
  event. Access builds a JSON export from auth, audit, staff (sealed values only with
  `people.pay.view` and a step-up), attendance and ratings. Correction applies detail changes.
  Erasure refuses while employed and keeps payroll records for 8 years after leaving, listing each
  kept part with reason and date; the rest is anonymised. Deferred: notifications and inbound raw
  email retention (listed, `enforced: false`, until BE-24 and BE-31 add the tables), documents
  retention, leave data in the export (BE-26), the 8-year period as a per-company setting.
- **BE-37 · Company export and offboarding** · depends on BE-22, BE-27 · **In review**
  A full export of one company's data; suspension, then deletion after the contract's retention
  period. Migration 0040 adds `company_exports` (bytea ZIP, 50 MB cap, 7-day expiry, SHA-256), the
  `company.export` capability (admin, passkey-only, blocked in support sessions) and eight columns
  on `tenants` (`retention_days` default 90, `suspended_at`, the deletion marks). Export: a company
  admin (`POST /api/company/exports/add`, step-up) or a platform operator (`POST
  /api/platform/tenants/{id}/exports/add`, passkey session) queues `tenants.run_export`, which
  writes one JSON file per table with only that company's rows, a manifest and a README. Sealed
  pay values are never decrypted: the `_encrypted` and `_lookup` columns, every binary column and
  password and code hashes are omitted, and the README says so. Only the requester can read or
  download a file. Deletion: `retention/change`, `deletion/mark` (suspended past retention),
  `deletion/confirm` (typed slug, a finished export made after the suspension, already
  downloaded), `deletion/cancel` (before confirm); the hourly `tenants.offboarding_sweep` flags
  overdue companies as `due` and never deletes by itself; confirming queues
  `tenants.delete_company`, which calls `platform_erase_batch` until the company and its audit rows
  are gone, leaving one `tenants` DELETE audit row and the platform events. Deferred: a web screen,
  deleting stored files once object storage exists, emailing the operator when a company becomes
  due. Coordinator: rechain `down_revision` of 0040 and `SCHEMA_REVISION` on merge.
- **BE-38 · Staging seed data** · depends on BE-15 · **In review**
  `scripts/seed.py`: demo companies, people, counties, orders and pay history, ported from
  `web/server/db/seed.ts` and the front end's seed, so staging shows the design's figures.
  Built with no migration. `uv run python -m scripts.seed [--company slug] [--scale small|design]`
  provisions the company through `titlecrm.provision` (a fixed id from the slug, so a rerun finds
  it) and then calls only service functions: company holidays, counties and their links, clients,
  products, rate cards, promise rules and budget splits, departments, staff with pay and invites,
  orders walked through their statuses with QC ratings, a held, a Doc Req, a canceled and a
  reopened order, delivered history, monthly and per-order invoices with payments (the design's
  billed and paid totals per client), leads with contacts and activity, shifts, sites, rosters,
  punches, a correction, a swap. `small` is two clients, ten people, two months and a few orders
  (seconds); `design` is the full 27 people, five clients, six months and about 2,500 orders
  (about ten minutes). `--as-of` fixes the moment treated as now; `--orders-per-invoice` caps the
  history. A second run for the same slug does nothing; a company that exists but was not seeded to
  the end is refused. It refuses production, and sets one shared password (printed with every
  sign-in) only in development and test; in staging the accounts stay invited and their invite
  mail is suppressed. The test seeds a small company against the testcontainer database and checks
  the counts, sign-in, staging, production and the no-op rerun. Deferred: leave, loans, petty
  cash, payroll runs, recruitment, intake and reports have no module yet, so the seed has none of
  their data; it then belongs here.

## Open items

- Hosting (not AWS): decides the key service, secret store, object storage and its client library,
  write-once log storage and the Resend region.
- Titleflow API documentation.
- PRD corrections before sign-off: the payroll figures above and the issues listed.
- The client generator, agreed with the frontend owner: the backend recommends Hey API; `web` A1
  still names openapi-typescript. The contract's location is settled: `contracts/openapi.yaml`.
- Whether ESIC still requires `.xls`.
- SQLAlchemy 2.1.0 was released on 24 Sep 2026; keep the 2.0.54 fallback until a 2.1.x patch release
  has been out for a few weeks.
- Chat rooms: lead changes made in the permissions module (access edits, role changes, an expiring
  second role) queue no `chat.sync_rooms`; the nightly 01:30 run reconciles them until they do.

## Frontend plan items that conflict with this design

The frontend list (root `TASKS.md`) was written before this design. These items need changing there,
with the frontend owner:

- A4 sends a tenant header. The company comes from the session and row-level security; the client
  never chooses it. Drop the header.
- A4 has no cross-site request header. Add the header carrying the HMAC of the session id, and the
  endpoint that returns it (the session cookie is HttpOnly).
- A4 sends `x-request-id`. The server makes the id and returns it in `X-Request-ID` and in every problem body; the client reads it and shows it, and never sends one.
- D5 plans silent token refresh. Sessions are server-side and there are no tokens; replace it with the
  idle-unlock screen, cross-tab sign-out and handling for an expired session.
- A1 names openapi-typescript; research picked Hey API (BE-04).
- A7's `Money {amount, currency}` holds the amount as a string or decimal, never a number.
- A5's error kinds map one to one onto the statuses in `ARCHITECTURE.md` section 11; `confirm` needs a
  UI that resends the request with the confirmed codes.
- No frontend task covers the sign-in screens: passkeys, authenticator codes, recovery codes, the
  password-strength meter, ALTCHA, idle unlock, step-up, the device list.
- C10's notification centre needs BE-31, and its polls send the header that keeps them from touching
  the session.

### Security review fixes (fix3-security) · In review

Done (migration 0041): impersonated requests always log and ignore `x-poll`, the action row shares the command transaction; `privacy.requests.manage` and `reports.export` are blocked in support sessions, as are leaving, notice and reactivation; subject account and staff member must match; `impersonation.started` is watched and queues the tenant check; `session_by_token` needs a live grant and `start_impersonation` locks the grants; platform sign-in has decoy credentials, rate limits and `platform.sign_in_failed` events; sealed values withheld in support sessions; month keys bounded to 1900 to 2200; job errors keep the exception type only; partial unique index for open data requests mapped to `privacy.already_open`; export sections report `truncated`; the platform company cannot be suspended; export downloads log `reports.downloaded`.

Deferred: the migration file and revision order note; web copy for the support-access expiry.

## Review fixes · HR, notifications, dashboard and seed · **In review**

- Done: leave unpaid days decided as of the leave dates in date order and re-sequenced on approval and cancellation; comp-off availability counts only grants valid on the first leave day; comp-off refused on a day claimed as overtime; breach job scoped to genuinely late orders and sent per recipient to those who may see each order; attendance corrections reject future times and conflicts with existing punches; swap approval needs both departments, a requester shift and no other open swap; unpriced top clients no longer rank by revenue; seed refuses outside development, test or staging unless `--allow`; web correction form handles overnight shifts and formats staff times in the company zone (`staff_tz` on `/attendance/today`).
- Deferred: snapshotting counted dates on the request (finding 8), blocking leave-type changes once in use (finding 12), the unbilled badge visibility, and swap checks against approved leave.
