# Title CRM: a map of user tasks and a simpler navigation

Written 18 Nov 2026 from the code on branch `fix-main-ci`. Nothing in the repository was changed.
Paths are relative to `web/src/` unless they start with `docs/` or `plans/`.

How this was built: routes from `app/router.tsx`; the sidebar from `NAV` in `shared/lib/navMenu.ts`,
filtered by `visibleNav()` in `domain/auth/permissions.ts` against `NAVPERM` in `data/org.ts`; the
phone bar from `BAR_ROUTES` in `app/drawer.ts` (`app/BottomNav.tsx`); the palette from
`app/palette.ts`; the account menu from `app/TopBar.tsx`. Roles from `ROLELIST` (`data/org.ts`),
whose grants come from `TEMPLATES` in `domain/auth/grants.ts` (`domain/company/companyStore.ts:53`).
Each page was read for its tabs, buttons and dialogs. Where the seed screen and the server screen
differ (invariant 3 in `web/CLAUDE.md`), both are named.

Planned work this map must not contradict: `plans/orders-redesign.md` and
`docs/superpowers/specs/2026-11-17-order-page-redesign-design.md` (the order page, the Orders
views per role, and a new **Team** item, all decided 17 Nov), `plans/visual-refresh.md` (the navy
header). The Commitment report stays as it is (owner).

---

## 1. Who the users are

| Role | In the code | Seed holder | What they get |
| --- | --- | --- | --- |
| **Staff (processor)** | `ROLELIST` `staff`, template `processor` (`orders:W:O quality:W:O`) | 18 people in Search, Typing, RTS, Doc Req | Their own orders and stages, their time and pay |
| **QC** | Seed: a Staff person in a QC department (`Search QC`, `Typing QC`). Server: template `qc` adds `quality.view` at department scope | 8 people | As Staff, plus rating the paired stage and, on the server, the work desk for the department they check |
| **Lead** | `ROLELIST` `lead`, template `lead` (orders, quality, assignment, attendance at department scope; leave work; reports, hiring and people to view) | 1 (Typing) | Every order, assignment, the team's time and leave, reports. Also works a queue |
| **Company admin** | `ROLELIST` `admin`, `OWNER_GRANTS` (every permission at its widest scope) | 1 | Everything except overriding a blocking rule |
| **Sales** | Template only (`leads:W:O clients:V:C orders:V:C`, `leads.value`, `clients.rates`) | none | Their leads and the client list |
| **Accounts** | Template only (invoices, clients, petty cash, fees, reports) | none | Billing, rates, petty cash |
| **HR** | Template only (attendance, leave, payroll, loans, hiring, people) | none | People, time, pay |
| Admin, Ops manager | Templates `admin` (no money), `ops` | none | Not mapped separately: an admin without money, and a lead across departments |

No seeded person holds Sales, Accounts or HR; they exist as role templates a company admin can
start a role from (Company › Roles).

## 2. The navigation today

The sidebar has 22 destinations in six groups. What each role sees (`visibleNav()`):

| Group | Item | Route | Staff | QC | Lead | Admin | Rule (`NAVPERM` / `visibleNav`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Production | My work | `/mywork` | ✓ | ✓ | ✓ (has a department) | – | not `all`, or has a department |
| | My payslips | `/mypay` | ✓ | ✓ | ✓ | – | hidden when the person has `pricing` |
| | How I'm doing | `/myperf` | ✓ | ✓ | ✓ | – | has a department |
| | Dashboard | `/dash` | – | – | ✓ | ✓ | `all` |
| | Orders | `/orders` | ✓ | ✓ | ✓ | ✓ | none |
| | Assignment | `/assign` | – | – | ✓ | ✓ | `assign` |
| | Order intake | `/intake` | – | – | ✓ | ✓ | `all` (the page itself needs `intake.view`) |
| | Commitment report | `/commitment` | ✓ | ✓ | ✓ | ✓ | none |
| Business | Leads | `/leads` | – | – | – | ✓ | `pricing` |
| | Clients | `/clients` | – | – | – | ✓ | `pricing` |
| | Invoicing | `/billing` | – | – | – | ✓ | `pricing` |
| HRMS | Attendance / My attendance | `/attend` | ✓ (as "My attendance") | ✓ | ✓ | ✓ | always |
| | Leave | `/leave` | ✓ | ✓ | ✓ | ✓ | none |
| | Payroll | `/payroll` | – | – | – | ✓ | `pricing` |
| | Payslips | `/payslips` | – | – | – | ✓ | `pricing` |
| | Recruitment | `/hiring` | – | – | – | ✓ | `people` |
| | Petty cash | `/petty` | – | – | – | ✓ | `pricing` |
| | Loans & advances | `/loans` | ✓ | ✓ | ✓ | ✓ | no entry in `NAVPERM`, so everyone |
| Reference | County coverage | `/counties` | ✓ | ✓ | ✓ | ✓ | none |
| | Link monitor | `/linkcheck` | ✓ | ✓ | ✓ | ✓ | none |
| Insight | Reports | `/reports` | – | – | ✓ | ✓ | `all` |
| Configure | Integrations | `/integ` | – | – | – | ✓ | `config` |
| | Company | `/company` | – | – | – | ✓ | `people` |
| **Count** | | | **10** | **10** | **15** | **20** | |

Off the sidebar: `/orders/new`, `/orders/$id`, `/leads/new`, `/leads/$id`, `/clients/$code`,
`/leave/calendar`, `/payslips/$personId`, `/loans/new`, `/loans/$id`, `/staff/$personId` (also
"My profile"), `/roles/$roleId`, `/onboard` (setup checklist), `/security`, `/platform`.

Phone bar: My work, Orders, Leave, My payslips, More (`BAR_ROUTES`); a lead or admin loses the
first and last because they are hidden for them, so their bar is Orders, Leave, More.

Top bar: breadcrumb, Search (palette, `app/palette.ts`: pages, records, New order / Add lead /
Add staff / Apply for leave, theme, shortcuts), the bell (notifications, and on the server the
notification preferences in `app/NoticePanel.tsx`), the account menu (My profile, Security and
devices, light/dark, keyboard shortcuts, reset demo, sign out).

---

## 3. Task maps by role

Columns: **Where** is the screen › tab today (file). **Steps** is the clicks from the screen.
**Reads** is what the person looks at to decide. **Friction** is what gets in the way. Friction
codes (F1…) point to section 4.

### 3.1 Staff (processor)

**Every shift**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Check in, start/end break, check out | My work hero (`production/my-work/MyWorkPage.tsx`, `MyHero.tsx`); on the server `PunchStrip` | 1 click each | Shift and hours, rest check, leave today | Punching lives on the work page, not with the rest of their time (F3) |
| See today's queue and what is late | My work › "Your queue" (`MyQueue.tsx`), KPIs Finished / Running late / Room left | Read; click a KPI for a dialog | Due checkpoints, "behind" banner | The page also holds updates, quality, month, leave balance, "where you fit", birthdays: 10 cards (F17). "Room left" disagrees with How I'm doing and Assignment › Capacity (open decision 25) |
| Open an order and work the stage | `/orders/$id` › Details (`orders/detail/OrderDetailPage.tsx`) | Queue row → order | Status, step line, due, address, county | Eight tabs (Details, Assignment, Quality, Documents, Costs, History, Notes, County links). Documents are out of scope per the owner. Being redesigned (`plans/orders-redesign.md`) |
| Look up the county's links | Order › County links tab (`OrderCountyLinksTab.tsx`), or Reference › County coverage | 1 click on the order | Link list, status | Same data on the order and on a separate page, plus a third page, Link monitor (F15) |
| Add a note | Order › Notes | Tab, type, Post | Earlier notes | – |
| Add a pass-through cost | Order › Costs (shown only with `pricing`, so staff cannot today) | – | – | Staff cannot record a charge they paid; the redesign adds Charges for everyone |
| Finish the stage, open the next | Order header "Finish {stage}", confirm dialog; `n` key for the next order | 2 clicks | Who gets it next | Confirm dialog on a routine move (the redesign removes it) |
| Raise a missing document (Doc Req) | Order › Details status / Move (only with `all`) | – | – | Staff cannot set a waiting status today; the redesign adds "Move to waiting" |
| Read and post team updates, chat | My work › "Needs you" dialog (`NeedsYou.tsx`), "Your updates" card (`YourUpdatesCard.tsx`) | 1 click, then a dialog | Department updates, unread chats | Messaging hides in a dialog on the work page |

**Weekly**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| See my quality and timing | How I'm doing (`production/my-performance/MyPerformancePage.tsx`); the quality card on My work; My profile › Quality (`configure/people/detail/PersonQualityTab.tsx`) | 1 click | Score, defects, criteria, on time | Three places for one person's own quality (F7). "My profile" opens the admin's staff record with an Access tab |
| Apply for leave | Leave › Apply for leave (dialog, `hrms/leave/LeavePage.tsx`); also palette, My work leave card | 2 clicks + form | Balances (KPIs on Leave), leave calendar (separate page) | Leave calendar is its own route (`/leave/calendar`) |
| Ask someone to take a shift | My work hero › "Swap a shift" (dialog `SwapForm`) | 2 clicks + form | Peers in the department | Raised on My work, its status shown on My attendance (F3) |
| Claim overtime | My work hero › "Claim overtime", only after checking out | 2 clicks + form | Minutes worked today | Status is not listed on My attendance "Your requests" (seed lists corrections and swaps only) (F3) |
| Correct a day (missed punch) | My attendance › "Correct a day" or row "Correct" (`hrms/attendance/MyAttendance.tsx`); on the server, from the Leave page's "that leave has started" dialog | 2 clicks + form | Late marks, week strip | On the server, staff may land on a refusal at `/attend` (route wraps the server screen in `RequireCap cap="all"`, `AttendancePage.tsx:179`) while the sidebar still shows "My attendance": verify (F13) |
| Agree or decline to cover a swap | Server only: Attendance › Approvals (`hrms/attendance/server/ApprovalsTab.tsx`) | – | The ask | Same refusal risk as above |
| Claim comp-off for rest-day work | Server only: Leave › Comp-offs (`hrms/leave/server/CompOffPanel.tsx`) | Tab, form | Eligible days | Comp-off sits in Leave, overtime in My work, for the same extra day (open decision 10) |

**Monthly**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Read the payslip, download it | My payslips (`hrms/payslips/MyPayslipsPage.tsx`) → `/payslips/$me` | 2 clicks | Net, deductions, unpaid days | Unpaid days explained on My attendance, not beside the payslip |
| File a reimbursement claim | My payslips › claims card (`MyClaims.tsx`) | Form | Month it lands on | Claims are found under payslips, not with other requests (F3) |
| See attendance for the month | My attendance › month pills, KPIs | 1 click | Days worked, paid leave, unpaid | – |

**Rare**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Ask for a loan or salary advance | Loans & advances › "+ New request" → `/loans/new` (`hrms/loans/NewLoanPage.tsx`) | 3 clicks + form | Policy limits, EMI | A whole page for a short form; the list page is the admin's ledger with filters and KPIs |
| Track a loan's recovery | My payslips › loan card (`LoanCard.tsx`) or Loans & advances → loan | 1–2 clicks | Outstanding, instalments | Two places |
| Cancel leave | Leave › row › Cancel | 2 clicks | – | – |
| Commitment report | Production › Commitment report; also order › "Report" | 1 click | – | In every person's sidebar though reached from the order (F14) |
| Security: devices, sign-in history, sign out everywhere | Account menu › Security and devices (`auth/security/SecurityPage.tsx`, server only) | 2 clicks | Sessions | – |
| Theme, shortcuts | Account menu, palette | 1–2 clicks | – | – |
| Notification preferences | Bell › preferences (server, `app/NoticePanel.tsx`) | 2 clicks | – | Not under the account menu, where a person looks first |

### 3.2 QC

Everything in 3.1, plus:

| Freq | Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- | --- |
| Shift | Rate a stage (three scores) and pass it on | Order › Quality tab (`OrderQualityTab.tsx`), `r` key; then Finish in the header | Tab, 3 selects, Save, then Finish | The work, the criteria, the scale | Rate and Finish are two places (the redesign makes it one "Rate & pass") |
| Shift | Log a defect | Order › Quality › "Log a defect" (dialog), writes a note | 2 clicks + form | Field and page | – |
| Shift | Send work back | Not possible today | – | – | Redesign adds "Send back" |
| Shift | See who in the checked department is working on what | Server: My work › work desk panel (`ServerMyWork.tsx` → `shared/ui/WorkDesk.tsx`) | Read | Working / idle / checkpoint | The full desk is on Assignment › Desk, which QC cannot open. Decided: a **Team** item (spec 8.5) |
| Weekly | See the department's quality | Reports › Quality needs `all`; QC cannot | – | – | `quality.view` at department scope exists on the server but has no screen a QC can reach |

### 3.3 Lead

Leads also work a queue (the seed lead is in Typing), so 3.1 applies to them. Plus:

**Every shift**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| See the day: past due, due in 4h, unassigned, where the work is | Dashboard (`production/dashboard/DashboardPage.tsx`) | 0 (landing page) | Tiles, "Where the work is", board | Overlaps Assignment › Live and Reports › Received (F11) |
| Handle assignment exceptions (nobody placed) | Assignment › Exceptions (`production/assignment/tabs/ExceptionsTab.tsx`); server tabs Exceptions / Capacity / Desk | 1 click, then place per row | Who is free, targets | "Exceptions" is engine jargon |
| Reassign a stage | Order › Assignment tab, or Assignment board | 2–3 clicks; target-breach dialog asks for a reason | Targets, self-review rule | – |
| See who is working on what | Assignment › Desk (server) or Live (seed) | 1 click | State, idle time | Becomes Team (spec 8.5) |
| Re-run today's placement | Assignment header button, confirm | 2 clicks | – | – |
| Change an order's status, cancel, reopen | Order header › Move / Cancel / Reopen | 2 clicks + reason | – | – |
| See who is in today | Attendance › Today (`hrms/attendance/tabs/TodayTab.tsx`) | 1 click | In now, away, flags | Separate from the work desk, which shows the same people (F11) |

**Weekly**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Decide corrections, overtime, swaps | Seed: Attendance › Today › "Waiting on you". Server: Attendance › Approvals | 1–2 clicks each | The ask, the marks | Requests of one person spread over 4 screens (F4) |
| Decide leave | Leave › Waiting filter › Approve / Reject; "Approve N without a cover clash" | 2 clicks | Cover clash, balance, calendar | The calendar is another page |
| Waive a late mark | Attendance › Late logins | 2 clicks | Reason, grace | – |
| Edit the roster | Attendance › Roster (`RosterTab.tsx`) | – | Leave, holidays, swaps | – |
| Look at quality and throughput | Reports › By staff, By department, Quality, Turnaround | 1–2 clicks | Tables, focus KPIs | 7 tabs, and the seed and server tabs differ (F12) |
| Check one person | `/staff/$id` › Work / Quality | 2 clicks from Attendance or the desk | – | – |

**Monthly / rare**

| Task | Where | Steps | Friction |
| --- | --- | --- | --- |
| Attendance for the month, export | Attendance › By month (seed) / This month (server) › Export | 2 clicks | Tab names differ by data path |
| Absence patterns | Server: Leave › Patterns | 1 click | Leave page, not the person or Attendance |
| Assignment rules and levels | Assignment › Rules, Levels | 1 click | Settings inside a daily screen (F5) |
| Hiring (view) | Recruitment needs `people`; the lead template has `hiring.view` but no nav entry | – | Unreachable from the sidebar |
| Order intake | Sidebar shows it (`all`), the page needs `intake.view` | – | Possible refusal page from a nav item (F1) |

### 3.4 Company admin

**Every shift (daily)**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Turn emailed orders into orders | Order intake (`production/intake/IntakePage.tsx`) › Ready / Duplicate / Matches an order; Save draft → order | 2–3 clicks per mail | The parsed draft, duplicates | Intake is separate from New order (`/orders/new`, which takes `?mail=`): two doors for one job |
| Enter an order by hand | Palette "New order", Dashboard "New order", Intake "Manual order" → `/orders/new` | 1 click + form | Client, product, due preview | – |
| Everything the lead does in 3.3 | Dashboard, Assignment, Orders | | | |
| Follow up leads | Leads › "Needs follow-up" (`business/leads/LeadsPage.tsx`) → lead › Add note | 2–3 clicks | Last touch, flag | Sidebar badge counts follow-ups |

**Weekly**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Add a lead, move it, win or lose | `/leads/new` page; lead page › "Win and create the client" / "Mark lost" | Page + form | Deal value, contacts | Add lead is a full page for a short form |
| Decide leave, attendance asks | as the lead | | | |
| Decide loans and advances | Loans & advances › Requested › Approve / Reject (`hrms/loans/LoansPage.tsx`), loan page | 2 clicks | Policy check, payroll month | Another inbox (F4) |
| Petty cash: record a voucher or top-up, count the box | Petty cash (`hrms/petty-cash/PettyCashPage.tsx`) › Entry dialog, Count dialog | 2 clicks + form | Ledger, last count | Box settings sit on the same page (`PettySettings.tsx`) (F5) |
| Hiring: openings, candidates, move stages, mark joined | Recruitment › Pipeline / Joined and out / Open positions (`hrms/recruitment/RecruitmentPage.tsx`) | – | Board | "Mark joined" → "Open staff record" then Company › Staff to finish onboarding |
| Check the links work | Link monitor › run (`reference/link-monitor/LinkMonitorPage.tsx`); County coverage › edit | 1–2 clicks | Broken / moved / missing | Two pages for one register (F15) |

**Monthly (billing, then payroll)**

| Task | Where | Steps | Reads | Friction |
| --- | --- | --- | --- | --- |
| Find what is unbilled | Invoicing › To bill (`business/invoicing/ToBill.tsx`) | 1 click | Orders delivered, not invoiced | The month's billing is four tabs with no order of work (F9) |
| Draft and issue invoices | To bill › New invoice (dialog, `shared/editors/invoices/`) | 2–3 clicks + form | Rates, costs | – |
| Send invoices | Invoices › row › Send (dialog) | 2 clicks | – | – |
| Record payments | Invoices › row › Record a payment | 2 clicks + form | Outstanding | – |
| Chase overdue | Invoicing › Ageing; client › Statement (send by mail) | 2–3 clicks | Ageing buckets | Statement lives on the client, ageing on Invoicing |
| Client × month review | Invoicing › Client × month | 1 click | Matrix | Report-like, sits among operating tabs |
| Run payroll: attendance → compute → review → approve → publish | Payroll › The run (`hrms/payroll/tabs/RunTab.tsx`, steps in `RUNSTEPS`) | 5 steps, checks, step-up and passkey for approve / publish | "Check these before approving", unpaid days | Good checklist; but reimbursement claims, loan recovery and leavers are on other tabs or pages (F9) |
| Decide reimbursement claims | Payroll › The run › claims queue (`ClaimsQueue.tsx`) | 1 click each | – | Another inbox (F4) |
| Register, cost and statutory files, bank file | Payroll › Register, Cost and statutory; export buttons | 1–2 clicks | – | – |
| Leavers (full and final) | Payroll › Leavers; person › Record leaving (`PersonLifecycle.tsx`) | – | – | Started on the person, finished in Payroll |
| Publish and check payslips | Payslips › This month / One person (`hrms/payslips/PayslipsPage.tsx`) | 1–2 clicks | – | Separate nav item from Payroll for the last step of the same run |
| Month attendance, export | Attendance › By month › Export | 2 clicks | – | – |
| Reports, money | Reports › Money, Turnaround, etc. (`insight/reports/ReportsPage.tsx`) | 1–2 clicks | – | Dashboard also shows Billing tiles (`MoneyGlance.tsx`) |

**Rare (setup and change)**

| Task | Where today | Friction |
| --- | --- | --- |
| Company profile, timezone, date format, export everything, close workspace | Company › Company (`configure/company/tabs/CompanyTab.tsx`) | – |
| Add, import, edit, disable staff; give a second role | Company › Staff (`StaffTab.tsx`, `shared/editors/StaffForm.tsx`, `StaffImport.tsx`); `/staff/$id` › Access | Staff records are under "Company" and named "Staff", the profile page is `/staff/…` but the menu says "My profile" |
| Clients and products | Company › Clients (`ClientsTab.tsx` = the same `ClientList` as `/clients`, plus `ProductsCard`) | The client list twice (F6) |
| Client rates, prices, prefixes, client turnaround | `/clients/$code` › Prices, Order prefixes, Turnaround (`business/clients/detail/`) | Client turnaround here, the company promise in Company › Turnaround & SLA |
| Departments | Company › Departments | – |
| Roles and permissions | Company › Roles → `/roles/$id` (`RoleDetailPage.tsx`) | – |
| Statuses and stage names | Company › Workflow | – |
| Client promise, stage budgets, how the clock runs, **holidays** | Company › Turnaround & SLA › three segments (`SlaTab.tsx`; holidays in `ClockRuns.tsx:304`) | Holidays hide under an SLA segment (F10) |
| Payroll settings | Company › Payroll (`PayrollTab.tsx`, `ServerPayrollSettings.tsx`) | Away from Payroll |
| Shifts, sites, late grace, overtime rules | Attendance › Rules and sites (seed) / Setup (server) | Settings in a daily screen (F5) |
| Leave kinds and policy, comp-off rules | Leave › Policy tab (admin only) | Settings in a daily screen (F5) |
| Assignment rules, levels | Assignment › Rules, Levels | Settings in a daily screen (F5) |
| QC scoring | Reports › Quality › scoring config (`insight/reports/quality/QcScoringConfig.tsx`) | A setting inside a report (F5) |
| Petty cash boxes and limits | Petty cash page sidebar (`PettySettings.tsx`) | Settings in a daily screen (F5) |
| Loan and advance policy | **No screen.** `useLoansServer.ts:105` has `settings()`; the seed uses a constant `LOAN_POLICY` (`domain/loans/loans.ts:85`) | Unplaced today (section 7) |
| Counties, link types, CSV import | County coverage › edit, overflow › Link types / Import CSV (not built) | – |
| Integrations (mail, Titleflow, QuickBooks, Zapier, Slack, portal credentials) | Integrations (`configure/integrations/IntegrationsPage.tsx`) | A top-level item for one-time setup |
| Setup checklist | `/onboard`, from a banner on Company › Company or the palette | Not in the sidebar; points into five different screens |
| Company security log, privacy and retention, platform support access | Account menu › Security and devices › Company log / Privacy / Support access (`auth/security/`) | Company controls inside a personal page (F18) |
| Switch company | Sidebar workspace button | – |

### 3.5 Sales, Accounts, HR (templates)

These roles have no seeded holder, but an admin can create them, and `visibleNav()` gates on the
coarse seed capabilities (`SEED_CAPS` in `domain/auth/grants.ts`), not on the fine permissions the
pages check. Consequences (F1):

| Role | Their tasks | What the sidebar does |
| --- | --- | --- |
| Sales | Daily: follow up leads, add notes, move stages; weekly: add leads, win (creates the client), lose; read clients and rates | `leads.value` makes `pricing` true, so Sales sees Leads, Clients, Invoicing **and Payroll, Payslips, Petty cash** (pages then refuse), and **loses My payslips** (`mypay` hidden when `pricing`) |
| Accounts | Monthly billing (3.4), payments daily, petty cash weekly, rates on change | Sees Payroll / Payslips (refused) and loses My payslips |
| HR | Daily: attendance asks, leave; monthly: payroll, payslips; hiring; staff records | `pay.view` makes `pricing` true: sees Leads, Clients, Invoicing (refused), loses My payslips; Company shows because `people.manage` |
| Admin (also any person with money) | – | The owner-admin cannot see their own payslip in the sidebar either |

---

## 4. Friction found across screens

| Code | Finding | Evidence |
| --- | --- | --- |
| F1 | Sidebar visibility uses coarse capabilities (`pricing`, `all`, `people`), pages check fine ones. Items lead to refusal pages; "My payslips" disappears for anyone with any money permission | `visibleNav()` `permissions.ts`; `NAVPERM` `data/org.ts:91`; `SEED_CAPS` `grants.ts`; open decision 24 |
| F2 | Staff see 10 sidebar items, three of them reference or reports they reach from the order | §2 |
| F3 | A person's own time is spread over My work (punch, swap, overtime), My attendance (corrections, late marks, month), Leave (leave, comp-off, calendar), My payslips (claims, loans) and Loans & advances; request status is in three lists, and overtime status in none (seed) | `MyWorkPage.tsx`, `MyAttendance.tsx`, `LeavePage.tsx`, `MyClaims.tsx` |
| F4 | A lead or admin decides things in six places: Leave (waiting filter), Attendance Today/Approvals, Loans, Payroll › claims, Intake drafts, and (redesign) charges on orders | §3.3, §3.4 |
| F5 | Settings inside daily screens: Attendance › Rules and sites, Leave › Policy, Assignment › Rules and Levels, Reports › Quality scoring, Petty cash settings, County link types; plus Company's 8 tabs and Integrations | §3.4 rare |
| F6 | Clients listed twice: `/clients` and Company › Clients (same `ClientList`) | `business/clients/ClientsPage.tsx`, `configure/company/tabs/ClientsTab.tsx` |
| F7 | One person's quality in five views: My work card, How I'm doing, My profile › Quality, Reports › Quality, the order's Quality tab | §3.1 |
| F8 | Three different workload numbers for the same person and day | open decision 25 |
| F9 | The month's money work is a set of tabs with no order: Invoicing has 4 tabs; Payroll 4 tabs plus Payslips as another item, claims inside The run, leavers started on the person | §3.4 monthly |
| F10 | Holidays live under Company › Turnaround & SLA › How the clock runs; leave policy and the roster also need them | `ClockRuns.tsx:304` |
| F11 | Dashboard, Assignment › Live/Desk, Attendance › Today and Reports › Received each show "who / what is happening now" | §3.3 |
| F12 | Seed and server screens name tabs differently: Attendance (By month / This month; Rules and sites / Setup; Approvals only on the server), Reports (Assigned, By department vs Aging, SLA breaches), Assignment (5 vs 3 tabs), Leave (Comp-offs and Patterns only on the server) | `ServerAttendance.tsx:19`, `reportView.ts:4`, `server/reportTabs.ts:8`, `ServerAssignment.tsx:17`, `ServerLeave.tsx` |
| F13 | On the server, Staff may get a refusal at `/attend` (server screen wrapped in `RequireCap cap="all"`) though the sidebar always shows it: verify in the browser | `AttendancePage.tsx:176-182` |
| F14 | Commitment report in every sidebar; the order page already has a Report button | `navMenu.ts`, `OrderDetailPage.tsx` |
| F15 | County coverage and Link monitor are two pages for one register; the order has a County links tab too | `reference/` |
| F16 | Jargon on screen: Exceptions, Levels, Re-run placement, Turnaround & SLA, Stage budgets, Commitment report, RTS, Doc Req, Client × month, Ageing (seed) / Aging (server), Leavers, Cost and statutory, "How I'm doing", "Where you fit" | tab and card titles |
| F17 | My work holds 10 cards (hero, wish, queue, KPIs, finished, updates, quality, month, leave, where you fit, team wishes) | `MyWorkPage.tsx:270-345` |
| F18 | Personal security (devices, history) and company security (log, privacy, support access) share one page under the account menu | `SecurityPage.tsx:189` |
| F19 | Dead ends: lead template has `hiring.view` but Recruitment needs `people`; QC has `quality.view` (server) but Reports needs `all`; loan policy has no screen | §3.2, §3.3, §3.4 |
| F20 | Short forms open full pages: Add a lead, New loan request; the leave calendar is a separate page | `router.tsx` |
| F21 | "My profile" opens the admin-shaped staff record (`/staff/$id`) with Work, Quality, Access tabs | `TopBar.tsx`, `PersonDetailPage.tsx:32` |
| F22 | Notification preferences only in the bell panel; theme in the account menu and palette | `NoticePanel.tsx` |

---

## 5. Proposed information architecture

### 5.1 Principles

1. **The sidebar is the person's job, not the module list.** Items are shown by fine permission
   (the server's `leads.view`, `invoices.view`, `pay.view`…), never by `pricing` / `all`. A role
   never sees an item that refuses it. Personal items (My time, My pay) show for everyone who is
   on the payroll, including admins.
2. **Two personal pages hold everything about me**: My time (clock, requests, leave, attendance)
   and My pay (payslips, claims, loans). Every request a person raises shows its status in one
   list on My time or My pay.
3. **One inbox for deciders.** Approvals collects every decision waiting on the person.
4. **Business pages are centred on the client.** Leads become the early part of the client list.
5. **Monthly money work is a checklist** (Billing, Payroll), each step a section in order.
6. **Settings hold every rule**, grouped by the work they govern; daily screens link to the
   relevant setting with "Change the rules" instead of holding it.
7. **Short forms are dialogs**; pages are for records and lists.

### 5.2 Sidebar per role

| Role | Sidebar | Count |
| --- | --- | --- |
| Staff | My work · Orders · Counties · My time · My pay | 5 |
| QC | My work · Orders · Team · My time · My pay | 5 |
| Lead | Overview · My work · Orders · Team · Approvals · Reports — Me: My time · My pay | 8 |
| Company admin | Overview · Orders · Team · Approvals — Business: Clients · Billing — People: People · Team time · Payroll · Hiring — Office: Petty cash · Reports — Settings (plus My time · My pay if on the payroll) | 13 (15) |
| Sales | Clients · Orders · My time · My pay | 4 |
| Accounts | Overview · Billing · Clients · Petty cash · Reports · My time · My pay | 7 |
| HR | Approvals · People · Team time · Payroll · Hiring · My time · My pay | 7 |

- **Phone bar** (`BAR_ROUTES`): Staff/QC: My work, Orders, My time, My pay, More. Lead/admin:
  Overview, Orders, Approvals, Team, More.
- **Counties** for Staff: they look up links all shift; QC and leads reach counties from the
  order's County links tab and the palette, so it leaves their sidebar. If the owner prefers, Staff
  can drop Counties too (4 items) since the order carries the links.
- **Account menu** (top right): My profile (a personal profile, not the staff record), Security,
  Notifications, Appearance (theme), Keyboard shortcuts, Sign out. The palette keeps every page and
  action as today.

### 5.3 The new and merged pages

| New page | What it holds | Comes from |
| --- | --- | --- |
| **My work** (slimmed) | Clock strip (check in / break / out, links to My time), queue, three KPIs, "Needs you" (updates, chats) as a panel, a one-line quality summary linking to My time › Performance… see below; QC: short desk panel linking to Team | `MyWorkPage.tsx` minus month, leave, where-you-fit and birthday cards (birthdays move to Overview / a single line) |
| **My time** `/me/time` | Tabs: **Today & week** (punch, week strip, late marks), **Requests** (one list: leave, correction, swap, overtime, comp-off, with status and Cancel; one "Ask for…" button opening the right dialog), **Leave** (balances, calendar view, who is off), **Month** (days worked, paid leave, unpaid, how it hits the payslip) | My attendance, Leave (personal view), Leave calendar, swap / overtime buttons on My work, Comp-offs, the "Correct a day" dialog |
| **My pay** `/me/pay` | Payslips by month (detail stays `/payslips/$me`), Claims (file and track), Loans and advances (request as a dialog, track recovery) | My payslips, `MyClaims`, `LoanCard`, Loans & advances (personal rows), `/loans/new` |
| **How I'm doing** | Becomes a tab on My work ("Performance") or on My profile: one place for my own quality and timing | How I'm doing, My work quality card, My profile › Quality (for oneself) |
| **Team** `/team` (decided, spec 8.5) | Who is working on what, needs a look, idle; for leads also "Who is in today" and capacity | Assignment › Desk / Live, Attendance › Today (who is in), Assignment › Capacity |
| **Approvals** `/approvals` | One inbox, grouped and counted: Leave, Corrections, Overtime, Swaps, Comp-offs, Loans and advances, Reimbursement claims, Charges over the limit (redesign), Intake drafts (admin), Payroll run waiting for approval. Each row decides inline or opens the record; "Approve all without a clash" kept per group | Leave waiting filter, Attendance Today/Approvals, Loans requested, Payroll › claims, Intake (count only; the work stays in Orders › Inbox) |
| **Overview** `/dash` | Today's tiles, where the work is, waiting on someone, a "needs you" strip (approvals count, exceptions count), money tiles for money roles, birthdays | Dashboard, `MoneyGlance`, Assignment › Live tiles |
| **Orders** (with Inbox) | List / Board as redesigned; an **Inbox** view for emailed orders (`/orders/inbox`) and New order from the same place; Assignment exceptions shown as the "Nobody on it" view | Orders, Order intake, `/orders/new`, Assignment › Exceptions |
| **Clients** | One list with a stage column: Prospect (open lead) → Client → Inactive. A lead is a client record at the prospect stage; the client page has tabs Overview, Activity (notes, contacts, follow-up), Orders, Billing (invoices, statement, ageing for this client), Prices and prefixes, Turnaround. Add a prospect is a dialog | Leads list and board, Lead page, New lead page, Clients, Company › Clients, Client page |
| **Billing** `/billing` | A monthly checklist for the chosen month: 1 To bill → 2 Draft and issue → 3 Send → 4 Payments in → 5 Overdue (ageing, statements); plus a Client × month view under Reports | Invoicing's four tabs, client Statement |
| **People** `/people` | Staff directory (add, import, disable), person record (Overview, Work, Quality, Time, Pay, Access), Departments as a filter and a Settings link | Company › Staff, `/staff/$id`, Departments list |
| **Team time** `/time` | Today (who is in, flags), Roster, Month (export), Late marks | Attendance (team) tabs minus Rules and Approvals |
| **Payroll** `/payroll` | A monthly checklist: Attendance → Compute → Review (checks, claims, loan recoveries, leavers) → Approve → Publish (payslips This month / One person, bank file, statutory files); Register and Cost as views | Payroll's four tabs, Payslips page, claims queue, Leavers |
| **Hiring** | As Recruitment; "Mark joined" opens the new person in People | Recruitment |
| **Petty cash** | Ledger, entry and count dialogs; box settings move to Settings | Petty cash |
| **Reports** | Received, Turnaround, By staff, By department, Quality, Aging, SLA breaches, Money, Client × month; one tab list for both data paths | Reports, Invoicing › Client × month |
| **Counties** | County list with link health inline, "Run the check now" and last-run in the header | County coverage, Link monitor |
| **Settings** `/settings` | See 5.4 | Company, Integrations, every rules tab |

### 5.4 Settings (one page, grouped)

| Group | Sections | From |
| --- | --- | --- |
| Company | Profile, timezone, date format; **Holidays**; Export everything; Close workspace; Setup checklist | Company › Company; `ClockRuns` holidays; `/onboard` |
| People and access | Departments; Roles (and `/roles/$id`); second roles | Company › Departments, Roles |
| Production | Statuses and stage names; Client promise, Stage budgets, How the clock runs; Assignment rules; Levels and coverage; QC scoring; charge limit (redesign) | Company › Workflow, Turnaround & SLA; Assignment › Rules, Levels; Reports › Quality scoring |
| Time and leave | Shifts and sites; late grace; overtime rules; Leave kinds and policy; comp-off rules | Attendance › Rules and sites / Setup; Leave › Policy |
| Pay | Payroll settings; **Loan and advance policy** (new screen over `useLoansServer().settings`); Petty cash boxes and limits | Company › Payroll; `PettySettings` |
| Business | Products; order prefixes default | Company › Clients › Products card |
| Reference | Link types; link-check schedule; county import | County coverage overflow |
| Integrations | Mail, Titleflow, QuickBooks, Zapier, Slack, portal credentials | Integrations |
| Security | Company security log; Privacy and retention; Platform support access | Security page tabs |

Daily screens keep a quiet "Rules" link to their section (for example Team time → Settings ›
Time and leave).

### 5.5 What becomes a dialog or a sheet instead of a page

| Today | Becomes | Why |
| --- | --- | --- |
| `/leads/new` | "Add prospect" dialog on Clients | Short form |
| `/loans/new` | "Ask for a loan or advance" dialog on My pay | Short form with a preview |
| `/loans/$id` | Side sheet from My pay / People › Pay / Approvals; keep the route for links | Read and two actions |
| `/leave/calendar` | A Calendar view toggle on My time › Leave and on Team time | Same data, another view |
| `/linkcheck` | Header block and a filter on Counties | Same register |
| `/onboard` | A section of Settings › Company (and a banner until done) | Setup, not a destination |
| "Needs you" dialog | A panel on My work | Messaging should not hide in a modal |
| Apply for leave, correct a day, swap, overtime, comp-off, claim | Already dialogs; all opened from My time › Requests ("Ask for…") | One entry point |

`/orders/new` stays a page (long form, opened from intake mail). Payslip detail stays a page
(print). `/commitment` stays as it is (owner) and is reached from the order's Report button and
the palette.

### 5.6 Removals and where each function goes

| Removed (sidebar item, page or tab) | Its function now lives in |
| --- | --- |
| Sidebar: My payslips | My pay › Payslips |
| Sidebar: How I'm doing | My work › Performance tab (or My profile › Performance) |
| Sidebar: Dashboard (name) | Overview (same route `/dash`) |
| Sidebar: Assignment | Team (desk, capacity), Orders › "Nobody on it" view (exceptions), Settings › Production (rules, levels); "Re-run placement" moves to Team's header |
| Assignment › Live | Overview tiles + Team |
| Assignment › Exceptions | Orders › "Nobody on it" view and the Overview "needs you" strip |
| Assignment › Capacity | Team › Capacity view |
| Assignment › Rules, Levels | Settings › Production |
| Assignment › Desk (server) | Team |
| Sidebar: Order intake | Orders › Inbox view; count in Approvals for admins |
| Sidebar: Commitment report | Order page › Report button; palette |
| Sidebar: Leads; `/leads`, `/leads/$id`, `/leads/new` | Clients (prospect stage), client page › Activity, Add prospect dialog; "Win" becomes "Make a client" on the same record |
| Sidebar: Invoicing (name) and its tabs | Billing checklist steps 1–5; Client × month → Reports |
| Client page › Invoices, Statement | Client page › Billing tab |
| Company › Clients tab | Clients (list) and Settings › Business (products) |
| Sidebar: Attendance / My attendance | My time (own); Team time (team); Approvals (decisions); Settings › Time and leave (rules) |
| Attendance › Today "Waiting on you" / Approvals | Approvals |
| Attendance › Rules and sites / Setup | Settings › Time and leave |
| Sidebar: Leave | My time › Leave and Requests (own); Approvals (deciding); Team time › Leave calendar (who is off) |
| Leave › Policy | Settings › Time and leave |
| Leave › Comp-offs (server) | My time › Requests (claim); Approvals (decide); Settings (rules) |
| Leave › Patterns (server) | Team time › Month (absence patterns section) and People › person › Time |
| `/leave/calendar` | View toggle in My time › Leave and Team time |
| Sidebar: Loans & advances | My pay › Loans (own); Approvals (decide); People › person › Pay (one person); Payroll › Review (recoveries this month); company ledger and export as a view under Payroll |
| Sidebar: Payslips | Payroll › Publish step (This month, One person) |
| Payroll › Leavers | Payroll › Review step (leavers this month); started from People › person |
| Payroll claims queue | Approvals (deciding); Payroll › Review shows what lands this month |
| Sidebar: Recruitment (name) | Hiring |
| Petty cash settings card | Settings › Pay |
| Sidebar: Link monitor | Counties (header and filter) |
| Sidebar: County coverage (QC, lead, admin) | Order › County links; palette; Counties stays in Staff sidebar and under Settings › Reference for edits |
| Reports › Quality › scoring config | Settings › Production › QC scoring |
| Sidebar: Integrations | Settings › Integrations |
| Sidebar: Company and its 8 tabs | Settings (Company, People and access, Production, Pay, Business) and People (Staff) |
| `/onboard` | Settings › Company › Setup checklist |
| Security › Company log, Privacy, Support access | Settings › Security |
| "My profile" → `/staff/$me` | A personal My profile (details, emergency contact, documents) with links to My time and My pay; the admin keeps People › person |
| Bell › notification preferences only | Also under Account menu › Notifications |
| My work cards: month, leave, where you fit, team wishes | My time › Month, My time › Leave, Team (where you fit), Overview (birthdays); My work keeps "your birthday" |

### 5.7 Changes to the code this implies (not done)

- `shared/lib/navMenu.ts` and `visibleNav()`: groups per role; gate on the server permission
  names; stop hiding `mypay` on `pricing`; drop entries listed above. `BAR_ROUTES` per role.
- `NAVPERM` keyed on fine permissions (`leads.view`, `invoices.view`, `pay.view`, `petty.view`,
  `hiring.view`, `intake.view`, `quality.view`…). This answers open decision 24 in passing:
  the owner should confirm it first.
- New routes `/me/time`, `/me/pay`, `/approvals`, `/team`, `/time`, `/people`, `/settings`, and
  `/orders/inbox`; old routes redirect (`/attend`, `/leave`, `/mypay`, `/myperf`, `/loans`,
  `/payslips`, `/intake`, `/leads`, `/linkcheck`, `/company`, `/integ`, `/onboard`) so links in
  toasts, the palette, setup steps (`domain/company/setup.ts`) and the browser scripts keep working.
- `scripts/journeys.mjs` and the `flows-*` scripts walk these names; they change in the same commit
  as each move (`web/CLAUDE.md`, Gates).

---

## 6. Order of work (suggested)

1. Fix gating (F1, F13, F19): fine permissions in `visibleNav()`, My pay for everyone paid. Small,
   no new screens, removes dead ends.
2. Settings page: move every rules tab out of daily screens (F5, F10). Low risk, high clarity.
3. Approvals inbox (F4). Reads the same stores; decisions call the same writes.
4. My time and My pay (F3, F7 for self, F20).
5. Team (already decided) absorbs Assignment's desk/live/capacity; Orders gets Inbox and "Nobody on
   it" (follows `plans/orders-redesign.md`).
6. Clients with prospects (needs the owner: leads as a client stage), Billing checklist, Payroll
   checklist with Payslips folded in.
7. Counties with link health; Reports gets Client × month; seed and server tab names aligned (F12).

## 7. Functions I could not place, or that need the owner

| Item | Why |
| --- | --- |
| Loan and advance policy editing | The server hook exists (`domain/loans/useLoansServer.ts:105`, `POST /loans/settings/change`) but no screen calls it; seed uses `LOAN_POLICY`. Proposed home Settings › Pay, but it has to be built, not moved |
| Leads as a client stage | Merging leads into Clients changes the record model (a lead has deal value, owner, lost reason; a client has rates and prefixes). Needs the owner's yes; the fallback is Clients and Leads as two tabs of one "Clients" item |
| Workload number on My work / Performance / Team › Capacity | Open decision 25: the merge shows one number, so the owner must pick it |
| QC's view of department quality | `quality.view` at department scope has no screen a QC can reach; proposed as a Team › Quality view, but the owner has not asked for QC to see colleagues' scores (the "see" QC rule hides scores from the rated person) |
| Staff recording charges and setting waiting statuses | Not possible today; the order redesign adds both. The map assumes it lands |
| Platform console (`/platform`) | Operator tool, not a tenant role; left out of every sidebar as today |
| Reset demo data, Switch company | Stay in the account menu and the workspace button; not part of the redesign |
| Chats ("Needs you") | Only on My work; no full messaging page exists. Proposed as a My work panel; whether it needs its own page is open |
| `/staff/$id` for oneself vs People › person | Proposed a personal My profile; what personal details a staff member may edit themselves is not defined in the code |
| Order intake for leads | The lead's sidebar shows Order intake but the page needs `intake.view`, which the lead template does not obviously include: confirm whether leads should take in orders |
| Server-side `/attend` for Staff | F13 needs a browser check before deciding whether it is a bug or intended |
