# Title CRM API design, phase by phase (follows the PRD)

A design to agree before any code. Phases follow the PRD exactly. Each phase is built,
tested and shown before the next starts.

Already built: sign-in, sessions, permissions and audit (`/api/auth/*`, `/api/permissions/*`,
`/api/audit/*`).

## Conventions (every endpoint)

| Rule | Detail |
|---|---|
| Base path | `/api/<area>/...`, JSON in and out |
| Who you are | From the session cookie; the company is never sent by the browser |
| Reads | `GET`. Lists take `?limit=` (max 200) and a cursor `?after=` |
| Writes | `POST`. Change: `POST .../<id>/change`; remove: `POST .../<id>/remove` |
| Money | A string with two decimals: `"29.00"` (never a float) |
| Times | UTC ISO strings `2026-09-29T14:00:00Z`; screens show ET and IST |
| Errors | One shape: `{status, code, detail, fields, request_id}`; `code` is stable |
| Permission | Every endpoint needs a named capability, checked on the server |
| Concurrency | Changing an order sends the version it saw; a stale version gets 409 |

---

## Phase 0 · Minimum foundation (needed before Phase 1 can work)

An order cannot exist without a company, people, departments, clients and products. Phase 0
builds only the **basic data and APIs** for these. Their full screens stay in their PRD phases
(Clients & rate cards in Phase 2, Company settings in Phase 4).

| Area | Endpoints (basic) | Full version in |
|---|---|---|
| Company basics | `GET /api/company` (name, time zones, seats) | Phase 4 |
| Staff & departments | `GET /api/staff`, `POST /api/staff` (add + invite), `POST /api/staff/{id}/change` (departments, daily target), `GET /api/departments` | Phase 4 |
| Clients & products | `GET /api/clients`, `POST /api/clients`, `GET /api/products`, one price per client × product | Phase 2 |

---

## Phase 1 · Core production

### 1.1 Dashboard (`/api/dashboard`)

| Method | Path | Does |
|---|---|---|
| GET | `/api/dashboard` | Stat cards: past due, due within 4h, open orders, unassigned stages, on time 30d vs target |
| GET | `/api/dashboard/pipeline` | Count per stage/status chip (Search ... Canceled) |
| GET | `/api/dashboard/past-due` | "Needs attention first" table: hours overdue, age in stage |
| GET | `/api/dashboard/today` | Today's intake and movement |
| GET | `/api/dashboard/celebrations` | Birthdays and work anniversaries this week |
| GET | `/api/badges` | Sidebar counts (past due, etc.), polled every 30 s |

### 1.2 Orders (`/api/orders`)

| Method | Path | Does |
|---|---|---|
| GET | `/api/orders` | List. Filters: `due` (all / past due / due < 4h / on track / delivered), `client`, `product`, `department`, `assignee`, `date`, `q` |
| GET | `/api/orders/counts` | Numbers for the filter chips |
| GET | `/api/orders/{id}` | One order: property, parties, 5 stages with assignees, checkpoints, shortfall, history, notes |
| POST | `/api/orders/{id}/change` | Edit property, parties, instructions, effective date |
| POST | `/api/orders/{id}/move` | Next stage, or into Doc Req / Hold / Fee Approval / Eff Date / Clarification / Canceled (reason required), or back |
| POST | `/api/orders/{id}/stages/{stage}/finish` | Mark my stage done |
| POST | `/api/orders/{id}/stages/{stage}/rating` | QC stage owner rates the checked stage (P19, proposed) |
| POST | `/api/orders/{id}/client-requests` | Send a Doc Req / Clarification to the client by email (P17, proposed) |
| POST | `/api/orders/{id}/deliver` | Upload → Sent: deliver by email (or Qualia later), records time and method (P16, proposed) |
| POST | `/api/orders/{id}/notes` | Add a note |
| POST | `/api/orders/export` | Export the filtered list (CSV / Excel) |
| GET | `/api/my-work` | My stages, most urgent first |

### 1.3 New order form

| Method | Path | Does |
|---|---|---|
| POST | `/api/orders/preview` | The live right panel: due date (ET + IST), county coverage check, predicted assignee per stage with exception warning, price build-up. Saves nothing |
| POST | `/api/orders` | Create the order (same inputs as preview) |

Example request:

```json
{
  "client_id": "01a0...",
  "product": "LIEN",
  "tier": "priority",
  "client_file_number": "MGR-4471",
  "effective_date": "2026-09-15",
  "property": {"street": "12 Oak St", "city": "Pittsburgh", "county": "Allegheny", "state": "PA", "parcel": null},
  "parties": {"buyers": ["Jane Doe"], "sellers": ["John Roe"]},
  "instructions": "Hold for effective date at or after new DOT/MTG"
}
```

### 1.4 Order intake (email) (`/api/intake`)

| Method | Path | Does |
|---|---|---|
| GET | `/api/intake/messages` | Email cards: Ready / Duplicate / Matches an order, with parsed fields and attachments |
| POST | `/api/intake/messages/{id}/draft` | "Review & create order": the order form pre-filled |
| POST | `/api/intake/messages/{id}/dismiss` | Dismiss |
| POST | `/api/intake/messages/{id}/keep-duplicate` | Keep as duplicate |
| POST | `/api/intake/messages/{id}/attach` | Attach to an existing order |
| GET / POST | `/api/intake/mailbox` | Mailbox settings |
| POST | `/hooks/v1/email` | Incoming email webhook (server to server) |

### 1.5 Assignment engine (`/api/assignment`)

| Method | Path | Does |
|---|---|---|
| GET | `/api/assignment/live` | KPIs (arrived today, stages placed, exceptions, self-reviews avoided), arrivals by hour, recent orders |
| GET | `/api/assignment/orders/{id}/why` | Why each stage went where it did |
| POST | `/api/assignment/rerun` | Re-apply the rules |
| GET | `/api/assignment/exceptions` | Unplaced stages grouped by cause, structural alerts |
| POST | `/api/orders/{id}/stages/{stage}/assign` | Assign a person; a soft block needs `override_reason`, a hard block is always refused |
| POST | `/api/orders/{id}/stages/{stage}/reassign` | Lead moves an open stage to someone else (P18, proposed) |
| POST | `/api/assignment/exceptions/{id}/defer` | Defer |
| GET | `/api/assignment/capacity` | Load through the day, per-person target vs load |
| GET | `/api/assignment/rules` | Rules 1 to 8 with live impact stats |
| POST | `/api/assignment/rules/{id}/change` | Edit or turn off (locked rules refused) |
| POST | `/api/assignment/rules` | Add a custom rule |
| GET | `/api/assignment/levels` | Coverage ladder |
| POST | `/api/assignment/levels`, `/{id}/change`, `/{id}/remove` | Create, edit, delete a level; answer says how many assignments moved |

### 1.6 Commitment report (`/api/orders/{id}/commitment`)

| Method | Path | Does |
|---|---|---|
| GET | `/api/orders/{id}/commitment` | Captured fields: vesting, legal description, fee, effective date, mortgages, judgments/liens, tax |
| POST | `/api/orders/{id}/commitment/change` | Save captured fields |
| GET | `/api/orders/{id}/commitment/preview` | Rendered report with "who worked it" |
| GET | `/api/orders/{id}/documents` | Delivery checklist with Ready status |
| POST | `/api/orders/{id}/documents` | Upload a document |
| POST | `/api/orders/{id}/commitment/pdf` | Make the PDF |

### 1.7 Turnaround & SLA (`/api/sla`)

| Method | Path | Does |
|---|---|---|
| GET / POST | `/api/sla/promises` | Hours per client × product; most specific wins; fallback; warning when too fast |
| GET | `/api/sla/budgets` | Stage split and buffer, cumulative checkpoint table |
| POST | `/api/sla/budgets/change` | Change split (must total 100%), per-product or rush split |
| GET | `/api/sla/at-risk` | "What this catches right now": orders, stage, hours needed vs left |
| GET | `/api/sla/clock` | Clock start, 24/7 or business hours, deadline zone, pause statuses |
| POST | `/api/sla/clock/change` | Change clock rules |

---

## Phase 2 · Sales & billing (outline)

| Area | Main endpoints |
|---|---|
| Leads | list with status and staleness, add, import, contacts, follow-up flags |
| Invoicing | register, client × month matrix, KPIs, record payment, export |
| Clients & rate cards | full client master, rate card per client × product with Priority / Rush, export |
| Integrations | Gmail / Outlook, QuickBooks, Zapier, Slack, county logins (Titleflow later) |

## Phase 3 · HRMS India (outline)

Attendance, Leave, Payroll, Payslips, Recruitment, Petty cash, Loans & advances. Designed when
Phase 2 is done; payroll uses `backend/decisions/payroll-deductions.md`.

## Phase 4 · Insight & admin (outline)

Reports (6 tabs), County coverage, Link monitor, full Company settings (company, staff,
departments, roles, workflow and naming).

---

## Decisions already followed

- 5 working stages; WIP, Upload and Sent are statuses (P1).
- Checkpoints: buffer first, then the split (P2).
- Hard blocks never overridden; soft blocks need a reason (P3).
- Staff added three ways (P4). Priority half, Rush quarter, min 4h (P5). A seat is a sign-in (P9).

## Questions for the owner

1. **Order number:** our own (`KA-10231`) or the client's file number?
2. **Who sees orders:** Staff only their own, Lead and Admin all (as the PRD says)?
3. **Prices:** only Admin sees fees (PRD), or Lead too?
4. **After Sent:** locked, or can Admin still edit?
5. **Deleting:** never deleted, only Canceled with a reason. OK?
6. **Phase 0:** OK to build the basic company, staff, departments, clients and products first,
   since orders cannot exist without them?
