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
   the time spent in Sent?
6. **Exception statuses.** May an admin turn off "pauses the clock" or "needs a reason" on Hold,
   Doc Req and the others?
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
    and field? Today Leads needs `pricing`.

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

## Reports

21. **Reports export.** Should Reports Export require the `export` capability? Today anyone who can
    open Reports (`all`) can download any tab as CSV. The server export already needs
    `reports.export`. Settled 4 Nov 2026 by 32; not yet built.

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
15. **Leads see every staff member's personal details** (personal email, address, date of birth,
    emergency contacts), not only their own departments'. Limit leads to their departments, or put
    those fields behind a separate permission? Settled 4 Nov 2026 by 36; not yet built.
16. **Support staff viewing a company's account can read payroll** (payslips, the register, salary
    history); approving and publishing are already blocked. Block reading too? Settled 4 Nov 2026 by 37; not yet built.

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

The owner took every recommended answer of `plans/rbac.md` section 12 on 4 Nov 2026. Phase 1
(the shared catalogue) records them as permissions but enforces none yet, so each stays here until
the phase that builds it. Since 6 Nov the seed layer (the demo) partly builds 29 and 31–40: roles
are edited by area and scope (`src/domain/auth/grants.ts`), with the eight templates, a second
role with an end date and effective access; the seed roles map Company admin to Owner, Lead to
Team lead (department) and Staff to Processor (38); the Admin template holds no money (35); there
are no per-person grants (29). Only leave and attendance decisions check the new permissions so
far; every other check reads the old capabilities, which a role's areas compile to. None of it is
on the backend yet. 32, 36 and 37 also settle 18–22, 15 and 16.

28. **Roles per person.** Decided 4 Nov 2026: self-service (own profile, punch, requests, own
    payslips and notifications) is built in for every active person; each person has one job
    role; a second role may be added, optionally until an end date, combined as union with the
    widest scope, and the person page shows effective access.
29. **Per-person exceptions.** Decided 4 Nov 2026 (follows from 28), not yet built: no grants or
    denies on one person or one department; roles only, allow only.
30. **Teams.** Decided 4 Nov 2026: no teams. Scopes are own, department and company.
31. **Order fees.** Decided 4 Nov 2026, not yet built: order fees, price build-ups and costs have
    their own permission (`orders.fees`), separate from invoices and client rates; Owner and
    Accounts hold it.
32. **Exports.** Decided 4 Nov 2026, not yet built: one export permission per area (Orders, Leads,
    Invoices, Reports, Payroll, Company), limited to what the person can see, with the template
    defaults in `plans/rbac.md` section 6.5; Company export for the Owner only. Settles 18–22.
33. **Payroll approver.** Decided 4 Nov 2026, not yet built: the person approving a pay run must
    differ from the one who prepared it (an `own_work` floor). Invoice issuer and payment recorder
    may be the same person.
34. **Overriding a blocking rule.** Decided 4 Nov 2026, not yet built: the Owner holds
    `orders.override` by default, grantable to others; a reason of at least 10 characters, a
    step-up and a log entry; it never lifts self-review, own-request or own-box.
35. **Admin and money.** Decided 4 Nov 2026, not yet built: the Admin template holds no money
    permissions (invoices, rates, deal values, fees, petty cash, loans); Accounts and HR hold them.
36. **Personal details.** Decided 4 Nov 2026, not yet built: personal email, phone, address, date
    of birth and emergency contacts are a separate permission (`people.personal`), Owner and HR
    only; team leads do not see them. Settles 15.
37. **Support sessions and pay.** Decided 4 Nov 2026, not yet built: support sessions are blocked
    from reading pay, ID numbers, personal details and exports. Settles 16.
38. **Moving today's roles.** Decided 4 Nov 2026, not yet built: Company admin becomes Owner, Lead
    becomes Team lead (department scope), Staff becomes Processor; the list of who loses what
    (`plans/rbac.md` section 8.4) is approved.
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
