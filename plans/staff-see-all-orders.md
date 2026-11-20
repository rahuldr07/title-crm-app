# Staff see every order, read-only: plan

**Owner request, 20 Nov 2026:**
> "lets keep like staff can see all orders only read"

and

> "they can see who did it, notes, everything related to orders for now"

**Calls made for the owner (changeable):**
- The permission is on by default for the Staff and QC roles.
- Prices, fees and invoices stay behind the existing pricing capability, as everywhere else.

Builds on `plans/server-lists.md`; start after it lands.

## Rules

1. **New capability: "See all orders", `orders.read_all`.**
   - Granted to the Staff and QC roles by migration.
   - An admin can remove it from a role in Settings › Roles.
   - Leads and admins already see everything, and nothing changes for them.
2. **What a holder of `orders.read_all` can see.** Every order of their company, in full:
   - property, client and product;
   - stages, and who did each one;
   - holder;
   - due and turnaround;
   - notes;
   - activity and history;
   - county links;
   - documents and files;
   - waiting and hold states;
   - ratings.

   Everything except money (fees, charges, rates, invoices). Money still needs the pricing capability.
3. **Seeing never grants acting.** Every order write needs one of:
   - assignment to the relevant stage, under today's rules;
   - the lead or admin capability that allows the write today.

   This covers: start, pause, finish, move or pass on, assign, notes, charges, ratings, waiting or hold, cancel, reopen, edit, documents, and every other write in the orders module. Anything else is refused with the existing refusal naming what is needed.
4. **Counts and "Needs you" stay personal for staff** ("Mine"). The All orders views show the company-wide counts for the views they can see.

## Task 1: backend
- Add a migration for the capability (`helpers.add_capabilities()`) and grant it to the default Staff and QC roles for existing and new companies.
- Make `visible_orders` include all company orders for `orders.read_all`. List, neighbours, order detail, activity, notes, documents and county links follow automatically. Check each one.
- **Write-path audit.** Go through every route and service in `modules/orders` (and modules that write order data: assignment, ratings, charges, documents). Make each write check assignment or capability explicitly, not visibility. Add one test per write: staff with only `read_all` is refused; the assignee or lead is allowed.
- Keep money fields out of responses without the pricing capability, and test this.
- Add a tests/architecture rule if feasible: an order write function must call the assignment or capability check.
- Write ARCHITECTURE notes and regenerate the contract.

## Task 2: web (both paths)
- **Staff Orders page.** Tabs "Mine" (default; today's staff views) and "All orders" (Open, Delivered and so on, with the server lists from `server-lists.md`, search and filters).
- **Order page for an order the viewer can't act on:**
  - a banner: "You can view this order. Only the people on it can change it.";
  - action buttons hidden;
  - the note composer hidden;
  - ⋯ shows view-only items;
  - the stepper works.
- Use one `canAct(order, viewer)` domain helper on both paths, matching the server's rules.
- **Seed path:** the same rules over seed data.
- **Settings › Roles** shows "See all orders" with a plain description.
- **Journeys:**
  - staff opens another person's order: no actions, banner shown;
  - a direct write attempt on the server path is refused (mocked);
  - Mine stays the default.

## Done
- Opus security review of every order write.
- Fixes.
- Gates.
- Docs: `web/CLAUDE.md`, ARCHITECTURE, `docs/STATUS.md`, and a `backend/decisions` note.
- Push and preview link.
