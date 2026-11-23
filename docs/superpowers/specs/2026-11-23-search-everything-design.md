# Search everything (the Ctrl K box): design

Date: 23 Nov 2026. Branch `ui-redesign`. Approved direction: the mockup
`docs/superpowers/specs/2026-11-23-search-everything-mockup.html` (a working model; open it and try the
situations) and the designer's notes, summarised and corrected here. Plan:
`plans/search-everything.md`. Owner questions: `docs/open-decisions.md`, section "Search (23 Nov 2026)".

## 1. Intent

One box answers three questions without asking which one: **find a thing** (an order, a person, a
client, a county, an invoice), **do a thing** (apply for leave, start an order) and **where is it** (a
page or a setting, in the person's own words). People should trust it because it always shows its
working: why each result is there, how it read the words, when it corrected a spelling, and where it
looked when it found nothing.

The person on the phone knows the buyer's name, the street or the client's file number, not our order
number. Today's box cannot find any of those on the server.

## 2. What is there today

- `web/src/app/palette.ts` builds actions, pages, Settings sections and, on the seed only, orders,
  people and clients in the browser. A result is one line and a hint. Recents are five items in memory,
  lost on reload.
- On the server only orders are searched: `useOrderHits.ts` asks `GET /orders/list?q=`, whose
  `search_clause` (`backend/src/titlecrm/modules/orders/listing.py`) is one `ILIKE '%phrase%'` over
  number, client file number, street, city and zip, plus orders of clients whose name contains the
  phrase. Two words from different fields find nothing; buyer, seller, parcel, lender and county find
  nothing.
- The box is already lazy: `CommandPalette.tsx` holds the Ctrl K listener and `lazy()` loads
  `SearchPalette.tsx` on first open. Initial JS is 258.6 KB of a 260 KB cap that is never raised.

## 3. Goals

1. Orders found by the fields people remember: order number, client's file number, buyer, seller,
   address, parcel, lender, county, client, product and the client's instructions.
2. Every word may match a different field ("juniper marrow", "delgado larkspur").
3. Numbers matched the way people type them: an order number by its digits alone; a parcel or file
   number with or without dashes, dots and spaces. The exact order number comes first, so Enter opens it.
4. Every order result says why it is there, in one quiet line: "Buyer: Rosa **Delgado**".
5. Plain words become visible, removable filters (section 8), the same filters the Orders page has
   where it has them.
6. Actions, pages and settings found by meaning ("day off", "late mark", "dark mode"), instantly, in
   the browser.
7. A preview on desktop and a bottom sheet on the phone, each with the two or three things people do
   next (section 10).
8. An empty box that is useful (what is on my desk, waiting to be assigned, opened lately) and a
   "nothing found" that says where it looked and what to try.
9. The same behaviour on the seed (no server) as on the server.

## 4. Non-goals, and the never-list

Not in this release: the text of email bodies, the text inside the client's form, the legal
description, the text of finished reports, a "search older than a year" button, messaging an admin
from a locked setting, a private list for the owner of searches that found nothing.

Never, for anyone, admins included:

- **Pay, bank account, ID numbers (PAN, Aadhaar, UAN, ESIC), CTC and leave reasons are never matched,
  returned or shown.** No query touches those columns; the browser drops those words before it sends
  anything (section 9).
- Any result, count or hint from another company, or from a record the person may not open. Search
  never says "3 hidden results", and never says that an order number exists but is not theirs.
- A destructive or outward action from the box (cancel, delete, send to client, approve, pay). Those
  stay on their pages with their confirmations.
- A copied search table, a search service outside Postgres, or an AI model reading the sentence.

## 5. Constraints

- **Initial JS stays at or under 260 KB gzip** (`web/scripts/budget.mjs`; 258.6 KB now; never raised).
  Only the Ctrl K listener, the top bar's Search button and a one-line idle prefetch stay in the entry;
  everything else is in the box's lazy chunk. CSS stays at or under 48 KB; the box's rules replace the
  old palette's.
- **Row-level security stays in the database.** Every search query runs in the caller's company
  transaction (`Query`), and each kind of record is searched by the module that owns it, under that
  module's own visibility rules (`visible_orders(ctx)` for orders).
- **The contract only grows.** One new path, `GET /api/search`, written by the backend
  (`uv run python scripts/contract.py`); oasdiff must pass. No published enum gains a value later, so the
  "why" field is a plain string, not an enum.
- No comments in code. Smallest correct code. WCAG 2.2 AA, phone width real, no sideways scroll.
- Time through `now()` on the seed; the server decides "today" in the staff zone, as the Orders list does.
- The seed path searches the bundled data with the same rules, so smoke, journeys and `check:pricing`
  run on it (`scripts/journeys.mjs` finds the box as the dialog named "Search", its input as a combobox
  and a group named "Orders…"; keep those names).

## 6. Decisions

1. **Who finds which orders.** Decision 92 already lets staff and QC open every order of their company,
   read-only (`orders.read_all`). So anyone with `orders.view` (and `read_all`, or a lead's
   `orders.view.all`) finds any order of their company. The mockup's "ORD-4790 is not in your work, ask
   your lead" is dropped. A custom role without `read_all` finds only the orders `visible_orders` lets it
   see, and an order outside that set is simply not there: no message, no count, no hint. A role
   without `orders.view` gets no Orders group at all.
2. **How far back.** All orders are searched. Open orders and orders received in the last 12 months rank
   first (open decision 102 asks the owner; this is the default).
3. **On leave today** (the fact, never the reason, kind or dates) shows on a person result only to
   people who hold `leave.view` or `leave.approve`, the leads and admins (open decision 103).
4. **One endpoint, owned by a small `search` module.** `GET /api/search` asks each module's exported
   function for its own results, under that module's own visibility, and puts them in one answer.
   `search` sits in the read-only group beside `reports` (it may import any module's `__init__.py`)
   and writes nothing.
5. **Matching runs in Postgres.** Word-start matching first; trigram (`pg_trgm`) only when word-start
   found nothing anywhere, and always announced. Identifiers (order number, parcel, file number) are never
   fuzzy, only stripped of punctuation. The indexes come in one migration. `pg_trgm` lives in its own
   `extensions` schema, so the public schema keeps only functions that pin their `search_path`.
6. **The filter words are read in the browser**, by one fixed list (section 8), on both paths. The
   browser sends the server what is left of the words plus structured filters; the server never parses a
   sentence. This keeps one parser, makes the chips instant, and lets the seed run the same reader.
7. **Pages, actions and settings stay in the browser**, each with a short list of everyday words, and
   appear on the first keystroke. Records arrive from the server after, under "Looking in orders, people
   and clients…".
8. **Recents are saved on the device**, per person, at most 20, holding only an order number or a page's
   key and title: no names, no addresses. They are removed when the person signs out.
9. **The preview reads the live order** when a row has been highlighted for 150 ms, so stage and holder
   are never stale where it matters. Results themselves may be cached for 30 seconds per typed text.

## 7. Result groups and ranking

Groups, in this order unless a strong match moves one up:

| Group | Holds | Shown to |
| --- | --- | --- |
| Orders | orders | `orders.view` |
| People | staff | `people.view` (server); the people whose page the person may open (seed, `personAccess().performance`) |
| Clients | clients and prospects | clients: `clients.view`; prospects: `leads.view` (seed: `CLIENT_CAPABILITY`) |
| Counties | counties | `counties.view` (server); everyone (seed, as the Counties page) |
| Invoices | invoices | `invoices.view` and `pricing` |
| Things you can do | actions | each through its own gate (today's `actionsFor()`) |
| Pages | the menu, host parts and pages a menu leaves out | `menuFor()`, `partsFor()`, as today |
| Settings | Settings sections | `sectionsFor()`; see "locked" below |

Each group shows its best five, then "and N more in Orders"; the Orders group ends with "See all N in
Orders", which opens the Orders page with the same search and filters (section 8).

**Strength of a match**, strongest first: 5 the exact order number; 4 an order matched on its number,
parcel or client's file number; 3 a result whose title starts with the first word typed; 2 every word
inside the title; 1 matched anywhere else (a buyer, an instruction). A group's strength is its best
result's. Groups sort by strength, ties keep the table's order. Inside Orders: strength, then the
person's own orders, then open before closed, then received in the last 12 months, then due soonest.

**Arrival.** Local groups appear at once. When the server answers before the person has moved the
cursor, all groups sort as above (so typing `4821` and Enter opens ORD-4821). Once the person has moved
the cursor, server groups are added below what is on screen and nothing under the cursor moves. Enter
pressed on a number-like text while the server has not answered waits for it (at most 1.5 s), then opens
the exact order if there is one.

**Why it matched.** Each order result has at most two why-lines, one per word that matched outside the
title (the title is number, street, city; the sub-line client, stage, holder): "Buyer: Rosa Delgado",
"Seller: Ray Delgado", "Parcel: 12-034-567-000", "Lender: Bluewater Home Loans", "County: Larkspur
County", "Client's file number: HW-25-1187", "Product: Full Search", "Client's instructions: Rush.
Closing is Friday…" (cut to one line). The matched word is marked; an identifier match marks the whole
value. The field labels are the browser's; the server sends a plain field code.

**Locked settings.** A setting that applies to everyone but only an admin changes (Attendance rules and
sites, Leave policy and kinds, Holidays, SLA and turnaround, Loan and advance policy) is still found by
those who may not open it, with a lock, "Set by your admin", and its one-line `sub` in the preview: "Only
an admin can change this. It still applies to you." It opens nothing.

## 8. The filter words

Read by one fixed list, never by a model. Each reading becomes a blue chip under the box ("Read as
Rush × Due today ×, and the words "whitlock""); removing a chip removes the words it came from.

| Typed | Chip | Orders filter sent | Orders page address |
| --- | --- | --- | --- |
| `rush`, `urgent` | Rush | `rush=true` (tier is rush) | `tier=rush` |
| `late`, `overdue` | Late | `due=late` (open, unpaused, past due) | `dw=late` |
| `today`, `due today` | Due today | `due=today` (due before the end of today) | `dw=today` |
| `tomorrow`, `due tomorrow` | Due tomorrow | `due=tomorrow` | none |
| `yesterday` | Received Sun 22 Nov | `received=yesterday` | none |
| `last tuesday` (`last tue`, any weekday) | Received Tue 17 Nov | `received=tue` (the latest such day before today) | none |
| `mine`, `my orders`, `my work` | Mine | `with=me` | `w=me` |
| `unassigned`, `nobody on it` | Unassigned | `with=nobody` (open, current stage held by nobody) | `w=nobody` |
| `@uma` | With Uma | `holder=uma` (the holder's name starts with it) | `w=<their id>` once the server names them |
| `in typing`, `in search qc` | In Typing | `stage=<code>` (a stage whose name equals, or starts with, the words) | `stage=<key>` |

"Today" is the staff zone's day, the same day the Orders list's Due today uses (open decision 97).
Filler words are dropped before matching: where, do, i, how, to, the, a, an, for, can, is, of, on, at,
and, with, from, that, this, me, please, find, show, get, order, orders.

**A reading is never forced.** When the chips leave no order and something else did match, the chips are
dropped and the whole text is the search ("late mark" finds Attendance rules and sites, because no late
order contains "mark"). The non-order groups always search the whole text, never the chips' leftovers.

**The Orders link.** "See all N in Orders" carries `q` and every filter that has an Orders page address;
when a chip has none (due tomorrow, received on a day), the link says what it leaves out: "See all in
Orders, without Due tomorrow". On the seed the Orders tier filter reads the seed order's own tier, so
`tier=rush` finds the same orders on both paths.

## 9. Privacy, per kind of thing

| Kind | Matched on | Never |
| --- | --- | --- |
| Order | number, client's file number, buyers, sellers, street, city, zip, parcel, county name, client name, product name, instructions, lender (from the order's intake draft) | the fee, charges' amounts, notes, activity, email bodies, the form's text, legal description |
| Person | full name only; result shows name and department; "On leave today" per decision 3 | pay, CTC, bank, PAN, Aadhaar, UAN, ESIC, phone, email, address, emergency contact, leave reasons or kinds |
| Client | name and code | rates, deal value, money |
| Prospect | company name and contact names | deal value |
| County | name and state | none |
| Invoice | number and client name; shows month, status and amount | only under `invoices.view` and `pricing` |
| Action, page, setting | title, place and everyday words | none |

The browser drops these words from what it sends, and shows one note when any was typed: salary, pay,
payslip, ctc, bank, ifsc, pan, aadhaar, uan, esic, passport. The note: "**Pay, bank and ID details are
never in search**, for anyone. Your own are under My pay." The words still match locally, so "salary"
offers "Open my payslips". The spelling correction only corrects towards words in records the person can
see, because the fuzzy pass runs under the same visibility.

## 10. Preview and actions

On desktop, when the box is at least 900 px wide, a preview sits beside the list for the highlighted
row; below that it is hidden and a "⋮" on each row opens the same preview as a bottom sheet. Enter does
the first action, Ctrl Enter (⌘ Enter) the second. Nothing destructive.

| Kind | Preview | Actions |
| --- | --- | --- |
| Order | number, client and file number; due and rush pills; the stage rail; property, county, parcel, buyers, sellers, lender, product, with, received; the client's instructions | Open order · Client's form (`/orders/$id/form`) · Copy address · County websites (`/counties?c=<county>`, only when the county is known) · Assign, or Reassign (`/orders/$id?tab=assignment`, only for those who may assign) |
| Person | name, department; today's state per decision 3 | Open profile (when the person page opens for them) · Their orders (`/orders?w=<id>`, leads) |
| Client or prospect | name, kind | Open client (or prospect) · Their orders (`/orders?cl=<name>`) |
| County | name, state, each record website as a link (opens in a new tab) | Open county |
| Invoice | number, client, month, amount, status | Open invoice · Open client |
| Action, page, setting | title, where it lives, one line of what it does | Open (none for a locked setting) |

With an empty box and no row, the preview shows "What you can type": a name (buyer, seller, client,
lender or a colleague), a number (order number, client's file number, parcel, dashes or not), a place
(street, city, county), plain words (rush · late · due today · last tuesday · @uma · mine) and a wish
("apply for leave", "dark mode", "late mark"), then "Results show only what you are allowed to open."

## 11. The empty box

Before typing, in this order, each only when it has rows: **On your desk now** (the person's Mine now
queue, five), **Waiting to be assigned** (Nobody on it, five, for leads), **Opened lately** (recents),
**Often used** (Apply for leave, Check in or out, where the person has them). Under the box: "Try"
chips that fill the box: Rush due today, Late, Unassigned (leads) or Mine (everyone else), Apply for leave.

## 12. Phone

Below 640 px the box is the whole screen: the input at the top with a Close button, one column, rows at
least 60 px tall, no preview pane. Each row's "⋮" opens the preview and its actions as a bottom sheet;
Escape or a tap on the scrim closes the sheet first and the box second. The top bar's Search icon (already
there at 820 px and below) opens it, since a phone has no Ctrl K. The keyboard hint footer is hidden on
touch, as today.

## 13. Empty, offline and slow

- **Nothing found:** "Nothing matches "pruitt rush" in what you can see", then, when a chip was read, one
  button per chip that would help: "Without "Rush": 1 result". Then: "**Looked in:** order numbers, client
  file numbers, buyers, sellers, addresses, parcels, lenders, counties, client instructions, clients,
  people, pages and settings." "**Did not look in:** the text of finished reports, email bodies, or
  anything you may not open." "Try one word instead of several, or only the last name." Last line: "Still
  stuck? Open Orders and filter by date." for anyone who sees every order, else "Still stuck? Ask your
  lead."
- **Spelling corrected:** above the results, "Showing results for **whitlock**. Nothing matches
  "whitlok"." Only for words of four or more letters with no digit, only when the exact pass found
  nothing in any server group, and only to a word within one edit (two for seven letters or more).
- **Slow:** while the server has not answered, local groups show and below them "Looking in orders,
  people and clients…" with two skeleton rows (the kit's skeleton shows nothing for the first 250 ms).
- **Offline or the server failed:** "**No internet.** Showing pages, actions and the orders you opened
  lately on this device. Other orders appear when you are back online." Recents show their order numbers
  only. No error dialog.

## 14. Data and API, at builder level

**Request.** `GET /api/search` with:

- `q`: the typed text with filler and the sensitive words removed (the non-order groups search it);
- `rest`: what is left of `q` after the filter words (the orders search it); omitted when equal to `q`;
- the filters of section 8: `rush`, `due` (`late`, `today`, `tomorrow`), `received` (`yesterday`, `mon`
  … `sun`), `with` (`me`, `nobody`), `holder` (a name start), `stage` (status codes, repeatable).

**Answer.** One object, every group optional (absent when the person may not search that kind):
`orders`, `people`, `clients`, `prospects`, `counties`, `invoices`, each `{ total, hits }` with at most
five hits; `holder` (`{ id, name }` when `holder` named someone); `corrected` (a list of
`{ typed, read }`). An order hit carries its uuid, number, street, city, state, client name, status code,
holder name, due and delivered instants, tier, county id, its strength (1, 4 or 5) and `why`, a list of
`{ field, value }` with `field` one of `number`, `client_file_number`, `buyer`, `seller`, `address`,
`parcel`, `lender`, `county`, `client`, `product`, `instructions` (a plain string in the contract). A
person hit carries id, name, department names and `on_leave_today` (only per decision 3). No hit carries
money except an invoice's amount.

**Matching, in plain words.** A text is lower-cased and every run of other characters becomes one space;
a word matches a field when the field has a word starting with it. Every word must match some field of
the same record. Identifiers are compared without anything but letters and digits: the order number by
digits (`4821` finds `ORD-04821`), and the whole text, stripped, against number, parcel and file number
when it holds at least four digits (`12034567` and `12-034` find `12-034-567-000`). Each module matches
its own fields; the orders search receives, per word, the client, county and lender ids the other modules
found, as `search_clause` receives client ids today.

**Indexes** (one migration): trigram GIN indexes on the spaced, lower-cased form of order parties' names,
order street and city, client names, county names, staff names, prospects' company names and the drafts'
lender, and on the stripped form of order number, parcel and client's file number. The same expression is
used in the query, so the index serves both the word-start `LIKE` and the fuzzy `<%`.

**Web.** One reader of the words (`readWords`), one wire mapping, and `seedSearch`, which runs the same
reading and matching over the seed: seed orders' buyer, seller, parcel and instructions, the seed drafts'
lender, seed staff, clients, prospects, counties and invoices, each through the check its own screen makes.

## 15. Left to the builder

- The exact SQL shape of each module's search, as long as it is one or two queries, under the module's
  visibility, uses the indexed expressions, and is bounded (at most 200 ids per word from a master list).
- The icons per kind (from `navIcons`), the order of keys inside the preview, the skeleton count.
- How the box widens on desktop (the mockup is about 960 px; the list keeps at least 420 px).
- The synonym words per action, page and setting, starting from the mockup's lists and
  `settingsFind.ts`'s, as long as every mockup example in section 16 works.

## 16. Examples that must work (both paths, as a lead unless said)

| Typed | Expected |
| --- | --- |
| `delgado` | two orders, why-lines "Buyer: Rosa Delgado, Martin Delgado" and "Seller: Ray Delgado" |
| `4821` | ORD-4821 first; Enter opens it |
| `12034567`, `12-034` | the order with parcel 12-034-567-000, why "Parcel: 12-034-567-000" |
| `whitlok` | "Showing results for whitlock", Hale & Whitlock LLP and the Whitlock Farms order |
| `rush due today` | chips Rush and Due today; the rush orders due today |
| `@uma late` | chips With Uma and Late |
| `where do i apply for leave?` (staff) | Apply for leave first, under Things you can do |
| `late mark` | Attendance rules and sites; no chip |
| `that rush order from hale whitlock last tuesday` | chips Rush and Received Tue …; the words "hale whitlock" |
| `pruitt rush` | nothing; "Without "Rush": 1 result" |
| `4790` (staff, `read_all`) | ORD-4790 like anyone else's; no "not yours" message |
| `uma salary` | Uma under People, the pay note, "Open my payslips" |
| `dark mode`, `day off`, `reimbursement` | Appearance, Apply for leave, File a claim |

The mockup's names are made up; the seed's equivalents are chosen in the final task.

## 17. Later

Email bodies and the client's form text (full-text, with its own index); the legal description; text of
finished reports; "search older" if decision 102 goes that way; locked settings that start a message to
an admin; a private list of searches that found nothing, to grow the synonym list.
