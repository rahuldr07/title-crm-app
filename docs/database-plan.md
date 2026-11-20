# Title CRM database plan

PostgreSQL 16+ · FastAPI · SQLAlchemy 2 · Alembic. Every table, every column, every rule, for all phases. Nothing beyond the sign-in tables is built yet; this is the plan to review, correct and approve before code.

**18 schemas · 105 tables · 1358 columns** — STEP 0–1: 65 tables · STEP 2: 12 tables · STEP 3: 23 tables · STEP 4: 5 tables


**How to read it:** each table lists every column. *Grey italic* names are the standard columns every table carries; **bold** names are the table's own. STEP 0–1 = built first (foundation + core production), STEP 2 = sales & billing, STEP 3 = HRMS, STEP 4 = insight & admin.

---

## Read first: naming & storage rules

Every table follows these. A column that breaks one is a bug in the plan.

| Rule | What it means |
|---|---|
| **Names** | `snake_case`, lowercase, English. Tables plural (`orders`, `clients`). |
| **Schemas = modules** | 18 Postgres schemas (`identity`, `orders`, `hr` …). A module writes only its own schema's tables; others read through its API. |
| **Primary keys** | Business tables: `id uuid` (UUIDv7, made by the app, time-ordered). Small hand-kept lists use a `code` text key (`geo.states.code = 'PA'`, `catalog.products.code`). |
| **Company tag** | Every company table has `tenant_id`. Row-Level Security shows a company only its own rows. Every foreign key between company tables includes `tenant_id`, so a row can never point into another company. |
| **Links (foreign keys)** | `<singular>_id` (`order_id`); `_code` for code-keyed lists (`product_code`). Two links to one table get a role prefix (`assignee_account_id`, `decided_by_account_id`). Foreign keys are `RESTRICT`, never `CASCADE`; every foreign key has an index. |
| **"Who did it"** | Standard `created_by_account_id` / `updated_by_account_id`, filled by one database trigger from the signed-in person the API sets per transaction (empty = system or import). A specific act at another moment: `<verb>_by_account_id` (`approved_by_account_id`, `decided_by_account_id`). |
| **Time** | `_at` = `timestamptz` (exact moment, stored UTC). `_on` = `date`. `_time` = time of day. `_month` = `char(7)` `2026-09`. Time zones are IANA names (`Asia/Kolkata`). |
| **Happened or not** | A nullable `_at` instead of a boolean when *when* matters (`cancelled_at`, `approved_at`, `read_at`). Pure settings use `is_` / `has_`. |
| **Money** | `bigint` whole minor units: `_cents` (USD) and `_paise` (INR), plus `currency_code` where it can vary. Never a float. Percentages are basis points `_bps` (1000 = 10.00%). |
| **Units in names** | `_minutes`, `_hours`, `_days`, `_count`, `_bytes`, `_metres`. Never a bare number. |
| **Fixed lists** | `status` / `kind` / plain noun = text + `CHECK` (never a Postgres ENUM, so adding a value is one migration). `_code` = link to a lookup table. `_note` = free text. |
| **Numbers that aren't maths** | ZIP, FIPS, parcel, phone (E.164 `+14125550100`), PAN, IFSC are `text` (keeps leading zeros). `_number` = a text identifier. |
| **Emails** | `citext` (case-insensitive). |
| **jsonb** | Only for free-form payloads and frozen snapshots, never for anything filtered or joined on. |
| **Versions** | `lock_version` = protection against two people saving at once (409 on mismatch). `version` = a document's version. `revision` = a frozen record's correction number. |

### Standard columns

Every editable table ends with these four, filled automatically:

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it |

Append-only tables (history, ledgers, logs) have `occurred_at` + `created_at` + `created_by_account_id`, and the app role may only INSERT and SELECT them (no UPDATE or DELETE).

The full before/after of every change to an audited table is in `audit.audit_log` (who, when, request id, command, reason).

### Safety rules

| Rule | What it means |
|---|---|
| **No hard deletes of business data** | `disabled_at`, `cancelled_at`, `removed_at`, `retired_at`, `voided_at`. Privacy erasure anonymises (`anonymized_at`) instead of deleting. |
| **Snapshots** | Orders copy the price, surcharge and promise used. Invoices, pay runs and payslips are frozen: a correction is a new row (credit note, revision). |
| **Computed, never stored** | Past due, balances, outstanding amounts, leave balances, workloads and badge counts are worked out live from the rows, so two screens can't disagree. |
| **Encrypted** | PAN, Aadhaar, UAN, ESIC number, bank account, authenticator seeds, integration secrets and county portal passwords are encrypted with the company's own key (`_encrypted bytea`). An `_lookup` HMAC column allows exact-match search without decrypting. |
| **Constraint names** | `pk_<table>`, `fk_<table>_<cols>_<target>`, `uq_…`, `ix_…`, `ck_…`. |
| **Migrations** | Alembic, hand-reviewed, one branch, applied migrations never edited; renames in safe steps (add → copy → switch → drop later). |


---

## Schema `identity` · Identity

Companies, logins, sessions, second factors, roles and permissions. Built today in the public schema; moved into this schema in Step 0.


### `identity.tenants` · STEP 0–1

One company (workspace). Its own row is the only one a company can see.  
*the companies themselves (RLS on id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| **slug** | `text` | required | unique · CHECK ^[a-z0-9][a-z0-9-]{1,40}$ | keystone · used in URLs and the order number prefix |
| **name** | `text` | required |  | Keystone Abstract |
| **legal_name** | `text` | nullable |  |  |
| **order_prefix** | `text` | required | CHECK ^[A-Z]{2,4}$ | KA → order numbers KA-10231 |
| **plan_code** | `text` | required | CHECK standard · professional · enterprise | Set by the vendor |
| **seats** | `integer` | required | CHECK ≥ 1 | Accounts that can sign in (active + invited), decision P9 |
| **status** | `text` | required | CHECK active · suspended |  |
| **suspended_at** | `timestamptz` | nullable |  |  |
| **suspended_note** | `text` | nullable |  |  |
| **closed_at** | `timestamptz` | nullable |  | Workspace closed; data kept until retention ends |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_tenants_slug · uq_tenants_order_prefix

**Note:** RLS: a company sees only the row where id = its own tenant. Created only by the provision command (platform scope).

### `identity.accounts` · STEP 0–1

One person who can sign in to one company. Same email in two companies = two accounts.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **email** | `citext` | required | unique per tenant | Case-insensitive sign-in name |
| **full_name** | `text` | required |  |  |
| **status** | `text` | required | CHECK invited · active · disabled |  |
| **password_hash** | `text` | nullable |  | Argon2id + pepper; empty until the invite is accepted |
| **password_changed_at** | `timestamptz` | nullable |  |  |
| **password_checked_at** | `timestamptz` | nullable |  | Last breached-password check |
| **invited_at** | `timestamptz` | nullable |  |  |
| **invited_by_account_id** | `uuid` | nullable | FK accounts |  |
| **activated_at** | `timestamptz` | nullable |  | Invite accepted |
| **last_signed_in_at** | `timestamptz` | nullable |  |  |
| **disabled_at** | `timestamptz` | nullable |  | Blocks sign-in; history kept |
| **disabled_by_account_id** | `uuid` | nullable | FK accounts |  |
| **disabled_note** | `text` | nullable |  |  |
| **anonymized_at** | `timestamptz` | nullable |  | Privacy erasure: name/email replaced, history kept |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_accounts_tenant_id_email

**Note:** Never deleted. CHECK status = disabled ⇔ disabled_at is set. Built today (BE-08).

### `identity.account_sessions` · STEP 0–1

One signed-in browser, stored server-side.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **token_hash** | `bytea` | required | unique | SHA-256 of the cookie; raw token never stored |
| **method** | `text` | required | CHECK password · password+totp · password+passkey · password+recovery_code |  |
| **user_agent** | `text` | nullable |  |  |
| **ip_address** | `inet` | nullable |  |  |
| **last_seen_at** | `timestamptz` | required |  |  |
| **expires_at** | `timestamptz` | required |  | 24 hours absolute |
| **step_up_at** | `timestamptz` | nullable |  | Last re-check of identity (valid 5 min) |
| **reauth_failure_count** | `integer` | required | default 0 |  |
| **passkey_challenge** | `bytea` | nullable |  |  |
| **revoked_at** | `timestamptz` | nullable |  |  |
| **revoked_reason** | `text` | nullable | CHECK signed_out · signed_out_everywhere · admin_revoked · password_changed · account_disabled · replaced |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** ix_account_sessions_token_hash · ix_account_sessions_account_id_active WHERE revoked_at IS NULL

### `identity.login_challenges` · STEP 0–1

Between the password and the second factor.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **token_hash** | `bytea` | required | unique |  |
| **expires_at** | `timestamptz` | required |  | 10 minutes |
| **used_at** | `timestamptz` | nullable |  |  |
| **failure_count** | `integer` | required | default 0 · CHECK ≤ 5 |  |
| **passkey_challenge** | `bytea` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `identity.sign_in_policies` · STEP 0–1

Whether the company requires a second factor. No row = not required.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **is_second_factor_required** | `boolean` | required | default false | Decision: optional at launch |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_sign_in_policies_tenant_id

### `identity.totp_credentials` · STEP 0–1

Authenticator-app secret.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **seed_encrypted** | `bytea` | required |  | Encrypted with the company's key |
| **confirmed_at** | `timestamptz` | nullable |  | Null until the first correct code |
| **last_used_step** | `bigint` | nullable |  | Replay protection |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** one confirmed + one pending per account (partial unique indexes)

### `identity.passkeys` · STEP 0–1

A passkey or security key.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **credential_id** | `bytea` | required | unique per tenant |  |
| **public_key** | `bytea` | required |  |  |
| **sign_count** | `bigint` | required |  |  |
| **name** | `text` | required |  | 'Work laptop' |
| **last_used_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `identity.recovery_codes` · STEP 0–1

Ten backup codes, Argon2id hashed.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **code_hash** | `text` | required |  |  |
| **used_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `identity.account_links` · STEP 0–1

One-time emailed links: invite, reset, email change, recovery, 2FA reset.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **purpose** | `text` | required | CHECK invite · reset · email_change · recovery · second_factor_reset |  |
| **token_hash** | `bytea` | required | unique |  |
| **new_email** | `citext` | nullable |  | Email change only |
| **expires_at** | `timestamptz` | required |  |  |
| **used_at** | `timestamptz` | nullable |  |  |
| **revoked_at** | `timestamptz` | nullable |  |  |
| **failure_count** | `integer` | required | default 0 |  |
| **passkey_challenge** | `bytea` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `identity.sign_in_guards` · STEP 0–1

Failed-attempt counter per account (lockout with growing waits).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts · unique |  |
| **failure_count** | `integer` | required | default 0 |  |
| **wait_until** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `identity.known_devices` · STEP 0–1

Browsers this person used before; kept working during an attack.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **token_hash** | `bytea` | required |  |  |
| **failure_count** | `integer` | required | default 0 |  |
| **last_used_at** | `timestamptz` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_known_devices_tenant_id_account_id_token_hash

### `identity.second_factor_resets` · STEP 0–1

An admin resetting someone's second factors (a second admin approves for admins).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK accounts |  |
| **requested_by_account_id** | `uuid` | required | FK accounts |  |
| **identity_check_note** | `text` | required |  | How identity was confirmed |
| **code_hash** | `text` | required |  |  |
| **needs_approval** | `boolean` | required |  |  |
| **approved_by_account_id** | `uuid` | nullable | FK accounts |  |
| **approved_at** | `timestamptz` | nullable |  |  |
| **expires_at** | `timestamptz` | required |  |  |
| **completed_at** | `timestamptz` | nullable |  |  |
| **cancelled_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** CHECK requester ≠ target ≠ approver.

### `identity.security_events` · STEP 0–1

Security log: sign-ins, failures, step-ups, policy changes. Append-only, kept 13 months.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | nullable | FK accounts |  |
| **kind** | `text` | required |  | sign_in.password_ok, session.revoked … |
| **detail** | `jsonb` | required | default {} |  |
| **ip_address** | `inet` | nullable |  |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** ix_security_events_tenant_id_occurred_at

**Note:** App role may INSERT and SELECT only.

### `identity.capabilities` · STEP 0–1

The permission catalogue (rows of the permission matrix). Same for every company.  
*shared reference / global · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| **code** | `text` | required | PK · CHECK ^[a-z_]+(\.[a-z_]+)+$ | orders.create |
| **module** | `text` | required |  | orders, leave, payroll … groups the matrix by sidebar section |
| **action** | `text` | required | CHECK view · create · edit · delete · approve · publish · export · manage |  |
| **description** | `text` | required |  |  |
| **default_role_codes** | `text[]` | required | default {} |  |
| **needs_passkey** | `boolean` | required | default false | Held back from non-passkey sessions when 2FA is required |
| **is_hard_floor** | `boolean` | required | default false | Never grantable (override a hard block, approve own request, count own box) |
| **sort_order** | `smallint` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `identity.roles` · STEP 0–1

Built-in roles (admin, lead, staff) plus custom roles per company.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | nullable | CHECK admin · lead · staff (built-in only) |  |
| **name** | `text` | required | unique per tenant |  |
| **description** | `text` | nullable |  |  |
| **is_built_in** | `boolean` | required | default false | Admin and staff cannot be deleted |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_roles_tenant_id_code · uq_roles_tenant_id_name

### `identity.role_members` · STEP 0–1

Who holds which role.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **role_id** | `uuid` | required | FK roles |  |
| **account_id** | `uuid` | required | FK accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_role_members_tenant_id_role_id_account_id · ix_role_members_account_id

### `identity.department_members` · STEP 0–1

Who works in which department (one person may be in several).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **department_id** | `uuid` | required | FK company.departments (tenant_id, id) | Built today as a bare uuid; the BE-13 migration that creates departments adds this foreign key |
| **account_id** | `uuid` | required | FK accounts |  |
| **is_lead** | `boolean` | required | default false | Department lead approves leave etc. for this department |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_department_members_tenant_id_department_id_account_id

### `identity.grants` · STEP 0–1

One allow or deny of one capability, to a role, a department or a person.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **capability_code** | `text` | required | FK capabilities |  |
| **effect** | `text` | required | CHECK allow · deny |  |
| **role_id** | `uuid` | nullable | FK roles |  |
| **department_id** | `uuid` | nullable | FK company.departments (tenant_id, id) | Built today as a bare uuid; foreign key added by BE-13 |
| **account_id** | `uuid` | nullable | FK accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** CHECK exactly one of role_id / department_id / account_id. Resolution rule (decision pending): A = any deny wins (built), B = person > department > role. Hard-floor capabilities are refused by a trigger.

### `identity.permission_events` · STEP 0–1

Every permission change: who, why, what changed. Append-only.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **reason_note** | `text` | required |  |  |
| **detail** | `jsonb` | required |  | Grants before → after, people affected |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

---

## Schema `company` · Company

Company settings, holidays, departments and the stage naming every screen uses.


### `company.company_settings` · STEP 0–1

One row per company. Typed columns, not key/value.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **home_state_name** | `text` | nullable |  | India office state; drives professional tax |
| **staff_time_zone** | `text` | required | default Asia/Kolkata · valid IANA name |  |
| **client_time_zone** | `text` | required | default America/New_York |  |
| **date_format** | `text` | required | CHECK dd MMM yyyy · dd/MM/yyyy · MM/dd/yyyy · yyyy-MM-dd |  |
| **idle_timeout_minutes** | `smallint` | required | default 15 · CHECK 15–60 |  |
| **on_time_target_bps** | `integer` | required | default 9800 | 98.00%; dashboard on-time card |
| **logo_file_id** | `uuid` | nullable | FK files.files | Commitment report header |
| **support_email** | `citext` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_company_settings_tenant_id

### `company.holidays` · STEP 0–1

Holidays per calendar: India staff (availability) and US client (SLA clock).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **calendar** | `text` | required | CHECK staff · client |  |
| **holiday_on** | `date` | required |  |  |
| **name** | `text` | required |  |  |
| **is_optional** | `boolean` | required | default false |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_holidays_tenant_id_calendar_holiday_on WHERE removed_at IS NULL

### `company.departments` · STEP 0–1

The five working stages, one department each (decision P1).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | required | CHECK search · search_qc · typing · typing_qc · rts |  |
| **name** | `text` | required |  | Display name, from Naming |
| **short_code** | `text` | required |  | S, S.Q, T, T.Q, RTS |
| **pipeline_position** | `smallint` | required | CHECK 1–5 |  |
| **qc_of_department_id** | `uuid` | nullable | FK departments | Search QC checks Search; Typing QC checks Typing |
| **is_auto_assigned** | `boolean` | required | default true |  |
| **description** | `text` | nullable |  |  |
| **retired_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_departments_tenant_id_code · uq_departments_tenant_id_pipeline_position

**Note:** Doc Req is a status, not a department (P1): an order moves into it and back, and gets no stage row for it.

### `company.statuses` · STEP 0–1

Order statuses and their names (one name per concept).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | required | CHECK search · wip · search_qc · typing · typing_qc · rts · upload · sent · doc_req · hold · fee_approval · eff_date · clarification · canceled |  |
| **name** | `text` | required |  |  |
| **short_code** | `text` | required |  |  |
| **kind** | `text` | required | CHECK main · exception · terminal |  |
| **position** | `smallint` | required |  |  |
| **colour** | `text` | required | CHECK green · amber · red · blue · grey · purple |  |
| **pauses_clock** | `boolean` | required | default false | Doc Req, Fee Approval, Clarification, Eff Date, Hold |
| **needs_reason** | `boolean` | required | default false | Entering it needs a reason: every exception status and Canceled |
| **is_locked** | `boolean` | required | default false | Sent and Canceled: no edits; only an admin reopens Sent, with a reason (A4) |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_statuses_tenant_id_code

**Note:** main: search · wip · search_qc · typing · typing_qc · rts · upload; exception: doc_req · hold · fee_approval · eff_date · clarification; terminal: sent · canceled. The codes and kinds are fixed; a company renames and recolours only. The allowed moves are the transition table in orders/rules.py.

---

## Schema `geo` · Geography

US states, counties and their time zones. Shared reference data, the same for every company.


### `geo.states` · STEP 0–1

US states, DC and territories.  
*shared reference / global · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| **code** | `char(2)` | required | PK | PA |
| **fips_code** | `char(2)` | required | unique |  |
| **name** | `text` | required |  |  |
| **kind** | `text` | required | CHECK state · federal_district · territory |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `geo.counties` · STEP 0–1

Counties and equivalents, imported from the Census list.  
*shared reference / global · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| **state_code** | `char(2)` | required | FK states |  |
| **fips_code** | `char(5)` | required | unique | 42003 |
| **name** | `text` | required |  | Allegheny |
| **kind** | `text` | required | CHECK county · parish · borough · census_area · independent_city · planning_region · municipality |  |
| **time_zone** | `text` | required |  | Per county: KY, TN, IN, FL, TX span two zones |
| **retired_on** | `date` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** ix_counties_state_code

---

## Schema `catalog` · Catalogue

Products and the fixed lists every company starts from.


### `catalog.products` · STEP 0–1

Search products. Codes never reused or renamed.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| **code** | `text` | required | PK per tenant · CHECK ^[a-z0-9_]+$ | cos · tos · update · prlp · lien · y10 · y20 · y30 · y40 · fs_plus |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **name** | `text` | required |  | Two Owner Search |
| **short_name** | `text` | required |  | TOS |
| **category** | `text` | required | CHECK ownership · year_search · lien · legal_vesting · update · full_search |  |
| **search_depth_years** | `smallint` | nullable |  |  |
| **sort_order** | `smallint` | required |  |  |
| **retired_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** PRIMARY KEY (tenant_id, code)

**Note:** Per company, seeded from the PRD list at provisioning.

### `catalog.reasons` · STEP 0–1

Reasons picked from a list (cancel, hold, override, decline lead…).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **purpose** | `text` | required | CHECK cancel · hold · doc_req · fee_approval · eff_date · clarification · override · reopen · lost_lead |  |
| **code** | `text` | required |  |  |
| **name** | `text` | required |  |  |
| **sort_order** | `smallint` | required |  |  |
| **retired_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_reasons_tenant_id_purpose_code

---

## Schema `staff` · Staff

Staff records, shifts and pay identity (encrypted).


### `staff.staff_members` · STEP 0–1

One person on the staff, with or without a login.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | nullable | FK identity.accounts · unique where set | Empty until the person is invited; only accounts use seats (P9) |
| **full_name** | `text` | required |  |  |
| **work_email** | `citext` | nullable | unique per tenant where set | Where the invite goes |
| **employment_status** | `text` | required | CHECK active · on_notice · left · default active |  |
| **employee_code** | `text` | nullable | unique per tenant |  |
| **origin** | `text` | required | CHECK hired · added · imported | Decision P4 |
| **candidate_id** | `uuid` | nullable | FK hr.candidates | Set when origin = hired |
| **phone_e164** | `text` | nullable | CHECK E.164 |  |
| **personal_email** | `citext` | nullable |  |  |
| **address_note** | `text` | nullable |  |  |
| **emergency_contact_name** | `text` | nullable |  |  |
| **emergency_contact_relation** | `text` | nullable |  |  |
| **emergency_contact_phone_e164** | `text` | nullable |  |  |
| **born_on** | `date` | nullable |  |  |
| **joined_on** | `date` | required |  |  |
| **left_on** | `date` | nullable |  |  |
| **leaving_reason_note** | `text` | nullable |  |  |
| **daily_target_count** | `smallint` | required | default 10 · CHECK 0–200 | Stage tasks a day; 0 = never auto-assigned |
| **shift_id** | `uuid` | nullable | FK staff.shifts |  |
| **level_id** | `uuid` | nullable | FK assignment.levels |  |
| **site_id** | `uuid` | nullable | FK hr.sites | Usual office |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_staff_members_tenant_id_account_id WHERE account_id IS NOT NULL · uq_staff_members_tenant_id_work_email WHERE work_email IS NOT NULL

**Note:** A bulk import (P4) creates staff without accounts, so it uses no seats. CHECK employment_status = left ⇔ left_on is set. Leaving disables the account and queues orders.replace_unavailable_staff and the BE-13 clean-up jobs.

### `staff.shifts` · STEP 0–1

Named shifts, stored as start + length so overnight shifts work.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | required |  |  |
| **name** | `text` | required |  | US shift |
| **starts_time** | `time` | required |  | 15:30 IST |
| **duration_minutes** | `smallint` | required | CHECK 60–960 | 540 = 9h |
| **rest_weekdays** | `smallint[]` | required | default {6,7} | ISO weekday numbers |
| **colour** | `text` | nullable |  |  |
| **retired_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_shifts_tenant_id_code

### `staff.staff_pay_details` · STEP 0–1

Pay identity (BE-13). Every identifier sealed per company, each with an HMAC fingerprint.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff_members · unique |  |
| **pan_encrypted** | `bytea` | nullable |  |  |
| **pan_lookup** | `bytea` | nullable |  | HMAC for duplicate checks |
| **aadhaar_encrypted** | `bytea` | nullable |  |  |
| **aadhaar_lookup** | `bytea` | nullable |  |  |
| **uan_encrypted** | `bytea` | nullable |  |  |
| **uan_lookup** | `bytea` | nullable |  |  |
| **esic_number_encrypted** | `bytea` | nullable |  |  |
| **esic_number_lookup** | `bytea` | nullable |  |  |
| **bank_account_encrypted** | `bytea` | nullable |  |  |
| **bank_account_lookup** | `bytea` | nullable |  |  |
| **bank_ifsc** | `text` | nullable | CHECK ^[A-Z]{4}0[A-Z0-9]{6}$ | A public branch code, so stored plain |
| **bank_account_name** | `text` | nullable |  |  |
| **tax_regime** | `text` | required | CHECK new · old · default new |  |
| **annual_ctc_paise** | `bigint` | required | CHECK ≥ 0 | Cost to company; the only salary figure stored per person |
| **ctc_effective_on** | `date` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Reveal needs step-up and writes a security event. Never in logs or job arguments.

---

## Schema `clients` · Clients

Clients, contacts, rate cards and the turnaround they are promised.


### `clients.clients` · STEP 0–1

Title companies that send orders.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | required | CHECK ^[A-Z0-9]{2,8}$ | MGR |
| **name** | `text` | required |  |  |
| **legal_name** | `text` | nullable |  |  |
| **billing_email** | `citext` | nullable |  |  |
| **phone_e164** | `text` | nullable |  |  |
| **payment_terms_days** | `smallint` | required | default 30 |  |
| **lead_id** | `uuid` | nullable | FK sales.leads | Won from this lead |
| **delivery_method** | `text` | required | CHECK email · qualia · titleflow · default email | Decision P16 |
| **invoices_every_order** | `boolean` | required | default false | P8: an invoice per delivered order instead of the monthly one |
| **priority_divisor** | `smallint` | nullable | CHECK ≥ 1 | P5 per-client override; empty = company setting |
| **rush_divisor** | `smallint` | nullable | CHECK ≥ 1 |  |
| **rush_minimum_hours** | `smallint` | nullable | CHECK ≥ 1 |  |
| **deactivated_at** | `timestamptz` | nullable |  |  |
| **notes** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_clients_tenant_id_code · uq_clients_tenant_id_lead_id WHERE lead_id IS NOT NULL

### `clients.client_contacts` · STEP 0–1

People at a client: orders, billing, delivery.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **client_id** | `uuid` | required | FK clients |  |
| **full_name** | `text` | required |  |  |
| **email** | `citext` | nullable |  |  |
| **phone_e164** | `text` | nullable |  |  |
| **purpose** | `text` | required | CHECK orders · billing · delivery · other |  |
| **is_primary** | `boolean` | required | default false |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** CHECK email or phone is set. Delivery (P16) and client requests (P17) go to the primary contact of that purpose.

### `clients.rate_cards` · STEP 0–1

Price per client × product, effective-dated. A price change is a new row.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **client_id** | `uuid` | nullable | FK clients | Empty = the company's list price for every client |
| **product_code** | `text` | nullable | FK catalog.products | Empty = every product |
| **price_cents** | `bigint` | required | CHECK ≥ 0 | PRLP 2900 = $29.00 |
| **priority_surcharge_cents** | `bigint` | required | default 400 |  |
| **rush_surcharge_cents** | `bigint` | required | default 900 |  |
| **currency_code** | `char(3)` | required | default USD |  |
| **effective_on** | `date` | required |  |  |
| **ended_on** | `date` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_rate_cards_scope (tenant_id, client_id, product_code, effective_on) NULLS NOT DISTINCT

**Note:** Most specific wins: client × product, then client × any, then any × product, then any × any; among those, the latest effective_on not after the order's day. Orders copy the price; later edits never change old orders.

### `clients.promise_rules` · STEP 0–1

Turnaround promised per client × product. Most specific wins; one fallback.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **client_id** | `uuid` | nullable | FK clients | Empty = every client |
| **product_code** | `text` | nullable | FK catalog.products | Empty = every product |
| **promise_hours** | `smallint` | required | CHECK 1–720 | MGR × LIEN = 24 |
| **is_placeholder** | `boolean` | required | default false | Shown as 'assumption' until confirmed |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_promise_rules_scope (tenant_id, client_id, product_code) NULLS NOT DISTINCT WHERE removed_at IS NULL

**Note:** Most specific wins, in the same order as rate cards; the any × any row is the fallback every company is provisioned with.

### `clients.sla_settings` · STEP 0–1

How the clock runs. One row per company.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **buffer_bps** | `integer` | required | default 1000 | 10% held back first (decision P2) |
| **search_bps** | `integer` | required | default 5000 |  |
| **search_qc_bps** | `integer` | required | default 1100 |  |
| **typing_bps** | `integer` | required | default 2500 |  |
| **typing_qc_bps** | `integer` | required | default 1000 |  |
| **rts_bps** | `integer` | required | default 400 |  |
| **clock_starts** | `text` | required | CHECK email_received · order_created |  |
| **is_business_hours_only** | `boolean` | required | default false |  |
| **business_day_start_time** | `time` | required | default 09:00 | In client_time_zone |
| **business_day_end_time** | `time` | required | default 18:00 |  |
| **business_weekdays** | `smallint[]` | required | default {1,2,3,4,5} |  |
| **deadline_time_zone** | `text` | required | CHECK client · staff |  |
| **priority_divisor** | `smallint` | required | default 2 | Decision P5 |
| **rush_divisor** | `smallint` | required | default 4 |  |
| **rush_minimum_hours** | `smallint` | required | default 4 |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_sla_settings_tenant_id

**Note:** CHECK the five stage bps total 10000 (they split the time after the buffer).

### `clients.product_budget_splits` · STEP 0–1

Optional per-product or rush stage split overriding the company default.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **product_code** | `text` | nullable | FK catalog.products |  |
| **tier** | `text` | nullable | CHECK standard · priority · rush |  |
| **search_bps** | `integer` | required |  |  |
| **search_qc_bps** | `integer` | required |  |  |
| **typing_bps** | `integer` | required |  |  |
| **typing_qc_bps** | `integer` | required |  |  |
| **rts_bps** | `integer` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** CHECK total 10000; CHECK product_code or tier is set.

---

## Schema `orders` · Orders

Orders, their five stages, history, clock pauses, documents and the commitment report.


### `orders.orders` · STEP 0–1

One search order. The heart of the database.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **number** | `text` | required | unique per tenant | KA-10231, from a per-company counter at confirmation |
| **client_id** | `uuid` | required | FK clients.clients |  |
| **client_file_number** | `text` | nullable |  | The client's own file number; searchable (A1) |
| **product_code** | `text` | required | FK catalog.products |  |
| **tier** | `text` | required | CHECK standard · priority · rush |  |
| **channel** | `text` | required | CHECK manual · email · phone · qualia · titleflow |  |
| **intake_message_id** | `uuid` | nullable | FK intake.messages |  |
| **status_code** | `text` | required | FK company.statuses (tenant_id, code) | Current status |
| **resume_status_code** | `text` | nullable | FK company.statuses (tenant_id, code) | Where an exception branch returns to |
| **property_street_line1** | `text` | required |  |  |
| **property_street_line2** | `text` | nullable |  |  |
| **property_city** | `text` | required |  |  |
| **property_state_code** | `char(2)` | required | FK geo.states |  |
| **property_county_id** | `uuid` | required | FK geo.counties |  |
| **property_zip_code** | `text` | nullable | CHECK ^\d{5}(-\d{4})?$ |  |
| **parcel_number** | `text` | nullable |  | As typed |
| **parcel_number_normalized** | `text` | nullable |  |  |
| **effective_on** | `date` | nullable |  |  |
| **instructions** | `text` | nullable |  | Carried verbatim to the searcher |
| **received_at** | `timestamptz` | required |  | Email arrival or creation, per clock setting |
| **promise_hours** | `smallint` | required |  | Snapshot of the rule used |
| **due_at** | `timestamptz` | required |  | Computed, never typed; moved by clock pauses |
| **rate_card_id** | `uuid` | nullable | FK clients.rate_cards | The card the price came from |
| **price_cents** | `bigint` | required |  | Snapshot |
| **surcharge_cents** | `bigint` | required | default 0 |  |
| **total_cents** | `bigint` | required | CHECK = price_cents + surcharge_cents |  |
| **currency_code** | `char(3)` | required | default USD |  |
| **fee_breakdown** | `jsonb` | required |  | Frozen build-up the preview showed: card, rule matched, base, tier, surcharge, total |
| **delivered_at** | `timestamptz` | nullable |  |  |
| **delivery_method** | `text` | nullable | CHECK email · qualia · titleflow |  |
| **cancelled_at** | `timestamptz` | nullable |  |  |
| **cancelled_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **cancel_reason_code** | `text` | nullable | FK catalog.reasons (purpose cancel) |  |
| **cancel_note** | `text` | nullable |  |  |
| **reopened_at** | `timestamptz` | nullable |  | Admin reopened after Sent (decision A4) |
| **reopened_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **reopen_reason_code** | `text` | nullable | FK catalog.reasons (purpose reopen) |  |
| **reopen_note** | `text` | nullable |  |  |
| **lock_version** | `integer` | required | default 0 | Stops two people overwriting each other (409 on mismatch) |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_orders_tenant_id_number · ix_orders_tenant_id_status_code_due_at · ix_orders_tenant_id_client_id_received_at · ix_orders_tenant_id_client_file_number

**Note:** Past due is never stored: now > due_at while not paused and not delivered. Never deleted, only Canceled with a reason (A5): CHECK status canceled ⇔ cancelled_at and cancel_reason_code set. CHECK reopened_at ⇒ reopen_reason_code set. Every move and edit sends the lock_version it saw; a stale one is 409 (moves also send the status they move from). Buyers and sellers are order_parties rows.

### `orders.order_parties` · STEP 0–1

Buyers/borrowers and sellers, one name per row (indexed for lien search).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **party_role** | `text` | required | CHECK buyer · seller |  |
| **party_kind** | `text` | required | CHECK person · organization |  |
| **full_name** | `text` | required |  |  |
| **sort_order** | `smallint` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** ix_order_parties_full_name (trigram)

### `orders.order_stages` · STEP 0–1

One row per working stage of an order: always exactly five.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **department_id** | `uuid` | required | FK company.departments |  |
| **status** | `text` | required | CHECK unplaced · assigned · in_progress · finished |  |
| **assignee_account_id** | `uuid` | nullable | FK identity.accounts | Empty = unplaced (exception) |
| **planned_on** | `date` | nullable |  | Staff-zone day it counts against the target |
| **checkpoint_at** | `timestamptz` | nullable |  | When this stage must be done (budget) |
| **assigned_at** | `timestamptz` | nullable |  |  |
| **assigned_by** | `text` | nullable | CHECK engine · manual · reassigned |  |
| **overridden_by_account_id** | `uuid` | nullable | FK identity.accounts | Who assigned past a soft block (P3) |
| **overridden_at** | `timestamptz` | nullable |  |  |
| **override_reason_code** | `text` | nullable | FK catalog.reasons (purpose override) | Why; required with overridden_by |
| **override_note** | `text` | nullable |  |  |
| **started_at** | `timestamptz` | nullable |  |  |
| **finished_at** | `timestamptz` | nullable |  |  |
| **finished_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **lock_version** | `integer` | required | default 0 | Stops two people overwriting each other (409 on mismatch) |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_order_stages_tenant_id_order_id_department_id · ix_order_stages_assignee_open (assignee_account_id, planned_on) WHERE finished_at IS NULL

**Note:** Self-review (hard block): the person on a QC stage may never be the one who worked (finished_by, else assignee) its paired stage, in either direction; enforced in the engine and a trigger. CHECK status = finished ⇔ finished_at and finished_by set. The QC rating of a stage is its qc_ratings row (P19).

### `orders.order_events` · STEP 0–1

Permanent history of an order. Append-only.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **order_stage_id** | `uuid` | nullable | FK order_stages |  |
| **kind** | `text` | required | CHECK created · edited · moved · assigned · reassigned · overridden · stage_finished · paused · resumed · due_changed · delivered · cancelled · reopened · note_added |  |
| **from_status_code** | `text` | nullable | FK company.statuses |  |
| **to_status_code** | `text` | nullable | FK company.statuses |  |
| **reason_code** | `text` | nullable | FK catalog.reasons |  |
| **reason_note** | `text` | nullable |  |  |
| **data** | `jsonb` | required | default {} | e.g. old/new due date |
| **actor_kind** | `text` | required | CHECK person · engine · system |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** ix_order_events_order_id_occurred_at

### `orders.order_clock_pauses` · STEP 0–1

When the SLA clock stopped (Doc Req, Hold, Fee Approval, Eff Date, Clarification).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **status_code** | `text` | required | FK company.statuses |  |
| **started_at** | `timestamptz` | required |  |  |
| **ended_at** | `timestamptz` | nullable |  |  |
| **ended_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **note** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_order_clock_pauses_open (order_id) WHERE ended_at IS NULL

### `orders.order_notes` · STEP 0–1

Notes on an order.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **body** | `text` | required | CHECK length ≤ 5000 |  |
| **visibility** | `text` | required | CHECK internal · client_visible |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `orders.order_documents` · STEP 0–1

Delivery checklist: each document and its file.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **kind** | `text` | required | CHECK search_package · vesting_deed · open_mortgages · judgments_liens · tax_status · cover_letter · other |  |
| **file_id** | `uuid` | nullable | FK files.files |  |
| **version** | `integer` | required | CHECK ≥ 1 |  |
| **ready_at** | `timestamptz` | nullable |  |  |
| **ready_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_order_documents_tenant_id_order_id_kind_version

### `orders.commitment_reports` · STEP 0–1

Fields captured during production that feed the commitment.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders · unique |  |
| **vesting** | `text` | nullable |  | husband and wife |
| **legal_description** | `text` | nullable |  |  |
| **lot** | `text` | nullable |  |  |
| **block** | `text` | nullable |  |  |
| **plan_name** | `text` | nullable |  |  |
| **plat_book_page** | `text` | nullable |  |  |
| **open_mortgages** | `jsonb` | required | default [] | List shown in the report |
| **judgments_liens** | `jsonb` | required | default [] |  |
| **tax_status_note** | `text` | nullable |  |  |
| **pdf_file_id** | `uuid` | nullable | FK files.files |  |
| **generated_at** | `timestamptz` | nullable |  |  |
| **lock_version** | `integer` | required | default 0 | Stops two people overwriting each other (409 on mismatch) |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `orders.qc_ratings` · STEP 0–1

QC score of a checked stage (decision P19).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_stage_id** | `uuid` | required | FK order_stages | The stage being rated |
| **rated_by_account_id** | `uuid` | required | FK identity.accounts |  |
| **accuracy_score** | `smallint` | required | CHECK 1–5 |  |
| **completeness_score** | `smallint` | required | CHECK 1–5 |  |
| **format_score** | `smallint` | required | CHECK 1–5 |  |
| **comment** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_qc_ratings_tenant_id_order_stage_id

**Note:** Rated by whoever holds the paired QC stage, before finishing it (P19); never by the person who worked it. Defect = any score ≤ 3 (computed, not stored).

### `orders.order_costs` · STEP 2

Out-of-pocket costs on an order (copy fees, county fees).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders |  |
| **description** | `text` | required |  |  |
| **amount_cents** | `bigint` | required | CHECK ≥ 0 |  |
| **currency_code** | `char(3)` | required | default USD |  |
| **is_billable** | `boolean` | required | default true |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `assignment` · Assignment

The rules engine, coverage levels and the exceptions queue.


### `assignment.rules` · STEP 0–1

The ordered rules engine (Rules 1–8 + custom).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **position** | `smallint` | required |  |  |
| **name** | `text` | required |  |  |
| **kind** | `text` | required | CHECK block · route · cover · prefer |  |
| **strength** | `text` | required | CHECK hard · soft | Decision P3: hard never overridden |
| **code** | `text` | required | CHECK department · availability · daily_target · self_review · product_group · coverage_area · coverage_product · emptiest_first · custom |  |
| **settings** | `jsonb` | required | default {} | e.g. LIEN typing → group of typists |
| **is_locked** | `boolean` | required | default false |  |
| **disabled_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_rules_tenant_id_position

### `assignment.levels` · STEP 0–1

Coverage ladder for Search and Search QC.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **name** | `text` | required |  | Level 1 |
| **meaning_note** | `text` | nullable |  |  |
| **rank** | `smallint` | required |  |  |
| **all_products** | `boolean` | required | default false |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `assignment.level_products` · STEP 0–1

Products a level may search.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **level_id** | `uuid` | required | FK levels |  |
| **product_code** | `text` | required | FK catalog.products |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_level_products_tenant_id_level_id_product_code

### `assignment.level_areas` · STEP 0–1

States (whole) or single counties a level covers.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **level_id** | `uuid` | required | FK levels |  |
| **state_code** | `char(2)` | required | FK geo.states |  |
| **county_id** | `uuid` | nullable | FK geo.counties | Empty = whole state |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_level_areas (tenant_id, level_id, state_code, coalesce(county_id))

### `assignment.product_groups` · STEP 0–1

Named routing groups (e.g. LIEN typists).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **name** | `text` | required |  |  |
| **product_code** | `text` | required | FK catalog.products |  |
| **department_id** | `uuid` | required | FK company.departments |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `assignment.product_group_members` · STEP 0–1

People in a routing group.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **product_group_id** | `uuid` | required | FK product_groups |  |
| **account_id** | `uuid` | required | FK identity.accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `assignment.placement_traces` · STEP 0–1

Why a stage went where it did (explainable answer). Append-only.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_stage_id** | `uuid` | required | FK orders.order_stages |  |
| **rule_id** | `uuid` | nullable | FK rules |  |
| **pool_before_count** | `smallint` | required |  |  |
| **pool_after_count** | `smallint` | required |  |  |
| **outcome** | `text` | required | CHECK narrowed · unchanged · emptied · chose |  |
| **data** | `jsonb` | required | default {} |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** ix_placement_traces_order_stage_id

**Note:** Rule impact stats ('changed the answer 443 times') are counted from here.

### `assignment.exceptions` · STEP 0–1

Stages that could not be placed, grouped by cause.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_stage_id** | `uuid` | required | FK orders.order_stages · unique open |  |
| **cause_code** | `text` | required |  | everyone_at_target · nobody_covers_county · department_empty … |
| **cause_note** | `text` | required |  |  |
| **deferred_until_at** | `timestamptz` | nullable |  |  |
| **resolved_at** | `timestamptz` | nullable |  |  |
| **resolution** | `text` | nullable | CHECK placed · assigned_anyway · cancelled |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_exceptions_open (order_stage_id) WHERE resolved_at IS NULL

---

## Schema `intake` · Intake

Order emails, attachments and what was read out of them.


### `intake.mailboxes` · STEP 0–1

The address(es) orders arrive at.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **address** | `citext` | required | unique | orders@keystone.titlecrm.com |
| **provider** | `text` | required | CHECK resend_inbound · gmail · outlook |  |
| **connection_id** | `uuid` | nullable | FK integrations.connections |  |
| **disabled_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `intake.messages` · STEP 0–1

One inbound order email.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **mailbox_id** | `uuid` | required | FK mailboxes |  |
| **message_id_header** | `text` | required | unique per tenant | Duplicate guard |
| **from_address** | `citext` | required |  |  |
| **subject** | `text` | required |  |  |
| **received_at** | `timestamptz` | required |  |  |
| **raw_file_id** | `uuid` | required | FK files.files | Original MIME |
| **content_hash** | `bytea` | required |  | Catches forwarded copies |
| **state** | `text` | required | CHECK ready · duplicate · matches_order · dismissed · converted · failed |  |
| **duplicate_of_message_id** | `uuid` | nullable | FK messages |  |
| **matched_order_id** | `uuid` | nullable | FK orders.orders |  |
| **parsed** | `jsonb` | required | default {} | Extracted fields with evidence quotes |
| **handled_at** | `timestamptz` | nullable |  |  |
| **handled_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_messages_tenant_id_message_id_header · ix_messages_tenant_id_state_received_at

### `intake.message_attachments` · STEP 0–1

Attachments listed per email.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **message_id** | `uuid` | required | FK messages |  |
| **file_id** | `uuid` | required | FK files.files |  |
| **file_name** | `text` | required |  |  |
| **size_bytes** | `bigint` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `files` · Files

Facts about stored files; the bytes live in object storage.


### `files.files` · STEP 0–1

One stored file. Never overwritten: a changed file is a new row.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **storage_key** | `text` | required | unique | Object-storage path |
| **file_name** | `text` | required |  |  |
| **content_type** | `text` | required |  |  |
| **size_bytes** | `bigint` | required | CHECK ≥ 0 |  |
| **sha256** | `bytea` | required |  |  |
| **scanned_at** | `timestamptz` | nullable |  | Virus scan |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `comms` · Comms

Notifications, outgoing email, client requests.


### `comms.notifications` · STEP 0–1

The bell list: one row per person per event.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK identity.accounts |  |
| **kind** | `text` | required |  | order.assigned, leave.approved … |
| **title** | `text` | required |  |  |
| **body** | `text` | nullable |  |  |
| **link_path** | `text` | nullable |  |  |
| **read_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** ix_notifications_unread (account_id) WHERE read_at IS NULL

### `comms.email_messages` · STEP 0–1

Every outgoing email, frozen so a retry sends the same content.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | nullable | FK identity.accounts |  |
| **to_address** | `citext` | required |  |  |
| **kind** | `text` | required |  |  |
| **subject** | `text` | required |  |  |
| **body** | `text` | required |  |  |
| **sealed_token** | `bytea` | nullable |  | Encrypted link token, filled at send time |
| **provider_message_id** | `text` | nullable |  |  |
| **status** | `text` | required | CHECK queued · sent · delivered · bounced · failed |  |
| **sent_at** | `timestamptz` | nullable |  |  |
| **last_error** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Today auth emails use identity.auth_emails; merged here in Step 0.

### `comms.client_requests` · STEP 0–1

A Doc Req or Clarification sent to the client (decision P17).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **order_id** | `uuid` | required | FK orders.orders |  |
| **kind** | `text` | required | CHECK doc_req · clarification |  |
| **client_contact_id** | `uuid` | nullable | FK clients.client_contacts |  |
| **to_address** | `citext` | required |  |  |
| **message** | `text` | required |  |  |
| **email_message_id** | `uuid` | nullable | FK email_messages |  |
| **replied_at** | `timestamptz` | nullable |  |  |
| **reply_message_id** | `uuid` | nullable | FK intake.messages |  |
| **closed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `comms.notification_preferences` · STEP 4

Per-person opt-in/out per notification kind.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **account_id** | `uuid` | required | FK identity.accounts |  |
| **kind** | `text` | required |  |  |
| **in_app** | `boolean` | required | default true |  |
| **by_email** | `boolean` | required | default false |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_notification_preferences_tenant_id_account_id_kind

---

## Schema `sales` · Sales

Leads and their contacts.


### `sales.leads` · STEP 2

Firms you are trying to win.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **company_name** | `text` | required |  |  |
| **location_note** | `text` | nullable |  |  |
| **status** | `text` | required | CHECK new · contacted · interested · not_now · won · lost |  |
| **owner_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **last_contacted_on** | `date` | nullable |  | Staleness (amber 14d, red 30d) computed from this |
| **follow_up_flagged_at** | `timestamptz` | nullable |  |  |
| **lost_reason_code** | `text` | nullable | FK catalog.reasons (purpose lost_lead) |  |
| **won_at** | `timestamptz` | nullable |  |  |
| **notes** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** ix_leads_tenant_id_status_last_contacted_on

### `sales.lead_contacts` · STEP 2

People at a lead.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **lead_id** | `uuid` | required | FK leads |  |
| **full_name** | `text` | required |  |  |
| **email** | `citext` | nullable |  |  |
| **phone_e164** | `text` | nullable |  |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `sales.lead_activities` · STEP 2

Calls, emails, meetings logged against a lead. Append-only.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **lead_id** | `uuid` | required | FK leads |  |
| **kind** | `text` | required | CHECK call · email · meeting · note |  |
| **summary** | `text` | required |  |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

---

## Schema `billing` · Billing

Invoices (frozen once issued), payments and credit notes.


### `billing.invoices` · STEP 2

An issued invoice. Frozen once issued; corrections are credit notes.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **number** | `text` | required | unique per tenant | INV-2026-0042, from a counter |
| **client_id** | `uuid` | required | FK clients.clients |  |
| **period_month** | `char(7)` | nullable |  | 2026-09 for monthly invoices |
| **issued_on** | `date` | required |  |  |
| **due_on** | `date` | required |  |  |
| **currency_code** | `char(3)` | required | default USD |  |
| **subtotal_cents** | `bigint` | required |  |  |
| **total_cents** | `bigint` | required |  |  |
| **client_snapshot** | `jsonb` | required |  | Name, address, terms as they were at issue |
| **pdf_file_id** | `uuid` | nullable | FK files.files |  |
| **sent_at** | `timestamptz` | nullable |  |  |
| **voided_at** | `timestamptz` | nullable |  |  |
| **void_note** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Outstanding = total − payments − credits, computed live; status (open/part paid/overdue/paid) computed, never stored. Per-order vs monthly invoicing: decision pending.

### `billing.invoice_lines` · STEP 2

One delivered order (or cost) on an invoice. Insert-only.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **invoice_id** | `uuid` | required | FK invoices |  |
| **order_id** | `uuid` | nullable | FK orders.orders |  |
| **description** | `text` | required |  |  |
| **quantity** | `integer` | required | default 1 |  |
| **unit_cents** | `bigint` | required |  |  |
| **amount_cents** | `bigint` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_invoice_lines_tenant_id_order_id WHERE order_id IS NOT NULL (an order is billed once)

### `billing.payments` · STEP 2

Money received against an invoice.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **invoice_id** | `uuid` | required | FK invoices |  |
| **received_on** | `date` | required |  |  |
| **amount_cents** | `bigint` | required | CHECK > 0 |  |
| **method** | `text` | required | CHECK ach · wire · check · card · other |  |
| **reference** | `text` | nullable |  |  |
| **quickbooks_id** | `text` | nullable |  |  |
| **voided_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Overpayment refused by the service.

### `billing.credit_notes` · STEP 2

Corrections to an issued invoice.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **number** | `text` | required | unique per tenant |  |
| **invoice_id** | `uuid` | required | FK invoices |  |
| **issued_on** | `date` | required |  |  |
| **amount_cents** | `bigint` | required | CHECK > 0 |  |
| **reason_note** | `text` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `hr` · HR

Attendance, leave, loans, petty cash and recruitment.


### `hr.sites` · STEP 3

Office sites with a geofence.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **name** | `text` | required |  | Hyderabad office |
| **latitude** | `numeric(9,6)` | required |  |  |
| **longitude** | `numeric(9,6)` | required |  |  |
| **radius_metres** | `integer` | required | default 250 |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `hr.roster_entries` · STEP 3

A person's shift on a day when it differs from their usual one (swaps, changes).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **work_on** | `date` | required |  |  |
| **shift_id** | `uuid` | nullable | FK staff.shifts | Empty = rest day |
| **source** | `text` | required | CHECK planned · swap · change |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_roster_entries_tenant_id_staff_member_id_work_on

### `hr.punches` · STEP 3

Check-in / check-out with location (consent required).  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **direction** | `text` | required | CHECK in · out |  |
| **punched_at** | `timestamptz` | required |  |  |
| **latitude** | `numeric(9,6)` | nullable |  |  |
| **longitude** | `numeric(9,6)` | nullable |  |  |
| **accuracy_metres** | `integer` | nullable |  |  |
| **site_id** | `uuid` | nullable | FK sites | Empty = away from site (flagged, never refused) |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** ix_punches_staff_member_id_punched_at

### `hr.attendance_corrections` · STEP 3

Fix a missed punch; system record vs claim, approved by the lead.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **work_on** | `date` | required |  |  |
| **kind** | `text` | required | CHECK missed_in · missed_out · no_punch |  |
| **claimed_in_at** | `timestamptz` | nullable |  |  |
| **claimed_out_at** | `timestamptz` | nullable |  |  |
| **reason** | `text` | required |  |  |
| **decision** | `text` | nullable | CHECK approved · declined |  |
| **decided_at** | `timestamptz` | nullable |  |  |
| **decided_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Hard floor: decider ≠ requester.

### `hr.overtime_claims` · STEP 3

Overtime hours claimed and approved.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **work_on** | `date` | required |  |  |
| **minutes** | `integer` | required | CHECK > 0 |  |
| **reason** | `text` | required |  |  |
| **decision** | `text` | nullable | CHECK approved · declined |  |
| **decided_at** | `timestamptz` | nullable |  |  |
| **decided_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `hr.shift_swaps` · STEP 3

One person covers another's day; both agree, then the lead approves.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **requester_staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **cover_staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **work_on** | `date` | required |  |  |
| **cover_agreed_at** | `timestamptz` | nullable |  |  |
| **decision** | `text` | nullable | CHECK approved · declined |  |
| **decided_at** | `timestamptz` | nullable |  |  |
| **decided_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `hr.time_rules` · STEP 3

Late-login and overtime rules (one row per company, effective-dated).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **effective_on** | `date` | required |  |  |
| **late_grace_minutes** | `smallint` | required | default 10 |  |
| **overtime_after_minutes** | `smallint` | required | default 540 |  |
| **overtime_rate_bps** | `integer` | required | default 20000 | 2× (Code on Wages s.14; PRD's 1× is non-compliant) |
| **overtime_monthly_cap_minutes** | `integer` | required | default 1200 |  |
| **overtime_needs_approval** | `boolean` | required | default true |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_time_rules_tenant_id_effective_on

### `hr.leave_types` · STEP 3

Paid, Casual, Sick, Comp off, Unpaid … fully configurable.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | required |  |  |
| **name** | `text` | required |  |  |
| **days_per_year** | `numeric(5,2)` | required |  | 0 = earned, not granted (comp off) |
| **accrual_per_month** | `numeric(5,2)` | nullable |  |  |
| **carry_over_cap_days** | `numeric(5,2)` | required | default 0 |  |
| **is_encashable** | `boolean` | required | default false |  |
| **expires_after_days** | `smallint` | nullable |  | Comp off: 60 |
| **medical_note_after_days** | `smallint` | nullable |  |  |
| **behaviour_note** | `text` | nullable |  |  |
| **retired_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_leave_types_tenant_id_code

**Note:** A type someone has used cannot be removed, only retired.

### `hr.leave_policies` · STEP 3

Application and coverage rules (one row per company).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **leave_year_starts_month** | `smallint` | required | default 4 | April (fiscal) or 1 (calendar) |
| **notice_days** | `smallint` | required | default 3 |  |
| **longest_request_days** | `smallint` | required | default 10 |  |
| **allows_half_days** | `boolean` | required | default true |  |
| **minimum_cover_count** | `smallint` | required | default 1 |  |
| **cover_mode** | `text` | required | CHECK warn · ask_reason · block |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_leave_policies_tenant_id

### `hr.leave_requests` · STEP 3

A leave request and its decision.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **leave_type_id** | `uuid` | required | FK leave_types |  |
| **starts_on** | `date` | required |  |  |
| **ends_on** | `date` | required |  |  |
| **days** | `numeric(5,2)` | required |  | Half days allowed |
| **reason** | `text` | nullable |  |  |
| **cover_reason** | `text` | nullable |  |  |
| **status** | `text` | required | CHECK waiting · approved · declined · cancelled |  |
| **decided_at** | `timestamptz` | nullable |  |  |
| **decided_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **decision_note** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Hard floor: decider ≠ requester. Balance = ledger sum, never typed.

### `hr.leave_ledger` · STEP 3

Every accrual, use, carry-over, expiry and adjustment. Balance = sum.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **leave_type_id** | `uuid` | required | FK leave_types |  |
| **effective_on** | `date` | required |  |  |
| **days** | `numeric(5,2)` | required |  | + earned / − taken |
| **kind** | `text` | required | CHECK accrual · taken · carry_over · expiry · adjustment · encashment |  |
| **leave_request_id** | `uuid` | nullable | FK leave_requests |  |
| **note** | `text` | nullable |  |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

### `hr.loans` · STEP 3

Staff loans (EMI) and salary advances (one month).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **kind** | `text` | required | CHECK loan · advance |  |
| **principal_paise** | `bigint` | required | CHECK > 0 |  |
| **emi_paise** | `bigint` | required |  |  |
| **months** | `smallint` | required |  |  |
| **first_recovery_month** | `char(7)` | required |  | 2026-11 |
| **reason** | `text` | nullable |  |  |
| **status** | `text` | required | CHECK requested · active · paused · closed · rejected |  |
| **decided_at** | `timestamptz` | nullable |  |  |
| **decided_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Limits checked on request: advance ≤ 50% net, loan ≤ 2× gross, one of each at a time. Balance = principal − recoveries.

### `hr.loan_recoveries` · STEP 3

One EMI deducted in one pay run (or at full-and-final).  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **loan_id** | `uuid` | required | FK loans |  |
| **pay_run_id** | `uuid` | nullable | FK payroll.pay_runs |  |
| **period_month** | `char(7)` | required |  |  |
| **amount_paise** | `bigint` | required | CHECK > 0 |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** uq_loan_recoveries_tenant_id_loan_id_period_month

### `hr.petty_cash_boxes` · STEP 3

A cash box and its rules.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **name** | `text` | required |  |  |
| **float_paise** | `bigint` | required |  |  |
| **ceiling_paise** | `bigint` | required |  |  |
| **custodian_account_id** | `uuid` | required | FK identity.accounts |  |
| **count_every_days** | `smallint` | required | default 7 |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `hr.petty_cash_entries` · STEP 3

Ledger lines; the balance is computed, never typed.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **box_id** | `uuid` | required | FK petty_cash_boxes |  |
| **entry_on** | `date` | required |  |  |
| **direction** | `text` | required | CHECK in · out |  |
| **amount_paise** | `bigint` | required | CHECK > 0 |  |
| **purpose** | `text` | required |  |  |
| **taken_by_name** | `text` | nullable |  |  |
| **voucher_number** | `text` | nullable |  | Empty = unvouched (flagged) |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

### `hr.petty_cash_counts` · STEP 3

Blind physical counts by someone other than the custodian.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **box_id** | `uuid` | required | FK petty_cash_boxes |  |
| **counted_at** | `timestamptz` | required |  |  |
| **counted_by_account_id** | `uuid` | required | FK identity.accounts |  |
| **counted_paise** | `bigint` | required |  |  |
| **ledger_paise** | `bigint` | required |  | Snapshot at count time |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Note:** Hard floor: counter ≠ custodian.

### `hr.openings` · STEP 3

A position to hire for, with its justification.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **department_id** | `uuid` | required | FK company.departments |  |
| **title** | `text` | required |  |  |
| **seats_count** | `smallint` | required | default 1 |  |
| **employment_type** | `text` | required | CHECK full_time · part_time · contract · intern |  |
| **justification** | `text` | required |  | Mandatory; stays on the opening |
| **closed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `hr.candidates` · STEP 3

A candidate moving through the hiring pipeline.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **opening_id** | `uuid` | required | FK openings |  |
| **full_name** | `text` | required |  |  |
| **email** | `citext` | nullable |  |  |
| **phone_e164** | `text` | nullable |  |  |
| **experience_years** | `numeric(4,1)` | nullable |  |  |
| **source** | `text` | required | CHECK naukri · referral · walk_in · agency · other |  |
| **stage** | `text` | required | CHECK applied · screened · interview · offer · verification · joined · rejected |  |
| **notes** | `text` | nullable |  |  |
| **joined_staff_member_id** | `uuid` | nullable | FK staff.staff_members · unique |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `payroll` · Payroll

Statutory rates, pay runs and payslips (frozen once approved).


### `payroll.statutory_rates` · STEP 3

PF, ESI, PT, gratuity, tax slabs. Effective-dated; never in code.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **kind** | `text` | required | CHECK pf · esi · professional_tax · gratuity · income_tax · labour_welfare |  |
| **state_name** | `text` | nullable |  | For professional tax |
| **effective_on** | `date` | required |  |  |
| **settings** | `jsonb` | required |  | Slabs and rates, e.g. the owner's PF/ESI/PT table |
| **source_note** | `text` | required |  | Notification / CA confirmation |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_statutory_rates_tenant_id_kind_state_name_effective_on

### `payroll.salary_structures` · STEP 3

How CTC splits into basic, HRA, special. Effective-dated.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **effective_on** | `date` | required |  |  |
| **basic_bps** | `integer` | required | default 5000 · CHECK ≥ 5000 (Labour Codes) |  |
| **hra_bps_of_basic** | `integer` | required | default 4000 |  |
| **gratuity_bps_of_basic** | `integer` | required | default 481 |  |
| **pf_on_full_basic** | `boolean` | required | default false |  |
| **salary_credit_day** | `smallint` | required | default 7 |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `payroll.pay_runs` · STEP 3

One month's run: draft → approved → published.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **period_month** | `char(7)` | required | unique per tenant |  |
| **status** | `text` | required | CHECK draft · attendance_locked · approved · published |  |
| **attendance_locked_at** | `timestamptz` | nullable |  |  |
| **approved_at** | `timestamptz` | nullable |  |  |
| **approved_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **published_at** | `timestamptz` | nullable |  |  |
| **bank_file_id** | `uuid` | nullable | FK files.files |  |
| **lock_version** | `integer` | required | default 0 | Stops two people overwriting each other (409 on mismatch) |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Approved runs are frozen: rates, attendance and claims are copied into payslips.

### `payroll.payslips` · STEP 3

One person's frozen payslip. Insert-only; a correction is a new row.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **pay_run_id** | `uuid` | required | FK pay_runs |  |
| **staff_member_id** | `uuid` | required | FK staff.staff_members |  |
| **revision** | `smallint` | required | default 1 |  |
| **days_present** | `numeric(5,2)` | required |  |  |
| **paid_leave_days** | `numeric(5,2)` | required |  |  |
| **unpaid_days** | `numeric(5,2)` | required |  |  |
| **gross_paise** | `bigint` | required |  |  |
| **deductions_paise** | `bigint` | required |  |  |
| **net_paise** | `bigint` | required |  |  |
| **lines** | `jsonb` | required |  | Earnings, PF, ESI, PT, TDS, LOP, loan EMI + balance after |
| **employer_lines** | `jsonb` | required |  | Employer PF, ESI, gratuity |
| **pdf_file_id** | `uuid` | nullable | FK files.files |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** uq_payslips_tenant_id_pay_run_id_staff_member_id_revision

**Note:** A person sees only their own payslips, once published.

### `payroll.settlements` · STEP 3

Full and final for a leaver.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **staff_member_id** | `uuid` | required | FK staff.staff_members · unique |  |
| **last_working_on** | `date` | required |  |  |
| **lines** | `jsonb` | required |  | Salary to last day, leave encashment, gratuity, advance recovery |
| **net_paise** | `bigint` | required |  |  |
| **approved_at** | `timestamptz` | nullable |  |  |
| **approved_by_account_id** | `uuid` | nullable | FK identity.accounts |  |
| **paid_on** | `date` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `reference` · Reference

County links and the link monitor.


### `reference.link_types` · STEP 4

Recorder, Assessor, Judgment, Tax … extensible per company.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **code** | `text` | required |  |  |
| **name** | `text` | required |  |  |
| **is_required** | `boolean` | required | default true |  |
| **position** | `smallint` | required |  |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_link_types_tenant_id_code

### `reference.county_records` · STEP 4

The company's own record of a county.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **county_id** | `uuid` | required | FK geo.counties |  |
| **index_start_year** | `smallint` | nullable |  | Empty = manual (courthouse trip) |
| **notes** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_county_records_tenant_id_county_id

### `reference.county_links` · STEP 4

One URL per county per link type, with its health.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **county_record_id** | `uuid` | required | FK county_records |  |
| **link_type_id** | `uuid` | required | FK link_types |  |
| **url** | `text` | nullable |  |  |
| **health** | `text` | required | CHECK working · not_working · moved · slow · login_required · no_link |  |
| **health_since_at** | `timestamptz` | nullable |  |  |
| **last_checked_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_county_links_tenant_id_county_record_id_link_type_id

### `reference.link_checks` · STEP 4

Every automatic link check. Append-only.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **county_link_id** | `uuid` | required | FK county_links |  |
| **http_status** | `smallint` | nullable |  |  |
| **final_url** | `text` | nullable |  |  |
| **elapsed_ms** | `integer` | nullable |  |  |
| **result** | `text` | required |  |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

### `reference.portal_credentials` · STEP 2

County portal logins, encrypted (Integrations §3.4).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **county_record_id** | `uuid` | required | FK county_records |  |
| **username_encrypted** | `bytea` | required |  |  |
| **password_encrypted** | `bytea` | required |  |  |
| **note** | `text` | nullable |  |  |
| **removed_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Note:** Reveal needs step-up and writes a security event.

---

## Schema `integrations` · Integrations

Connections to Gmail/Outlook, QuickBooks, Slack, Zapier, Qualia, Titleflow.


### `integrations.connections` · STEP 2

One connected outside system.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **provider** | `text` | required | CHECK gmail · outlook · quickbooks · slack · zapier · qualia · titleflow |  |
| **status** | `text` | required | CHECK connected · error · disconnected |  |
| **secrets_encrypted** | `bytea` | nullable |  | OAuth tokens / API keys |
| **settings** | `jsonb` | required | default {} |  |
| **connected_at** | `timestamptz` | nullable |  |  |
| **disconnected_at** | `timestamptz` | nullable |  |  |
| **last_error** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_connections_tenant_id_provider

### `integrations.webhook_endpoints` · STEP 2

Outgoing webhooks (Zapier REST hooks, custom).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **connection_id** | `uuid` | nullable | FK connections |  |
| **url** | `text` | required |  |  |
| **events** | `text[]` | required |  |  |
| **secret_encrypted** | `bytea` | required |  |  |
| **disabled_at** | `timestamptz` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

### `integrations.webhook_deliveries` · STEP 2

Each outgoing webhook call, frozen payload.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **webhook_endpoint_id** | `uuid` | required | FK webhook_endpoints |  |
| **event** | `text` | required |  |  |
| **payload** | `jsonb` | required |  |  |
| **attempt_count** | `integer` | required | default 0 |  |
| **delivered_at** | `timestamptz` | nullable |  |  |
| **last_status** | `smallint` | nullable |  |  |
| **last_error** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

---

## Schema `audit` · Audit & platform

The change log, jobs and incoming webhooks.


### `audit.audit_log` · STEP 0–1

Who changed what, when and why: every insert/update/delete on audited tables (trigger). Monthly partitions.  
*company table (RLS on tenant_id) · append-only*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **table_name** | `text` | required |  |  |
| **row_id** | `uuid` | required |  |  |
| **operation** | `text` | required | CHECK INSERT · UPDATE · DELETE |  |
| **old_values** | `jsonb` | nullable |  |  |
| **new_values** | `jsonb` | nullable |  |  |
| **redacted_changes** | `text[]` | nullable |  | Secret columns: changed but not shown |
| **actor_account_id** | `uuid` | nullable |  |  |
| **request_id** | `text` | nullable |  |  |
| **command** | `text` | nullable |  | orders.create |
| **reason_note** | `text` | nullable |  |  |
| *occurred_at* | `timestamptz` | required |  | When it happened (may differ from created_at for imports) |
| *created_at* | `timestamptz` | required | default now() | When the row was written |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who caused it; empty = system |

**Keys & indexes:** ix_audit_log_tenant_id_table_name_row_id · ix_audit_log_tenant_id_occurred_at

**Note:** Built today.

### `audit.counters` · STEP 0–1

Per-company running numbers (orders, invoices, credit notes).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **kind** | `text` | required | CHECK order · invoice · credit_note |  |
| **value** | `bigint` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_counters_tenant_id_kind

**Note:** Built today as tenant_counters.

### `audit.schedules` · STEP 0–1

Per-company scheduled jobs in local time (nightly re-placement, link checks …).  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **job** | `text` | required |  |  |
| **local_time** | `time` | required |  |  |
| **weekdays_mask** | `smallint` | required | CHECK 1–127 |  |
| **time_zone** | `text` | required |  |  |
| **next_run_at** | `timestamptz` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_schedules_tenant_id_job

**Note:** Built today.

### `audit.inbound_events` · STEP 0–1

Incoming webhooks (Resend, QuickBooks, Zapier). Stored first, processed once.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **source** | `text` | required |  |  |
| **external_event_id** | `text` | required |  |  |
| **event_type** | `text` | required |  |  |
| **payload** | `jsonb` | required |  |  |
| **received_at** | `timestamptz` | required |  |  |
| **processed_at** | `timestamptz` | nullable |  |  |
| **attempt_count** | `integer` | required | default 0 |  |
| **last_error** | `text` | nullable |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_inbound_events_source_external_event_id

**Note:** Built today.

### `audit.company_keysets` · STEP 0–1

Each company's encryption keys, wrapped by the master key.  
*company table (RLS on tenant_id) · editable*

| Column | Type | Null? | Rule | Meaning |
|---|---|---|---|---|
| *id* | `uuid` | required | PK | UUIDv7, generated by the app |
| *tenant_id* | `uuid` | required | FK identity.tenants | Which company owns the row; Row-Level Security filters on it |
| **purpose** | `text` | required | CHECK aead · mac |  |
| **keyset_encrypted** | `bytea` | required |  |  |
| *created_at* | `timestamptz` | required | default now() | When the row was made |
| *updated_at* | `timestamptz` | required | set by trigger | When it last changed |
| *created_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who made it; empty = system or import |
| *updated_by_account_id* | `uuid` | nullable | FK identity.accounts · set by trigger | Who last changed it; full history in audit.audit_log |

**Keys & indexes:** uq_company_keysets_tenant_id_purpose

**Note:** Built today. App role cannot delete.

---

## Safety net: who can see which rows (Row-Level Security)

The API checks permissions first. Row-Level Security is the second lock, enforced by Postgres itself: even a buggy query cannot return another company's rows. For each request the API sets `app.tenant_id` and `app.account_id` inside the transaction (`SET LOCAL`), and connects as `titlecrm_app`, a role that owns no tables and has no BYPASSRLS, so it cannot switch the rules off.

| Rows | A staff member | A lead / admin | The vendor (platform scope) |
|---|---|---|---|
| `geo.*`, `identity.capabilities` | All (reference data) | All | All, and can edit |
| `identity.tenants` | Own company only | Own company only | All (provisioning, suspend) |
| Every other company table | Own company only; the API narrows further (e.g. staff see only orders with a stage assigned to them) | Own company only | None, unless impersonating with the company's permission |
| `identity.security_events`, `audit.audit_log` | None | Own company (with `audit.view`) | Own platform actions |

## How the core tables connect

```mermaid
erDiagram
    TENANTS ||--o{ ACCOUNTS : employs
    ACCOUNTS ||--o| STAFF_MEMBERS : "HR profile"
    TENANTS ||--o{ DEPARTMENTS : has
    ACCOUNTS }o--o{ DEPARTMENTS : "department_members"
    TENANTS ||--o{ CLIENTS : serves
    CLIENTS ||--o{ RATE_CARDS : "priced by"
    PRODUCTS ||--o{ RATE_CARDS : "priced in"
    CLIENTS ||--o{ ORDERS : places
    PRODUCTS ||--o{ ORDERS : "ordered as"
    COUNTIES ||--o{ ORDERS : "property in"
    ORDERS ||--|{ ORDER_STAGES : "5 stages"
    DEPARTMENTS ||--o{ ORDER_STAGES : does
    ACCOUNTS ||--o{ ORDER_STAGES : assigned
    ORDERS ||--o{ ORDER_EVENTS : history
    ORDERS ||--o{ ORDER_CLOCK_PAUSES : paused
    ORDERS ||--o{ INVOICE_LINES : billed
    INVOICES ||--|{ INVOICE_LINES : contains
    STAFF_MEMBERS ||--o{ LEAVE_REQUESTS : requests
    STAFF_MEMBERS ||--o{ PAYSLIPS : paid
```

## What moves from today's backend

Built today (sign-in, permissions, audit) in the `public` schema. Step 0 moves them into `identity` / `audit` and applies these rules:

| Today | Plan |
|---|---|
| `public.*` tables | `identity.*`, `audit.*` schemas |
| Money as `numeric(14,2)` | `bigint` `_cents` / `_paise` + `currency_code` |
| No `created_by_account_id` / `updated_by_account_id` on rows | Added to every table, set by trigger |
| A few permission tables `ON DELETE CASCADE` | `RESTRICT`; removal is a soft `removed_at` |
| `name` on accounts | `full_name` |
| `auth_emails` | `comms.email_messages` |
| `tenant_counters` | `audit.counters` |

## Decisions still open

| # | Question | Affects |
|---|---|---|
| D-A | Permission conflict: **A** any deny wins (built) or **B** person > department > role | `identity.grants` resolver |
| D-B | Invoices: one per delivered order or one per client per month | `billing.invoices.period_month` usage |
| D-C | Salary slabs: the ₹20,000–22,000 gap, slab edges, PF base, office state, employer share | `payroll.statutory_rates` seed |
| D-D | Hosting | object storage behind `files.files`, key service behind `_encrypted` columns |
| D-E | Qualia / Titleflow API access | `integrations.connections`, `orders.channel` |

