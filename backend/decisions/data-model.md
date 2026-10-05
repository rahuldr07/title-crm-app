# Title CRM core data model (steps 1 to 4)

The tables that company setup (BE-12), staff (BE-13), clients and SLA (BE-14) and orders (BE-15)
create, with the tables that already exist. Every company table carries `tenant_id` and is walled
off by row-level security; every foreign key between company tables includes `tenant_id`.
Decisions from `PRD-corrections.md` (P1 to P5, P9) are marked where they shape a table.

```mermaid
erDiagram
    TENANTS ||--|| COMPANY_SETTINGS : "has"
    TENANTS ||--o{ HOLIDAYS : "observes"
    TENANTS ||--o{ ACCOUNTS : "employs"
    TENANTS ||--o{ DEPARTMENTS : "has"
    TENANTS ||--o{ CLIENTS : "serves"
    TENANTS ||--o{ PRODUCTS : "sells"

    ACCOUNTS ||--o| STAFF : "profile of"
    ACCOUNTS ||--o{ ROLE_MEMBERS : "holds role"
    ACCOUNTS ||--o{ DEPARTMENT_MEMBERS : "works in"
    DEPARTMENTS ||--o{ DEPARTMENT_MEMBERS : "staffed by"
    DEPARTMENTS |o--o| DEPARTMENTS : "QC pair of"

    CLIENTS ||--o{ RATE_CARDS : "priced by"
    PRODUCTS ||--o{ RATE_CARDS : "priced in"
    CLIENTS ||--o{ PROMISE_RULES : "promised"
    PRODUCTS ||--o{ PROMISE_RULES : "promised for"

    CLIENTS ||--o{ ORDERS : "places"
    PRODUCTS ||--o{ ORDERS : "ordered as"
    ORDERS ||--|{ ORDER_STAGES : "worked in 5 stages"
    DEPARTMENTS ||--o{ ORDER_STAGES : "does"
    ACCOUNTS |o--o{ ORDER_STAGES : "assigned"
    ORDERS ||--o{ ORDER_EVENTS : "history"

    TENANTS {
        uuid id PK
        text slug
        text name
        text status "active or suspended"
        text plan "BE-12"
        int seats "BE-12, P9: accounts that can sign in"
    }
    COMPANY_SETTINGS {
        text staff_tz "Asia/Kolkata"
        text client_tz "America/New_York"
        text date_format
        text home_state
        int idle_minutes "15 to 60"
    }
    HOLIDAYS {
        date day
        text name
        text calendar "staff (India) or client (US)"
    }
    ACCOUNTS {
        uuid id PK
        text email
        text name
        text status "active, invited, disabled"
    }
    STAFF {
        uuid account_id FK
        text origin "P4: hired, added, imported"
        date joined_on
        date born_on
        int daily_target
    }
    DEPARTMENTS {
        uuid id PK
        text key "P1: search, search_qc, typing, typing_qc, rts, doc_req"
        int position "pipeline order"
        uuid qc_of FK "QC dept checks this dept"
    }
    CLIENTS {
        uuid id PK
        text code
        text name
        bool active
    }
    PRODUCTS {
        uuid id PK
        text code "COS, TOS, LIEN, 30Y ..."
    }
    RATE_CARDS {
        decimal price
        decimal priority_surcharge
        decimal rush_surcharge
        date effective_from
    }
    PROMISE_RULES {
        int hours "most specific wins, fallback rule"
        text tier_rule "P5: priority 1/2, rush 1/4, min 4h"
    }
    ORDERS {
        uuid id PK
        text number "from counter at confirmation"
        text status "P1: WIP, Upload, Sent are statuses"
        text tier "standard, priority, rush"
        timestamptz received_at
        timestamptz due_at "computed, never typed"
        decimal fee "frozen at creation"
    }
    ORDER_STAGES {
        text stage "one of the 5 departments"
        uuid assignee_id FK
        date planned_on
        timestamptz checkpoint_at "P2: buffer first, then split"
        text override_reason "P3: soft blocks only"
    }
    ORDER_EVENTS {
        text kind
        text from_status
        text to_status
        text reason
    }
```

## Notes

- **Already built:** `tenants`, `accounts`, `role_members`, `department_members` (BE-08, BE-09).
- **Seats (P9):** the seat check counts active and invited accounts under a per-company lock, so
  two admins inviting at once cannot pass the cap.
- **Stages (P1):** five `order_stages` rows per order, one per working department. Doc Req is a
  department that gets a row only when an order enters it.
- **Blocks (P3):** a placement that broke a soft rule stores who overrode it and why; hard rules
  have no override path in the code at all.
- **Computed, never stored:** balances, workloads, outstanding amounts and badge counts are read
  live. `due_at` and `checkpoint_at` are stored because they are the promise at the time of the
  change, and are rewritten in the same transaction as the change that moves them.
