# The orders redesign, decided and built (17 and 18 Nov 2026)

The owner's answers a to g of `docs/superpowers/specs/2026-11-17-order-page-redesign-design.md`
section 14, as built on navy-redesign (migrations 0064 to 0066, 0068 to 0070). Where the 18 Nov
rules of `configurable-workflow.md` changed one, the built answer is given and the change named.

| # | Decision |
|---|---|
| a | **Charge amounts.** Everyone who can open the order sees every charge and its amount ("for now"). The client's fee, the fee + charges total and the billable flag's switch stay behind the fees permission. `check:pricing` skips only the Charges section and charge entries in Activity. |
| b | **Charge limit.** Withdrawn (owner, 18 Nov 2026): no limit and no approval (`configurable-workflow.md` W3). |
| c | **Billing.** A charge is billed to the client at cost, no margin, as its own invoice line, once (`invoice_lines.cost_id`, unique). Billable is yes by default; only the fees permission records one as not billable. A charge is refused (422) once the order is Sent or Canceled or the charge is on a drafted or issued invoice; a late charge needs a lead to reopen the order. |
| d | **Waiting statuses.** Replaced (owner, 18 Nov 2026) by the waiting grid (`configurable-workflow.md` W2): Search and Search QC holders set and lift all five with a reason; no follow-up day. Each open wait is an `order_waits` row; a wait a stage holder sets alerts the leads (everyone reaching `orders.move`), and a wait a lead sets alerts nobody. |
| e | **Doc Req follow-up.** No separate Doc Req team: whoever may set it at the stage, and any lead, lifts it. The follow-up day is dropped for now. |
| f | **QC send back.** A QC holder may send an order back to the stage it checks, with a reason; the worker is told and the row says "sent back". |
| g | **QC timer.** A QC's first score starts their timer if they have not pressed Start (the page sends Start before the rating). |

Rulings made while building (`.superpowers/sdd/orders-redesign/progress.md`):

- A lead holding `quality.rate` gets Rate and pass, so a move on is never held for a rating nobody can give.
- `CostOut.billable` stays a required yes/no for everyone (non-breaking contract); amounts were already open.
- Order alerts (past due, waits, send backs) reuse the `order_breached` notification kind, so one mute covers them (open decision 79).
- A lead (`orders.move`) still sends work back without a reason; the reason is required of stage holders only (open decision 78).
