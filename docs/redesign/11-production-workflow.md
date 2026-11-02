# 11 · Production workflow: Assignment, Order intake, Commitment report

Scope: `/assign` (five tabs on seed data, two tabs on the server), `/intake`, the hand-off to
`/orders/new?mail=`, and `/commitment?order=`. Also the SLA clock and stage budgets as far as these
screens show them. Everything here was read from the code at `4c5ab03`. Paths are relative to `web/src/`
unless they start with `backend/` or `docs/`.

Copy in "quotes" is verbatim. `{x}` marks an interpolated value.

---

## 1. Section overview

### 1.1 Purpose

| Screen | Job |
| --- | --- |
| Assignment `/assign` | Orders arrive at 10 to 15 an hour. A rules engine places each one across five stages (Search, Search QC, Typing, Typing QC, RTS) the moment it lands. A lead's job is to look after the **exceptions**: stages the rules could not place. The lead also tunes the rules, the daily targets (shown, edited elsewhere) and the coverage levels. |
| Order intake `/intake` | Email to the company mailbox is read and turned into a draft order. "Nothing is created automatically": a person reviews it and takes the order in on `/orders/new`. |
| Commitment report `/commitment` | The document the client receives, built from the order's own fields (vesting, legal description, and so on), with a preview and a document checklist. |

### 1.2 Roles and capabilities

The capabilities are defined in `data/org.ts:43-53` (`PERMS`). The seed roles are in `data/org.ts:57-72`.

| Capability | Meaning (seed wording) | Staff | Lead | Company admin |
| --- | --- | --- | --- | --- |
| `own` | "See orders assigned to them" | ✓ | ✓ | ✓ |
| `all` | "See every order" | | ✓ | ✓ |
| `assign` | "Assign work" | | ✓ | ✓ |
| `pricing` | "See pricing and invoices" | | | ✓ |
| `qc` | "Enter QC ratings" | ✓ | ✓ | ✓ |
| `config` | "Edit SLA, workflow, rules and link types" | | | ✓ |
| `people` | "Manage staff, roles and departments" | | | ✓ |
| `export` | "Export company data" | | | ✓ |
| `override` | "Override a blocking rule" (`never: true`, so no role can be granted it) | | | |

Who sees and does what in this section:

| Need | Where it is checked |
| --- | --- |
| See `/assign` | `assign` (`NAVPERM.assign`, `data/org.ts:92`; `RequireCap cap="assign"`, `features/production/assignment/AssignmentPage.tsx:84`) |
| See `/intake` | `all` (`NAVPERM.intake`, `data/org.ts:93`; `RequireCap cap="all"`, `features/production/intake/IntakePage.tsx:146`) |
| See `/commitment` | nobody is refused (`NAVPERM.commitment: null`). The order list narrows to `ordersFor(me)`: every order with `all`, otherwise only the orders the person holds a stage on (`domain/orders/orders.ts:188-192`) |
| Change rules, engine settings, levels, people on levels | `assign`: `refusal(actor, 'assign', 'Changing the assignment rules')` (`domain/assignment/rules.ts:14-19`) and `'Changing a level or who is on it'` (`domain/assignment/levels.ts:56-58`) |
| Assign a stage by hand | `assign`: `refusal(actor, 'assign', 'Assigning work')` (`domain/orders/orderWrites.ts:165`) |
| Add a county (from Levels) | the county write's own check, `all` (`saveCounty`, called from `domain/assignment/levels.ts:134`) |
| Edit vesting or legal description | `all`, or whoever holds the stage the order is on now (`stageWorkRefusal`, `domain/orders/orderWrites.ts:39-55`) |
| See a fee on the commitment preview | `pricing` (`CommitmentReportPage.tsx:124`) |
| "See departments" and "Edit staff" buttons | shown only when the viewer may open `/company` (`people`) (`ExceptionsTab.tsx:53-54`, `CapacityTab.tsx:24-25`) |

**The refusal sentence.** Every write refusal uses one template (`domain/auth/permissions.ts:46-50`):

> "{doing} needs the “{capability}” capability, and {the {Role} role does not have it | the server has not given it to your account}. A company admin can make the change, or give your role that capability."

**The access-denied screen.** `RequireCap` (`shared/ui/RequireCap.tsx`) shows a page head "You do not have access to this", a subtitle "Signed in as {name} — {role}.", an empty-state card that reads "This screen needs the “{cap}” capability. Ask a company admin to change your role if you should be able to see it.", and a button "Back to where you were" that goes to `/dash` with `all`, otherwise `/mywork`.

**On the server** (FastAPI backend), the screen needs are derived from the server's capability keys (`domain/auth/serverCaps.ts:3-10`): `all` comes from `orders.view`, `assign` from `assign.view`. The server-backed Assignment screen also needs `assign.view` (`domain/assignment/useAssignmentServer.ts:13-16`). Placing, re-placing and Re-run need `assign.manage` (`backend/src/titlecrm/modules/orders/service.py:608,615,620,640`). Rules and levels need `assign.rules.manage` (`backend/.../assignment/service.py:77,120,...`).
*Doc drift:* the table in `web/CLAUDE.md` still says `assign` comes from `orders.move`. The code and `docs/business-logic-review.md` §1.4 say `assign.view`.

### 1.3 Domain model

**Stages and departments** (`data/org.ts:21-41`)

| Key | Name | Auto-assigned | Pair (QC checks) | Notes |
| --- | --- | --- | --- | --- |
| `search` | Search | yes | — | covered stage (levels apply) |
| `sqc` | Search QC | yes | Search | covered stage, QC |
| `typing` | Typing | yes | — | |
| `tqc` | Typing QC | yes | Typing | QC |
| `rts` | RTS ("Ready to send — final upload") | yes | — | the server labels it "Ready to send" |
| `docreq` | Doc Req ("Chasing a missing document") | **no** | — | an exception branch, given out only when an order enters it |

- `ASSIGN_STAGES` = the five auto stages, in order. `PAIRS` = `{Search QC: Search, Typing QC: Typing}`. `COVSTAGES` = `[Search, Search QC]` (`data/org.ts:277`).
- Stage and department names on screen go through `stageName()` (Company › Workflow can rename them). The keys never change.

**Person** (fields used here, `data/types.ts:65-91`)

| Field | Meaning |
| --- | --- |
| `n` | name |
| `dep[]` | department memberships (stage names) |
| `cap` | **daily target**: how many stage placements a day before the engine stops giving them work |
| `open` | work carried in from before today (counts toward load) |
| `avail` | `ok` "Available" · `leave` "On leave" · `shift` "Off shift" (`data/people.ts:671`); approved leave also counts (`availOn()`, `onLeaveOn()`) |
| `active` | false means the person has left; excluded everywhere |
| `lvl` | coverage level id (the Levels store can override it) |

**Load** of a person today = `open` + the stages they hold on orders received today (`dayLoadOf()`, `domain/orders/dayLoad.ts:31-60`). Room = `max(0, cap − load)`. The engine keeps its own running `load` for placement only.

**Rule** (`data/types.ts:599-616`): `id`, `n` name, `k` kind (`block` | `route` | `cover` | `prefer`), `lock`, `on`, and either a fixed `when`/`then` text (built-ins) or `cond {stage?, product?, state?}` plus `pool[]` person ids (custom rules).

**Level** (`data/types.ts:153-163`): `n` name, `note`, `states` (`'all'` or a list), `counties` (per state, a list of named counties; none named means the whole state), `products` (`'all'` or a list). A person with no level is **unrestricted** (`NOLIMIT`, `domain/assignment/qualification.ts:6`).

**Arrival** (the engine's synthetic order, `domain/assignment/day.ts:13-26`): `id` (like `4193101-1`), `hr` arrival hour (ET), `pr` product, `st` state, `cl` client, `co` county, `recv`, `today`, plus the `plan` and `trace` the engine wrote. The seed has five days of arrivals at 9:00 to 17:00. Today's day has 90 orders (`day.ts:41-47`), spread across PA, GA, CT, KY, TN and AK.

**Exception** (`domain/assignment/engine.ts:19-28`): `o` arrival, `stage`, `why` (`no-dept` | `coverage` | `unavailable` | `capacity` | `self`), `t` sentence, `near[]` (the closest people, for coverage), and `trace`. An exception stays open until somebody holds that stage (`openExceptions()`, `domain/orders/orders.ts:201-205`).

**Engine config** (`data/org.ts:187-231`): `trigger` (arrival · hourly · manual), `commit` (auto · hold), `onChange` (new · rerun).

**Mail item** (`data/types.ts:266-275`, seed in `data/intake.ts`): `f` from, `s` subject, `t` received, `at[]` attachments, `x[]` extracted key/value pairs, `st` (`ready` | `dupe` | `attach`), `dupe` sentence, `match` order id.

### 1.4 How the engine decides

Each order's stages are decided **independently, in stage order**. Each stage starts from everyone and narrows the pool rule by rule. If the pool empties, the stage becomes an exception, with the cause named by the rule that emptied it. The last rule ranks whoever is left. Seed engine: `narrowPool()`, `domain/assignment/narrow.ts:90-169`.

**Rule kinds (labels and chips, `domain/assignment/ruleText.ts:9-14`; banner on the Rules tab)**

| Kind | Chip | What it says | Semantics |
| --- | --- | --- | --- |
| Blocks | `d` | "removes people, and makes an exception if nobody is left" | hard filter |
| Routes | `b` | "narrows the pool for orders that match it" | keep only the `pool` people when `cond` matches |
| Covers | `r` | "narrows to whoever is qualified for that place and product" | level-based filter |
| Prefers | `n` | "only decides who gets picked first" | ordering, never removes anyone |

**The eight seed rules, in order** (`data/org.ts:115-185`)

| # | id | Name | Kind | Locked | Can remove | Applies | What it does | Exception if it empties the pool |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | r1 | Department membership | Blocks | yes | no | always | "Only a member of that stage’s department may take it" | `no-dept`: "Nobody belongs to {Stage}" |
| — | custom | (any **Routes** rule that is on and whose `cond` matches) | Routes | | yes | cond | keep only the ticked people | `no-dept`: "A routing rule left nobody eligible" |
| 2 | r5 | LIEN typing group | Routes | no | **no** | product LIEN and stage Typing | only `sk`, `pn`, `bn` | as above |
| 3 | r6 | State and county coverage | Covers | no | no | Search, Search QC | "Only someone who covers that state, and that county if counties were named" | `coverage`: "Nobody in {Stage} covers {county}, {ST}" plus the closest people (cover the state, not the county) |
| 4 | r7 | Product coverage | Covers | no | no | Search, Search QC | "Only someone who works that product" | `coverage`: "Nobody in {Stage} who covers {ST} works {product}" |
| 5 | r2 | Availability | Blocks | no | no | always | "Skip anyone on leave or off shift" | `unavailable`: "Everyone eligible for {Stage} is on leave or off shift" |
| 6 | r3 | Daily target | Blocks | no | no | always | "Never load anyone past their target" (load < cap) | `capacity`: "Everyone eligible for {Stage} is at their daily target" |
| 7 | r4 | Self-review | Blocks | yes | no | QC stages | "Never the person who did the paired stage" | `self`: "The only person with room did the {paired stage}" |
| 8 | r8 | Fill the emptiest first | Prefers | yes | no | always | "Pick whoever is furthest below their target": lowest `load ÷ cap` | — |

The table is in display order. The code runs the custom Routes rules straight after r1, whatever their position in the list (`narrow.ts:116-123`). A new custom rule is inserted before the first Prefers rule (`insertAt`, `domain/assignment/rules.ts:21-24`).

```mermaid
flowchart TD
  A[Order arrives · for each stage in order:<br/>Search → Search QC → Typing → Typing QC → RTS] --> B[Pool = everyone whose departments include the stage<br/>r1 Department membership · always on]
  B -->|pool empty| X1[[Exception: no-dept<br/>Nobody belongs to Stage]]
  B --> C{Any Routes rule on<br/>whose condition matches?<br/>e.g. r5 LIEN typing group}
  C -->|yes| C2[Keep only the ticked people]
  C2 -->|pool empty| X2[[Exception: no-dept<br/>A routing rule left nobody eligible]]
  C2 --> D
  C -->|no| D{Stage is Search or Search QC?}
  D -->|yes, r6 on| D1[r6 keep those covering state and county]
  D1 -->|empty| X3[[Exception: coverage<br/>Nobody in Stage covers County, ST]]
  D1 --> D2[r7 keep those covering the product]
  D2 -->|empty| X4[[Exception: coverage<br/>Nobody in Stage who covers ST works Product]]
  D2 --> E
  D -->|no| E[r2 Availability · drop leave, off shift, inactive]
  E -->|empty| X5[[Exception: unavailable]]
  E --> F[r3 Daily target · drop load ≥ target]
  F -->|empty| X6[[Exception: capacity]]
  F --> G{QC stage? r4 Self-review}
  G -->|yes| G1[Drop whoever holds the paired work stage on this order]
  G1 -->|empty| X7[[Exception: self]]
  G1 --> H
  G -->|no| H[r8 Fill the emptiest first · PREFER<br/>sort by load ÷ target, take the first]
  H --> P[Placed · load +1 · recorded on the order]
```

Block versus prefer in one line: every rule above r8 can only **remove** people and, by removing the last one, **make an exception**. r8 (and on the server, custom Prefers rules) only **orders** the people who are left.

**Locks and removal** (`ruleText.ts:61-66`, `rules.ts:26-72`)
- Locked (r1, r4, r8) cannot be turned off: "{name} cannot be switched off."
- No built-in rule (r1 to r8) can be removed. The locked ones are covered by their lock, and r2, r3, r5, r6 and r7 are listed in `UNREMOVABLE`. Refusal: "{name} cannot be removed — the engine depends on it."
- Editing a locked rule keeps its kind and on/off: only the name, condition and pool are saved (`rules.ts:44-46`).
- Why the locks exist (Rules tab note): "**Department membership** and **self-review** cannot be switched off — doing so would let the system do something it should never do. **Fill the emptiest first** is locked for a different reason: there has to be some way to choose between two equally eligible people."

**Self-review.** `wouldSelfReview()` refuses a QC stage to whoever holds its paired work stage (`narrow.ts:171-178`). A hand assignment is checked in both directions (`selfReviewAt`, `orderWrites.ts:68-70`): the QC person may not take the work stage, and the worker may not take the QC. Refusal: "{name} is on {paired}, so giving them {stage} as well would have them check their own work." (`orderWrites.ts:72-73`).

**Auto versus manual**
- *Auto:* the seed board models placement on arrival only. A new order taken in on `/orders/new` is placed by `addOrder()` → `previewAssign()` against `pipelineLoad()` (the engine's load plus the stages on orders created this session). Any stage it cannot place becomes an exception, with the engine's reason (`orders.ts:144-176`).
- *Manual:* `setAssignee(actor, order, stage, person, {overTarget})` (`orderWrites.ts:158-184`) checks, in order: `assign`, a server order ("This order is on the server, which does not hold stage owners yet, so it cannot be changed here."), self-review (hard, no override), and the daily target (soft: refused with `targetBreach()` until the caller confirms with `overTarget: true`). A manual assignment does **not** check coverage or availability. The exception screen only labels those people. Every manual change writes an order event: "Assigned · {Stage}" or "Unassigned · {Stage}" with the person's name.
- Target breach text (`orderWrites.ts:148-156`, only while r3 is on and the person does not already hold the stage): "{name} is at {load} of a {cap} target today, so giving them {order} as well puts them over it. The engine stops at the target, which is why it left this stage for a person; confirm to give it to them anyway, or pick someone with room."

**Coverage** (`domain/assignment/qualification.ts:72-83`): `coversPlace(person, state, county)` is false if the level does not include the state. If the level names counties for that state, the county must be one of them. No county on the order means covered. `coversProduct` checks `'all'` or the list. People with no level cover everything.

### 1.5 Backend versus front end (the engine)

The authoritative engine is `backend/src/titlecrm/modules/assignment/rules.py` (`filters()` at 327-405, `choose()` at 454-476, `_rank()` at 437-451) with `planning.py`. The front end runs it only for **Exceptions**, **Capacity**, manual placement and Re-run. **Live**, **Rules** and **Levels** exist on seed data only.

| Topic | Seed engine (web) | Backend |
| --- | --- | --- |
| Filter order | r1 → custom Routes → r6 → r7 → r2 → r3 → r4 → r8 | department → custom block/cover rules (by position) → place → product → availability → target → self-review → rank |
| Rule kinds | block, route, cover, prefer | block, cover, prefer. Backend **cover** = web **route** (only the named people). Backend **block** removes the named people |
| Custom **Blocks** rules | **saved and listed, but never applied**: `narrowPool` reads only `route` rules (`narrow.ts:116`). A dry run of a Blocks draft changes nothing | applied (`rules.py:302-324`) |
| Custom **Prefers** rules | **saved, but never applied**: ranking is only by load ÷ cap (`narrow.ts:160`) | rank **before** load (`rules.py:445`). This is open decision 7 in `docs/open-decisions.md`: "Prefer versus load" |
| Target 0 | filtered out by r3 | ranked last. When the target rule is off it still auto-places (open decision 7) |
| Conditions | stage, product, state | stage, client, product, county, state |
| Self-review | engine: QC against the paired worker. Hand: both directions | both directions, and the **finisher** of a stage counts before its assignee (`planning.py:36-42`) |
| Causes | no-dept, coverage, unavailable, capacity, self | `awaiting` (auto placement off), `no_candidate`, `all_blocked`, `coverage`, `unavailable`, `at_target`, `self_review` (`rules.py:18-25`) |
| Hard versus soft on a hand placement | self-review hard. Target soft (confirm). Coverage and availability not checked | department and self-review **hard**: "{rule} blocks this, and no permission can override it; choose someone else." (`core/floors.py:27-34`). Everything else **soft**: 409 `assignment.soft_block` listing the codes. It needs `confirm` plus `override_reason`, otherwise 422 "Placing past a soft block needs a recorded reason." (`orders/service.py:528-603`) |
| Planning day | today (seed clock, Mon 3 Aug 2026 5:30 PM) | `plan_day`: the first day in the next 14 (staff zone, IST) on which anyone is free (`assignment/loading.py:154-164`). It is company-wide |
| Engine settings | trigger, commit, onChange (display only) | `enforce_availability`, `enforce_target`, `enforce_place`, `enforce_product`, `auto_place`, `on_change` (`assignment/schemas.py:17-23`) |
| Rule validation | see Rules tab | "choose at least a stage, client, product, county or state", "name at least one person". Duplicate name: "Two rules with one name make a trace unreadable; choose another name." |

Other open points from `docs/business-logic-review.md` §3 in this area: a level with only counties covers nothing on the server; with no attendance roster nobody is available, so nothing auto-places in a new company; removing someone from a department queues no re-placement.

### 1.6 SLA clock and stage budgets (as they touch these screens)

- **Promise lookup** (`domain/assignment/sla.ts:18-26`): client × product, then client × Any, then (any client) × product, then the default `—  (default) × Any = 24h`. The seed promises are in `data/budget.ts:12-21` (for example CSS × COS = 48h; all the others are 24h).
- **Tiers** (`sla.ts:33-68`): Standard ×1. Priority = base ÷ 2, Rush = base ÷ 4 (the client may override the divisors), never below `min(base, 4h)`; Rush is never longer than Priority.
- **Due** (seed) = received + hours on the **wall clock** (`hrs()`, `shared/lib/format.ts:84`). The business-hours clock set in Company › SLA is not used by the seed math. The backend counts working time only when the mode is `business_hours`, skipping weekends and holidays (`backend/.../sla/rules.py:157-194`).
- **Stage budgets** (`sla.ts:105-113`): usable window = SLA × (1 − buffer%). Each stage gets its share, and its checkpoint is received + the cumulative hours. Seed: buffer 10%, shares Search 50 · Search QC 11 · Typing 25 · Typing QC 10 · RTS 4. Product overrides: 40Y 62/10/18/7/3 and FS+ 60/10/20/7/3 (`data/budget.ts:23-34`). The shares must total 100 (`budgetOK`). Doc Req has no share. The backend uses the same default in basis points (5000/1100/2500/1000/400, buffer 1000, at-risk 8000) and looks a split up by product+tier, then product, then tier (`sla/rules.py:255-262`).
- **Behind and doomed** (`orderPlan`, `sla.ts:185-217`): a stage is *behind* when the time elapsed is past its checkpoint. An order is *doomed* (at risk) when the budget its remaining stages need is more than the time left.
- **Server standing** (`sla/rules.py:233-248`): `paused` (in a pausing exception status) · `breached` (now > due) · `at_risk` (working time used ≥ 80% of the window) · `on_track`.
- Where these screens show it: the commitment Preview shows **Received** and **Due** as `{date} {time} ET`. The new-order aside (the intake hand-off) shows the due date and who would pick up each stage. The server's exception rows carry `received_at`, `due_at` and `checkpoint_at` (`domain/assignment/assignment.api.ts:6-16`), but **the screen shows none of them** (gap). The seed exception list carries no due date at all. The Live tab is not ordered by urgency.

---

## 2. Screens

### 2.1 Assignment `/assign`: the frame (seed)

| | |
| --- | --- |
| Route | `/assign`, search param `?tab=` one of `Exceptions`, `Capacity`, `Rules`, `Levels`. Live has no param. Any other value falls back to Live (`AssignmentPage.tsx:20-30`). A tab change replaces the history entry |
| Who | `assign` (Lead, Company admin) |
| Entry points | Sidebar › Production › "Assignment" (glyph ⇄). Dashboard KPI "Unassigned stages" (`DashboardPage.tsx:219-227`). A person's page › their level (goes to `/assign` with the level selected, but lands on **Live**, not Levels: `PersonDetailPage.tsx:174-180`). The journeys script: "a lead reassigns a stage and sees the exception count fall" |
| Server switch | when the account has `assign.view` on a live server session, the whole page is `ServerAssignment` instead (§2.7) |

**Page head**
- Title "Assignment"
- Subtitle: "Orders arrive through the day and are placed automatically. {n} need a person." (n = open exceptions today)
- Action, ghost button **"Re-run"**: throws away the memoised board and recomputes it from the current rules, staff, levels, leave and naming. Toast: "Re-run — {engine placements today} placed, {open exceptions} exceptions". No capability check: it is a recompute, not a write. *Observation:* the board is deterministic, so Re-run changes nothing unless an input changed. The exception count in the toast is the one from before the recompute.

**Tabs**: Live · Exceptions `[count]` · Capacity · Rules · Levels `[coverage-gap count]`. A badge is hidden at 0. The tab list wraps at narrow widths (`shared/ui/primitives/tabs.tsx:11`).

### 2.2 Tab: Live

**Job:** confirm the engine is running, see today's flow, and answer "why did this order go to that person?"

**Layout, top to bottom**
1. Blue banner (⟳). Title "Assigning as orders arrive — {n} so far today". Body "Between 10 and 15 an hour. Each one is placed across all 5 stages the moment it lands, so nothing waits for a person to start a batch." Small line "Exceptions collect in their own queue rather than holding up the rest." On the right: chip "Running" (green) and ghost button "Rules" (goes to the Rules tab).
2. KPI row (4 cards, all clickable)
3. Section head "Arrivals by hour, ET — click to filter", then a card holding the hour bar chart (it scrolls sideways inside the card)
4. Section head "Most recent orders — click one to see why it went where it did", or with an hour picked "Orders that arrived at {H}:00 ET — click one to see why it went where it did"
5. Numbered table (minimum width 980)
6. Note "Every row is one order across all five stages. Click it for the rule-by-rule trace of how each name was chosen."

**KPIs**

| KPI | Value | Detail | Click |
| --- | --- | --- | --- |
| Arrived today | today's arrivals (engine run plus orders taken in today) | "across {9} hours" | clears the hour filter and focuses the arrivals section. Hint "Every arrival, hour filter cleared" |
| Placed | orders × 5 − open exceptions (green) | "of {orders × 5} stages" | focuses the arrivals. Hint "Where each stage went" |
| Exceptions | open exceptions (alert tone when > 0) | "waiting on a person" (bad tone) / "none" (ok tone) | Exceptions tab. Hint "What could not be placed" |
| Self-review avoided | `run.avoided`: how many times r4 actually removed someone | "rule working silently" | Rules tab. Hint "The rule that did this" |

Source: `pipelineToday()` (`orders.ts:207-211`), `LiveTab.tsx:187-227`.

**Hour chart.** One bar per arrival hour (9 to 17, client time ET). Bar height = n ÷ the peak hour. Above the bar: the count; below it: "{h}:00" (the section head carries the zone). Each bar is a toggle button (`aria-pressed`), labelled and titled "{n} orders at {h}:00 ET". While one is picked, the others fade to 35% opacity.

**Arrivals table** (`arrivals.ts:5-9`): with no hour picked, the last 14 arrivals, newest first. With an hour picked, every arrival in that hour.

| Column | Content |
| --- | --- |
| # | row number |
| Order | id (mono), with the client code as a sub-line |
| Arrived | "{h}:00 ET" (sorted by hour) |
| Product | product code |
| State | 2-letter state |
| Search · Search QC · Typing · Typing QC · RTS (names via `stageName`) | current holder: a 21px avatar (opens `/staff/{id}`, title "Open {name}") and first name. Or the chip "unplaced" |

Empty text: no hour picked, "No orders have arrived today yet. Each one is placed across every stage the moment it lands, and shows here."; an hour picked, "No orders arrived at {H}:00 ET. Click another hour above, or click this one again to see the most recent orders."

**Row click: the trace modal** (`LiveTab.tsx:77-165`)
- Title "How {order} was assigned"
- Note "{client} · {product} · {state} · arrived {H}:00 ET. Each stage was decided independently, in order."
- One card per stage. Heading: the stage name. Right side: the current holder (initials and name) or the chip "Not placed". Body: one line per trace step. Each line has a rule-id chip coloured by its kind (r1, r5, r6, …, or a custom rule id), the note (for example "4 in Search", "LIEN typing group — 6 → 3", "Search — covers Cambria, PA — 5 → 2", "availability — 3 → 2", "at target — 2 → 1", "self-review — skipped {name}", "emptiest — {name} at {load}/{cap}"), and "{n} left". A step is shown only when it changed the pool, apart from r1, Routes and r8, which always show.
- If the stage was an exception: a banner. Red ⚑ with the exception sentence. If someone has since been assigned by hand, it is green ✓ instead: "{sentence} The rules held it; {name} was assigned by hand."
- Footer: "Close" (ghost) and "Open rules" (closes the modal and goes to the Rules tab).

**States.** There is no loading state (everything is synchronous seed data). The empty states are above. An order taken in on screen today appears in the table, but its trace modal finds no engine trace (only exceptions held at intake have one).

**Phone (≤560px).** KPIs go to 2 × 2 (`design.css:641-642`). Banners wrap and their action buttons drop below (`index.css:1558-1569`). The hour chart scrolls sideways inside its card. The table becomes stacked 2-column cards with a label on each cell, and its header row is hidden (`index.css:1524-1545`).

### 2.3 Tab: Exceptions

**Job:** place every stage the rules could not place, with the cause explained and the fix named. "Fixing the cause clears the whole group."

**Layout**
1. Status banner. If any are open: red ⚑, title "{n} stage(s) could not be placed". If none: green ✓, title "0 stages could not be placed". Body: "Out of {orders × 5} across {orders} orders. Everything else went out automatically as it arrived — these are the only ones waiting on a person." Small line: "Doc Req is not assigned here — it is an exception branch, given out only when an order enters it." Action: ghost "Change the rules" → Rules tab.
2. Optional amber banner (⚠) when a department has members but none of them is free today (`run.deptOut`). Title "{Dept and Dept} has nobody available today". Then, for each department: "{Dept} is staffed by {names} — {one person, and they are | all of whom are} {on leave | unavailable}." Then "Any order that needs it today has nowhere to go." Small line: "This is why a department with one member is worth watching." Action, only with `people`: ghost small "See departments" → `/company?tab=Departments`.
3. Section heading "Grouped by why — fixing the cause clears the whole group"
4. One card per cause, in the order each cause first occurs:
   - Heading: the cause label. Chip "{n} stage(s)" (dark for bad causes, amber for warn causes).
   - Note: "{Stage ×n, Stage ×n}. {remedy}"
   - Numbered table (minimum width 700). It shows 5 rows, then a toggle "Show {n − 5} more of the same kind" / "Show fewer" (`aria-expanded`).
5. If nothing is open: a card with the empty state ✓ "No exceptions. Every stage found an owner inside the rules."

**Cause labels and remedies** (`narrow.ts:180-202` and `ExceptionsTab.tsx:23-30`)

| why | Label | Tone | Remedy shown in the card |
| --- | --- | --- | --- |
| capacity | Everyone at their daily target | warn | "Raising a target or adding someone to the department clears all of these." |
| unavailable | Nobody available | bad | "Everyone in that department is on leave or off shift today." |
| no-dept | No one in the department | bad | "Nobody is a member of that department at all." |
| self | Would be self-review | warn | "The person free for the QC is the one who did the work, and nobody checks their own. Assign someone else from the department." |
| coverage | Nobody covers that place or product | bad | "This is not a roster problem — the people are there, they are simply not qualified for that state, county or product. Widening somebody’s coverage clears the whole group." |

(`EXCLUSION` also carries a third, shorter remedy, for example "Raise the target, add someone to that department, or accept the queue.", which other screens use.)

**Table columns**

| Column | Content |
| --- | --- |
| # | |
| Order | id (mono). Sub-line "{client} · {county}, {ST}" or "{client} · {ST}" |
| Stage | stage name |
| Product | product code |
| What you can do | a select labelled "Assign {order} {stage} manually" with the placeholder "— assign anyway —". For coverage exceptions with close people: a line under it, "Closest: {up to 2 names} — {ST} but not {county}" |

**Select options** (`exceptions.ts:9-29`): every active member of the stage's department. People who are covered sort first. Each label is "{name}", plus " — outside their coverage" (covered stages only), plus " ({on leave | off shift})" when not available, plus " — over target" when load ≥ target. Nobody is hidden, so a lead can override coverage and availability.

**Action: choose a person** (`ExceptionsTab.tsx:71-110`)
1. Self-review check first. Modal "That would be self-review", body "**{name}** did the {paired stage} on this order, and nobody checks their own work. Pick someone else from {stage}.", single button "Pick someone else". Nothing is written.
2. Target check (`targetBreach`). Modal "{name} is at their target", with the breach sentence (§1.4). Buttons: ghost "Pick someone else" and primary "Give it to {name} anyway" (writes with `overTarget`).
3. Write `setAssignee`. A refusal shows as a toast with its sentence. Success toast: "{order} {stage} → {name} · {n} still need a person" or "… · every stage is placed". The row leaves the table and every count on the page falls.

**States and edge cases.** The empty state is above. Exceptions from earlier days are not shown (`today` only). Exceptions created when an order is taken in on screen join this list (`intakeHeld`). A cause group whose rows have all been placed disappears. The in-table empty text "Every stage held for this reason has been placed. Nothing here needs a person." appears only in a transient state.

**Phone.** Banners wrap. The tables become stacked cards. The select takes the full card width (it has a minimum width of 150px).

### 2.4 Tab: Capacity

**Job:** see who has room, who is at their target, and how full the day is getting.

**Layout**
1. Optional red banner (◷) when anyone available has load ≥ target. Title "{n} {person is | people are} at their target with orders still arriving". Body "{names}. Anything else needing {Stage or Stage} today becomes an exception." Small line "Raising a target or bringing someone in clears it prospectively — it does not re-place what already failed."
2. Card "Load through the day, by hour ET": one column per hour. Value = % of total capacity used = engine load at that hour ÷ Σ targets of the available people, rounded. The label above shows "{pct}%", the label below the hour. Colour by `capacityTone`: green up to 75%, amber over 75%, red over 90% (`domain/orders/metrics.ts:46-58`). Bar height is capped at 100%. Tooltip "{H}:00 ET — {pct}% of total capacity used". Note "Total capacity consumed as the day fills. Green under 75%, amber to 90%, red above — the point at which the next arrival is likely to become an exception."
3. Card "Per person — target against today’s load". One bar row per rostered person (anyone in at least one department): name plus an availability chip if not available; the bar is load against target; on the right "{load} / {target}" plus a green "+{added}" when the engine placed some today. Bar colour: red at target; otherwise a two-tone gradient (brand2 = carried or already open, ok = added today); plain brand2 when nothing was added. Tooltip "{before} already open, {added} added, target {cap}". Note "Purple is what they already had, green is what this batch added. Red means at target."
4. Card "Availability today", with header action ghost small "Edit staff" (only with `people`, goes to `/company?tab=Staff`). Table columns: Staff · Departments (stage names, comma-separated) · Target · Load · Room (`max(0, target − load)`, red at 0) · Status (chip: Available / On leave / Off shift).

Calculations: load = `dayLoadOf()` (carried `open` + stages held on today's orders, engine or hand). "Added" = engine placements today for that person. Availability = `availOn(person, now())`, which includes approved leave.

**Actions:** only "Edit staff". Targets are edited on the staff record, not here.

**States.** No empty state. With nobody rostered, the cards render empty and the percentages read 0%.

**Phone.** The per-person bar row wraps: name and figure on one line, the bar on its own line below (`index.css:1308-1323`). The availability table is a real `<table>` and scrolls sideways inside its card (it does not stack).

### 2.5 Tab: Rules

**Job:** read, change, add and test the rules the engine applies, and set when it runs.

**Layout**
1. Blue banner (⚙). Title "Applied in order, top to bottom — each one narrows what is left". Body: the four kind chips, each with its note (§1.4). Action: primary "＋ Add rule".
2. Card "Rules", header right "{on} of {total} on". One row per rule: the position number, **name**, kind chip, a "Locked" chip, an "Off" chip (an off row is shown at 55% opacity). Line 2: "When **{condition}** → {effect}". Line 3: today's effect (`ruleEffectParts`, `ruleText.ts:40-59`):
   - r1: "built the pool {n} times · **{avg}** candidates on average"
   - prefer: "broke the tie {n} time(s)"
   - never fired: "never came up"
   - fired, changed nothing: "checked {n} times · **changed nothing**"
   - otherwise: "changed the answer **{k}** time(s) of {n}"
   - Row actions menu (`RowActions`): "Edit" (Covers rules show "Edit levels" instead, which opens the Levels tab); "Turn off" / "Turn on" (disabled with the reason "{name} cannot be switched off." when locked); "Remove" (danger; disabled with "{name} cannot be removed — the engine depends on it." for every built-in). A remove toast says "{name} removed", or the refusal.
   - Footer note: the locks explanation (§1.4).
3. Two columns (they stack below 1080px):
   - **"When the engine runs"** (`EngineSettings.tsx`): three segmented controls, each with a hint under it.
     - Trigger: "As each order arrives" ("Orders come in 10–15 an hour, so placing on arrival keeps the board current all day.") · "Every hour" ("Work sits unplaced for up to an hour. Quieter, but the board is behind for most of it.") · "Manual" ("Nothing is placed until somebody runs it. Everything waits, including work that is already late.")
     - Commit: "Automatically" ("Assignments take effect immediately. Exceptions are the only thing that waits for a person.") · "Hold for review" ("Every placement waits for someone to agree it. Safer, and slower by exactly as long as the reviewer takes.")
     - If a rule changes: "New orders only" ("A rule change applies from now on. Work already in a queue stays where it is.") · "Re-run today's" ("A rule change moves work already sitting in somebody's queue. Use it when a rule was wrong, not when it was merely improved.")
     - A change toasts the option's label (or the refusal). If trigger ≠ arrival or commit ≠ auto: a red banner, "**The board still shows placement on arrival.** The setting is saved; the board models placement on arrival only, and drawing the others would be inventing a result."
   - **"Test a change before it goes live"**: note "Run the current rules against today’s {n} orders and see what would move." Primary "Dry run against today", ghost "Rule change history". Note "A dry run never touches anyone’s queue. It reports what the rules *would* have done."

**Dry run modal** (`DryRunResult.tsx`). Title "Dry run — nothing was changed", or with a draft "Dry run — {draft name}, not saved". Two KPIs:
- "Would place" {n}: "the same as now", or "+{d} against now" (green) / "{d} against now" (warn)
- "Would leave unplaced" {n}: "unchanged" / "different from now"
- Note "Run against today’s {n} orders with the rules exactly as they stand. No queue was touched — this is what *would* happen."
- Footer: "Close"; from the editor, "Back to the rule" plus "Close" (which also abandons the edit).

A draft dry run inserts the draft as if it were on, before the first Prefers rule, and recomputes the whole board (`RulesProvider.tsx:49-67`).

**Rule history modal** (`RuleHistory.tsx`). Title "Rule change history". One row per rule: ✓ or ·, the name, "{on|off} · {kind} rule[ · cannot be turned off]", and "{n} checks today". Note: "This is the current state and how often each rule was consulted today. **A dated change log needs somewhere to store it** — nothing here writes to a database yet, so edits live only in this session."

**Rule editor modal** (`RuleEditor.tsx`). Title "New rule" or "Edit rule — {name}".
- Fields: **Name** (placeholder "e.g. Alaska searches to the courthouse pair"). **What it does**: "Routes — only these people may take it" / "Blocks — nobody may take it" / "Prefers — pick these first" (disabled when locked). **Active**: On / Off (disabled when locked).
- "When an order matches all of these", with the note "Leave one as **any** to ignore it. This is the condition the engine runs — not a description of one." Selects: Stage ("any stage" + the 5 stages), Product ("any product" + the 10 product codes), State ("any state" + every US state as "{ST} — {State name}").
- "Who it routes to" (hidden for Blocks), with the note "Tick the people this rule allows. Narrowing it to nobody is how an order ends up with nowhere to go." Toggle pills for every active person who is in a department.
- Live summary banner: "**When {condition} → {effect}**". Then "**No condition set, so this matches every order.**" when there is no condition, then "Matches **{hits}** of today’s {n} orders." (hits = arrivals where any stage matches), then "**Nobody is ticked — every match would become an exception.**" when the pool is empty. The banner is grey normally, amber with no condition, dark when nobody is ticked.
- If the save is refused: a red ⚠ banner with the problem.
- If locked: 🔒 "This rule cannot be switched off or retyped". For a prefer rule: "Something has to decide between two equally eligible people." Otherwise: "Assigning outside a department, or letting somebody check their own work, are the two things this system must never do."
- Always: ◷ "Applies to new orders only". "Changing a rule does not move work already in somebody’s queue. A dry run shows what it would do first."
- Footer: "Cancel" · "Dry run" · "Create rule" / "Save rule".

**Validation on save** (`ruleProblem`, `ruleText.ts:80-94`, checked again in `saveRule`)

| Problem | Text |
| --- | --- |
| No name | "A name — it is what appears in the trace when this rule decides something." |
| Duplicate name (case-insensitive) | "{name} already exists. Two rules with one name makes a trace unreadable." |
| Routes or Prefers with nobody ticked | "Nobody is ticked, so every order this matches would become an exception. Tick at least one person, or make it a Blocks rule if that is what you mean." |
| Routes or Blocks with no condition | "No condition set, so this would apply to every order at every stage. Choose at least a stage, product or state." |
| No `assign` | refusal sentence for "Changing the assignment rules" |

Success toast: "{name} added" / "{name} saved". A save recomputes the board straight away (the rules are part of the memo key, `engine.ts:256-263`), so placements move with it, even though the copy says "Applies to new orders only" (see §3).

**Phone.** The banner wraps. The rule rows keep their 3-column grid with the action menu on the right. The two cards stack. The editor fields go to one column (`.frm`).

### 2.6 Tab: Levels (coverage)

**Job:** define a ladder of coverage levels (products × states × counties), put the Search and Search QC people on them, and find the gaps no one covers.

**Layout**
1. Filter bar of level pills, each with a member count, plus a small "＋ New level" button (toast "Level added — it covers nothing until you say what").
2. Notice banner (only when one of these is non-zero): red if coverage exceptions are open today, otherwise amber. The title joins the parts with " · ": "{n} order(s) held today", "{n} gap(s) nobody covers", "{n} moved when levels were introduced". Body: "Nothing can be given for {first 3 gaps}[ and {n} more]." (or "Every county and product has somebody."), plus " Held work is on the Exceptions tab." when relevant. Actions: "County gaps" / "Product gaps" (or "The gaps" when only one kind exists), "What moved".
3. **Level card** (`LevelCoverage.tsx`)
   - "Level name" (saved on blur; a blank name is ignored). "What it means" (placeholder "Learning — the counties they have been shown", saved on blur).
   - **Products**: "{on} of 10", "All" and "None" buttons (disabled with the titles "Already all of them" / "Already none"), and one toggle pill per product code (titled with the product name). Ticking every product turns the level into `'all'`.
   - **States**: "every state" or "{n} of {50+}". A select "＋ Add a state…" ("every state already" when there are none left) whose options read "{ST} — {name}[ ({n} counties on file)]". "All" and "None" buttons. Chosen states show as pills "{ST} ×" (click to remove, titled "Remove {State}"). With all states: "Every state in the country — including any you have not taken work in yet." With none: "No states yet — add one above."
   - **Counties** (for each shown state; with all states, every state that has counties on file). The header has the hint "a state with none unticked means the whole state". Each row: the state code and name; a toggle pill per county on file (all on when none are named); "No counties on file — this level covers the whole state." when the state has none; a small "＋ County" button; and on the right "whole state" / "{named} of {have}" / "all". With no states at all: "Add a state above to choose counties within it."
   - Summary banner (grey, or dark ⚑ when the level has no products or no states): **{level sentence}** (`levelSentence`, `qualification.ts:88-104`, for example "COS — Cambria and Luzerne in PA and all of GA.", "Every product — anywhere we work.", "Covers nothing — no products ticked, so nobody on this level can be given anything.", "{products}, but no states ticked — so nobody on this level can be given anything."). Small line: "{n} {person is | people are} on this level, so a change here moves {them | them all} tonight." or "Nobody is on this level yet, so changing it moves nobody." Action: "Delete level".
4. **"Who is on {level}"** (`LevelPeople.tsx`): the select "Add somebody", with "— choose —" and the options "{name} — {current level | no level}". Eligible people are the active members of Search or Search QC. Member chips: an avatar (opens the person), the name, and a "×" (titled "Take {name} off {level}"). Empty: "Nobody yet — add someone above." Note when anyone has no level: "**{n} not on any level:** {names} — they are unrestricted until you put them on one."
5. **"The whole ladder"**: one row per level, with a badge (the number from the name, or its first 2 letters), the name, the sentence and the member count. Note: "Levels govern **Search and Search QC** only — the stages where local knowledge is what is being bought. Typing and RTS work from what the searcher found."

**Actions and responses**

| Control | Effect | Response text |
| --- | --- | --- |
| Add / remove person | `setPersonLevel` | toast "{name} → {level}" or "{name} has no level — takes anything" |
| Delete level, with members | refused | modal "{level} is in use": the members listed with their departments and "on this level", then the note "Move these people to another level first. Removing a level out from under somebody would silently widen what they can be given, which is the one change nobody would notice." |
| Delete level, empty | removed | toast "{level} removed" |
| "＋ County" | modal "Add a county in {State}" with the form below | |
| County form | fields "County name" (placeholder "Allegheny") and "State" (read-only "{ST} — {State}"). Note "It is added to the county list with no links on file, so it shows up under **Counties** as something to fill in. {State} currently has {n} on file." / "This would be the first county on file for {State}." Button "Add county" | errors "A county name is required.", "{name}, {ST} is already on file.", or the county-write refusal. Success toast "{name} added to {State}" |
| "County gaps" / "Product gaps" | modal "No {counties|products} cover — {n}". One row per gap: ⚑ "{Stage} · {county}, {ST}" or "{Stage} · {product}", a sub-line ("{n} cover {ST} elsewhere — {names}" / "nobody covers {ST} at all" / "nobody in this stage works it"), and the chip "gap". Note "Each of these becomes an exception the moment an order arrives for it. Closing the gap is widening somebody's coverage, or hiring for it." With no gaps: "Every {county|product} is covered", a ✓ row per stage ("all {n} counties have somebody" / "all 10 products have somebody") and the note "Nothing will hold for want of somebody qualified. This is the number to watch when you narrow someone — it is the first thing that moves." | |
| "What moved" | modal "Coverage that changed — {n}": "{name} → {level}", "was {before}", {after} (in `covWord` format: "{n} states (PA: 2 counties) · {n} products"). Note "Each person was put on the level nearest their old coverage, which is rarely an exact fit. Anyone who now covers **less** than they did may start seeing work hold as an exception; anyone who covers **more** may be given something they have not done before. Both are worth a minute." | |

Gaps (`coverageGaps`, `qualification.ts:106-126`): for each covered stage, every county on file that no active department member covers, and every product nobody covers. The tab badge on Levels is this count.

**States.** With no levels: an empty card ◈ "No levels yet. A level is one coverage — the products, states and counties everyone on it can be given." and the action "＋ Create the first level" (toast "Level 1 added — it covers nothing until you say what"). *Edge:* every coverage write that lacks `assign` returns the refusal sentence, but `setCov`, `setCounty`, `rename` and `setNote` refusals are not toasted. The control simply does not change. The screen is behind `assign`, so this cannot happen today.

**Phone.** The county rows wrap: the state on one line and the pills on the full width below (`index.css:1332-1343`). The level pills wrap, and "＋ New level" goes onto its own row (`.fbar .sp`).

### 2.7 Assignment on the server (`ServerAssignment`)

| | |
| --- | --- |
| When | signed in against the backend with `assign.view` (`useAssignmentOnServer`) |
| Tabs | **Exceptions** `[total]` · **Capacity** only. The tab is local state: `?tab=` is ignored, the default is Exceptions, and a reload resets it |
| Data | `GET /api/assignment/exceptions`, `GET /api/assignment/capacity` (react-query, 10 s stale, no retry, keyed by account and tenant). Writes go through one queue and invalidate `assignment` and `orders` |

**Page head.** "Assignment", subtitle "Orders are placed by the rules as they arrive. {total} need a person.". Ghost **"Re-run"** (disabled while a write is pending) → `POST /api/assignment/replace`. Toast "Re-run — {placed} placed, {replaced} moved, {kept} kept" (or "Re-run finished"), or the server's error. It needs `assign.manage` on the server: a viewer with only `assign.view` sees the button and gets a refusal.

**Exceptions**
- Loading: the note "Loading exceptions." Error: a card ⚑ "The exceptions could not be read. Reload to try again." Empty: ✓ "No exceptions. Every stage found an owner inside the rules."
- Intro note: "{total} stage(s) could not be placed for {day}; {ready} can go out now. Grouped by why, so fixing the cause clears the group." (`ready` = stages without an owner that the rules could place right now.)
- One card per cause, in the backend's order: awaiting, no_candidate, all_blocked, coverage, unavailable, at_target, self_review. Title and advice come from the server (`backend/.../assignment/rules.py:65-94`):
  - "Waiting for a person to place it": "Automatic placement is off, so a lead places these by hand or switches it on."
  - "Nobody in the department": "Add a member to the department, or the stage cannot run at all."
  - "Every candidate is blocked by a rule": "Change the rule that excludes them, or place the stage by hand with a reason."
  - "Nobody covers that place or product": "Widen somebody's level, or add a person who already covers it."
  - "Nobody available": "Wait for the day to change, cover the stage, or place it by hand with a reason."
  - "Everyone at their daily target": "Raise a target, add someone to the department, or place it by hand with a reason."
  - "Would be self-review": "Self-review is blocked, so the work waits rather than being checked by its author."
- Columns: Order (number) · Stage (Search / Search QC / Typing / Typing QC / Ready to send) · Why (the server's detail, for example "Nobody belongs to Typing", "{rule} left nobody eligible for {stage}", "Nobody in {stage} is covered for this order (state and county coverage)", "Everyone eligible for {stage} is off on {YYYY-MM-DD}", "Everyone eligible for {stage} is at their daily target", "Everyone with room worked the paired stage", "Automatic placement is off for this stage, so a lead places it") · Assign to (a select labelled "Assign {number} {stage}").
- Select options (`suggestionsFor`, `domain/assignment/suggestions.ts`): available people whose department matches the stage (people with no department match every stage), most room first, then by name. Each reads "{name} · room {n}". Placeholder "— choose —", or "— nobody has room —" when there is no one.
- Picking a person → `POST /orders/{id}/stages/{stage}/assign {staff_member_id}`.
  - Hard block → toast "{Department membership | Self-review} blocks this, and no permission can override it; choose someone else."
  - Soft block (409 `assignment.soft_block`) → modal **"That placement needs a reason"**. The body is the server's detail (for example "{name} would be at {n+1} of {target}; {name} does not cover {ST}. Resend with these codes in confirm and a reason to place anyway."), a textarea "Why this person takes the stage", ghost "Pick someone else", and primary "Place anyway" (disabled until a reason is typed). It resends with `confirm` and `override_reason`. An empty reason on the server gives "Placing past a soft block needs a recorded reason."
  - Other refusals: "A closed order cannot be placed.", "That stage is finished, so it cannot be placed.", "A stage cannot be planned for a day that has passed.", "That person is not an active member of the staff.". Network failure: "The server could not be reached. Try again."
  - Success toast: "{number} {stage} placed".
- **Not shown** although the server sends it: the rule trace per stage, `received_at`, `due_at`, `checkpoint_at`, and the client.

**Capacity**: one card, "Per person — target against the load for {day}". One bar row per person: name, plus the chip "Unavailable" when not available; the bar is load against max(target, 1), red when room ≤ 0; the right side reads "{load} / {target} · room {room}". Empty: "Nobody is on the assignment roster yet." A footer note lists "{name}: {departments | no department}" for everyone, joined with " · ". Loading: "Loading workloads." Error: "The workloads could not be read. Reload to try again."

**Not wired on the server:** the Live board, Rules (`/api/assignment/rules`, settings, reorder) and Levels (`/api/assignment/levels`, move). All have backend endpoints (`backend/.../assignment/router.py`) but no web screen. Unassign and reassign have API helpers but no control on this page.

### 2.8 Order intake `/intake`

| | |
| --- | --- |
| Route | `/intake`, no params |
| Who | `all` (Lead, Company admin; on the server, `orders.view`) |
| Entry | Sidebar › Production › "Order intake" (✉) |
| Data | seed only: `MAILBOX(now())` (`data/intake.ts:5-46`), three messages timed 1.5, 2.2 and 4 hours before now. There is no server version (email intake is not built: `docs/STATUS.md:18`) |

**Job:** turn each email into an order without retyping it, and catch duplicates and messages about existing orders before they become work.

**Layout**
1. Page head "Order intake", subtitle "Mail arriving at orders@{tenant name, lower-case letters only}.titlecrm.com" (for example `orders@keystoneabstract.titlecrm.com`). Actions: ghost "Mailbox settings" (→ `/integ`, which needs `config`) and primary "＋ Manual order" (→ `/orders/new`).
2. Blue banner (✉): "Nothing is created automatically". "We read the message and its attachments and fill the order for you. A person confirms before it becomes work." Small line: "An address misread from an email is the failure this step exists to prevent."
3. One card per message, in mailbox order (not sorted by time):
   - Header: the subject (lead size); "{sender} · {date} {time} ET"; a state chip on the right: **Ready** (green) / **Duplicate** (dark) / **Matches an order** (amber).
   - Duplicate strip (red tint): "⚠ {dupe sentence}", for example "Already imported 2 minutes earlier as order CSSSC-638312 — this is the forwarded copy."
   - Attachment chips "📎 {file name (size)}".
   - "Read from the message": key/value rows (Order no, Property, County, Product, Instruction).
   - Actions, by state:
     - Ready → primary **"Review & create order"** → `/orders/new?mail={Order no}`
     - Matches an order → ghost **"Attach to {order}"** → opens `/orders/{order}` (nothing is attached)
     - Duplicate → ghost **"Keep as duplicate"** → toast "Kept as a duplicate — no order created"
     - always: ghost **"Dismiss"** → toast "Dismissed — it stays in the mailbox, not in the queue"

**States.** Empty: a card ✓ "Nothing waiting. New mail to {address} appears here." with the action "Manual order". There is no loading or error state. Keep and Dismiss change nothing: the card stays after the toast (no store).

**Hand-off to `/orders/new?mail=`** (`features/production/orders/newOrder.ts:24-27`, `fromMail.ts:25-54`)

| Mail field | Draft field | Rule |
| --- | --- | --- |
| Order no | client file number (`ref`) | as is. It is also the key used to find the mail again |
| Property | address | as is (the server needs "street, city"; otherwise "Write the address as street, city, so the server can file both.") |
| Instruction | instructions | as is |
| County "Kanawha, WV" | county + state | split at the last comma when the part after it is a US state code; otherwise the whole text becomes the county |
| Product | product | matched against a product id or name, ignoring case. "Update" matches; "Full Search" matches nothing, so the default (PRLP) stays |
| Sender "Name · CSS" | client | the part after "·", used only if it equals a client's code or name |

Everything else keeps the blank-order defaults (state PA, first active client, PRLP, effective date today, Standard tier). An unknown `mail` value gives a blank form. The new-order page then shows the due date, the price build-up (`pricing` only) and "who would pick up each stage" (`previewAssign`). On submit, `addOrder` places the stages, and anything unplaced joins Assignment › Exceptions.

**Phone.** The page-head actions wrap below the title. Cards are full width. The attachment chips wrap. The key/values stack.

### 2.9 Commitment report `/commitment`

| | |
| --- | --- |
| Route | `/commitment?order={order id}` (optional). The param only seeds the initial selection: changing the select does not update the URL, and an id the viewer may not open quietly falls back to their first order |
| Who | everyone. The order list is `ordersFor(me)` (every order with `all`, otherwise the ones they hold a stage on) |
| Entry | Sidebar › Production › "Commitment report" (✎). An order's page › "Open report" (`OrderDetailPage.tsx:326`) |
| Data | seed or server orders through `useOrders()`. Vesting and legal description are seed-only edits |

**Job:** assemble and check the commitment the client receives from the order's findings.

**Layout.** Page head "Commitment report", subtitle "The commitment a client receives, built from the completed order’s own fields." Tabs: **Capture · Preview · Documents** (local state, not in the URL).

**No orders:** only a page head. The subtitle is "There are no orders to build a commitment from." with `all`, or "You are not on any order, so there is none to build a commitment from." without it.

**Capture**: card "Which order"
| Field | Content | Rule |
| --- | --- | --- |
| Order (select, mono) | options "{id} — {product} — {property}" | without `all`, the hint "The {n} order(s) you are on. Your account cannot see the rest." |
| Product | read-only "{code} — {name}" | |
| Vesting (wide) | placeholder "not captured — who holds title" | editable by `all`, or by whoever holds the stage the order is on now. Otherwise disabled, and the hint shows the refusal |
| Legal description (wide textarea) | placeholder "not captured — lot, block, plan and recording reference" | same rule |

Each keystroke writes through `setOrderField(me, id, 'vs' | 'ld', value)` and logs an order event "Vesting edited" / "Legal description edited". A refusal is toasted. Refusal texts (`orderWrites.ts:39-55`):
- server order: "This order is on the server, which does not hold vesting or the legal description yet, so they are not captured here."
- not yours: "{id} is not assigned to you, so it is not yours to change. Someone who sees every order (the “all” capability) can."
- sent: "{id} has been sent, so editing what the search found is closed to the people who worked it; someone who sees every order (the “all” capability) still can."
- another stage: "{id} is on {Stage}, which is {name}’s | which nobody holds yet, so editing what the search found is for whoever holds that stage while the order is there. You can again when it reaches a stage you hold; someone who sees every order (the “all” capability) can at any time."

**Preview**: card titled "{product} — {id}" with a client chip. Key/values: Order number (mono) · Client · Product · Property · County ("{county name}, {ST}" or "{ST}") · Received "{date time} ET" · Due "{date time} ET" · Fee (only with `pricing`; "not priced" on an unpriced server order) · Vesting (or "—") · Legal description (or "—"). There is no print, export or send action.

**Documents**: card "Documents in the package". One row each: ✓ / ·, the name, "Ready to send" / "Waiting on an earlier stage", chip "Ready" / "Pending".

| Document | Ready when (`CommitmentReportPage.tsx:51-58`) |
| --- | --- |
| Search package | always |
| Vesting deed | always |
| Open mortgages | always |
| Judgment and lien report | Search QC has someone assigned |
| Tax status | Typing has someone assigned |
| Cover letter | server: standing `done`; seed: the order is done (sent) |

(These are placeholders keyed to assignment, not to finished work or uploaded documents.)

**Phone.** The fields go to one column. The tabs wrap. The key/values stack.

---

## 3. Redesign notes

### 3.1 Observations (friction seen in the code, not decisions)

1. **Blocks and Prefers custom rules do nothing on seed data.** The editor offers them, the list shows them and the dry run includes them, but `narrowPool` applies only Routes rules (`narrow.ts:116`) and always ranks by load (`narrow.ts:160`). A designer should not build UI that implies these work offline until the engine applies them. They do work on the server (where web "Routes" is called "cover").
2. **"Applies to new orders only" is not what happens on seed data.** Any rule, level, staff or leave change recomputes the whole board (`engine.ts:256-263`), so today's placements move with it. The "If a rule changes" setting is saved but never consulted. The engine-settings banner admits this only for trigger and commit.
3. **The Levels copy "moves them all tonight"** suggests a batch, but the change takes effect immediately.
4. **No urgency on the exception list.** The rows carry no due or checkpoint, and nothing sorts by them. The server sends `due_at` and `checkpoint_at`, but they are not shown.
5. **The server screen loses most of the page:** no Live, Rules or Levels; the tab is not in the URL; the trace the server returns is dropped; the client is not shown; the Re-run button shows for viewers who cannot use it.
6. **A person's page "open level" lands on Live**, not on `?tab=Levels`.
7. **Intake actions are toasts.** Keep and Dismiss do not change the list. "Attach to" only opens the order. "Mailbox settings" opens a screen a Lead cannot enter (`config`).
8. **The commitment report's `?order=` is read once.** Changing the select or tab does not update the URL, so it cannot be shared or reloaded. A foreign id fails silently. There is no output action (print, PDF, send).
9. **The colour words in the copy** ("Purple is what they already had, green is what this batch added. Red means at target.") tie the text to the token colours (brand2, ok, bad). New tokens must keep the meaning or change the sentence.
10. **The Capacity availability table** is the only table here that does not stack at phone width; it scrolls inside its card.
11. The Live banner's "Between 10 and 15 an hour" is a fixed string, not computed.
12. **A hand assignment from Exceptions ignores coverage and availability** (it only labels the people). The server makes both soft blocks that need a written reason. A unified design should expect a reason step.

### 3.2 What a redesign must preserve

**Product rules**
- **Explain, don't hide.** Every exception names its cause, the stages it affects and the fix. Every refusal shows its full sentence (the quoted texts above are the copy). The trace, rule by rule with "N left", is the answer to "why this person?"
- **Group exceptions by cause.** "Fixing the cause clears the whole group" is the core interaction. Keep per-group counts, the remedy, the 5-row limit with "show more", and the Doc Req caveat.
- **Self-review is absolute.** No control, confirm or capability may place someone on a QC whose work stage they hold, or the reverse. It is checked at the write (`setAssignee`, and the server's hard block), not only in the UI.
- **Department membership is absolute.** Hand placement offers only department members (server: a hard block).
- **The daily target is soft for a person.** Going over needs an explicit confirm naming the person's load and target (seed) or a recorded reason (server). The engine itself never goes past the target while r3 is on.
- **The locks:** Department membership, Self-review and Fill the emptiest first cannot be turned off. No built-in rule can be removed. A locked rule keeps its kind.
- **Rule validation:** a name is required and unique; Routes and Prefers need at least one person; Routes and Blocks need a condition. Keep the live "Matches N of today's orders" and "nobody ticked" warnings in the editor.
- **Dry run never writes.** It compares against the live placement ("the same as now", "+N against now").
- **A level cannot be deleted while people are on it** (seed and server). The reason is that removing it would silently widen what they can be given.
- **A person with no level is unrestricted.** The UI must say so ("they are unrestricted until you put them on one").
- **Coverage gaps are shown before work holds:** the Levels badge and the gap lists by county and by product.
- **Levels govern Search and Search QC only.**
- **Intake never creates an order by itself.** A person reviews the draft on `/orders/new`. A duplicate and a message about an existing order must look different from a new order.
- **Commitment findings are editable only by `all` or the current stage holder,** and the disabled field shows why. A fee appears only with `pricing` (CI's `check:pricing` fails on any `$` shown to a Lead).
- **Every time carries its zone:** arrival hours "{H}:00 ET"; received and due "… ET". Staff-side days (server `day`, `plan_day`) are India dates. Show the zone at least once in each table or axis heading.

**Data and state**
- One source of counts: the exception count on the page head, the tab badge, the Live KPI, the Exceptions banner and the dashboard KPI all come from `openExceptions()` / `pipelineToday()`, and all fall together when a stage is placed by hand.
- Load = carried work + stages held today (`dayLoadOf`), for both the engine's and hand placements. Room = max(0, target − load).
- The capacity thresholds are 75% (amber) and 90% (red) (`domain/orders/metrics.ts:46-47`).
- The tab is in the URL on seed data (`?tab=`), with replace-history semantics.
- Server versus seed: a server account sees only server data on this page. Nothing seed-side is mixed in. Loading, error and empty states exist for each server tab.

**Accessibility and layout**
- WCAG 2.2 AA. No page-level sideways scroll at phone width. The current answer: tables stack into labelled 2-column cards at ≤560px, and the hour and capacity charts scroll inside their cards.
- Every manual-assign select has its own label ("Assign {order} {stage} manually"). The hour bars are toggle buttons with `aria-pressed` and a spoken label. "Show more" has `aria-expanded`.
- The production seat comes first: the exception list must stay dense and readable for a full shift.

### 3.3 Unresolved gaps for the owner or the build

- Open decision 7 (`docs/open-decisions.md`): does a Prefers rule rank before load or only break ties, and does a target of 0 mean "never auto-place" or "place last"? The seed and the server differ today.
- Open decision 2: the SLA clock zone (Eastern, or each client's own). The seed uses wall-clock hours and ignores business hours. The server honours the clock mode and holidays.
- Not built on the server: the Live board, Rules and Levels screens, email intake, the commitment report (`docs/business-logic-review.md` §2, "Not built: … commitment report"), and vesting and legal description on server orders.
- The "Hold for review" commit mode and the hourly or manual triggers have no screen behaviour on either side, apart from the server's `auto_place` switch, which produces the "Waiting for a person to place it" group.
