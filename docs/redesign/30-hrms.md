# 30 · HRMS — Attendance, Leave, Payroll, Payslips, Hiring, Petty cash, Loans

Redesign reference for the HRMS navigation group of Title CRM. Written from the code at `4c5ab03` (30 Oct 2026). Every quoted string is copied from the source; every `file:line` is relative to the repository root. `M/` = `backend/src/titlecrm/modules/`, `mig/` = `backend/migrations/versions/`.

How to read this: section 1 is the shared frame (who, what records, how they move). Section 1.7 holds every lifecycle diagram. Section 2 is one block per screen (seed and server variants, each tab and dialog), with the same headings throughout. Section 3 is the redesign notes: observed friction (labelled **Observation**) and what a redesign must preserve. Section 4 lists what could not be settled from the code.

## 1. Section overview

### 1.1 Purpose

The HRMS group runs the vendor's offshore production team in India: who is at work today and on which shift (Attendance), who is off (Leave), what each person is paid each month and what the company files to the authorities (Payroll, Payslips), salary advances and loans recovered from pay (Loans), the office's cash boxes (Petty cash), and bringing new people in (Recruitment).

Fixed frame for every screen in this group:

| Fact | Rule | Where |
| --- | --- | --- |
| Money | INR (₹) on every staff-side figure. USD belongs to the client side only. | `web/CLAUDE.md` "The product rules" |
| Time | IST. A shift, punch, late mark and correction print `09:30 IST` (`ist()` / `shiftHours()` in `web/src/domain/attendance/workingDay.ts`). A table may carry the zone once in its header. | `web/CLAUDE.md` §6, last paragraph |
| Dates on server screens | India dates via `web/src/shared/lib/ist.ts` (`istDay`, `istClock`, `istStamp`, `addDays`); a server date window starts from `wallNow()` through `istToday()`, never `now()`. A typed correction time is sent pinned to `+05:30` (`istInstant`). | `web/CLAUDE.md` §3 "Reports, Notifications, Attendance and Leave" |
| Seed clock | Everything on seed data measures against `now()` = **Mon 3 Aug 2026, 5:30 PM** (`web/src/shared/lib/clock.ts:1`). The current payroll month, "today" on Attendance, the leave calendar's default day, ageing and every countdown are this instant, not the wall clock. A redesign mock-up with other dates will not match the running app. | `web/CLAUDE.md` §1 |
| Seed dates as text | `doj`, `dob`, a holiday's, swap's, overtime claim's or punch's `d`, a closed run's `at` are `MM/DD/YYYY` text, printed in the company's date format through `fmtUsDate()`. | `web/CLAUDE.md` §4 |
| Money never breaks | Negatives use a true minus (`signed()`), KPI figures scale rather than wrap. | `web/CLAUDE.md` §6 |
| Pricing gate | Every money element on Payroll, Payslips, Petty cash is behind `can('pricing')`; `npm run check:pricing` signs in as a lead and fails on any `$` on any route. (It checks `$`; ₹ figures are gated by the route need instead.) | `web/CLAUDE.md` §6 "Pricing" |

### 1.2 Routes and who sees them

Nav group "HRMS" (`web/src/shared/lib/navMenu.ts:28-39`), plus "My payslips" in the Production group (`navMenu.ts:13`).

| Nav label | Glyph | Route | URL params (`web/src/app/router.tsx`) | Seed need (`NAVPERM`, `web/src/data/org.ts:91-113`) | Server need (screen) |
| --- | --- | --- | --- | --- | --- |
| Attendance | ◷ | `/attend` | none (`router.tsx:96`) | `all` | `all` is derived from `orders.view` (`web/src/domain/auth/serverCaps.ts:4`); the server screen reads with `attendance.punch` |
| Leave | ◎ | `/leave` | none (`router.tsx:97`) | none — everyone | `leave.request` (own), `leave.view` (team) |
| — (no nav item) | | `/leave/calendar` | `?d=` any string, the day to open (`router.tsx:98-104`) | none | `leave.view` |
| Payroll | ₹ | `/payroll` | none (`router.tsx:105`) | `pricing` | `pricing` (never derived) + `payroll.*` |
| Payslips | ▤ | `/payslips` | `?tab`, `?m` (month), `?p` (person) (`router.tsx:106-115`) | `pricing` | `pricing` + `payroll.view` |
| — | | `/payslips/$personId` | `?m` (`router.tsx:116-122`) | `pricing` (route `payslips`) | as above |
| My payslips | ₹ | `/mypay` | none (`router.tsx:72`) | none; **shown only to someone without `pricing`** (`web/src/domain/auth/permissions.ts:88`) | own payslips |
| Recruitment | ⊕ | `/hiring` | none (`router.tsx:123`) | `people` | `people` (derived from `permissions.manage` or `company.view`) + `recruitment.*` |
| Petty cash | ◫ | `/petty` | none (`router.tsx:124`) | `pricing` | `pricing` + `petty_cash.*` |
| Loans & advances | ⇌ | `/loans` | none (`router.tsx:125`) | **none** — `loans` has no `NAVPERM` row, so every role sees it | `loans.request` (own) / `loans.view` (all) |
| — | | `/loans/new` | none (`router.tsx:126`) | none | `loans.request` |
| — | | `/loans/$loanId` | `?tab` (`router.tsx:127-133`) | none | own loan or `loans.view` |

How a route is guarded: the nav hides an item whose need the person lacks (`visibleNav()`, `permissions.ts:80-94`). The URL itself is not blocked by the router; each screen wraps itself in `RequireCap` (Attendance, Payroll, Payslips, Recruitment, Petty cash) or `ServerScreen`. A person who types the URL sees:

- `RequireCap` (`web/src/shared/ui/RequireCap.tsx:18-33`): title **"You do not have access to this"**, sub **"Signed in as {name} — {role}."**, body **"This screen needs the “{cap}” capability. Ask a company admin to change your role if you should be able to see it."**, button **"Back to where you were"** (goes to `/dash` with `all`, else `/mywork`).
- `ServerScreen` (`web/src/shared/ui/ServerScreen.tsx:22-37`): while loading **"Loading {title lower-cased} from the server."**; refused **"{Title} needs “{k}” and “{k}” on your account, and the server has not given it/them. Ask a company admin to change your role if you should be able to see it."**

Phones (below 820 px), for anyone without `all`: `BottomNav` shows My work, Orders, **Leave**, **My payslips** and More (`web/src/app/BottomNav.tsx:7`); items are 44 px tall, the page sits above the bar. Everything else keeps the 24 px AA floor.

### 1.3 Roles and capabilities

The eight built-in capabilities (`web/src/data/org.ts:43-52`) and the three seeded roles (`org.ts:57-72`):

| Key | Meaning (seed wording) | Staff | Lead | Company admin | What it opens in HRMS |
| --- | --- | :-: | :-: | :-: | --- |
| `own` | See orders assigned to them | ✓ | ✓ | ✓ | your own punch, leave, payslips (`/mypay`), loans |
| `all` | See every order | | ✓ | ✓ | `/attend`; attendance and overtime decisions |
| `assign` | Assign work | | ✓ | ✓ | leave decisions; a colleague's performance |
| `pricing` | See pricing and invoices | | | ✓ | `/payroll`, `/payslips`, `/petty`; pay settings, pay runs, loans decisions, payroll files; hides `/mypay` from the nav |
| `qc` | Enter QC ratings | ✓ | ✓ | ✓ | — |
| `config` | Edit SLA, workflow, rules and link types | | | ✓ | — |
| `people` | Manage staff, roles and departments | | | ✓ | `/hiring`; leave policy, time rules; payroll files that carry PAN/UAN/ESIC/bank also need it (`exportRefusal()`, `web/src/features/hrms/payroll/payrollFiles.ts`) |
| `export` | Export company data | | | ✓ | — |

Seed people to design against: 26 staff (e.g. Uma Sankar `us`, Search), one Lead (Ashok S `sk`, Typing + Typing QC), one Company admin (Harry Whitfield `hw`, no department) (`web/src/data/people.ts`).

Every write checks its own capability (`refusal()`, `permissions.ts:46-50`) and returns this sentence, which the screen shows in place of writing:

> **"{Doing} needs the “{capability}” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability."** (on the server: "…and the server has not given it to your account. …")

**The "decides own" ban.** `decidesOwn(parties, deciderId)` (`permissions.ts:107-108`) is true when the decider is a party to the request (the requester, or a swap's cover). Every decision writer — overtime, correction, swap, loan, leave — refuses with `OWN_REQUEST` (`permissions.ts:110`):

> **"That request is yours, so someone else has to decide it."**

On the server the same rule comes back as `can_decide: false` on the row; `DecideButtons` (`web/src/shared/ui/DecideButtons.tsx`) prints why (your own, or another department) and the server enforces it.

**Server accounts.** While `/auth/me` answers, the screen needs above are derived from the server's keys (`web/src/domain/auth/serverCaps.ts:3-10`): `all` ← `orders.view`; `assign` ← `assign.view`; `qc` ← `quality.rate` / `quality.rate.own`; `config` ← `settings.workflow.manage` / `company.manage`; `people` ← `permissions.manage` / `company.view`; `export` ← `company.manage`; `pricing` is never derived. The role chip reads Company admin with `people`, Lead with `all`, else Staff (`serverCaps.ts:21-29`). (Note: `web/CLAUDE.md`'s table says `assign` and `qc` derive from `orders.move`; the code derives them from `assign.view` and `quality.rate*`.)

The backend's HRMS permissions (seeded grants, `mig/0011_permissions.py`, `0029_attendance.py`, `0039_loans_petty_cash_recruitment.py`):

| Key | Description (verbatim) | Seeded to |
| --- | --- | --- |
| `attendance.punch` | Punch in and out and ask for corrections, overtime and swaps | everyone |
| `attendance.view` | See the team's attendance, rosters and late logins | lead, admin |
| `attendance.approve_corrections` / `_overtime` / `_swaps` | Approve attendance corrections / overtime claims / shift swaps | lead, admin |
| `attendance.manage` | Manage sites, shifts, rosters and attendance rules, and decide for every department | admin |
| `leave.request` | Ask for leave and see your own balances | staff, lead, admin |
| `leave.view` | See the team's leave, calendar and absence patterns | lead, admin |
| `leave.approve` | Approve leave requests | lead, admin |
| `leave.manage` | Manage leave types, the policy and cover rules, and decide for every department | admin |
| `payroll.view` | See pay runs, payslips, the register and the cost of a month | admin |
| `payroll.manage` | Prepare pay runs, change statutory rates and pay settings, run full and final | admin |
| `payroll.approve` | Approve pay runs | admin — **passkey sign-in only** (`mig/0012_second_factor_management.py:19-27`) |
| `payroll.publish` | Publish payslips | admin — **passkey sign-in only** |
| `loans.request` | Ask for a loan or salary advance and see your own | staff, lead, admin |
| `loans.view` | See every loan and advance and the recovery schedule | admin |
| `loans.approve` | Approve loans and advances | admin — **passkey sign-in only** |
| `loans.manage` | Change the loan and advance policy | admin |
| `petty_cash.view` / `.record` / `.count` / `.manage` | See the boxes, ledger and counts / Record vouchers and top-ups / Count a box blind / Open, change and retire boxes | admin |
| `recruitment.view` / `.manage` | See openings and the candidate pipeline / Manage openings and move candidates | admin |
| `people.view` / `.manage` / `.pay.view` / `.pay.manage` | Staff records without pay / add, change, invite, disable, import / see pay details and reveal PAN, UAN, ESIC, bank / set pay details, CTC and tax regime | viewers / admin |

Passkey-only capabilities are dropped from a session that was not signed in with a passkey when 2FA is required or in a support session (`M/permissions/queries.py:37-40`); the refusal is **"This needs a sign-in with a passkey or security key; add one in your settings, then sign in with it."** (`backend/src/titlecrm/core/context.py:35-38`). In a support (impersonation) session `payroll.approve`, `payroll.publish`, `loans.approve` and `people.pay.manage` are blocked with **"This is not allowed in a support session; ask the person to do it themselves."** (`context.py:15-26`). Reading payroll in a support session is blocked too on the backend: decision 16, settled by 37 (`backend/decisions/decisions-2026-11-07.md`).

### 1.4 One record, many views

`web/CLAUDE.md` product rule: "A personal view and a company view read the same data and narrow to the caller." In HRMS that means:

| Record | Personal view | Company view | Narrowing |
| --- | --- | --- | --- |
| Punches, shifts, late marks | My work's punch card; Attendance › Today (own card) | Attendance › Today (team), This month, Late logins | `attendance.punch` sees own; `attendance.view` the team; decisions only for own department unless `attendance.manage` |
| Leave request, balance | Leave page (own requests and balances), My work's balance card | Leave page's team list, calendar, approvals | `leave.request` vs `leave.view`/`approve` (department) vs `leave.manage` (all) |
| Payslip | `/mypay` (shown only without `pricing`) | `/payslips`, `/payslips/$personId`, Payroll register | same payslip figures; a person with `pricing` reads their own under Payslips |
| Loan / advance | `/loans` lists only your own; you request your own | `/loans` lists all with `loans.view` | `requestLoan()` is filed by the person who repays it |
| Staff record | person page (own) | Company › Staff | `personFrom()` blanks phone, address, birth date, emergency contact and personal email unless the viewer holds `people.manage` or is that person (`web/CLAUDE.md` §3) |

A redesign must not split a personal screen into a separate data source: both views must keep reading one store (`useLeave()`, `leaveBalance()`, `runOf(mn)`, `currentStaff()` …, `web/CLAUDE.md` §6 table) so the two never disagree.

### 1.5 Two data paths

Every HRMS screen exists twice (`web/CLAUDE.md` §3):

- **Seed** — bundled `web/src/data/{hrms,people,attendance,loans}.ts`, edited through stores (`leaveStore.ts`, `loanStore.ts`, `pettyStore.ts`, `payruns.ts`, `timeclock.ts`, `hiring.ts`). This is what the demo, smoke and journeys run on, and it is what a designer sees with `npm run dev`.
- **Server** — for an account signed in against the FastAPI backend, `use*Server()` hooks mounted in `AppShell` read the group's resources into a `*Book` store (`server`, `caps`, `unread`) and the page renders a `Server*` screen instead (`ServerAttendance`, `ServerLeave`, `ServerPayroll`, `ServerPayslips`, `ServerMyPayslips`, `ServerLoans`, `ServerPetty`, `ServerHiring`). Days are decimal strings, money decimal strings. A slice that failed to read is "unread": its writes are refused and the controls say "could not be read".

The two variants do not always have the same tabs, fields or wording. Each screen block below documents both; the redesign should design one screen that can show either, with the server-only and seed-only parts marked.

### 1.6 Domain model

Main records (seed type names in `web/src/data/types.ts`; backend tables in brackets):

```mermaid
erDiagram
  PERSON ||--o{ PUNCH : "clocks"
  PERSON }o--|| SHIFT : "works"
  SITE ||--o{ PUNCH : "geofences"
  PERSON ||--o{ CORRECTION : "asks"
  PERSON ||--o{ OVERTIME_CLAIM : "claims"
  PERSON ||--o{ SWAP : "asks, with a cover"
  PERSON ||--o{ LEAVE_REQUEST : "files"
  LEAVE_TYPE ||--o{ LEAVE_REQUEST : "of"
  PERSON ||--o{ LEAVE_BALANCE : "holds"
  PAY_RUN ||--o{ PAYSLIP : "one per person"
  PERSON ||--o{ PAYSLIP : "receives"
  PERSON ||--o{ LOAN : "repays"
  LOAN ||--o{ RECOVERY : "scheduled into payslips"
  PETTY_BOX ||--o{ PETTY_ENTRY : "ledger"
  PETTY_BOX ||--o{ PETTY_COUNT : "counted"
  OPENING ||--o{ CANDIDATE : "pipeline"
  CANDIDATE |o--o| PERSON : "joins as"
```

Each record's lifecycle is drawn in §1.7, from the front end and the backend code, noting where the two differ.

### 1.7 Lifecycles

Drawn from the code on both paths; where the seed and the backend differ the diagram says so.

#### Attendance — Request lifecycles

Correction (regularisation), server:

```mermaid
stateDiagram-v2
    [*] --> Waiting: staff "Correct a day" → POST /attendance/corrections/add
    Waiting --> Approved: lead of their department or admin approves
    Waiting --> Refused: lead/admin refuses (optional note the person sees)
    Approved --> [*]: server inserts the claimed IN/OUT punches (source "correction"); day recomputes
    Refused --> [*]
    note right of Waiting
      one open correction per person per day
      own request can never be decided by its owner
    end note
```

Overtime claim, server (skips Waiting when the company turns approval off):

```mermaid
stateDiagram-v2
    [*] --> Waiting: "Claim overtime" (approval on)
    [*] --> Approved: approval off — note "Approval is not required."
    Waiting --> Approved: lead/admin
    Waiting --> Refused: lead/admin
    Approved --> [*]: paid on the month's payslip
    Refused --> [*]: day can be claimed again
```

Shift swap, server (two-step: cover, then manager):

```mermaid
stateDiagram-v2
    [*] --> WaitingOnCover: requester "Swap a shift"
    WaitingOnCover --> CoverDeclined: cover declines (decision = refused, note "The cover declined.")
    WaitingOnCover --> WaitingOnManager: cover agrees
    WaitingOnManager --> Approved: lead/admin approves → both roster days rewritten (source "swap")
    WaitingOnManager --> Refused: lead/admin refuses
    CoverDeclined --> [*]
    Approved --> [*]
    Refused --> [*]
```

Seed lifecycles are flat: `pending → approved | rejected` for corrections, overtime and swaps; seed swaps are assumed already agreed by the cover (`web/src/features/hrms/attendance/tabs/TodayTab.tsx:200-203`). Seed late marks toggle `waived` true/false.

Labels on screen: correction/overtime chip `Waiting` (r) / `Approved` (v) / `Refused` (d) (`web/src/domain/attendance/attendance.map.ts:116-117`); swap chip `Waiting on cover` (n) / `Waiting on manager` (r) / `Cover declined` (d) / `Approved` (v) / `Refused` (d) (`attendance.map.ts:108-114`).

#### Leave — Leave request lifecycle

```mermaid
stateDiagram-v2
    [*] --> Waiting: Apply (owner only; seed "pending", server "waiting")
    Waiting --> Approved: Approve (not own; seed needs assign, server needs leave.approve + same department or leave.manage; server re-checks block-mode cover)
    Waiting --> Declined: Decline / Refuse (seed "rejected", server "declined"; server note optional)
    Waiting --> Cancelled: Cancel before start (seed owner only; server owner or a decider)
    Approved --> Cancelled: Cancel before start (balance and unpaid days re-sequenced, orders re-placed)
    Approved --> [*]: Leave starts, then cancel refused: "raise an attendance correction"
    Declined --> [*]
    Cancelled --> [*]
```

Server comp-off claims have their own small lifecycle: `waiting → approved | declined` (no cancel). A declined claim frees the day to be claimed again (`backend/src/titlecrm/modules/leave/service.py:408-416`).

#### Payroll — Domain model — the pay run and the full and final

Two different lifecycles exist, one per data path. The seed has a **Locked** step; the server has none (business-logic review §6: "No attendance lock").

```mermaid
stateDiagram-v2
  direction LR
  state "Seed (W/data/hrms.ts RUNSTATE, D/payruns.ts)" as Seed {
    [*] --> draft: month listed in PAYMONTHS
    draft --> locked: Lock attendance (dialog "Lock it")
    locked --> approved: Approve payroll (type your name) + loan instalments recorded
    approved --> paid: Publish payslips (bank file now offered)
    paid --> [*]
  }
  state "Server (B/rules/runs.py)" as Server {
    [*] --> none
    none --> sdraft: Start the run (POST /payroll/runs/add)
    sdraft --> none: Delete this draft
    sdraft --> sapproved: Approve (step-up; payslips frozen; documents queued)
    sapproved --> published: Publish (step-up; every payslip document ready)
    published --> [*]
  }
```

```mermaid
stateDiagram-v2
  direction LR
  [*] --> preview: form open, POST /payroll/settlements/preview (debounced)
  preview --> draft: Save draft
  draft --> [*]: Discard (refused if the month's run was approved without this person)
  draft --> approved: Approve (step-up; refused if pay/leave/loans changed since drafted)
  approved --> paid: Mark paid (paid on date)
  paid --> [*]
```

Seed full and final has no lifecycle: it is a computed card per leaver (`F/Leaver.tsx`), never saved, approved or paid.

| Concept | Seed shape | Server shape |
| --- | --- | --- |
| Run | `PayRun {m:'Jul 2026', state, published, by, at}` + `kept` snapshot (`D/payruns.ts:19-29`) | `WireRun {id, month:'2026-07', status, approved_at, approved_by_id, published_at, payslip_count, documents_ready, created_at}` (`D/payroll.api.ts`) |
| Run states | `draft · locked · approved · paid` (`W/data/hrms.ts:1544-1549`) | `draft · approved · published` (`B/rules/runs.py:15-18`) |
| Month list | fixed `PAYMONTHS` Mar–Jul 2026 (`W/data/hrms.ts:1029`) | last 6 months back from today in IST plus any month with a run, newest first (`F/server/ServerPayroll.tsx:33-37`) |
| Payslip | computed live by `payslipOf()` (`D/payroll.ts:91-187`) | server `Payslip`, live while draft, frozen rows after approval |
| Adjustments | seed `CLAIMS` (reimbursements) and `ARREARS` only; no UI to add | arrears / reimbursement / deduction, added in the run (`B/schemas.py:137-141`) |
| Settlement | `settlement(p, lastDay)` (`D/settlement.ts`) | `Settlement` row `preview/draft/approved/paid` (`D/payroll.map.ts:200-205`) |

#### Loans — Domain model — loan

```mermaid
stateDiagram-v2
  [*] --> requested: request (by the person who repays)
  requested --> active: approve (not your own; sets taken_on = today IST)
  requested --> rejected: reject (not your own; optional note on server)
  requested --> cancelled: withdraw (server only; own request)
  active --> paused: pause
  paused --> active: resume
  active --> closed: recoveries reach the amount ("Fully repaid")
  active --> closed: full-and-final settlement approved ("Recovered in full and final", server)
  paused --> closed: full-and-final settlement approved (server)
  rejected --> [*]
  cancelled --> [*]
  closed --> [*]
```

- Seed statuses and chip tones: Requested `b`, Active `v`, Paused `r`, Closed `n`, Rejected `d` (`web/src/data/loans.ts:3-9`). Server: Requested `r`, Active `v`, Paused `n`, Rejected `d`, Cancelled `n`, Closed `n` (`web/src/domain/loans/loans.map.ts:6-13`). Observation: the two tone maps disagree.
- Kinds: `loan` "Staff loan", `advance` "Salary advance" (`web/src/data/loans.ts:11-14`; `loans.map.ts:4`).
- Seed record `LoanRecord`: `who`, `kind`, `amt` principal, `emi`, `paid`, `st`, `reqAt`, `decidedBy`, `decidedAt`, `takenOn` (disbursed), `note` (purpose). Payments `LoanPayment {loanId, mn 'Mon YYYY', amt, at}`, events `{action: requested|approved|rejected|paused|resumed|closed, by, note}`.
- Server `WireLoan` (`web/src/domain/loans/loans.api.ts:8-25`): amounts are decimal strings (`amount`, `emi`, `recovered`, `outstanding`), `status`, `note`, `decision_note`, `taken_on`, and `can_decide` (server: `loans.approve` held, status requested, not your own — `backend/src/titlecrm/modules/loans/loading.py:147-149`).

#### Petty cash — Domain model

```mermaid
stateDiagram-v2
  state "Box" as B {
    [*] --> open: open box (petty_cash.manage)
    open --> open: change (custodian change needs a count first when due)
    open --> retired: retire (balance must be 0)
    retired --> [*]
  }
```

```mermaid
stateDiagram-v2
  state "Entry (append-only, no edit or delete)" as E {
    [*] --> checked: record debit or credit
    checked --> refused: future / >7 days back / over limit / overdrawn / over float
    checked --> recorded: voucher number assigned
    recorded --> flagged_unvouched: debit with no receipt
    recorded --> flagged_over_ceiling: seed only, debit above the cash ceiling
  }
```

```mermaid
stateDiagram-v2
  state "Count" as C {
    [*] --> counted: counted amount entered
    counted --> matched: counted = expected
    counted --> variance: over or short, recorded as counted
  }
  note right of C: server refuses the custodian ("You look after this box, so someone else has to count it.")
```

- Seed `PettyEntry {d, kind credit|debit, what, amt, by (name text), ref, receipt}`, `PettyCount {d, by, counted, note}`, `PettyConfig {float 25000, limit 5000, custodian "Harry Whitfield", countEvery week}` (`web/src/data/hrms.ts:1099-1209`).
- Server `Box {name, custodian, float_amount, entry_limit, count_every_days (1–90, default 7), balance, last_counted_on, count_due, unvouched, retired}`; ledger row `{voucher, kind, what, party, amount, occurred_on, receipt, balance_before, balance_after}`; count `{counted, counted_at, expected, variance, note}` (`web/src/domain/pettyCash/petty.api.ts`).

#### Hiring — Domain model — candidate

```mermaid
stateDiagram-v2
  [*] --> Applied: add candidate (server; opening must be open)
  Applied --> Screened: move on
  Screened --> Interview: move on
  Interview --> Offer: move on
  Offer --> Verification: move on
  Verification --> Joined: Mark joined (creates the staff record; needs a free seat)
  Applied --> Rejected: reject (server, reason required)
  Screened --> Rejected
  Interview --> Rejected
  Offer --> Rejected
  Verification --> Rejected
  Rejected --> Applied: reopen (server)
  Joined --> [*]
```

- Opening: `{title, dep|department_id, n|seats (1–50), type|employment_type (Full time, Part time, Contract, Intern), by, open, why|reason}`; server adds `status open|closed`, `filled`.
- Stages `HIRESTAGES` (`web/src/data/hrms.ts:1211-1218`; server `rules.py:28-35`).


## 2. Screens

### 2.1 Attendance (/attend)

One route, two complete screens chosen at run time. `AttendanceRoute` wraps both in `RequireCap cap="all"` and then `ServerScreen` (`web/src/features/hrms/attendance/AttendancePage.tsx:173-180`):

| Session | What renders | Tabs |
| --- | --- | --- |
| Seed (no server, demo identity) | `Attendance` (seed) | Today · Roster · This month · Late logins · Patterns · How it works |
| Server account holding `attendance.punch`, book loaded | `ServerAttendance` | Today · Approvals · Roster · This month · Late logins · Setup |
| Server account, book not yet loaded | `PageHead` "Attendance and time" + note "Loading attendance and time from the server." | — |
| Server account without `attendance.punch` | Empty card: "Attendance and time needs “attendance.punch” on your account, and the server has not given it. Ask a company admin to change your role if you should be able to see it." (`web/src/shared/ui/ServerScreen.tsx:30-38`) | — |
| No `all` (seed role, or server account without `orders.view`) | "You do not have access to this" / "Signed in as {name} — {role}." / "This screen needs the “all” capability. Ask a company admin to change your role if you should be able to see it." + button "Back to where you were" (to `/dash` or `/mywork`) (`web/src/shared/ui/RequireCap.tsx:10-37`) | — |

- **Route & URL params:** `/attend`, no search params; the tab is local state (`useState('Today')`), so a reload or link always opens Today (`AttendancePage.tsx:41`, `ServerAttendance.tsx:20`).
- **Who can see it:** nav need `attend: "all"` (`web/src/data/org.ts:109`). On a server account `all` is derived from `orders.view` (web/CLAUDE.md table), and the server screen additionally needs `attendance.punch`. Capability keys on the server: `attendance.punch`, `attendance.view`, `attendance.manage`, `attendance.approve_corrections`, `attendance.approve_overtime`, `attendance.approve_swaps` (`web/src/domain/attendance/attendanceBook.ts:68-75`).
- **Entry points:** sidebar HRMS group, first item "Attendance" icon ◷ (`web/src/shared/lib/navMenu.ts:32`); the Leave page's started-request dialog has an "Attendance" button (`web/src/features/hrms/leave/LeavePage.tsx:90-97`); the palette (pages via `visibleNav()`). Staff on phones have no BottomNav entry (BottomNav is for people without `all`, and they cannot open this page).
- **Related surfaces outside the route:** the punch clock and request forms also live on My work (`web/src/features/production/my-work/MyWorkPage.tsx`: seed `clock.checkIn` at :190, seed swap/overtime forms at :98-136, server `PunchStrip` at :242). The seed time rules (grace, overtime rate, cap) are edited on Leave › policy (`web/src/features/hrms/leave/LeavePolicy.tsx:237-300`), not on this page.
- **Clock invariant:** seed figures read `now()` (pinned to Mon 3 Aug 2026 17:30); the time clock stamps with `clockNow()` = `now()` converted to IST (`web/src/domain/attendance/workingDay.ts:15`). Server date windows start from `wallNow()` through `istToday()` (`web/src/domain/attendance/useAttendanceServer.ts:130`). Every time shows its zone: `ist()` appends `IST` (`workingDay.ts:17`), server screens append `zoneLabel()` (IST, or the company's staff zone name) (`web/src/shared/lib/ist.ts:30`).

#### Request lifecycles

See §1.7 for the diagram.

#### Day model (server, authoritative)

| Status | Chip | Rule (`backend/src/titlecrm/modules/attendance/rules.py:190-224`) |
| --- | --- | --- |
| `rest` | Rest day (n) | no punches and no shift rostered |
| `upcoming` | Upcoming (n) | no punches, shift rostered, now before shift end |
| `in_progress` | In (v) | an IN is open, now ≤ shift end + 4 h and open ≤ 20 h |
| `present` | Present (b) | punches pair cleanly |
| `absent` | Absent (d) | no punches, shift end has passed |
| `missing_punch` | Missing punch (r) | unpaired IN or OUT, or an IN left open past shift end + 4 h / 20 h |

- Worked minutes = sum of IN→OUT pairs (`rules.py:150-170`).
- Late minutes = first IN − shift start, counted in full only if greater than grace; otherwise 0 (`rules.py:173-180`). Seed: same rule in `lateBy()` (`web/src/domain/attendance/workingDay.ts:112-115`).
- Overtime minutes = worked − shift length, only on a `present` day; a rest day has length 0, so all its worked minutes are overtime (`rules.py:211-213`).
- Which day a punch belongs to: the rostered day (yesterday, today, tomorrow) whose window `[start − 4 h, end + 4 h]` contains it, nearest start wins; else the IST calendar day (`rules.py:92-110`). An OUT files under the work day of the IN it closes (`service.py:279-281`), so a night-shift OUT after midnight stays on the shift's day.
- Shift from the roster: a dated entry (`change` or `swap`) overrides the weekly pattern (`loading.py:135-173`).
- Today card shows yesterday's day if it is still in progress (night shift) (`queries.py:89-105`).
- Day line text (`attendance.map.ts:94-99`): in progress "In since HH:MM IST"; present "HH:MM to HH:MM IST · 8h 05m · 12 min late"; missing "No check-out recorded" / "No check-in recorded"; otherwise the status label.
- Minutes print as `8h 05m`, or `45m` under an hour (`attendance.map.ts:5-9`).

#### Geofence

| | Seed | Server |
| --- | --- | --- |
| Sites | `SITES`: Bengaluru office 12.9279, 77.6271 r 250 m; Hyderabad desk 17.4435, 78.3772 r 250 m (`web/src/data/people.ts:712-715`) | `/attendance/sites`, edited under Setup, radius 10–10,000 m, default 250 |
| Test | nearest site only, inside if distance ≤ its radius (`workingDay.ts:43-60`) | any site whose radius contains the fix wins, else outside (`rules.py:123-134`) |
| No fix | recorded with the error as "where": "This device cannot report a location", "Location took too long" (4 s), "Location permission was refused", "Location unavailable" (`workingDay.ts:62-91`) | sends `location_consent: false`, flag `no_location` |
| Outside | recorded, "1.2 km from Bengaluru office" / "340 m from …", `inside: false` | recorded, flag `outside_site` |
| No sites defined | n/a | no flag at all (`rules.py:124-125`) |
| Refused? | never | never — punches are only flagged |

Flag text on server: "Outside every office site" / "No location shared" (`attendance.map.ts:88-92`). The browser asks for location with high accuracy, 3.5 s timeout, 60 s cached fix (`workingDay.ts:86`).

---

#### Seed screen

Page head: title "Attendance and time"; subtitle per tab (`AttendancePage.tsx:69-80`):

| Tab | Subtitle |
| --- | --- |
| Today | "{date} · {inNow} of {N} working right now" |
| Roster | "The next seven days, with holidays, leave and swaps already in it" |
| This month | "{month} · {N} people" |
| Late logins | "Last 30 days · {grace} minutes of grace before a punch counts as late" |
| Patterns | "Absence worth a conversation, rather than absence in total" |
| How it works | "Sites, shifts, and the rules a day is judged against" |

Header action: "Export" (ghost) on This month and Late logins only. Tab badges: Today = pending corrections + overtime + swaps (`clock.waiting`); Late logins = open (unwaived) late marks; others none (`AttendancePage.tsx:60-67`).

The team ("list") = everyone on the roster with at least one department and `active !== false` (`AttendancePage.tsx:45`).

Phone width (all tabs): sidebar becomes a drawer below 820 px; page head stacks and its actions wrap below 560 px; KPI rows go to two columns below 560 px (`web/src/styles/design.css:614-646`); `.two` cards stack below 1080 px; `MatrixTable` scrolls in its own box with the first column pinned; `DataTable` keeps its `min` width and scrolls inside its box; `.fbar` pill rows wrap.

##### Today (seed)

- **Job:** a lead sees who is covering each department right now and clears what is waiting on them.
- **Layout:** 4 KPIs → "Today — who is in" card (department tiles) → up to three request sections → "nothing waiting" note.

| Element | Meaning / calculation | Format |
| --- | --- | --- |
| KPI Working now | team members with an IN mark and no OUT today | count, green; detail "of {N} on the team" |
| KPI On leave today | `onLeaveOn(id, now())` over approved leave | detail "approved and away" |
| KPI Waiting on you | pending corrections + overtime + swaps (all, not only ones this user may decide) | red/alert if > 0; detail "{c} correction(s) · {o} overtime · {s} swap(s)" |
| KPI Punches today | punches whose date = today | detail "in, out and breaks" |
| Department tile | grouped by first department, header = stage name via `useStageName()`; count "{in}/{total} in" in mono — red if 0 in, amber if anyone on leave, else plain | grid `repeat(auto-fit, minmax(150px, 1fr))` — reflows to one column on a phone |
| Person chip | initials avatar, name (ellipsis), state; tooltip "{shift name} · {from}–{to} IST" | click → `/staff/$personId` |
| Person state (`AttendancePage.tsx:110-117`) | first match: "On leave" → "In — since HH:MM IST" → "Done — 8h 05m" (out − in) → availability label from `AVAIL` → "Not marked" | |
| "Nobody in yet" | under a tile with 0 in | red |

Note under tiles: "Live, and grouped by department because that is the unit that has to be covered. A department showing 0 in is the one worth acting on before the queue backs up."

Request sections (only when non-empty):

| Section | Row | Explainer (verbatim) |
| --- | --- | --- |
| "Corrections waiting on you — {n}" | ◷ "{name} — {date}", "System recorded: *{was}*. They say: *{ask}*." | "Approving this records their account of the day beside the punches. It does not change the month’s attendance totals, which are what the payslip is built from." |
| "Overtime to approve — {n}" | ◷ "{name} — {h}h {mm}m on {date}", reason | "Approving this adds the hours to their next payslip at the ordinary rate." |
| "Shift swaps — {n}" | ⇄ "{from} wants {to} to take {date}", reason | "{to} has agreed. It needs you because it changes who is covering that day." |

Actions:

| Control | Effect | Rule | Text |
| --- | --- | --- | --- |
| Decline / Approve (small) | sets `st` rejected/approved | own request: `decidesOwn(parties, me.id)` — a swap's parties are both people (`TodayTab.tsx:223-237`); writer re-checks and needs `all` (`web/src/domain/attendance/timeclock.ts:97-115`, `web/src/domain/payroll/overtime.ts:26-38`) | own: label "Yours — someone else decides" in place of buttons. Toast on success: "{name} — correction approved/rejected", "Overtime approved/rejected", "Swap approved/rejected". Refusals (toast): "That request is yours, so someone else has to decide it."; "Deciding an attendance correction needs the “all” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability." (same pattern for "Deciding an overtime claim", "Deciding a shift swap"); gone: "That correction is no longer waiting." / "That claim is no longer waiting." / "That swap is no longer waiting." |

Empty: "Nothing is waiting on you. Corrections, overtime claims and shift swaps all arrive here when they are raised."

Seed data: corrections generated for up to 9 rostered people, 1–12 days ago, "was" from {No check-out recorded, Checked in at 10:40 IST, No punch at all, Checked out at 13:10 IST}, "ask" from {Worked 09:30 to 18:30 IST, Was at the sub-registrar office, App would not open, Power cut, worked on mobile} (`web/src/domain/attendance/attendance.ts:26-57`); overtime `OT` O1–O4 (`web/src/data/hrms.ts:1493-1530`); swaps S1 pending, S2 approved (`web/src/data/attendance.ts`). Punches and day marks start empty and fill only from check-ins made this session on My work.

##### Roster (seed)

- **Job:** check who works which shift for the next 7 days before asking for or approving a day.
- **Layout:** one card with a `MatrixTable` "Who works which shift over the next seven days" (min width 220 + 7 × 104 px) → note.
- **Columns:** Who (name; "{shift} · {from}–{to} IST") then today + 6 days: weekday, date, and a chip with the holiday's first word if any.
- **Cell priority** (`web/src/features/hrms/attendance/tabs/RosterTab.tsx:61-88`): non-optional holiday "Holiday" (n) → approved leave "Leave" (r) → Sunday "rest" → approved swap involving them "Swap" (b) → shift start "09:30 IST".
- Rest day is Sunday only, hard-coded (`RosterTab.tsx:64`). Read-only. Optional holidays show in the header only.
- Note: "Seven days ahead, with holidays, approved leave and agreed swaps already in it. This is the view a person checks before asking for a day — and the one a lead checks before approving one."
- Seed shifts: India day 09:30–18:30, US shift 15:30–00:30, Early 06:30–15:30 (`web/src/data/people.ts:673-697`); a person with no shift falls back to `day` (`workingDay.ts:9-11`).

##### This month (seed)

- **Job:** month totals per person, the same figures payroll reads.
- **Layout:** month pills (`PAYMONTHS`, default `LATEST_PAY_MONTH`) → 4 KPIs → "Person by person" table → note → "Punch log — {n}" table + note (only if any punch exists this session).

| Element | Calculation | Format |
| --- | --- | --- |
| KPI Days worked | Σ present | detail "of {Σ working} possible" |
| KPI On leave | Σ paidLeave | detail "paid, against balance" |
| KPI Unpaid days | Σ lop | amber when > 0; detail "these become payslip deductions" |
| KPI Punches logged | all punches this session | detail "with location" |
| Table cols | Name (avatar) · Department (stage name) · Present · Leave (— if 0) · Unpaid (amber, — if 0) · Of the working days (green/amber split bar; sort text "{pct}% of {working}", pct = round(present / working × 100)) (`web/src/features/hrms/attendance/attendance.ts:6-10`) | row click → person page |
| Punch log cols | Date · Who · Time (HH:MM IST) · In or out (chip In v / Out n) · Where ("✓ Bengaluru office · ±12 m" or "◷ 1.2 km from …", amber when outside) | |

- Empty table: "Nobody is on the team in this view, so there is no attendance to show. Add people under Company › Staff, or pick another month."
- Punch log empty text: "Nobody has punched in yet. Punches appear here as people clock in and out." (never shown — the section is hidden when there are no punches).
- Notes: "This is the same attendance the payroll run reads — there is no second set of numbers. An approved correction is kept beside the punches for the day; it does not change these totals." / "Every punch is kept with where it was made. A correction cannot delete one — it adds an approved change on top, so the original is still there."
- Export: CSV `attendance-{Month-Year}` columns Employee, Department, Days in month, Working days, Present, Paid leave, Unpaid; toast "{file} — {n} people" (`AttendancePage.tsx:82-91`).

##### Late logins (seed)

- **Job:** spot patterns of lateness (not one-offs) and waive marks with a recorded reason.
- **Layout:** 4 KPIs → pattern banner → "Person by person" table → "Every late punch" filter pills + table → Assumption box → grace note.

| Element | Calculation |
| --- | --- |
| KPI Late this month | open marks in today's calendar month; amber; detail "{open} across the last 30 days"; click → filter All |
| KPI People affected | people with ≥ 1 open mark; detail "of {N} on the team" |
| KPI Repeatedly late | people with ≥ 3 open marks (`REPEAT_AT = 3`, `LateTab.tsx:17`); red; detail "3 or more times in the range"; click → Repeats |
| KPI Time lost | Σ late minutes of open marks, "Xh MMm"; detail "against shift starts"; click → No reason given |
| Pattern banner (red) | "{n} person is / people are late often enough to be a pattern" + "{name} — {n} times, worst {m} minutes · …. A pattern is usually a shift that does not fit someone’s commute or household, not a discipline problem. The useful next step is asking, and moving them to a shift that works — not a warning." |
| Banner (green) when none | "Nobody is repeatedly late" / "Every late mark in range is a one-off. Worth leaving alone." |
| Person table | Name · Shift ("from HH:MM IST") · Times (red ≥ 3) · Total late · Worst ("{m}m", amber ≥ 45) · Most recent ("{date} · in at HH:MM IST" + reason or "no reason given"); sorted by count desc (`attendance.ts:15-28`) |
| Filter pills | All {n} · Repeats {n} · No reason given {n} · Waived {n} |
| Late table | Date · Who · Due in ("HH:MM IST · {shift}") · Punched · Late by ("{m}m", red ≥ 45 else amber) · Reason given ("none") · Waive/Undo; a waived row is dimmed to 55 % opacity |

- Waive / Undo → toggles `waived`; needs `all` (`timeclock.ts:128-133`). Toasts: "Waived — it stays in the log" / "Waiver removed"; refusal "Waiving a late mark needs the “all” capability, and the {Role} role does not have it. …".
- Empty: person table and All filter "Nobody has been late in this range. A punch after the shift start and its grace period shows up here."; other filters "No late punch fits this filter. Choose All to see every one."
- Assumption "Waiving is a record, not an erasure": "A waived mark stays in the log and in the export — it simply stops counting towards the pattern. **Attendance figures people cannot see the workings of are the ones they stop trusting**, so nothing here is deleted, only annotated."
- Note: "The grace period is {n} minutes, set under **How it works**. A punch inside it is not recorded as late at all." (the grace is actually edited on Leave › policy — see Redesign notes).
- Export: CSV `late-logins` Date, Who, Shift, Due in, Punched, Late by (min), Reason, Waived; toast "{file} — {n} marks". Exports every mark, waived included.
- Seed generation: last 30 days, skip Sundays and non-optional holidays, each rostered person 11 % chance per day, lateness 3–76 min, kept only if > grace (default 10) (`attendance.ts:72-103`).

##### Patterns (seed)

- **Job:** surface absence shapes a manager can help with.
- **Layout:** card of flagged people (◷, name, "· {days} days taken, {lop} unpaid", one line per flag "**head** — why", "Their record" button → person page) → note.
- Flags (`web/src/domain/attendance/attendance.ts:114-148`), over approved leave and `ATT` unpaid days across `PAYMONTHS`:

| Trigger | Head | Why |
| --- | --- | --- |
| unpaid ≥ 3 | "{n} unpaid days across {m} months" | "Unpaid days mean the balance ran out. Worth knowing why before it becomes a deduction they resent." |
| ≥ 3 absences starting Monday | "{n} absences began on a Monday" | "A pattern rather than a coincidence at three. Usually says something about the weekend shift, not the person." |
| ≥ 3 starting Friday | "{n} absences began on a Friday" | "Same reading as Mondays — look at what Friday is like before treating it as attendance." |
| ≥ 5 single-day | "{n} single-day absences" | "Frequent short absences read differently from one long one, and are harder for a department to plan around." |

- Empty: "No patterns worth raising. Absence is spread the way you would expect it to be."
- Note: "Patterns, not totals. Somebody who took three weeks in one go does not appear here; somebody who takes every third Monday does. The second is the one a manager can actually help with."
- Not on the server screen.

##### How it works (seed)

- Two cards (`.two`, stacks below 1080 px). "Sites and the geofence": each site name, "lat, lng", radius "{n} m" in mono; note "A check-in outside every radius is still recorded — it is marked as away from site rather than refused. Refusing it would mean someone at a courthouse cannot start their day."
- "Face recognition": Assumption "Not built, and not something to fake" — "A browser can ask where a device is, and that is real above. It cannot tell you **whose face** this is without a camera, a model and somewhere to keep a biometric template. Biometrics are also a different legal category from a punch time — under India’s data protection law they need explicit consent, a stated purpose and a retention limit. **This is worth building properly with someone who knows that Act, or buying from a vendor who has.** A mock here would suggest a control that does not exist." Note: "What the geofence does give you: the check-in records the device location and its accuracy, and flags anything outside the site radius."
- Read-only. Not on the server screen (its content moved to Setup).

##### Seed time clock (on My work, feeds this page)

| Writer | Rule | Text (`web/src/domain/attendance/timeclock.ts`) |
| --- | --- | --- |
| `checkIn` | own record only; late = `lateBy()` | "The time clock records your own day, not somebody else’s." / "That person is not on the roster." / success "Checked in" or "Checked in {n} minutes after HH:MM IST" (:39-52) |
| `checkOut` | must be checked in | "Check in first" / "Checked out — {h}h {mm}m" (:54-66) |
| `breakStart` / `breakEnd` | in, not closed, not already on break | "Check in first", "The day is already closed", "Already on a break", "Break started", "Not on a break", "Back — {n} minutes of break so far" (:68-93) |
| `requestSwap` | asked by the person giving up the shift; date parses in the company format | "A swap is asked for by the person giving up the shift." / "Write the day as {format}." (:117-126) |
| `claimOvertime` | own; date parses | "Overtime is claimed by the person who worked it." / "Write the day as {format}." (`overtime.ts:15-24`) |
| rest check | after `restAfterMins` (300) worked, needs `restMins` (30) break | "{h}h {mm}m worked with no break. A rest of 30 minutes is required after 5 hours." (`workingDay.ts:98-110`) |

Seed time rules `TIMECFG`: restAfterMins 300, restMins 30, otAfterMins 540, otRate 1 (×), lateGraceMins 10, permPerMonth 2, otNeedsApproval true, otMonthlyCapMins 1200, otApprover "manager" (`web/src/data/hrms.ts:1532-1542`); edited only with `people`: "Changing the attendance and overtime rules needs the “people” capability…" (`web/src/domain/attendance/timeRules.ts:12-17`).

---

#### Server screen

Page head: "Attendance and time", sub "Punches, rosters and approvals, counted in India time." No header actions (Export buttons sit inside This month and Late logins). Tab badge only on Approvals = rows the server marks `can_decide` (`attendance.map.ts:105-106`).

Above the tabs:
- If any slice failed: danger banner ⚑ "Part of attendance could not be read from the server" / "{slice keys, comma-separated}. Reload to try again. Changes to those parts are off until they load." Slice keys are raw: today, sites, shifts, settings, corrections, overtime, swaps (`web/src/features/hrms/attendance/ServerAttendance.tsx:35-39`).
- If the clock is refused for a reason other than "no staff record": a note with the refusal (`ServerAttendance.tsx:40`).

Data load: `useAttendanceServer()` reads the seven slices in parallel, each on its own; a 4xx `attendance.no_staff_record` on own-record slices sets `noRecord` rather than unread; 20 s stale time; writes go through one queue and refetch everything after each write (`web/src/domain/attendance/useAttendanceServer.ts:69-123,154-187`). Network failure text: "The server could not be reached. Try again." (:152).

Refusal sentences (`attendanceBook.ts:59-80`):
- missing capability: "{Doing} needs the “{capability}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability."
- no staff record: "{Doing} is off. Your account has no staff record yet, so there is no time clock for it. A company admin can link one under Company, Staff."
- unread slice: "{Doing} is off. That part of attendance could not be read from the server, so changes to it are off. Reload to try again."

##### Today (server) — punch card

- **Job:** a person checks in/out with location, and raises a correction, overtime claim or swap. Same card is on My work.
- **Layout:** card (`PunchCard`, wraps; text column min 220 px, buttons wrap under it on a phone): label "Today — {date}"; status chip + shift name ("No shift on your roster today"); day line; one line per punch "In at **HH:MM IST**" + " · no location" + amber " · {flag}"; "Worked so far: 8h 05m"; buttons; then the team section below.

| Control | Effect | Validation / rules | Text |
| --- | --- | --- | --- |
| Check in / Check out (primary; label from `on_the_clock`) | asks browser location → `POST /attendance/punch` {direction, location_consent, lat, lng, accuracy} | disabled when refused, write pending, waiting for location, or today unread. Server: needs `attendance.punch` and a staff record; IN refused if an IN is open ≤ 20 h; OUT refused if none open (`service.py:247-263`) | toast "Checked in at HH:MM IST" / "Checked out at HH:MM IST", plus " · {location error}" when no fix (`PunchCard.tsx:24-39`). Server refusals: "You are already checked in." / "Check in first." / "Your account has no staff record, so there is no time clock for it." |
| Correct a day (ghost) | modal "Correct a day" | disabled without a staff record or `attendance.punch` | see form below; success toast "Correction sent for approval" |
| Claim overtime (ghost) | modal "Claim overtime" | same | toast "Overtime sent for approval" |
| Swap a shift (ghost) | modal "Ask someone to take a shift" | peers = active staff sharing a department; none → toast "Nobody else is in your department to swap with" (`PunchStrip.tsx:14-44`) | toast "Sent to your cover, then to your manager" |
| Leave (ghost) | → `/leave` | | |

No record: the text column reads "Your account has no staff record, so there is no time clock for it." and a red banner shows the refusal; today unread: "Today could not be read."

**Correct a day form** (`web/src/shared/ui/clock/RequestForms.tsx:47-86`): Which day (date picker, zone IST) · What went wrong (Forgot to check in / Forgot to check out (default) / No punches at all) · "You arrived at (IST, 24 hour)" (hidden for forgot-to-check-out, default 09:30) · "You left at (IST, 24 hour)" + checkbox "Left the next day" (hidden for forgot-to-check-in, default 18:30) · What happened (textarea). Note: "Within the last 14 days. Approving it records your account of the day beside the punches." Buttons Cancel / Send (disabled while a write is pending). Errors show in a danger banner at the top of the form (`role="alert"`).

Client checks (`attendance.map.ts:45-55`), in order: "Choose the day that needs correcting." · "A correction is for a day that has already passed." (today or later) · "Write the time you arrived as hours and minutes, like 09:30." · "Write the time you left as hours and minutes, like 18:30." · "The time you left has to come after the time you arrived." (equal times without next-day) · "Say what happened, so whoever approves it can decide." Times are sent pinned to the staff zone offset (`istInstant`); for "No punches at all" an out time earlier than the in time is sent as the next day automatically (`attendance.map.ts:39-43,57-67`).

Server checks (`backend/src/titlecrm/modules/attendance/service.py:296-385`, `rules.py:272-295`): "That day has not happened yet." · "Ask within 62 days of the day." · "Give the time you came in and the time you left that this correction needs." · "Give only the time that is missing." · "The time you left must be after the time you came in." · "A claimed time cannot be in the future." · "The time is too far from that day." (outside day start − 12 h … + 36 h) · "That day already has punches that this correction would duplicate." · "The time you left must be after you came in." · "The time you came in must be before your first punch." · "A correction for that day is waiting." Reason 1–500 chars.

**Claim overtime form** (`RequestForms.tsx:88-114`): Which day · Extra minutes (default 60, numeric) · What was it for. Client: "Choose the day you worked extra." · "Overtime is claimed for a day that has happened." (future) · "Write the extra time in whole minutes, between 1 and 960." · "Say what the extra time was for." (`attendance.map.ts:69-76`). Server (`service.py:438-492`, `rules.py:244-269`): "Overtime is claimed in at least {min} minutes." (setting, default 15) · "Only {n} minutes were worked beyond the shift that day." (claim > computed overtime) · "This would pass the monthly overtime limit of {cap} minutes." (Σ month's non-refused claims + this > cap, default 1200) · "Overtime for that day is already claimed." · past-day checks as above. If the company's "Overtime needs approval" is off, the claim is approved on creation with note "Approval is not required."

**Swap form** (`RequestForms.tsx:116-143`): Which day · Who covers (combobox of same-department peers, first preselected) · Why (single-line). Note: "Your cover has to agree first. Then your department lead or an admin decides." Client: "Choose who will cover." · "Choose the day to swap." · "A swap is for today or a day to come." · "Say why, so your cover and your manager know." Server (`service.py:511-541`): "Choose today or a later day." · "Choose someone else who still works here." · "A swap for that day is waiting."

##### Today (server) — team

`TeamToday` (`web/src/features/hrms/attendance/server/TeamToday.tsx`), needs `attendance.view`:
- Without view: "The team view needs the “attendance.view” capability. Your own day is above."
- Loading "Loading the team."; error banner "The team could not be read from the server" / "Reload to try again."
- KPIs: Working now (status `in_progress`, "of {N} on the team"), Waiting on you (`can_decide` count, red if > 0, "corrections, overtime and swaps you can decide"), Flagged punches (days with any flagged punch, "outside a site or no location").
- "Today — who is in": one row per visible person: name ("A teammate" if unknown), "{shift or 'No shift today'} · {day line}{' · holiday'}", status chip right. Visible people = everyone with `attendance.manage`, otherwise yourself plus people sharing a department (`loading.py:256-263`). No department grouping (unlike seed).

##### Approvals (server)

`ApprovalsTab` (`web/src/features/hrms/attendance/server/ApprovalsTab.tsx`). Three sections, each "{Kind} — {n} waiting", open rows first then the 8 most recent decided rows:

| Section | Row content | Empty |
| --- | --- | --- |
| Corrections | ◷ "{name} — {date}"; "{kind label} · in HH:MM IST · out HH:MM IST"; reason; "Note: {decision note}" | "No corrections have been asked for." |
| Overtime | ◷ "{name} — {minutes} on {date}"; reason; "The system counted {computed} beyond the shift that day." | "No overtime has been claimed." |
| Shift swaps | ⇄ "{requester} wants {cover} to take {date}"; reason | "No swaps have been asked for." |

Right side of an open row:
- `can_decide` → `DecideButtons`: Approve (small) and Refuse (ghost). Refuse opens modal "Refuse this {correction|overtime|swap}?" with textarea "Reason (optional, the person sees it)", Cancel / Send; refusal errors show in the modal's banner. Success toast "{noun} approved" / "{noun} refused" (`web/src/shared/ui/DecideButtons.tsx:49-101`).
- not decidable → text "Yours, so someone else decides" or "Another department’s lead or an admin decides" (`DecideButtons.tsx:103-105`).
- Swap where I am the cover and have not answered → Agree / Decline; toasts "You agreed to cover" / "You declined". A swap is decidable by a manager only after the cover agreed.
- Decided → state chip.

Footer note: "A request is decided by the lead of the person’s department, or an admin. Nobody decides their own." + " You hold no approval capability, so you see your own requests." when the user holds none of the three approve capabilities.

Server decision rules (`rules.py:227-241`, `service.py:388-436,495-508,560-603`):
- capability per kind: `attendance.approve_corrections` / `_overtime` / `_swaps`.
- own: "That request is yours, so someone else has to decide it." (matches by account or staff record; for a swap both requester and cover are parties).
- department: decider shares a department with the subject, or holds `attendance.manage` (admin); else "Only the lead of this person's department, or an admin, can decide this." For a swap, checked against both people.
- already decided: "That request has already been decided."
- approving a swap: "The cover has not agreed yet." · "That day has passed." · "The requester has no shift that day." · "Either person has another swap open that day." On success the two people's shifts for that day are exchanged in the roster (a cover with no shift leaves the requester off).
- approving a correction re-checks for duplicate punches, then inserts the claimed punches; the day's status, worked minutes and late minutes change accordingly.

##### Roster (server)

`RosterPanel` (`web/src/features/hrms/attendance/server/RosterPanel.tsx`), needs `attendance.view` ("The roster needs the “attendance.view” capability. You see your own days on the Today tab."). Loading "Loading the roster."; error "The roster could not be read from the server" / "Reload to try again."
- Matrix (min 220 + 7 × 124 px): Who (full name) × 7 days from today (IST): weekday short, date.
- Cell: "Holiday" chip when the staff holiday list has the day; with `attendance.manage` (and shifts readable) a select per cell: "Off" + "{shift name} {start}", change → `POST /attendance/roster/entry` (that day only), toast "Roster updated" or the server error; without manage, the shift start in mono or "off"; a "Swap" chip when the day's entry came from a swap.
- Note: "Seven days from today in India time, with holidays and agreed swaps already in it." + " Choose a shift in a cell to change that day only." (manage) + " No shifts are defined yet, add them under Setup." (no shifts).
- The weekly pattern (`POST /attendance/roster/pattern`, weekday 1–7 → shift) has an API writer (`useAttendanceServer.ts:178`) but no control on any screen.

##### This month (server)

`MonthPanel` (`web/src/features/hrms/attendance/server/MonthPanel.tsx`):
- Filter bar: "← Earlier" · **{Month YYYY}** · "Later →" (disabled at the current month) · "Export".
- Range: first of month to the earlier of month end and today (IST).
- Table: Who · Present (present + in progress) · Late (days with late minutes, amber) · Absent (red) · Missing (amber) · Worked (sum, "Xh MMm") · Overtime (computed, "—" if 0) (`attendance.map.ts:133-146`).
- Empty "Nobody has a rostered day in this month yet."; loading "Loading {Month YYYY}."; error "The month could not be read from the server" / "Reload to try again."
- Note: "Counted by the server in India time from punches and the roster. Rest days and holidays are not counted as absent. A day with only one punch shows as a missing punch until a correction is approved."
- Export: CSV `attendance-YYYY-MM` Employee, Days present, Days late, Days absent, Missing punches, Worked, Overtime; toast "{file} — {n} people".
- Reads `/attendance/days` for everyone visible, which needs `attendance.view`; without it the request is refused and the tab shows the error banner (`backend/.../attendance/queries.py:108-120`).

##### Late logins (server)

`LatePanel` (`web/src/features/hrms/attendance/server/LatePanel.tsx`), last 30 days to today (IST):
- Filter bar with "Export" only (no KPIs, no pattern banner, no filters, unlike seed).
- Table: Date · Who · Shift (sub "due HH:MM") · Punched ("HH:MM IST") · Late by ("{n} min", red > 30 else amber) · Reason · Waiver.
- Reason cell: the reason; or, on my own row with none, "Give a reason" → modal "Why were you late on {date}?" (textarea "What held you up", Cancel / Save; empty → "Write what held you up."; success toast "Reason recorded"); otherwise "No reason given".
- Waiver cell: waived → chip "Waived" + "Undo" (if allowed; toast "Waiver removed"); not waived → "Waive" (toast "Waived") when the user holds `attendance.approve_corrections` and the row is not theirs; else "Yours" or "—". Server also applies the department/own rule (`service.py:635-661`).
- Empty "Nobody was late in the last thirty days."; loading "Loading late logins."; error "Late logins could not be read from the server" / "Reload to try again."
- Note: "Last 30 days, {grace} minutes of grace before a punch counts as late. Times are India time. Waiving a mark needs the approval capability and is never done on your own."
- Export: CSV `late-logins` Date, Who, Shift, Due in, "Punched (IST)", Late by (min), Reason, Waived; toast "{file} — {n} marks".
- A late reason is upserted per person per day; a reason can be added for any day within 62 days (`service.py:614-632`).

##### Setup (server)

`SetupPanel` (`web/src/features/hrms/attendance/server/SetupPanel.tsx`). Every edit control is disabled with a tooltip of "Changing sites, shifts or rules needs the “attendance.manage” capability…" without `attendance.manage`.

| Card | Rows | Actions | Empty |
| --- | --- | --- | --- |
| Office sites | name; "{lat}, {lng} · {r} m" | "＋ Add site" (modal "Add a site"), Edit ("Edit site"), Remove (no confirm; toast "{name} removed") | "No site is set, so every punch is flagged “no site” until you add one." |
| Shifts | name; "{start} to {end} IST · {length}{ · crosses midnight}" | "＋ Add shift", Edit, Retire (no confirm; toast "{name} retired") | "No shift is defined, so nobody can be rostered yet." |
| Rules | Grace before a punch counts as late "{n} min" · Shortest overtime claim "{n} min" · Overtime cap per month "{h}h {mm}m" · Overtime needs approval yes/no · Overtime pays "{n}% of the ordinary rate" | "Change" → modal "Attendance rules" | "The rules could not be read from the server." |

Forms and checks (`web/src/domain/attendance/setup.map.ts`):
- Site: Name, Latitude, Longitude, Radius in metres (default 250). "A site needs a name." · "Latitude is a number between −90 and 90." · "Longitude is a number between −180 and 180." · "The radius is whole metres, from 10 to 10,000." Toasts "Site added" / "Site updated".
- Shift: Code (new only; "Code (lower case, no spaces)"), Name, "Starts (IST, 24 hour)" (default 09:30), Length in minutes (default 540). "The code is 2 to 40 lower case letters, digits or underscores, starting with a letter." · "A shift needs a name." · "Write the start as hours and minutes, like 09:30." (also shown live under the form) · "The length is whole minutes, from 60 to 960." Server: "A shift already uses that code."; retiring: "Someone's weekly roster still uses this shift." Toasts "Shift added" / "Shift updated".
- Rules: Grace (0–120) · Shortest overtime claim (1–240) · Overtime cap per month (0–100,000) · Overtime pays % (100–1000, up to 2 decimals; sent as basis points) · checkbox "Overtime needs approval". Messages: "Grace is whole minutes, from 0 to 120." · "The shortest overtime claim is whole minutes, from 1 to 240." · "The monthly cap is whole minutes, from 0 to 100,000." · "Overtime pays between 100% and 1000% of the ordinary rate." Toast "Attendance rules saved". Server defaults when never saved: grace 10, shortest 15, cap 1200, approval on, rate 200 % (`backend/.../attendance/loading.py:57-64`).

#### Business rules and formulas

| Rule | Where |
| --- | --- |
| Late = first IN − shift start, kept only when > grace (counted in full) | `backend/.../attendance/rules.py:173-180`; seed `web/src/domain/attendance/workingDay.ts:112-115` |
| Overtime (computed) = worked − shift length on a present day; whole worked time on a rest day | `rules.py:211-213` |
| Overtime pay = (base ÷ days basis ÷ standard day hours) × claimed minutes ÷ 60 × max(company rate, statutory floor); base gross or basic, basis calendar days by default, standard day 480 min | `backend/.../payroll/rules/pay.py:251-272`, `:36-39` |
| Payroll month facts: present days, absent days excluding holidays, missing-punch days, approved claims | `backend/.../attendance/queries.py:356-396` |
| Comp-off from holiday, rest-day or approved overtime work; refused if the day is claimed as overtime pay ("That day is already claimed as overtime pay.") — but an overtime claim does not check for a comp-off | `backend/.../leave/service.py:385-410`; `attendance/service.py:438-492` |
| Availability for assignment = not left, not a staff holiday, and a shift rostered that day | `queries.py:284-299` |
| Decider = not a party, and shares a department with the subject or holds `attendance.manage` | `rules.py:227-241` |
| Seed: every decision and waiver needs `all`; nobody decides their own (`decidesOwn`) | `timeclock.ts:31,95-133`; `web/src/domain/auth/permissions.ts:107-110` |
| Concurrency: every per-person write takes an advisory lock | `loading.py:93-94` |

#### Front end vs backend differences

| Topic | Front end | Backend |
| --- | --- | --- |
| Geofence | seed tests nearest site only (`workingDay.ts:43-60`) | inside any site wins (`rules.py:128-131`) |
| No sites | Setup copy: "every punch is flagged “no site”" | no flag at all when no site exists (`rules.py:124-125`) |
| Correction window | form note "Within the last 14 days"; client refuses today | 62 days back; today allowed (`service.py:72,296-301`) |
| Correction effect | seed copy: does not change the month's totals | approval inserts punches, so day status and totals change (`service.py:420-435`) |
| Overtime minimum | client 1–960 | company minimum (default 15), ≤ computed overtime, monthly cap |
| Overtime rate | seed `otRate` 1× and copy "at the ordinary rate"; server form accepts 100 % | default 200 %; payroll pays max(rate, statutory floor) — below the floor is paid at the floor with no notice (review §8) |
| Swap cover | picker limited to same-department peers | any active colleague; both people's departments are checked at decision |
| Swap flow | seed: no cover step | cover agrees first, then a manager |
| Rest days | seed roster: Sunday only | per-person weekly pattern; no pattern = no shift = rest (and nobody is available for assignment) |
| Month absent count | `monthTotals` counts every `absent` row | holiday rows still carry status `absent` when a shift is rostered; payroll excludes them, the screen's Absent column may not (`attendance.map.ts:133-146`, `queries.py:378-379`) |
| Late reason / waive | seed: waive with `all`, no reason entry | reason by the person; waive with `approve_corrections` + department rule |
| Breaks | seed has break start/end and the rest check | no break punches; only IN/OUT |
| Patterns, face recognition note | seed tabs | absent on server |
| Weekly pattern | — | API exists, no screen |
| Time rules home | seed: Leave › policy (`people`) | `/attendance/settings` under Setup (`attendance.manage`) |

### 2.2 Leave (/leave, /leave/calendar)

Two implementations sit behind each route. `ServerScreen` picks between them (`web/src/shared/ui/ServerScreen.tsx:17-39`, `web/src/domain/auth/screenChoice.ts:3-8`):

| Session authority | Account holds `leave.request` | Leave book loaded | Shown |
| --- | --- | --- | --- |
| seed (demo, no backend) | n/a | n/a | **Seed** screen (`LeavePage.tsx` `LeaveScreen`, `LeaveCalendarPage.tsx` `SeedCalendar`) |
| server | no | n/a | Refusal card: "Leave needs “leave.request” on your account, and the server has not given it. Ask a company admin to change your role if you should be able to see it." (calendar: "Leave calendar needs …") |
| server | yes | not yet | "Loading leave from the server." / "Loading leave calendar from the server." |
| server | yes | yes | **Server** screen (`ServerLeave.tsx`, `server/ServerCalendar.tsx`) |

Nav: HRMS group, item "Leave", icon `◎` (`web/src/shared/lib/navMenu.ts:33`). Route need is `null` (`web/src/data/org.ts:110`), so everyone signed in sees it. Below 820 px anyone without `all` gets it in `BottomNav` (`web/src/app/BottomNav.tsx:7`). Other ways in: My work's "Leave" button and "Apply for leave" on the "Leave you have left" card (`features/production/my-work/MyWorkPage.tsx:254,341`, `ServerLeaveLeft.tsx:30`), the punch strip's Leave button (`shared/ui/clock/PunchStrip.tsx:45`), and the calendar's "All requests →".

#### Leave request lifecycle

See §1.7 for the diagram.

#### Who can do what

| Action | Seed rule (front end) | Server rule (backend, authoritative) |
| --- | --- | --- |
| See Leave | everyone | `leave.request` (`queries.py:68-75`) |
| See others' requests | `all` → every request; otherwise own only (`LeavePage.tsx:41-42`) | `leave.view` → `visible_people()`: `leave.manage` sees everyone not left, `leave.view`/`leave.approve` sees self + own departments (`loading.py:109-117`); otherwise own only (`queries.py:164-190`) |
| Apply | for yourself; on someone else's behalf needs `people` (`leaveStore.ts:34-43`) — no screen offers that | only for yourself: the request is filed against the caller's staff record (`service.py:251-296`) |
| Decide | `assign` and not your own (`leaveStore.ts:48-61`, `decidesOwn()` `domain/auth/permissions.ts:107-110`). Any `assign` holder may decide anyone; the "approver" (`managerOf()`) is only shown | `leave.approve`, not own (account or staff id), and shares a department with the person or holds `leave.manage` (`rules.py:524-538`) |
| Cancel | owner only, while waiting or approved, before it starts (`leaveStore.ts:63-71`) | owner or anyone who may decide it, while waiting/approved, `starts_on >= today` IST (`rules.py:564-579`, `service.py:350-371`) |
| Policy, types | `people` (seed Policy tab only shown with `people`) | `leave.manage` |
| Cover rules, patterns read | n/a | `leave.view` |
| Balance adjustment | n/a | `leave.manage` |

"Decides own" ban — copy everywhere: **"That request is yours, so someone else has to decide it."** (`web/src/domain/auth/permissions.ts:110`, backend `core/floors.py:7-14`, code `permissions.own_request`).

Capability refusal sentence (seed, `refusal()` `domain/auth/permissions.ts:46-50`): "`{doing}` needs the “`{capability}`” capability, and the `{Role}` role does not have it. A company admin can make the change, or give your role that capability." Server variant (`leaveRefusal()` `domain/leave/leaveBook.ts:57-64`): "… and the server has not given it to your account. …"; no staff record: "`{doing}` is off. Your account has no staff record yet, so there is no leave book for it. A company admin can link one under Company, Staff."; unread slice: "`{doing}` is off. That part of leave could not be read from the server, so changes to it are off. Reload to try again."

---

#### Screen: Leave — seed (`/leave`)

- **Route & params**: `/leave`, no search params. Local state only: filter pill (`pending` default) and sub-view `Requests | Policy` (`LeavePage.tsx:38-39`) — neither is in the URL.
- **Who**: everyone. Two modes: `mine` = lacks `all` (personal view); company view = holds `all`. One store (`useLeave()`), narrowed to the caller — the "one record, many views" rule.
- **Job**: staff see balances and their own requests and apply; leads/admins see who is waiting on them, decide, and see cover risk.

##### Layout, top to bottom

1. **PageHead** "Leave". Subtitle:
   - personal with an approver: "Your requests and balances · approved by `{manager.n}`"; with none: "Your requests and balances"
   - company: "`{waitingOnMe}` waiting on you · `{pendingAll}` across the company"
   - Actions: Seg "Leave view" (Requests / Policy, only with `people`), ghost "Leave calendar", primary "Apply for leave".
2. **KPI row**: one KPI for each type with `annual > 0` or key `co` (Paid, Casual, Sick, Compensatory off). Value = `left`, in warn colour when 0. Detail: "`{taken}` taken · `{pending}` pending of `{earned}` earned" (pending shown only when > 0; "of … earned" only for annual types) (`LeavePage.tsx:191-204`). Always the **signed-in person's** balance, even in company view.
3. Note: "Balances are earned minus taken, computed from the requests below — not a number anyone typed in." Company view adds "Shown for you; open a person to see theirs."
4. **Alerts** (company view only, `LeaveAlerts.tsx`):
   - Danger banner ⚑ (when a pending request has `clash`, or an approved future request leaves cover below `minCover`): title "`{n}` thing(s) would leave a department below cover"; "**`{n}` waiting on a decision:** `{name}` — `{dept}` down to `{left}` · …."; "**`{n}` already approved:** `{name}` from `{date}` · …. Worth arranging cover now rather than on the day."; footer "The policy asks for at least `{minCover}` working per department, and is set to “`{rule label lowercased}`”."; button "The policy" (switches to the Policy sub-view).
   - Warn banner ◷ (when requests are waiting on me): "`{n}` request(s) is/are yours to decide"; "`{k}` people report to you: `{first 6 names}` [and others]. Everyone else’s requests are shown too, but they belong to another approver."
5. **Filter bar** pills with counts over the visible scope: Waiting (`pending`), Approved, Declined (`rejected`), All. There is **no Cancelled pill**: cancelled requests appear only under All.
6. **Requests table** (`DataTable`, min width 900 → scrolls in its own box on a phone; 25 rows a page; sortable):
   - Personal columns: Type (chip in the type's colour) · Dates (start date only, mono) · Reason · Days · Status (chip + notes) · Decision.
   - Company columns: Who (avatar + name) · Type · Dates "`{from}` → `{to}`" · Days · Reason (+ notes) · Decision.
   - Notes under the reason/status (`LeaveRow.tsx:25-45`): bad "`{dept}` down to `{left}` of `{team}` · with `{names}`"; "They say: `{cover reason}`"; warn "starting today" / "`{n}` days notice"; warn "`{n}` beyond balance — unpaid".
   - Decision cell (`LeaveRow.tsx:47-87`):
     - Pending, viewer has `assign` and it isn't theirs: approver's name (hidden when it's the viewer) + ghost "Decline" + primary "Approve".
     - Pending otherwise: chip "Awaiting approval" + ghost "Cancel".
     - Approved, own, starts in the future: chip "Approved" + ghost "Cancel".
     - Else: status chip (Awaiting approval / Approved / Declined / Cancelled, `data/hrms.ts:850-855`) + decider's name.
7. **"How each type behaves"** card: chip, description, and "`{annual}` a year" or "earned". Note: "Anything taken beyond the balance becomes unpaid leave, and shows on the payslip as a deduction rather than disappearing."

**Phone**: PageHead actions wrap; KPIs reflow (shared `Kpis`); the table keeps a 900 px minimum and scrolls inside its own box; the alert banners stack.

##### Data elements

| Element | Meaning / calculation | Format |
| --- | --- | --- |
| `earned` (annual types) | `round(annual × (month index + 1) / 12)` measured at `now()` (SEED_NOW 3 Aug 2026 → 8/12). The year is the calendar year, with no carry-forward and no joining date (`domain/leave/balance.ts:25`) | whole days |
| `earned` (comp-off `co`) | seed approved `co` requests for the person + 2 "in hand" (`COMP_OFF_IN_HAND`, `leaveStore.ts:15-20`). Requests only hold or spend it; they never add to it | days |
| `taken` / `pending` | sum of `days` over approved / pending requests of that type (`balance.ts:21-24`) | days, half days 0.5 |
| `left` | `max(0, earned − taken − pending)` | days |
| Days | the length chosen on the form: 0.5 or 1–30 calendar days, including weekends and holidays | number |
| Dates | `fmtDate()` in the company date format, India dates (form zone IST) | date |
| Approver | `managerOf()`: first active lead sharing a department, else any other lead, else an admin (`domain/leave/leave.ts:31-39`) | name |
| Reports to me | staff whose `managerOf()` is me (`leave.ts:41-42`) | count, names |

##### Actions

| Control | Effect | Checks | Copy |
| --- | --- | --- | --- |
| Apply for leave | opens the "Apply for leave" dialog (below) | — | — |
| Approve / Decline | `decideLeave(me, id, 'approved'/'rejected')`, stamps `by` = my name, `at` = `now()` | missing → "That request is no longer in the register."; own → OWN_REQUEST; no `assign` → refusal "Deciding a leave request needs the “assign” capability…"; not pending → "That request has already been decided." | toast "`{name}` — approved" / "`{name}` — declined", or the refusal |
| Cancel (not started, `from >= now()`) | dialog "Cancel this leave?" Body: "`{days}` day(s) of `{type}` from `{date}`." + "The balance goes straight back. Whoever approved it is not told automatically — worth a word if it was hard to arrange cover." Buttons "Keep it" / "Cancel the leave" | `cancelLeave()`: not in the register; "Only the person who asked for it can cancel a leave request."; "That request is already closed."; "That leave has already started. Raise it as an attendance correction instead." | toast "Cancelled — balance restored" |
| Cancel (started, `from < now()`) | dialog "That leave has already started": "It began on `{date}`. Cancelling it now would rewrite attendance that has already been counted, and possibly a payslip that has already gone out." + "Raise it as an attendance correction instead, so the change is recorded rather than silently applied." Buttons "Close" / "Attendance" (→ `/attend`) | — | — |
| The policy (banner) | switches to the Policy sub-view | — | — |
| Leave calendar | navigates to `/leave/calendar` | — | — |

Edge: the "started" test compares the start's midnight with the 17:30 `now()` instant, so leave starting **today** counts as started (`LeavePage.tsx:59`, `leaveStore.ts:68`). The backend lets you cancel on the start day.

##### States

- Empty, All: "No leave has been asked for yet. Apply for leave starts a request, and it appears here."
- Empty, filtered: "No request is `{waiting|approved|declined}` right now. Choose All to see every request." (+ "Clear filters" from DataTable)
- There are no loading or error states (bundled seed). Refusals show as toasts.

##### Dialog: Apply for leave — seed (`forms/LeaveForm.tsx`, `forms/leaveSchema.ts`)

Opened from `/leave` and from the calendar (with `startOn` = the selected date).

Fields:

1. **Type** — every type, labelled "`{name}` — `{left}` left" when the type is annual or has earned > 0.
2. **How long** — "Half day" (only when `policy.halfDays`), then "1 day" … "30 days".
3. **Starting** — DatePicker, zone IST, min = today in IST. It defaults to today + `noticeDays` calendar days.
4. **Reason** — placeholder "Enough that whoever approves it does not have to ask".
5. Live **notes** from `leaveCheck()` (`leave.ts:99-184`), recomputed on every change:
   - ✓ "`{n}` days would remain." / ⚑ "**`{n}` days beyond your balance** `{left}` left of `{earned}` earned. The excess is taken as unpaid leave and shows on your payslip as a deduction." (annual types and `co` only)
   - ◷ "**`{days}` days at once, against a normal maximum of `{maxConsecutive}`.** Send it if you need to, but talk to your manager as well — a form is not the right way to ask for this."
   - ◷ "**Starting today / `{n}` days notice, against `{noticeDays}` normally expected.** Allowed, and the approver will see that it was short notice."
   - Cover short: ⚑/◷ "**`{dept}` would have nobody working**" or "**`{dept}` would be down to `{left}` of `{team}`**" + "Already off across these dates: `{name} ({from}–{to})`, …. The policy asks for at least `{minCover}` working. " + by rule: block "This request cannot be sent while that is true. Agree cover with someone first, or pick different dates." / reason "You can still send it — say below how the department will manage, and the approver will see it." / warn "Worth agreeing cover before you send it."
   - Clash within policy (plain): "`{names}` is/are also off then. `{dept}` keeps `{left}` of `{team}` — within policy."
6. **How will the department manage?** (only when the rule is `reason` and cover is short). Hint: "Asked because this leaves the department below the agreed cover. It goes to the approver with the request." Placeholder: "Who is covering, or why it can wait".
7. Buttons: "Cancel" / "Send for approval". Send is disabled when the rule is `block` and cover is short.

Validation (schema): "How long?"; "Write the first day as `{format}`."; "Give a reason. Whoever approves it should not have to guess or ask."; on `from` when blocked: "This cannot be sent as it stands. `{dept}` would be left below the cover the policy requires. Pick different dates, or agree with someone to swap."; on `cover` when required: "Say how the department will manage. It is the question your approver would ask anyway, and answering it here saves a round trip." A writer refusal shows in `FormAlert` inside the dialog.

Success toast: "Sent — the approver is told it leaves the department short" (when short) or "Sent for approval". The request is stored with `clash`, `shortNotice` (when inside notice) and `overBalance`.

Rules:

- End date = start + ceil(days) − 1, in calendar days (`leaveSchema.ts:9-13`).
- Cover uses only the person's **first** department; "off" = the person plus anyone with an overlapping pending or approved request (`leave.ts:65-78`).
- `short = max(0, minCover − left)`.
- **No overlap check** against the person's own existing requests (the server has one).

##### Sub-view: Policy — seed (`LeavePolicy.tsx`, `people` only)

PageHead subtitle: "The rules every request is judged against · `{n}` types".

Every control saves as it changes (no form, no unsaved warning). A refusal is a toast.

- **Leave types** card, "＋ Add a type" button. Table columns: Type (chip) · Days a year (value, sub "`{annual/12}` a month" or "earned") · Carries over ("none" when 0) · Encashable (Yes chip / No) · How it behaves · row menu (Edit, Remove).
  - Empty: "No leave types yet, so nobody can apply for leave. Add the first one with ＋ Add a type."
  - Remove is disabled in the menu with the refusal "Somebody has already used that type, so it cannot be removed — the history would stop making sense." Otherwise toast "`{name}` removed".
  - Note: "Changing a quota changes everyone’s balance from now, because a balance is earned minus taken rather than a stored number. A type somebody has already used cannot be removed — the history would stop making sense."
- **Type dialog** ("Add a leave type" / "Edit `{name}`", `forms/TypeForm.tsx`): Name; Days a year (hint "Zero means it is earned rather than granted, like comp-off."); Carries over; How it behaves (placeholder "What somebody reading the balance needs to know"); checkbox "Encashable when somebody leaves". Buttons "Cancel" / "Add type" | "Save type".
  - Refusals (`leaveStore.ts:83-95`): "A type needs a name"; "That name is too close to an existing type" (the key is the first 4 letters of the name).
  - Toast "`{name}` added" / "`{name}` saved". `carry` and `enc` are stored but no balance uses them.
- **When somebody applies**:
  - "Notice normally expected", suffix "days ahead". Hint: "A request inside this is allowed, but flagged to the approver so it is a decision rather than a surprise."
  - "Longest single request", suffix "days". Hint: "Beyond this the form says it needs a conversation, not just an approval."
  - Checkbox "**Allow half days**" — "Without them people take a whole day they did not need."
- **When it would leave a department short**:
  - "People who must stay working", suffix "at least". Hint: "Counted across the department for every day of the request."
  - Three radio cards (`CLASHRULES`, `leave.ts:19-29`): "Warn only — Tell them, let them send it anyway. The approver decides." / "Ask for a reason — They may still send it, but must say why the department can manage. That reason reaches the approver." / "Do not allow it — The request cannot be sent while cover would fall below the minimum."
  - Note: "Blocking outright is the strictest and the most likely to be worked around — somebody will simply not record the day. “Ask for a reason” keeps the record honest and still puts the decision in front of the approver."
- **Late logins** and **Overtime** sections are attendance time rules (`setTimeRule()`, `people`, refusal "Changing the attendance and overtime rules needs…", `domain/attendance/timeRules.ts:12-17`):
  - Grace after shift start (minutes, step 5, seed 10).
  - Outcomes: Late marks in the last 30 days / People affected / Repeatedly late (≥3, warn) / Waived (`lateAndOvertime.ts`).
  - OT rate (× hourly, step 0.25, seed 1); Counts as overtime after (min, seed 540, "— `{h}` hours"); Most in a month (min, seed 1200).
  - Checkbox "Overtime must be approved before it is paid". When off it warns: "Off — every claim is paid as submitted. That is a lot of trust to put in a form."
  - Outcomes: Claims this year / Awaiting a decision / Approved so far.
  - All hints quoted in the code at `LeavePolicy.tsx:237-334`. Time rules belong to the Attendance doc. They are listed here because they render on this tab.
- Seed policy defaults (`data/hrms.ts:840-848`): notice 3, max consecutive 10, clash rule `reason`, min cover 1, carry month Dec, half days on, approver "manager". `carryMonth` and `approver` have no control and no effect.
- Seed types (`data/hrms.ts:792-838`): Paid leave 18/yr carry 9 encashable; Casual 8; Sick 8 ("A medical note is asked for beyond two consecutive days." — text only, not enforced); Compensatory off 0 ("Expires 60 days after it is earned." — not enforced); Unpaid leave 0.

---

#### Screen: Leave — server (`/leave`, `ServerLeave.tsx`)

- **Who**: `leave.request`. The Patterns tab needs `leave.view` (`caps.view`). Team scope comes from the server.
- **Data**: `useLeaveServer()` (`domain/leave/useLeaveServer.ts:59-115`) reads types, policy, balances, requests, comp-offs and eligible days, plus cover rules and patterns when `leave.view`. Each read is separate. A failure marks its slice unread. `leave.no_staff_record` sets `noRecord` instead of an error. Stale after 20 s; every write invalidates `['leave']`. Days are decimal strings shown through `daysText` (`"1.50"` → `1.5`).

##### Layout

1. **PageHead** "Leave".
   - Subtitle with `leave.view`: "`{onMe}` waiting on you · `{waiting}` across the company" (onMe = waiting with `can_decide`); otherwise "Your requests and balances".
   - Actions: Seg "Leave view" (Requests · Comp-offs · Patterns [view only] · Policy — visible to **all**, unlike the seed); ghost "Leave calendar"; primary "Apply for leave". Apply is disabled with no record or no types, and with no record its title reads "Your account has no staff record, so there is no leave book for it."
2. Banner ◷ (no record): "**Your account has no staff record** — Balances and requests belong to a staff record. A company admin can link one under Company, Staff. You can still read the policy and decide others’ requests."
3. Banner ⚑ (any unread slice): "**Part of leave could not be read from the server** — `{slice keys, comma separated}`. Reload to try again. Changes to those parts are off until they load." (The keys are raw: `types, policy, balances, requests, compOffs, coverRules, patterns`.)
4. **Requests view**:
   - KPIs: one per balance row the server returns (tracked types: accrual ≠ none, or comp-off; retired types are left out). Value `left` (warn when ≤ 0). Detail `balanceDetail()`: "`{taken}` taken · `{pending}` pending · `{expired}` expired of `{earned}` earned" ("of … earned" left off for comp-off; zero parts left off) (`leave.map.ts:111-116`).
   - Note: "Balances are worked out by the server from what was earned and the requests below, not a number anyone typed in." With no rows: "No kind of leave with a yearly quota is set up, so there are no balances yet."
   - `RequestsPanel`: banner "Requests could not be read from the server — Reload to try again."; pills Waiting / Approved / Declined / All (no Cancelled pill).
   - Table columns: Who (name, sub "you" for own) · Type · Dates (`spanText`: "`{day}`" or "`{first}` – `{last}`", plus " (first half)" / " (second half)"; sub "short notice") · Days (sub "`{n}` unpaid") · Reason (+ "Cover: …", "Note: …") · Decision.
5. **Decision cell**:
   - Waiting: `DecideButtons` (`shared/ui/DecideButtons.tsx`). When `can_decide` is false it shows text instead: "Yours, so someone else decides" (own) or "Another department’s lead or an admin decides". When true it shows primary "Approve" and ghost "Refuse"; Refuse opens "Refuse this request?" with a textarea "Reason (optional, the person sees it)" and buttons Cancel / Send.
   - A ghost "Cancel" sits beside it when `can_cancel`.
   - Not waiting: status chip (Waiting / Approved / Declined / Cancelled, `leave.map.ts:13-18`) + "Cancel" when `can_cancel`.

##### Actions

| Control | API | Server checks (quoted) | Toast / copy |
| --- | --- | --- | --- |
| Approve | `POST /leave/requests/{id}/decide {decision:'approved'}` | `leave.approve`; own → "That request is yours, so someone else has to decide it."; other department → "Only the lead of this person's department, or an admin, can decide this."; not waiting → "That request has already been decided."; block-mode cover re-check, counting **approved** leave only → "`{dept}` would be down to `{left}` against a minimum of `{minimum}`." (`service.py:312-347`, `rules.py:513-521`) | "request approved" or the error |
| Refuse | same, `decision:'declined'`, optional note (≤ 500 chars) | same, minus the cover check | "request refused" (the label says "refused"; the record says Declined) |
| Cancel | dialog "Cancel this request?" (or "That leave has already started" when approved and `starts_on <= today` IST). Body: "`{days}` day(s) of `{type}`, `{span}`." + "Any balance held for it goes straight back." / "The server decides whether a leave that has begun can still be cancelled, and says why if not." Buttons "Keep it" / "Cancel the request" → `POST /leave/requests/{id}/cancel` | not owner and not decider → "There is no such leave request."; "That request is already closed."; "That leave has already started. Raise it as an attendance correction instead." (`rules.py:564-579`) | "Cancelled, balance restored" or the error |

On approve or cancel of approved leave, the server re-sequences unpaid days for every approved request of that type (`loading.py:544-568`) and queues `orders.replace_unavailable_staff` to re-place the person's order stages over those dates (`service.py:116-120,347,370-371`).

**Empty**: All → "No leave has been asked for yet. Apply for leave starts a request, and it appears here."; filtered → "Nothing in this state right now. Choose All to see every request."

##### Dialog: Apply for leave — server (`server/ApplyForm.tsx`)

No types → "No kinds of leave are set up yet. A company admin can add them under Leave, Policy."

Fields:

1. **Kind of leave** — live types; a comp-off type appears only when its balance `left > 0`.
2. **Length** — "Whole days", then "First half of the day" / "Second half of the day" when both the type and the policy allow half days.
3. **From** and **To** — DatePickers, zone IST. To is disabled on a half day. Both default to today IST (`wallNow()`) + `notice_days`. Moving From past To pulls To along.
4. **Why** — textarea.
5. **How will the department manage** — only when the preview says `needs_cover_reason`.
6. **Document reference** — only when `needs_document`.
7. Buttons "Cancel" / "Send". Send is disabled while a write is pending or while the preview says `allowed: false`.

Live preview `POST /leave/preview` on every valid change (`useLeavePreview`, 5 s stale, not debounced):

- "**`{n}` day(s)** counted[, `{n}` day(s) unpaid]. Weekly offs and holidays are not counted."
- On preview failure: "The server could not check this request yet. You can still send it and it will be checked then."
- Notes (`previewNotes()`, `leave.map.ts:80-105`):
  - each server problem (danger)
  - "**`{n}` days beyond your balance** `{available}` left. The excess is taken as unpaid leave and shows on your payslip as a deduction." / "`{n}` days of `{type}` would remain."
  - "**A long stretch** This is longer than the normal maximum. Send it if you need to, but talk to your manager as well."
  - "**Short notice, against `{n}` days normally expected** Allowed, and the approver will see that it was short notice."
  - "**A document is needed** Add a reference to the document (a medical note, for example) below."
  - per department: "**`{dept}` would have nobody working**" / "**`{dept}` would be down to `{left}` of `{team}`**" + "The policy asks for at least `{min}` working. `{mode detail}`"; or "`{dept}` keeps `{left}` of `{team}`, within policy."

Client checks before sending (`requestProblem()`, `leave.map.ts:49-57`, then `ApplyForm.tsx:33-42`): "Choose the kind of leave." · "Choose the first day." · "Choose the last day." · "The last day is before the first." · "A half day is one day, so the first and last day must match." · "Say why, so the approver can decide." · the preview's first problem or "The server will not take this request as it stands." · "Say how the department will manage, because cover would fall below the minimum." · "This kind of leave needs a document reference."

Server refusals on file (`rules.py:395-501`, `service.py:251-296`):

- "The last day must be on or after the first, within a year."
- "Those dates are all weekly offs or holidays, so there is nothing to take."
- "A request cannot run across the start of a leave year. File one for each."
- "Leave can be filed up to `{backdate_days}` days after it starts."
- "A half day is one day: the first and last day must match."
- "Half days are not allowed for this kind of leave."
- "This kind of leave needs a document for a request this long."
- "A department would fall below the cover it requires on those dates."
- "Say how the department will manage while you are away."
- "You already have leave asked for or approved on some of those days." (overlap; two opposite halves of one day are allowed, `rules.py:548-561`)
- "There is no such kind of leave." (a retired or unknown type)
- "Your account has no staff record, so there is no leave book for it."

Errors show in a danger banner at the top of the dialog. Success toast: "Sent for approval".

##### Tab: Comp-offs — server (`server/CompOffPanel.tsx`)

- No comp-off type → banner ◷ "**No compensatory leave is set up** — Working a rest day or a holiday earns nothing until a company admin adds a compensatory kind of leave under Policy."
- Card "**Days you worked and can claim**" (`GET /leave/comp-offs/eligible`: the last 62 days to today, best kind per day — holiday > rest day > overtime — at least the half-day minutes, not already claimed unless declined; `queries.py:287-309`).
  - Row: "`{day}` — Worked a rest day | Worked a holiday | Worked overtime", detail "`{h}`h `{m}`m worked · earns `{n}` day(s)", button "Claim".
  - Claim is disabled with the refusal (title) when a write is pending or no type exists.
  - Empty: "Nothing to claim. A rest day or holiday you worked long enough shows up here."
  - Claim → `POST /leave/comp-offs/claim`, toast "Claim sent for approval".
  - Server refusals (`service.py:374-433`): "Claim a day from the last 62 days, up to today." · "This company has no compensatory leave set up." · "There is no holiday, rest-day or approved overtime work on that day." · "A compensatory day needs at least `{comp_half_minutes}` minutes of work." · "That day is already claimed as overtime pay." · "That day is already claimed."
- Card "**Claims**": "`{name}` — `{day}` · `{n}` day(s)", detail "`{kind}` · use by `{expires_on}`", "Note: …".
  - Waiting → DecideButtons (noun "claim": toasts "claim approved" / "claim refused"); else a raw status chip (`approved`/`declined`/other, lower case).
  - Empty: "No compensatory claims yet."
  - Decide refusals: as for requests, plus "There is no such compensatory claim."
- Earned days: `comp_days()`: ≥ `comp_full_minutes` (default 480) → 1; ≥ `comp_half_minutes` (240) → 0.5; else 0 (`rules.py:331-336`). Expiry = work day + the type's `expires_after_days` (default 60).

##### Tab: Patterns — server (`leave.view`)

- Card "**Absence worth a conversation, rather than absence in total**"; row per person: "`{total}` absences · `{mondays}` on a Monday · `{fridays}` on a Friday · `{bridges}` next to a holiday", right chip "Worth a word" when flagged, else "—".
- Empty: "No pattern stands out." Unread: banner "**Absence patterns could not be read from the server** Reload to try again."
- Rule (`rules.py:582-609`): inside the last `pattern_window_days` (default 180), an absence counts only if it has ≤ `pattern_max_days` working days (default 2) and starts on a Monday, ends on a Friday, or touches a holiday. Flagged at ≥ `pattern_threshold` (default 3).

##### Tab: Policy — server (`server/PolicyPanel.tsx`)

Every write needs `leave.manage`. Buttons are disabled with the `leaveRefusal()` sentence as their title. Everyone may read.

- Card "**The rules every request is judged against**", button "Change". Rows:
  - Leave year starts (month name)
  - Notice expected (`n` days)
  - Longest request (`n` days)
  - Filing after the fact (`n` days)
  - Minimum working per department (`n` · mode label; detail = mode detail)
  - Weekly offs (Mon…Sun list, or "none")
  - Half days (allowed / not allowed)
  - Absence pattern flag ("`{t}` absences of up to `{max}` days in `{window}` days")
  - Compensatory day needs ("`{half}` min half · `{full}` min full")
  - Unread: "The policy could not be read from the server."
- **Policy dialog** "Leave policy" fields:
  - Leave year starts in (January…December)
  - Notice expected (days); Longest request (days); File after the fact (days); Minimum people working in a department
  - When cover would fall short (Warn only / Ask for a reason / Do not allow it)
  - Weekly offs (Mon–Sun checkboxes)
  - Counting days: Skip weekly offs / Skip holidays / Allow half days
  - Pattern: absences that raise a flag; Pattern: look back (days); Pattern: longest absence counted (days)
  - Half compensatory day needs (minutes worked); Full compensatory day needs (minutes worked)
  - Buttons Cancel / Save.
  - Client checks (`policyProblem()`, `leave.map.ts:187-200`): "The leave year starts in a month from 1 to 12." · "Notice is whole days, from 0 to 90." · "The longest request is whole days, from 1 to 366." · "Minimum cover is a whole number of people." · "Filing after the fact is whole days, from 0 to 366." · "The pattern threshold is a whole number of absences, from 1 to 1000." · "The pattern window is whole days, from 7 to 732." · "The longest absence that counts as a pattern is 1 to 10 days." · "A half compensatory day needs 30 to 960 minutes of work." · "A full compensatory day needs 30 to 1440 minutes of work." · "A full compensatory day needs at least as long as a half day."
  - Sent with `version`. A stale version gets "Someone else changed the policy. Reload it and try again." (`service.py:179-199`). Toast "Leave policy saved".
- Card "**Kinds of leave**", buttons:
  - "Install defaults": disabled unless the list is empty (title "Defaults can only be installed on an empty list"). Toast "Default kinds of leave added". The backend adds any missing default codes (`service.py:67-106,136-151`).
  - "＋ Add".
  - Rows: name; detail "Earned by working a rest day" or "`{n}` days a year, earned monthly | granted each year | not accrued" · paid/unpaid · "in use"; buttons Edit and Retire.
  - **Retire has no confirmation and no in-use guard.** Toast "`{name}` retired".
  - Empty: "No kinds of leave exist yet. Install the defaults, or add your own."
- **Type dialog** ("Add a kind of leave" / "Edit kind of leave") fields:
  - Code (lower case, no spaces; add only); Name; Description; Days per year; How it is earned (Not accrued / Earned monthly / Granted each year); Carry forward up to (days); Document needed after (days)
  - Rules checkboxes: Paid / Half days allowed / Needs a document / Can be paid out / Compensatory (earned by working a rest day) (add only)
  - Use within (days) (comp-off only)
  - Client checks (`typeProblem()`, `leave.map.ts:239-250`): "The code is 2 to 40 lower case letters, digits or underscores, starting with a letter." · "A kind of leave needs a name." · "Days per year is a number up to 366, like 12 or 7.5." · "Carry forward is a number of days up to 366." · "Document after is whole days, from 0 to 366." · "Compensatory leave is earned by work, not granted by the year." · "A yearly quota needs an accrual of monthly or annual." · "An accrual needs a yearly quota." · "Expiry is whole days, from 1 to 3650."
  - Server: "There is already a kind of leave with that code, or a compensatory one." · "`{field}` cannot be cleared." · "Compensatory leave is earned by work, not granted." · "A yearly quota and an accrual go together: set both or neither." (`service.py:123-169`). Note the client allows expiry up to 3650 and the server 3660 (`schemas.py:47`).
  - Toast "Leave type added" / "Leave type updated".
- Card "**Department cover rules**", button "Set a rule". Row per overridden department: "`{min}` · `{mode}`", detail = mode text. Empty: "Every department follows the company rule."
  - Dialog "Department cover rule": Department; Minimum working (empty follows the company); When cover falls short (Follow the company / Warn only / Ask for a reason / Do not allow it). Note: "Saving with both left on “follow the company” removes the department’s own rule."
  - Checks: "Choose a department." · "Minimum cover is a whole number of people, or leave it empty to follow the company." Server: "There is no such department."
  - Toast "Department rule saved" / "Department follows the company rule again".
- Card "**Adjust a balance**", button "Adjust" (disabled when no tracked non-comp type). Note: "Adds or takes away days from one person’s balance, with a reason that stays on record."
  - Dialog fields: Whose balance; Kind of leave (accrued, not comp-off); Takes effect (YYYY-MM-DD) — a **text** input, placeholder `2026-10-14`, not a DatePicker; Days to add or take away (placeholder "2 or -1.5"); Why.
  - Checks (`adjustmentProblem()`): "Choose whose balance changes." · "Choose the kind of leave." · "Choose the day it takes effect." · "Days is a number other than zero, like 2 or −1.5." · "Say why the balance is changing." Server: "Only a kind of leave with a yearly quota can be adjusted." (`service.py:222-242`).
  - Toast "Balance adjusted".

##### Backend balance and request formulas (authoritative)

- **Leave year**: starts on the 1st of `year_start_month` (default **April**) and runs 12 months (`rules.py:209-212`).
- **Counted days**: each day from first to last, skipping weekly offs (`weekly_off_mask`, bit 0 = Mon … bit 6 = Sun; default `64` = **Sunday only**) and staff (India) holidays, each skip only when its exclude flag is on (`rules.py:215-230`). Half day = 0.5 (`rules.py:452`).
- **Entitlement**: accrual `none` → 0. `annual` → `days_per_year × months(from, year end)/12`. `monthly` → `days_per_year × months(from, min(as_of, year end))/12`. `from` = the later of the year start and the 1st of the joining month. Months are counted inclusive. Rounded **down to 0.5** (`rules.py:237-247`).
- **Carry forward**: walks each earlier leave year from the earliest of joining, use or adjustment: `closing = max(0, opening + entitlement + adjustments − taken)`, then `opening = min(carry_forward_cap, closing)` (`rules.py:265-288`).
- **Balance**: `available = opening + earned − taken − pending − expired`; `left = max(0, available)` (`rules.py:124-130`). `taken`/`pending` charge `days − unpaid_days` per request (`loading.py:226-243`).
- **Comp-off balance**: grants used earliest-expiry first, only for uses on or after the work day and before expiry. `expired` = the unused part of grants past expiry (`rules.py:291-328`).
- **Unpaid on approval**: an unpaid type → all days; a paid tracked type → `min(days, max(0, days − max(0, available)))`, where `available` excludes this request and counts only approved requests that start earlier (`rules.py:387-392`, `service.py:340`). Unpaid days are spread onto the **last** days of the request for payroll (`rules.py:504-510`, `queries.py:330-359`).
- **Cover**: per department of the person (each of them, not only the first). The minimum and mode come from the department override, else the policy. Each counted day's "present" roster is everyone who had joined by then, not left; others' pending and approved absences are weighted 1 or 0.5. The worst day decides; `short = left < minimum` (`rules.py:354-384`, `loading.py:300-353`). `block` → refused; `ask_reason` → a cover reason is required; `warn` → note only.
- **Notice**: `short_notice = 0 ≤ first − today < notice_days` (calendar days, IST). **Too long**: counted days > `longest_request_days` (warning only). **Document**: needed when `requires_document` and days > `document_after_days`.
- **"Today"** is the staff zone (IST) date of the server clock (`loading.py:74-76`).
- **Retired types**: excluded from the types list, balances, new requests (`live_type`, `loading.py:189-194`), adjustments and edits. Existing requests keep their type name (`type_names()` reads all, `loading.py:434-435`) and **can still be decided and cancelled** (`service.py:329,369` use `get_one`, fixed 30 Oct per `docs/business-logic-review.md`).
- **Backend default policy** (`rules.py:76-91`): year April, notice 3, longest 10, half days on, min cover 1, `ask_reason`, Sunday off, skip offs and holidays, backdate 31, pattern 3 in 180 days of ≤ 2 days, comp 240 / 480 min.

---

#### Screen: Leave calendar — seed (`/leave/calendar?d=YYYY-MM-DD`)

- **Route**: `?d` is kept only when it's a string (`app/router.tsx:98-104`). Invalid or absent → today (`now()`, 3 Aug 2026). Every selection, month step and "Today" replaces the URL (`replace: true`), so Back leaves the calendar.
- **Who**: everyone. Scope: with `all`, every active person; otherwise yourself plus people sharing a department (`LeaveCalendarPage.tsx:80-85`). **Approved only.**
- **Entry**: "Leave calendar" on `/leave`; PageHead parent crumb "Leave".

Layout:

1. **PageHead** "Leave calendar". Subtitle: "Who is off, across the company · `{n}` approved" (`all`) or "Who is off in `{your departments}` · `{n}` approved". Action "Apply for leave".
2. **Month card**:
   - Nav: ‹ (aria "Previous month"), "`{Month Year}`", › ("Next month"), and "Today" when not on the current month.
   - Legend: one dot per leave type in its colour (v → ok, b → brand, r → warn, d → bad, n → ink).
   - Grid of Sun–Sat weeks. Each day cell (a button, `aria-pressed` when selected) shows: date number; a today dot; the holiday name (seed `HOLIDAYS`, India); up to 5 coloured dots; a chip "`{First L}`" / "`{name} +1`" / "`{n} people`".
   - Sat and Sun are always shaded (`wk`), whatever the policy says.
   - Cell aria label: "`{date}` — `{n}` on leave | nobody on leave[, `{holiday}`]".
   - Note: "Approved leave only. A request still waiting on a decision is not leave yet, and showing it as though it were is how two people end up away on the same day."
3. **Side, selected day card**:
   - Label "`{Weekday}` · `{date}`"; ★ holiday row "`{name}` — An optional holiday | A company holiday".
   - "`{n}` person is / people are on leave" or "Nobody is on leave"; person rows (avatar, "`{name}` · you", "`{span}` · `{departments}`", type chip). A row is clickable and selects its start date.
   - Hint ⓘ:
     - "**You are already off that day** — It is in the list above. Cancelling is on the Leave page."
     - or "**Planning to apply for this date?**" — "`{n}` colleague is/colleagues are already away, which is what your manager weighs against cover." / "Nobody from your department is away, so cover is not the thing in the way."
   - "Apply for this date" (hidden when you are off that day) opens Apply with that start.
4. **Side, Upcoming leave card**: "All requests →" (to `/leave`). Up to 6 approved, starting after today, by start. Empty: "Nothing approved ahead of today."

**Phone**: at ≤ 1080 px the side column drops below the month. At ≤ 560 px day cells shrink (min-height 66 px) and the name chip and holiday name are **hidden**, leaving dots only (`styles/index.css:1983-2000`).

#### Screen: Leave calendar — server (`server/ServerCalendar.tsx`)

- `?d` must match `YYYY-MM-DD`, else today in IST from `wallNow()`. It reads `GET /leave/calendar?first&last` over the visible 5–6 week grid (15 s stale).
- Scope: `leave.view` → visible people (department or all with manage); otherwise **own leave only** (`queries.py:194-200`).
- Loading: "Loading the calendar." Error: banner "**The calendar could not be read from the server** Reload to try again."
- Differences from seed:
  - Subtitle "Who is off, across the company · `{n}` approved this view" (`leave.view`) or "Your approved leave · `{n}`".
  - No type legend; every dot is brand colour; the holiday label is the generic "Holiday" (server holiday dates).
  - Note adds "Dates are India dates."
  - Selected day: label "`{Weekday}` `{date}`"; "Holiday" chip; rows "`{name}` · you", "`{type}` · `{days}` day(s)" (not clickable); empty "Nobody is off."; no planning hint.
  - Upcoming: up to 6 approved after today in server order, chip "b" with the type name.
  - Apply opens the server ApplyForm with `start` = the selected day (To = From).

#### Links out

`/attend` (from the started-leave cancel dialog), `/leave/calendar` ↔ `/leave`, My work balance card. Payroll reads approved leave and unpaid days (`queries.py:330-359`), and encashment reads encashable balances at leaving (`queries.py:362-376`) — see the Payroll section. Approval and cancel re-place order stages.

### 2.3 Payroll (/payroll)

Paths are from the repository root. `W/` = `web/src/`, `F/` = `web/src/features/hrms/payroll/`, `D/` = `web/src/domain/payroll/`, `B/` = `backend/src/titlecrm/modules/payroll/`.

#### Domain model — the pay run and the full and final

See §1.7 for the diagram.

#### Who sees it

| Path | Gate | Text when refused |
| --- | --- | --- |
| Nav | HRMS group › "Payroll", icon `₹` (`W/shared/lib/navMenu.ts:34`); shown with `pricing` (`NAVPERM.payroll`, `W/data/org.ts:107`) | hidden |
| Seed | `RequireCap cap="pricing"` (`F/PayrollPage.tsx:275`) | Title "You do not have access to this", sub "Signed in as {name} — {role}.", body "This screen needs the “pricing” capability. Ask a company admin to change your role if you should be able to see it." button "Back to where you were" (to `/dash` with `all`, else `/mywork`) (`W/shared/ui/RequireCap.tsx`) |
| Server | `ServerScreen needs={['payroll.view']}` (`F/PayrollPage.tsx:269-279`, `W/domain/auth/screenChoice.ts`) | loading: "Loading payroll from the server."; refused: "Payroll needs “payroll.view” on your account, and the server has not given it. Ask a company admin to change your role if you should be able to see it." |

Server capabilities read by the screen (`D/payrollBook.ts:37-44`): `payroll.view`, `payroll.manage` (start/delete run, adjustments, settlements), `payroll.approve` (approve run, approve/pay settlement), `payroll.publish`, `payslips.own`, `people.pay.view` (bank, ECR, ESI, Form 138 files). Derived screen need `pricing` is never derived from these; it must be granted as `pricing` itself (web/CLAUDE.md table). Every write refusal while connected (`payrollRefusal`, `D/payrollBook.ts:46-52`):

- missing cap: "{Doing} needs the “{payroll.x}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability."
- unread slice: "{Doing} is off. That part of payroll could not be read from the server, so changes to it are off. Reload to try again."

Seed write refusal (`refusal()`, `W/domain/auth/permissions.ts:46-50`): "{Doing} needs the “pricing” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability."

Entry points: sidebar; Ctrl K palette (pages through `visibleNav()`); payslips screens link back by month. Links out: `/company` (Settings button — Company › Payroll tab holds pay settings), `/staff/$personId` (fix bank, joining date, salary), `/payslips/$personId?m=<month>` (register row, LOP check).

---

#### Screen: Payroll — shell (both paths)

- **Route** `/payroll`, no URL params. The month and the tab are **component state only** (`useState`, `F/PayrollPage.tsx:39-40`, `F/server/ServerPayroll.tsx:38-39`) — not deep-linkable, lost on reload.
- **Job**: take one month's pay from live figures to signed-off payslips, bank credits and statutory remittances; settle leavers.

Layout top to bottom:

1. `PageHead` title "Payroll" + sub line that changes by tab:
   | Tab | Seed sub | Server sub |
   | --- | --- | --- |
   | The run | "{Jul 2026} · {Draft} · {n} people on the payroll" | "{July 2026} · {Draft} · {payslip_count} payslips" or "· live figures" when count is 0; just "{Month} · Not started" with no run |
   | Register | "{month} · every figure built from CTC and this month's attendance" | "{Month} · every figure worked out by the server" |
   | Cost and statutory | "{month} · what the month costs, and what has to be remitted" | same |
   | Leavers | "Full and final settlement for anyone whose last day falls in {month}" | "Full and final settlement for anyone who is on notice or has left" |
   Actions (right): "Settings" (ghost, → `/company`); "Export register" (ghost, Register tab only; server: only when a run exists, disabled while a write is pending); seed only: "Bank file" (primary) on The run tab when state is `paid`.
2. Server only: red banner when the runs slice is unread — title "Pay runs could not be read from the server", body "Reload to try again. Changes to payroll are off until they load."
3. Month filter bar (`.fbar`, `role=group`, `aria-label="Payroll month"`): one `Pill` per month, each with a state `Chip` (seed: Draft `n`, Locked `b`, Approved `r`, Paid `v`; server: Draft, Approved, Published, or "Not started" `n`). Seed default month = last of `PAYMONTHS` (Jul 2026); server default = newest run's month, else this IST month.
4. `Tabs`: "The run" (seed badge = number of checks), "Register", "Cost and statutory", "Leavers" (seed badge = leavers count). Server tabs carry no badges.
5. Tab body (below). Server: with no run for the month, every tab except Leavers shows the "has no pay run yet" banner.

Phone width: the filter bar wraps (`.fbar` wrap rules, `W/styles/index.css`); KPIs reflow by `auto-fit minmax(168px,1fr)` (`W/styles/design.css:295`); `.two` (cost tab) becomes one column at ≤1080 px (`design.css:615`); pay-run steps wrap, each `min-width:140px` (`design.css:540`); register tables keep `minWidth 960` and scroll inside their own box. No bottom-nav item (staff bottom nav has My payslips, not Payroll).

Actions on the shell:

| Control | Effect | Rule / text |
| --- | --- | --- |
| Month pill | switches month | — |
| Settings | navigate `/company` | none |
| Export register (seed) | CSV `payroll-register-{Mon-YYYY}` via `registerRows()` (`D/payrollCsv.ts:7-22`): Name, Department, Unpaid days, Gross, PF, PT, ESI, TDS, Net pay | toast "{file} — {rows} people". No capability check beyond the screen's `pricing` |
| Export register (server) | GET `/payroll/runs/{id}/register.csv` | toast "payroll-register-{YYYY-MM}.csv — {n} people"; error: server sentence or "The export could not be read." |
| Bank file (seed) | `bankFile()` (`F/payrollFiles.ts:52-67`) columns Beneficiary, Account, IFSC (upper-cased), Amount (net), Narration "Salary {month}"; rows only for valid bank details (`bankProblem() === null`) | needs `pricing` and `people` (file carries Account, IFSC): "Exporting a payroll file needs…" / "A file carrying Account, IFSC needs the “people” capability…". Toast "{file} — {n} credit(s)" + "; {k} left out for bank details that would bounce" |

---

#### Tab: The run — seed (`F/tabs/RunTab.tsx`)

Layout:

1. **State banner** (`bnr`, colour by state: paid `v` ✓, approved `b` ◷, else `r` ◷). Title "{month} — {State}". Body = state note (`W/data/hrms.ts:1544-1549`):
   - Draft: "Nothing is committed. Figures move as attendance changes."
   - Locked: "Attendance is frozen. Payroll can be checked against a fixed set of numbers."
   - Approved: "Signed off. Payslips can be published and the bank file drawn."
   - Paid: "Payslips published and the bank file generated."
   plus " Approved by {name}." when `run.by` is set and not draft. Right button = next action (`nextRunAction`, `D/payroll.ts:264-271`): "Lock attendance" / "Approve payroll" / "Publish payslips" / none when paid.
2. **Card "The month, step by step"** — five `Press` steps from `RUNSTEPS` (`W/data/hrms.ts:1041-1047`):
   | # | Step | Line |
   | --- | --- | --- |
   | 1 | Attendance | Days present, paid leave and unpaid days for the month |
   | 2 | Compute | Structure × attendance, plus every statutory deduction |
   | 3 | Review | Check the exceptions before anyone is paid |
   | 4 | Approve | Sign off. After this the month is closed to edits |
   | 5 | Publish | Payslips released to staff, bank file drawn |
   Current step index (`stepIndex`, `D/payroll.ts:261-262`): draft 0, locked 2, approved 4, paid 5. Done steps show ✓ and `.step.done`; current `.step.now` (colours in `index.css` on `--bg`, invariant 2). Accessible name "{Step}, {done | the current step | not yet} — {line}"; title "Open what {step} produced" / "What {step} needs" / "Not yet — what has to happen first". Click: steps 1–2 → Register tab; step 3 → The run; steps 4–5 → run the next action if there is one, else Register.
3. **KPI row** (each clickable):
   | KPI | Value | Detail | Goes to |
   | --- | --- | --- | --- |
   | On the payroll | `totals.list.length` (alert tone if blockers) | "{blockers} cannot be paid yet" (red) or "all payable"; blockers = no CTC + bad bank | Register |
   | Gross earnings | ₹ total gross | "before deductions" | Register |
   | Deductions | ₹ total (warn colour) | non-zero parts joined " · ": "PF ₹… · ESI ₹… · PT ₹… · TDS ₹… · Loans ₹…" (`deductionParts`, `D/payroll.ts:247-257`) | Cost and statutory |
   | Net payable | ₹ net (ok colour) | "to {n} bank accounts" | Register |
4. **Checks** — heading "Check these before approving — {checks}" (checks = no CTC + bad bank + no DOJ + LOP people, `F/PayrollPage.tsx:46-53`). One row per finding, in this order:
   | Finding | Icon/tone | Title | Detail | Button → |
   | --- | --- | --- | --- | --- |
   | Bad bank (`bankProblem()` not null) | ⚑ bad | "{name} — {problem lower-cased}" | "Their payslip is produced but a salary sent to this account would bounce. They are left out of the bank file until it is fixed." | "Add account" → staff page |
   | No joining date | ◷ warn | "{name} has no joining date" | "They are paid a full month even if they joined halfway through it, and gratuity cannot be worked out at all." | "Set date" → staff page |
   | No CTC, active | ⚑ bad | "{name} has no salary on record" | "They are active and assigned work, but there is nothing to pay. They are left out of the run entirely, which is worse than being paid wrong." | "Set salary" → staff page |
   | Unpaid days | ◷ warn | "{name} — {n} unpaid day(s)" | "{₹lopAmt} withheld from a gross of {₹structure gross}. Confirm the days are right before this becomes a payslip." | "Payslip" → `/payslips/{id}?m={month}` |
   Empty: card "Nothing to check — every active person has a salary, and nobody has unpaid days this month."

##### Dialog: Lock attendance (draft → locked)

- Title "Lock attendance for {month}?". Body: "Attendance is frozen at today’s figures. Payroll is then computed against a fixed set of numbers rather than a moving one." If anyone lacks a CTC, red banner: "**{n} active person has / people have no salary set** and will not be paid at all this month. Locking does not stop you fixing that, but it is easier to fix now." Then "{n} people · gross ₹… · net ₹…."
- Buttons "Not yet" (ghost) / "Lock it". Effect `setRunState(me, month, 'locked')` (`D/payruns.ts:55-79`); toast = refusal or "{month} — Locked".
- Observation: locking freezes nothing in the seed; figures still read live attendance until approval writes `kept`.

##### Dialog: Approve payroll (locked → approved) (`F/forms/ApproveForm.tsx`)

- Title "Approve {month} payroll?". Red banner title "After this the month is closed to edits", body "{n} people, ₹{net} net. Reopening an approved month should need a reason and leave a trace — which is why it is not simply a button." If LOP people: "**{n}** person has / people have unpaid days. Confirm those are right — this is the last easy moment."
- Field "Type your name to approve" (placeholder = signer's name). Schema (`F/forms/approveSchema.ts`): trimmed value must equal the signed-in name exactly, else "Type {name} exactly. Approving payroll should take a deliberate act."
- Buttons "Cancel" / "Approve" (submit). On submit: `recoverForRun(me, month, ids)` first (`W/domain/loans/loanStore.ts:94-…`) — needs `pricing` ("Recovering loan instalments in a pay run needs the “pricing” capability…"); records one loan payment per active loan due this month not yet recorded, closes a loan that is repaid (event "Fully repaid", by `system`). Then `setRunState('approved')`: stamps `by = name`, `at = usDate(now())`, snapshots `kept = {cfg, staff, ot, loans, payments}` so a closed month never re-reads today's settings (invariant 6, `D/payruns.ts:67-75`). Refusal shows in `FormAlert` inside the dialog; success toast "{month} — Approved".
- No check that the approver is not on the run (seed has no "decides own" for payroll).

##### Dialog: Publish payslips (approved → paid)

- Title "Publish {n} payslips?". Body "Every person on the run can see their {month} payslip from their own account, immediately." + "The bank file becomes available at the same time — ₹{net} across {n} accounts, drawn on {bankName}." (`payCfgOf(month).bankName`, seed "HDFC Bank").
- Buttons "Cancel" / "Publish" → state `paid`, `published = true`; toast "{month} — Paid".

#### Tab: The run — server (`F/server/RunPanel.tsx`)

States first: no run → banner (`F/server/ServerPayroll.tsx:110-112`) title "{Month} has no pay run yet", body "Starting a run shows live figures for the month from salaries, attendance and leave. Nothing is committed until it is approved.", button "Start the run" (disabled while busy). Run detail error: "This run could not be read from the server" / "Reload to try again." Loading: "Loading {Month} from the server."

Layout:

1. **State banner** title "{Month} — {State}", note (`D/payroll.map.ts:39-43`):
   - Draft: "Live figures. They move as attendance, leave and salaries change, and nothing is committed until the run is approved."
   - Approved: "Signed off and frozen. Payslips are built and their documents are being prepared, then the run can be published."
   - Published: "Payslips are released to each person and the statutory files can be drawn."
   + " Approved {date}." (approved_at as IST day, company date format) + " These figures are live." when `live`. Button: "Approve payroll" (draft) / "Publish payslips" (approved) / none.
2. **Steps** — same five `RUNSTEPS`; index (`stepOf`): draft 1 (Compute current), approved 3 (Approve current), published 5. Every step click → Register tab (no title tooltip).
3. **KPIs**: On the payroll = `totals.people` (detail "{n} would bounce at the bank" or "all payable"); Gross earnings; Deductions (detail always "PF ₹… · TDS ₹…"); Net payable "to {n} bank accounts". Money via `rupees()` = `inr2` → "₹1,23,456.00" (two decimals, Indian grouping).
4. **Checks** "Check these before approving — {n}", one row per server check (`B/presenting.py:65-106`), button "Open" → staff page:
   | Code | Blocks bank file | Detail (server text) |
   | --- | --- | --- |
   | `no_bank_details` | yes ⚑ | "No bank account or IFSC on file; left out of the bank file" |
   | `basic_lifted_to_wage_floor` | no ◷ | "Basic was raised to half the pay for the Labour Code floor." |
   | `missing_punches` | no | "Some days have an unpaired punch and were counted as worked." |
   | `no_salary_set` | no | "No salary is set." |
   | `negative_net` | no | "Deductions are more than the pay, so net pay is below zero." |
   | `no_esic_number` | no | "Covered by ESI but no ESIC number is on file." |
   | `no_uan` | no | "Covered by provident fund but no UAN is on file." |
   Empty (draft only): "Nothing to check — every person on the run has a salary, bank details and the numbers statutory returns need."
5. **Warnings on payslips** — rows for people whose `warnings` is non-empty, detail = `warnings.join(' ')`.
6. **Adjustments for this month** — rows "{name}" / "{kind} — {label}" / ₹amount + "Remove" (draft only, aria "Remove {label} for {name}"). Empty: "No arrears, reimbursements or one-off deductions on this run." Draft buttons: "Add an adjustment", "Delete this draft".

Actions (server):

| Control | Pre-check | Call | Server rules (`B/service.py`) | Feedback |
| --- | --- | --- | --- | --- |
| Start the run | `payroll.manage` ("Starting a pay run…") | POST `/payroll/runs/add {month}` | month may not be after this IST month: "A pay run can be made for this month or an earlier one, not a month still to come." (`B/rules/runs.py:92-99`); one per month: "There is already a pay run for that month." | toast "{Month} run started" |
| Add an adjustment (dialog "Add an adjustment") | `payroll.manage` ("Adding an adjustment…") | POST `/runs/{id}/adjustments/add` | run must be draft: "This run is {status}, so its figures are frozen."; person must exist: "There is no such person here."; kind ∈ arrears/reimbursement/deduction; amount positive | inline banner errors; toast "Adjustment added" |
| Remove (adjustment) | none client-side | POST `/runs/{id}/adjustments/{aid}/remove` | draft only; "There is no such adjustment." | toast "Adjustment removed" |
| Delete this draft | `payroll.manage` ("Deleting a draft run…") | POST `/runs/{id}/delete` | draft only | dialog "Delete the {Month} draft?" — "Nothing has been committed. The draft and its adjustments go, and you can start the month again." buttons "Keep it" / "Delete" (danger); toast "Draft deleted" |
| Approve payroll | `payroll.approve` ("Approving payroll…") | POST `/runs/{id}/approve`, wrapped in step-up ("Approving a pay run freezes every figure in it.") | `payroll.approve` + step-up; draft → approved only: "This run is {current}; only a draft run can be approved." (`B/rules/runs.py:25-34`); non-empty: "Nobody is on the payroll this month: set a salary for at least one person."; every rate used confirmed: "Confirm these rates with the CA before approving: {list}."; approver may not hold an arrears or reimbursement adjustment on this run: "That request is yours, so someone else has to decide it." (`B/service.py:331-337`, `B/loading.py:417-424`); then writes one payslip per person, records loan recoveries, stores rate sources, settings and totals, queues a payslip document render per slip | dialog below; toast "{Month} approved" |
| Publish payslips | `payroll.publish` ("Publishing payslips…") | POST `/runs/{id}/publish` (**not** wrapped in step-up on the web) | `payroll.publish` + step-up; approved → published only; every payslip document rendered: "{n} payslip documents are still being prepared ({first five names}[ and others]). Publish once they are ready." | dialog below; toast "{Month} published" |

AdjustForm (`F/server/RunPanel.tsx:28-81`): fields Person (select of people on the run), Kind ("Arrears (added to earnings)", "Reimbursement (paid on top, untaxed)", "Deduction (taken from pay)"), "What it is for", "Amount in rupees" (mono). Client checks in order: "Choose the person." · "Say what it is for." · `moneyProblem` "The amount is an amount in rupees like 2500 or 2500.50." (regex `^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$`, `D/payroll.map.ts:157-159`). Buttons "Cancel" / "Add".

Approve dialog (server): title "Approve {Month} payroll?"; red banner title "After this the month is closed to edits", body "{n} people, ₹{net} net. The figures are frozen as payslips and cannot be changed. You will be asked to confirm it is you."; if bank blockers: "**{n}** person has / people have bank details that would bounce. Their payslips are still produced, but they are left out of the bank file."; note "Someone who is paid on this run cannot approve it alone. The server refuses an approval of your own pay."; buttons "Not yet" / "Approve".

Publish dialog (server): title "Publish {payslip_count} payslips?"; "Every person on the run can see their {Month} payslip from their own account, immediately." + "{documents_ready} of {payslip_count} payslip documents are ready. Publishing waits for all of them."; "Cancel" / "Publish".

Step-up (`W/shared/editors/StepUp.tsx`): on 401 `auth.step_up_required` a confirm dialog asks for password / authenticator / recovery code, then retries once; cancelling resolves false.

---

#### Tab: Register

Seed (`F/tabs/RegisterTab.tsx`): heading "The register — {n} people". `DataTable` (min width 960, sortable, 25 rows a page), row click → payslip, row label "Open {name}’s payslip".

| Column | Value |
| --- | --- |
| Name | avatar + name |
| Department | stage name of first department |
| LOP | unpaid leave days (`a.lop`), "—" when 0, warn tone |
| Gross | gross pay (incl. arrears and overtime), sub-line "−₹{lopAmt}" when LOP |
| PF · PT | employee PF, professional tax |
| ESI · TDS · Loans | "—" when 0 |
| Reimb. | "+₹claims" (approved/paid claims), "—" when 0 |
| Net pay | bold, ok colour |

Footer row "Total" with sums. emptyText: "Nobody has a salary on record, so there is no one to pay this month. Set a CTC on someone’s staff record and they appear in the register from the next run." Note below: "Every figure comes from the person’s CTC and this month’s attendance. Change either and the register moves — there is no separately stored salary to fall out of step."

Server (`F/server/RegisterPanel.tsx`, GET `/runs/{id}/register`): same table but columns Gross, PF, PT, ESI, TDS, **Other** (one-off deductions), Net pay — no Loans or Reimb. column. Department = all department names joined. Row → `/payslips/{staffId}?m={YYYY-MM}`. Same emptyText. Note: "Every figure was worked out by the server from {Month}’s salaries and attendance. The run is a draft, so they move as those change." / "…The run is approved, so they are frozen." Error "The register could not be read from the server" / "Reload to try again."; loading "Loading the register from the server."

#### Tab: Cost and statutory

Seed (`F/tabs/CostTab.tsx`), two cards side by side (stack ≤1080 px):

- **"What this costs the company"**: Gross earnings · Provident fund — employer · ESI — employer · Gratuity provisioned · **Total cost** = gross + employer PF + employer ESI + gratuity (`companyCost`, `D/payroll.ts:259`). Note "Net pay is what lands in accounts; this is what the month actually costs. The difference is the employer’s own contributions."
- **"Statutory to remit"**: rows with due text — "Provident fund — employee + employer" "EPFO, by the 15th"; "ESI — employee + employer" "ESIC, by the 15th"; "Professional tax" "{ptState}, monthly"; "TDS on salary" "by the 7th of next month". Buttons (ghost, small) per `STATUTORY_FILES` (`F/payrollFiles.ts:9-34`):
  | Button | File stem | Columns |
  | --- | --- | --- |
  | PF ECR | pf-ecr | UAN, Name, Gross wages, EPF wages, Employee share, Employer share |
  | ESI return | esi-return | ESIC number, Name, Days (26 − LOP, or 26 with no DOJ), Gross wages, Employee contribution |
  | PT challan | pt-challan | Name, State, Gross, Professional tax |
  | Form 24Q | form-24q | PAN, Name, Gross salary, Tax deducted |
  A file carrying UAN, ESIC number, PAN, Account or IFSC needs `people` as well as `pricing` (`exportRefusal`, `F/payrollFiles.ts:36-42`); such buttons are disabled with the note "{files} carry PAN, UAN or ESIC numbers, which are personal records: exporting them needs the “people” capability as well as “pricing”, and your role does not have it." Toast "{file} — {n} people". Assumption box title "These are the right figures in the right shape, not portal-ready files", body "Each downloads with the columns the corresponding portal asks for, from the same run the register came from. **The exact file layouts change, and each portal has its own validator** — have whoever files your returns run one through before you rely on it."

Server (`F/server/CostPanel.tsx`, GET `/runs/{id}/cost`):

- Cost lines from the server (`B/rules/views.py:117-126`): Gross earnings · Provident fund (employer, pension included) · EDLI charges · PF administration charges · ESI (employer) · Gratuity provision · Reimbursements; **Total cost**. Note "Net pay of ₹{net} is what lands in accounts. The rest is the employer’s own contributions, provisions and reimbursements."
- Remit rows (`B/queries.py:258-279`): "Provident fund: employee, employer, EDLI and administration" · "ESI: employee and employer" · "Professional tax" · "TDS on salary"; sub-line "due {date}" (= that day of the following month, from the rate's `due_day`: PF 15, ESI 15, PT 20/10 by state, TDS 7) or "no due date set".
- Buttons: "Bank file", "PF ECR", "ESI return" (disabled while draft, busy, or lacking `people.pay.view`), "Form 138 (quarter)" (any status). Each is step-up guarded with reasons "The bank file carries account numbers." / "The provident fund file carries UAN numbers." / "The ESI file carries insurance numbers." / "The tax return carries PAN numbers."
- Notes: draft → "Files are drawn from approved payslips. Approve the run first."; lacking cap → the `payrollRefusal` sentence for "A statutory file"; else "These carry PAN, UAN, ESIC and bank numbers, so each one asks you to confirm it is you and leaves a record of who drew it." Same Assumption box (without "from the same run…").
- Toasts: "{filename} — {row_count} rows[; {k} missing a number]"; Form 138: "{form}, {quarter} — {n} people[; {k} without a PAN]"; errors: server sentence, "The file could not be made.", "The return could not be made.". Server draft refusal: "The file is made once the run is approved." (`B/filing.py:19`).
- Server files (`B/filing.py`, `B/rules/files.py`): bank `salary-{YYYY-MM}.csv` — Sl No, Beneficiary Name, Account Number, IFSC, Amount, Mode "NEFT", Narration "Salary {Mon YYYY}", Value Date (salary credit day of next month, max 28, `dd/mm/yyyy`); skips no account/IFSC or net ≤ 0; CSV formula guard on leading `= + - @`. ECR `ecr-{YYYY-MM}.txt`. ESI `esi-{YYYY-MM}.csv` with the ESIC portal columns and a note that it must be saved as .xls. Form 138 quarter = FY quarter (Apr–Jun = 1); rows PAN, Name, Gross salary, Tax deducted + Total, from all non-draft runs in the quarter; file `form-138-fy{year}-{quarter}.csv`. Every export writes an export record with checksum.

#### Tab: Leavers

Seed (`F/PayrollPage.tsx:248-260`, `F/Leaver.tsx`): one card per person on the payroll with `leaving` set (any date — not filtered by month). Header: initials button (→ staff page), name, "{departments} · joined {doj|—} · last day {date|—}", chip "Full and final" (`r`). Lines (`D/settlement.ts:31-43`):

| Line | Formula |
| --- | --- |
| Salary to the last working day | `round(perDay × round(working × dayOfMonth / 30))`, perDay = structure gross / working days (latest month's attendance, default 26) |
| Leave encashment — {n} day(s) of paid leave | `round(PL left × basic / 26)` |
| Gratuity — … | 0 unless ≥ 5 years: `round(basic × 15 / 26 × floor(years))`; years = (now() − DOJ) / 365.25 days |
| Advance outstanding, recovered | −(sum of open loans' outstanding), shown only when non-zero |

Negative values show "−₹…" in warn tone. **Payable** = sum. Notes: no DOJ → red "**No joining date, so gratuity cannot be worked out.** It is not zero — it is unknown, which is worse."; < 5 yrs → "{x.x} years served. Gratuity becomes payable at five, so none is due — this is the rule, not a rounding."; else "{n} completed years at fifteen days of last-drawn basic, which is what the Act provides." Empty card: "Nobody is leaving this month. When someone is, their settlement is computed here from their joining date, leave balance and any advance outstanding — not worked out separately on a spreadsheet." No actions.

Server (`F/server/LeaversPanel.tsx`, GET `/payroll/settlements`; shown even with no run):

- Button "New settlement" (disabled while busy; pre-check `payroll.manage` "Settling a leaver…") opens dialog "Full and final settlement".
- Card per settlement: name; "Last day {date}[ · paid {date}]"; chip Preview `n` / Draft `r` / Approved `b` / Paid `v`; server lines with signed rupees; **Payable**; gratuity note "{y} year(s) {m} month(s) served[. {reason}]" (e.g. ". under 5 years of service"); if `salary_in_run`: "This month’s salary is already in a pay run, so it is not counted again here." Draft → "Approve" (step-up "Approving a settlement commits money to a person.") and "Discard" (ghost); Approved → "Mark paid" opens "Mark the settlement paid" (field "Paid on", date; "Choose the day it was paid."; buttons "Cancel" / "Mark paid"). Toasts "Settlement approved", "Draft discarded", "Settlement marked paid", or the server sentence.
- Empty: "No one has been settled yet. When someone is on notice or has left, their full and final is worked out here from their joining date, leave balance and anything owed, not on a spreadsheet." Error "Settlements could not be read from the server" / "Reload to try again."; loading "Loading settlements from the server."

New settlement dialog (`NewSettlement`, lines 58-136): Select "Who is leaving" (staff whose server status ≠ active), "Last working day" (date, defaults to their leaving date or today IST), checkbox "Fixed-term contract"; repeatable "Recovery {n}" + "Recovery {n} amount" and "Addition {n}" + amount ("Add recovery" / "Add addition"); live preview card (POST `/settlements/preview`, refetched as the input changes, stale 5 s) or "The server could not work this settlement out. {message}". Nobody leaving: "Nobody is on notice or has left. Mark someone as on notice under Company, Staff, and they appear here." and "Save draft" disabled. Client checks (`settlementProblem`, `D/payroll.map.ts:176-188`): "Choose who is leaving." · "Choose the last working day." · "A recovery needs a name." / "An addition needs a name." · "{A recovery|An addition} “{label}” is an amount in rupees like 2500 or 2500.50." · "… “{label}” must be more than nothing." Server (`B/service.py:377-472`, `B/settling.py`): one settlement per person "This person already has a settlement."; "Full and final is for someone who is on notice or has left."; "The last day is before the joining date."; discard only draft "Only a draft settlement can be discarded."; refused when "That month's pay run was approved without this person, so this settlement carries their salary and cannot be discarded."; approve only draft "This settlement is {status}; only a draft can be approved.", not your own "That request is yours, so someone else has to decide it.", recomputed and refused if changed "Pay, leave or loans changed since this settlement was drafted. Discard it and draft it again."; pay only approved "This settlement is {status}; only an approved one can be paid." (pay needs `payroll.approve` + step-up on the server; the web does not wrap it in step-up). Toast on save "Settlement saved as a draft".

---

#### Business rules and formulas

##### Seed payslip (`D/payroll.ts:91-187`, `D/structure.ts`)

Pay config `payCfgOf(month)` = the closed run's kept config, else today's company config (`D/payruns.ts:45`). Seed defaults (`W/data/hrms.ts:1010-1027`): basic 50% of monthly CTC, HRA 40% of basic, PF 12%, PF wage ceiling ₹15,000, PF on full basic off, ESI 0.75% while gross ≤ ₹21,000, PT Karnataka ₹200, gratuity 4.81% of basic, regime new, pay day 1, bank HDFC Bank.

1. Structure (`D/structure.ts:17-27`): m = CTC/12; basic = round(m × basicPct); HRA = round(basic × hraPct); pfWage = basic or min(basic, ceiling); employer PF = round(pfWage × 12%); gratuity = round(basic × 4.81%); special = max(0, round(m − employer PF − gratuity − basic − HRA)); structure gross = basic + HRA + special.
2. Attendance `ATT[month][id]` or default 30 days / 26 working; joiner's payable days pro-rated `round(working × (days − doj + 1) / days)`, 0 before the join month (`D/payroll.ts:39-51`).
3. unpaid = LOP + (working − payable); factor f = 1 − unpaid/working; basic, HRA, special each × f, rounded; lopAmt = round(gross/working × unpaid).
4. Employee PF = round(pfWage(prorated basic) × 12%); ESI = round(gross × 0.75%) if gross ≤ limit, employer ESI = round(gross × 3.25%) (hard-coded `ESI_EMPLOYER_PCT`); PT = flat `ptAmount` if gross > 0.
5. TDS = round(annual tax on structure gross × 12 / 12) — no year-to-date, no declarations (`D/payroll.ts:122`). Tax (`D/structure.ts:29-44`): new regime = slabs on (income − ₹75,000) with 0/5/10/15/20/25/30% at 4/8/12/16/20/24 lakh, rebate to ₹12 lakh; old = (income − ₹50,000 − declared), 0/5/20/30% at 2.5/5/10 lakh, rebate to ₹5 lakh; × 1.04 cess, rounded.
6. Overtime (`D/payroll.ts:25-37`): approved minutes in the month × (structure gross / working days / 8 per hour) × `otRate` from time rules; line "Overtime — {h}h {mm}m approved". Arrears line "Arrears — {what}".
7. Loans: recorded payments for the month plus, if not yet closed, min(EMI, outstanding) of each active loan due (`W/domain/loans/loans.ts:34-55`); line "Loan EMI" or "Advance recovery".
8. Gross pay = prorated gross + arrears + overtime; deductions = PF + ESI + PT + TDS + loans; net = gross − deductions + approved/paid claims.
9. Totals (`payTotals`) over `paidStaff` = active staff with a CTC (closed month: the kept roster).
10. Amounts are whole rupees, shown by `inr()` → "₹1,23,456" with `en-IN` grouping and a true minus (`W/domain/company/money.ts:4`). Months are labels "Jul 2026". FY Apr–Mar (`D/fiscalYear.ts`).

##### Server payslip (`B/rules/pay.py:197-386`, `B/rules/statutory.py`, `B/rules/tax.py`) — the authority

1. Structure: basic % is lifted to the Labour Code wage floor (seed rate `floor_bps 5000` = 50%) — warning `basic_lifted_to_wage_floor`; employer PF inside the CTC is the full PF employer total.
2. Days basis = calendar days (default) or a fixed number (default 26); `outside` = days before joining / after leaving. LOP = unpaid leave + absent days not covered by leave; half days on one date share one day (`lop_days`, lines 229-248). factor = max(0, 1 − outside/calendar − LOP/basis).
3. Overtime: base = gross or basic (setting); hourly = base / basis / (standard day minutes / 60, default 480); rate = max(attendance's rate, legal minimum 200%).
4. PF (`statutory.py:33-47`): EPF wage = basic or min(basic, ceiling); EPS 8.33% on the capped wage; employer EPF = employer total − EPS; EDLI 0.5% and admin 0.5%. Ceiling ₹15,000, then ₹25,000 from 17 Sep 2026 (seeded rates, migration 0037).
5. ESI: coverage decided once per contribution period (Apr–Sep, Oct–Mar) from structure gross ≤ ₹21,000; employee 0.75%, employer 3.25%, rounded **up**; overtime excluded unless the rate says so.
6. PT: state slabs, separate February amount (Karnataka and Telangana seeded).
7. TDS: projected = earlier months' taxable gross + this month + structure gross × (months left − 1) + perquisite × months left; taxable = projected − standard deduction (− declarations, old regime only); slab tax, rebate with marginal relief (new), + 4% cess; monthly = (annual − already deducted) / months left, floor 0. A leaver's month counts as the last.
8. Net = gross − (PF + ESI + PT + TDS + other) + reimbursements. Money is `numeric(14,2)` decimal strings on the wire, parsed by `num()` and shown with two decimals.

##### Settlement (`B/rules/settlement.py`)

- Salary to the last day computed as a payslip without one-off deductions; zero (and labelled "(paid in the pay run)") when that month's approved run already paid it.
- Encashment = basic / encashment divisor (26) × encashable days, only when "encash leave" is on.
- Gratuity: service counted to last day + 1; eligible at 5 years (1 year fixed term); a part year over 6 months rounds up; amount = basic × 15 / 26 × counted years, capped at ₹20 lakh.
- Lines: salary, deductions on it (negative), encashment, gratuity, each recovery (negative, including every open loan balance), each addition.

#### Front end vs backend differences

| Topic | Seed (web) | Server (authoritative) |
| --- | --- | --- |
| Lock step | Locked state exists | none; draft is live until approval |
| Approval proof | type your own name | step-up (password / authenticator / recovery code) |
| Own pay | no check | refused only if the approver has an arrears or reimbursement adjustment on the run (`B/loading.py:417-424`); the web dialog says any "approval of your own pay" is refused — wider than the code |
| Unconfirmed CA rates | n/a | approval refused until rates are confirmed by someone other than their last editor ("You were the last to edit this rate, so someone else has to confirm it.") |
| Publish | instant | waits for every payslip document |
| Bank file | only once Paid, from The run tab | Cost tab, from Approved |
| Statutory files | PF ECR, ESI return, PT challan, Form 24Q (per month CSV) | Bank, ECR, ESI per run; Form 138 per FY quarter; no PT challan |
| TDS | flat annualised | year-to-date projection |
| PT | flat ₹200 | slabs + February |
| ESI | per month by gross | per contribution period, rounded up |
| PF | no EPS/EDLI/admin split; employer PF not prorated | split, prorated |
| Overtime | /8 h, `otRate` | standard day minutes, minimum 200% |
| Gratuity | from now(), floor years, no cap | to last day + 1, > 6 months rounds up, ₹20 lakh cap, fixed-term 1 year |
| Leavers | filter ignores the month; computed only | saved draft → approved → paid |
| Adjustments | none (seed claims and arrears only) | arrears, reimbursement, deduction |

Known open items (owner / CA): rest-day work paid as both comp-off and 2× overtime (open-decisions 10); settlement PF, ESI, PT and TDS reach no ECR, ESIC file or Form 138 (11, `B/filing.py`); the five slab questions, each seeded rate, gratuity at 4 years 240 days, the EPS ceiling (12, `backend/decisions/payroll-deductions.md` — owner's table ₹200/₹150/₹0 PT and the ₹20–22k gap are unanswered); confirm P8, P10, P12, P19, M7 (13). Business-logic review §6 still lists: no surcharge, no-PAN rate, previous-employer income or opening YTD; overtime divides by calendar days (31 not 26) by default; EPS uses the EPF ceiling with no opt-out; pay can exceed CTC with no warning; no attendance lock and no payslip correction (payslips insert only while draft). Fixed on 30 Oct: full and final approvable after earlier payslips, gratuity counts the last day, encashment rounds once, earlier loan perquisite counts in TDS.

### 2.4 Payslips (/payslips, /payslips/$personId, /mypay)

One payslip record, three views. The company view (`/payslips`) is for whoever runs payroll. The personal view (`/mypay`) narrows to the caller. Both open the same payslip document at `/payslips/$personId?m=`. Each screen has a **seed** variant (bundled data, `src/data/hrms.ts`, pinned clock) and a **server** variant (FastAPI `/api/payroll/*` and `/api/payslips/*`). `ServerScreen` picks between them (`web/src/shared/ui/ServerScreen.tsx:17-40`). The server variant is used while `usePayrollBook().server` is true, which happens once `/auth/me` answers and the account holds `payroll.view` or `payslips.own` (`web/src/domain/payroll/usePayrollServer.ts:48-71`).

Money is INR throughout. Seed figures use `inr()` (whole rupees, `en-IN` grouping such as ₹1,23,456, true minus `−`) or `inr2()` (2 decimals), both in `web/src/domain/company/money.ts:4-11`. Server figures are decimal strings shown by `rupees()` = `inr2(num(v))` (`web/src/domain/payroll/payroll.map.ts:7-12`), so the server views always show paise (₹45,000.00) and the seed list views do not.

Pay months: the seed uses labels `"Mar 2026" … "Jul 2026"` (`PAYMONTHS`, `web/src/data/hrms.ts:1029`). The server uses `YYYY-MM` keys, printed by `monthName()` as `Jul 2026` (`payroll.map.ts:21-25`). The seed run states are Mar–May `paid`+published, Jun `approved` (not published) and Jul `draft` (`hrms.ts:1033-1039`).

#### Shared data model: the payslip

| Element | Seed: meaning / calculation (cite) | Server field |
| --- | --- | --- |
| Structure | `structureOf()` from CTC: monthly = CTC/12; basic = monthly×`basicPct`% (50); HRA = basic×`hraPctOfBasic`% (40); PF wage = basic, or min(basic, `pfWageCeiling` 15,000) unless `pfOnFullBasic`; employer EPF = PF wage×12%; gratuity = basic×4.81%; special = max(0, monthly − epfEr − grat − basic − hra). Each step is rounded (`web/src/domain/payroll/structure.ts:17-27`, config `hrms.ts:1010-1027`) | `structure` (free bag; `basic_bps`, `lifted_to_wage_floor`) |
| Attendance | `ATT[month][personId]`. When missing: days 30, working 26, lop 0, paid leave 0, payable prorated from the date of joining (`payroll.ts:97-106`, `payableDays` `payroll.ts:39-51`) | `days`: calendar, basis, present, paid_leave, unpaid_leave, absent, lop, paid (`payroll.map.ts:71-83`) |
| Per-day rate | structure gross ÷ working days (`payroll.ts:107`) | — |
| Unpaid days | lop + (working − payable) (`payroll.ts:108`) | `days.lop` |
| LOP amount | round(perDay × unpaid) (`payroll.ts:109`) | folded into earnings |
| Earnings | Basic, HRA and Special, each × (1 − unpaid/working) and rounded. Then "Overtime — Xh MMm approved" (approved overtime minutes in the month × gross/working/8 × `otRate`, `payroll.ts:22-37`). Then "Arrears — {what}" (`payroll.ts:140-147`) | `earnings[]` {code,label,amount} |
| Gross | basic+hra+special + arrears + OT (`payroll.ts:157`) | `gross` |
| Deductions | "Provident fund (employee)" = round(PF wage×12%), where the PF wage uses the reduced basic. "Professional tax — {state}" = ₹200 if gross>0. "ESI (employee)" = 0.75% of gross if gross ≤ 21,000. "Income tax (TDS)" = round(taxUnder(regime, structure gross×12)/12). "Loan EMI" / "Advance recovery" per loan (`payroll.ts:117-155`) | `deductions[]` |
| Tax | New regime: (annual − ₹75,000 std) over slabs 0/5/10/15/20/25/30% at 4/8/12/16/20/24 lakh. Zero if taxable ≤ ₹12,00,000. +4% cess (`structure.ts:29-44`, `hrms.ts:1049,1466-1474`). Tax uses the **full** structure gross, not the LOP-reduced gross | `statutory.tds` {monthly, regime, section, annual_tax, taxable_income, already_deducted, months_left} |
| Loan recovery | Payments recorded in the month, plus (if the run is not closed) min(EMI, outstanding) for each active loan due that month (`web/src/domain/loans/loans.ts:34-55`) | a deduction line |
| Reimbursements | `CLAIMS` for the month not rejected or pending (`payroll.ts:53-54,171`). Not taxed, sits outside earnings | `reimbursements[]`, `reimbursed` |
| Employer | "Provident fund (employer)", "ESI (employer)" at 3.25% when ESI applies, "Gratuity provision" (`payroll.ts:14,172-176`) | `employer[]` |
| Net | gross − deductions + claims (`payroll.ts:185`) | `net`, `net_in_words` |
| Year to date | Sum over pay months up to this one in the same Indian FY (Apr–Mar): gross, ded, net, tds, months (`payroll.ts:189-204`). FY label is `FY 2026-27` (`fiscalYear.ts:3-14`) | `year_to_date` from stored payslip rows from `YYYY-04` to this month (`backend/src/titlecrm/modules/payroll/presenting.py:159-168`) |
| Amount in words | Indian system (Crore/Lakh/Thousand), "… Only", "Zero", "Minus …" (`web/src/domain/payroll/amountInWords.ts:1-32`) | `rules/words.py:43-55`, same wording |
| Frozen month | A closed run (`approved`/`paid`) keeps its cfg, roster, OT, loans and payments (`payruns.ts:31-37,67-75`). `payslipOf` reads `kept` (`payroll.ts:92-95`) — "A payslip is not recomputed when it is opened" | Payslip rows are inserted at approval (`service.py`). A draft run is computed live (`live: true`) |
| Warnings | none | `warnings[]`: codes `basic_lifted_to_wage_floor`, `missing_punches`, `no_salary_set`, `negative_net` (`backend/.../payroll/rules/pay.py:~340-347`) |

#### Who sees what

| View | Seed rule | Server rule |
| --- | --- | --- |
| Nav "Payslips" (HRMS group, glyph ▤) | needs `pricing` (`web/src/data/org.ts:108`, `web/src/shared/lib/navMenu.ts:35`) | derived `pricing` (only from the server key `pricing`, web/CLAUDE.md table) |
| `/payslips` screen | `RequireCap cap="pricing"` (`PayslipsPage.tsx:120`) | `ServerScreen needs={['payroll.view']}` (`PayslipsPage.tsx:114-118`). Backend `payroll.view` is granted to admin only by default (`backend/migrations/versions/0037_payroll.py:24`) |
| Nav "My payslips" (Production group, glyph ₹) | shown only to those **without** `pricing` (`web/src/domain/auth/permissions.ts:88`). Also in the phone BottomNav (<820 px, no `all`): My work, Orders, Leave, My payslips, More (`web/src/app/BottomNav.tsx:7`) | same nav rule; screen needs `payslips.own` (`MyPayslipsPage.tsx:160`). Granted to admin, lead and staff (`0037_payroll.py:30`) |
| `/payslips/$personId` | no route guard. A person who is not the caller needs `pricing`; you may always open your own (`PayslipDetailPage.tsx:64,86`) | `needs={[]}`. "own" when `personId === 'me'` or the account lacks `payroll.view` (`ServerPayslipDetail.tsx:46`). Team path → `GET /api/payroll/runs/{run}/payslips/{staff}` needs `payroll.view` and returns **draft (live) and approved** payslips (`backend/.../payroll/queries.py:283-296`). Own path → `GET /api/payslips/{id}` needs `payslips.own`, the caller's own staff record and a **published** run, otherwise 404 "There is no such payslip." (`queries.py:323-332`) |

Decision 16, settled by 37 (`backend/decisions/decisions-2026-11-07.md`): support staff viewing a company's account no longer read payslips or the register on the backend; approve and publish stay blocked.

---

#### Screen: Payslips — company view (`/payslips`)

- **Route & params:** `/payslips?tab=&m=&p=` (`web/src/app/router.tsx:106-115`).
  - `tab` ∈ `This month` | `One person`; anything else falls back to This month.
  - `m`: seed is a `PAYMONTHS` label and defaults to the latest published month (`payslips.ts:5-7`); in the seed that is May 2026. Server is a `YYYY-MM` of a published run and defaults to the newest published.
  - `p`: person id; defaults to the first paid person (seed) or the first person in the newest published run (server).
  - Changing tab, month or person replaces the history entry (`replace: true`) and merges into the existing search.
- **Who:** see the table above. **Entry points:** HRMS nav "Payslips"; Payroll's "The run" pages link back.
- **Job:** answer "what was I paid / send me my payslips" for anyone without asking them to forward it. Download one payslip or the month's register.

##### Page head
- Title "Payslips".
- Subtitle, seed (`PayslipsPage.tsx:69-78`):
  - This month: `{month} · {N} published`, or `{month} · payroll is {draft|locked|approved|paid}` (lower-case run state label).
  - One person: `{name} · {n} published payslip(s) this year`. *n counts every published month, not FY-filtered.*
- Subtitle, server (`ServerPayslips.tsx:244`):
  - This month: `{Mon YYYY} · {status label lower}` (the status of the newest published run). With nothing published: `Nothing has been published yet`.
  - One person: `{name|Nobody} · {n} published payslip(s)`.
- Actions:
  - "The run" (ghost) → `/payroll`.
  - Seed only: "Export all" (ghost), shown only on This month when the month is published → register CSV (below).

##### States before the tabs
- **Seed, nobody paid** (`PayslipsPage.tsx:52-67`). Subtitle "Nobody is on the payroll yet." Card text: "No active person has a salary on record, so there is nothing to pay and no payslip to produce. Set a CTC on someone’s record and they appear here from the next run." Button "Open the roster" → `/company`.
- **Seed, refused** (`RequireCap`, `web/src/shared/ui/RequireCap.tsx`). Title "You do not have access to this". Subtitle "Signed in as {name} — {role}." Body: "This screen needs the “pricing” capability. Ask a company admin to change your role if you should be able to see it." Button "Back to where you were" → `/dash` (with `all`) or `/mywork`.
- **Server, loading** ("Loading payslips from the server.") or **refused** ("Payslips needs “payroll.view” on your account, and the server has not given it. Ask a company admin to change your role if you should be able to see it.") (`ServerScreen.tsx:22-39`).
- **Server, runs unread:** danger banner "Pay runs could not be read from the server" / "Reload to try again." (`ServerPayslips.tsx:228-237`).
- Wrapped in `ErrorBoundary what="Payslips"`.

##### Tab: This month
Layout, top to bottom (seed `tabs/ThisMonthTab.tsx`, server `ServerPayslips.tsx:50-159`):

1. **Month filter bar** (`fbar`, group "Month").
   - Seed: one Pill per pay month, each with a chip "Published" (kind v) or "Not out" (kind n).
   - Server: pills for **published runs only**, newest first, each chipped "Published".
2. **Unpublished month (seed)** (`ThisMonthTab.tsx:109-119`): card "{month} is **{state}**. Payslips are produced when the run is published — until then there is nothing to show, and showing a draft to anyone would be worse than showing nothing." Button "Open the run" → `/payroll`.
   **Nothing published (server):** "No payslips are out yet. They are produced when a run is published, and showing a draft to anyone would be worse than showing nothing." plus "Open the run". While the run detail loads: "Loading {Mon YYYY} from the server."
3. **KPI row** (4; at ≤560 px it is a 2×2 grid, `design.css:641-642`):

| KPI | Value | Detail | Click (hint) |
| --- | --- | --- | --- |
| Payslips out | count of payslips | "visible to each person" | seed: resets to Everyone, clears the search and focuses the list ("Show everyone, filters cleared"); server: not clickable |
| Total net | Σ net, green, h1 size | "as credited" | opens the **What was credited** dialog ("Gross less deductions") |
| With a deduction for unpaid days | count where unpaid > 0 (server: `lop_days` > 0); warn tone when >0, else ok | "the ones people query" | filters to LOP and focuses the list (server: only filters) ("Filter the list to just these") |
| Seed: Approved by | first name of `run.by` or "—"; detail `fmtUsDate(run.at)` (seed `at` is a month label like "May 2026", printed as is) | | → `/payroll` ("Open the run it was approved on") |
| Server: Published | `published_at` as an India date in the company format, or "—" | "open the run" | → `/payroll` |

4. **Filter bar** (group "Which payslips").
   - Pills "Everyone" and "With a deduction — {n}".
   - Search input (type search), placeholder "Find a person or department", accessible name "Find a payslip". It matches name or department, case-insensitive (`payslips.ts:9-16`).
5. **DataTable** (noun "payslips", min width 860 px, so it scrolls in its own box on a phone). Columns:
   - Name: avatar + name.
   - Department: first department, through `stageName()` (seed) or the server's text.
   - Gross: mono, with sub-line "{n} unpaid" when there are unpaid days.
   - Deductions: mono, warn.
   - Net: mono, ok, weight 650.
   - Unlabelled action column: "Download" (ghost, small; aria "Download {name}’s {month} payslip").
   - Row click → `/payslips/{id}?m={month}`; row label "Open {name}’s payslip for {month}". 25 rows a page, sortable.
   - emptyText: on LOP with no query, "Nobody lost pay for unpaid days in {month}. Choose Everyone to see every payslip."; otherwise "Nobody matches that. Check the spelling, or choose Everyone and clear the search."
6. **Footnote:** "Each person sees only their own, under My payslips. This list exists so whoever runs payroll can answer a question without asking them to forward it."

**Dialog: What was credited — {month}** (seed `ThisMonthTab.tsx:51-94`; server `ServerPayslips.tsx:66-88`):
- Row "Gross earnings" / "before anything is taken off" (seed detail) / Σ gross.
- Row "Less deductions" / "PF, PT, ESI and tax" (seed detail) / `−` Σ deductions, red.
- Divider, then "**Credited to {N} accounts**" with Σ net in green.
- Note, seed: "The same figures the payroll register was approved on. A payslip is not recomputed when it is opened." Server: "The figures the run was approved on. A payslip is not recomputed when it is opened."
- Footer, seed: "The run" (ghost, closes and goes to `/payroll`) and "Close". Server: "Close" only.

##### Tab: One person
Seed `tabs/OnePersonTab.tsx`, server `ServerPayslips.tsx:161-212`.

1. **Field "Whose payslips"** (max-width 340): Combobox (`id pspSel`).
   - Seed options: "{name} — {first department}", over `paidStaff()`, which is active and has a CTC.
   - Server options: names from the **newest published run only**.
2. **Nothing published:** card. Seed: "No month has been published yet, so there is nothing to send." Server: "No month has been published for this person yet, so there is nothing to send."
3. **KPIs:**
   - "Gross so far" (Σ, detail "across {n} months").
   - "Deducted" (warn; detail "including {Σ tds} tax").
   - "Taken home" (ok; "as credited").
   - The first three open the latest payslip ("The latest payslip").
   - "Unpaid days" (Σ; warn when >0; "the reason a month looks light"). Seed only: clickable ("Which months, and why") and opens the Unpaid dialog.
4. **DataTable** (min 760):
   - Columns Month, Gross, Deductions, Net (ok), Unpaid ("—" when 0), and Download (aria "Download the {month} payslip").
   - Row → that month's payslip ("Open the {month} payslip").
   - **Foot row:** "Total of these months" | Σ gross | Σ ded | Σ net.
   - emptyText, seed: "No month has been published yet, so there is nothing to send. Payslips appear here once a payroll run is published."; server: "No month has been published yet, so there is nothing to send."
   - Seed lists oldest first, sorted by the month index. Server lists newest first.
5. **Seed footnote:** "This is the view for the question people actually ask — *send me my last three payslips*. It used to mean switching month by month and downloading one at a time."

**Dialog (seed): {name} — months with an unpaid day** (`OnePersonTab.tsx:48-79`):
- One row per month with ⚑, "{n} unpaid of {working} working days", and `−₹LOP` in red.
- Or "No month has an unpaid day — every payslip is a full month."
- Note: "An unpaid day is the commonest reason someone queries a payslip. Having the month named makes that a thirty-second conversation."

##### Actions (company view)
| Control | Effect | Rule / text |
| --- | --- | --- |
| Download (row), seed | CSV `payslip-{Name-With-Dashes}-{Mon-YYYY}-{YYYY-MM-DD}.csv` (date from `now()`) (`payrollCsv.ts:57-58`, `csv.ts:25`) | toast = the file name |
| Download (row), server | `GET /payroll/runs/{run}/payslips/{staff}`, then CSV `payslip-{Name}-{YYYY-MM}.csv`, BOM, and a formula-injection guard that prefixes `'` (`server/downloads.ts`) | toast = the file name, or the error message, or "The payslip could not be read."; a network failure gives "The server could not be reached. Try again." (`usePayrollServer.ts:107`) |
| Export all (seed) | register CSV `payroll-register-{Mon-YYYY}-{date}.csv`: Name, Department, Unpaid days, Gross, PF, PT, ESI, TDS, Net pay (`payrollCsv.ts:7-22,60`) | toast "{file} — {n} people" (`usePayslipDownloads.ts:32-35`). There is no server equivalent on this screen; the register CSV lives on Payroll |

---

#### Screen: Payslip document (`/payslips/$personId?m=`)

- **Route:** `/payslips/$personId?m=` (`router.tsx:116-122`).
  - Seed `m` must be a `PAYMONTHS` label, else `LATEST_PAY_MONTH` (= **Jul 2026, the draft month**) (`PayslipDetailPage.tsx:63`, `payruns.ts:47`).
  - Server `personId` is a staff uuid or the literal `me`.
  - Server team view, `m` missing or not matched: the first run in book order, then the first published run (`ServerPayslipDetail.tsx:48`).
  - Server own view, `m` missing or not matched: **silently the newest own payslip** (`:49`).
- **Entry points:** rows in both tabs above; My payslips (rows, KPIs, "Open {month}"); Payroll run/register rows (`features/hrms/payroll/PayrollPage.tsx:75-76`, `payroll/server/RegisterPanel.tsx:37`); "Open mine instead".
- **Job:** the payslip itself, readable, printable and downloadable, with each figure explained.

##### Gate states (seed, `PayslipDetailPage.tsx:66-127`)
- **Unknown person:** title "No such person"; crumb "Payslips" (with pricing) or "My payslips"; body "Nobody on the roster has that reference."
- **Someone else's, no pricing:** crumb "My work"; title "Not yours to open"; subtitle "{me} can only see their own payslips."; body "Seeing another person’s pay needs the “See pricing and invoices” permission, which your role does not have."; button "Open mine instead" → own payslip for the same month.
- **Own month not published:** crumb "My payslips"; title "{month} is not out yet"; body "{month} payroll is **{state}**. Payslips appear here the moment it is published — nothing is hidden from you, it simply is not final."
- *A pricing holder opening **someone else's** draft or approved month gets the full live payslip with no "draft" marker* (the check is `mine && !run.published` only).

##### Gate states (server, `ServerPayslipDetail.tsx:55-74`)
- **Error:** danger banner "This payslip could not be read from the server" with the server's message, or "Reload to try again." A 404 own path reads "There is no such payslip."; a 404 team path reads "That person is not in this run." (`queries.py:290,329`).
- **No data:** title "No payslip yet" + "Nothing has been published for this month, so there is no payslip to show." (no run/own slip), or title "Payslip" + "Loading the payslip from the server."
- **Live (draft run):** banner (kind r, ◷) "This run is not approved yet" / "These figures are live and change until the run is approved. No one else can see this payslip yet."
- **Warnings:** banner (kind d, ⚑) "Worth a look" followed by `warnings.join(' ')`. *These are the raw codes, e.g. `missing_punches negative_net`; the web has no wording for them.*

##### Layout, top to bottom (the document)
1. **PageHead.**
   - Crumb: "My payslips" (own) or "Payroll" (someone else's).
   - Title "Payslip"; subtitle "{name} · {month}", plus " · live figures" on the server when live.
   - Actions: "Print or save as PDF" (`window.print()`) and "Download CSV" (ghost).
2. **Card** (max width 235 units), with a header row separated by a 2 px ink rule:
   - Left: the company name (h3, bold), and below it "Payslip for {month}" plus seed " · approved {run.at}".
   - Right: "Net pay" and the net in whole rupees, display size, mono, on seed; `rupees()` with paise on server.
3. **Facts grid** (read-only fields):
   - Seed (`:133-142`): Name, Employee ID (`person.id` upper-cased), Department (all, comma-joined, or "—"), Role, Days in month, Working days, Paid leave, Unpaid days.
   - Server (`payroll.map.ts:71-83`): Name, Employee ID (`employee_code` or "—"), Department, Days in month, Days the pay is worked on, Days present, Paid leave, Unpaid leave, Absent, Unpaid days, Days paid. There is no Role on the server.
4. **Two columns** (`.two`, single column ≤1080 px):
   - **Earnings** (label): one line per earning, `inr2`.
     - Seed, with LOP: a warn line "Reduced for {n} unpaid day(s) at ₹{perDay} a day" / `−₹{lopAmt}`.
     - Server: the note "Reduced for {n} unpaid day(s)."
     - Then the total "Gross earnings".
   - **Deductions**: lines in warn, then the total "Total deductions" in warn.
5. **Reimbursed on top of salary** (tinted card, only when there are any): lines in ok, then "Paid back at cost and not taxed, which is why it sits outside earnings rather than inside them."
6. **Net band** (ok tint, ✓):
   - Bold "Net pay ₹x.xx".
   - Seed sub-line: "Rupees {words} · credited to the account on file on the {payDay}{st|th}" (`:235-236`). *Only 1 gets "st"; 2 gives "2th".*
   - Server sub-line: `net_in_words` (no "Rupees" prefix, no pay day).
7. **Two tinted cards:**
   - **Paid by the company on top of your salary**: employer lines.
     - Seed note: "These do not come out of your pay. They are part of your cost to company, which is why the CTC on your letter is higher than twelve times the gross above."
     - Server note: "These do not come out of your pay. They are part of your cost to company."
   - **Year to date — {FY 2026-27}** (seed) or **Year to date — {n} month(s)** (server): Gross earnings, Deductions (warn), Tax deducted (warn), then the total "Net received" (ok).
8. **"How these figures were arrived at"** (bulleted "why" rows):
   - Seed (`:265-299`):
     - "Basic is {basicPct}% of your monthly cost to company" — "Set by the labour codes, which require basic to be at least half. Everything statutory is calculated from it."
     - "Provident fund is {pfPct}% of basic, capped at a ₹15,000 wage" (or "of basic") — "Deducted from you, and matched by the company at ₹{epfEr}."
     - "ESI at 0.75% applies because gross is under ₹21,000" or "ESI does not apply — gross is above ₹21,000" — "The threshold is statutory, not a company choice."
     - Per loan: "₹{amt} recovered against your {loan|advance}" — "₹{paid} of ₹{amt} repaid so far. {ceil((amt−paid)/emi)} instalment(s) left."
     - Arrears: "Arrears of ₹x for an earlier month" — "Taxed in the month it is paid, which is this one."
     - "Tax is this year’s estimate, spread evenly" — "Computed on the new regime with the standard deduction, then divided by twelve. It moves if your declarations change."
   - Server (`whyFigures`, `payroll.map.ts:90-118`):
     - "Basic is {bps/100}% of your monthly cost to company" — "It was raised to half the pay, which the Labour Codes require as a floor." or "Set in the company’s pay structure. Everything statutory is worked out from it."
     - "Provident fund is ₹{employee} on a wage of ₹{epf_wage}" — "The company adds ₹{employer_total}, of which ₹{eps} goes to the pension scheme."
     - "ESI of ₹x applies" — "Wages of ₹x are under the statutory limit for this contribution period." or "ESI does not apply" — "Wages are above the statutory limit for this contribution period."
     - "Professional tax of ₹x for {state}" — "A state levy, taken once a month."
     - "Income tax of ₹{monthly} under the {regime} regime, section {section}" — "An annual tax of ₹{annual} on ₹{taxable} taxable, less ₹{already} already deducted, spread over {n} months left."
9. **Assumption box:**
   - Seed, "Tax here is illustrative": "The slabs are the new-regime rates and the arithmetic is right, but a real payroll takes account of declarations, other income and prior employment. **Confirm the numbers with whoever files your returns before anyone is paid on them.**"
   - Server, "Tax here follows the rates on file": "The server works tax out from the rate tables your company has confirmed. **Confirm …**"
10. **Footer note:** "Computer-generated. No signature is required."
11. Server, team view only: a ghost "Back to payslips" → `/payslips` (below the card).

**Print** (`web/src/styles/index.css:1703-1747`): forces light tokens, no shadows, white tints. It hides the sidebar, top bar, skip link and the page-head actions (`.hd .r`). BottomNav is `print:hidden`. Cards avoid page breaks. There is no server-rendered PDF yet. The backend writes a structured document per payslip after approval (`payroll_documents`, `pdf_state="deferred"`, `backend/.../payroll/jobs.py:14-33`), and the web uses only the `has_document` flag.

**Phone:** the `.two` blocks stack at ≤1080 px. The facts grid goes to one column at ≤560 px (`.frm`). The head actions wrap full-width.

##### Actions
| Control | Effect | Text |
| --- | --- | --- |
| Print or save as PDF | browser print | — |
| Download CSV, seed | `payslipRows()`: Payslip/company/month; Employee, Employee ID, Department, Working days, Paid leave, Unpaid days; Earnings…; Gross; Deductions…; Total; Net pay; In words; Employer contributions…; YTD gross/deductions/net (`payrollCsv.ts:24-55`). *Leaves out reimbursements* | toast = file name |
| Download CSV, server | `payslipCsv()` adds the day facts and a "Reimbursed" block (`payroll.map.ts:121-148`) | toast = file name |
| Open mine instead | own payslip, same month | — |

---

#### Screen: My payslips (`/mypay`)

- **Route:** `/mypay`, no params (`router.tsx:72`).
- **Who:** anyone. The nav item is shown only to people **without** `pricing`. On the server the screen needs `payslips.own`; refused text: "My payslips needs “payslips.own” on your account, …".
- **Entry points:** Production nav "My payslips" and the phone BottomNav; the crumb from a payslip.
- **Job:** a staff member sees, opens and downloads only their own published payslips and their loan balance.

##### Layout, top to bottom (seed `MyPayslipsPage.tsx:22-156`, server `server/ServerMyPayslips.tsx`)
1. **PageHead** "My payslips".
   - Subtitle "{name} · {n} published".
   - Action "Open {newest month}" (primary) → the newest payslip.
2. **KPIs:**

| KPI | Value | Detail | Click |
| --- | --- | --- | --- |
| Last net pay | net of the newest, ok | month | opens it ("Open that payslip") |
| Gross that month | gross | "before deductions" | opens it |
| Deducted this year | YTD deductions, warn | "of which ₹{tds} tax" | — |
| Received this year | YTD net | seed "{n} month(s) of FY 2026-27" (click "Month by month" focuses the list); server "{n} month(s) so far" (not clickable) | |

   The server's YTD KPIs appear only after the newest payslip has loaded (`GET /payslips/{id}`).
3. **LoanCard** "My loan(s)" (`LoanCard.tsx`), only for active or paused loans. Per loan:
   - Kind label and amount.
   - A progress bar of paid against amount.
   - "Recovered ₹x" and "Balance ₹x".
   - Status: "Paused", or "Next EMI ₹x · {Mon YYYY}" (the first `due` row of `scheduleFor`, `loans.ts:115-132`), or "Nothing due next run".
   - Button "View schedule" → `/loans/{id}?tab=Schedule`.
4. **Section "Every payslip"** (`id mpList`), then the DataTable (min 760):
   - Columns Month (seed sub-line "{n} unpaid day(s)"), Gross, Deductions (warn), Net pay (ok), Download.
   - Newest first. Row → the payslip; the server uses `personId = me`.
   - emptyText: "Nothing published yet. A payslip appears here once payroll for its month is approved and released."
5. **Seed footnote** when some months are pending: "{Jun 2026, Jul 2026} are not published yet. They will appear here once payroll is approved and released — you are not missing anything." (singular "is" / "It").

##### States
- **Seed, no CTC:** "There is no salary on your record yet, so no payslip has been produced. Whoever runs payroll can set it."
- **Server, unread:** banner "Your payslips could not be read from the server" / "Reload to try again."
- **Server, none published:** "Nothing is published yet. A payslip appears here once payroll for its month is approved and released, so you are not missing anything."
- **Server, no staff record for the account:** the backend returns `[]` (`queries.py:299-303`), so the screen shows the same empty state.
- **Download (server):** `GET /payslips/{id}` → CSV; toast = the file name or the error.

---

#### Business rules (payslips)

| Rule | Where |
| --- | --- |
| A payslip exists for a person only once the run is **published**. Before that the company list shows nothing and the person sees "not out yet". | seed `ThisMonthTab.tsx:109`, `PayslipDetailPage.tsx:115`; server `queries.py:307,330` |
| Closed months are frozen: approval keeps the settings, roster, overtime, loans and payments | `web/src/domain/payroll/payruns.ts:55-79`; web/CLAUDE.md §6 "A closed pay run" |
| Reading another person's pay needs `pricing` (seed) or `payroll.view` (server) | `PayslipDetailPage.tsx:86`; `queries.py:284` |
| The person view reads only the caller's own staff record (by account) | `queries.py:299-332` |
| Run lifecycle, seed: draft → locked ("Lock attendance") → approved ("Approve payroll") → paid ("Publish payslips"); `published` is set on `paid` | `payroll.ts:264-271`, `payruns.ts:62` |
| Run lifecycle, server: draft → approved → published. Publish needs `payroll.publish` and step-up, and is refused while documents are pending: "{n} payslip documents are still being prepared ({names}). Publish once they are ready." | `backend/.../payroll/service.py:358-374`, `rules/runs.py:73-83` |
| Payslips cannot be corrected after approval (rows insert only while draft) | `docs/business-logic-review.md` §6 |
| Run state labels and notes. Seed: Draft "Nothing is committed. Figures move as attendance changes."; Locked; Approved "Signed off. Payslips can be published and the bank file drawn."; Paid "Payslips published and the bank file generated." Server: Draft, Approved, Published | `hrms.ts:1544-1549`, `payroll.map.ts:39-43` |

#### Links out
- `/payroll` (The run, Open the run, the Approved by / Published KPIs, the crumb).
- `/company` (Open the roster).
- `/mywork` (crumb on refusal).
- `/loans/$loanId?tab=Schedule` (LoanCard).
- `/dash` or `/mywork` (RequireCap back).

### 2.5 Loans (/loans, /loans/new, /loans/$loanId)

Money is INR (`inr()` whole rupees on seed, `inr2()` two decimals on server, `web/src/domain/company/money.ts:4-5`, Indian digit grouping, true minus). Every route is wrapped by `ServerScreen` (`web/src/shared/ui/ServerScreen.tsx`): a seed session sees the seed screen; a server account without `loans.request` sees the refusal card; with it, a "Loading loans & advances from the server." note until the book answers, then the server screen (`web/src/domain/auth/screenChoice.ts:3-8`).

Refusal card copy (all three routes, `ServerScreen.tsx:35`): "{Title} needs “loans.request” on your account, and the server has not given it. Ask a company admin to change your role if you should be able to see it."

#### Domain model — loan

See §1.7 for the diagram.

#### Who can see it

| Need | Seed | Server |
| --- | --- | --- |
| Reach `/loans` | Everyone (no `NAVPERM` entry, `web/src/data/org.ts:91-113`); sidebar HRMS › "Loans & advances" (`web/src/shared/lib/navMenu.ts:38`) | `loans.request` |
| See everybody's loans | `pricing` (`LoansPage.tsx:52-56`); otherwise only own | `loans.view` or `loans.approve` (`backend/.../loans/queries.py:84-96`); otherwise only own, and asking for another's is refused "You can see only your own loans and advances." |
| Approve / reject | `pricing`, not your own (`web/src/domain/loans/loanStore.ts:9,67-75`) | `loans.approve`, not your own (`backend/.../loans/service.py:102-104,122-133`) |
| Pause / resume | `pricing` (own allowed on seed) | UI shows to `loans.manage` (`loans.map.ts:40`); backend requires `loans.approve` and refuses your own (`service.py:102-104,114,122-133`) — mismatch |
| Withdraw | not on seed | UI shows only to holders without `loans.view` on a requested loan (`loans.map.ts:42`, called with `mine = !caps.view`); backend needs `loans.request` and own (`service.py:107-118`) |
| CSV export, payroll preview, policy card | `pricing` | not on server |
| Loan policy settings | none on seed (constants) | `loans.manage`, edited under Company payroll settings (`web/src/features/configure/company/tabs/ServerPayrollSettings.tsx`), not on these routes |

Entry points: sidebar; "+ New request"; a row click; the payslip Loan card's link to `/loans/$loanId?tab=Schedule` (`web/src/features/hrms/payslips/LoanCard.tsx:49`); redirect after a request is sent.

---

#### Screen: Loans list `/loans` — seed (`web/src/features/hrms/loans/LoansPage.tsx`)

- **Route & params**: none (tab and search are local state, not in the URL).
- **Job**: a staff member sees their own loans and asks for one; a `pricing` holder sees all, decides requests, pauses/resumes, previews next run's recoveries, exports.
- **Layout top to bottom**
  1. PageHead "Loans & advances", sub "Recovery happens inside the payroll run — approve here, deduct automatically, close at zero." Actions: "↓ Export CSV" (ghost, `pricing` only), "+ New request".
  2. KPI row (4): Outstanding · Active · Requested · Recovered.
  3. Filter bar: pills All / Requested / Active / Paused / Closed / Rejected, each with a count over the caller's scope; search input "Search by person" (right-aligned, max 220 px).
  4. Card with `DataTable` (min width 990, scrolls inside its box on narrow screens; 25 rows per page).
  5. `pricing` only: two cards side by side, wrapping (`flex-[1_1_280px]`): "Payroll — {month} preview" and "Policy limits".
- **Phone**: KPI row wraps; filter bar wraps (`.fbar`); the table scrolls horizontally in its own box; the two bottom cards stack.
- **Data elements**

| Element | Meaning / calculation | Format |
| --- | --- | --- |
| Outstanding KPI | Σ `max(0, amt − paid)` over active + paused loans in scope (`web/src/domain/loans/loans.ts:9`; `LoansPage.tsx:72-74`); detail "{n} open" | INR, value size 23 |
| Active KPI | count active in scope | integer |
| Requested KPI | count requested; tone `warn` when > 0 | integer |
| Recovered KPI | title "Recovered · {Mon}" for the latest pay month in `PAYMONTHS` that has any payment in scope, else "Recovered"; value Σ payments in that month (`LoansPage.tsx:68-69`; `loans.ts:134-135`) | INR, ok tone |
| Person | avatar, name, first department through `stageName()` | text |
| Type | "Staff loan" / "Salary advance" | small |
| Principal / EMI / Balance | `amt`, `emi`, `outstanding()` | INR mono, sortable |
| Next | the schedule row whose status is `due` → its month label, else "—" (`web/src/features/hrms/loans/loans.ts:5-9`) | "Mon YYYY" |
| Status | chip from `LNSTATUS` | chip |
| Actions column | `pricing` + requested + not mine → "Reject" (ghost) + "Approve"; `pricing` + active → "Pause"; `pricing` + paused → "Resume" | small buttons |
| Preview card | "Payroll — {next month} preview", note "Deduction line-items this module will inject"; one line per active-loan deduction "{name} · EMI" or "{name} · advance recovery" with amount; else "Nothing due next run."; footer banner "Injected automatically once the run advances — payslips print “Loan EMI ₹x · balance after ₹y”." | next month = month after `now()` (`loans.ts:7`) |
| Policy card | "Advance ≤ 50% of monthly net", "Loan ≤ 2× monthly gross", "Concurrent 1 loan + 1 advance"; banner "A request is decided by whoever holds pricing — never the person who asked for it." | from `LOAN_POLICY` (`loans.ts:79`) |

- **Actions**

| Control | Effect | Rule / copy |
| --- | --- | --- |
| Row click | `/loans/$loanId` | accessible name "Open {name}’s staff loan" / "…salary advance" |
| "↓ Export CSV" | downloads `loans-advances-YYYY-MM-DD.csv`: Person, Type, Principal, EMI, Balance, Status, Requested (the filtered, sorted list) | toast "{file} — {n} rows" |
| "+ New request" | `/loans/new` | — |
| Approve / Reject / Pause / Resume | `useLoanConfirm()` (`web/src/features/hrms/loans/useLoanConfirm.tsx`) checks `statusAfter()` first; on failure a toast with the reason. Else a dialog | see below |

Confirm dialog (`useLoanConfirm.tsx:31-58`): title "{Approve|Reject|Pause|Resume} {name}’s {staff loan|salary advance}?"; body "{₹principal} principal, {₹emi} EMI, {₹outstanding} still outstanding." plus one of: " Becomes active and starts recovering from the next payroll run." / " The request is closed with no amount disbursed." / " Stops recovering until resumed — the balance owed does not change." / " Recovery starts again from the next payroll run." Footer "Cancel" and the verb (Reject is `danger`). On confirm: toast "{name} — approved|paused|resumed" — and for reject literally "{name} — rejectd" (`VERB[action].toLowerCase()}d`, `useLoanConfirm.tsx:52`; observation: typo bug). On refusal the toast is the reason.

Refusals from the writer (`web/src/domain/loans/loans.ts:68-77`, `loanStore.ts:67-75`):
- own approve/reject: "You cannot decide your own request"
- wrong state: "Cannot {approve|reject|pause|resume} a {loan|advance} that is {status}"
- missing id: "No such loan"
- missing capability: "Deciding a loan or advance needs the “pricing” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability." (`web/src/domain/auth/permissions.ts:46-50`)
- Approve sets `decidedBy`, `decidedAt`, `takenOn = now()`; reject sets `decidedBy`, `decidedAt`; each writes an event.

- **States**: empty — with a filter or search: "No loan or advance matches this filter. Choose All or clear the search."; otherwise "No loans or advances yet. A request made with + New request appears here for whoever holds pricing to decide." with a "+ New request" button. No loading state (bundled). Error boundary "Loans & advances".

#### Screen: Loans list `/loans` — server (`web/src/features/hrms/loans/server/ServerLoans.tsx`)

- **Layout**: PageHead "Loans & advances", sub "{n} waiting · {₹outstanding} outstanding", action "New request" (disabled with the refusal as tooltip). Banners: no staff record (kind r, "Your account has no staff record" / "Loans belong to a staff record. A company admin can link one under Company, Staff."); unread ("Part of loans could not be read from the server" / "{slices}. Reload to try again."). KPIs: Outstanding ("{n} open"), Waiting (detail "for a decision" with `loans.approve`, else "for a decision by an approver"), Longest term "{max_months} months" / "set by the company" (only when settings read). Table (min 900): Who, Type, Amount, EMI, Outstanding, Status, Action. Footer note "Instalments are taken from payroll by the server. Nobody approves their own request."
- No pills, search, CSV, Next column, preview or policy card.
- Outstanding total adds `outstanding` in whole paise over active + paused (`loans.map.ts:22`).
- Action column: buttons from `movesFor()` (Approve/Resume primary, others ghost; disabled while a write is pending); a loan with no allowed move shows its status chip instead. Click does not open the row (`stopPropagation`).
- **Moves** (`ServerLoans.tsx:46-74`): Reject and Withdraw open a dialog "{Reject|Withdraw} this {staff loan|salary advance}?" with a "Reason (optional)" textarea, "Cancel" / "Send"; a server error shows in a red banner inside the dialog. Approve, Pause, Resume post at once. Success toast "{Approve|Reject|Pause|Resume|Withdraw} done"; failure toast is the server's sentence.
- Server refusals (`backend/src/titlecrm/modules/loans/rules.py:160-174`, `core/floors.py:7-14`): "Cannot {move} a {kind} that is {status}."; "That request is yours, so someone else has to decide it."; withdraw on someone else's: "There is no such loan or advance."
- Front-end refusal (`web/src/domain/loans/loansBook.ts:38-45`): "{Doing} needs the “loans.request” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability."; no record: "Asking for a loan is off. Your account has no staff record yet, so it has no loans. A company admin can link one under Company, Staff."
- **Empty**: "No loans or advances yet. New request starts one."
- **Reads**: `/loans` and `/loans/settings` on their own; a failed `/loans` with code `loans.no_staff_record` sets `noRecord`, any other failure marks the slice unread (`web/src/domain/loans/useLoansServer.ts:22-60`). Only the first page of `/loans` is read (backend pages newest first, `queries.py:98-100`). Writes go through one queue and invalidate `['loans']` and `['payroll']`.

---

#### Screen: New request `/loans/new` — seed (`web/src/features/hrms/loans/NewLoanPage.tsx`)

- **Who**: anyone; always for yourself (`who = me.id`).
- **Job**: ask for a staff loan or salary advance, checked against policy before it is sent.
- **Layout**: PageHead with parent "Loans & advances", title "New request", sub "Checked against policy before it goes to whoever decides it." Two-column `.two` grid (main + 320 px aside; one column below 1080 px).
  - Main card "What you need": Type (Staff loan / Salary advance), Amount (number), Monthly instalment (EMI) (number); note "{n} instalment(s), the last one adjusted so it never overshoots the balance." where n = ⌈amount ÷ EMI⌉. Second card: "What it's for" textarea, placeholder "e.g. Medical expenses, a family event, home repairs".
  - Aside (sticky): "Your numbers" — Monthly gross (`structureOf(me).gross`), Monthly net (latest `PAYMONTHS` payslip net, else gross) (`NewLoanPage.tsx:33-35`); "Policy" — "Advance ≤ 50% of monthly net", "Loan ≤ 2× monthly gross", "One loan and one advance at a time"; a red banner with the policy reason when it fails and the amount field shows no error; `FormAlert`; "Send request" (full width); "Cancel"; `SaveState` with zone IST.
- **Validation** (`web/src/features/hrms/loans/loanSchema.ts`): amount "Enter an amount greater than zero."; EMI "Enter an EMI greater than zero."; purpose "Say what it is for — the person deciding this will ask otherwise."; EMI > amount "The EMI cannot be more than the amount itself."; policy (`loans.ts:83-104`) on the amount field: "Already has a staff loan open — one of each at a time" / "Already has a salary advance open — one of each at a time" (requested, active or paused count); "Advances are capped at 50% of monthly net pay"; "Staff loans are capped at 2× monthly gross pay".
- **Write** (`loanStore.ts:35-58`): refuses "A loan or advance is asked for by the person who will repay it." when `who ≠ actor`; creates `L{n}` requested + a "requested" event. Toast "Staff loan request sent" / "Salary advance request sent", then navigate to the new loan.
- Leaving with unsaved changes asks first (`Form` guard).

#### Screen: New request `/loans/new` — server (`web/src/features/hrms/loans/server/LoanTerms.tsx`)

- Same layout, sub "Checked against policy by the server before it goes to whoever decides it." Plain form (not react-hook-form; no unsaved guard, no SaveState).
- Local check (`loans.map.ts:46-53`): "Enter the amount you need." / "Enter the monthly instalment." / "The instalment cannot be more than the amount."
- When terms are valid, `POST /loans/preview` (re-queried on every change, `useLoansServer.ts:75-85`). Aside "Your limit": "Monthly pay: ₹…", "Most the server allows: ₹…", "{months} instalment(s), perquisite ₹…", and "No salary is on record yet, so the limit cannot be worked out." when no CTC. Before terms: "Enter the amount and the instalment to see the limit." If the preview fails: "The server could not check this request yet. You can still send it and it will be checked then."
- Not allowed → red banner joining every problem's detail; "Send request" disabled while pending or not allowed.
- Server problems (`backend/.../loans/rules.py:109-157`), all returned together: "There is no salary on the staff record, so there is nothing to size a limit from." · "Already has {a staff loan|a salary advance} open: one of each at a time." · "The monthly instalment cannot be more than the amount." · "{A staff loan|A salary advance} is capped at {cap} for this salary." · "Repayment cannot run past {max_months} months." Race on the unique open-kind index: "One of each kind at a time." Request for another person: "You can ask for a loan or advance only for yourself."
- On send: fault banner at the top (`role="alert"`), else toast "{Staff loan|Salary advance} request sent" and navigate; "The server did not confirm the request." when no body.

**Front end vs backend — the limit formula differs**

| | Seed (`loans.ts:79-104`) | Server (`rules.py:94-157`, defaults `loading.py:21-29`) |
| --- | --- | --- |
| Advance cap | 50% of last payslip **net** | 5000 bps of monthly pay = 50% of annual CTC ÷ 12 |
| Loan cap | 2× structure **gross** | 20000 bps = 2× annual CTC ÷ 12 |
| Term | none | max 24 months (`months_needed = ⌈amount ÷ emi⌉`) |
| Perquisite | none | loans only, amount > ₹20,000: opening balance × 900 bps ÷ 12 per month (`rules.py:199-202`) |
| No salary | not checked | refused |
| Rounding | whole rupees | paise, half up |

---

#### Screen: Loan detail `/loans/$loanId` — seed (`web/src/features/hrms/loans/detail/LoanDetailPage.tsx`)

- **Params**: `loanId`; `?tab=Overview|Schedule|Activity` (router `web/src/app/router.tsx:127-133`; an unknown value falls back to Overview; switching tabs replaces the URL).
- **Who**: the borrower or `pricing`; anyone else, or a missing id, gets `NotFoundRecord` "loan or advance" with a back link to "Loans & advances".
- **Layout**: PageHead parent "Loans & advances", title "{name} — {Staff loan|Salary advance}", sub = status chip, actions as on the list (Reject/Approve, Pause, or Resume; same confirm). Tabs:
  - **Overview** (card max 640 px): Person, Department (all, through `stageName`), Type, Principal, EMI, Paid so far, Balance, Requested, Decided by "{name} · {date time}" (when decided), Disbursed (when `takenOn`), Purpose.
  - **Schedule** (table min 500): #, Due ("Mon YYYY"), Amount, Status (Paid `v` / "Due next" `r` / Upcoming `n`). Empty: "No schedule until this request is approved. Once it is, each month’s instalment is listed here."
  - **Activity**: timeline newest first, events "{Requested|Approved|…}{ — note}" by the actor, and payments "{₹amt} recovered" by "Payroll — {Mon YYYY}". Empty: "Nothing recorded yet."
- **Times**: `fmtDT(d)` + " ET" (`LoanDetailPage.tsx:20`). Observation: a staff-side record printed in ET, against the rule that staff times are IST.
- **Schedule formula** (`loans.ts:115-132`): count = max(1, ⌈amt ÷ emi⌉); row i amount = emi, last = amt − emi × (count − 1); due month = `takenOn` month + i + 1; payments matched to rows in date order; the first unpaid row is "due", the rest "upcoming". No schedule without `takenOn` or with emi ≤ 0.

#### Screen: Loan detail — server (`web/src/features/hrms/loans/server/ServerLoanDetail.tsx`)

- No tabs (`?tab` ignored): PageHead "{Staff loan|Salary advance} for {name}", status chip, move buttons. Card: Amount, Instalment, Recovered, Outstanding, Perquisite over the term, Reason, Decision note. Card "Schedule" (min 560): #, Period (`YYYY-MM`), Instalment, Opening, Perquisite, Paid ("Paid"/"Due"); empty "No schedule yet.". Card "Activity" (min 480): When (raw ISO instant), What (raw action code), Note; empty "Nothing has happened yet."
- Error: banner "This loan could not be read" / "It may not exist, or it is not yours to see. Go back to the list." Loading: "Loading the loan from the server."
- Server schedule (`rules.py:205-239`): recovered periods first (paid), then from the period after the last one, `min(emi, balance)` until zero; each row carries its opening balance and monthly perquisite. Shown only when `taken_on` is set and the loan is active, paused or closed (`queries.py:117-126`).

#### Recovery booking and full and final (rules a redesign must keep)

- **Monthly deduction**: an active loan is due in a pay month strictly after the month it was taken (`loans.ts:29-32`; `rules.py:195-196`). Amount = min(EMI, outstanding) (`loans.ts:52`; `rules.py:191-192`). A month already recovered is not taken twice. Paused loans are skipped.
- **Seed booking**: approving a pay run calls `recoverForRun()` (`web/src/features/hrms/payroll/PayrollPage.tsx:128`; `loanStore.ts:94-137`), needing `pricing` ("Recovering loan instalments in a pay run needs …"), writing a payment per due loan and closing a repaid loan with a system event "Fully repaid". A closed seed run keeps the loans it was approved with (`web/src/domain/payroll/payruns.ts:11-33`).
- **Server booking**: on run approval `record_recoveries()` inserts one recovery per loan per period (unique), closes at total ≥ amount with "Fully repaid" (`backend/.../loans/service.py:270-306`; called at `payroll/service.py:344`).
- **Full and final**: seed settlement adds a line "Advance outstanding, recovered" = −Σ outstanding of active + paused loans (any kind) (`web/src/domain/payroll/settlement.ts:28-42`) and books nothing. Server: approving a settlement books each open loan's whole outstanding in its own first free period from the leaving month and closes it "Recovered in full and final" (`service.py:235-267`, fixed 30 Oct per `docs/business-logic-review.md:24-25`); a stale settlement is refused "Pay, leave or loans changed since this settlement was drafted. Discard it and draft it again." (`payroll/service.py:441-446`).
- **Perquisite**: server adds each open loan's monthly perquisite to taxable pay (`service.py:309-333`); not modelled on seed.

### 2.6 Petty cash (/petty)

- **Route**: `/petty`, no params. Sidebar HRMS › "Petty cash" (`navMenu.ts:37`).
- **Who**: seed `pricing` (`NAVPERM.petty`, `org.ts:112`; `RequireCap cap="pricing"` around the screen, `PettyCashPage.tsx:345`; writes `pettyStore.ts:7-9`). Server: `petty_cash.view` to see; `petty_cash.record` to add an entry; `petty_cash.count` to count; `petty_cash.manage` to open, change or retire a box (`web/src/domain/pettyCash/pettyBook.ts:36`; `backend/.../petty_cash/service.py`).
- Seed refusal page (`web/src/shared/ui/RequireCap.tsx`): title "You do not have access to this", sub "Signed in as {name} — {role}.", body "This screen needs the “pricing” capability. Ask a company admin to change your role if you should be able to see it.", button "Back to where you were".
- **Job**: keep a running cash ledger for the office box in India, catch unvouched and over-ceiling payments, and have someone other than the custodian count the box.

#### Domain model

See §1.7 for the diagram.

#### Screen: Petty cash — seed (`web/src/features/hrms/petty-cash/PettyCashPage.tsx`)

- **Layout top to bottom**
  1. PageHead "Petty cash", sub "{custodian} holds the box · counted every {week|month}". Actions "Export" (ghost), "Count the box" (ghost), "＋ Entry".
  2. Four clickable KPIs (each with "›" and a hint tooltip).
  3. Banners: count due; unvouched; over ceiling.
  4. Section "The ledger" — table + explanatory note.
  5. Two-column grid: "Counts of the box" card | "How this box is run" settings card (stacks below 1080 px).
- **Phone**: KPIs wrap; ledger table (min 1020) scrolls in its box; the two cards stack.

| Element | Calculation | Format |
| --- | --- | --- |
| "In the box, on paper" KPI | last running balance (`petty.ts:10-19`: sort by date, prev + credit − debit); `warn` when < 20% of float (`LOW = 0.2`); detail "float ₹…"; hint "How this balance is arrived at" | INR, h1 |
| "Spent in 30 days" | Σ debits with `daysSince(d) ≤ 30` (`petty.ts:41-42`); detail "{n} payment(s)"; hint "Every payment in the window" | INR |
| "Without a receipt" | debits with `receipt = false` (`petty.ts:35-36`); bad/alert when > 0; detail "₹… unvouched"; hint "The unvouched payments" | count |
| "Last counted" | latest count date or "never"; warn and detail "a count is due" when no count or ≥ 7 / 30 days (`petty.ts:29-33`), else "by {name}"; hint "Every count of the box"; click focuses the counts card | date in company format |
| Count-due banner | title "Nobody has counted the box for {days|—} days", body "The ledger says ₹…. Until someone independent has counted it and agreed, that is a figure rather than a fact.", action "Count it" | — |
| Unvouched banner | "{n} payment(s) with no receipt — ₹…"; body lists "{what} ({by}, ₹…)" joined by " · " then "Cash paid out without a voucher is the entry an auditor asks about first, and the one nobody remembers." | — |
| Over-ceiling banner | "{n} payment(s) above the ₹{limit} cash ceiling" / "Anything larger should go through a bank transfer against an invoice, so there is a second record of it." (`petty.ts:38-39`) | — |
| Ledger table | newest first: Date, What for (sub "above the ₹… ceiling" for a large debit), Who, Credit (ok tone or "—"), Debit (warn tone or "—"), Balance (after, sub "was ₹{before}"), Voucher ("✓ {ref}" or "none" in bad) | INR mono |
| Ledger note | "Every row shows the balance before and after, because previous + credit − debit = new balance is the only check that catches a mistake at the moment it is made rather than at the month end. The running figure is computed from the entries — there is nowhere to type it." | — |
| Counts card | per count newest first: ✓ or ⚑, "{date} — counted ₹…", "Ledger said ₹{expected at that date} · counted by {name}", then the note or "{Over|Short} by ₹… — {note}" in bad (`petty.ts:21-24,46-47`); footer "Counted by somebody other than the person holding the box. A custodian who checks their own float is not a control." Empty "Nobody has counted the box yet, so the ledger figure has never been checked against what is actually in it." | — |

- **KPI dialogs**
  - "What the box should hold": rows "Put in" ("{n} top-ups including the opening float", ok) and "Paid out" ("{n} payments", "−₹…", bad); total "Should be in the box"; note "Previous + credit − debit = new balance, checked on every single row. Last actually counted on {date} by {name}. | Nobody has counted it yet. Until someone independent counts it, this is a figure rather than a fact." Footer "Count the box" (opens the count dialog), "Close".
  - "Paid out in the last 30 days — ₹…": each payment ⚑ when no receipt or above ceiling, detail "{date} · {by} · voucher {ref}|· no voucher"; empty "Nothing has been paid out of the box in the last 30 days."; note "Anything above the ₹{limit} ceiling should have gone by bank transfer against an invoice, so there is a second record of it."
  - "Paid out with no receipt — {n}": list or "Every payment has a voucher against it."; note as the unvouched banner.
- **Entry dialog** "Petty cash entry" (`forms/EntryForm.tsx`, schema `forms/entrySchema.ts`): Money in or out ("Paid out — debit" / "Put in — credit"), Amount (placeholder 1240), What for (placeholder "County copy fees — Cambria"), Who took it (combobox of active staff names), Receipt or voucher number (placeholder "CM-8841"). Live line "₹{balance} {+|−} ₹{amt} = ₹{after}" / "The balance after this entry. Worked out here so it is never carried in anyone’s head." Banner when after < 0: "That would take the box below zero. Either the float needs topping up first, or an earlier entry is wrong." Banner when debit > ceiling (warning only): "Above the ₹… cash ceiling. This should go by bank transfer against an invoice, so there is a second record of it." Buttons "Cancel", "Record it".
  - Validation: amount ≤ 0 or empty what → "An amount and what it was for."; debit beyond balance → "The box does not hold that much. Record the top-up first."; debit with no ref → "A receipt or voucher number. Cash out with nothing to show for it is the entry nobody can explain three months later. If there genuinely is no receipt, write “none” and it will be flagged rather than hidden."
  - Saved: dated `now()`, `ref` blank → "—", `receipt = ref present and not "none"`; toast "Recorded — balance ₹…". Refusal (no `pricing`) in the form alert: "Changing the petty-cash book needs the “pricing” capability, …".
- **Count dialog** "Count the box" (`forms/CountForm.tsx`): intro "Count the cash physically, then type what is actually there. Do not look at the ledger figure first — a count that starts from the expected number is not a count."; Counted (number), Note (placeholder "Anything worth recording"). As you type: "Matches the ledger exactly at ₹…" (ok) or "{Over|Short} by ₹… — the ledger says ₹…, you counted ₹…. Record it as counted. Correcting the count to match the book is how a discrepancy becomes permanent." Validation "What is actually in the box — zero if it is empty." "Record the count" disabled until a number ≥ 0. Default note "Matched." or "Difference not yet explained."; counter = signed-in name; toast "Counted — matches" / "Counted — difference recorded".
- **Settings card** "How this box is run" (save on blur, no submit): Float (hint "Topped back up to this when it runs low."), Cash ceiling (hint "Anything above goes by bank transfer against an invoice."), Who holds the box (free text), Counted every (week / month). A non-positive number or blank name is silently ignored; a refusal shows through `useRefusal`.
- **Export**: `petty-cash-YYYY-MM-DD.csv` (Date, What for, Who, Credit, Debit, Balance before, Balance after, Voucher, Receipt held), toast "{file} — {n} rows".
- **Empty ledger**: "No entries yet. The first one is normally the opening float going in — until then the box holds nothing and there is nothing to reconcile." with "＋ First entry".

#### Screen: Petty cash — server (`web/src/features/hrms/petty-cash/server/ServerPetty.tsx`)

- Shows the first unretired box (or the first box). No box: "No cash box is set up yet. A company admin opens one." or, when boxes failed, banner "Petty cash could not be read from the server" / "Reload to try again." There is no UI to open, change or retire a box (the writes exist in `usePettyServer.ts:79-80`, unused).
- **Layout**: PageHead "Petty cash", sub "{box name} · kept by {custodian}", actions "Count the box" (ghost) and "New entry", each disabled with its refusal as tooltip. Unread banner "Part of petty cash could not be read from the server" / "{slices}. Reload to try again.". KPIs: Balance ("float ₹…"), Last counted (`last_counted_on` raw `YYYY-MM-DD` or "Never"; detail "a count is due" or "every {n} days"), No receipt ("payments without a voucher"). Banners: "A count is due" / "Until someone independent has counted the box, the ledger balance is a figure rather than a fact."; "{n} payment(s) with no receipt" listing "{what} (₹…)"; "{n} payment(s) above the ₹… cash ceiling" / "Larger payments belong on a bank transfer against an invoice." Card "Ledger" (min 760): Voucher (number), Date (`occurred_on` raw), What, Party, Amount ("+₹…" / "−₹…"), Balance (after), Receipt (Yes/No for debits, "—" for credits); empty "Nothing has been recorded yet." Card "Counts" (min 560): When (raw ISO), Counted, Expected, Difference (bad when ≠ 0), Note; empty "The box has not been counted yet."
- **Entry dialog** "Petty cash entry": Kind (Paid out / Cash in), Amount, What for, Paid to or received from, Receipt (Have a receipt / No receipt); "Record". Local: "Enter an amount above zero." / "Use at most two decimals." (`petty.map.ts:14-19`) / "Say what it was for." Toast "Entry recorded".
- **Count dialog** "Count the box": Cash counted, Note; "Save count". Local "Enter what you counted."; toast "Count recorded". The dialog shows no expected figure.
- Server refusals (`backend/src/titlecrm/modules/petty_cash/rules.py:71-156`, `service.py`): "An entry cannot be dated in the future." · "An entry cannot be dated more than 7 days back." · "The box is capped at {float}; it holds {held}, so it takes at most {room} more." · "A single payment from this box is capped at {limit}; top up and pay in parts or raise the limit." · "The box holds {held}, which is less than {amount}." · "That payment would leave the box short on the day it is dated." · "This box is retired." · counting: "The person who looks after this box has no login, so nobody can count it fairly." / "You look after this box, so someone else has to count it." · box admin: "Count the box before changing who looks after it.", "Empty the box and count it before retiring it.", "There is already a petty-cash box with that name.", "The person who looks after a box needs a login."
- Front-end refusal: "{Recording an entry|Counting the box} needs the “petty_cash.{record|count}” capability, …" or "… is off. That part of petty cash could not be read from the server. Reload to try again." (`pettyBook.ts:38-44`).
- Reads: boxes, then that box's ledger and counts (first page only, newest first, ledger limit 200, `backend/.../petty_cash/queries.py:32-51`, `core/orm.py:102-111`); dates are the staff zone's (`loading.py:18-19`).

**Seed vs server**

| Rule | Seed | Server |
| --- | --- | --- |
| Debit above ceiling | allowed, flagged | refused |
| Credit above float | allowed | refused when float > 0 |
| Overdraw | refused at the form | refused, also "short on the day it is dated" |
| Receipt | voucher text required for a debit ("none" flags it) | yes/no select; voucher numbers auto-assigned |
| Who | free name from staff | "party" free text; recorder is the account |
| Back-dating | always today | up to 7 days (UI never sends a date) |
| Counter ≠ custodian | stated in copy, not checked | enforced |
| Blind count | not blind (dialog shows expected while typing) | dialog blind, but balance and expected are visible to anyone with `petty_cash.view` (`docs/business-logic-review.md:128`) |
| Box setup | settings card on the page | not in the UI |

### 2.7 Hiring (/hiring)

- **Route**: `/hiring`, no params. Sidebar HRMS › "Recruitment".
- **Who**: seed `people` (`NAVPERM.hiring`, `org.ts:111`; `RequireCap cap="people"`, `RecruitmentPage.tsx:251`; writes `hiring.ts:10-12`). Server: `recruitment.view` to see; `recruitment.manage` to open/close roles and add, move, reject or reopen candidates; joining also needs `people.manage` (`backend/src/titlecrm/modules/recruitment/service.py:157-159`).
- **Job**: track openings with a reason, move candidates through the pipeline, and turn a verified candidate into a staff record in one step.

#### Domain model — candidate

See §1.7 for the diagram.

#### Screen: Recruitment — seed (`web/src/features/hrms/recruitment/RecruitmentPage.tsx`)

- **Layout**
  1. PageHead "Recruitment", sub "{seats} position(s) open across {n} role(s) · {shown} person|people in the pipeline" (seats = Σ opening seats). Action "＋ New opening".
  2. Filter bar (group "Which role"): "All roles" ({all candidates}) and one pill per opening ({its candidates}); the pill reads the department name, or the opening title when the department has more than one opening; tooltip "{title} — {department}".
  3. Section "The pipeline": card with six stage columns (min 168 px, horizontal scroll); each column "{Stage}" + count; up to 5 candidate cards then "and {n} more"; empty column "nobody". Card: name, "{exp} yr(s) · {source}", note, and a cue "Mark joined" (Verification) or "Open staff record" (joined). Footer note "Click anyone to move them a stage on. Marking someone joined creates their staff record, and their card then opens it." Empty pipeline: "Nobody has applied to this role yet. The pipeline fills as candidates come in against it."
  4. Section "Open positions": per opening — seat count, title, "{department} · {type} · opened {date} by {name}", the reason, and "{n} in pipeline / {m} at offer" (Offer + Verification). Note "Every opening carries why it exists. A req without a reason is how headcount grows without anyone deciding to grow it."
- **Phone**: below 561 px the stage columns stack vertically (`max-[561px]:flex-col`); pills wrap.
- **Card click** (`RecruitmentPage.tsx:107-138`): joined → `/staff/$personId`; Verification → the staff form ("Add staff") drafted by `joinDraft()` (name, the opening's department, date of joining today in IST, `hiring.ts:65-69`), saved through `joinCandidate()`; otherwise a dialog "Move {name} to {next}?" with "{name} · {n} year(s) · from {source} · {note}", "Cancel" / "Move to {next}"; toast "{name} → {next}" or the refusal. Accessible name "{name}, {exp} yrs · {src} — {note} · {cue}"; title "{cue} — {name}" or "Move {name} on".
- **Rules** (`web/src/features/hrms/recruitment/hiring.ts`): `moveCandidate()` refuses "Joining creates a staff record — use Mark joined."; `joinCandidate()` refuses "That candidate is no longer on the board." / "{name} already joined as {staff name}." / "Only a candidate past Verification can join — {name} is at {stage}.", then writes the staff record through `saveStaff()` (whose own refusals show in the staff form) and marks Joined in the same step. Capability refusal "Changing the hiring board needs the “people” capability, …".
- **New opening dialog** (`forms/OpeningForm.tsx`): form alert titled "Not opened"; Title (wide, hint "What a candidate sees, so name the work and the states it covers.", placeholder "Title searcher — PA and NJ"); Department (hint "{n} person works|people work {department} today."); Seats (hint "{department} would go from {n} to {n+seats}." or "How many people this opening is for."); Employment; Raised by (read-only); "Why this opening exists" (hint "The case for the headcount. It stays on the opening, so the reason is still there when the approval is looked at again."). Buttons "Cancel", "Open the role"; footnote "Opens {today} under {name}, with no candidates against it yet." Validation (`hiring.ts:73-83`): "A title — it is what a candidate applies to." · "At least one seat." · "{n} seats in one opening is almost certainly a typo." (> 50) · "The reason. Whoever approves this did not feel the pressure that caused it." Saved: id `J{n}`, toast "{title} — {n} seat(s) open".
- Seed has no add-candidate, reject, reopen or close-opening.

#### Screen: Recruitment — server (`web/src/features/hrms/recruitment/server/ServerHiring.tsx`)

- **Layout**: PageHead "Recruitment", sub "{n} open roles · {n} candidates"; actions "Add candidate" (ghost) and "Open a role", disabled with the refusal as tooltip. Unread banner "Part of recruitment could not be read from the server" / "{slices}. Reload to try again." Then one card per stage, Applied … Joined and Rejected, titled "{Stage} ({n})"; each row: name, detail "{opening} · {years} yrs · {source} · {note} · {rejected reason}", right side: action button ("Move on" / "Mark joined" / "Reopen"), "Reject" (not on joined or rejected), chip "On the roster" when linked to staff. Empty stage "Nobody here." Card "Openings": "{type} · {filled} of {seats} filled · {reason}", "Close" button on open ones (no confirm) or chip "Closed"; empty "No role is open. Open a role to start a pipeline."
- No role filter, no column board (stacked cards at every width), no "and N more" cap; a joined candidate has no link to the staff record.
- **Dialogs**
  - "Open a role": Title, Department (server departments), Seats (1–50), Employment, Why this opening exists; "Open the role"; same three local checks with ":" wording ("A title: it is what a candidate applies to.", `web/src/domain/recruitment/hiring.map.ts:31-38`); toast "Role opened". Server: "There is no such department."
  - "Add a candidate": Opening (open ones), Name, Years of experience, Source, Note; "Add". Local: "Pick the opening this person applied to." / "A name is needed." / "Experience is a number of years." Server: 0–60 years, one decimal; "This opening is closed." Toast "Candidate added".
  - "Mark {name} joined": Joining date (native date input, default today from `wallNow()`), Work email (optional); "Mark joined". Local "Pick the joining date."; toast "{name} joined". Opened only with `people.manage`, else toast "Marking someone joined needs the “people.manage” capability, …".
  - "Reject {name}?": Reason (required, "Say why."), "Reject"; toast "Candidate rejected".
  - Move on / Reopen / Close post at once; toast "Moved on" / "Reopened" / "Opening closed" or the server's sentence.
- Server refusals (`backend/src/titlecrm/modules/recruitment/rules.py:45-103`): "A candidate who is {stage} cannot move on." · "Joining creates a staff record: use Mark joined." · "This opening is closed." · "This candidate has already joined." · "Only a candidate who has passed verification can join: this one is {stage}." · "Every seat on this opening is filled or the opening is closed." · "A candidate who is {stage} cannot be rejected." · "Only a rejected candidate can be brought back."
- Join (`service.py:157-194`): creates the staff member (name, joined date, work email, departments = given or the opening's) and marks Joined; writes invalidate `['hiring']` and `['staff-book']`.

**Seed vs server**: seed has no seat limit at join, no closed openings, no reject/reopen; server stage advance is refused on a closed opening; seed joining goes through the full staff form, server through a two-field dialog.


## 3. Redesign notes

### 3.0 Across the group

Observations (from reading the code, not from user research):

- **Observation:** each screen has a seed and a server version, and they differ in tabs, wording, states and even figures (whole rupees on seed, paise on server; payroll's seed "Locked"/"Paid" states against the server's "Published"; seed calendar days against server working days for leave). A designer working from `npm run dev` sees only the seed version.
- **Observation:** raw machine codes reach the screen in several places: payslip "Worth a look" warnings (`missing_punches`, `negative_net`), payroll's "Warnings on payslips" (`basic_lifted_to_wage_floor`), the server loan activity list (lower-case action codes, ISO times).
- **Observation:** zone and format slips break the "every time carries its zone" rule: the seed loan detail prints ET instead of IST; server loan activity prints raw ISO.
- **Observation:** copy defects: the seed loan reject toast reads "{name} — rejectd"; the seed payslip pay-day suffix gives "2th", "3th", "22th".
- **Observation:** Publish and Mark paid on the server need a step-up, but the web does not wrap them in the step-up guard, so the user gets an error instead of the confirm dialog (§2.3).
- **Observation:** where you are on the screen is often not in the URL: payroll keeps month and tab out of it, while Payslips (`?tab,m,p`) and the loan detail (`?tab`) put them in.
- **Observation:** the "decides own" ban, department scoping and passkey-only approvals are invisible until you try. The server sends `can_decide`; the seed works it out only when you press the button.

Must preserve, across the group:

1. Every refusal names its cause and its fix, quoted from the writer (`refusal()`, `OWN_REQUEST`, the server's problem sentence). A redesign may restyle where it shows (inline `FormAlert`, a disabled control with its reason, a `RowActions` item kept disabled with its refusal), but never drop or paraphrase it. Domain refusals go in the form, never in a toast.
2. The "decides own" ban on overtime, corrections, swaps, loans and leave, and department scoping of decisions on the server.
3. IST on every staff time and date (`09:30 IST`), INR on every staff figure, Indian digit grouping (₹1,23,456), a true minus, and figures that never wrap.
4. The pricing gate: no pay figure without `pricing`. `/mypay` is the only pay view for someone without it, and it shows only their own pay.
5. One record, many views: the personal and company views read the same store (or the same server resource) and narrow to the caller (§1.4).
6. Server states the seed lacks: loading, unread slice ("could not be read"), refused, a pending write that disables its group's controls, and the step-up confirm.
7. Seed figures are pinned to Mon 3 Aug 2026, 5:30 PM IST (`now()`); mock-ups using other dates will not match the app.
8. Phone width: no page scrolls sideways; Leave and My payslips stay in `BottomNav` for people without `all`; 44 px queue and bottom-nav targets, 24 px elsewhere; the hiring board stacks below 561 px.
9. Tables are `DataTable` (pages of 25, a sticky header past 15 rows, an `emptyText` that says why the table is empty and what to do next). Forms block leaving while there are unsaved changes and show `SaveState`.

### 3.1 Attendance

Observations:
- Observation: the seed Late logins note says grace is "set under **How it works**", but How it works shows no grace; it is edited on Leave › policy (`LateTab.tsx:241-244`, `LeavePolicy.tsx:237-250`).
- Observation: the seed How it works subtitle promises "Sites, shifts, and the rules", but the tab lists only sites and the face-recognition note.
- Observation: the tab is not in the URL; a lead cannot link someone to Approvals or Late logins.
- Observation: the seed "Waiting on you" KPI counts every pending request, including the viewer's own and ones they cannot decide; the server one counts only `can_decide`.
- Observation: the server unread banner prints raw slice keys ("today, sites").
- Observation: the server Late logins lost the seed's KPIs, pattern banner and filters; the server Today lost department grouping and the "0 in" alarm.
- Observation: Remove site and Retire shift act at once with no confirmation.
- Observation: wide tables (min 720–1092 px) and the 7-day matrix scroll sideways inside their boxes on a phone; the roster with a select per cell is heavy at phone width.
- Observation: staff and leads who lack `all` (server: `orders.view`) cannot reach Approvals at all, though they can raise requests from My work (review §8).
- Observation: the correction form's "Within the last 14 days" and the server's 62 days disagree; the form refuses today, the server accepts it.
- Observation: the Setup empty-sites copy contradicts the server, which does not flag anything when no site exists.
- Observation: the punch log empty text can never show, because the section is hidden when empty.

Must preserve:
- The `all` gate on the route plus the server's `attendance.punch` gate, and every capability split (view, manage, three approve capabilities); a control the user cannot use is disabled or replaced by the sentence saying why.
- "Nobody decides their own" (seed `decidesOwn`, server `own_request`) and the department-lead-or-admin rule, with their exact texts; a swap counts both people as parties.
- The two-step swap (cover, then manager) and that a manager cannot approve before the cover agrees.
- A punch outside every site, or with no location, is recorded and flagged, never refused; location is asked for and consent is sent only with a fix.
- Every time carries its zone (IST or the company's staff zone); dates are India dates; seed figures from `now()`, server windows from `istToday()`.
- Late = full minutes past start, only beyond grace; waived marks stay in the log and exports and stop counting for patterns.
- Corrections never delete a punch; on the server, approval adds punches marked as corrections.
- Overtime claims bounded by computed overtime, minimum and monthly cap; auto-approve when approval is off.
- Partial-failure behaviour: one unread slice disables only its writes, with the banner; "no staff record" is a sentence, not an error.
- One write queue: buttons disabled while a write is pending; refetch after every write.
- Form errors appear inside the form (banner with `role="alert"`), not in a toast; success is a toast.
- CSV exports and their column sets and file names.
- Rest-day / holiday work feeds comp-off (Leave) and overtime (Payroll); the comp-off guard against an overtime-paid day.

### 3.2 Leave

- Observation: seed and server differ in vocabulary: "Awaiting approval"/"Waiting", "Decline"/"Refuse", toast "request refused" while the chip says "Declined". Pick one set of words.
- Observation: seed counts calendar days (a 3-day request over a weekend charges 3); server counts working days and shows "counted" days. The seed form's "How long" select (1–30) differs from the server's From/To pickers.
- Observation: there is no Cancelled filter pill on either screen; cancelled requests hide under All.
- Observation: KPI balances on `/leave` are always the viewer's own, even in the company view. There is no per-person balance view in the server UI (the API supports `?staff_member_id`).
- Observation: Retire (server) has no confirmation and no in-use warning. Install defaults is disabled once any type exists, though the backend would add the missing ones.
- Observation: the unread banner prints internal slice keys ("compOffs, coverRules").
- Observation: the balance-adjustment date is a raw `YYYY-MM-DD` text box, while every other date uses DatePicker with its IST zone.
- Observation: the seed treats leave starting today as "started" (no cancel); the server allows cancelling on the start day.
- Observation: at phone width the calendar hides who is off (dots only); the name list sits below the month.
- Observation: the server calendar has no colour key, and every dot is the same colour.
- Observation: the filter and Seg tab live in local state, not the URL, so a deep link or reload loses them (only `?d` is in the URL).

**Must preserve**

- One record, many views: the personal and company lists read the same requests narrowed to the caller; the scope comes from capabilities (seed `all`; server `leave.view` + departments + `leave.manage`).
- Nobody decides their own request; the exact sentence "That request is yours, so someone else has to decide it." and the server's "Yours, so someone else decides" / "Another department’s lead or an admin decides" in place of the buttons.
- Decisions shown only where the server says `can_decide` / `can_cancel`; the server is the judge.
- Live pre-submit checks with their exact copy: balance remaining or unpaid excess, short notice, too long, document needed, department cover (warn / ask reason / block), and the extra cover-reason field only when required.
- Over-balance is never refused, only becomes unpaid and is stated as a payslip deduction.
- Cancelling started leave is refused and redirected to an attendance correction (with the Attendance link).
- "Approved leave only" on the calendar, and India dates with the IST zone on every date control.
- `?d=` deep link on the calendar; "Apply for this date".
- Balance explanation notes ("earned minus taken … not a number anyone typed in").
- Retired types stay readable on old requests and remain decidable and cancellable.
- Policy save sends `version` and handles the stale conflict; partial-read banners and disabled writes per unread slice; the no-staff-record banner.
- Policy and type editing need `people` (seed) / `leave.manage` (server); everyone may read the policy.

### 3.3 Payroll

- Observation: month and tab are not in the URL, so a link to "July's cost tab" is impossible and a reload returns to the latest month and The run.
- Observation: seed and server name states differently (Paid vs Published) and the seed has a Locked step the server lacks; the five-step strip maps to different indexes in each.
- Observation: the server "Warnings on payslips" list prints raw codes joined by a space (`basic_lifted_to_wage_floor missing_punches`), and the same facts already appear, worded, in the checks list.
- Observation: server Deductions KPI detail names only PF and TDS, even when ESI, PT and other deductions exist.
- Observation: the server export's `note` (the ESI ".xls" instruction, the bank file "left out" count) is never shown; the toast shows only the missing count.
- Observation: Publish and Mark paid need step-up on the server but are not wrapped in `guard` on the web, so they surface a step-up error instead of the confirm dialog.
- Observation: the approve dialog says any approval of your own pay is refused; the server refuses only when you have arrears or a reimbursement on that run.
- Observation: seed Leavers lists everyone with a leaving date whatever month is picked, while the sub-line says "whose last day falls in {month}".
- Observation: the register is 960 px wide and scrolls inside its box on phones; at phone width the run is mostly KPIs and checks.
- Observation: errors in the server dialogs are banners inside plain forms, not `Form`/`FormAlert`, and have no unsaved-changes guard.
- Must preserve: `pricing` on every money element (`check:pricing`); `payroll.*` capability names and their refusal sentences; the order draft → approved → published and the irreversibility copy ("After this the month is closed to edits"); the step-up on approve, files and settlement approval; the typed-name approval in the seed; checks that block the bank file vs ones that only warn; "left out of the bank file" rather than "not paid"; identifier files needing `people` / `people.pay.view` and the disabled-with-reason pattern; a closed month reading its kept settings (invariant 6); recording loan recoveries at approval; live vs frozen labelling of figures; INR with Indian grouping, true minus, mono figures that never wrap; IST dates; the Assumption that files are not portal-ready; the settlement's "already in a pay run" note and the stale-settlement refusal; gratuity "unknown, not zero" when the joining date is missing.

### 3.4 Payslips

Observations:
- Observation: the server "Worth a look" banner prints raw warning codes (`missing_punches negative_net`); no wording exists for them (`ServerPayslipDetail.tsx:100-104`).
- Observation: a pricing holder opening another person's **unpublished** month (from Payroll, or a bare `/payslips/{id}` that defaults to the Jul 2026 draft) sees a full payslip with no "draft" or "not released" marker. This contradicts "showing a draft to anyone would be worse than showing nothing". The server shows a banner only for `live` (draft), not for approved-but-unpublished.
- Observation: a pricing or `payroll.view` holder has no "My payslips" nav item (`permissions.ts:88`). They reach their own payslip only through the company list.
- Observation: the crumb from someone else's payslip says "Payroll" even when they came from Payslips. The server adds a second "Back to payslips" button.
- Observation: the seed and server variants differ in visible copy and figures:
  - whole rupees vs paise;
  - the Role field and pay-day line only on seed;
  - "Rupees …" prefix only on seed;
  - "Approved by" vs "Published" KPI;
  - the Unpaid-days drill-down only on seed;
  - "Export all" only on seed;
  - month pills include unpublished months only on seed.
- Observation: the seed pay-day suffix is wrong for 2, 3, 21, 22 and so on (`PayslipDetailPage.tsx:236`).
- Observation: the seed payslip CSV leaves out reimbursements, which the on-screen document and the server CSV include.
- Observation: the One person subtitle says "this year" but counts every published month. The server One person picker lists only people in the newest published run, so a leaver's history can't be picked.
- Observation: the server own view with an unknown `?m=` silently shows the newest payslip, and the server team view with a staff uuid but no `payroll.view` silently shows **your own**.
- Observation: tables have a min width of 760–860 px, so on a phone (the staff's main seat for `/mypay`) the payslip list scrolls sideways inside its box.

Must preserve:
- One record, many views. The company and personal views open the same document. A person sees only their own **published** payslips. Someone else's needs `pricing` / `payroll.view`.
- The not-published states and their reassuring copy ("nothing is hidden from you, it simply is not final"; "you are not missing anything").
- A frozen month is never recomputed, and "A payslip is not recomputed when it is opened" is stated.
- Every deduction and employer line, the LOP reduction line, reimbursements outside earnings, net in words (Indian numbering), YTD by Indian FY (Apr–Mar), the "How these figures were arrived at" explanations, and the tax assumption box.
- Every money figure in INR with `en-IN` grouping, a true minus, and no line break inside the figure.
- Print or save as PDF: printing must hide the app chrome. CSV downloads keep the formula guard and the BOM.
- URL state: `?tab`, `?m` and `?p` are shareable and replace history. Rows are keyboard-openable with accessible labels.
- The 44 px BottomNav entry "My payslips" for non-pricing staff on phones.

### 3.5 Loans

- Observation: the seed reject toast reads "{name} — rejectd".
- Observation: seed detail prints times in ET; server activity prints raw ISO instants and lower-case action codes with no actor.
- Observation: server shows Pause/Resume to `loans.manage`, but the backend needs `loans.approve` — a manager without approve gets a refusal toast.
- Observation: on the server, someone with `loans.view` cannot withdraw their own request from the UI.
- Observation: seed lets a `pricing` holder pause their own loan; the server refuses it.
- Observation: list tab/search are not in the URL; the server list has no filter, search or export.
- Observation: chip tones for Requested/Paused differ between seed and server.
- Must preserve: request only for yourself; one live loan and one live advance at a time; EMI ≤ amount; never decide your own request; every confirm states principal, EMI and outstanding plus what happens next; recovery = min(EMI, outstanding) starting the month after disbursal; last instalment adjusted; close at zero; full-and-final recovers the whole balance; perquisite and term limit on server; refusals name the capability; money only in INR.

### 3.6 Petty cash

- Observation: the seed count dialog says "Do not look at the ledger figure first" and then shows the expected figure as you type.
- Observation: server dates and count times print raw (`2026-08-03`, ISO instants) with no zone.
- Observation: server has no way to open a box from the web; the empty state points to "a company admin".
- Observation: seed settings save silently on blur and drop invalid input without a message.
- Must preserve: the balance is computed, never typed; before/after on every row; the unvouched and over-ceiling flags; counts recorded as counted with over/short shown; counter is not the custodian; count-due cadence; entries are append-only.

### 3.7 Hiring

- Observation: the seed board shows only 5 cards per stage; the rest are "and N more" with no way to open them.
- Observation: on the seed, clicking a card is the only way to move someone, with no reject or back step.
- Observation: the server board is a vertical list of stage cards, not columns; joined candidates do not link to their staff record.
- Observation: server "Close" on an opening has no confirmation.
- Must preserve: every opening carries its reason; seats 1–50; advancing never reaches Joined (Joined only through Mark joined, which creates the staff record in the same step); join needs Verification and a free seat; joining needs people management; date of joining in IST; the stack below 561 px.


## 4. Unresolved gaps

What the readers could not settle from the code. None of these blocks a redesign; each is a question to check before building the affected control.

### 4.1 Attendance

- The statutory overtime floor value (`rates.overtime.minimum_bps`) is seeded in a migration not read here; the review says 2×.
- `AVAIL` labels (Person availability) and the `ATT` per-month seed figures were not enumerated.
- Whether `DataTable` at phone width collapses or only scrolls was taken from web/CLAUDE.md, not checked in `DataTable.tsx`.
- Not checked whether `/attendance/days` on a rostered holiday with no punches is shown as Absent on This month in practice (holiday flag vs status), only inferred from the code.
- The comp-off-vs-overtime precedence for rest-day work is open decision 10 (`docs/open-decisions.md`).
### 4.2 Leave

- The seed has no overlap check, no backdate limit, no leave-year or carry-forward, no joining date, no document requirement and no comp-off expiry. Sick "note after two days" and comp-off "expires 60 days" are description text only. The seed `carry`, `enc`, `carryMonth` and `approver` fields have no effect.
- Seed `managerOf()` names an approver, but any `assign` holder may decide anyone. The server limits deciding to the same department or `leave.manage`.
- Open per `docs/business-logic-review.md` §5 and `docs/open-decisions.md` #10:
  - Default weekly off is Sunday only and ignores the attendance roster (`rules.py:83`, plan says Sat + Sun).
  - A balance adjustment does not re-sequence unpaid days (`service.py:222-242` never calls `resequence_unpaid`).
  - Comp-off from approved overtime can never be claimed: overtime work needs approved overtime, then `overtime_claimed` refuses it (`service.py:389-407`), though the eligible list offers it.
  - Rest-day work can earn both a comp-off and 2× overtime (open decision 10).
  - Fixed 30 Oct: same-day half days share the balance; retired types can be decided.
- The seed comp-off "earned" is fixed (approved `co` requests + 2), so the comp-off KPI cannot rise.
- Not checked here: how `DataTable` and `Kpis` reflow at 420 px beyond `min={900}` (shared components, covered elsewhere); the server `GET /leave/requests` default limit (`schemas.py:319`, ≤ 200) has no pager on screen.
### 4.3 Payroll

- The Company › Payroll settings tab (pay settings, structures, CA rate confirmation, settings preview) is reached through "Settings" but not documented here (Company group).
- `B/jobs.py` payslip document rendering and `B/exporting.py` checksum were read only for what the screen shows.
- Exact ECR line format (`B/rules/files.py:111-150`) and Form 138 section names (`B/presenting.py form_names`) not transcribed.
- Seed `ATT`, `CLAIMS`, `ARREARS`, `OT` values (`W/data/hrms.ts`) not tabulated; the design's figures depend on them.
### 4.4 Payslips
- `LoanCard` on the server My payslips reads the **seed** loan store by `me.id` (an account id), so on a server account it is normally empty, or mismatched with the server Loans group (`ServerMyPayslips.tsx:67`, `LoanCard.tsx:14`). Not verified against `useLoansServer`.
- There is no PDF endpoint. `has_document` / `documents_ready` gate publishing, but the web never fetches the document.
- The meaning of the server's day facts (`basis`, `paid`) comes from labels only; I did not trace their backend computation in `rules/pay.py`.
- Whether `paidStaff()` should include leavers in past months is not stated (seed uses the kept roster per month).
### 4.5 Loans

- The server's `/loans/limit` and loan settings editing are not on these routes (settings live under Company); `GET /loans` paging beyond the first page is not read.
- Seed has no withdraw, no decision note, no term cap, no perquisite.

---

### 4.6 Petty cash

- Box create/change/retire UI, ledger date filter and paging (`first`, `last`, cursor) are unused by the web.

---

### 4.7 Hiring

- Candidate detail (`GET /recruitment/candidates/{id}`, events) and the join fields `employee_code`, `phone_e164`, `born_on`, `department_ids` are not used by the web.
