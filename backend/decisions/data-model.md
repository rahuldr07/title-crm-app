# Title CRM core data model (steps 1 to 4)

The tables that company setup (BE-12), staff (BE-13), clients and SLA (BE-14) and orders (BE-15)
create, with the tables that already exist. Every company table carries `tenant_id` and is walled
off by row-level security; every foreign key between company tables includes `tenant_id`.
This is the overview; every column, key and check is in `docs/database-plan.md`, which wins
where the two differ. Decisions from `PRD-corrections.md` and `decisions-2026-09-29.md` are
marked where they shape a table.

```mermaid
erDiagram
    TENANTS ||--|| COMPANY_SETTINGS : "has"
    TENANTS ||--|| SLA_SETTINGS : "runs the clock by"
    TENANTS ||--o{ HOLIDAYS : "observes"
    TENANTS ||--o{ ACCOUNTS : "can sign in"
    TENANTS ||--o{ STAFF : "employs"
    TENANTS ||--o{ DEPARTMENTS : "has"
    TENANTS ||--o{ STATUSES : "names"
    TENANTS ||--o{ CLIENTS : "serves"
    TENANTS ||--o{ PRODUCTS : "sells"

    ACCOUNTS |o--o| STAFF : "login of"
    STAFF ||--o| STAFF_PAY_DETAILS : "paid as"
    ACCOUNTS ||--o{ ROLE_MEMBERS : "holds role"
    ACCOUNTS ||--o{ DEPARTMENT_MEMBERS : "works in"
    DEPARTMENTS ||--o{ DEPARTMENT_MEMBERS : "staffed by"
    DEPARTMENTS |o--o| DEPARTMENTS : "QC pair of"

    CLIENTS ||--o{ CLIENT_CONTACTS : "reached at"
    CLIENTS |o--o{ RATE_CARDS : "priced by"
    PRODUCTS |o--o{ RATE_CARDS : "priced in"
    CLIENTS |o--o{ PROMISE_RULES : "promised"
    PRODUCTS |o--o{ PROMISE_RULES : "promised for"

    CLIENTS ||--o{ ORDERS : "places"
    PRODUCTS ||--o{ ORDERS : "ordered as"
    STATUSES ||--o{ ORDERS : "is in"
    ORDERS ||--o{ ORDER_PARTIES : "buyers and sellers"
    ORDERS ||--|{ ORDER_STAGES : "worked in 5 stages"
    DEPARTMENTS ||--o{ ORDER_STAGES : "does"
    ACCOUNTS |o--o{ ORDER_STAGES : "assigned"
    ORDER_STAGES ||--o| QC_RATINGS : "rated"
    ORDERS ||--o{ ORDER_EVENTS : "history"
    ORDERS ||--o{ ORDER_CLOCK_PAUSES : "paused"

    TENANTS {
        uuid id PK
        text slug
        text order_prefix "A1: KA in KA-10231"
        text status "active or suspended"
        text plan_code
        int seats "P9: accounts that can sign in"
    }
    COMPANY_SETTINGS {
        text staff_time_zone "Asia/Kolkata"
        text client_time_zone "America/New_York"
        text date_format
        text home_state_name
        int idle_timeout_minutes "15 to 60"
        int on_time_target_bps "P12: default 9800"
    }
    SLA_SETTINGS {
        int buffer_bps "P2: default 1000, held back first"
        int stage_bps_x5 "P2: total 10000 of the rest"
        bool is_business_hours_only "P11: 24/7 by default"
        time business_day_start_end "P11: 09:00-18:00 ET"
        int priority_rush_divisors "P5: 2, 4, min 4h"
    }
    STATUSES {
        text code "14 fixed codes"
        text kind "main, exception, terminal"
        bool pauses_clock "the five exception statuses"
        bool needs_reason "exceptions and Canceled"
        bool is_locked "Sent and Canceled (A4)"
    }
    ACCOUNTS {
        uuid id PK
        citext email
        text status "invited, active, disabled"
    }
    STAFF {
        uuid account_id FK "nullable: login only when invited"
        text full_name
        text employment_status "active, on_notice, left"
        text origin "P4: hired, added, imported"
        date joined_on
        date left_on
        text phone_e164
        int daily_target_count
    }
    STAFF_PAY_DETAILS {
        bytea pan_uan_esic_bank_aadhaar "sealed, each with a lookup HMAC"
        text bank_ifsc
        text tax_regime
        bigint annual_ctc_paise
    }
    DEPARTMENTS {
        text code "P1: search, search_qc, typing, typing_qc, rts"
        int pipeline_position "1 to 5"
        uuid qc_of_department_id FK
    }
    CLIENTS {
        text code
        text delivery_method "P16"
        bool invoices_every_order "P8"
        int tier_overrides "P5: nullable per client"
    }
    CLIENT_CONTACTS {
        text purpose "orders, billing, delivery"
        citext email
    }
    RATE_CARDS {
        uuid client_id "nullable: any client"
        text product_code "nullable: any product"
        bigint price_cents
        date effective_on "unique with client and product, nulls equal"
    }
    PROMISE_RULES {
        uuid client_id "nullable"
        text product_code "nullable"
        int promise_hours "most specific wins"
    }
    ORDERS {
        text number "A1: from a counter at confirmation"
        text client_file_number "A1: indexed"
        text status_code FK
        text tier "standard, priority, rush"
        text property_fields "street, city, county, state, zip, parcel"
        date effective_on
        text instructions
        timestamptz due_at "computed, never typed"
        bigint total_cents "snapshot"
        jsonb fee_breakdown "frozen price build-up"
        timestamptz cancelled_at "A5: with a reason"
        timestamptz reopened_at "A4: admin, with a reason"
        int lock_version "stale is 409"
    }
    ORDER_STAGES {
        text status "unplaced, assigned, in_progress, finished"
        uuid assignee_account_id FK
        date planned_on
        timestamptz checkpoint_at "P2"
        uuid overridden_by_account_id "P3: soft blocks only"
        text override_reason_code
        timestamptz started_finished_at
        uuid finished_by_account_id
    }
    QC_RATINGS {
        int accuracy_completeness_format "P19: 1 to 5 each"
    }
```

## Notes

- **Already built:** `tenants`, `accounts`, `role_members`, `department_members` and `grants`
  (BE-08, BE-09). `department_members.department_id` and `grants.department_id` are bare uuids
  today; the BE-13 migration that creates `departments` adds `(tenant_id, department_id)` foreign
  keys to both.
- **Staff and logins (P4, P9):** a staff record exists without an account. An admin add or a bulk
  import creates staff only; inviting creates the account, and only accounts use seats. The seat
  check counts active and invited accounts under a per-company lock, so two admins inviting at
  once cannot pass the cap.
- **Stages (P1):** exactly five `order_stages` rows per order, one per working department, unique on
  (order, department). Doc Req is a status an order moves into and back out of, not a department.
- **Statuses:** main `search`, `wip`, `search_qc`, `typing`, `typing_qc`, `rts`, `upload`;
  exception `doc_req`, `hold`, `fee_approval`, `eff_date`, `clarification` (each pauses the clock
  and needs a reason); terminal `sent` and `canceled`. `/move` sends the status it moves from and
  the order's `lock_version`; either one stale is 409.
- **Blocks (P3):** a placement that broke a soft rule stores who overrode it, when and why; hard
  rules have no override path in the code at all. Self-review is checked against who worked the
  paired stage (`finished_by`, else the assignee), in both directions.
- **Most specific wins:** rate cards and promise rules both match client × product, then client ×
  any, then any × product, then any × any, with nulls equal in their unique keys.
- **Computed, never stored:** balances, workloads, outstanding amounts, past due, defects and badge
  counts are read live. `due_at` and `checkpoint_at` are stored because they are the promise at
  the time of the change, and are rewritten in the same transaction as the change that moves them.
