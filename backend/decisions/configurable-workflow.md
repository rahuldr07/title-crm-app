# The configurable workflow, decided and built (18 Nov 2026)

The owner's answers to `docs/superpowers/specs/2026-11-18-configurable-workflow-design.md`
(sections 0 and 7), built on navy-redesign as phases 1 to 4 (migrations 0063 to 0067, 0069).
How each is stored is `backend/ARCHITECTURE.md` section 5, "Workflow configuration".

| # | Decision |
|---|---|
| W1 | **Rules first.** Phases 1 to 4 ship: waiting statuses, who may set them per stage, department access and the QC words are company data edited in Company › Workflow. The five stages, their order, which stage checks which and RTS as the delivering stage stay fixed. Adding, reordering and retiring stages is phase 5, later. |
| W2 | **Per-stage waits.** Search and Search QC holders may set and lift Hold, Doc Req, Clarification, Eff Date and Fee Approval; Typing, Typing QC and RTS holders none. This is the seed of the waiting grid, which a company may change. A lead (`orders.move`) may set and lift any active waiting status at any stage. Each needs a reason (the company may turn that off per status). No follow-up date for now. |
| W3 | **Fees are not approved.** Fee Approval is an ordinary waiting status. Nobody approves a fee or a charge: no limit, no approval state, no decide endpoint, and recording a charge never moves an order. This replaces decisions b and d of `orders-redesign.md`. |
| W4 | **One QC score.** A rated stage takes one score, 1 to 5, each with a word (seed 1 Critical, 2 Non critical, 3 MIS, 4 Average, 5 Good). At or under the defect line (3 by default) it is a defect and needs "What was wrong: field and page". Ratings made with three criteria take the least of the three as their score; the three stay stored as history, so no defect flag or count moved. |
| W5 | **Retire, never delete.** Waiting statuses (and, later, stages) are added, edited, retired and reactivated, never removed. A retired status cannot be entered, by a lead either; orders on it stay until lifted as usual; its grid cells are kept. |
| W6 | **Works and sees.** Department access is a grid of departments against stages: Works (members can be assigned the stage; every stage needs one), Sees (members see orders on that stage and follow its workers on Team) or none. Seed: each department works the stage with its code, a QC department sees the stage it checks. Leads are not limited by the grid. |
| W7 | **Open orders keep their stages.** An order in work when the workflow changes keeps the stages it started with (its own `order_stages` rows); only the rules follow the live settings, from the next click. |

Assumptions the owner may change (spec section 7), built as written:

- A3. "Department" in the waiting grid means anyone in a department that works the stage, holding it or not; Holder is the separate option, and the seed uses Holder everywhere.
- A6. A company renames the five QC words; the scale, its order and the sentence rule are fixed.
- A7. Exactly one delivering stage, always last (RTS). It matters only once stages are editable.

Rulings made while building (`.superpowers/sdd/*/progress.md`):

- Self-review pairs come from the QC stage and the stage it checks (Search QC to Search, Typing QC to Typing), never from the sees rows.
- Creating or re-pairing a department (`qc_of_department_id`) replaces its sees rows (migration 0067), so pairings work before the editor is used.
- Reports count the orders the lists show, sees access included (`visible_order_ids`).
- A retired status keeps its board column while orders sit on it.
