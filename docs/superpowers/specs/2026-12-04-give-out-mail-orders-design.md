# Mail orders wait for a lead to give them out

Owner, 3 Dec 2026: "the mails should not be auto assigned. Read them and keep all, and on the next screen, if a lead or admin presses a button, it should be assigned based on assignment rules. There should be a UI to show what's assigned to whom, the product, client, like that. See all scenarios like rush, employee level, everything."

## Why

Today every order is placed the moment it is created (`orders/service.py:107 create_order` → `planning.py plan_order` → `place_order`), typed in or made from a mail. A mail order made automatically at 3 AM is already on someone's desk before a lead has seen it. The owner wants mail orders read and kept, and given out only when a lead or admin says so, with a screen that shows the result and why each person was picked.

## How it works today (facts the design rests on)

- Rules (`assignment/rules.py`), in order: department; block/cover rules by stage, client, product; level product coverage (Search only); availability on the plan day (shift, holiday, leave); daily target; no one checks their own work. The pick is the emptiest person (load / target). Each stage records `placement_reason` and a `placement_trace`.
- Tier (`standard | priority | rush`, `clients/rules.py:11`) only changes the due date. It does not change who gets the work or in what order.
- `assignment_settings.auto_place` turns placement off for every order, typed or mailed. With it off, "place again" (`POST /api/assignment/replace`) also skips them.
- The nightly job `orders.replace_unavailable_staff` and `_replan` on a move place any unplaced stage they find.
- `assign.manage` (lead, admin, ops) may place and reassign. `assign.rules.manage` (admin, ops) may change rules. The rules and levels screens exist only on the seed path.

## Goals

1. An order made from a mail, by the automatic job or by a person pressing Create order in the Inbox, is created with no one on any stage. It shows as "Waiting to be given out". Typed-in orders keep today's behaviour.
2. Nothing places a waiting order on its own: not creation, not the nightly job, not a move, not "place again".
3. Team gets a tab **To give out** for `assign.manage` holders. It lists waiting orders (order, client, product, tier, received, due) with a count on the tab. A lead selects some or all and presses **Give out**.
4. Give out first shows a preview: per order and stage, the person, their level, today's load against target, and the reason. Stages no one can take show the cause in plain words ("Everyone who searches Two Owner Search is at their target today"). The lead presses **Give out N orders** to commit.
5. Giving out runs the company's real rules, including the daily target and availability, in this order: rush first, then priority, then standard; within a tier, earliest due first, then earliest received. Rush orders get the emptiest people.
6. A stage no one can take is left unplaced with its cause and moves to **Nobody on it**, the existing tab, as today. The order is no longer waiting, so the nightly job may place it later as it does for any unplaced stage.
7. Team gets a tab **Given out** showing who has what: one row per stage a person holds for a chosen day (default: the same plan day Today's load and Give out use, which is today on a working day and the next working day on a weekend or holiday; keyed on the planned day like Today's load and My work, so carried work shows too), with order, client, product, tier, stage, person, the person's level, how it was placed (Given out by Harry, Automatic, By hand, Replaced), and the reason. A person filter and a per-person count head the table.
8. A waiting rush order notifies leads and admins (see Owner answers). The order page shows a waiting order's Stages card with "Waiting to be given out" and a **Give out** button for that one order (the same preview and commit, one order).
9. The Inbox shows one line above its list when orders are waiting: "N orders are waiting to be given out" with a link to Team › To give out (only for `assign.manage` holders).

## Scenarios

| Case | What happens |
|---|---|
| Rush order and standard order both waiting, one searcher has room | The rush order gets the searcher; the standard stage goes to Nobody on it with "at target". |
| Person's level does not cover the product (Search) | They are skipped; the reason names the level. If no one covers it, cause "No one's level covers this product". |
| Person on leave or off shift on the plan day | Skipped; the plan day is the first day within 14 days anyone is free, as today. |
| Everyone at target | Stage left unplaced, cause at_target, in Nobody on it. Give out never goes over a target; a lead goes over one by hand with a reason (existing assign flow). |
| Block or cover rule for the client | Applied as today. |
| Same person would do a stage and its QC | Prevented as today. |
| Department switched off for automatic placement | Its stages are left for a person to place by hand, as today ("Automatic placement is off for this stage"). |
| Company `auto_place` off | Give out still works: pressing the button is the decision to place. |
| A lead assigns one stage by hand before giving out | That stage keeps its person; give out places only the rest. The order stays waiting until given out or Assign all is used. |
| Assign all on a waiting order | Works as today and ends the wait. |
| Order cancelled, put on hold, or delivered while waiting | It leaves the To give out list (open, not-held orders only). |
| Order moved to a later stage while waiting | The move does not place anything; give out places the remaining stages. |
| Two leads press Give out at the same time | The assignment lock serialises them; the second skips orders the first already gave out and says so. |
| Preview, then someone changes things before commit | Commit recomputes for exactly the orders previewed; the result says what was placed and what was skipped. Mail that arrived after the preview is not included. |
| A lead's dashboard | Shows a To give out count beside the unassigned count. |
| A stage placed by hand on a waiting order, then its holder goes on leave | The nightly job replaces or carries it as usual; only still-empty stages wait. |
| Lead has `assign.manage` but not `assign.rules.manage` | May give out; may not change rules. |
| A processor or QC | Does not see the tab; the endpoints refuse. |
| Duplicate mail on an existing order | Unchanged: no new order, nothing waits. |
| Mail updates an existing order (Update order) | Placement of that order is unchanged. |
| More than 200 waiting orders | The list pages; Give out takes at most 200 per press. |

## Non-goals

- No rule, level or settings editor on the server path (still deferred, `backend/TASKS.md` BE-17).
- Tier does not become a rule condition (no "rush only to seniors"). It only orders the queue. If the owner wants more, it is a separate change.
- No scheduled give-out (for example 9:30 every day).
- No change to typed-in orders or to the seed path.

## Anti-goals

- A mail order placed by anything other than a person's press.
- Give out silently going over a daily target.
- Two screens that disagree about who has an order.

## Constraints

- Backend owns the rules; the web only shows them. Contract change through `contracts/openapi.yaml` (generated), additive.
- One new migration (0094). RLS stays on every new column's table (no new table needed).
- Smallest code: reuse `place_order`, `load_world`, `load_counts`, `write`, `record_event`, `lock_assignment`, the exceptions causes and their advice text.
- No code comments; one-line imperative commits; tests in one final pass.

## Approaches

1. **A waiting flag on the order, and a batch give-out endpoint.** Chosen. Mail orders are created with `orders.give_out_pending = true` and no placement; every automatic placement path skips them; one endpoint previews or commits a batch in tier order. Small, explicit, and the rest of placement is untouched.
2. **Turn `auto_place` off and use "place again".** Rejected: it stops typed orders too, and "place again" skips waiting stages when it is off.
3. **Keep mail drafts as drafts until a lead gives them out.** Rejected: the order number, due clock and duplicate check would wait for the lead, and the owner said keep them.

## Decisions taken by Claude (owner can correct)

- Only mail orders wait; typed-in orders are placed as today.
- Give out respects the daily target and the department switch; going over stays a by-hand action with a reason.
- Rush, then priority, then standard; then due, then received.
- The tabs live on Team (the "next screen" after the Inbox); the order page has a one-order button.
- `placement_source` gains `given_out`; the Given out tab also shows the other sources so it answers "who has what" for the whole day.
- Create order pressed in the Inbox by a lead also waits; the lead gives it out next.
- Stages no one could take at give-out may be placed later by the nightly job, as any unplaced stage is today.

## Owner answers, 4 Dec 2026

- Rush never goes past a daily target when giving out; it stays in Nobody on it and a lead places it by hand with a reason.
- Rush only goes first. Levels keep their meaning (which products a person may search); no level ranking.
- Stage checkpoints run from the moment the order is given out. The client's due date stays from when the mail arrived. At give-out each unfinished stage's checkpoint is recomputed with the order's SLA split starting at the give-out time, and none may be later than the due date (the last stages absorb the squeeze).
- When a rush mail order is created waiting, every account with `assign.manage` gets a bell notification "Rush order ORD-… is waiting to be given out", linking to Team › To give out. It uses the existing "Orders that need you" notification kind, deduped per order.

## Left open (kept in `docs/open-decisions.md`)

- A company setting to switch waiting off again. Until answered, mail orders always wait.
