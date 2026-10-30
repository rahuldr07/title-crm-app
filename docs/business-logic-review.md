# Business logic review (28 Oct 2026)

A read of the code against the docs, at `d7d322f`. Seven readers covered orders and SLA, assignment
and permissions, billing and reports, HR, payroll, accounts and companies, and the front end. Items
marked **checked** were re-read in the code; payroll items marked **run** were confirmed by running
the pure rule functions. The rest are a reader's finding, not yet re-checked. Nothing was changed.

Paths are from the repository root; `M/` is `backend/src/titlecrm/modules/` and `mig/` is
`backend/migrations/versions/`.

## Decided in this review

- Who moves an order: the stage holder finishes their own stage; leads and admins may move any
  order. The finisher recorded on a stage is the person who did the work, not whoever clicked.

## Fixed on 30 Oct

A second round of reviewers re-checked sections 2–8 against the code; these were fixed with a test
each. Billing: invoicing bills every delivered order, not only the caller's; an issued invoice keeps
its frozen client name; one hardened CSV formula guard for reports and invoices (payroll's own
guard hardened the same way). Payroll: a full and final can be approved after earlier payslips;
gratuity counts the last working day; leave encashment rounds once; earlier months' loan
perquisite counts in TDS. HR: same-day half-day leave shares the balance; a night-shift OUT files
under the shift it closes; a punch inside any site's radius is not flagged; each loan's full and
final recovery books in its own first free month; a retired leave type's requests can still be
decided and cancelled. Accounts: the access-export download writes its reveal event; retention
cannot change after a confirmed deletion; an erased account cannot be re-enabled; provisioning
normalises the email to NFC. Assignment: custom-rule overrides are kept per rule; department
membership changes go through the staff edit only. Web: credited invoices parse; seed invoices
stay out of server clients and the company export; the staff list refreshes after a join; order
history names rated, placed and changed events.

Still open and the owner's call: rate cards edited in place and hard-deleted; ratings, notes and
costs on Sent orders; a new due date on reopen; exception status flags; part-paid invoices that
cannot reopen; $0 invoices; settlement statutory filing; rest-day work paid as both comp-off and
overtime (which wins); the 2FA policy default; notices to suspended companies; a role editor
granting what they do not hold.

## 1. The production flow does not work end to end

1. **Fixed** (production-flow plan). **The finisher is the clicker** (checked). `M/orders/service.py:220` sets
   `finished_by_id = ctx.user_id` on every stage a move finishes. Ratings attach to the finisher
   (`M/orders/service.py:341`), so:
   - the QC rating is credited to whoever moved the order, not the worker;
   - a company with one admin cannot leave QC under the defaults (`rating_required` is on,
     `M/orders/models.py:200`; the admin finished the work stage by moving it, cannot rate it as
     their own, and leaving QC needs the mover's rating, `M/orders/rules.py:546-578`) (checked);
   - self-review uses the finisher before the assignee (`M/assignment/planning.py:36-42`), so once
     an admin moves the order, the person who did the search can be placed on its QC.
2. **Fixed** (production-flow plan). **Only admins move or rate** (checked). `orders.move` (`mig/0018:24`) and `quality.rate`
   (`mig/0024:24`) go to admin only. There is no "finish my stage" endpoint
   (`backend/decisions/core-api-design.md:63`), and moves never check who holds the stage
   (`backend/TASKS.md:459`).
3. **Fixed** (production-flow plan). **The web never reads stage holders.** `web/src/domain/orders/orders.api.ts:4-11` drops
   `assignee_id` and `planned_on`; server orders get `a: {}`
   (`web/src/domain/orders/orders.map.ts:100`), so My work is
   empty and `/assignment/my-work` is never called.
4. **Leads cannot open Assignment** in the web: the derived `assign` need comes from `orders.move`
   (`web/src/domain/auth/serverCaps.ts:5`, `web/src/data/org.ts:92`). **Fixed**: `assign` now
   comes from `assign.view`.

## 2. Orders, SLA and pricing

- Order numbers are `ORD-00001` (`M/orders/service.py:76`), not the company prefix (A1).
- Rate cards are edited in place and hard-deleted (`M/clients/service.py:133-151`); the plan says a
  price change is a new row and nothing is hard-deleted.
- The SLA clock runs in each client's own zone (`M/orders/planning.py:98`), not Eastern (P11). No US
  holidays are pre-filled (C4).
- An admin can turn off `pauses_clock` or `needs_reason` on exception statuses
  (`M/company/service.py:59-74`); the docs say these are fixed.
- Reopen keeps the old `due_at` (`M/orders/rules.py:422-433`), so rework always settles as late.
- "Soon" uses 4 wall-clock hours (`M/orders/rules.py:153`) even under business hours.
- Moving a late order into a pausing exception removes it from past-due counts
  (`M/orders/queries.py:184,306`).
- Sent orders can still be re-rated (`M/orders/rules.py:525` blocks only Canceled).
- A redo overwrites `rated_id` on re-rate (`M/orders/service.py:375`), so the first worker's
  defect disappears from statistics.
- Turning `rating_required` on later can strand orders whose QC finisher has left.
- Not built: notes, documents, costs, parties, delivery method (P16), header edit, commitment report.

## 3. Assignment, people and permissions

- The permission editor writes `department_members` (`M/permissions/service.py:137-157`); placement
  reads `staff_departments` (`M/staff/queries.py:212-217`); leave and attendance approvals read
  `department_members`. The staff editor writes both (`M/staff/service.py:167-191`) (checked).
- A prefer rule ranks before load (`M/assignment/rules.py:445-448`); docs say prefer only breaks
  ties.
- Target 0 is auto-assigned when the target rule is off (`M/assignment/rules.py:380,446`); the
  plan says never auto-assigned.
- A county-only coverage level covers nothing: counties are saved without their state
  (`M/assignment/service.py:222-235`) and coverage needs the state (`M/assignment/rules.py:110-111`).
- With no attendance roster nobody is available (`M/attendance/queries.py:364`) and
  `enforce_availability` defaults on, so nothing auto-places in a new company.
- `plan_day` is company-wide (`M/assignment/loading.py:154-164`).
- Overrides are stored per category, so a different custom rule never re-places an overridden stage
  (`M/assignment/rules.py:489-490`).
- Removing someone from a department queues no re-placement (`M/staff/service.py:264-265`).
- `today_in` hard-codes Asia/Kolkata (`M/staff/loading.py:174-175`).
- "A role editor grants only what they hold" is not built (`M/permissions/service.py:84-118`).
- The confirm code is `assignment.over_target`, not `orders.over_target` (ARCHITECTURE).

## 4. Billing, leads, dashboard and reports

- Invoicing is on request, one open draft per client and month (`M/invoices/models.py:25-34`); P8
  describes automatic monthly lines and an emailed PDF. No PDF, email or QuickBooks code exists.
- Drafting and issuing go through order visibility (`M/invoices/service.py:67-71`), so a billing
  role without `orders.view.all` drafts partial invoices.
- An order on a part-paid invoice can never be reopened: the trigger needs credits ≥ total
  (`mig/0034:89-91`) while credits are capped at total − paid (`M/invoices/rules.py:264-285`).
- A $0 per-order invoice cannot be issued (`M/invoices/rules.py:169-172`) and stays unbilled.
- Invoice month uses the client zone (`M/invoices/rules.py:74-75`), revenue the staff zone
  (`M/reports/builders.py:327`).
- Breach notices fire on two days then stop (`M/notifications/jobs.py:21,71,90`).
- "Slow" links count as failing (`M/counties/rules.py:37`).
- The dashboard has no unassigned-stages card.
- Issued invoices show the live client name, not the snapshot (`M/invoices/loading.py:84-85`).

## 5. HR

- Two half days on the same date can overdraw leave: each request's balance ignores the other
  (`M/leave/loading.py:235,364,542`).
- Rest-day work can earn both a comp-off and 2× overtime (`M/attendance/service.py:442-492`).
- Leave's default weekly off is Sunday only (`M/leave/models.py:104`) and ignores the roster; the
  plan says Saturday and Sunday.
- A retired leave type blocks approving or cancelling its requests (`M/leave/service.py:322,362`).
- A balance adjustment does not re-sequence unpaid days (`M/leave/service.py:216-236`).
- Comp-off from approved overtime can never be claimed (`M/leave/service.py:397-400`).
- Petty-cash counts are not blind: counters can read the balance (`mig/0039:29-31`).
- Time rules are one row, not effective-dated, so editing grace rewrites past late marks.
- The geofence checks only the nearest site (`M/attendance/rules.py:128-134`).
- A long night shift's OUT can land on the next day (`M/attendance/rules.py:106,110`).
- Full and final loan recoveries can book a month late (`M/loans/service.py:242-243`).

## 6. Payroll

- A full and final can never be approved for anyone who paid TDS earlier in the year: the draft
  drops their earlier payslips (`M/payroll/loading.py:199-200,230-236,254`) and approval refuses on
  the changed net (run).
- Gratuity counts service one day short (`M/payroll/rules/settlement.py:40-48`): joined 1 Jan 2020,
  last day 31 Dec 2024 gives ₹0 (checked). Also ask the CA about 4 years 240 days.
- Settlement PF, ESI, PT and TDS reach no ECR, ESIC file or Form 138 (`M/payroll/filing.py:132-139`).
- Earlier months' loan perquisites drop out of TDS (`M/payroll/rules/pay.py:308`) (run).
- No surcharge; no no-PAN rate; no previous-employer income; no opening year-to-date.
- Overtime divides by calendar days by default (31, not 26) (run).
- EPS uses the EPF ceiling and has no opt-out (`M/payroll/rules/statutory.py:34-37`).
- Pay can exceed CTC with no warning (`M/payroll/rules/pay.py:207`).
- No attendance lock and no payslip correction: payslips insert only while draft (`mig/0037:283-289`).
- February professional tax, the forms fallback and the Karnataka fallback are in code.
- The owner's five slab questions (`backend/decisions/payroll-deductions.md`) are unanswered;
  Karnataka and Telangana slabs are seeded instead. Every seeded rate starts unconfirmed.

## 7. Accounts, companies and privacy

- Changing retention after a deletion is confirmed leaves the company part-erased
  (`mig/0040:121-136,265-270`).
- An erased leaver can be reactivated, taking a seat and inviting `erased-…@erased.invalid`
  (`M/staff/rules.py:190-193`, `M/auth/service.py:102-110`).
- An invite sent through `/api/auth/accounts` cannot be cancelled and holds a seat.
- Company deletion erases logs before the 13 months P7 promises (`mig/0040:314-317`).
- With the default 2FA policy, admins hold passkey-only capabilities on a password
  (`M/permissions/queries.py:37-40`).
- The security log is written in the caller's transaction (`backend/src/titlecrm/core/security.py:37-60`),
  not its own.
- A suspended company's schedules keep running (`mig/0004:28`).
- The CLI does not NFC-normalise the first admin's email (`backend/src/titlecrm/provision.py:48`).

## 8. Front end

- Seed invoices appear on a real client's Invoices tab
  (`web/src/features/business/clients/detail/ClientDetailPage.tsx:71-72`) and in the company export
  (`web/src/features/configure/company/exportAll.ts:45`); `.env.production` sets
  `VITE_DEMO_IDENTITY=true`.
- Staff and leads cannot reach attendance requests: `/attend` needs the derived `all`
  (`web/src/data/org.ts:109`).
- The rating form ignores `quality.not_qc_finisher` (`web/src/domain/quality/quality.map.ts:145-156`).
- Dashboard chip counts and lists disagree past 1,000 orders
  (`web/src/domain/orders/orders.api.ts:65-66`).
- Overtime below 200% is accepted but paid at 2× with no notice.
- Types are hand-written zod per `*.api.ts`; A1 (generated types) is not started.

## 9. Docs that no longer match the code

- `docs/database-plan.md`: bigint cents and 18 schemas; the code and `backend/ARCHITECTURE.md` use
  `numeric(14,2)` and plain tables.
- `backend/ARCHITECTURE.md` §18 and `backend/TASKS.md` open items still list the invoicing model,
  the department conflict rule, where the on-time target lives and the rule grammar; all are built.
- `backend/decisions/PRD-corrections.md`: P8, P10, P12, P19 and M7 still say proposed.
- C5 says a 15-minute idle timeout; the code and `backend/TASKS.md` use 30.
- Root `TASKS.md`: D1 to D5 say not started; most is built.

## 10. Open for the owner and the CA

1. Order number prefix: `ORD-` or the company's (`KA-10231`).
2. Prefer before load, and what a target of 0 means.
3. SLA clock zone: Eastern for all, or each client's own.
4. The five payroll slab questions, each seeded rate, gratuity at 4 years 240 days, the EPS ceiling.
5. Confirm P8, P10, P12, P19 and M7.
