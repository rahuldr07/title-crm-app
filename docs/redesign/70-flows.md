# End-to-end flows

These are the journeys that cross screens and roles. Each step names the screen, the role and
the rule that decides it. Detail is in the section files: 10 orders, 11 assignment and intake,
20 business, 30 HRMS, 40 reference and reports, 50 shell, auth and configure.

```mermaid
flowchart LR
  subgraph Business
    L[Lead] -->|Win| C[Client + rates]
  end
  subgraph Production
    E[Email intake] --> N[New order]
    C --> N
    N --> A{Assignment engine}
    A -->|placed| Q[My work queues]
    A -->|exception| X[Assignment › Exceptions]
    X -->|fix| Q
    Q --> S[Search → Search QC → Typing → Typing QC → RTS]
    S --> D[Sent]
  end
  subgraph Money
    D --> I[Invoice draft → issued → paid]
  end
  subgraph HRMS
    AT[Attendance + Leave] -->|availability| A
    AT --> P[Payroll run → payslips]
    LO[Loans] --> P
    H[Recruitment] -->|Joined| ST[Staff record]
  end
  ST -->|departments, levels, target| A
  CO[Counties + Link monitor] -->|coverage, record links| S
  Q --> R[Reports + How I'm doing]
  D --> R
```

## 1. Order to cash

| # | Who | Screen | What happens | Rule that matters |
| --- | --- | --- | --- | --- |
| 1 | Admin (`pricing`) | Leads › lead detail | Logs activity (New → Contacted happens on its own) and follows up when the lead goes stale (amber at 14 days, red at 30) | Won and Lost are closed. Lost needs a reason |
| 2 | Admin (`clients.manage` on the server) | Lead › Win | Creates the client and links it to the lead | Win is refused if the lead is already won or lost |
| 3 | Admin | Client detail › Rates, Order prefixes | Sets the price per product and the order-number prefixes | Prices are visible only with `pricing` |
| 4 | Lead/Admin (`all`) | Order intake | A client email becomes a draft and is handed off to `/orders/new?mail=` | Duplicate detection. Some intake buttons are placeholders today (11 §2.8) |
| 5 | Lead/Admin | New order | Client, product, state/county, tier. The due date is previewed | Due date = received + SLA hours from the most specific rule. Priority ÷2, Rush ÷4. Surcharges are shown only with `pricing` |
| 6 | System | Assignment engine | Each stage is placed in order, narrowing by department, routes, coverage, availability, target and self-review, then ranked by emptiest | An empty pool becomes a named exception (11 §1.4) |
| 7 | Staff (`own`) | My work → Order detail | Works the stage and presses Finish, which moves the order to the next stage | Staff never see `$`. Every time shows its zone (IST) |
| 8 | Staff (`qc`) | Order detail › Quality | QC enters ratings on the paired stage | Nobody QCs their own work. Ratings are required before Sent |
| 9 | Staff (RTS) | Order detail | Final upload, then Sent | Sent is terminal. Reopen is server-only, needs a reason and keeps the old due date |
| 10 | Admin | Invoicing | Draft for a month or an order → Issue → payments and credit notes → Paid or Credited | Status is computed: outstanding = total − paid − credited, overdue after due date in the client's zone (ET) |
| 11 | Admin | Reports › Money, Client detail | Ageing and revenue | Export opens with `pricing`/`all` today; `export` is never checked (40, 20) |

## 2. Exception to resolution (the lead's loop)

1. The engine can't place a stage and records the cause: no department, routing rule, coverage, unavailable, at target, or self-review.
2. The sidebar badge and the dashboard count go up, and the order's due chip may show soon or late.
3. The lead opens Assignment › Exceptions. Each row says what blocked it, lists the closest people, and offers a fix:
   - **Assign by hand.** Self-review is a hard refusal. Going over the daily target is soft and needs a confirmation, quoted in 11 §1.4.
   - **Fix coverage.** Change Levels on the person (Assignment › Levels or Staff detail) or add the county.
   - **Change a rule.** Use Assignment › Rules. The dry run shows the effect first.
   - **Server only:** a soft block asks for a written reason.
4. The exception count falls, which is the journey CI checks for the lead (`web/scripts/journeys.mjs`).
5. Status exceptions (Doc Req, Hold, Fee Approval, Eff Date, Clarification) pause the SLA clock on the server and need a reason. Resuming returns the order to the status it left.

## 3. A staff member's shift

| Step | Screen | Notes |
| --- | --- | --- |
| Sign in | `/signin` | Step-up and two-factor flows are in 50 §3. The lock screen appears when the server reports the session idle: 30 minutes without a counted request (polls don't count), seen on the next request, usually the 60-second poll. No browser timer; demo never locks. Five wrong passwords sign the person out |
| Punch in | Attendance | Geofenced: the punch counts at any site whose radius holds it. A late mark can be waived |
| Work the queue | My work | KPIs, order cards and "Needs you". The default landing page for anyone without `all` |
| Finish, swap, overtime | My work dialogs / Attendance | Swap is two-step on the server: the cover agrees, then the manager. Overtime may skip approval |
| Correct a day | Attendance | One open correction per person per day. Someone else decides it |
| Apply for leave | Leave | Balance check. Cancelling after the leave starts is refused with "raise an attendance correction" |
| See how I'm doing | How I'm doing | Shown only to members of a department. QC scores (setting) |
| See pay | My payslips | Shown only to people without `pricing`. INR, Indian number grouping |

## 4. Leave changes who gets work

Leave approved by a lead (same department) or an admin, never by the person who asked, marks the
person unavailable. Engine rule r2 then skips them. Cancelling approved leave re-sequences the
balance and unpaid days and re-places orders. The leave calendar shows cover by day.

## 5. Month-end payroll (admin, `pricing`)

1. **Attendance settles.** Corrections, overtime and late waivers are decided.
2. **Payroll › The run:**
   - Seed path: draft → lock attendance → approve (type your name) → publish.
   - Server path: start the run → approve (step-up, payslips frozen) → publish (step-up, documents ready).
3. **Loan recovery.** EMIs are recovered on the month's payslip, each in its own first free month.
4. **Payslips.** The company view shows `/payslips`; each person sees their own `/payslips/:id` and `/mypay` (the same record, narrowed).
5. **Cost and statutory, Register.** The figures that feed the bank file.
6. **Petty cash, alongside.** Entries are append-only, with vouchers and receipts. The box is counted on a cadence, and the custodian can't count their own box.

## 6. People in, people out

- **Hire.** Recruitment opening (seats) → candidate: Applied → Screened → Interview → Offer → Verification → Joined. Joined creates the staff record and needs a free seat. Reject needs a reason and can be reopened.
- **Make assignable.** On Staff detail and Company › Staff, set the department(s), role, daily target, coverage level, and pay and statutory fields (PAN, UAN, IFSC and so on, with the validation copy in 50 §4.2.2). Payroll can't run without them.
- **Leaver.** Full and final on Payroll › Leavers is a preview, then draft, approve (step-up) and paid. Approving it closes open loans ("Recovered in full and final").

## 7. Setting up a company

`/onboard` (Create is disabled today) → Company tabs, in order:

1. Company profile and date format
2. Staff
3. Clients
4. Departments
5. Roles and capabilities: you may grant only what you hold, and `override` is never available
6. Workflow: status names and colours
7. Turnaround & SLA: rules, clock, stage budgets, holidays
8. Payroll settings

Then Integrations (`config`), Counties and link types, and Assignment rules.

## 8. Reference upkeep

Link monitor finds broken county record links (sidebar badge) → Fix link on County coverage →
the order's County links tab uses the corrected link.

## 9. Support and platform

The platform operator uses `/platform` to see tenants and start a support session
(impersonation). The impersonation banner is always visible. While impersonating, the backend
blocks capabilities such as payroll approve/publish, loan approve and second-factor reset.
Decision 16 (support reading payroll) is settled by 37 (`backend/decisions/decisions-2026-11-07.md`): it cannot.

## Cross-cutting findings to settle in the redesign

These came out of the section files. A redesign should not reproduce them as they stand.

| Finding | Where |
| --- | --- |
| `export` capability never checked (Reports, leads, invoices, export all) | 20, 40, 50 |
| My work queue probably empty for server accounts (filters on the pinned seed day) | 10 §5 |
| Server lead page lacks stage change, owner reassign, notes edit, reopen | 20 §5 |
| Step-up missing on web for payroll Publish and Mark paid | 30 |
| Raw codes and ISO times shown (payroll warnings, loan activity) | 30 |
| `/loans` has no nav gate, so every role sees it | 30, 50 |
| Server reports ignore window and filters (always the default 90 days) | 40 |
| Link ages measured against the pinned clock on the server | 40 |
| Seed custom Blocks/Prefers rules have no effect; settings saved but unused | 11 |
| Unenforced rules shown as rules (QC note/field, link type Required) | 40 |
| Copy errors: "rejectd", "2th", ET on a staff loan screen, a hard-coded "Ashok S", "scores off by default" (actually on), truncated server refusal | 10, 30, 50 |
| No screens yet for 2FA enrolment, change password, audit log, company export, tenant suspend, support session start | 50 §5.3 |
| Status colours are editable per company with no contrast check, and are the same in dark mode | 60 |
| Icons are Unicode glyphs; there is no icon set | 60 |
| Idle lock is fixed at 30 minutes (`IDLE` in `auth/rules.py`). The sign-in design in `backend/TASKS.md` says a company may set 15–60; no setting exists | 50 §2.9 |

Open owner decisions that change screens: 2 (SLA clock time zone), 3, 5, 6, 7 (prefer vs workload),
8, 9, 10–13, 14–16 (`docs/open-decisions.md`).
