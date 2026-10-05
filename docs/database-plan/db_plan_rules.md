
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
