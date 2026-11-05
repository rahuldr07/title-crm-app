# Decisions taken in the 5 Nov 2026 UI fix pass

Taken by the owner's instruction "fix all the issues, make the product ready" for the audit of
5 Nov. Each is built on `redesign-navy`.

| # | Decision |
|---|---|
| U1 | **Assign all keeps the target rule.** Assigning the rest of an order's stages applies the same daily-target rule as assigning one stage by hand: when the plan puts anyone past their target the dialog says who, asks for a reason, and `setAssignments()` refuses without `overTarget` and records the reason on the order history. |
| U2 | **The demo hides what the server hides.** On a colleague's page (`/staff/:id`) staff do not see the colleague's phone or other personal details, on seed data as on the server. The day load and target stay visible for now (open decision 42). |
| U3 | **Recruitment gets Reject, Withdraw and move-back.** A candidate can be rejected or marked withdrawn (each with a reason) and moved back one stage; a candidate opens a detail panel (role, stage, experience, source, applied, note) with those actions. The existing stages stay. |
| U4 | **Staff see their own attendance.** `/attend` is in everyone's navigation; without `all` it is labelled "My attendance" and shows only the person's own month, late marks and requests. |
