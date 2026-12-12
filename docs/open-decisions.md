# Open decisions

Questions only the owner can answer. Write the answer under the question; once it is built, move
it to `backend/decisions/` and delete it here. The code keeps today's behaviour until then.

## Orders and pricing

1. **Order number prefix.** `ORD-00001` for every company, or each company's own (`KA-10231`)?
2. **SLA clock zone.** Eastern for every client, or each client's own zone (today)?
3. **Rate cards.** Today a price is edited in place and a card can be deleted, which changes what
   past orders point to. The data plan says a price change is a new card and nothing is deleted.
   Switch to that?
4. **Sent orders.** May a QC rating still be revised, and may notes and costs be added?
5. **Reopened orders.** Keep the old due date (rework always shows late), give a new one, or credit
   the time spent in Sent? A canceled order brought back is the same question: today it keeps its
   due date, moved only by a pause it was in when canceled, and the time spent canceled is not
   credited. Owner: no change for now (21 Nov).
18. **Orders Export.** Should Orders Export require the `export` capability? Today anyone who
    sees Orders can export; Leads would lose it. Settled 4 Nov 2026 by 32; not yet built.
27. **Finishing a stage nobody holds.** The order page and the board refuse to finish a stage with
    nobody assigned, but `finishStage()` itself still lets an `assign` holder finish it. Block it in
    the domain too? Today the domain allows it.

## Leads

19. **Leads CSV.** Should the leads export (the seed Import fallback) require the `export`
    capability? Today anyone with `pricing` can download it. Settled 4 Nov 2026 by 32; not yet built.
24. **Who sees Leads.** The Leads screens need `pricing` only because of the deal value. Should
    Leads get its own capability (as the server's `leads.view` already is), so a lead or sales
    person sees the pipeline without money, with `pricing` kept for the deal value column, KPI
    and field? Today Leads needs `pricing`. Prospects are now the Prospects view of Clients
    (redesign step 6) behind the same gate, so the question stands as asked. Team time is the same
    shape: it opens with `all`, so an HR role that holds `people` without `all` gets no Team time.
    Opening it would be a new rule.

## Assignment

7. **Prefer versus load.** Does a "prefer" rule rank before workload, or only break the final tie?
   And does a daily target of 0 mean "never auto-place" or "place last"?
25. **Which workload number is right.** Three screens disagree for the same person and day: My
    work says 93% with 0 room of 19, How I'm doing says 13 of 19, and Capacity says 19/19 +14.
    Which definition of load (assigned today, finished today, or carried plus added) should all
    three show? Today each keeps its own.

## Billing

8. **Part-paid invoices** can never be reopened. Allow voiding a payment or a refund?
9. **$0 orders** cannot be invoiced, so they stay unbilled forever. Invoice them at $0, or mark
   them as not billable?
20. **Invoice CSV.** Should the invoice export (the seed Export and the server Export CSV) require
    the `export` capability? Today the seed export needs `pricing`, and the server one needs
    `pricing` and `invoices.view`. Settled 4 Nov 2026 by 32; not yet built.

## HR and payroll

10. **Rest-day work** can be paid as both a comp-off and 2× overtime. Which one wins?
11. **Full and final taxes.** PF, ESI, PT and TDS taken in a settlement are not in the statutory
    files. How should they be filed?
12. **Payroll slabs** (with the CA): the five slab questions, each seeded rate, gratuity at 4 years
    240 days, the EPS ceiling.
13. **Confirm** P8, P10, P12, P19 and M7 (`backend/decisions/`).
23. **Approving a settlement.** Approve settlement
    (`web/src/features/hrms/payroll/server/LeaversPanel.tsx:249`) approves with one click. Should
    it ask to confirm first? Today it does not.

26. **Declining leave.** Should Decline ask the approver for a reason, shown to the person? Today
    it does not.

## Company

22. **Company export.** Should Company › Your data › Export everything require the `export`
    capability? Today anyone who can open Company (`people`) can download it, with fees and
    invoices only when they also hold `pricing`. Settled 4 Nov 2026 by 32; not yet built.

## Accounts and security

14. **Suspended companies** still get breach and follow-up emails. Stop them?
89. **Remove the demo identity before real records.** `web/.env.production` sets
    `VITE_DEMO_IDENTITY=true`, so a production build signs in on seed data with any roster email and
    any password whenever the API is unreachable. It stays while no real record exists (the browser
    scripts and the demo preview need it). It must go, and the scripts move to a test-only mode
    (`vite build --mode e2e`), before the first real company or record is loaded; the build should
    then fail when the flag is true on a production target. Today: on.
90. **Remember this browser apart from staying signed in.** The known-browser cookie lasts a year
    whatever "Stay signed in on this computer" says, so on a shared PC a later holder of the
    password skips the email code there. Ask for "Trust this browser" separately, or set the cookie
    only when staying signed in is on? Today: always set.

## Hosting

17. **Provider.** Needs managed PostgreSQL 16 in the US, containers and a key service (AWS, GCP,
    Fly.io, Render). This unblocks BE-11, BE-19, BE-24 and BE-35.

## Look and copy (5 Nov 2026 UI pass)

41. **One secondary text colour (D2).** The "no grey text" rule is kept (every label prints in full
    ink, which is why section labels read loud). Allow one secondary colour at 7:1 or more for
    sub-lines and labels? Today only placeholders have their own quieter token.
42. **A colleague's day load and target.** Staff opening a colleague's page see that person's load
    and daily target (the phone is now hidden, as the server hides it). Keep the load and target
    visible to colleagues, or show them only to the person, `assign` and `people`? Fold into RBAC.
43. **One brand name.** The app says "Title CRM" (sidebar, platform console), the company is
    "Keystone Abstract" (workspace, emails) and the sign-in logo is Firstkey Title. Which name goes
    where?
44. **Admin bottom nav on phones.** Admins get the same bar as staff with the rest under More.
    Should an admin's bar carry Dashboard, Orders, Assignment and Reports instead?
45. **Per-screen bulk actions.** The table bar offers Copy and Clear only. Add Assign, Move stage
    and Export on Orders and My work?
46. **Em-dashes in copy.** About 200 sentences across the screens use an em-dash. Rewrite them as
    commas, colons or full stops app-wide, or keep them?

## Roles and permissions (`plans/rbac.md`)

The owner took every recommended answer of `plans/rbac.md` section 12 on 4 Nov 2026. Each stays
here until the phase that builds it. 28, 29, 33, 36, 37 and 38 (with 15 and 16, which 36 and 37
settle) are built on the backend: `backend/decisions/decisions-2026-11-07.md`. Since 6 Nov the
seed layer (the demo) partly builds 31–40: roles are edited by area and scope
(`src/domain/auth/grants.ts`), with the eight templates; the Admin template holds no money (35).
Only leave and attendance decisions check the new permissions so far; every other check reads the
old capabilities, which a role's areas compile to. 32 also settles 18–20 and 22 (21, Reports
export, is built: `backend/decisions/decisions-2026-11-06.md`).

30. **Teams.** Decided 4 Nov 2026: no teams. Scopes are own, department and company.
31. **Order fees.** Decided 4 Nov 2026, not yet built: order fees, price build-ups and costs have
    their own permission (`orders.fees`), separate from invoices and client rates; Owner and
    Accounts hold it.
32. **Exports.** Decided 4 Nov 2026, not yet built: one export permission per area (Orders, Leads,
    Invoices, Reports, Payroll, Company), limited to what the person can see, with the template
    defaults in `plans/rbac.md` section 6.5; Company export for the Owner only. Settles 18–22.
34. **Overriding a blocking rule.** Decided 4 Nov 2026, not yet built: the Owner holds
    `orders.override` by default, grantable to others; a reason of at least 10 characters, a
    step-up and a log entry; it never lifts self-review, own-request or own-box.
35. **Admin and money.** Decided 4 Nov 2026, not yet built: the Admin template holds no money
    permissions (invoices, rates, deal values, fees, petty cash, loans); Accounts and HR hold them.
39. **Free-text permissions.** Decided 4 Nov 2026, not yet built: the company-made permissions
    that nothing checks are removed; custom roles stay.
40. **Doc Req and department scope.** Decided 4 Nov 2026, not yet built: at department scope Doc
    Req sees orders currently in a status it handles, plus those its members moved out of it.

## Found while walking every flow (6 Nov 2026)

47. **Turnaround and Quality history.** Reports › Turnaround and Quality read the 90-day delivery
    history, which shares no order with the order register (none of the 364 delivered register
    orders is in it). An order sent on screen is added to that history, but the register's own
    deliveries never are. Merge the two (the design's figures on those reports move), or keep the
    history as the design's sample?
48. **Integrations on the demo.** Integrations shows connectors that do nothing on the demo (no
    mail, accounting or storage is reached). Hide the screen on the demo, label it as a preview,
    or leave it as it is?

## Found in the 6 Nov 2026 audit

Each keeps today's behaviour until answered.

49. **Level names.** Rename Level 1, 2 and 3 (for example after their notes: Learning, Standard,
    Everything)? The names come from the generated seed. Today they are Level 1/2/3.
50. **Paused orders already late.** Is an order that was past due when it went on Hold, Fee
    Approval, Eff Date, Clarification or a held Doc Req still past due? Today it reads "clock
    paused" and leaves Past due; only a Doc Req nobody holds keeps its clock running. Related to 6.
51. **Seed documents.** Every seed order starts with three "Verified" documents, even one nobody has
    searched. Show them as sample data, or blank them until documents are on the server? Today
    they stay (Commitment readiness now follows finished stages).
52. **An invoice's month.** Is it the month of the work or the month it is issued? Today it is the
    issue month, one per client: "Aug 2026" (issued 08/01) billed July, so MGR's 1–3 Aug
    deliveries wait for September, and Reports › Money groups by issue month.
53. **Per-order clients.** Should a client on "Per order" terms (NTC) get one invoice per delivered
    order, as the server's `invoices_every_order` does? Today they are batched monthly.
54. **Invoice numbering.** Keep `INV-<year>-<month><nn>` (the seed's `INV-2026-0401` is March's
    first and reads as April; the seed skips 0412, 0418, 0424 and 0430) or a plain running number
    like the server's? Are gaps acceptable? Today the seed ids are unchanged.
55. **A Payments list.** Add one to Invoicing (every payment by date with its reference), or is
    each client's Statement enough? Today only the Statement lists them.
56. **Rest days inside a leave request.** Does a 7-day request over a Sunday charge 7 days or 6?
    Today the balance charges calendar days; attendance and payroll count working days, as the
    server does.
57. **Who counts the petty cash box** when the custodian is the only person who can open petty
    cash: a lead, a second admin, or a `petty_cash.count` holder without `pricing`? Today the seed
    custodian is Gowthami K and Harry Whitfield counts.
58. **Backdated leave.** Allow a request dated before today, or refuse it with a sentence? Today it
    is allowed, labelled "Backdated N days", and reaches the open month's attendance and pay run.
59. **Reimbursement or petty cash.** The same kind of expense (county copy fees) is paid both as a
    petty cash payout and as a payroll claim. Which path is for what? Today both are allowed.
60. **The fixed availability flag** on a person (`avail`). Keep it as a manual "Unavailable" state
    beside approved leave, or remove it so only approved leave makes someone away? Today the engine
    skips the person; Attendance and the Roster say Unavailable, Company › Staff still says On leave.
61. **Department scope before it is enforced.** The Roles matrix shows department scopes marked
    "whole company today". Show them at all until RBAC phase 2? Today they are shown with the mark.
62. **One clients list.** May a `people`-only admin (no `pricing`) open `/clients` with money hidden,
    so Company › Clients can merge into Business › Clients? Today both lists exist.
63. **Payroll settings.** Move them from Company (`people`) to Payroll (`pricing`)? Today they are in
    Company.
64. **Override copy.** "Override a blocking rule: never granted" shows everywhere, while 34 gives it
    to the Owner by default. Keep "never" until 34 is built, or change the copy now? Today "never".
65. **Seat plan.** Keep the seed's "16 over" seat warning as a demo of the rule, or fix the seed to
    30 seats? Today it is 16 over.
66. **The link type "Required" flag.** Build or remove it? Today it shows and nothing checks it.
    (The QC half is answered: a defect needs "What was wrong: field and page",
    `backend/decisions/configurable-workflow.md` W4.)
67. **Assigned and By staff.** Keep both Reports tabs, or fold Assigned's product split into By
    staff's person view? Today both stay.
68. **Mark working.** Once a real re-check exists, should "Mark working" stay, and who may override a
    failing check? Today, on the demo, it is offered only after the address is opened; the server
    has none.
69. **One word for stages nobody holds.** "Unassigned" (Dashboard, sidebar) or "Unplaced" (Reports)?
    Today both are used.

## Found in the 6 Nov 2026 verification

Each keeps today's behaviour until answered.

70. **The month in progress on Payroll.** The payroll register ends at Jul 2026, so August leave,
    including days beyond a balance that are unpaid, reaches no pay run or payslip yet. Open the
    month in progress (Aug 2026) as a draft pay month now, or only once it ends? Today it opens
    later, and the leave row says "Aug 2026 has no pay run yet".
71. **Leave in a closed pay month.** A request dated in a month whose pay is already approved or
    locked (06/16 in June) can still be filed and approved, and its unpaid days reach no payslip.
    Refuse it, or keep allowing it with the note? Today it is allowed and the row says so. Related to 58.
72. **A swap with someone on leave.** Refuse a shift swap when either person is on approved leave
    that day, or let the approver go past it? Today Approve asks first ("Approve this swap anyway?").
73. **Product order on an invoice.** The demo lists an invoice's lines by product in its catalogue
    order (Current Owner Search, Two Owner Search, Update, ...); the server has no hand-set catalogue
    order and lists them by product code, as it lists the products. Give products a position the
    admin sets, or keep code order? Today the server uses code order.


## Work tracking (17 Nov 2026)

74. **Alerts when someone is idle or past a checkpoint.** The work desk shows it live ("Needs a
    look"). Sending an alert to QC and the lead needs a job that runs every few minutes for every
    company, and a job cannot list the companies without a new database function that reads across
    them. Choose: (a) add that function and alert within 10 minutes, (b) a daily digest on the
    existing per-company schedule, or (c) the desk only. Today: the desk only.
75. **Whose time a team quality viewer sees.** Time on orders follows the quality rule: anyone with
    `quality.view`, even at department scope, can read anyone's time. Narrow it to their department?
    Today: as the quality figures.

## Found in the 17 Nov 2026 backend review

76. **What a person's data export covers.** The access export holds the account, activity,
    quality, staff and attendance records. It leaves out loans (with their notes and recoveries),
    leave requests (with reasons and decision notes) and payslips, and an erasure's "kept" list is
    silent about them. Add them to the export, or list them as kept with the legal reason? Today:
    left out.
77. **One weekday rule for leave and attendance.** Leave counts days off from the company's weekly
    off mask; attendance uses each person's roster. Someone rostered Tuesday to Saturday is charged
    leave for Saturday. Should leave follow the person's roster? Today: the company mask.

## Orders redesign and configurable workflow (18 Nov 2026)

Answered on 18 Nov and built: `backend/decisions/orders-redesign.md` and
`backend/decisions/configurable-workflow.md` (6, exception toggles, is answered there: reason
required per status in Company › Workflow, clock pause in Company › SLA).

78. **A lead sending work back without a reason.** A stage holder (QC) must give a reason to send an
    order back; a lead or admin (`orders.move`) may send it back without one. Should the reason be
    required of everyone? Today only of holders.
79. **Order alerts and the breach mute.** Past due, a holder's wait and a send back all arrive as the
    `order_breached` notification kind, so muting one mutes all three. Split them into their own
    kinds (a nullable `topic` on the notice adds it without a contract break)? Today one switch.
80. **Tokens and colours.** The owner will decide the token and colour direction later (a major
    change). Until then the navy look, the three corner sizes and today's tokens stay.
81. **Phase 5: editable stages.** Adding, reordering and retiring stages, each order's own path,
    per-stage budgets and the one contract break (stage fields become strings) are designed
    (`docs/superpowers/specs/2026-11-18-configurable-workflow-design.md` section 8). When, and with
    the one release where web and backend move together? Today the five stages are fixed.

## UI redesign (19 Nov 2026)

82. **CSS budget.** The redesign's kit and shell left 47 B under the 40 KB gzip cap before the
    screen steps, so the cap was raised to 48 KB on 19 Nov (`web/scripts/budget.mjs`), for the
    reason given when it went from 24 to 40 on 11 Nov: so readability work is not traded against
    size. Keep 48 KB, or hold to 40 and prune (the first lever is `classic.css`, the Commitment
    report's frozen copy of the old kit, about 7 KB)? Today: 48 KB.

83. **Link types that are only nice to have.** On Counties a link type marked nice to have still
    counts as missing when a county lacks it, which inflates the missing counts. Should a nice-to-have
    type be left out of "missing"? Today it counts, as before the redesign.
84. **A monthly overtime cap.** The seed keeps no cap on the overtime a person can claim in a
    month, so Approvals reads every seed overtime request as within what the clock counted. Should
    there be a monthly cap, and what is it? Today none.
85. **The role page: confirm or draft bar.** Changing what a role may do asks for a written reason
    and a confirm, where every other setting saves through the draft bar. Keep the reason, since a
    permission change is consequential, or use the draft bar like the rest? Today: the reason.
86. **My profile.** My profile is read-only and names who to ask, because no write lets a person
    change their own record. Should a person edit their own phone, address and emergency contact?
    Today they cannot.
87. **Where an admin lands on a person.** Someone holding `people` opens a person on Overview (the
    record); a lead opens on Work. Should the admin land on Work too? Today: Overview.
88. **Mockups drawn without approval.** The implementers drew five screens' mockups themselves, and
    the reviews accepted them: Team time, Petty cash, My profile, Notifications and People
    (`docs/redesign/ui-2026-11/mockups/`). Walk them and say if any should change.

97. **Which day "due today" means.** The Orders list's Due today and Later windows split at the end
    of the staff zone's day (IST), the same day for everyone on staff. Due dates are US (ET)
    deadlines, and the night shift crosses IST midnight, so Due today rolls over before the shift
    ends. Should "today" follow the IST day, or the client's ET day? Today: the IST day. Owner
    unsure (21 Nov); keep IST.
96. **What a QC rating is for.** Coaching, pay, or a filing requirement: the answer changes whether
    the person rated should see it, and whether raters will ever give a 3. Settings › QC scoring
    showed this as a warning to every admin; it lives here now. Today: unanswered, and no
    screen depends on the answer. Owner: no change for now (21 Nov).

## Client order forms (23 Nov 2026)

Spec `docs/superpowers/specs/2026-11-23-pdf-orders-and-order-form-design.md`.

98. **QC tick list: required or a helper?** On the order page QC gets a tick list of every detail
    and client instruction against the form. Should Rate & pass be blocked until every line is
    ticked? Today (as built): a guide only; it never blocks passing QC.
99. **A revised order for one already in work.** When the inbox catches a revision of an open
    order, should it update that order, or always go to a lead? Today (as built): the person taking
    it in may apply it to the existing order; a person still confirms, and the change is recorded
    in the order's activity. Product, speed and county changes are listed but left for a lead. A
    revision is never created automatically.
100. **Name format for searching.** Do your counties want "LAST, FIRST"? If it varies by county, the
    format could be stored with the county links. Today (as built): every name, the former name
    included, is offered as `LAST, FIRST M` everywhere; no per-county format is stored.
101. **Sending client order forms to Claude.** Scanned forms (faxes) can only be read by Claude,
    which means sending the client's form (names, addresses) to Anthropic, processed in the US.
    May we, and from which hosting? Today (as built): off until an API key is configured; typed
    PDFs are still read by rules, and scanned pages are marked "could not be read" for a person.
    Automatic creation needs it.

## Search (23 Nov 2026)

Spec `docs/superpowers/specs/2026-11-23-search-everything-design.md`; plan `plans/search-everything.md`.

102. **How far back search looks.** Every order ever, or open orders and the last 12 months with a
    "search older" button? Everything is simplest to explain; a limit keeps old, similar-looking
    addresses out of the way. Default (in the plan): every order is searched, and open orders and
    orders received in the last 12 months rank first.
103. **Who sees that a colleague is on leave today** (the fact only, never the reason, kind or
    dates) on a person in search: leads and admins only, or everyone? Default (in the plan): only
    people who hold `leave.view` or `leave.approve`, the leads and admins.
104. **Should HR (people without `orders.view`) find orders in the search box, view-only?** Today
    (as built): the Orders group is hidden for anyone without `orders.view`.

## Team chat (24 Nov 2026)

Spec `docs/superpowers/specs/2026-11-23-team-chat-design.md`; answered questions in
`backend/decisions/team-chat.md`.

105. **The amber "on break" dot.** Attendance has no break punch, so the amber dot only shows on
    seed data; on the server someone on a break shows as checked in. Add a break punch, or drop the
    amber dot? Today (as built): no break state on the server.
106. **Where the chat permissions sit in the role editor.** `chat.use`, `chat.groups.create`,
    `chat.announce` and `chat.moderate` have their own Chat module. Keep it, or fold them into
    another module? Today (as built): their own Chat module.
107. **Chat for new custom roles.** Should a custom role made from now on get `chat.use` by
    default? Roles that existed at migration 0084 got it; a new one does not, so its holders see no
    chat until someone grants it. Today (as built): not by default.
108. **Chat membership in the audit log.** Audit readers can see who messages whom (direct-message
    pairs), group titles and membership history in the audit log. Is that acceptable, or should
    chat membership be left out of the audit screen? Today (as built): shown.

## Intake reading (2 Dec 2026)

109. **Limits on reading mail with Claude.** One global key reads every mail, with no per-company
    switch and no daily cap. Should each company be able to switch it off, and should there be a daily
    cap on mails read? Today (as built): one global key, no cap; a mail whose sender failed DMARC or
    that holds nothing is not sent.

## Automatic orders from mail (2 Dec 2026)

Decided: `backend/decisions/intake-automatic.md`.

110. **Figures before switching on.** Should a client need a minimum (say 20 decided, 95% right)
    before an admin may switch it on? Today (as built): none; the admin decides from the figures.
111. **Mail through the generic hook.** Only Resend's DMARC verdict counts, so mail that still
    arrives by the generic hook is never created automatically. Keep that? Today (as built):
    never automatic.

## Giving out mail orders (4 Dec 2026)

112. **A switch to stop mail orders waiting.** Should a company setting let mail orders be placed
    as soon as they are made again, as typed-in orders are? Today (as built): every mail order
    waits until a lead gives it out.
## Work monitor (11 Dec 2026)

113. **Sending an alert from Team › Work monitor.** The reference sends a lead or a staff member an
    in-app alert (and later Microsoft Teams). The backend has no endpoint that creates a notification,
    and departments have no named lead. Add a send-notification write and a department lead? Today (as
    built): Notify drafts the message and copies it; nothing is sent.
114. **A staff member's own Work monitor.** The reference gives staff "My priority queue" with their
    late and at-risk stages. Team is only for people who assign work. Put it on My work, or leave My
    work's queue as it is? Today (as built): no staff view.

## Two layouts (11 Dec 2026)

115. **A fifth stylesheet.** The Reference layout's look is `public/reference.css` (about 5.3 KB
    gzip), loaded only when a person picks that layout, so the rule of four stylesheets is broken.
    Keep it, or fold it into the kit with `[data-ui]` scopes? Today (as built): kept apart.
