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
    sees Orders can export; Leads would lose it.

## Leads

19. **Leads CSV.** Should the leads export (the seed Import fallback) require the `export`
    capability? Today anyone with `pricing` can download it.

## Assignment

7. **Prefer versus load.** Does a "prefer" rule rank before workload, or only break the final tie?
   And does a daily target of 0 mean "never auto-place" or "place last"?

## Billing

8. **Part-paid invoices** can never be reopened. Allow voiding a payment or a refund?
9. **$0 orders** cannot be invoiced, so they stay unbilled forever. Invoice them at $0, or mark
   them as not billable?
20. **Invoice CSV.** Should the invoice export (the seed Export and the server Export CSV) require
    the `export` capability? Today the seed export needs `pricing`, and the server one needs
    `pricing` and `invoices.view`.

## Reports

21. **Reports export.** Should Reports Export require the `export` capability? Today anyone who can
    open Reports (`all`) can download any tab as CSV. The server export already needs
    `reports.export`.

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

## Company

22. **Company export.** Should Company › Your data › Export everything require the `export`
    capability? Today anyone who can open Company (`people`) can download it, with fees and
    invoices only when they also hold `pricing`.

## Accounts and security

14. **Suspended companies** still get breach and follow-up emails. Stop them?
15. **Leads see every staff member's personal details** (personal email, address, date of birth,
    emergency contacts), not only their own departments'. Limit leads to their departments, or put
    those fields behind a separate permission?
16. **Support staff viewing a company's account can read payroll** (payslips, the register, salary
    history); approving and publishing are already blocked. Block reading too?

## Hosting

17. **Provider.** Needs managed PostgreSQL 16 in the US, containers and a key service (AWS, GCP,
    Fly.io, Render). This unblocks BE-11, BE-19, BE-24 and BE-35.
