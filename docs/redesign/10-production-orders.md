# 10 — Production, part 1: Dashboard, Orders, Order detail, My work, How I'm doing

Scope: `/dash`, `/orders`, `/orders/new`, `/orders/$orderId` (every tab and dialog), `/mywork`,
`/myperf`, and the order lifecycle they share. Assignment, Order intake and the Commitment report
are in `11-production-workflow.md`; tokens and components in `60-design-system.md`.

Paths are from `web/src/` unless they start with `backend/` (which means
`backend/src/titlecrm/modules/`). Line numbers are as of commit `4c5ab03`. Quoted copy is verbatim;
`${…}` marks a value filled in at run time.

---

## 1. Section overview

### 1.1 Purpose

The production pipeline. A US client's search order arrives, is taken in (Order intake or New
order), placed with one person per stage by the assignment engine, worked stage by stage by the
offshore team, QC-rated, and sent. These screens are where that work is seen, done and chased:

| Screen | Seat |
| --- | --- |
| Dashboard `/dash` | Lead/admin: what is late, what is at risk, where today's intake went |
| Orders `/orders` | Everyone: the register (staff see only their own orders) |
| New order `/orders/new` | Lead/admin: take an order in by hand |
| Order detail `/orders/$orderId` | Everyone on the order: do the stage, rate, assign, track the SLA |
| My work `/mywork` | Staff: the shift's queue, punch clock, own month and quality |
| How I'm doing `/myperf` | Staff: own QC scores, habits, time against budget |

### 1.2 Roles and capabilities

Capabilities are in `data/org.ts:43-53`; built-in roles at `data/org.ts:57-72`. `can()`
(`domain/auth/permissions.ts:40`) reads the server's answer when signed in against the backend,
otherwise the company's roles. `override` is `never: true` (no role may hold it).

| Capability | Meaning (`PERMS`) | Staff | Lead | Company admin |
| --- | --- | --- | --- | --- |
| `own` | See orders assigned to them | ✓ | ✓ | ✓ |
| `all` | See every order | | ✓ | ✓ |
| `assign` | Assign work | | ✓ | ✓ |
| `pricing` | See pricing and invoices | | | ✓ |
| `qc` | Enter QC ratings | ✓ | ✓ | ✓ |
| `config` | Edit SLA, workflow, rules and link types | | | ✓ |
| `people` | Manage staff, roles and departments | | | ✓ |
| `export` | Export company data | | | ✓ |

What each capability does in this area:

| Capability | Effect here |
| --- | --- |
| `all` | Sees Dashboard; sees every order; New order; cancel; mark Sent from any stage; move to any status; edit header and findings at any stage; rate any stage but own; Department/Staff filters on Orders |
| `assign` | Assignment tab writes; finish a stage someone else holds ("Mark … finished"); Department faults panel on How I'm doing |
| `qc` | Save QC ratings (within the pairing rule) |
| `pricing` | Every `$` figure: Fee, Loan amount, Costs tab, tier surcharges, price build-up, Fee column in CSV, server dashboard money |
| `own` only | Orders list narrowed to orders they are on; may open only those; may move/finish only their own stage |

Server accounts: backend keys are mapped to these needs in `domain/auth/serverCaps.ts:3-10`:
`all` ⇐ `orders.view`; `assign` ⇐ `assign.view`; `qc` ⇐ `quality.rate` or `quality.rate.own`;
`config` ⇐ `settings.workflow.manage` or `company.manage`; `people` ⇐ `permissions.manage` or
`company.view`; `export` ⇐ `company.manage`; `pricing` is never derived. (The table in
`web/CLAUDE.md` still says `assign`/`qc` come from `orders.move`; the code above is current.)
Order writes on the server refuse on `orders.create`, `orders.move`, `orders.move.own`,
`orders.cancel`, `orders.reopen` (`domain/orders/orderBook.ts:66-80`).

**Pricing invariant.** Every money element is behind `can('pricing')`; `npm run check:pricing`
signs in as a Lead and fails on any dollar figure on any route or tab (`web/CLAUDE.md`, invariant 6).
The backend strips the fee for accounts without `pricing` (`backend/orders/loading.py:91,131`:
`fee=order.fee if priced else None`). Staff never see `$`. No INR appears on these screens.

**Zones.** Client-facing times (received, due, checkpoints, history) are ET (`TZ = 'ET'`,
`shared/lib/format.ts:5`); staff time is IST (`TZ2`). Due dates show both on the order and new
order page. Seed IST is a fixed +9.5 h (`shared/lib/format.ts:8-10`, `toIst`). Every time on screen
carries its zone, or the column heading carries it.

### 1.3 Domain model

**Order** (`data/types.ts:233-257`; field names are the design's short names and must stay):

| Field | Meaning | Notes |
| --- | --- | --- |
| `id` | Order number | Seed `4192254-2`; new seed orders `${top+1}-1` (`domain/orders/orders.ts:126-129`); server `ORD-00001` (open decision 1) |
| `cl` | Client code | e.g. `MGR`, `CSS`, `NJ` |
| `pr` | Product code | `COS`, `TOS`, `Update`, `PRLP`, `LIEN`, `10Y`…`40Y`, `FS+` (`data/catalog.ts:10-20`) |
| `stt` | Status key | see 1.4 |
| `st`, `co` | State, county | county may be empty on server |
| `prop` | Property address | empty on engine "run" arrivals (title falls back to the id) |
| `a` | Stage → person id | one owner per stage: Search, Search QC, Typing, Typing QC, RTS, Doc Req |
| `recv`, `due` | Received, due instants | read as ET wall clock |
| `fee` | Product fee, USD | `pricing` only |
| `age` | "6h in Search" | text; empty for server orders |
| `done`, `sentAt` | Delivered and when | a cancelled server order is also `done` |
| `flag` | Paused-clock sentence | seed: "Waiting on client — clock paused"; server: "The clock stopped in ${status}." |
| `ref`, `buyer`, `seller`, `instr`, `parcel`, `eff` | From the new-order form | client file number, parties, instructions, parcel, effective date |
| `srv` | Server facts | uuid, `lock_version`, status code, `standing`, `slaStanding`, tier, promise/turnaround hours, fee text, stages with checkpoint, finisher, assignee, cancel/reopen reason |

**Session edits** on a seed order (`domain/orders/orders.ts:35-78`): `pr` product, `stt` status,
`bw` borrower, `ef` effective date, `oe` prior effective date, `pi` parcel id, `la` loan amount,
`ad` address, `nr` names run, `vs` vesting, `ld` legal description; plus documents, costs, notes,
ratings and an append-only event log. They last for the browser session (seed is read-only).

Other entities: **Document** (`data/documents.ts`: kind, recorded `MM/DD/YYYY`, book/page,
instrument no, image yes/no, extraction `verified | review | none`; every seed order starts with the
same three); **Cost** (what, amount, by, at); **Note** (text, by, at, `defect` flag); **Rating**
(per stage: Accuracy, Completeness, Formatting, each 1–5, comment, who was rated, who rated, when);
**Event** (at, by, what, detail).

**Stages** (`data/org.ts:37-41`): `STAGES` = Search, Search QC, Typing, Typing QC, RTS, Doc Req.
`ASSIGN_STAGES` (the pipeline) = the first five. QC pairs: Search QC checks Search, Typing QC checks
Typing. Stage and department names print through `stageName()` (Company › Workflow renames them);
keys never change.

### 1.4 Statuses

Seed `STATUS` (`data/org.ts:74-89`); names and colours are editable under Company › Workflow
(`domain/company/statuses.ts`), so always print through `statusName()` / `statusColour()`.

| Key | Name | Colour | Seed meaning | Server code / kind (`backend` migration 0016) |
| --- | --- | --- | --- | --- |
| `search` | Search | #3B82F6 | on stage Search | `search`, main 1 |
| `wip` | WIP | #6366F1 | in progress (held by Search on server) | `wip`, main 2 |
| `sq` | Search QC | #8B5CF6 | on Search QC | `search_qc`, main 3 |
| `typing` | Typing | #A855F7 | on Typing | `typing`, main 4 |
| `tqc` | Typing QC | #C026D3 | on Typing QC | `typing_qc`, main 5 |
| `rts` | RTS | #06B6D4 | ready to send | `rts`, main 6 |
| `upload` | Upload | #10B981 | past every stage | `upload`, main 7 (held by RTS) |
| `docreq` | Doc Req | #EAB308 | document requested | `doc_req`, exception |
| `hold` | Hold | #F97316 | on hold | `hold`, exception |
| `fee` | Fee Approval | #F59E0B | waiting on fee | `fee_approval`, exception |
| `eff` | Eff Date | #EC4899 | waiting on effective date | `eff_date`, exception |
| `clar` | Clarification | #14B8A6 | waiting on client | `clarification`, exception |
| `sent` | Sent | #0F7B4F | delivered | `sent`, terminal |
| `canc` | Canceled | #94A3B8 | cancelled | `canceled`, terminal |

Server defaults: every exception pauses the clock and needs a reason; Canceled needs a reason;
terminal statuses are locked. Whether an admin may turn those off is open decision 6.

**Standing** (the due chip): `done | canceled | paused | late | soon | open`. Seed computes it from
the due date (`domain/orders/orderState.ts:53-58`: late if past due, soon if under 4 h); server
sends it (`backend/orders/rules.py:145-156`). Chip kinds: done `v`, late `d`, soon/open `b`,
paused `r`, canceled `n` (`orderState.ts:60`).

### 1.5 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Search: taken in (New order / Intake)
    Search --> WIP: server chain only
    Search --> SearchQC: Search finished (seed)
    WIP --> SearchQC
    SearchQC --> Typing: Search QC finished
    Typing --> TypingQC: Typing finished
    TypingQC --> RTS: Typing QC finished
    RTS --> Sent: RTS finished, QC ratings required
    RTS --> Upload: server chain only
    Upload --> Sent
    Typing --> Search: backward move, reopens later stages (server)
    state Exceptions {
        DocReq
        Hold
        FeeApproval
        EffDate
        Clarification
    }
    Search --> Exceptions: lead/admin, reason, clock pauses (server)
    Typing --> Exceptions
    Exceptions --> Typing: resume to the status it left
    Search --> Canceled: cancel, needs all (reason on server)
    Exceptions --> Canceled
    Sent --> Search: reopen, server only, reason, into a main status
    Sent --> [*]
    Canceled --> [*]
```

The diagram shows representative edges: on the server any main status can enter any exception, move
back to any earlier main status, or be cancelled; in the seed a holder of `all` can set any status
from any other.

Rules behind it:

- **Seed.** "Finish" moves one step along `ASSIGN_STAGES` and to `sent` after RTS
  (`domain/orders/orderWrites.ts:232-268`). Anyone with `all` may set any status from the Stage
  select; others may only move on from the stage they hold (`domain/orders/statusMoves.ts:15-46`).
  Exceptions in the seed are just statuses; nothing pauses the seed due date (the `flag` only shows
  a banner).
- **Server.** Allowed targets: from a main status, the next main (or Sent after the last), any
  earlier main (backward), any exception; from an exception, the status it left (`resume`) or another
  exception; terminal or locked: none (`backend/orders/rules.py:226-238`, mirrored in
  `domain/orders/orderMoves.ts:9-26`). Cancel is its own action. Reopen only from Sent, into a main
  status (default: the last main) (`rules.py:410-462`). Moving forward finishes the stages between;
  backward reopens from the target stage; entering a pausing exception stamps `paused_at`; leaving it
  resumes (`rules.py:364-407`). Reopen keeps the old due date (open decision 5).
- **Stage at** (`domain/assignment/sla.ts:145-163`, `curIdx`/`curStageOf`): done, `upload` or
  `sent` = past every stage; a pipeline status = that stage; anything else (wip, exceptions) = the
  last stage with an owner, or Search if none.

### 1.6 Due date, SLA, turnaround

| Rule | Where |
| --- | --- |
| Promise hours by most specific rule: client×product, client×Any, Any-client×product, default (24 h) | `domain/assignment/sla.ts:18-26`; backend same ranking `backend/sla/rules.py:99-118` |
| Seed rules: MGR×LIEN/PRLP/Update 24 h, CSS×PRLP/TOS 24 h, CSS×COS 48 h, NJ×COS 24 h, default 24 h | `data/budget.ts:12-21` |
| Tier: Standard ×1, Priority ÷2, Rush ÷4, rounded half up; priority never below min(base, 4 h); rush never below min(base, client's rush minimum or 4 h) and never above priority; client may override divisors | `domain/assignment/sla.ts:49-68`; backend `backend/orders/rules.py:167-181` (identical) |
| Tier surcharge (seed, priced): Priority +$4, Rush +$9 | `sla.ts:35-39` (`up`); fee = product fee + surcharge rounded to cents (`features/production/orders/newOrder.ts:37-38`) |
| Due = received + hours (seed wall clock) | `sla.ts:80-84`, `221-222` |
| Stage budget: usable = SLA × (1 − buffer%); each stage gets its share; checkpoints are cumulative | `sla.ts:105-124`; buffer 10%, shares Search 50 / Search QC 11 / Typing 25 / Typing QC 10 / RTS 4, overrides for 40Y and FS+ (`data/budget.ts:23-34`) |
| Server shares default 5000/1100/2500/1000/400 bps, per product and tier; working-time calendar (business hours, holidays) | `backend/sla/rules.py:81, 255-297` |
| Seed "behind": elapsed past a checkpoint of the current or later stage. "Doomed / cannot land": hours the remaining stages need > hours left; "short" = the difference | `sla.ts:185-219` |
| Server SLA standing: paused; breached if past due; at risk when working time used ≥ at-risk threshold of the window; else on track | `backend/sla/rules.py:233-248` |
| Soon = under 4 wall-clock hours, both sides | `domain/orders/orderState.ts:8`, `backend/orders/rules.py:70` |
| Late for a delivered order is measured to `sentAt`: "delivered 3h late" / "delivered on time" | `orderState.ts:25-29` |
| Clock pause list (Doc Req, Fee Approval, Clarification, Eff Date, Hold pause; Search, Typing do not) | `data/workflow.ts:23-40` (seed config; not applied to seed due dates) |

**Front end vs backend (SLA):** the seed "At risk" is "cannot finish the remaining stages in the
time left"; the server's is "used X% of the working window". The seed counts wall-clock hours; the
server can count business hours. The register uses the server's `standing`/`sla_standing` for
server orders and the seed plan otherwise, so the same pill can mean slightly different things by
source.

---

## 2. Screens

### 2.1 Dashboard — `/dash`

**Route & access.** `features/production/dashboard/DashboardPage.tsx`. No params. Wrapped in
`RequireCap cap="all"` (`:342`); in nav only with `all` (`permissions.ts:89`); `/` redirects here
(`app/router.tsx:39-44`). Server account: `ServerScreen` needs `dashboard.view` and `orders.view`
(`:345`), else a refusal card; while loading: "Loading dashboard from the server."
Entry points: sidebar Dashboard (badge = past-due count, `app/badges.ts:8`); top-bar home target for
`all` holders (`app/TopBar.tsx:34-36`); landing after sign-in; Onboarding "→ dashboard"; person
page back link.

**Job.** "What needs me right now, and where did today's work go?"

**Layout (seed), top to bottom**

1. Page head: title "Dashboard", sub "Everything live in ${company name} right now.", actions
   **Reports** (ghost) and **＋ New order**.
2. KPI row (5 tiles, each clickable with chevron).
3. "Pipeline — click a stage to filter": one chip per status (dot in status colour, name, count).
4. Section head: "Past due — needs attention first", or when a chip is pressed
   "${status} — ${n} order(s)".
5. Table (numbered; min width 975 px, scrolls in its own box).
6. "Worth a word": birthdays and anniversaries this week (only if any).
7. "Today": 4 KPI tiles.

Phone: KPI grid becomes 2 columns under 560 px (`styles/design.css:642`); chips wrap; the table
scrolls sideways inside its frame, the page does not.

**KPIs (seed)**

| Tile | Value | Detail / tone | Click | Source |
| --- | --- | --- | --- | --- |
| Past due ▲ | count of orders whose state is `late` | "client already owed an explanation" (bad) or "nothing overdue" (ok); tile alert tone if > 0 | `/orders?pill=late` | `pastDue()` `domain/orders/orderCounts.ts:6` |
| Due within 4h ◷ | count `soon` | "act now to stay on time" (warn) | `/orders?pill=soon` | `atRiskCount()` |
| Open orders ☰ | count not done | "${today} from today, ${earlier} from earlier days" or "across 6 stages" | `/orders?pill=all` → (pill `all` is dropped) | `openCount()` |
| Unassigned stages ⇄ | open exceptions (stages nobody holds, today) | "nobody picked them up" | `/assign` | `openExceptions()` `orders.ts:203-205` |
| On time · 30d ✓ | % of deliveries in last 30 days not late, 1 dp, or "—"; skeleton while loading | "target 98%"; warn if below | opens the On-time dialog | `onTime30()` `domain/orders/metrics.ts:16-27`; target `data/budget.ts:3` |

**On-time dialog.** Title "On time — ${pct}% of ${total} deliveries" (or "On-time delivery").
Rows: "Delivered inside the promise / over the last thirty days"; "Delivered late / the client was
owed an explanation for each"; "Against a target of / 98%" with gap in "pts". Section "Where the
time went": per stage, count of late orders where that stage took longest ("the stage that took
longest on a late order"); red when > a third of late orders (`metrics.ts:29-44`). Note: "The
percentage is worked out from the deliveries themselves, not stored. If one stage dominates the list
above, that is a budget or staffing problem rather than a person problem." Empty: "Nothing has been
delivered in the last thirty days, so there is no percentage to state." Footer: **Turnaround report**
(→ `/reports?tab=Turnaround`, hidden when no %), **Close**.

**Pipeline chips.** Count per status key across all orders. A zero chip is `aria-disabled`; pressing
a chip filters the table to that status; pressing it again returns to past-due.

**Table columns** (both seed and server)

| Column | Content |
| --- | --- |
| # | row number |
| Order | id (mono) / client code |
| Product | product code |
| Property | address / "county, state" |
| Stage | status name as a chip (kind from standing) |
| Due | due chip: "MM/DD/YYYY h:mm AM ET" + relative ("3h overdue", "in 5h", "in 2d", "delivered 3h late", "past due", "clock paused"…) |
| Age in stage | "6h in Search" (stage name renamed through `stageName`); seed also a red line with `flag` |

Row click → `/orders/$id`. Empty: "Nothing past due — the board is clean. Click a stage above to see
what is moving through it." / with a chip: "Nothing in ${status} right now. Pick another stage above,
or click ${status} again to go back to the past-due list." Table pages at 25 rows.

**Today tiles (seed)** — each says "· click to see":

| Tile | Value | Click |
| --- | --- | --- |
| Received | orders taken in today (through intake, not the 8 seed examples) — "${date} · every client" | `/reports?tab=Received` |
| Delivered | of those, past every stage (ok) — "through every department" | `…&focus=done` |
| Still moving | received − delivered (warn) — "of today's ${n}, still in the pipeline" | `…&focus=wip` |
| Could not be placed | open exceptions (bad/alert if > 0) — "waiting on a person" | `/reports?tab=By department&focus=exc` |

**Server variant** (`ServerDashboard.tsx`): KPIs from `/api/dashboard` (polled every 60 s): Past due,
Due within 4h (detail "${n} at risk of missing their promise" when the server reports at-risk),
Open orders ("${n} received today"), On time · 30d ("target ${t}% · ${late} late of ${total}" or
"nothing delivered yet · target ${t}%", not clickable). **No Unassigned stages tile** (backend has
none). With server `money` and `pricing`: "Open value" ("fees on orders still open") and "Delivered
this week" ("fees on orders sent since Monday"). Pipeline counts from the server; the table still
comes from the order book. Today: Received / Delivered with "${n} this week". "Where the work is →
Open orders by department": per department "${n} order(s) across ${people}", or "${n} orders waiting
and nobody placed" (red) / "no one placed, nothing waiting". "Busiest clients · 30 days": name,
"${code} · ${n} orders", revenue only with `pricing`. Footer note: "These figures come from the
server, counted in India time for the day and week. The seed-only panels (birthdays, unplaced stages)
are not shown while connected." Read failure: banner "The dashboard could not be read from the
server" / "Reload to try again. The figures below are left out rather than guessed."

**States.** Refused: "You do not have access to this" / "Signed in as ${name} — ${role}." / "This
screen needs the “all” capability. Ask a company admin to change your role if you should be able
to see it." / **Back to where you were** (`shared/ui/RequireCap.tsx`). Server refused: "Dashboard
needs “dashboard.view” and “orders.view” on your account, and the server has not given them…".
Loading: On-time tile skeleton. Past 1,000 server orders the chip counts (server) and the table
(book) can disagree (business-logic-review §8).

**Links out.** Reports (Turnaround, Received, By department), Orders (pills), Assignment, New order,
Order detail.

---

### 2.2 Orders — `/orders`

**Route & params.** `features/production/orders/OrdersPage.tsx`. Search params, each a string, `all`
dropped (`app/router.tsx:47-56`):

| Param | Filter | Values |
| --- | --- | --- |
| `pill` | standing pill | `late`, `soon`, `risk`, `open`, `done` (absent = All) |
| `pr` | product | product code |
| `cl` | client | client code |
| `dept` | stage held by anyone | stage key (lead/admin only) |
| `staff` | person on any stage | person id (lead/admin only) |
| `due` | due on day | ISO `YYYY-MM-DD`, ET |

Changes replace the URL (no history entries); the last view is remembered and restored by the
order page's "Orders" back link (`ordersView.ts`).

**Access.** Everyone (`NAVPERM.orders = null`). Scope: `ordersFor()` — every order with `all`,
otherwise only orders where the viewer is on some stage (`domain/orders/orders.ts:188-192`). Backend
also counts stages the person finished (`backend/orders/loading.py:33-39`) — the seed counts only
current owners. Entry points: sidebar; phone bottom nav (staff); Dashboard tiles; alert "${n} orders
past due" (`domain/alerts/alerts.ts:50-58`); Company › Workflow "see orders"; palette lists orders.

**Job.** Lead: "Find any order and see who owns each stage and whether it will land." Staff: "Find
an order I am on."

**Layout**

1. Page head "Orders". Sub (all): "Every order in ${company}. One owner per stage — the dashed circles
   are nobody." Sub (own): "The ${n} order(s) you are on. Your account cannot see the rest, which is
   the point of the permission — not a limitation of the screen." Actions: **Export** (ghost),
   **＋ New order** (only `all`, and `orders.create` on server).
2. Server banners: unread — "The orders could not be read from the server" / "Nothing is shown here
   rather than the seed orders, which are not this company’s. Reload to try again."; truncated —
   "Showing the newest orders only" / "The register holds the most recent 1,000 orders; search by
   order number to reach older ones."; loading note "Loading the orders from the server."
3. Active-filter banner when any of dept/staff/pr/cl/due is set: "Showing orders in **${dept}** and
   with **${person}** and for **${product}** and from **${client}** and due **${date}**", body
   "${shown} of ${scope}." + (if Reports allowed) " For the completed-and-pending breakdown across
   today’s whole intake, open the workload report." Actions **Clear**, **Workload report** (→
   Reports By staff / By department).
4. Table toolbar: search box "Search order #, property or client" (matches id, property, client,
   county, state, product); pills; selects Product, Client, (Department, Staff for `all`); Due date
   picker (ET).
5. Table (numbered, min 1080 px, 25 per page, sticky header past 15 rows).
6. Note: "A red ring on an avatar means the same person is set to both type and QC that order —
   **self-review**. Assignment blocks it; see Quality."

**Pills** (counts follow the other filters, not the search):

| Pill | Rule |
| --- | --- |
| All | every row |
| Past due (urgent) | state `late` |
| Due < 4h (urgent) | state `soon` |
| At risk (urgent) | state `open` and at risk (seed: plan doomed; server: `sla_standing = at_risk`) (`:87-89`) |
| On track | `open` and not at risk |
| Delivered | `done` |

Server `paused` and `canceled` orders have no pill of their own (visible only under All).

**Columns**

| Column | Content / rule |
| --- | --- |
| Order | id mono, client code below |
| Product | code |
| Property | address; "county, state" below |
| Stage | status chip (kind from state) |
| Due | due chip; below it one of: server "at risk of missing its deadline" (warn); seed "short ${h} for the stages left" (bad) when doomed; "behind its ${stage} checkpoint" (warn) |
| Stage owners, Search → RTS | 6 avatars (Search, Search QC, Typing, Typing QC, RTS, Doc Req); dashed = nobody; tooltip "${stage}: ${name} — open their profile" or "${stage}: unassigned"; click → `/staff/$id`; red ring when the person carries a typing/QC conflict on Typing or Typing QC. Server orders: "not on the server yet" |

Department filter shows orders where that stage has an owner; choosing a department clears a Staff
choice outside it; Staff list is people with a department (in the chosen one).

**Export** → CSV `orders-YYYY-MM-DD.csv` of the filtered set (ignores pill and search box). Columns:
Order, Client, Product, Property, County, State, Stage, Due (ET), Received (ET), **Fee (only with
`pricing`; server unpriced → "not priced")**, then each stage's owner. Toast "${file} — ${rows} rows".

**States.** Empty: "No orders match this filter." + **Clear filters** when a filter is active.
Seed vs server as above. Refused: none (scope narrows instead).

**Links out.** Order detail, staff profile, New order, Reports.

---

### 2.3 New order — `/orders/new`

**Route & params.** `NewOrderPage.tsx`; `?mail=${order no}` pre-fills from an intake email
(`newOrder.ts:24-27`, `fromMail.ts:25-54`: Order no → their file number, Property, Instruction,
County "Name, ST", Product by code or name, client from the sender if it is a client).
**Access:** `RequireCap cap="all"`; the write refuses without `all` (seed,
`orders.ts:156-158`) or `orders.create` (server). Entry: Dashboard and Orders "＋ New order",
Intake "＋ Manual order" / per-email take-in.

**Job.** "Take an order in by hand and see before saving when it is due, whether the county is
covered and who would pick it up."

**Layout.** Page head with parent link "Orders", title "New order", sub "Everything on the right
updates as you type — the due date, the coverage, and who would pick it up." Duplicate banner (if
any). Two columns (`.two`: form + 320 px sticky aside); one column under 1080 px, aside after the
form.

**Form** (`NewOrderForm.tsx`, schema `newOrderSchema.ts`)

| Card | Field | Control | Default | Validation (verbatim) |
| --- | --- | --- | --- | --- |
| Property | Address | text "Street, city" | blank | "A property address is required." Server also: "Write the address as street, city, so the server can file both." |
| | County | combobox of counties "Name, ST" (choosing one sets State) | blank | "A county is required — it decides the recording conventions and which links the searcher gets." |
| | State | select of US states | PA | |
| | Parcel ID | mono, "optional"; disabled on server | | |
| Order | Client | combobox of active clients | first active | "Choose a client." |
| | Their file number | mono, "optional" | | |
| | Product | select "CODE — Name" | PRLP (server: first product) | |
| | Effective date | date picker (ET) | today | "Write the day as ${company date format}." |
| | Turnaround | segmented Standard / Priority / Rush; with `pricing` on seed "Priority +$4.00", "Rush +$9.00" | Standard | hint "Priority halves the SLA, rush quarters it. The due date on the right follows." |
| Parties | Buyer / borrower, Seller | text | | note "Each name is indexed separately for the judgment and lien search. Put one name per box." |
| Instructions to the searcher | textarea | | | placeholder "Anything the abstractor needs to know — carried through verbatim" |

**Aside** (sticky card)

| Block | Seed | Server |
| --- | --- | --- |
| Due | "MM/DD/YYYY h:mm AM **ET**", IST below; note "${h}h from now — ${CL} × ${PR} is ${base}h" or "the ${base}h default for ${product}", + ", priority at ÷2" + ", held at the 4h minimum" | from `POST /orders/preview` (debounced): "${h}h of working time from receipt, set by the server" (+ "(${p}h promised, priority shortens it)"); while pending, the local preview with "(a preview, the server sets the real due date)" and "Asking the server for the due date."; failure in red (server message or "The server could not preview this order.") |
| Coverage | no county: "Enter a county to check."; on file: chip "Recorder online ${idx}" / "Recorder manual", each non-OK link "${type}: ${state} — ${error}", or "All four links working." + **Link monitor**; not on file: chip "Not on file", "${county}, ${st} is not in your county record. You can still place the order — the searcher will be working without the links." + **Add the county** | chip "${county}, ${st} on file" (red if unhealthy), "No links on file for this county.", per bad link, "All ${n} links working." |
| Who would pick it up | per stage: avatar + name (link to profile) or red "— ${reason}" (reasons: "nobody in the department", "a routing rule left nobody", "nobody covers ${county}", "nobody here works ${product}", "nobody available", "everyone at their target", "would be self-review", `domain/assignment/engine.ts:228-241`); "${n} stage(s) would land in the exception queue." or "Applying today’s rules and current load. It commits when you create the order." | server names and reasons; "…The server places them when you create the order."; "Asking the server who would pick it up." / "The server could not predict who would pick it up." |
| Price (only `pricing`) | product fee, tier surcharge "+$", **Total** | server lines (surcharges prefixed "+"), "Asking the server for the price." / "The server could not price this order." |
| Buttons | **Create order** (full width; disabled while a server write is pending), **Cancel** (→ Orders), save state "Unsaved changes" | same |

**Duplicate warning** (`newOrder.ts:40-47`): same client and same address (case-insensitive,
trimmed) → banner "${client} already has an order on this address" / "${id} — ${status}, due
${date} ET. Placing another may be a duplicate." **Open it**. Not blocking.

**Submit**

- Seed: id `${max+1}-1`; status `search`; received now; due from the preview; fee = product fee +
  surcharge; the engine places each stage now (`addOrder`, `orders.ts:156-172`); unplaced stages
  become exceptions with the engine's reason. Toast "${id} taken — due ${date} ET" → order page.
  Refusal: "Taking in a new order needs the “all” capability, and the ${role} role does not have
  it. A company admin can make the change, or give your role that capability."
- Server: client must be on the server ("That client is not on the server. Pick one from the
  list."), product ("That product is not on the server. Pick one from the list."), address split,
  county ("${county}, ${st} is not in the county record on the server. Pick a county from the
  list."). Posts `/orders/add`; toast "${number} taken — the server set the due date to ${date} ET";
  waits until the order is in the book, then opens it. No idempotency key: an unconfirmed create is
  looked up by file number or address before re-posting (`domain/orders/createLookup.ts`).
  Backend refusals: received before 2000 / in the future / more than 7 days back without the right
  to backdate; fee below rate card; no main status (`backend/orders/rules.py:188-219`).
- Leaving with changes: dialog "Leave without saving?" / "What you changed here has not been saved,
  and leaving drops it." **Stay** / **Leave**.

---

### 2.4 Order detail — `/orders/$orderId`

**Route.** `features/production/orders/detail/OrderDetailPage.tsx`; remounts per order id.
**Access:** `mayOpenOrder()` (all, or on any stage). Otherwise "Not one of yours" page: parent
"My work", sub "${name} is not on any stage of ${id}.", body "Your account sees the orders you are
working. If this one should be yours, whoever runs your department can assign it." **Back to my
queue** (`OrderUnavailable.tsx`). Unknown id: "That order is not here" / "It may have been removed,
or the link may be out of date." / "Nothing matches that reference." **Back to orders** (restores
the last Orders view). Server: "Loading the order from the server." while the book or a by-number
lookup loads (orders beyond the newest 1,000 are fetched by number).
Entry points: any order row (Dashboard, Orders, My work queue, Reports work tables, person page,
Stage budgets, Intake match), palette, duplicate warning, `n` shortcut.

**Job.** Staff: "Do my stage, then finish it so it moves on." Lead: "Fix the assignment, the status
or the plan." QC: "Rate the work I checked."

**Page head.** Parent "Orders" (with remembered filters); title = property address (or id); sub
"${id} · ${client} · ${product} · ${county name}, ${st}". Actions, left to right:

| Control | Shown when | Behaviour |
| --- | --- | --- |
| Status chip | always | status name, kind from standing |
| "${n}h overdue" | state late | red text |
| **Open report** | always | → `/commitment?order=${id}` |
| **Save** (seed) | seed order | toast "${n} change(s) held on ${id} — this session, until the API accepts writes" or "Nothing has changed on this order"; primary unless a Finish button is shown |
| **Finish ${stage}** / **Mark ${stage} finished** | seed, order not done, viewer holds the current stage, or has `assign` | see Finish below |
| **Cancel order** (server) | server | disabled while writing, without `orders.cancel`, statuses unread, locked/terminal, or already cancelled; tooltip = reason |
| **Reopen** (server) | status Sent | needs `orders.reopen` |
| **Move** (server) | server | disabled when no targets or refused; tooltip = reason |

Keyboard (seed orders only, if single-key shortcuts are on): `n` next order in my queue, `f`
finish, `r` go to Quality's first score (`shared/lib/shortcuts.ts`).

**Finish** (`finishStage`, `orderWrites.ts:232-268`). Success toasts: "${stage} finished — handed to
${next stage}" or "${stage} finished — ${id} sent to the client". Event "${stage} finished" /
"Handed to ${next} — ${person}" or ", which has nobody on it" / "Sent to the client". Refusals open a
dialog "${stage} is not finished yet" with **OK** and one of:
- "${stage} on ${id} is ${name}’s to finish. Someone who assigns work can finish it for them."
- "${stage} on ${id} has nobody on it yet. Someone who assigns work can give it to someone or finish it."
- "${id} is on ${status}, which is cleared on the order rather than finished here." (status is an exception or not the stage's)
- "${id} has already been sent."
- Rating gate when finishing RTS (rule "rating required", on by default): "QC ratings are required
  before an order is sent, and ${stages} has/have no rating from someone other than the person who
  worked it. Rate it on the Quality tab first." / "…nobody has worked ${id} yet, so there is nothing
  rated. Assign and rate its stages first." (`domain/orders/ratings.ts:58-64`)
- Server order: "This order is on the server. Move it from the status control on the order, because stages are not finished here."

**Next in queue toast** (`n`): "Nothing else is waiting in your queue — every other stage given to
you today is finished."

**Tabs** (`:60-69`): Details · Assignment · Quality · Documents · **Costs (only `pricing`)** ·
History · Notes · County links.

#### Details tab (`OrderDetailsTab.tsx`)

Card **Order**. Lock banner (blue) when the viewer may not edit the header or findings, joining the
two sentences:

- Header (needs `all`): "Changing an order’s product, borrower, property address or loan amount
  needs the “all” capability, and the ${role} role does not have it. A company admin can make the
  change, or give your role that capability."
- Findings (holder of the current stage, or `all`) (`orderWrites.ts:39-51`): "${id} is on ${stage},
  which is ${name}’s, so editing what the search found is for whoever holds that stage while the
  order is there. You can again when it reaches a stage you hold; someone who sees every order (the
  “all” capability) can at any time." / "…, which nobody holds yet, …" / "${id} has been sent, so
  editing what the search found is closed to the people who worked it; someone who sees every order
  (the “all” capability) still can." / "${id} is not assigned to you, so it is not yours to change.
  Someone who sees every order (the “all” capability) can."
- Server: "The server does not hold this field yet, so it cannot be edited on a record that came from it."

| Field | Seed | Server | Lock group |
| --- | --- | --- | --- |
| Order no | read-only mono | read-only | — |
| Product | select "CODE — Name"; hint "Changing the product re-reads the SLA, so the due date and every stage checkpoint move with it." (also re-prices the fee) | read-only "CODE — Name" | header |
| Stage | select of allowed statuses; hint = why others are missing | read-only; hint "Use Move at the top of the page; the server checks the move." or "${id} has nowhere to move from ${status}." or the refusal | status rule |
| Fee | — | "$x.xx" or "not priced" (**`pricing` only**) | — |
| Client | read-only | read-only | — |
| Borrower | text, "not captured" | "not on the server yet" | header |
| Effective date | date (ET) | "not on the server yet" | findings |
| Prior effective date | date; hint "Update searches run forward from here." | "not on the server yet" | findings |
| Parcel ID | mono | "not on the server yet" | findings |
| Loan amount | mono text (**`pricing` only**) | — | header |
| Property address | text (wide) | read-only (county omitted when absent) | header |
| Names run | text, "each name indexed separately for judgment and lien" | "not on the server yet" | findings |

Stage select hint when limited (`statusMoves.ts:22-30`): "You hold ${stage}, so you can move ${id}
on to ${next} when your part is done. Cancelling it, holding it or moving it anywhere else is for
someone who sees every order (the “all” capability)." / "${id} is on ${stage}, which is ${name}’s,
so its status is not yours to move. You can move an order on from a stage you hold while it is on
that stage; anything else is for someone who sees every order (the “all” capability)." Plus, when
Sent is blocked: "Marking ${id} Sent is for whoever holds RTS on it (${name}), or someone who sees
every order (the “all” capability)." or the rating sentence. Cancel needs `all`.
Every edit is logged ("${Field} edited", typed fields collapse into one event per person); loan
amount is logged without its value.

Card **Turnaround**: Received "date time ET"; SLA applied (seed "${CL} × ${PR} — ${h}h"; server
"${h}h promise" + ", priority turnaround ${t}h"); Due (red if past) ET; Local time IST. If `flag`:
banner "Clock paused" / flag / "Time waiting on the client is not counted against the SLA."

Card **Stage checkpoints**:
- Seed: note "The ${h}-hour promise divided between the departments. Each row is the latest that
  stage can finish and still leave the rest of the pipeline the time it needs." Banner when doomed:
  "This order cannot be delivered on time" / "The stages still to run need **${h}** of work and only
  **${h | no time}** remains — short by **${h}**." / "Tell the client now, or move it to someone who
  can compress the remaining stages. Waiting does not make this better." Else when behind: "Behind
  its internal checkpoint" / "Still deliverable — ${left} left against ${needs} of remaining work —
  but the slack is being spent." Rows per stage: ✓ "done" / ⚑ "overdue — should have finished by
  ${time} ET" / ◷ "in progress — due by ${time} ET" / · "by ${time} ET"; right "${pct}% · ${hours}".
  Last row "Buffer — ${h} of slack before the client deadline at ${due} ET", "${buffer}%". Note
  "Set under Turnaround & SLA → Stage budgets" (link if the viewer may open Company) or
  "Company → Turnaround & SLA → Stage budgets, by whoever runs the company".
- Server: note "The latest each stage can finish and still leave the rest of the pipeline its time,
  worked out by the server from the company’s stage budgets and calendar." Rows: ✓/·, name, "done" /
  "by ${time} ET" / "no checkpoint", right the stage status (unplaced, assigned, in progress, finished).

Durations print as `hh()`: "2.5h", or "45m" under an hour (`sla.ts:224`).

#### Assignment tab (`OrderAssignmentTab.tsx`; server: "Stage assignments are not on the server yet" banner)

Card "Who owns each stage" with **Assign all** (ghost). Without `assign`, the button and pickers are
disabled and the sentence shows: "Assigning work needs the “assign” capability, and the ${role}
role does not have it. …". One row per stage (6): avatar (red ring on a typing/QC conflict), stage
name, owner link or "Unassigned", red "also assigned to the paired QC stage"; a picker listing people
in that department, active, not already on it: "${name}" + " (on leave)" etc. for availability, +
" — did the ${paired}" when choosing them would be self-review; "— unassign —" when held.

| Pick | Rule | Result |
| --- | --- | --- |
| self-review candidate | `wouldSelfReview` | dialog "That would be self-review": "**${name}** did the ${paired} on this order, and nobody checks their own work. Pick someone else from ${stage}." **Pick someone else** |
| person at target (rule r3 on) | `targetBreach` `orderWrites.ts:148-156` | dialog "${name} is at their target": "${name} is at ${load} of a ${cap} target today, so giving them ${id} as well puts them over it. The engine stops at the target, which is why it left this stage for a person; confirm to give it to them anyway, or pick someone with room." **Pick someone else** / **Give it to ${name} anyway** |
| ok | `setAssignee` | toast "${stage} → ${name}"; event "Assigned · ${stage}" |
| unassign | | toast "${stage} unassigned"; event "Unassigned · ${stage}" |
| write-time self-review | `selfReviewRefusal` | toast "${name} is on ${paired}, so giving them ${stage} as well would have them check their own work." |

**Assign all** (`orderDetail.ts:39-60`): none open → toast "Every stage already has an owner".
Otherwise dialog "Assign the remaining stages": "${n} stage(s) on **${id}** have nobody on them.";
per stage "${name} — emptiest of the eligible at ${load}/${cap}" (+ warn "· takes them over their
target") or red "nobody eligible"; note "These names come from the rules the automatic pass runs, as
those rules stand right now: ${rule names}. One switched off under Assignment → Rules is off here
too. The daily target is the one this screen does not hold you to — the load beside each name is
today’s automatic deal, and assigning by hand is how you go past it." **Cancel** / **Assign these**
→ toast "${n} stage(s) assigned"; event "Assigned by the rules".

Banner below: "Self-review is blocked" / "A person cannot QC a stage they performed. Ashok S sits in
both Typing and Typing QC, so he is filtered out of the QC list on any order he typed." / "Configured
under Quality → Segregation of duties."

#### Quality tab — seed (`OrderQualityTab.tsx`)

Banner: rated → ✓ "Rated — all stages scored before delivery" / "Every person who touched this order
was scored on all three criteria."; otherwise ★ "A rating is required before this order can be
marked Sent" / "Each stage worked needs a score from someone other than the person who worked it:
whoever holds the paired QC stage, or someone who sees every order. Unrated stages block delivery."
Scale line: "Scale: 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good. **1 is the worst
outcome, 5 the best.**"

Card "Rate the people on this order" ("${n} stage(s) worked"). One row per stage that has an owner:
avatar, name, stage; chip "${avg} · ${band}" (Excellent ≥ 4.5, Room to improve ≥ 4, Needs attention)
or "Not rated". If unrated and the viewer may rate: three selects Accuracy ("Do the typed values match
the instrument?"), Completeness ("Is every required section present?"), Formatting ("Dates, names,
money and recording references to the client format"), each "— score —" / "n · Label"; Comment
("What specifically — field, page, what was wrong"). If not allowed, the reason
(`ratings.ts:30-41`):
- "Entering QC ratings needs the “qc” capability…"
- "Nobody worked ${stage} on ${id}, so there is nobody to rate."
- "${stage} on ${id} is your own work, and nobody rates their own stage."
- "${stage} is rated by whoever holds ${QC stage} on ${id} (${name}), or by someone who sees every order (the “all” capability)."
- "${stage} has no QC stage checking it, so it is rated by someone who sees every order (the “all” capability)."

Footer: **Save ratings** (disabled without `qc` — tooltip "Your account cannot enter ratings" — or
until every criterion is scored for each started person — "Score every criterion for each person you
are rating first"); **Log a defect instead**; note "A defect attaches to the field and page — that is
what feeds the rulebook." Saved → toast "Ratings saved — the order can now be marked Sent" or
"Ratings saved"; event "QC rated" / "${stages} · average ${x.x} across ${n} people". Errors: "Nothing
has been scored yet.", "${stage} has not been scored on every criterion." Empty: "Nobody is assigned
yet, so there is nothing to rate." **Go to assignment**.

A rating counts towards sending only if complete, for the stage's current holder, and not by that
holder (`ratings.ts:43-53`). A defect (in the QC log) is any criterion ≤ 3 (`ratings.ts:124`).

**Log a defect** dialog: "Which criterion" (Accuracy/Completeness/Formatting); "What was wrong",
hint "A defect without a reason teaches nobody anything — this is the line that appears on the
Quality report.", placeholder "Book/Page transposed from the index", error "Say what was wrong. That
sentence is the whole value of the record." **Cancel** / **Log it** → note "Defect · ${criterion} —
${text}" (red), toast "Defect logged against the order and the field", jumps to Notes. Subject to the
notes rule (holder of the current stage or `all`).

#### Quality tab — server (`ServerQualityTab.tsx`)

Only Search and Typing are rated. Banner "Rated — both worked stages scored" or "Search and Typing are
scored by whoever checks them": "Each worked stage is scored 1 to 5 on accuracy, completeness and
formatting, by someone other than the person who did it, while its QC stage is open." + "This company
asks for a rating before an order is Sent." / "Ratings are not required before sending." + scale +
"A score of ${n} or below on any criterion counts as a defect." Per stage: who (you / name / "a
teammate" / "Nobody has finished it yet"); chip "${overall} · ${band}" or "· Defect"; scores line
"Accuracy a · Completeness c · Formatting f · lowest: x. Rated by ${who}, revised ${n} times.";
**Rate ${stage}** / **Change the rating**; form with **Save rating** / **Save the new rating**,
**Cancel**; "Earlier: ${score} by ${who} · …". Draft error "Score accuracy, completeness, format from
1 to 5 first." Why it cannot be rated (`domain/quality/quality.map.ts:145-165`, mirrors
`backend/orders/rules.py:554-589`): "A canceled order cannot be rated." / "${stage} is not finished
yet, so there is nothing to rate." / "${stage} is rated while its QC stage is open. That stage has not
started." / "${stage} is your own work, and nobody rates their own stage." / "Nobody holds the QC
stage yet, so a lead or an admin rates ${stage}." / "Only the person who finished the QC stage can
change the ${stage} rating." / "${stage} is rated by the person holding the QC stage; a lead can take
the QC stage first." / "Your account cannot enter ratings. It needs the “quality.rate.own”
capability." Read error: "The ratings could not be read from the server. Reload to try again."

Backend: overall = mean of 3 scores to cents; defect = min ≤ threshold (default 3); a rating counts
for sending only when made by the person who finished (or is finishing) the QC stage
(`backend/orders/rules.py:532-545, 592-625`). Refusal on move: "QC ratings are required before this
move, and ${stages} has no rating from someone other than the person who worked it."

#### Documents tab (`OrderDocumentsTab.tsx`; server: "Documents are not on the server yet")

Card "Documents in the package": **Upload** (ghost; opens "Upload is not available yet" — "It needs
**somewhere to put the file**, which is not connected yet." **Close**), **＋ Add** (adds a blank row;
disabled when locked). Columns: Doc type, Recorded (MM/DD/YYYY), Book/Page, Instrument no, Image
(**View** → "Opening the scan is not available yet" / "the original document files", or "no image"),
Extraction (chip Verified / Needs review / —). A blank row's cells are inputs: type select (Deed,
Mortgage, Assignment, Judgment, Tax, Plat), recording date "MM/DD/YYYY", book and page, instrument
number. Lock sentence below when locked (holder of the current stage or `all`). Empty: "No documents
are in the package yet. Add one with ＋ Add as you read it off the county index." Note "An empty row
shows **no** extraction status. A document is only “Verified” once a person has confirmed the reading
against the image."

#### Costs tab — `pricing` only (`OrderCostsTab.tsx`; server: "Pass-through costs are not on the server yet")

Card "Pass-through costs" **＋ Add cost**. Columns Date, Type, Paid by, Amount ($). Footer "Search fee
$x + costs $y = **$z**", "Costs are reimbursed at cost — no margin applied." Empty "Nothing has been
paid out on this order yet. When a county or courier fee is paid, record it with ＋ Add cost so it is
billed at cost." Dialog "Add a pass-through cost": What for ("County copy fee"; "A description — a
cost line without one cannot be billed on."), Amount (number, 0.01 step; "An amount above zero — a
cost line without one cannot be billed on."), note "Pass-through costs are billed on at cost. They do
not touch the product fee." **Cancel** / **Add** → toast "$x added — $y in pass-through costs on this
order"; event "Cost added" (detail = description only). Write needs `pricing`.

#### History tab (`OrderHistoryTab.tsx`)

Card "Activity log" with chip "Append-only". Rows: what, detail, time ET, by. Seed always starts with
"Order received" (system, "${client} · ${product}") and "Due date set" ("SLA ${CL} × ${PR} = ${h}h →
${date} ET"), then events. Server rows from `GET /orders/{id}`: "Order received / Starts in ${status}",
"Moved to ${to} / from ${from} · reason · note", "Order cancelled", "Reopened into ${status}",
"${stage} rated / ${overall}", "${stage} placed with ${name}" / "${stage} unassigned", "Order details
changed / ${fields}". Notes: server "Every status change is recorded by the server with who and when.
Assignments, notes and ratings are not on the server yet." (copy is out of date: placed and rated
events now show); seed "Every status change, assignment, field edit, cost, note and QC rating is
recorded with who and when. Until the server accepts writes, entries made here last for this
session." Error "The history could not be read from the server. Reload to try again."

#### Notes tab (`OrderNotesTab.tsx`; server: "Notes are not on the server yet")

Card "Internal notes": textarea "Add a note — visible to your team only", **Add note**. Locked
sentence when not the holder (`NOTE_WORK` "adding a note"). Empty "No notes on this order yet."
Errors: "Nothing to add — type the note first". Success toast "Note added". Newest first; defect
notes in red; time ET.

#### County links tab (`OrderCountyLinksTab.tsx`)

Label "County research links — ${county}, ${st}". Per link type: name, status chip if not OK, the
link (opens externally) or "Not on file", error hint "${error} — ${n} days". Banner when gaps "The
searcher is short of at least one link here" / "Not on file: ${types}. Failing the link check:
${types}. Checked every ${n} day(s); last run ${age | never}." **Link monitor**. OK: "All ${n} links
working as of the last check." County not on file: "${county}, ${st} is not in your county record,
so the searcher has no links for it." **Add the county**.

#### Server Move / Cancel / Reopen dialogs (`useServerMoves.ts`, `ServerOrderForms.tsx`)

| Dialog | Fields | Validation / copy | Success toast |
| --- | --- | --- | --- |
| "Move ${id}" | Move to (allowed targets; "${status} (asks for a reason)"), Reason, Note ("Optional. Kept with the order’s history.") | "Choose where it goes."; "Moving ${id} to ${status} needs a reason, so the next person knows why it stopped."; note "The server checks that nobody moved ${id} after you opened it, and tells you if they did." **Cancel** / **Move** | "${id} moved to ${status}" |
| "Cancel ${id}" | Reason, Note | "A reason is required."; hint "A cancelled order is closed. The reason is kept in its history." **Back** / **Cancel order** (danger) | "${id} cancelled" |
| "Reopen ${id}" | Reopen into ("The last main status" or a main status), Reason, Note | "A reason is required."; "A sent order goes back into the pipeline. The reason is kept in its history." **Back** / **Reopen order** | "${id} reopened" |

Disabled reasons: "Moving an order needs the “orders.move” capability, and the server has not given
it to your account. A company admin can make the change, or give your role that capability." (same
shape for cancel/reopen); "… is off. The orders could not be read from the server, so changes here are
off. Reload to try again."; "The statuses could not be read from the server, so moving this order is
off. Reload to try again."; "You can move an order on only from a stage you hold; anything else is for
a lead or an admin." A holder without `orders.move` is offered only the single onward move
(`orderMoves.ts:31-34`; `wip` counts as Search, `upload` as RTS). Conflict (409
`orders.status_changed` / `orders.version_changed`): dialog closes, orders refetch, toast "Someone
else changed ${id} after you opened it, so your change was not made. It has been reloaded: check where
it is now and try again if you still need to." Other backend refusals shown in the form:
"Cancel an order with the cancel action.", "The order is already in that status.", "An order in ${a}
cannot move to ${b}.", "A canceled order cannot be changed.", "A sent order is closed; an admin can
reopen it with a reason.", "Only a sent order can be reopened." (`backend/orders/rules.py:241-460`).

---

### 2.5 My work — `/mywork`

**Route & access.** `features/production/my-work/MyWorkPage.tsx`. In nav only for people **without**
`all` (`permissions.ts:86`); the route itself has no guard. Landing after sign-in for non-`all`;
top-bar home target; phone bottom nav first item. Entry also from payslip and person page back links.

**Job.** "What is on my desk this shift, what is late, and am I clocked in?"

**Layout, top to bottom** (`.mw`; under 560 px the queue moves to the top, `styles/index.css:1548-1555`)

1. Page head: "Good ${morning|afternoon|evening}, ${first name}" (by `now()` hour: < 12, < 17);
   sub "${departments} · target ${cap} a day" (or "No department"). Actions: **Needs you** pill
   with badge (department updates by others + unread chats) and a switch glyph; **My profile**.
2. Birthday wish for you (today only).
3. Clock: server attendance → `PunchStrip`; seed → **Today card** (below).
4. KPIs (4).
5. Two-column grid: Your ${month} (attendance), Leave you have left, Quality score ring, Around the
   team (celebrations).
6. Late banner (if any).
7. "What you wrote" (updates).
8. Your queue (table).
9. Finished today (if any).
10. Two columns: Your quality, Where you fit.

**Today card (seed)**: "Today — ${date}", shift chip + "09:30–18:30 IST" style hours; "In at
**hh:mm**" · "out at **hh:mm** · **8h 05m**" or "· still working", "· ${n} minutes late" (warn);
location line ✓/◷ "${where} · accurate to ${n} m"; or "Not marked yet. Checking in asks the browser
where you are." Rest-break strip "Rest break taken" / "No rest break yet" + message; "Break: ${n}
minutes — on a break now". Buttons: **Check in** → / **Start break** · **End break** · **Check out**
→ / chip "Day complete" + **Claim overtime**; always **Swap a shift**, **Leave**. (Punch rules are in
`30-hrms.md`.)

**KPIs**

| Tile | Value | Detail | Click | Source |
| --- | --- | --- | --- | --- |
| On your desk | stages given today not finished (warn) | "still to finish" / "nothing outstanding" | focus queue | `dayLoadOf()` `domain/orders/dayLoad.ts:32-61` |
| Finished today | done (ok) | "${pct}% of what you were given" | dialog | |
| Running late | open stages whose order is behind a checkpoint or doomed (bad/alert) | "past an internal checkpoint" | dialog | `orderPlan()` |
| Room left today | max(0, cap − carried − given) | "of a ${cap} target" | dialog | |

Dialogs: "Finished today — ${n}" (rows "${id} · ${stage}", "${client} · ${product}", "from 9:00 ET";
empty "Nothing finished yet today."; note "${pct}% of what was placed with you. The rest is still on
your desk rather than lost."). "Past a checkpoint — ${n}" (⚑ "cannot land" / ◷ "still recoverable",
"· short ${h}h"; empty "Nothing on your desk is past a checkpoint."; note "These are **internal**
checkpoints, not the client promise. Being past one is a warning while there is still time to act —
which is the whole point of having them."; **Your queue**, **Close**). "How your day is sized": Your
target ("set on your record — ${depts}", "${cap} stages"), Carried in ("still open from earlier days,
and counted against today"), Given to you today ("${done} done, ${onDesk} on your desk — by the run or
by hand"), Room left ("what the run will still place with you", red at 0); note "The target is a
limit the assignment run respects, not a quota you are measured against. When everyone is full, work
waits as an exception rather than being pushed onto someone who cannot take it."

**Late banner**: "${n} of yours is/are behind where they should be" / "These are at the top of the
list." + "One or more cannot be finished in time — tell whoever runs your department now, not at five
o’clock." or "Still recoverable, but the slack is going." (Observation: the queue is ordered by
arrival, not lateness, so "at the top of the list" is not guaranteed.)

**Your queue** (`MyQueue.tsx`). Heading "Your queue — ${n} to do" / "Your queue is clear". Columns:
Order (id, "arrived 9:00 ET"), Client (product below), Your stage (renamed; below "by ${time} ET" or
red "past your checkpoint"), Property ("county, state" or "—"), Due chip, **Open** (44 px tall on
phones). Row click opens the order; `j`/`k` move, Enter opens. Ordered by arrival hour. Empty:
"Everything assigned to you today is done — ${n} stage(s) finished. New work appears here the moment
it is assigned to you." Note: "Ordered by when it arrived. Your checkpoint is your department’s slice
of the client’s promise — not the client deadline itself, which is later."
Data: the stages the person holds on orders **received today** through intake (`receivedOn`,
`domain/orders/received.ts`); a stage is finished when the order's current stage is past it.

**Finished today**: up to 8 rows (✓, id, stage, "${client} · ${product}", arrival hour), "and ${n}
more" **Show all**.

**Cards**

| Card | Content |
| --- | --- |
| Your ${month} (seed) | Days present "${p} of ${w}", Paid leave taken, Unpaid days, Holidays in the month; "Next holiday: **${name}** on ${date} — optional." Server: Days present, Days late, Days absent, Missing punches, Worked; "Your account has no staff record, so there is no month to count." / "Your month could not be read from the server." |
| Leave you have left | per leave type with an annual quota: chip, bar, "${left} of ${earned}"; **Apply for leave** → `/leave`. Server: "Your balances could not be read from the server." |
| Quality score ring | % and band (Excellent / Room to improve / Needs attention) of last-30-day QC average; "—" when hidden or none; aria "Quality score ${pct}%, ${band}" / "No quality score to show" |
| Around the team | celebrations of others this week |
| What you wrote | last 4 of my updates (kind chip, text, date); **＋ Add an update**; empty "Nothing yet. A handover note written today is the thing that saves someone an hour tomorrow."; note "Updates cannot be edited once posted. That is what makes them worth reading back." |
| Your quality | rule "see" off: "Scores are not shown to the person rated on this account." + "That is a company setting — **Quality → How scoring works → “Scores are visible to the person rated”**. It is off by default, on the view that ratings used for filing should not be read as a report card." (copy is wrong: the seed default is **on**, `domain/quality/quality.ts:229-231`). On: gauge, "from ${n} checks · last 30 days", up to 4 flagged notes ("${criterion} · ${order} · ${date}"), "Nothing has been raised against your work in this range.", **All of it** (→ own profile); none: "Nothing of yours has been checked in this range."; skeleton while loading |
| Where you fit | per department: bar of my stages today vs department total, "${mine} of ${total}"; "You are not in a department, so nothing can be assigned to you."; note "Your share of what your department handled today." |

**Dialogs**

| Dialog | Fields / rules | Copy |
| --- | --- | --- |
| Needs you | Messages (conversations, unread dot) and "From your department" (kind chip, author, text, date, "Chat →"); chat thread with **← Back**, Enter sends, Shift+Enter newline, **Send** | empty "Nothing from the rest of ${department} recently."; "No messages yet. Say hello to ${first}." |
| Add an update | What kind (Handover, Blocked, Done, Decision, Note; hint "Handover and Blocked are the two anyone else actually reads."); What happened (≥ 12 chars: "Write enough to be useful to someone who was not here. A few words is a note to yourself, not a handover.") | banner "Once posted this cannot be edited or removed. An update you can quietly change afterwards is not a record of anything."; **Post it** → toast "Posted" |
| Ask someone to take a shift | Which day (IST, default today + 4), Who (peers in my departments "${name} — ${shift}"), Why ("A reason — it is what the approver is deciding on.") | banner "Agree it with them first. This sends it to your manager for approval, because it changes who is covering that day — not because anyone doubts you."; no peers → toast "Nobody else is in your department to swap with"; **Send** → "Sent to your manager" |
| Claim overtime | Date (IST), Minutes (15–480, step 15; default minutes over the OT threshold or 60; "At least fifteen minutes."), Why ("A reason — what would not have been done otherwise.") | banner "Your punches today show ${worked} worked against a ${h}-hour day — ${over} over."; **Send for approval** → "Sent for approval" |

**States.** Seed only: the queue counts orders received on the pinned day through intake. Server
attendance/leave swap in their own cards. (Observation, to verify: for a server account `now()` is
still the pinned seed day, so `receivedOn(…, iso(now()))` would leave the server queue empty.)

**Links out.** Order detail, own profile, Leave, (Needs you chats).

---

### 2.6 How I'm doing — `/myperf`

**Route & access.** `features/production/my-performance/MyPerformancePage.tsx`. In nav only for
people with at least one department (`permissions.ts:87`); no route guard. Seed: shown only when QC
rule "Scores are visible to the person rated" (`see`) is on; server: needs `quality.own`. Server
orders on → `ServerPerformance`.

**Job.** "How good is my work, what keeps coming up, and am I inside the time allowed?"

**Refused (seed rule off).** Title "How I’m doing"; banner "Ratings are not shown to the person rated
on this account" / "That is a company setting, not something about you. An admin turns it on under
**Reports → Quality → How scoring works**, the rule “Scores are visible to the person rated”."; note
"Measuring someone against something they cannot see is the fastest way to make a quality score
resented rather than useful — worth saying to whoever owns that setting."

**Layout (seed)**

1. Page head "How I’m doing", sub "${departments} · ${range label}", **My profile**.
2. Range bar (presets incl. last 30 days default, this month, custom; zone IST; "these figures
   follow it").
3. KPIs (6).
4. "Your score, week by week" line chart (≤ 12 weeks, y 0–5, "Week ending"); note "Weekly average
   against the full 0–5 scale, so a flat line near the top means the scale is not finding much to
   disagree about — not that nothing happened."; fewer than 2 charted weeks: "Not enough checks spread
   across separate weeks yet to show a trend — widen the range."
5. "What to improve — ${n} thing(s) that came up more than once" cards, or a single note.
6. "Worth knowing — these came up once".
7. Two columns: criteria card, timing card.
8. "Your department" (only `assign`).

Skeletons while the QC log or delivery history loads.

**KPIs**

| Tile | Value | Detail | Click |
| --- | --- | --- | --- |
| Today | "${done} of ${cap}" (ok when met) | "stages done · ${n} still in your queue" / "stages done · queue clear" | `/mywork` |
| Your score | mean of the 3-criterion averages, 2 dp (ok) or "—" | "out of 5 — just below the usual range here" / "— at the top of the range here" / "— in line with everyone here"; hint "Everyone here averages ${lo} to ${hi} across the full log" | Every check dialog |
| Work checked | ratings of my work in range | "pieces of your work a colleague reviewed" | Every check |
| No issues found | checks with no lost criterion (ok) | "${pct}% of the checks" | Clean checks |
| Keeps happening | reasons raised more than once (warn) | "the same issue more than once" / "nothing came up twice" | Habits dialog |
| Finished in time | % of my timed stages inside the stage budget, or "—" (warn when > 5 pts below peers) | "of your work — others doing the same: ${expected}%" / "no timed work in range" | assign: scroll to department; otherwise the budget help |

Formulas: score spread = min/max of per-person averages over the full log
(`my-performance/performance.ts:3-11`); "lost" = an entry with a criterion below 5 (`crit`); reasons
are counted only where a mark was lost (`reasonCounts`); habits n > 1, one-offs n = 1; recent/older
split at the range midpoint. Timing (`domain/quality/quality.ts:36-93`): per stage, hours vs that
stage's budget hours; onBudget % = not over; ratio = median hours/budget; expected = weighted mean of
each stage's department on-budget rate; vsPeers = onBudget − expected; erratic = ratio ≤ 1.02 and
onBudget < 65.

**Habit card**: ⚑ reason; "${n} times in ${range}" + "— **none in the more recent half**" (ok) or
"— **all of them recently**" (warn); "What to do next" with the practice from `QC_FIX` or "No practice
recorded for this one yet."; "On ${order ids}". No habits: "Nothing has come up twice. Everything below
is a one-off, and a one-off is not a habit worth changing your method for." / "Nothing was raised
against your work in this range — all ${n} checks came back clean." / "None of your work was checked
in this range. Widen the range, or check whether the work you do gets rated at all."

**Criteria card** "What you’re doing well, and where marks come off": "Your average score for each,
out of 5 · how many times marks came off for it."; bar per criterion (warn if any lost), right
"${avg} · ${n}"; "Doing well: ${criteria}" / "Nothing raised across ${n} checks."

**Timing card** "How long your work takes": "${ratio}" + "of the time allowed for your stage,
typically"; bar with a mark at 70 % width = budget ("The mark is the time allowed. Short of it is
faster; past it is over."); verdict: erratic "Your typical order is comfortably inside budget. What
costs you is the spread — ${over} of ${c} ran long. Those are worth a look: if the long ones have
something in common, that is the thing to raise, not your pace." / ≥ +5 "You come in ahead of others
doing the same stages by ${n} points. Keep an eye on the defect count — time saved by skipping a check
is not time saved." / ≤ −10 "Others on the same stages land inside budget ${e}% of the time against
your ${o}%. That is a real gap, and it is worth asking whether the budget matches the work you are
given before treating it as pace." / else "You track the budget about as closely as everyone else on
the same stages."; "The budget is your department’s slice of the client’s promise — set under
Turnaround & SLA, not by you."; none "No timed work in this range."

**Department faults** (`assign`): "What ${department} keeps losing marks on", top 4 reasons (⚑ when
> 2), "${n} across the department", fix text; empty "Nothing recurring in ${department}."; note "The
same mistake made by different people is a process problem, not a person problem — it usually means a
step is missing from how the work is set up rather than from how it is done."

**Dialogs**: "Came up more than once — ${n}" (rows "the same thing raised on separate pieces of work",
"${n} times"; note "Something raised once is a slip. The same thing raised three times is a habit, and
only the second kind is worth changing how you work for."). "Every check — ${n} · ${range}" / "Nothing
raised — ${n}" (rows ⚑/✓ "${order} · ${criterion}", "${date} · checked by ${name} — ${note}", score;
empty "No checks in this range."; note "A check with nothing raised still counts. A run of clean work
is the thing that makes one bad score readable as an exception.").

**Server variant** (`ServerPerformance.tsx`): sub "${name} · ${period}"; segmented Period: All time /
Last 30 days / Last 90 days (window from the wall clock). KPIs: Your score, Work checked, Defects
("${rate} of the checks" / "nothing checked yet"), Accuracy, Completeness, Formatting (averages);
"…" while loading. "Your latest checks" ("${n} shown"): "${order} · ${stage}", scores, "lowest: x",
"Rated by ${who}, ${time} IST.", note, chip "${overall}" (+ " · defect"). Empty "No rating of your
work in this period yet." Refused: "Ratings are not shown to this account" / "Seeing your own ratings
needs the “quality.own” capability, and the server has not given it to your account. A company admin
can change that." Errors "The ratings could not be read from the server" / "Reload to try again." and
"The list of checks could not be read from the server." Footer: "…Time-against-budget figures are not
on the server yet, so they are left out here."

---

## 3. Front end vs backend, summarised

| Topic | Seed (front end) | Backend (authoritative where it exists) |
| --- | --- | --- |
| Who may see an order | on a stage now (`orders.ts:188`) | on a stage now **or finished one** (`orders/loading.py:33-39`); `orders.view.all` sees every order |
| Statuses | 14 flat keys, any → any for `all` | main / exception / terminal with allowed targets, resume, locks |
| Pause | banner only; due not moved | exceptions stamp `paused_at`; standing `paused` |
| At risk | remaining stage hours > time left | working time used ≥ at-risk threshold |
| Finish a stage | "Finish" button per stage | a move; holder without `orders.move` gets only the onward move |
| Rating counts for send | rater ≠ worker, on the current holder | rater = whoever finished the QC stage |
| Rated stages | every worked stage (incl. QC, RTS by `all`) | Search and Typing only |
| Documents, costs, notes, borrower, findings, product change | session-only | notes, costs, edits exist in the API but are not wired; documents, ratings by field, findings absent |
| Fee | product fee + tier surcharge | rate card; fee may not be below it; stripped without `pricing` |
| Order number | `${n}-1` | `ORD-00001` (open decision 1) |
| Reopen | n/a | keeps the old due date (open decision 5) |
| Sent orders | finished; still editable by `all` | locked; re-rating still allowed (open decision 4) |

---

## 4. Redesign notes

### 4.1 Friction observed (observation, not fact)

- **Two ways to change status on a seed order** (Stage select on Details and the Finish button in the
  head) and a third on server orders (Move). Staff have to learn which applies.
- **Save button that saves nothing**: edits apply on change; "Save" only reports how many are held.
- **Refusals arrive as toasts** for many controls (notes, docs, assignment) while others are disabled
  with a sentence; the pattern is inconsistent.
- **Lock banner on Details** joins two long sentences; staff see it on almost every order.
- **Quality tab banner** says a rating "is required" even when the company has turned the rule off.
- **Hard-coded example** in the Assignment tab banner ("Ashok S sits in both Typing and…").
- **Contradictory settings copy**: My work says scores are "off by default" (seed default is on) and
  points to "Quality → How scoring works"; How I'm doing points to "Reports → Quality → How scoring
  works".
- **"These are at the top of the list"** in My work's late banner, but the queue is in arrival order.
- **Orders pills** have no home for server `paused` and `canceled` orders; Export ignores the pill and
  search box, so the CSV may not match the screen.
- **Run arrivals have no address**, so many rows and order titles show only an id.
- **Dashboard Unassigned stages** tile disappears when connected (backend has none).
- **History note on server orders** still says assignments and ratings are not recorded.
- **Wide tables (975–1080 px min)** scroll inside a box on phones; the queue is the one staff use on a
  phone and needs a card layout.
- **IST is a fixed +9.5 h** in the seed, which is wrong during US standard time (+10.5 h).
- **Seed paused order** (Doc Req, "clock paused") still counts as past due.
- **My work density**: attendance, leave, celebrations and chat sit above the queue on desktop; on
  phones the queue is moved first, which suggests it should lead everywhere.

### 4.2 Must preserve

- Capability rules exactly as listed: `all`, `assign`, `qc`, `pricing`, `own`; rules are enforced in
  the write, and the screen shows the same sentence the write returns.
- **No `$` anywhere without `pricing`** (Fee, Loan amount, Costs tab, tier surcharges, price build-up,
  CSV Fee column, server money tiles, client revenue). `check:pricing` must keep passing.
- Every time carries its zone: ET for order times, IST for staff time; both on the due date.
- Status names and colours come from Company › Workflow; stage names from naming. Never print keys.
- One owner per stage; dashed avatar = nobody; self-review marked and blocked; over-target needs an
  explicit confirm.
- Due chip semantics (late / soon < 4 h / delivered late or on time / paused / cancelled) and the
  checkpoint plan (behind, doomed, short by, buffer).
- QC rules: pairing, no self-rating, rating required before Sent (when on), 1–5 scale with
  "1 is the worst outcome, 5 the best", defect at ≤ 3.
- Staff scope: Orders lists only their orders, with the sentence explaining why; "Not one of yours"
  page.
- Server states: unread, truncated (1,000), loading, read-only fields "not on the server yet",
  stale-write toast, reason-required moves, Cancel/Reopen with reasons.
- URL-held Orders filters and the remembered view on the back link.
- Shortcuts `j` `k` Enter `n` `f` `r` `?` Ctrl/⌘K, and the per-person switch to turn single keys off.
- Phone: no page-level sideways scroll; queue actions 44 px; 24 px minimum targets; queue first on
  phones; bottom nav for non-`all` users.
- Explain, don't hide: every empty state, refusal and "late" names its cause and the fix (keep the
  copy, or rewrite it with the same information).
