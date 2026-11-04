# Plan: roles and permissions (RBAC) v2

Status: **revised after the owner's review of 4 Nov 2026 (answers A–D); every recommended answer
in section 12 taken the same day.** P1 is built (the catalogue in `backend/src/titlecrm/core/catalogue.py`,
the generated `web/src/domain/auth/registry.ts`, the Lead fix); P2 onwards is not.

---

## 1. Summary

### In plain words

Today "who can do what" is decided in three places that disagree. The screens use 9 coarse
switches. One of them, "pricing", covers deal values, invoices, client rates, salaries, payslips,
loans and petty cash together. Another, "all", covers seeing every order, creating and cancelling
orders, editing counties, approving attendance and opening Reports. The backend has 81
fine-grained permissions but understands "own / department / company" only in a few hand-written
filters. The database keeps companies apart and nothing more.

The new design, as the owner decided:

- **Self-service is built in.** Every active person can see and use their own things: profile,
  punch clock, attendance and leave requests, loan requests, own payslips, own notifications. This
  is not part of any role and is not in the role editor.
- **Each person has one job role**: HR, Accounts, Sales, Processor, QC, Team lead, Ops manager,
  Admin, Owner, or a custom one. HR is separate from Admin, and staff are separate from both. The
  rare person who does two jobs can be given a second role. The person page then shows their
  combined access and which role gives each part.
- **Roles are built from areas.** The editor shows about 16 areas (Orders, Leads, Payroll, …).
  Each area gets a level (None / View / Work / Manage / Settings) and a scope (own, department or
  company). Sensitive things (fees, deal values, pay, ID numbers and personal details, roles,
  security, exports) are separate switches you must turn on explicitly. "Advanced" opens the
  individual permissions.
- **Money is split**: deal values, order fees, invoices, client rates and pay are each separate.
  Only Owner and HR see salaries and payslips.
- **Temporary cover**: a role can be given until a date (for example while a manager is on leave).
  It ends by itself and the change is logged.
- **Enforcement**: the API applies the scope through one shared filter. For pay, loans, personal
  and ID details, invoices, payments, rate cards and order fees, the database enforces it too, so
  a bug cannot leak them. A role change takes effect on the person's next click.
- **The Owner can never be locked out**: one Owner role always holds everything, and the last
  Owner cannot be removed.

### The five biggest problems found (details in section 3)

1. **Three permission systems that do not match.** The screens check 9 seed words in 113 places
   plus 21 named constants. The backend checks 81 keys in 322 places. `web/server` has 14 guards
   of its own. `serverCaps.ts:3-10` converts between them, and `web/CLAUDE.md:362-371` describes
   that conversion differently from the code.
2. **Live bug: every server Staff account is shown as a Lead.** Every role on the server holds
   `orders.view` (migration 0030). `serverCaps.ts:4` turns it into the screens' `all`. So every
   server Staff gets the Dashboard, Intake, Reports and Attendance menus, the "Lead" label and the
   `/dash` landing (`serverCaps.ts:23-37`). `tests/lib/serverCaps.test.ts` pins this behaviour.
   The backend still filters the data, so nothing leaks. **Fixed first, in P1.**
3. **One word guards unrelated things.** `pricing` gates 43 checks plus 7 constants (money of
   every kind, and it hides "My payslips" from admins, `permissions.ts:88`). `all` gates 40 checks
   plus 4 constants, including HR decisions and county edits.
4. **Each layer gives the same action to a different word.** Deciding leave takes `assign` in the
   seed, `people` in `web/server` and `leave.approve` in the backend. Loans take `pricing` in the
   seed and in `web/server`, and `loans.approve` in the backend. Counties take `all` in the seed
   and `counties.manage` in the backend. There are two different `ADMIN_FLOOR`s (`org.ts:55`,
   `roles.ts:11`).
5. **Scope is hand-written about 8 times, slightly differently each time** (`visible_orders`,
   leave and attendance `visible_people`, the staff `personal()`, loans, petty cash). RLS is
   tenant-only, so a forgotten filter on pay would leak pay.

Also: `export` (`org.ts:51`) and `override` (`org.ts:52`) are never checked. Custom permissions
(`sys: false`) can be granted, but nothing reads them. The "round" and "manage" in the brief are
not capabilities: `'round'` is SVG `strokeLinecap`, and `'manage'` is a local alias in
`invoiceBook.ts:33`.

---

## 2. What the owner will see

**Company › Roles** lists the roles with how many people hold each. "New role" asks: *Start from
a template* (the nine) or *Start empty*. Every role has *Copy*.

**Example: making an "HR approver"** (someone who approves leave and attendance company-wide but
never sees pay):

1. *New role → Start from template → HR*, name it "HR approver".
2. The editor shows one row per area:

   | Area | Level | Scope |
   | --- | --- | --- |
   | Attendance | **Work** (see, approve) | Company |
   | Leave | **Work** (see, approve) | Company |
   | Payroll | ~~Manage~~ → **None** | — |
   | Loans | ~~Settings~~ → **None** | — |
   | Hiring | ~~Manage~~ → **None** | — |
   | People | **View** | Company |
   | everything else | None | |

3. The **Sensitive** box under the areas shows the switches the template had on: *See personal
   details*, *Reveal ID numbers*, *Export payroll files*. They are turned off here, and *See pay*
   disappears with Payroll = None.
4. On the right, **"People with this role can…"** reads: *See every person's staff record. See
   everyone's attendance and leave. Approve attendance corrections, overtime, swaps and leave
   requests (never their own).* And underneath: *Everyone also has self-service: their own
   profile, punch, requests and payslips.*
5. *Advanced* on Attendance shows the four permissions with a switch and scope each, in case you
   want "approve, but not edit rosters". Changing one marks the area row **Custom**.
6. **Save** shows the impact first: *New role, 0 people. Nothing changes until you give it to
   someone.* Saving asks you to confirm it is you (passkey or code) and for a short reason.
7. On **Priya R's** person page: *Role: Processor*. *Add a second role → HR approver, until
   30 Nov* (cover while the HR manager is away). The impact preview says *Priya gains: approve
   leave and attendance (company)*. On 30 Nov the second role ends by itself, Priya and you get a
   notice, and the role's history shows it.
8. Priya's page has **Effective access**: each thing she can do, the scope, and the role it comes
   from (Processor, or HR approver until 30 Nov).

You cannot give anything you do not hold yourself, at a wider scope than you hold it. The Owner
role cannot be edited or left empty.

---

## 3. Inventory of today

### 3.1 Front end, seed path (9 capabilities, `web/src/data/org.ts:43-53`)

Paths are relative to `web/src/`. Counts are literal checks plus named constants.

| Cap | Checks | Where (file:line) | What it actually protects |
| --- | --- | --- | --- |
| `pricing` | 43 + 7 | Nav `org.ts:91-114`; `RequireCap` on `LeadsPage.tsx:149`, `NewLeadPage.tsx:306`, `LeadDetailPage.tsx:297`, `InvoicingPage.tsx:310`, `ClientsPage.tsx:8`, `ClientDetailPage.tsx:376`; `leads.ts:18` (20, 52); `clients.ts:6` (12, 25; `prefixes.ts:25`; `palette.ts:27,66`); `invoiceWrites.ts:10` (13, 39, 65); `loanStore.ts:9` (73, 110); `payruns.ts:17` (58); `company.ts:8` (18); `pettyStore.ts:7` (9); `orderWrites.ts:217`; `payrollFiles.ts:39`; `permissions.ts:88`; display in `OrderDetailPage.tsx:82,84,219,290`, `OrdersPage.tsx:203`, `NewOrderPage.tsx:49`, `useOrderFlows.tsx:123`, `CommitmentReportPage.tsx:134`, `ReportsPage.tsx:36,37,114`, `Received.tsx:37`, `reportTabs.ts:15`, `LeadsPage.tsx:120,126`, `LeadsView.tsx:56`, `LeadForm.tsx:55`, `ClientDetailPage.tsx:59,187`, `ClientForm.tsx:116,136`, `ClientList.tsx:23`, `useClientEditor.tsx:43`, `CompanyTab.tsx:36`, `PayrollTab.tsx:80`, `LoansPage.tsx:58`, `LoanDetailPage.tsx:56`, `PayrollPage.tsx:267`, `PayslipsPage.tsx:120`, `PayslipDetailPage.tsx:53,68`, `PettyCashPage.tsx:333`, `SignOutCard.tsx:59`, `useBookServer.ts:59` | Deal values, fees, costs, rates, invoices, payments, loans, pay runs, payslips, pay settings, petty cash, revenue, My payslips |
| `all` | 40 + 4 | Nav (`permissions.ts:86,89,99`); `orders.ts:157,189`; `statusMoves.ts:35,39-64`; `orderWrites.ts:41,52`; `ratings.ts:37`; `timeclock.ts:31` (95, 129); `overtime.ts:13` (34); `qcRules.ts:11` (14); `counties.ts:29` (40, 46; `CountiesPage.tsx:49,51`); `RequireCap.tsx:14`; `NotFound.tsx:11,12`; `credentials.ts:17`; `AppShell.tsx:162`; `LeaveCalendarPage.tsx:82,165`; `LeavePage.tsx:58,126,137`; `AttendancePage.tsx:184`; `CompanyPage.tsx:49` (Roles tab `isAdmin`); `PersonDetailPage.tsx:115`; `DashboardPage.tsx:288`; `IntakePage.tsx:178`; `OrdersPage.tsx:96,258,307`; `CommitmentReportPage.tsx:46,72,86`; `ReportsPage.tsx:131`; `TopBar.tsx:43`; `Status.tsx:88` | Every order, create, cancel, header edit, any move, rate any stage, counties, QC rules, attendance and overtime decisions, Reports, Dashboard, colleagues' leave and attendance |
| `assign` | 13 + 4 | `orderWrites.ts:157,201,254`; `OrderDetailPage.tsx:133,136,235`; `OrdersPage.tsx:390`; `AssignmentPage.tsx:99`; `rules.ts:14` (23); `levels.ts:56` (58); `leaveStore.ts:29` (56); `personDetail.ts:34` (42, 50); `LeavePage.tsx:78,258,292`; `MyPerformancePage.tsx:261,328` | Assigning, rules, levels, **leave decisions**, a colleague's performance |
| `people` | 9 + 5 | `permissions.ts:52` (78; `personDetail.ts:41-50`; `payrollFiles.ts:41`); `leaveStore.ts:30` (36, 74, 84, 103); `company.ts:9` (42, 64); `hiring.ts:10` (12); `timeRules.ts:13`; `credentials.ts:17`; `SecurityPage.tsx:192`; `CompanyPage.tsx:64`; `OnboardingPage.tsx:89`; `LeavePage.tsx:57,304`; `RecruitmentPage.tsx:219`; `MyWorkPage.tsx:223` | Staff, roles, departments, personal details, IDs in payroll files, leave policy, time rules, company profile, hiring |
| `config` | 2 + 2 | `company.ts:10` (`naming.ts:29`, `statuses.ts:26,40,58`, `turnaround.ts:16`); `counties.ts:30` (50); `IntegrationsPage.tsx:81`; `IntakePage.tsx:142` | Statuses, stage names, SLA, link types, integrations |
| `qc` | 2 | `ratings.ts:31`, `OrderDetailPage.tsx:255` | QC ratings within the pairing rule |
| `own`, `export`, `override` | 0 | `org.ts:44,51,52`; `serverCaps.ts:9,17` | nothing |

Role rules: `roles.ts:13-31` (`saveRole` adds `ADMIN_FLOOR` to `admin`), `roles.ts:33-44`
(`removeRole` moves members to `staff` without asking), `permissions.ts:56-70` (`grantRefusal`).

### 3.2 Front end, server path

Server-backed groups read backend keys with `held.includes(...)` (`useBookServer.ts:48,52`,
`useSlaServer.ts:36`, `useLeadsServer.ts:35`, `usePayrollServer.ts:32`, `invoiceBook.ts:33-37`).
Words come from `capWords.ts:3-63`. `serverCaps.ts:3-10` derives the seed words: `all` from
`orders.view` (**the bug**), `assign` from `assign.view`, `qc` from `quality.rate(.own)`,
`config` and `people` from other keys, `export` from `company.manage`. `pricing` is passed
through unchanged.

### 3.3 `web/server` (prototype, deleted by BE-33)

`needs('config')` `routes/config.ts:17,70`; `needs('all')` `routes/hrms.ts:20`; `has('people')`
`hrms.ts:44`; `needs('people')` `hrms.ts:69` (leave decisions), `:253`; `needs('pricing')`
`hrms.ts:93,128,196,227,240`, `business.ts:9,16,39`; `has('pricing')` `hrms.ts:101,149`,
`production.ts:19`; `has('all')` `production.ts:60,78`; `needs('assign')` `production.ts:118`.
Caps are seeded from `ROLELIST` (`db/seed.ts:68-81`). RLS is tenant-only (`db/rls.sql`).

### 3.4 Backend

- 81 catalog keys (`capabilities`, added by migration with `default_roles`, `helpers.py:92`).
  Built-in roles `admin`, `lead`, `staff` (`0011_permissions.py:44`). Grants go to a role, a
  department or a person, allow or deny; any deny wins (`effective_capabilities`, `0011:93`).
- `ctx.require()` in 322 places over 77 keys (`core/context.py:105`). 4 more keys are read only as
  `"x" in ctx.capabilities`. `pricing` is one backend key too (`orders/service.py:212,222`,
  `invoices/*` 10 sites, `reports/rules.py:81,96`, `reports/queries.py:140,248`,
  `leads/service.py:57`).
- Hand-written scope: `orders/loading.py:33-39`; `leave/loading.py:108-116`;
  `attendance/loading.py:255-264`; `loans/queries.py:86-112`; `staff/loading.py:72-77`;
  `petty_cash/service.py:173`; `orders/service.py:363,453`.
- Floors: `core/floors.py` (`own_request`, `own_box`, `hard_block`), `permissions.beyond_own` and
  `last_manager` (`permissions/rules.py:27-48`), step-up on changes, passkey-only keys, and 13
  keys blocked in support sessions (`context.py:18-34`).
- One role per account (`membership.py:110-116`). `remove_role` moves members to `staff`
  (`service.py:232-259`). `MeOut.capabilities: string[]` (`contracts/openapi.yaml:36409`).

### 3.5 Mismatches

| Action | Seed UI | `web/server` | Backend |
| --- | --- | --- | --- |
| See every order | `all` | `all` | `orders.view.all` |
| Decide leave | `assign` | `people` | `leave.approve` (department) |
| Decide attendance or overtime | `all` | — | `attendance.approve_*` (department) |
| Decide a loan | `pricing` | `pricing` | `loans.approve` |
| Edit counties | `all` | — | `counties.manage` |
| Rate any stage | `qc` + `all` | — | `quality.rate` |
| See invoices | `pricing` | `pricing` | `invoices.view` + `pricing` |
| See pay | `pricing` | `pricing` | `payroll.view` / `people.pay.view` |
| Roles tab editable | `all` (`CompanyPage.tsx:49`) | — | `permissions.manage` |
| Export | nothing | nothing | `reports.export`, `company.export` |

---

## 4. Self-service and the permission catalogue

### 4.1 Self-service (built in, not in any role)

Every **active** account has these, whatever its role. A disabled, invited or left account has
nothing.

| Self-service | Replaces today's |
| --- | --- |
| Own profile, sessions, second factors, sign-in history, email change | (no key) |
| Punch in and out; ask for corrections, overtime and swaps; own attendance and late marks | `attendance.punch` |
| Ask for leave; own balances, requests and comp-offs | `leave.request` |
| Ask for a loan or advance; own loans and recovery | `loans.request` |
| Own published payslips and own pay summary | `payslips.own` |
| Own QC ratings and performance (How I'm doing) | `quality.own` |
| Stages placed on me (My work list) | `assign.own` |
| Own notifications and the sidebar counts for what I can see | `notifications.own`, `badges.view` |
| Own data requests | `privacy.request` |

Reference reads every member also has: colleagues' names and departments (pickers),
departments, statuses and stage names, holidays, counties and link health, the company name.
These replace `counties.view`, `company.view`, `departments.view` and `settings.workflow.view`.

Backend: `ctx.require_self()` (an active member acting on their own record) and
`ctx.require_member()` (reference reads) join `ctx.require()`. The architecture test accepts any
of the three as a function's first call.

### 4.2 Catalogue

Scopes are **O** own, **D** department, **C** company; each permission lists the scopes the editor
offers. **S** = sensitive: a separate switch in the editor (section 6.3), step-up to grant, listed
first in impact previews. **Step** = the action itself needs a step-up; **PK** = passkey session.
**Lvl** = the area level that first includes it (V View, W Work, M Manage, St Settings; "sw"
= a switch only).

#### Production

| Permission | Plain meaning | Scopes | Lvl | S | Notes |
| --- | --- | --- | --- | --- | --- |
| `orders.view` | See orders, stages and history | O D C | V | | O = I hold or finished a stage; C replaces `orders.view.all` |
| `orders.work` | Notes, documents, findings on the order's current stage | O D C | W | | O = I hold the current stage |
| `orders.move` | Move an order between statuses | O D C | W | | O = move on from a stage I hold (was `orders.move.own`) |
| `orders.edit` | Change an order's details | D C | M | | |
| `orders.cancel` | Cancel an order | D C | M | | |
| `orders.reopen` | Reopen a sent order | D C | M | | |
| `orders.create` | Take in a new order (form, intake) | C | M | | |
| `orders.backdate` | Create an order received over a week ago | C | M | | |
| `orders.fees` | See fees and price build-ups; add costs | D C | sw | S | |
| `orders.override` | Lift a soft block on an order write, with a reason | C | sw | S | Step. Finishing a stage nobody holds (decision 27), Sent without a required rating, Sent from a stage not held. Never a hard floor. A reason of at least 10 characters goes to `order_events` and the audit log |
| `orders.export` | Download the orders list | O D C | sw | S | rows limited to the view scope |
| `quality.view` | See colleagues' ratings and quality statistics | D C | V | | own is self-service |
| `quality.rate` | Rate a stage | O D C | W | | O = the stage my QC stage checks; self-review is always refused |
| `quality.settings` | Change how QC is scored | C | St | | |
| `assign.view` | See the assignment board, exceptions, capacity | D C | V | | |
| `assign.manage` | Place and reassign; override soft blocks with a reason | D C | M | | |
| `assign.settings` | Rules, levels, coverage, engine | C | St | | |
| `reports.view` | Dashboard and Reports | D C | V | | aggregates count only rows in scope (5.4) |
| `reports.export` | Download a report | D C | sw | S | |

#### Business

| Permission | Plain meaning | Scopes | Lvl | S | Notes |
| --- | --- | --- | --- | --- | --- |
| `leads.view` | See leads, contacts, activity | O D C | V | | O = `leads.owner_id` is me |
| `leads.manage` | Create, change, win, lose; import at C | O D C | W | | |
| `leads.value` | See and set deal values; pipeline totals | O D C | sw | S | |
| `leads.export` | Download leads | O D C | sw | S | |
| `clients.view` | See clients and products | C | V | | |
| `clients.manage` | Create and change clients, products, prefixes | C | M | | |
| `clients.rates` | See rate cards; look up prices | C | sw | S | |
| `clients.rates_edit` | Change rate cards | C | sw | S | |
| `invoices.view` | See invoices, the matrix, unbilled orders | C | V | S | the whole area is sensitive |
| `invoices.payments` | Record payments | C | W | S | |
| `invoices.manage` | Draft, issue, send, void; credit notes | C | M | S | |
| `invoices.export` | Download invoices | C | sw | S | |

#### HRMS

| Permission | Plain meaning | Scopes | Lvl | S | Notes |
| --- | --- | --- | --- | --- | --- |
| `attendance.view` | See colleagues' attendance, rosters, late logins | D C | V | | |
| `attendance.approve` | Decide corrections, overtime, swaps; waive late marks | D C | W | | merges 3 keys; the own-request floor applies |
| `attendance.roster` | Edit rosters | D C | M | | |
| `attendance.settings` | Sites, shifts, attendance and overtime rules | C | St | | |
| `leave.view` | See colleagues' leave, calendar, patterns | D C | V | | |
| `leave.approve` | Decide leave | D C | W | | the own-request floor applies |
| `leave.manage` | Adjust balances; file leave for someone else | D C | M | | |
| `leave.settings` | Policy, kinds, cover rules | C | St | | |
| `pay.view` | Everyone's salary, CTC history, payslips, register, month cost | C | V | S | Owner and HR only (decided) |
| `payroll.prepare` | Prepare runs, statutory rates, pay settings, full and final | C | W | S | |
| `pay.edit` | Set CTC, pay details, tax regime | C | W | S | Step |
| `payroll.publish` | Publish payslips; mark a settlement paid | C | M | S | Step, PK |
| `payroll.approve` | Approve a run or a settlement | C | sw | S | Step, PK; separation of duties (decision 33) |
| `payroll.export` | Payroll and statutory files | C | sw | S | with IDs also needs `people.reveal_ids` |
| `loans.view` | See everyone's loans and recovery | C | V | S | |
| `loans.approve` | Decide loans; pause and resume recovery | C | M | S | Step, PK; own-request floor |
| `loans.settings` | Loan and advance policy | C | St | S | |
| `petty.view` | Boxes, ledger, counts | O C | V | S | O = boxes I keep |
| `petty.record` | Vouchers and top-ups | O C | W | S | |
| `petty.count` | Count a box blind | C | M | S | own-box floor |
| `petty.manage` | Open, change, retire boxes | C | M | S | |
| `hiring.view` | Openings and candidates | D C | V | | D = openings of my departments |
| `hiring.manage` | Manage openings, move candidates | D C | M | | |

#### People, company, access and security

| Permission | Plain meaning | Scopes | Lvl | S | Notes |
| --- | --- | --- | --- | --- | --- |
| `people.view` | Staff records (employment, role, work contact) | D C | V | | |
| `people.manage` | Add, change, invite, disable, import staff | D C | M | | |
| `departments.manage` | Departments | C | St | | |
| `people.personal` | Personal email, phone, address, date of birth, emergency contacts | D C | sw | S | decision 36 |
| `people.reveal_ids` | Reveal PAN, Aadhaar, UAN, ESIC, bank | C | sw | S | Step; security event |
| `counties.manage` | Counties, links, the link check | C | M | | |
| `settings.edit` | Statuses, stage names, SLA, budgets, promise rules, integrations, link types | C | St | | |
| `company.edit` | Profile, holidays, date format | C | St | | |
| `company.export` | Export all company data | C | sw | S | Step, PK |
| `roles.view` | Roles, who holds them and why | C | sw | S | |
| `roles.manage` | Create, change, copy, delete roles; give people roles | C | sw | S | Step, PK |
| `audit.view` | Audit log; security alerts | C | sw | S | |
| `privacy.manage` | Process data requests; retention | C | sw | S | |
| `security.sessions` | Sign out someone else's sessions | C | sw | S | |
| `security.factors` | Reset someone's second factors | C | sw | S | Step, PK |
| `security.sign_in` | Company sign-in policy | C | sw | S | Step, PK |
| `security.support` | Allow time-boxed platform support access | C | sw | S | Step, PK |

**Total: 71 permissions** (19 Production, 12 Business, 23 HRMS, 17 People and company). An
action's **implied view** is turned on with it at the same scope. For `quality.rate` and
`orders.work`/`move` the implied view is `orders.view`.

### 4.3 Outside tenant RBAC

- **Platform operators** use `/platform` with platform accounts and passkeys. They hold no tenant
  role. `platform.impersonate` becomes a platform-account flag and never appears in a company
  editor.
- **Support sessions** act as the target minus a blocked list. Today's 13 keys are kept under
  their new names, plus `pay.view`, `people.reveal_ids`, `people.personal` and every export
  (decision 37).
- **Jobs** run as a system actor. The scope filter and the sensitive policies treat it as
  company, and only `core/jobs.py` may set it.

---

## 5. Scope model

### 5.1 Definitions

My departments = my `department_members` rows. A person in two departments has both, and
department scope is their union (today's leave and attendance behaviour). A grant at scope X
covers a record when:

- **own**: I am one of the record's people;
- **department**: the record is tied to one of my departments, as below;
- **company**: always.

| Record | Its people (own) | Department scope |
| --- | --- | --- |
| Order (and its stages, events, notes, documents, ratings) | assignee or finisher of any stage | see 5.2 |
| Lead | `owner_id` | the owner is in my department |
| Staff record, personal details | the person | the person shares a department with me |
| Attendance, leave, comp-off, overtime | the person | the person shares a department with me |
| Opening, candidate | the hiring manager | `openings.department_id` is mine |
| Petty-cash box and vouchers | the custodian | not offered |
| Clients, invoices, rate cards, pay, loans | — | company-only permissions |

### 5.2 Orders at department scope

Every order gets all five stage rows when it is created (`orders/service.py:135-144`), and a
stage belongs to the department whose `code` equals the stage. An order is in my department scope
when, for one of my pipeline departments *d*:

- **(a) work at or ahead of d**: the order is open (not `sent` or `canceled`) and its *d* stage
  is not `finished` (the order is at that stage now, or still due to reach it); or
- **(b) history**: its *d* stage is `finished` and was finished by someone who is a member of
  *d*.

```sql
EXISTS (
  SELECT 1 FROM order_stages s
   WHERE s.tenant_id = o.tenant_id AND s.order_id = o.id
     AND s.stage = ANY (:my_stage_codes)
     AND (   (o.status_code NOT IN ('sent', 'canceled') AND s.status <> 'finished')
          OR (s.status = 'finished'
              AND (s.stage, s.finished_by_id) IN (SELECT code, account_id FROM :my_department_members))))
```

`:my_stage_codes` and `:my_department_members` (pairs of department code and member account) are
computed once per request. Consequences, stated plainly: Typing sees open orders before or at
Typing and the orders Typing finished, but not cancelled or sent orders it never worked. Search
finishes nearly every order, so its history (b) is nearly every order; that is what "orders
Search worked" means. A department with no pipeline stage (Doc Req) has no orders at department
scope; decision 40 asks what it should see.

### 5.3 Combining two roles

With a second role (6.1), each permission takes the **widest** scope either role gives (own <
department < company), and the permission set is the union. There are no deny grants.

### 5.4 Reports

A report counts only rows the viewer could open: its base query runs through the same scope
filter (7.3) under `reports.view`'s scope intersected with the record's own view (orders reports
use `orders.view`, quality uses `quality.view`, revenue also needs `orders.fees` at C and
`invoices.view`). The screen says "Showing: your departments".

---

## 6. Roles

### 6.1 The model (decided, answer A)

- **Self-service** for every active person (4.1).
- **One primary job role per person** (required). The role editor and the staff form default to
  one.
- **At most one additional role**, optional, for someone who does two jobs or covers for someone.
  It may have an **end date** (`role_members.ends_at`). The primary role has none.
- **Effective access** on the person page lists every permission, its scope and the role that
  gives it, with end dates.
- **No per-person or per-department grants, no denies** (settles decision 29). Today's backend
  person and department grants and denies are removed (7.2).

### 6.2 Rules

| Rule | Detail |
| --- | --- |
| Roles are data | Name, description, grants (permission → scope), `template_key`/`template_version` (information only), `reviewed_at`. No code reads a role name or id |
| Owner floor | One role per company has `is_owner` (unique partial index). It holds every permission at its widest scope, including future ones. Its grants are not editable; its name is. It cannot be deleted, and it cannot be given with an end date. The last person holding it cannot be removed, disabled or moved off it (409 `roles.last_owner`, replacing `last_manager`). Only an Owner makes an Owner |
| Only what you hold | A change is refused (403 `permissions.beyond_own`) if it would grant a permission, or a wider scope, than the editor holds. That covers role edits, creating, copying, giving a person a role and setting an end date. Taking away also needs holding it |
| Your own access | A change removing the editor's own `roles.manage` asks for an explicit confirm. The Owner floor guarantees someone can always undo it |
| Deleting a role in use | Asks which role its people move to, bounded by "only what you hold", with the impact. Never moves anyone silently |
| Temporary access | `ends_at` on an additional role. It is ignored at resolve time once past, so access ends on time even if a job is late. An hourly job `permissions.expire_roles` deletes the expired row, writes `permission_events` (`role_expired`) and notifies the person and the assigner |
| Step-up and reason | Every role or membership change (as today, `permissions/service.py:57`) |
| Audit | `permission_events` with who, reason, gained and lost per person, plus the audit log |
| No free-text permissions | The seed's `sys: false` permissions go (decision 39) |

### 6.3 Role editor: areas first, details on demand

Each area row has a **level** and a **scope**. Levels are cumulative. A level grants the listed
permissions at the row's scope, clipped to each permission's allowed scopes: a permission whose
allowed scopes are all wider than the row's is left off (so "Orders, Manage, Department" leaves
out `orders.create`), and *Advanced* says why. Sensitive permissions are never part of a level;
they are switches, shown in a separate **Sensitive** box per area. *Advanced* per area lists its
permissions, each with a switch and a scope. Any deviation marks the row **Custom**.

| Area | View | Work adds | Manage adds | Settings adds | Sensitive switches |
| --- | --- | --- | --- | --- | --- |
| Orders | `orders.view` | `orders.work`, `orders.move` | `orders.edit`, `.cancel`, `.reopen`, `.create`, `.backdate` | — | `orders.fees`, `orders.override`, `orders.export` |
| Quality | `quality.view` | `quality.rate` | — | `quality.settings` | — |
| Assignment | `assign.view` | — | `assign.manage` | `assign.settings` | — |
| Reports | `reports.view` | — | — | — | `reports.export` |
| Leads | `leads.view` | `leads.manage` | — | — | `leads.value`, `leads.export` |
| Clients | `clients.view` | — | `clients.manage` | — | `clients.rates`, `clients.rates_edit` |
| Invoices (S area) | `invoices.view` | `invoices.payments` | `invoices.manage` | — | `invoices.export` |
| Attendance | `attendance.view` | `attendance.approve` | `attendance.roster` | `attendance.settings` | — |
| Leave | `leave.view` | `leave.approve` | `leave.manage` | `leave.settings` | — |
| Payroll (S area) | `pay.view` | `payroll.prepare`, `pay.edit` | `payroll.publish` | — | `payroll.approve`, `payroll.export` |
| Loans (S area) | `loans.view` | — | `loans.approve` | `loans.settings` | — |
| Petty cash (S area) | `petty.view` | `petty.record` | `petty.count`, `petty.manage` | — | — |
| Hiring | `hiring.view` | — | `hiring.manage` | — | — |
| People | `people.view` | — | `people.manage` | `departments.manage` | `people.personal`, `people.reveal_ids` |
| Company | — | — | `counties.manage` | `settings.edit`, `company.edit` | `company.export` |
| Access and security | switches only | | | | `roles.view`, `roles.manage`, `audit.view`, `privacy.manage`, `security.sessions`, `.factors`, `.sign_in`, `.support` |

Also in the editor:

- **"People with this role can…"**: plain sentences built from the registry wording, plus the
  self-service line.
- **Who has this role**, with end dates.
- **Impact before saving** from `/api/permissions/changes/preview` ("Ravi K loses: see invoices;
  narrows: see orders company → department"), sensitive changes listed first.
- **History**: `permission_events` for the role.
- **New permissions** from a later release arrive **off** in every custom role, with a **New** chip
  (`capabilities.added_in` is newer than `roles.reviewed_at`) until someone saves the role.

### 6.4 Templates are versioned

`role_templates (key, version, name, description, areas jsonb, switches jsonb)` is global and
written only by migrations, like `capabilities`. A migration adding a permission inserts it into
`capabilities` (with `area`, `level`, `scopes`, `sensitive`, `needs_passkey`, `added_in`), bumps
the templates that should have it, and grants it to **no existing company role** (the Owner has it
implicitly). This replaces `default_roles` and `add_capabilities()`'s grant to existing roles
(`helpers.py:108-122`). Provisioning creates roles from the current template versions.

### 6.5 Starter templates

Areas: level and scope (V, W, M, St with O, D or C). The Owner holds everything and is left out.

| Area | Admin | Ops manager | Team lead | Processor | QC | Sales | Accounts | HR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Orders | M C | M C | M D | W O | W O | V C | V C | — |
| Quality | St C | St C | W D | W O | W O, view D¹ | — | — | — |
| Assignment | St C | St C | M D | — | — | — | — | — |
| Reports | V C | V C | V D | — | — | — | V C | — |
| Leads | W C | — | — | — | — | W O | V C | — |
| Clients | M C | V C | — | — | — | V C | M C | — |
| Invoices | — | — | — | — | — | — | M C | — |
| Attendance | V C | M C | M D | — | — | — | — | St C |
| Leave | V C | W C | W D | — | — | — | — | St C |
| Payroll | — | — | — | — | — | — | — | M C |
| Loans | — | — | — | — | — | — | — | St C |
| Petty cash | — | — | — | — | — | — | M C | — |
| Hiring | V C | — | V D | — | — | — | — | M C |
| People | St C | V C | V D | — | — | — | — | St C |
| Company | St C | St C | — | — | — | — | — | — |

¹ QC is Processor plus department quality statistics (an *Advanced* change, shown as Custom).
Processor can also rate the stage their QC stage checks, because a processor may hold a QC stage.

Sensitive switches (on = ✓, with scope where it varies):

| Switch | Admin | Ops mgr | Team lead | Processor | QC | Sales | Accounts | HR |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `orders.fees` | | | | | | | ✓ C | |
| `orders.override` | | | | | | | | |
| `orders.export` | ✓ C | ✓ C | ✓ D | | | | ✓ C | |
| `reports.export` | ✓ C | ✓ C | | | | | ✓ C | |
| `leads.value` | | | | | | ✓ O | ✓ C | |
| `leads.export` | | | | | | | ✓ C | |
| `clients.rates` | | | | | | ✓ | ✓ | |
| `clients.rates_edit` | | | | | | | ✓ | |
| `invoices.export` | | | | | | | ✓ | |
| `payroll.approve` | | | | | | | | |
| `payroll.export` | | | | | | | | ✓ |
| `people.personal` | | | | | | | | ✓ C |
| `people.reveal_ids` | | | | | | | | ✓ |
| `company.export` | | | | | | | | |
| `roles.view` | ✓ | | | | | | | ✓ |
| `roles.manage` | ✓ | | | | | | | |
| `audit.view`, `security.*` (4) | ✓ | | | | | | | |
| `privacy.manage` | ✓ | | | | | | | ✓ |

Notes: Admin runs the system and holds no money (decision 35). Admin holds `roles.manage` but
cannot make someone HR, because Admin does not hold `pay.view`. That is how "Admin does not see
pay unless also given HR" holds. HR prepares and publishes payroll, and the Owner approves it
(6.6). `orders.override`, `payroll.approve` and `company.export` stay with the Owner.

### 6.6 Separation of duties (decision 33)

| Pair | Proposal |
| --- | --- |
| Prepare vs approve a pay run | Approver ≠ whoever prepared or last changed the run: a 4th floor `own_work` in `core/floors.py`. Recommended **on** |
| Request vs decide leave, attendance, a loan | Already the `own_request` floor |
| Keep vs count a petty-cash box | Already the `own_box` floor |
| Issue vs record payment on an invoice | Recommended **off** |

---

## 7. Enforcement

### 7.1 One resolver

```
roles ─ role_grants (role_id, permission, scope)        role_members (account, role, ends_at)
                      └──────────────► effective_grants view ◄──────────┘
                    is_owner ⇒ every permission at widest; widest scope across ≤ 2 live roles
                 ┌───────────────────────────┴───────────────────────────┐
     Python ctx.grants (per request)                         SQL app_scope(perm) (sensitive RLS)
     API guard, shared scope filter, MeOut
```

- `grants` becomes role-only, allow-only, with a `scope`. `effective_grants` (`security_invoker`)
  ignores `ends_at <= now()`.
- `permissions.capabilities_of` returns `{perm: scope}` once per request, as today (nothing is
  cached across requests or in the token). `ctx.require(perm)`, `ctx.require(perm, at=Scope.C)`,
  `ctx.scope(perm)`, `ctx.require_self()`, `ctx.require_member()`. The passkey hold-back and the
  support block apply per key, unchanged.

### 7.2 Contract (backend owns `contracts/openapi.yaml`)

- `GET /api/permissions/catalogue`: every permission with `area`, `level`, `scopes`, `sensitive`,
  `needs_passkey`, `added_in`, wording, and the area and level table. The web **generates** its
  registry from it.
- `MeOut` adds `grants: {perm: scope}`, `roles: [{id, name, ends_at}]` and `access_version`
  (7.5). `capabilities: string[]` stays during the compatibility window, holding old key names.
- Role endpoints: `/permissions/templates`; `/roles/add` with `from_template` or `copy_of`;
  `/roles/{id}/remove` with `move_to`; membership changes take `ends_at`;
  `/permissions/accounts/{id}` returns effective access with sources.

### 7.3 API: one shared scope filter

`permissions.scoped(ctx, perm, kind) -> ColumnElement[bool]`. `kind` is a registered record kind
that declares its people expression and its department expression (5.1, 5.2). It is used by every
list, detail, count, badge, export, report and lock (`lock_order` and the rest). It **replaces**
`visible_orders`, the two `visible_people`, the staff `personal()`, and the loans, petty-cash and
order-service checks. A grep test fails on any new hand-written scope. Action scope ("may I move
*this* order?") uses `permissions.covers(ctx, perm, record)`, the same rules in Python, because
someone may see an order at C and move it only at O.

### 7.4 Postgres: tenant everywhere, scope for sensitive data only (answer D)

`tenant_isolation` stays on every company table. In addition, **only these tables** carry a
`RESTRICTIVE` policy (ANDed with tenant isolation, false by default), written by
`helpers.sensitive_policy()`:

| Data | Tables | Rows visible when |
| --- | --- | --- |
| Pay, payslips, CTC | `staff_pay`, `staff_ctc_history`, `payroll_runs`, `payroll_payslips`, `payroll_adjustments`, `payroll_settlements`, `payroll_documents`, `payroll_declarations`, `payroll_exports` | `pay.view` C; or the row is mine (payslips only once their run is published); `staff_pay` also for `people.reveal_ids` |
| Loans | `loans` and their schedule and events | `loans.view` C, or the borrower is me |
| Personal and ID details | new `staff_personal` (the 6 personal columns moved out of `staff_members`, `models.py:146-151`); IDs already in `staff_pay` | `people.personal` at C, or at D with a shared department; or my own row |
| Invoices, payments, rate cards | `invoices*`, `payments`, `credit_notes`, `rate_cards*` | `invoices.view` / `clients.rates` |
| Order fees and costs | new `order_prices` (`fee`, `fee_breakdown` moved out of `orders`), `order_costs` | `orders.fees` |

Policies call `app_scope(perm)`, a `STABLE` invoker function reading `effective_grants` for
`app.user_id`, wrapped as `(SELECT app_scope('x'))` so it runs once per query. The database does
not trust a list sent by Python.

```sql
CREATE POLICY sensitive_read ON payroll_payslips AS RESTRICTIVE FOR SELECT USING (
  (SELECT app_scope('pay.view')) = 'company'
  OR (staff_member_id = (SELECT app_my_staff_id())
      AND EXISTS (SELECT 1 FROM payroll_runs r WHERE r.id = run_id AND r.status = 'published')));
CREATE POLICY sensitive_write ON payroll_runs AS RESTRICTIVE FOR ALL
  USING ((SELECT app_scope('pay.view')) = 'company')
  WITH CHECK ((SELECT app_scope('payroll.prepare')) = 'company'
           OR (SELECT app_scope('payroll.publish')) = 'company'
           OR (SELECT app_scope('payroll.approve')) = 'company');
```

Two columns move out to make row policies possible, because a row policy cannot hide one column
per person. Pricing a new order reads rate cards for someone who may lack `clients.rates`, so it
runs through one allowlisted `SECURITY DEFINER` function, `price_order()`, which returns only the
fee it writes into `order_prices`. Jobs set `app.actor = 'system'`, which `app_scope` treats as
company. Support sessions get NULL for blocked keys.

**`ARCHITECTURE.md` impact (smaller than the first draft):**

- §5 Policies gains one paragraph on sensitive tables and `helpers.sensitive_policy()`, and the
  `price_order()` entry in the allowlist.
- §10's "Visibility inside a company … is a query filter (`visible_orders(ctx)`)" becomes "… is
  the shared filter `permissions.scoped()`; row-level security keeps companies apart everywhere
  and also guards the sensitive tables". The rest of §10's permission bullets are renamed per 8.2.

### 7.5 Live propagation

| Where | Rule |
| --- | --- |
| Server | Grants are resolved per request from role rows. A change applies on the person's next API call. Nothing is held in the token |
| Version | `accounts.access_version` goes up on any change to the person's roles, their role's grants or an expiry. Every API response carries `X-Access-Version` |
| Client | On a new `X-Access-Version`, or any 403 `permissions.missing`, refetch `/auth/me` (it already polls every 60 s). `setServerAuthority` then re-renders the nav, and the route guard re-checks the open page (refusal page if lost). Open dialogs on lost data close |
| Caches | Each React Query key carries the permission it needs (`meta.perm`). After a refetch, `removeQueries` drops every query whose permission is no longer held |
| Ctrl K | Searches only sources the person can open (`can()` per source, as `palette.ts:27,66` does for clients) |
| Notifications | Recipients are resolved at send time. The list is filtered again at read time, and links open through the route guard |
| Exports | Checked when requested **and** when downloaded. A file prepared before a demotion cannot be fetched after it |
| Emails | Jobs resolve recipients and their grants at send time. A body never carries money or IDs the recipient lacks |
| PDFs | Generated per request under the same checks (payslip PDF needs self-service or `pay.view`) |
| Toasts | Built from the response, with money parts behind `can()` (existing rule; `check:sensitive` covers it) |
| Audit text | Needs `audit.view`. Old and new values of sensitive fields are masked unless the viewer holds the matching permission |

### 7.6 Step-up and passkeys

Unchanged mechanism (`ctx.require_step_up()`, 5 minutes; `needs_passkey`). The Step and PK
columns in 4.2 are the list. Granting any sensitive permission is a role change and so is already
behind step-up.

### 7.7 Front end

- `can(me, perm, record?)` in `src/domain/auth/permissions.ts` is the only check. Without a
  record it means "held at any scope". With a record it calls `scopeCovers()`, which follows the
  rules of 5.1 and 5.2, and the backend's `covers()` follows the same rules.
- `src/domain/auth/registry.ts` is generated from the catalogue. `PERMS`, `NAVPERM`, both
  `ADMIN_FLOOR`s, `ROLELIST`, `serverCaps.ts` and the `capWords.ts` table go.
- `ROUTE_NEEDS` (Appendix A) is read by the router's `beforeLoad`, `visibleNav()` and the palette.
  The seed (demo, smoke, journeys) uses the nine templates.

---

## 8. Migration

Nothing is live (`docs/STATUS.md`). The compatibility window serves the front end, which migrates
one group at a time, and the dev and demo companies.

### 8.1 Seed capability → new

| Old | New |
| --- | --- |
| `own` | self-service, plus Orders W O and Quality W O |
| `all` | Orders M C, `quality.rate` C, `quality.settings`, `counties.manage`, Attendance W C, Leave V C, Reports V C |
| `assign` | Assignment St C, `leave.approve` C, `quality.view` C |
| `pricing` | `orders.fees`, Leads W C + `leads.value`, Clients M C + rates, Invoices M C, Payroll W C, Loans M C, Petty cash M C |
| `qc` | `quality.rate` O |
| `config` | `settings.edit` |
| `people` | People St C, `roles.*`, `company.edit`, `leave.settings`, `attendance.settings`, Hiring M C |
| `export` | each `*.export` |
| `override` | `orders.override` (Owner) |

### 8.2 Backend key → new

| Old | New | Old | New |
| --- | --- | --- | --- |
| `orders.view` | `orders.view` O | `orders.view.all` | `orders.view` C |
| `orders.move.own` / `orders.move` | `orders.move` O / C | `quality.rate.own` / `quality.rate` | `quality.rate` O / C |
| `quality.view` | `quality.view` C | `assign.rules.manage` | `assign.settings` |
| `pricing` | `orders.fees`, `clients.rates`, `leads.value` (by call site, 3.4) | `payments.record` | `invoices.payments` |
| `rates.view` / `rates.manage` | `clients.rates` / `clients.rates_edit` | `payroll.view` | `pay.view` C |
| `payroll.manage` | `payroll.prepare` | `people.pay.view` | `pay.view` C + `people.reveal_ids` |
| `people.pay.manage` | `pay.edit` | `attendance.approve_*` (3) | `attendance.approve` |
| `attendance.manage` | `attendance.roster` + `.settings` | `leave.manage` | `leave.manage` + `leave.settings` |
| `loans.manage` | `loans.settings` | `petty_cash.*` / `recruitment.*` | `petty.*` / `hiring.*` |
| `permissions.view/manage` | `roles.view/manage` | `company.manage` | `company.edit` |
| `settings.workflow.manage` | `settings.edit` | `dashboard.view` | `reports.view` |
| `auth.sessions.revoke` | `security.sessions` | `auth.second_factors.reset` | `security.factors` |
| `auth.sign_in_policy.manage` | `security.sign_in` | `auth.support_access.manage` | `security.support` |
| `privacy.requests.manage` | `privacy.manage` | `auth.accounts.invite` | `people.manage` |
| `attendance.punch`, `leave.request`, `loans.request`, `payslips.own`, `quality.own`, `assign.own`, `notifications.own`, `badges.view`, `privacy.request` | self-service | `counties.view`, `company.view`, `departments.view`, `settings.workflow.view` | member reads |
| `platform.impersonate` | platform-account flag | others | unchanged name |

During the window `MeOut.capabilities` is computed from `grants` through this table in reverse,
so unmigrated screens and `web/server` keep working. A test pins the reverse map.

### 8.3 Roles per company (decision 38)

| Old | New |
| --- | --- |
| `admin` (Company admin) | **Owner**, so nobody loses access silently. The Owner then moves people to Admin deliberately |
| `lead` | **Team lead** (department scope) |
| `staff` | **Processor** |
| custom role | same name, grants mapped by 8.2. Person and department grants are listed in the migration report and not carried over |

### 8.4 Who loses access (to approve)

Seed demo company (`web/src/data/people.ts`): 26 Staff, 1 Lead, 1 Admin.

| Person | Old → new | Loses |
| --- | --- | --- |
| Harry Whitfield (`hw`) | Company admin → Owner | nothing (gains `orders.override`) |
| Ashok S (`sk`) | Lead → Team lead, D (Typing, Typing QC) | orders outside his departments' scope (5.2); creating and backdating orders; county edits; QC rules; assignment rules and levels; company-wide attendance, leave and reports |
| 26 Staff | Staff → Processor | nothing |
| every server Staff account | wrongly "Lead" today | the wrong menus and label (fixed in P1) |

Backend dev companies: the migration writes a report of every account whose `(permission, scope)`
set shrinks, and the release step prints it. Nothing shrinks silently.

---

## 9. Testing and guarantees

| Guarantee | How | Fails when |
| --- | --- | --- |
| One registry | catalogue → contract → generated `registry.ts` | the generated file is stale |
| No unknown permission | backend literal-in-catalogue test; web repo test over `can(`, `ROUTE_NEEDS` and refusals | a typo or an old key |
| No unused permission | every key appears in a `require` or a `can` on both sides | a permission nothing checks |
| Every route guarded | every `router.tsx` route is in `ROUTE_NEEDS` or the self-service/member list | a new unguarded screen |
| Every write refuses | each exported writer takes an `Actor` and refuses; backend first-call test (`require`, `require_self` or `require_member`) | a write with no check |
| One scope filter | grep test: no `ctx.capabilities` membership test or hand-built visibility outside `permissions.scoped`/`covers` | a new hand-written filter |
| Scope rules | backend tests per record kind × O/D/C × in or out of scope, including 5.2's (a) and (b) and a person in two departments | wrong rows |
| Sensitive RLS | for each table in 7.4: a direct `SELECT` as the app role, **bypassing the services**, returns only allowed rows per role; a catalogue test that each listed table has its restrictive policy | a policy missing or wrong |
| Roles | `last_owner`; beyond-own including scope widening; `ends_at` expiry at resolve time and by the job; two-role union and widest scope; delete with `move_to` | a regression |
| Templates | allowed scopes only; `pay.view` only in HR (and Owner); the level table matches the catalogue | drift from the decisions |
| Live propagation | API test: a grant removed between two requests refuses the second. Web test: a new `X-Access-Version` refetches, drops tagged queries and re-guards the route | stale access |
| Journeys | `journeys.mjs` signs in as each template and walks its menu | a wrong menu |
| Sensitive data | `check:pricing` becomes `check:sensitive`: per switch a pattern (`$` for fees, rates, deal values, invoices; `₹` for pay and loans; ID patterns), signing in as a template without it, over every route, tab, the palette and toasts | a leak |

---

## 10. Risks and how we contain them

| Risk | Containment |
| --- | --- |
| Department-scope queries slow on reports and big lists | One `EXISTS` on `order_stages`, with indexes on `(tenant_id, order_id, stage)` and `(tenant_id, finished_by_id)`. Department inputs are computed once per request. Reports use the same filter on a pre-filtered id set. P2 includes a timing test on the design-scale seed (`--scale design`) |
| Lockout | The Owner floor is in the database (unique `is_owner`, `last_owner` check under the `permissions:<company>` lock). The Owner role has no end date. Platform support can be granted access only by the company (unchanged) |
| Privilege escalation by editing a role | Beyond-own compares permission **and scope**, on edit, copy, create, membership and end date. Changes need `roles.manage`, step-up, a passkey session and a reason. Every change is in `permission_events` and the security log; anomaly alerts already watch permission changes |
| Stale sessions after a change | Grants are resolved per request. `X-Access-Version` refetches the session; caches are dropped by tag; exports are re-checked at download; emails are checked at send |
| Migration shrinks someone's access | Admin → Owner (no loss). The shrink report is printed and approved (8.4). The compatibility window keeps old screens working |
| Sensitive RLS blocks a legitimate path (jobs, order pricing) | The system actor is company-scoped. `price_order()` is the one allowlisted definer. RLS tests per role cover each path |
| Two roles widen access unexpectedly | At most two; the second is optional and can end. Effective access on the person page shows the source of each permission |

---

## 11. Delivery plan

Each phase ships alone and leaves the app working. The backend goes first, and the screens follow
one nav group at a time.

| # | Phase | Changes | Accepted when |
| --- | --- | --- | --- |
| P0 | Open decisions | 31–40 answered | answers recorded |
| P1 | Shared catalogue and the Lead bug | Backend publishes `/api/permissions/catalogue` (new keys, area, level, scopes, sensitive, wording, old → new map) in the contract; web generates `registry.ts` from it. **Fix now**: `serverCaps.ts` derives `all` from `orders.view.all`, not `orders.view`, and the label follows; `tests/lib/serverCaps.test.ts` updated to expect a Staff account with `orders.view` only to be Staff, landing on `/mywork` | contract and registry in sync; a server Staff account shows Staff menus; gates green |
| P2 | Backend scopes and the shared filter | `grants.scope`, role-only allow grants, `roles.is_owner`, `reviewed_at`, `role_members.ends_at` and at most two live roles, `role_templates`, renamed keys (8.2), `effective_grants`, `ctx.scope`/`require_self`/`require_member`, `permissions.scoped`/`covers` replacing the 8 hand-written filters, `MeOut.grants`/`roles`/`access_version` plus legacy `capabilities`, `ARCHITECTURE.md` §10 | backend gate green; scope tests per record kind; the shrink report printed |
| P3 | Sensitive RLS | `staff_personal` and `order_prices` splits, `app_scope`, `helpers.sensitive_policy` on the 7.4 tables, `price_order()`, `ARCHITECTURE.md` §5 | the direct-SELECT RLS tests pass for every template |
| P4 | Role editor API | templates, from template or copy, remove with `move_to`, `last_owner`, beyond-own with scope, `ends_at` and the expiry job, `own_work` if decided, the "New" flag, effective access with sources | API tests for every rule in 6.2 |
| P5 | Web foundation | `can(me, perm, record?)`, `scopeCovers()`, `ROUTE_NEEDS`, live propagation (7.5), seed roles = templates; delete `serverCaps.ts`, `PERMS`, `NAVPERM`, `ADMIN_FLOOR`s, the `capWords` table; repo tests | lint, typecheck, tests, smoke green; a journey per template |
| P6–P11 | Screens per nav group | Production, Business, HRMS, Reference, Insight, Configure (Configure carries the role editor and Effective access) | the group's journeys and `check:sensitive` pass; no old key left in the group |
| P12 | Drop old keys | remove `MeOut.capabilities`, the reverse map and legacy keys; oasdiff breaking change announced | no old key anywhere (repo test) |

`web/server` gets nothing new: its 9 seed caps keep working through the reverse map until BE-33
deletes it. The only change there is the P1 fix in `serverCaps.ts`, which is front-end code.

---

## 12. Owner decisions

Decided on 4 Nov 2026: **28** (one job role, an optional second role, self-service built in),
**29** (no per-person grants; follows from 28), **30** (no teams; departments only). Still open,
in `docs/open-decisions.md`:

| # | Question | Recommended |
| --- | --- | --- |
| 31 | Order fees and costs as their own permission? | Yes, `orders.fees` (Owner, Accounts) |
| 32 | One export permission per area, limited to what you see (settles 18–22)? | Yes, the switches in 6.5; Company export Owner only |
| 33 | Payroll approver must differ from the preparer? | Yes (`own_work` floor); invoices no |
| 34 | `orders.override`: who and what? | Owner by default; reason, step-up, logged; never a hard floor |
| 35 | Admin template without money? | Yes |
| 36 | Personal details as their own permission (settles 15)? | Yes, Owner and HR only |
| 37 | Block support sessions from pay, IDs, personal details and exports (settles 16)? | Block |
| 38 | Admin → Owner, Lead → Team lead (department), Staff → Processor; approve 8.4? | Yes |
| 39 | Remove the free-text custom permissions? | Yes; custom roles stay |
| 40 | A department with no pipeline stage (Doc Req): which orders at department scope? | Orders currently in a status that department handles, plus those its members moved out of it |

---

## Appendix A. Route → permission

"self" = self-service; "member" = any active member. A route needs the permission at any scope;
the data is then cut by that scope.

| Route | Needs | Route | Needs |
| --- | --- | --- | --- |
| `/mywork` | self | `/attend` | self; others need `attendance.view` |
| `/myperf` | self | `/leave`, `/leave/calendar` | self; others need `leave.view` |
| `/mypay` | self | `/payroll` | `pay.view` |
| `/dash` | `reports.view` | `/payslips`, `/payslips/$personId` | `pay.view` (own payslip: self) |
| `/orders`, `/orders/$orderId` | `orders.view` | `/hiring` | `hiring.view` |
| `/orders/new`, `/intake` | `orders.create` | `/petty` | `petty.view` |
| `/assign` | `assign.view` | `/loans`, `/loans/new`, `/loans/$loanId` | self; others need `loans.view` |
| `/commitment` | `orders.view` | `/counties`, `/linkcheck` | member |
| `/leads`, `/leads/$leadId` | `leads.view` | `/reports` | `reports.view` |
| `/leads/new` | `leads.manage` | `/staff/$personId` | self for own; `people.view` for others |
| `/clients`, `/clients/$clientCode` | `clients.view` | `/integ` | `settings.edit` |
| `/billing` | `invoices.view` | `/company` | member; tabs: Roles `roles.view`, Staff `people.view`, Workflow and SLA `settings.edit`, Payroll settings `payroll.prepare`, Your data `company.export` |
| `/onboard` | `company.edit` | `/security` | self; company log `audit.view` |
| `/platform` | platform session | sign-in, invite, reset, recover, forgot | public |

## Appendix B. Write → permission

| Write (today's check) | Today | New |
| --- | --- | --- |
| `addOrder` `orders.ts:157` | `all` | `orders.create` |
| header edit `orderWrites.ts:52` | `all` | `orders.edit` |
| notes, documents, findings `orderWrites.ts:41` | holder or `all` | `orders.work` |
| status move `statusMoves.ts:39-64` | holder or `all` | `orders.move` |
| cancel `statusMoves.ts:35` | `all` | `orders.cancel` |
| `finishStage` | holder or `assign` | `orders.move` (+ `orders.override` for a stage nobody holds) |
| `setAssignee`/`setAssignments` `orderWrites.ts:157,201` | `assign` | `assign.manage` |
| order cost `orderWrites.ts:217` | `pricing` | `orders.fees` |
| `markRated` `ratings.ts:31` | `qc` (+`all`) | `quality.rate` |
| QC rules `qcRules.ts:14` | `all` | `quality.settings` |
| assignment rules `rules.ts:23`, levels `levels.ts:58` | `assign` | `assign.settings` |
| SLA, budgets, statuses, naming (`turnaround.ts:16`, `statuses.ts:26,40,58`, `naming.ts:29`) | `config` | `settings.edit` |
| county record, link check `counties.ts:40,46` | `all` | `counties.manage` |
| link types `counties.ts:50` | `config` | `settings.edit` |
| `saveLead`, `convertLead` `leads.ts:20,52` | `pricing` | `leads.manage` (+`clients.manage` to convert; the value needs `leads.value`) |
| `saveClient` `clients.ts:12,25`, prefixes `prefixes.ts:25` | `pricing` | `clients.manage` |
| rate cards (server) | `rates.manage` | `clients.rates_edit` |
| `issueInvoice`, `sendInvoice` `invoiceWrites.ts:39,65` | `pricing` | `invoices.manage` |
| `recordPayment` `invoiceWrites.ts:13` | `pricing` | `invoices.payments` |
| punch, own correction, overtime or swap request | own | self |
| attendance decisions `timeclock.ts:95,129`, `decideOvertime` `overtime.ts:34` | `all` | `attendance.approve` |
| time rules `timeRules.ts:13` | `people` | `attendance.settings` |
| own leave request | own | self |
| leave for someone else `leaveStore.ts:36` | `people` | `leave.manage` |
| `decideLeave` `leaveStore.ts:56` | `assign` | `leave.approve` |
| leave policy and kinds `leaveStore.ts:74,84,103` | `people` | `leave.settings` |
| `requestLoan` | own | self |
| `decideLoan` `loanStore.ts:73` | `pricing` | `loans.approve` |
| loan recovery in a run `loanStore.ts:110` | `pricing` | `payroll.prepare` |
| pay run step `payruns.ts:58` | `pricing` | `payroll.prepare` / `.approve` / `.publish` by step |
| pay settings `company.ts:18` | `pricing` | `payroll.prepare` |
| payroll file `payrollFiles.ts:39,41` | `pricing` (+`people`) | `payroll.export` (+`people.reveal_ids`) |
| petty-cash writes `pettyStore.ts:9` | `pricing` | `petty.record` / `.count` / `.manage` by action |
| hiring `hiring.ts:12` | `people` | `hiring.manage` |
| `saveStaff`, import `permissions.ts:78` | `people` | `people.manage` |
| departments | `people` | `departments.manage` |
| `saveRole`, `removeRole` `roles.ts:13,33`; role membership and end dates | `people` + `grantRefusal` | `roles.manage` + beyond-own |
| `savePerm`, `removePerm` `roles.ts:46,59` | `people` | removed (decision 39) |
| company profile, date format `company.ts:42,64` | `people` | `company.edit` |

Backend services keep their call sites: each `ctx.require("old")` becomes the new key per 8.2,
self-service calls become `require_self()`, and the scope tests (section 9) cover what the
hand-written filters did.
