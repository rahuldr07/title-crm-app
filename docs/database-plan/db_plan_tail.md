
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
