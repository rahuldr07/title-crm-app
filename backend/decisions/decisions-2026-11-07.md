# Decisions built in the 7 Nov 2026 backend flows pass

The owner took these on 4 Nov 2026 with the other recommended answers of `plans/rbac.md`
section 12. They are built on the backend (BE-09, `backend/TASKS.md`); how is in
`backend/ARCHITECTURE.md` section 10, "Roles by area and scope". The demo partly builds them in
`web/src/domain/auth/grants.ts`; screens that still read the old capabilities move to the new
permissions with RBAC phases 6 to 11.

| # | Decision |
|---|---|
| 28 | **Roles per person.** Self-service (own profile, punch, requests, own payslips and notifications) is built in for every active person; each person has one job role; a second role may be added, optionally until an end date, combined as union with the widest scope, and the person page shows effective access. When a second role ends, the person and whoever gave it get a notice. |
| 29 | **Per-person exceptions** (follows from 28). No grants or denies on one person or one department; roles only, allow only. The grants and denies that existed were removed, each listed in the company's permission history. Support access stays a flag on the support person, not a grant. |
| 33 | **Payroll approver.** The person approving a pay run must differ from the one who prepared or changed it (the `own_work` floor). An invoice issuer and a payment recorder may be the same person. |
| 36 | **Personal details.** Personal email, phone, address, date of birth and emergency contacts are a separate permission (`people.personal`), held by the Owner and HR only; team leads do not see them. Everyone sees their own. |
| 37 | **Support sessions.** A support session cannot read pay, ID numbers or personal details, and cannot export. |
| 38 | **Moving today's roles.** Company admin became the Owner, Lead became Team lead (department scope) and Staff became Processor; the list of who loses what (`plans/rbac.md` section 8.4) is approved. Department scope works company-wide wherever a screen does not yet filter by department (open decision 61), so a Team lead also cancels and reopens orders. |
| 15 | **Leads and staff personal details** (settled by 36). Leads saw every staff member's personal details; now only `people.personal` holders do. |
| 16 | **Support sessions reading payroll** (settled by 37). Support staff could read payslips, the register and salary history; now they cannot. |
