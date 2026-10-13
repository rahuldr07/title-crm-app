# Title CRM PRD (17 Sep 2026): corrections before sign-off

Draft from the review of `Title-CRM-PRD.pdf`. "Decided" items are settled by the owner.
"Proposed" items await the owner's yes or change. P1 to P5 and P9 were approved by the owner on 29 Sep 2026; P11 on 13 Oct 2026.

## Decided

| # | PRD section | Change |
|---|---|---|
| D1 | §1.1 Roles | Remove "fixed permission matrix". Permissions are fully customisable (custom roles; grants by role, department and person), as §8 already says. |
| D2 | §1.1 | Fix the broken reference "§6.3" to "§5.3.4". |
| D3 | §4.3 Payroll | Payroll moves to a later phase. Add: "All tax and statutory rates, ceilings and forms are editable, effective-dated settings, to be confirmed by the client's CA before payroll goes live." |
| D4 | New section: Sign-in & security | Email + password sign-in, forgot password, admin invite links, auto sign-out after inactivity, sign out of all devices. Two-step login (authenticator app or passkey) is optional: each person may turn it on, and a company admin may require it for everyone. Required-for-all is a later version. |

## Proposed

| # | PRD section | Proposed fix |
|---|---|---|
| P1 (approved) | §1.1, §2.4 Stages | Five working stages, each a department: Search → Search QC → Typing → Typing QC → RTS. WIP (search started), Upload (RTS uploading) and Sent (done) are statuses, not departments. |
| P2 (approved) | §2.6.2 Stage budgets | Hold back the buffer (default 10%) first; the stage percentages split the remaining time and total 100% of it. |
| P3 (approved) | §2.4.2, §2.4.4, §5.3.4 | Hard rules nobody can override: department membership, no self-review. Soft rules a Lead/Admin may override with a recorded reason: daily target, availability, county/state/product coverage. "Assign anyway" appears only for soft blocks. |
| P4 (approved) | §4.5 Recruitment, §5.3.2 Staff | Staff enter by hiring (Joined → staff record) or by admin add / bulk import (needed at onboarding). Each record shows how it was created. |
| P5 (approved) | §2.2.1 Turnaround tiers | Priority = half the time, Rush = a quarter, never below 4 hours; editable per client. |
| P6 | New: screens missing from scope | Sign-in screens; detail pages for order, client, staff, lead, loan; "My work"; finishing a stage with notes, documents and QC rating; staff profile (name, contact, department, joining date, date of birth). |
| P7 | New: non-functional | Company data isolated; daily backups with 7-day point-in-time restore; data hosted in the USA; 99.5% uptime target; change log kept 13 months. |
| P8 | §3.2 Invoicing | Delivered orders add lines to the client's monthly invoice, reviewed and emailed as PDF at month end; per-client option "invoice every order". |
| P9 (approved) | §7 Plans & seats | 1 seat = 1 person who can sign in; the plan caps sign-in accounts. |
| P10 | §4 HRMS approvals | Defaults, re-grantable: department lead approves leave, overtime, corrections and swaps for their department; admin approves loans, petty cash and money matters; nobody approves their own request. |
| P11 (approved) | §2.6.3 SLA clock | Clock follows US Eastern time; 24/7 by default; optional business hours Mon–Fri 9:00–18:00 ET with US holidays. India holidays affect staff availability only. |
| P12 | §2.1 On-time target | Set under Company → Turnaround & SLA; default 98%. |
| P13 | §2.5, §3.3 Document formats | One standard report template per company (logo and details editable); client-specific layouts are change requests. |
| P14 | §3.4 Titleflow | Move to "later, once Titleflow provides API documentation"; out of current scope. |

## Added from the owner's PRD walkthrough (29 Sep 2026)

Gaps the walkthrough raised that P1 to P14 did not cover. Proposed, awaiting the owner.

| # | Gap | Proposed fix |
|---|---|---|
| P15 | Qualia integration missing (the real order source) | Add Qualia to §3.4 Integrations: orders arrive ready to confirm, reports go back. Needs Qualia API access. |
| P16 | Upload → Sent has no owner or delivery method | RTS owns Upload. Sent = delivered by email to the client, or by Qualia when connected. Recorded with time and method. |
| P17 | No way to send Doc Req / Clarification requests to the client | From the order, send the request by email to the client contact; the reply is threaded back onto the order. |
| P18 | Stage reassignment after assignment (leave, disable) | A Lead can reassign any open stage. When leave is approved or someone is disabled, their open stages are re-placed automatically (nightly and at approval). |
| P19 | QC scoring entry and criteria | The QC stage owner rates the checked stage 1 to 5 on three criteria (accuracy, completeness, format) before finishing; 3 or below is a defect. |
| P20 | Non-functional and commercial terms | Acceptance criteria per phase, code and IP ownership, hosting, warranty period, timeline and payment milestones per phase (commercial items for the contract, not the software). |

## Three strategic decisions (from the walkthrough)

| # | Question | Effect on the build |
|---|---|---|
| S1 | Own operation first, or SaaS for many companies? | If own operation first, the platform-owner console (§7.1) and plan/seat billing can wait. Company isolation stays (already built, costs nothing). |
| S2 | Build payroll, or buy (Keka / Zoho Payroll)? | If buy: keep attendance and leave, export to payroll; Phase 3 shrinks and the statutory risk moves to the vendor. |
| S3 | Where does TitlePipe fit (automated commitment extraction)? | In this scope or a later phase; decides whether Commitment capture (§2.5) is manual only. |
