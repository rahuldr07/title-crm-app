# Orders redesign: the order page, the Orders area and the overview (v3.1)

Date: 17 Nov 2026. Status: proposal, not built. Nothing in `web/src`, `backend/src`, `tests` or
`contracts/` was changed for it.

Mockup, in the navy-header look the owner chose (`2026-11-17-visual-refresh-design.md`):
https://claude.ai/artifact/BH2H8UggiA7ZA8nvUfjkry, with switchers for screen (order page, Orders
list), role (eight) and width (desktop, phone). Its source is
`/tmp/claude-1000/-home-rahul-projects-Title-CRM/8e33f8e9-4c0c-47ea-86ca-9a0c86b3ce9d/scratchpad/redesign/order-page-mockup-v4.html`;
earlier versions sit beside it. The scratchpad is temporary; copy the file to `docs/redesign/` if
it should be kept. The order page has no tabs: the sections below replace them. The Commitment
report is out of scope.

Screenshots of today's screens: the order page per role in `redesign/today/`; the Orders list,
board, dashboard, My work and the seed order tabs in `redesign/today2/`.

## 0. What changed

The owner's correction to v2: the search is not typed into the app. The team keeps the documents
in a shared file box they already run themselves, and the app's job is to pass the order from one
stage to the next. "No need of those at all, we will just pass the orders, that's all."

| v2 | v3 |
| --- | --- |
| Each stage was a flow of steps with fields to fill | A stage is Start, Pause, Finish and pass on. The work happens outside the app |
| Findings, instruments, taxes, a generated report | Removed |
| Search QC marked each section OK or Problem | QC gives three scores and passes, or sends back with a reason |
| A Documents section, receipts as files | Removed. A charge records "receipt: yes or no" |
| Finish needed every step done | Finish is always available to the holder |
| List rows said "step 4 of 7" | Rows say who has it now and whether they are working, and the stage checkpoint |

v3.1 adds: every stage's panel spelled out, Typing, Typing QC and RTS included (section 5); the
real QC scale and defect rule; the owner's answers (section 14); and the mapping of every part to
the components the app already has (section 12).

Kept from v2: charges (section 6), waiting statuses set by the holder (section 7), the Orders
list, board and overview (section 8), the role views.

Kept from v1: the work panel worked out by one pure function, the stage rail as the reassign
control, one Activity feed in place of History and Notes, rating in the QC panel, the phone sticky
bar, keys, states and accessibility.

## 1. Sources, and how sure each part is

- **Decided or built**: a decision file, the backend code or the contract says so.
- **Seed**: the demo front end does it on bundled data; the server does not.
- **Guess**: no doc says it. Marked "(guess)".

| Topic | Source |
| --- | --- |
| Statuses, kinds, pause and reason flags | `backend/decisions/data-model.md:164-167`; `backend/src/titlecrm/modules/orders/rules.py:67-84` |
| Who may move where | `rules.py:247-260` (`allowed_targets`), `rules.py:366-395` (`own_move`), `service.py:373-405` |
| What a move does to the clock and stages | `rules.py:403-446` (`_effects`), `service.py:255-261` |
| Five stages; Doc Req is a status, not a department | `backend/decisions/decisions-2026-09-29.md:49` (M1), `PRD-corrections.md:19` (P1) |
| Upload and delivery method | `PRD-corrections.md:41` (P16); `models.py:68-70` |
| Costs | `models.py:334-344`, `schemas.py:198-209`, `service.py:219-232`, `backend/ARCHITECTURE.md:1929` |
| Fees permission | `plans/rbac.md:236`; `docs/open-decisions.md` 31 and 35 |
| No money for people without `pricing` | `web/CLAUDE.md:721-724` (`check:pricing`) |
| Order fields on the server | `models.py:81-118`, `models.py:306-310` (parties) |
| Rating | `rules.py:521-527`, `rules.py:611-681`; scale, criteria and copy in `docs/redesign/10-production-orders.md` "Quality tab" |
| Stage budgets | `docs/redesign/10-production-orders.md` 1.6 (`web/src/data/budget.ts:23-34`); server `backend/sla/rules.py:81` |
| Routing and self-review rules | `docs/redesign/11-production-workflow.md:118-127` (r5, r4) |
| One report template per company | `backend/decisions/PRD-corrections.md:31` (P13) |
| Existing components | `web/src/shared/ui/*`, `web/src/styles/kit.css`, `web/src/styles/tokens.css` |
| Work marks, the desk | `plans/work-tracking.md`; `rules.py:54-64`; `GET /api/orders/desk` |
| County link types | `web/src/data/catalog.ts:172-177` |
| Orders list, board, dashboard today | `docs/redesign/10-production-orders.md` 2.1, 2.2; `web/src/features/production/orders/orderBoard.ts`; `redesign/today2/` |

Two corrections from the docs that still stand:

- Doc Req has no holder on the server (M1); the seed's Doc Req department
  (`web/src/features/production/orders/detail/holdNote.ts`) is seed only. It is a waiting status.
- The server's invoices never read `order_costs` (nothing outside `modules/orders` references the
  table). "Billed on at cost" is seed copy. Gap B6.

## 2. Intent

The team works in three places: the list of orders, one order, and the overview that says what
needs a person. The app does not hold the search or the report. It holds who has the order, for
how long, what it costs, why it stopped, and how well it was done.

- **The order** shows whose turn it is and gives that person one button to pass it on.
- **A stopped order is a first-class thing.** Whoever finds the problem says what the order waits
  for, and that sentence follows the order to the list, the board and the overview.
- **A charge is recorded by the person who paid it**, without that person seeing the client's fee.

## 3. Goals, non-goals, anti-goals

Goals

- The holder's next action is one click or one key, on screen without scrolling at 1440 × 900 and
  in a sticky bar on a phone.
- A QC rates and passes in one place: three scores and one button.
- A holder can stop an order in two clicks and one sentence, and everyone can see why it stopped.
- A waiting order is never lost: it has an age, a follow-up day and an owner on every screen.
- A charge takes under 20 seconds to record and never shows the fee or a total to staff.
- The list, the board and the overview use the same words, chips and filters as the order.

Non-goals

- Anything about the content of the search, typing or the report: fields, findings, documents,
  files, a link to the shared box. The owner ruled these out.
- The assignment engine, intake, billing screens and HR, beyond what charges and waiting statuses
  must read or write (section 11).
- A real-time page. Reads refresh after a write and on focus, as today.

Anti-goals

- No control a role can never use. No disabled Cancel for staff.
- No money for a person without the fees permission, except the amount of a charge they recorded
  themselves (decided, section 14).
- No client-side business rule the server does not also enforce.
- No toasts for refusals, no dialogs for routine moves, no colour as the only signal.
- No free pause: a waiting status always carries who set it, why, and a follow-up day.

## 4. The order page

Top to bottom, the same for every role. Only the work panel changes.

```
Head        ORD-00001 [copy]  (Search)                              Due to client · in 14h 41m
            118 Sara Ln, Johnstown, PA 15902 · Cambria County       Tue 17 Nov, 3:05 PM ET
            MGR · LIEN · Standard · File MGR-24817                  Wed 18 Nov, 1:35 AM IST
Stage rail  (●) Search      (2) Search QC   (3) Typing     (4) Typing QC   (5) RTS      | Sent
            You             JP Ramesh       Pavan Kumar    Damodaran M     Gowthami K
            Working · 42m
┌ Work panel (2/3) ───────────────────────────────────┐ ┌ Order (1/3) ──────────────┐
│ YOUR STAGE · Search            checkpoint, IST      │ │ Charges   [Add a charge]  │
│ 42m ● Working since 10:12 AM IST                    │ │ Order                     │
│ [ Note for JP Ramesh at Search QC (optional)      ] │ │ Property and parties      │
│ [Finish & pass on to Search QC] [Pause] [Move to waiting ▾]  County links          │
└─────────────────────────────────────────────────────┘ │ Turnaround                │
┌ Activity ───────────────────────────────────────────┐ └───────────────────────────┘
```

- **Head.** Number, status, address, client, product, tier, file number, each with copy. Due block
  top right: the client's instant in ET, the same instant in IST, time left. When the order waits:
  the waiting chip and "Clock paused · 14h 41m left when it stopped". A holder gets their place in
  the queue. Report, and Edit details with `orders.edit`.
- **Stage rail.** Five stages and Sent; each shows the holder and one line ("Working · 42m",
  "Not started · by 1:30 PM IST", "Done · 1h 36m", "Rated 4.3", "Sent back by QC",
  "Waiting · Doc Req"). With `assign.manage` each unfinished stage opens the person picker.
- **Work panel.** Section 5.
- **Order column**, in this order:

| Section | Content | Server today |
| --- | --- | --- |
| Charges | Section 6 | Partly (`order_costs`) |
| Order | Client, file number, product, tier, received (ET), channel, instructions | Yes, except channel (`models.py:81-108`) |
| Property and parties | Address, county, parcel, borrowers or buyers, sellers, effective date | Yes (`parcel_number`, `effective_on`, `order_parties`) |
| County links | The four link types for the county with their health | Yes (`/api/counties`, `/api/link-checks`) |
| Turnaround | Promise hours, a checkpoint per stage in IST, pauses | Yes |
| Fee | Fee and build-up, fees permission only | Yes |

  No Documents section. A field has one home; a field the server does not hold is left out.
- **Activity.** One feed, newest first. Filters: All, Notes, Moves, Charges, Waiting. The note
  composer is the first row. A charge entry never shows an amount.

The eight tabs of today become: Details → Order column; Assignment → the rail; Quality → the QC
panel; Costs → Charges; History and Notes → Activity; County links → Order column; Documents →
removed. Old `?tab=` links scroll to the matching section.

## 5. The work panel, per stage and role

Worked out by one pure function, `nextStep(order, viewer, …)`, in a `.ts` beside the page. The
`.tsx` only renders it; the same result fills the phone's action bar.

The five stages and what each person does. The work itself is outside the app.

| Stage | Holder in the mockup | What the work is | Budget share | Panel |
| --- | --- | --- | --- | --- |
| Search | Sathya Moorthy | The search, kept in the team's shared box | 50% | Start / Pause → Finish & pass on to Search QC, optional note → Open next |
| Search QC | JP Ramesh | Checks the search | 11% | Three scores → Rate & pass to Typing, or Send back to Search |
| Typing | Pavan Kumar | Types the client's report from the search package, on the one standard report template the company has (P13) | 25% | Start / Pause → Finish & pass on to Typing QC, optional note → Open next |
| Typing QC | Damodaran M | Checks the typed report | 10% | Three scores → Rate & pass to RTS, or Send back to Typing |
| RTS | Gowthami K | Uploads and delivers (P16) | 4% | Start / Pause → Start upload (status Upload) → Mark sent with the delivery method |

Shares are of the promise after the 10% buffer (`10-production-orders.md` 1.6; server defaults
5000/1100/2500/1000/400 bps). Who gets a stage is the assignment engine's business: a routing rule
can send a product to a group, for example r5 "LIEN typing group" for product LIEN at Typing
(`11-production-workflow.md:122`). The order page shows the result on the rail and does not repeat
the rules.

| Viewer | Sees first | Primary | Secondary |
| --- | --- | --- | --- |
| Holder of Search or Typing, not started or paused | "Your stage: Typing", checkpoint in IST | **Start work** (S) | Finish & pass on, Move to waiting (W) |
| The same, working | Timer, "since 1:52 PM IST"; at Typing the note the last stage left | **Finish & pass on to Typing QC** (F), optional one-line note for the next person | Pause (S), Move to waiting (W) |
| Holder, just finished | "Passed on to Typing QC. Damodaran M has it now." | **Open next: ORD-00002** (N) | Back to my work |
| Holder of Search QC or Typing QC | "Check Pavan Kumar's typing", the scale, three score rows, the comment | **Rate & pass to RTS** (F) | Send back to Typing with the problem (gap B2), Start / Pause, Move to waiting |
| RTS holder | "Your stage: RTS", a line saying each worked stage is rated (or which is not) | **Start upload**, then **Mark sent** (F) with "Delivered by": Email (default, `service.py:391`), Qualia, Titleflow | Pause, Move to waiting |
| Holder while the order waits | The waiting band (section 7) | **It is in: resume Typing** (not on Fee Approval) | Change the follow-up, add a note |
| Lead, admin (`orders.move`) | "Search · Sathya Moorthy is working on it", timer, checkpoint | **Move on to Search QC** | Move to… (waiting statuses, back, cancel), Reassign; Take off waiting when it waits |
| Fees permission | Whatever their role gives, plus Fee and the charge decisions | — | — |
| On the order, not the holder | One line: "View only. Search is with Sathya Moorthy, working 42m. It reaches you at Typing." | none | Go to my work |
| Sent | "Delivered on time, Tue 17 Nov 12:02 PM ET, by email" | none (Reopen with `orders.reopen`) | Report |
| Cancelled | "Cancelled by … · reason" | none | — |

**Finish** does not require Start (today's behaviour). The note travels as the move's `note`.

**Rating (Search QC and Typing QC).** The copy is the app's own (`10-production-orders.md`
"Quality tab"):

- Criteria: **Accuracy** "Do the typed values match the instrument?", **Completeness** "Is every
  required section present?", **Formatting** "Dates, names, money and recording references to the
  client format".
- Scale: 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good. 1 is the worst outcome, 5 the
  best. Bands for the overall: Excellent ≥ 4.5, Room to improve ≥ 4, else Needs attention.
- A 3 or below on any criterion is a defect (`rules.py:525`). A defect needs "What was wrong: field
  and page" before it can pass (the seed's defect form already asks for this sentence; the server
  does not require it, gap B11).
- Nobody rates their own work: a person who worked the stage can never hold or rate its QC stage
  (rule r4, locked, `11-production-workflow.md:127`; server `rules.py:611-646`). The panel says so
  in one line.
- Rate & pass saves the rating, then moves. Pass is off, with the reason, until all three are
  scored and a defect has its sentence.
- The QC's first score starts their timer if they have not pressed Start (decided, section 14).

**Send back** opens a field "What … has to fix: field and page" in the panel and moves the order
to the stage the QC stage checks. Today the server refuses it for a holder (`rules.py:391-395`);
until gap B2 is closed the button is shown only to `orders.move`.

**Sent.** A rating on every worked stage is required before Sent when the company asks for it
(`rules.py:649-681`). RTS sees "Search rated 4.3 by JP Ramesh · Typing rated 4.7 by Damodaran M";
when one is missing the line names it and Mark sent is off with that reason, so nothing is refused
late.

**Lead moves.** Forward is the primary button. Move to… groups the targets: Waiting (each asks for
a reason in the panel), Back (earlier stages), Close it (Cancel, with `useConfirm` and a reason).
No Undo after a move. **Reassign** is the stage on the rail.

Clicks: finish a stage 3 and a dialog → 1; rate and pass about 11 → 4; put on hold (lead) a dialog
with a select → menu, reason, confirm in the panel; move to waiting (holder) not possible → 3.

## 6. Charges

**Today.** A cost is a description, an amount and a billable flag (`schemas.py:198-209`). Adding,
removing and seeing one all need `pricing` (`service.py:219-232`, `ARCHITECTURE.md:1929`). The
planned `orders.fees` permission covers "see fees and price build-ups; add costs" for Owner and
Accounts (`plans/rbac.md:236`, decision 31). The people who pay county fees cannot record them.

**Proposed.** Split recording from deciding.

| | Record a charge | See amounts | Decide billable, approve, see fee and totals |
| --- | --- | --- | --- |
| Holder of the current stage | Yes | All | No |
| Lead (`orders.move`, no fees) | Yes | All | No |
| Fees permission (`orders.fees`; today `pricing`) | Yes | All | Yes |
| On the order, not the holder | No | All | No |

| Field | Values | Notes |
| --- | --- | --- |
| Kind | County copy fee, Certified copy, Recording fee, Court or docket fee, Tax certificate, Third-party abstractor, Courier, Other | The list is a guess; the docs name only "copy fees, county fees" (`database-plan.md:1194`) |
| Amount | USD, two decimals | |
| Paid to | County office or vendor | |
| Paid how | Company card, Petty cash, My own money | Records the fact. How a person is paid back is open decision 59 and is not touched here |
| Receipt | Yes / No | A flag, not a file |
| State | Recorded → Approved or Declined | Recorded by the payer; decided by the fees permission |
| Billable | Yes / No | Default yes (`models.py:343`); only the fees permission changes it |

Rules:

- Everyone who can open the order sees every charge with its amount and the charges total (owner,
  17 Nov 2026: "everyone can see the cost for now"). The client's fee, the fee + charges total and
  the billable flag stay behind the fees permission.
- A charge over the company's limit ($25.00 for now, changed in settings) is saved as "Needs approval" and the page offers
  "Ask for approval", which moves the order to Fee Approval with that charge attached. Approving or
  declining it resumes the order (section 7). A charge at or under the limit is recorded and the
  work goes on.
- Removing: the person who recorded it while it is still Recorded; after that the fees permission.
  A soft delete, as now (`removed_at`).
- Activity logs the kind, the payee and the amount.
- With the fees permission the section ends "Fee $23.00 + charges $4.50 = $27.50" and each row has
  Approve, Decline and the billable switch.

`check:pricing` (`web/CLAUDE.md:721-724`) signs in as a lead and fails on any dollar figure. Charge
amounts are now shown to everyone on the order, so the check needs one named exception: the
Charges section and charge entries in Activity on the order page (decided, section 14). The
client's fee stays covered by the check.

## 7. Waiting statuses

The five exception statuses (`data-model.md:166`): Doc Req, Hold, Fee Approval, Eff Date,
Clarification. The front end already calls the group "waiting" (`statusGlyph.ts:7`).

**Today.** Only `orders.move` may enter one; a holder's only move is one step on
(`rules.py:366-395`). Each needs a reason and pauses the clock by default (open decision 6 asks
whether an admin may turn that off). Entering one remembers the status left (`resume_status`) and
stamps `paused_at`; leaving goes back there, or to another waiting status, and the due date moves
by the paused time (`rules.py:403-446`, `service.py:255-261`). The holder keeps the stage, their
work mark ends with reason `held`, and Start is refused until the order returns
(`plans/work-tracking.md:41`). A holder cannot take it off (`rules.py:373-381`).

**Proposed.**

| Status | Use it when | Asked with the reason | Waits on | Comes back when |
| --- | --- | --- | --- | --- |
| Doc Req | A document is missing or cannot be read | Document kind, from whom | Client or county | Whoever follows it up says it is in |
| Clarification | The order itself is unclear: a name, the address, the scope | The question | Client | The answer is in |
| Fee Approval | A charge needs approval | The charge (section 6) | Fees permission | The charge is approved or declined |
| Eff Date | The county index has not reached the date needed | Index good through, date needed | County | The date is reached |
| Hold | Anything else | Until when, if known | Client or lead | Whoever set it, or a lead, takes it off |

Every one also takes a follow-up day. The extra fields are a guess beyond "a reason".

| | Move to a waiting status | Take it off |
| --- | --- | --- |
| Holder of the stage the order is on (QC holders too) | Any of the five, with the reason | Their own order's Doc Req, Clarification, Eff Date and Hold |
| `orders.move` (lead, admin) | Any, on any order (today) | Any (today) |
| Fees permission | — | Fee Approval, by deciding the charge |
| On the order, not the holder | No | No |

What happens:

- **Clock.** Stops; the page says how much time was left. On return the due date moves by the
  paused time. Whether an order already late still counts as late while it waits is open decision 50.
- **Holder.** Keeps the stage; the work mark ends (`held`); the order moves from "Mine now" to
  "Waiting" in their list.
- **Lead told.** The department lead is alerted when a holder sets one; the overview lists every
  waiting order with who set it and its age.
- **Coming back.** One button, "It is in: resume Search", one line of what came back; the order
  returns to `resume_status` and the clock restarts. The holder is alerted if someone else did it.

How it shows:

| Place | A waiting order |
| --- | --- |
| Order head | The waiting chip; due block "Clock paused · … left when it stopped" |
| Stage rail | The stage it left: pause mark, "Waiting · Doc Req" |
| Work panel | A band in place of the actions: status, the reason in the setter's words, who set it and when (IST), waiting on, follow-up day, where it comes back to; resume, change the follow-up |
| Orders list | Stage column: the waiting chip, "from Search · waiting 1d 4h on client · follow up today", the reason on up to two lines. Due column: "clock paused". A **Waiting** view with its count. Today paused orders have no view of their own on the list (`10-production-orders.md` 2.2) |
| Board | A second lane, **Waiting**, one column per waiting status that has orders (`orderBoard.ts:27-29`); a card shows where it came from, its age and the reason |
| Overview | A **Waiting** tile (count, oldest, overdue follow-ups) and a "Waiting on someone" panel grouped by status |
| My work | "My waiting orders" with resume on each row |
| Activity | "Sathya Moorthy moved it to Doc Req" with the reason; "… took it off Doc Req and resumed Search" |

## 8. The Orders area

### 8.1 List

One screen, `/orders`, List or Board, same filters.

| Column | Content |
| --- | --- |
| Order | Number (mono); client · product |
| Property | Address; county, state |
| Stage | Status chip. Under it for an order in work: the stage checkpoint in IST and "on track", "behind its checkpoint" or "sent back by QC". For a waiting order: where it came from, age, whom it waits on, follow-up, the reason |
| With | Who holds the current stage and their state from the work desk: "working 42m", "not started", "idle 50m", "paused", "nobody yet". Replaces today's six avatars |
| Due to client | Time left; the instant in ET; IST as well for staff; "clock paused" for a waiting order |
| Signals | Marks without money: charges recorded, a charge waiting for a decision, sent back by QC, notes |

Saved views per role (counts follow the other filters, as today):

| Role | Views | Default |
| --- | --- | --- |
| Staff | Mine now · Waiting · Coming to me · Finished | Mine now |
| QC | To check · Waiting · Coming to me · Finished | To check |
| Lead, admin | Open · Late · Due soon · Waiting · Nobody on it · Delivered | Open |
| Fees permission | the lead's, plus Charges to decide | Open |

"Mine now": the stage I hold is the order's current stage. "Coming to me": I hold a later stage.
Staff see only orders they are on, as today. On a phone a row is a card.

**Filters (owner asked to enhance them, 17 Nov 2026).** One bar above the table, inside its card:

- **Search** across order number, property, client and client file number, with `/` to focus it.
- **Filter chips, always out:** Stage (with the stage rings, waiting statuses included), Due (Late,
  Due today, Later, Clock paused), With (Me, Nobody yet, then people), Client, and **More** (Sent
  back by QC, Charge to decide, Has a note, Holder idle, Product, Tier, County, State). Each opens
  a checklist where every option shows how many orders it would leave, given the other filters;
  the popover ends with Clear and "Show N orders".
- **Active filters** show as removable tags ("Due: Late ×") with Clear all, and "Showing N of M".
- **Saved views:** with any filter set, "Save as a view" names it and adds it after the role's
  views in the band's tabs, kept per person (`tablePrefs.ts`, as column choices are today).
- **Sort** (Due first by default; Newest; Stage; Client) and List / Board sit on the same bar.
- **Phone:** search on top, the chips scroll sideways, a popover opens full width with 44 px rows.
- Counts are worked out on the orders the page has loaded (server pages, up to five), and the bar
  says so when the list is truncated.

This grows `FilterBar` (it tucks unset facets behind "+ Filter" today, per
`docs/redesign/filters-preview.html`): a `facets` mode that keeps up to five chips out with option
counts, plus `tags` and `saveView`. Other screens keep today's tucked behaviour.

### 8.2 Board

Two lanes. **In work**: Search, Search QC, Typing, Typing QC, RTS (WIP folds into Search and Upload
into RTS, `rules.py:75-83`). **Waiting**: one column per waiting status that has orders. Dragging
a card you hold onto a waiting column opens the same reason form as the order page. The server
keeps checking the move, as today (`orderBoard.ts:13`).

### 8.3 Overview

`/dash` for people who see every order, `/mywork` for staff.

Lead and admin: tiles Past due, Due within 4h, **Waiting**, Open, On time 30 days; **Where the
work is** (the five stages with counts, who is working now, idle over 30 minutes, nobody on it,
from `GET /api/orders/desk`); **Waiting on someone**; **Needs attention** (late and due soon).

Staff: tiles Mine now, Working on, Waiting, Finished; Up next; My waiting orders.

### 8.4 Per-role summary

| Role | Order page | List | Overview |
| --- | --- | --- | --- |
| Holder | Start, Pause, Finish & pass on; Move to waiting; Add a charge (own amounts) | Mine now | My work |
| QC holder | Three scores, Rate & pass, Send back; Move to waiting; Add a charge | To check | My work |
| Lead, admin | Move on, Move to…, Reassign on the rail, Take off waiting, Cancel, Reopen, Edit details; charges without amounts | Open | Tiles, where the work is, Waiting on someone |
| Fees permission | plus Fee, totals, Approve / Decline, billable | plus Charges to decide | the same |
| On the order, not the holder | One line; read-only; no amounts | Coming to me | My work |

### 8.5 Team (QC follows the people they check)

The owner asked for this first ("QCs can check whether the searchers are doing work or not, on
what order they are working"). The server part is built: `GET /api/orders/desk` with the role scope
in `orders/desk.py` (everyone sees themselves; a QC department sees the department it checks,
`qc_of_department_id`; `assign.view` at department scope sees its departments; company scope sees
everyone), `WorkDesk` on My work and the Assignment Desk tab. The redesign gives it its own view in
the Orders area:

- **Where (decided 17 Nov 2026).** Its own sidebar item, **Team**, under Production after My work,
  shown only to people the desk returns others to (QC, leads, owners), with a badge of how many
  need a look (`navCountsFrom`). It is about people, not orders, so it is not a view of the Orders
  list. The Assignment Desk tab becomes a link to Team, so there is one screen. My work keeps its
  short desk panel for QC, linking to Team.
- **Head.** The band with "Team · Search" (the department checked), and a figure strip:
  Working, Needs a look, Idle, Done today.
- **Views.** Needs a look (default) · Everyone · Working · Idle.
- **Rows.** Person and department; Now (order number and stage, or "last: ORD-…" when idle);
  State (Working 42m, Paused, Idle 45m, Not checked in, On leave); Checkpoint in IST, red when
  past; Today (stages done of planned, time on orders); Open order. "Needs a look" (idle over 30
  minutes, or working past the stage checkpoint) rows are tinted and sort first, from
  `needsALook()` in `desk.ts`. Not checked in and On leave are shown but not counted there.
- **Refresh.** Polled every 60 s, as today. Times in IST.
- **Phone.** Rows become cards; the strip and views scroll sideways.

No backend change. "Not checked in" and "On leave" come from the desk row's state (`off`,
`leave` in `DeskState`).

## 9. Phone, keyboard, states, accessibility

As v1, with these points.

- **Phone.** One column: head, a one-line rail, work panel, Activity, Order sections. The primary
  action is in a sticky bar above the bottom nav, 48 px tall. Menus and forms open in place. The
  board's lanes stack. Nothing scrolls sideways.
- **Keys** (`src/shared/lib/shortcuts.ts`): `S` start or pause, `F` the primary move, `N` next in
  queue, `C` note, `R` first score, `1`–`5` a score, `W` move to waiting, `A` add a charge.
- **States.** Loading skeletons; write pending disables the panel; a refusal shows the server's
  sentence under the buttons (`role="alert"`), never a toast; a stale order (409) re-reads and the
  panel re-derives; nobody on the stage: "Nobody yet", a lead's primary is Assign.
- **Accessibility.** WCAG 2.2 AA. The rail is a list with `aria-current="step"`; scores are radio
  groups; the waiting band is `role="status"`; "amount hidden" is text; every disabled control has
  its reason linked; 44 px targets on touch; no grey text.

## 10. Endpoints per control

All exist in `contracts/openapi.yaml` unless marked **new** (section 11).

| Control | Call | Needs |
| --- | --- | --- |
| Page | `GET /api/orders/{id}` | `orders.view` |
| Start, Pause | `POST …/stages/{stage}/start`, `/pause` | holds the stage |
| Finish & pass on, Mark sent | `POST /api/orders/{id}/move` (`note`, `delivery_method` on Sent) | `orders.move.own`, holds the stage |
| Rate & pass | `POST …/ratings/rate`, then `/move` | `quality.rate.own`, holds the QC stage |
| Send back (QC) | `POST /move` to the stage checked, with `reason` | **new** rule (B2) |
| Move to waiting, resume (holder) | `POST /move` with `reason` and **new** `wait` | **new** rule (B1) |
| Move on, back, waiting, take off (lead) | `POST /move` | `orders.move` |
| Cancel, Reopen, Edit details | `POST /cancel`, `/reopen`, `/change` | `orders.cancel`, `orders.reopen`, `orders.edit` |
| Reassign, Assign all | `POST …/stages/{stage}/assign`, `/reassign`, `/unassign`, `/stages/assign-all` | `assign.manage` |
| Add a charge | `POST …/costs/add` with the **new** fields | **new** `orders.charges` and holding the stage; or fees (B4) |
| Remove a charge | `POST …/costs/{cost_id}/remove` | own and still Recorded; or fees |
| Approve, decline, billable | **new** `POST …/costs/{cost_id}/decide` | fees |
| Notes | `POST …/notes/add`, `/notes/{note_id}/remove` | as today |
| List views and row fields | `GET /api/orders` with **new** filters and fields (B7) | `orders.view` |
| Overview | `GET /api/dashboard` (`open_by_status` already counts each waiting status) plus **new** `waiting` (B7); `GET /api/orders/desk` | `dashboard.view` |

## 11. Backend gaps

**B1. Holder moves to and from waiting.** Extend `rules.own_move` (`rules.py:366-395`): the holder
of the current stage may (a) move to an exception status, with a reason; (b) from an exception
status other than Fee Approval, move back to `resume_status` when they hold that stage.
Everything else stays 403 `orders.not_your_stage`; the refusal `orders.waiting_on_status` remains
only for Fee Approval.

**B2. QC sends back.** In `own_move`: the holder of a QC stage may move back to the stage it checks
(`rules.py:521`), with a required reason. The existing backward-move effects apply (the stage
reopens, `rules.py:426-434`).

**B3. Waits.** New table `order_waits` (the planned `order_clock_pauses`,
`docs/database-plan.md:1080`, with more columns): `order_id`, `status_code`, `from_status_code`,
`reason`, `waiting_on` (client, county, accounts, lead), `detail jsonb` (document kind, dates,
`cost_id`), `follow_up_on`, `started_at`, `set_by_id`, `ended_at`, `ended_by_id`, `end_note`; one
open row per order. `OrderMove` gains an optional `wait` object. `OrderOut` and `OrderDetail` gain
`waiting` (the open row with `set_by_name`). `POST /orders/{id}/wait/change` edits the follow-up.

**B4. Charges.** `order_costs` gains `kind`, `payee`, `paid_how`, `has_receipt`, `status`
(`recorded | needs_approval | approved | declined`), `recorded_by_id`, `decided_by_id`,
`decided_at`. New permission `orders.charges` (record on a stage I hold) for every production
template; the fees permission keeps seeing and deciding. `add_cost` requires `orders.charges` and
holding the current stage, or the fees permission, in place of `pricing`
(`service.py:219-222`). `OrderDetail.costs` goes to everyone who reaches the order with `amount`
always set, and `billable` omitted without the fees permission. New `POST …/costs/{cost_id}/decide`. A company setting `charge_approval_limit`; a
charge above it is saved as `needs_approval`; deciding a charge that the open Fee Approval wait
points at resumes the order in the same transaction.

**B5. Alerts.** To the department lead when a holder sets a waiting status; to the holder when
someone else resumes their order or QC sends it back; to fees holders when an order enters Fee
Approval. A reminder when a follow-up day passes needs the per-company schedule that open
decision 74 discusses, and can wait.

**B6. Billing.** Approved billable charges become invoice lines at cost when the order is
invoiced; nothing in `modules/invoices` reads `order_costs` today. Charges on a Sent or invoiced
order follow open decision 4.

**B7. List and overview.** `GET /api/orders`: filters `waiting=true`, `mine=now|later|finished`;
row fields `holder_name`, `holder_state` (from the desk), `sent_back`, `waiting`, `charge_count`,
`charge_pending`. `GET /api/dashboard`: `waiting` as status, count, oldest `started_at`, overdue
follow-ups.

**B8. Names.** A `*_name` beside every account id on events, notes, ratings and stages; today the
page prints "a teammate".

**B9. Viewer block.** `OrderDetail.viewer`: the move targets (each with `needs_reason` and kind),
`may_start`, `may_note`, `may_rate`, `may_add_charge`, and the refusal sentence for anything off,
so the browser stops re-implementing `allowed_targets`, `own_move` and the rating rule
(`orderMoves.ts`).

**B10. Activity.** Notes, charges and waits as event kinds with typed `data`; an optional `rating`
on `OrderMove` so Rate & pass is one transaction.

**B11. Defect sentence.** `ratings/rate` refuses a rating whose lowest score is at or under the
defect threshold when `note` is empty (`quality.defect_needs_note`). Settles the rating half of
open decision 66.

Not gaps, so nobody builds them: findings, instruments, steps, documents or a report in the app
(ruled out by the owner); a stage time budget in hours (only `checkpoint_at` exists); a lead
rating while someone else holds the QC stage (a rule); Doc Req as a sixth stage (M1).

## 12. Built from existing components

The owner's rule: this is a redesign of screens that already have good components. Start from
them, and enhance them where the design needs more; add a new one only where nothing can grow into
the job. Names and props are as they are today in `web/src/shared/ui` (`kit.css` classes in
brackets). The mockup uses the same classes, sizes and spacing, so it shows what the built screens
will look like.

### 12.1 Part by part

| Part | Existing component and props | Enhancement |
| --- | --- | --- |
| Page heads (Orders, Overview, My work) | `PageHead {title, sub, actions, parent, copy}` (`tf-pagehead`) | None |
| Order head | `PageHead` with `copy` for the number; `Status {code}`; `Chip`; `Due {at, zone, standing}`; `Zone`; `CopyButton`; `Btn` | `PageHead`: an `aside` slot for the due block. `Due`: `both` prints the ET instant with IST under it; a `paused` standing prints "… left when it stopped" |
| Stage rail | `Track {steps: {label, state, meta}[], label}` (`tf-track`), today inside `OrderSummary` | **Track grows into the rail:** each step takes `who` (name), `meta` (one line) and `onPick`; a step with `onPick` is a button that opens `PersonPicker`; a `blocked` step takes a `tone="waiting"` with the pause glyph; `end` label "Sent". `StepLine` (phone) reads the same steps |
| Reassign | `PersonPicker {label, people, value, onChange, stage, onOverTarget, clear}`; the override `useConfirm({intent: 'override', reason})` | None |
| Work panel frame | `Card`, `CardHead {title, actions}`, `CardBody` (`tf-panel`) | `CardHead`: an `eyebrow` line ("Your stage") |
| Start / Pause and timer | `WorkButton {order, stage}`: `Btn sm` "Start" or outline "Pause · 0h 12m", plus `Fault` | **WorkButton gains** `size="lg"`, a `display="timer"` mode that prints the large minutes with "Working since … IST" or "Paused", and exposes its state so Finish can sit beside it |
| Finish, Move on, Mark sent | `Btn {variant, size: 'lg', busy, why}` | None. `why` already prints the reason under a disabled button |
| Note for the next person | `Input` in `Field {layout: 'bare'}` | None |
| Score input | `Seg {label, options: [value, node, count?, tone?][], value, onChange}` (`tf-segmented`); today scoring is three `Select`s | **Seg as the score input:** options 1 to 5, `tone: 'danger'` on 1 to 3, a `caption` slot for the scale word, digit keys 1 to 5 when focused. No new component |
| Overall and band | `Chip {kind}`; `RatingMarks` for a saved rating | None |
| Waiting band | `Banner {tone: 'warning', title, action}` (`tf-alert`) with `KeyValues {rows}` inside | `Banner`: accepts children below the description (it takes them today as the description; the band needs a facts grid), and `role="status"` |
| Move to waiting menu; lead's Move to… | `RowActions {name, actions: {label, onSelect, refused, danger}[], trigger, head}` (`tf-menu`); `moveActions()` helper | `RowAction`: a `hint` line under the label, and `group` headings (the menu has `tf-menu__label` already) |
| Waiting form, send-back form, charge form | `Form`, `Fields`, `Field {label, hint, wide, name, error}`, `Select`, `Input {prefix, mono}`, `Textarea`, `DatePicker {zone}`, `FormActions`, `FormAlert` | None. They render in the panel, not in a dialog |
| Cancel, Reopen | `useConfirm({intent: 'loss', reason})` | None |
| Charges | `Card` + `CardHead` + `DataTable {cols, rows, frame: false, mobile: 'cards', paged: false}`; `Chip` for the state; `DecideButtons` for Approve / Decline; `Switch` for billable; `Empty` | `DecideButtons`: an inline (no modal) mode. A `Cell` with `v: null, s: 'amount hidden'` needs nothing new |
| Activity | `Timeline {entries: {id, when, who, what, current}[]}` (`tf-timeline`); `Seg` for the filter; `Textarea` + `Btn` for the composer | **Timeline gains** `kind` per entry (colours the dot), a `quote` block and an `action` slot (remove own note, change a rating) |
| Details column | `Card` sections with `KeyValues {rows}` (`tf-kv`); `CopyButton`; `LinkPill {status}` for county links | A collapsible `Card` (`collapsible`, `defaultOpen`), so sections fold on a phone |
| Refusals and reasons | `Fault {text}`, `Refusal`, `Btn why` | None |
| Phone action bar | `SaveState` (`tf-savebar`): the dark bar that sticks to the bottom | **SaveState generalised** to `ActionBar {children}` with `SaveState` built on it; sits above `app/BottomNav` |
| Orders list | `DataTable {cols, rows, pills, activePill, onPill, search, query, facets, mobile: 'cards', fill, numbered, features}` with `QuickViews` and `FilterBar`; cells `{v, s, mono, raw, chip, tone}`; `Status`, `Due`, `Avatar`, `Owners` | **DataRow gains** `tone: 'waiting' \| 'late'` (a left stripe and, for waiting, the alert surface) in place of ad hoc `className`. **Pill gains** `tone: 'waiting'` beside `urgent`. A "With" cell is `Avatar small` + name + `s` for the desk state; no new cell type |
| Bulk actions | `features.select` + `BulkBar` | Unchanged (open decision 45) |
| Board | `Kanban {columns, items, columnOf, renderCard, canMove, onMove, fill}` (`tf-board`), used by `OrdersBoard` | **Kanban gains lanes:** `lanes: {key, label, tone?, columns}[]`; the Waiting lane uses the alert surface; `onMove` may return `{ask: ReactNode}` so a drop onto a waiting column opens the reason form in place before it moves |
| Overview tiles | `Kpis`, `Kpi {title, value, detail, detailTone, tone, icon, onClick, pressed}` (`tf-metric tf-kpi`) | **Kpi gains** `icon: 'pause'` and uses `tone: 'warn'` for Waiting; `detail` already takes nodes for "oldest 3d 2h · 1 follow-up overdue" |
| Where the work is | `WorkDesk {othersOnly, title}` (the desk table) and `Kpis` for the five stage counts | `WorkDesk`: a `summary="stages"` mode that prints one tile per stage (count, who is working, idle, nobody on it) above its table |
| Waiting on someone | `Card` + `CardHead` + `DataTable {frame: false, mobile: 'cards'}` | **DataTable gains** `groupBy` (a heading row per waiting status with its count) |
| Needs attention, Up next | `DataTable` with the list's columns | None |
| Peek from a row | `OrderPeek {order, onClose, onOpen, onAssign}` | Shows the waiting reason and follow-up when the order waits |
| Loading, empty | `Skeleton*`, `Empty {title, children, action}` | None |
| Feedback | `toast({tone, title, rec})`; never for a refusal | None |

### 12.2 Enhancements, by component

| Component | Enhancement | Used by |
| --- | --- | --- |
| `Track` | `who`, `onPick`, waiting tone, `end` | Stage rail |
| `WorkButton` | `size`, timer display, exposed state | Every holder's panel |
| `Seg` | score options with tone, caption, digit keys | Search QC, Typing QC |
| `Timeline` | `kind`, `quote`, `action` | Activity |
| `DataTable` | row `tone`, `groupBy` | List, Waiting on someone |
| `Pill` / `QuickViews` | `tone: 'waiting'` | List, board |
| `Kanban` | `lanes`, `{ask}` move result | Board |
| `Kpi` | pause icon, waiting tone | Overview, My work |
| `WorkDesk` | stage summary | Overview |
| `Banner` | children, `role` | Waiting band |
| `RowActions` | `hint`, `group` | Move to waiting, Move to… |
| `Card` / `CardHead` | `collapsible`, `eyebrow` | Details column, work panel |
| `PageHead` | `aside` | Order head |
| `Due` | `both`, paused wording | Head, list |
| `DecideButtons` | inline mode | Charges |
| `SaveState` → `ActionBar` | generic children | Phone |
| `OrderPeek` | waiting facts | List |

### 12.3 New, and why

Nothing new in `src/shared/ui`. Three feature-local compositions under
`features/production/orders/detail`, each a thin wrapper over the components above with its logic
in a `.ts`: `WorkPanel` (picks the row of section 5), `WaitingBand` (Banner + KeyValues + resume),
`OrderCharges` (the table and its form). They exist because the page file must stay under its
line limit, not because a component is missing.

## 13. Build order

Each phase passes the gates and leaves the screens working. Phases 1 to 3 need no backend change.

1. **Enhance the components** of 12.2, each shown in `/gallery` with its test; pure logic
   `nextStep()` and `activityFeed()` with tests.
2. **Wire the order page** from them: head, rail, work panel for every stage (Search, Search QC,
   Typing, Typing QC, RTS), the lead's moves and reassign, details column, Activity. Tabs removed,
   `?tab=` links mapped.
3. **Wire the list, board and overview**, with waiting shown from what the server already sends
   (`status`, `resume_status`, the move's reason).
4. **Backend, then switch on:** holder moves and send back (B1, B2, B3, B5); charges (B4, B6); the
   defect sentence (B11).
5. **Backend read fields:** list and overview (B7), names (B8), viewer block (B9), activity (B10).
6. **Clean-up:** old tab files, `web/CLAUDE.md`, `docs/STATUS.md`, `TASKS.md`, `check:pricing`.

## 14. Decided (17 Nov 2026)

The owner took the recommended answer to each question. To be recorded in `backend/decisions/`
when built.

- **a. Charge amounts.** Changed by the owner on 17 Nov 2026: for now everyone who can open the
  order sees every charge and its amount. The client's fee and billable stay behind the fees
  permission.
- **b. Charge limit.** One company-wide limit; at or under it the charge is recorded and reviewed
  later, over it the order goes to Fee Approval.
- **c. Billing.** Charges are billed to the client at cost, no margin, unless Accounts unmarks one.
- **d. Waiting statuses.** The person holding the stage may set all five, with a reason and a
  follow-up day, and lift them again; the lead is told each time. Fee Approval lifts when the
  charge is decided, or a lead takes it off.
- **e. Doc Req follow-up.** The person who set it, and any lead. No separate Doc Req team.
- **f. QC send back.** A QC may send an order back to the stage it checks; the reason is required
  and the person is told.
- **g. QC timer.** A QC's first score starts their timer if they have not pressed Start.

Still open, one item: **the amount of the charge limit.** $25.00 for now; the owner may change it
in settings.

## 15. Notes for whoever builds it

- Screens use shared components only (section 12); the mockup carries their class names but is
  plain HTML, not the markup to copy.
- Dates in the mockup read "Tue 17 Nov"; the build prints them through `fmtDT()` with `Zone`.
- One render path for seed and server orders: a small view-model with one adapter each.
- The order page file is near the 400-line limit: a thin composer over the shared components and
  the three feature-local pieces of 12.3, logic in `.ts`.
- The staff account's screens must still show no `$` except charge amounts on the order page.
