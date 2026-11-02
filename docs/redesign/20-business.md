# 20 · Business: Leads, Invoicing, Client detail

Scope: `/leads`, `/leads/new`, `/leads/$leadId`, `/billing`, `/clients/$clientCode`.
Read from the code on 2026-10-30 (commit `4c5ab03`). Paths are relative to the repo root; `W/` = `web/src/`,
`B/` = `backend/src/titlecrm/modules/`.

Every screen here exists twice:

- **Seed**: bundled data (`W/data/business.ts`, `W/data/catalog.ts`), stores in the browser, today's demo.
- **Server**: the Python backend. A screen switches to its server version when the signed-in account is a
  server account (`ServerScreen`, `W/shared/ui/ServerScreen.tsx`; choice in `W/domain/auth/screenChoice.ts`).
  The client detail page is the exception: one screen, reading server clients when the Clients book answers.

A redesign has to design **both** variants (or one design that fits both data shapes). Where they differ,
the server is the target; the backend is authoritative for rules.

---

## 1. Section overview

### 1.1 Purpose

| Screen | Job |
| --- | --- |
| Leads | The sales pipeline: firms the company is trying to win. The point of the screen is spotting leads that have gone quiet. |
| Add a lead | Record a firm, one person to reach and a first note (the note starts the follow-up clock). |
| Lead detail | Work one lead: log what happened, keep contacts, flag for follow-up, and close it as Won (becomes a client) or Lost. |
| Invoicing | Bill clients for delivered orders, see what is invoiced, paid, outstanding and overdue, record payments. |
| Client detail | One client: lifetime figures, details, turnaround promised, invoices (seed), order-number prefixes, rate cards (server). |

### 1.2 Roles and capabilities

Capabilities (`W/data/org.ts:43-53`):

| Key | Label shown in the role editor | Used in this section |
| --- | --- | --- |
| `own` | See orders assigned to them | no |
| `all` | See every order | only to pick the "Back to where you were" target on the refusal page (`/dash` with `all`, else `/mywork`, `W/shared/ui/RequireCap.tsx:15`) |
| `assign` | Assign work | no |
| `pricing` | See pricing and invoices | **gates every screen in this section** and every money figure |
| `qc` | Enter QC ratings | no |
| `config` | Edit SLA, workflow, rules and link types | no |
| `people` | Manage staff, roles and departments | no |
| `export` | Export company data | **not checked** by the leads or invoice CSV exports (observation) |
| `override` | Override a blocking rule (`never: true`, no role may hold it) | no |

Seed roles (`W/data/org.ts:57-72`): Staff (`own, qc`), Lead (`own, all, assign, qc`), Company admin (all
except `override`). **Only Company admin holds `pricing` in the seed**, so only admins see the Business group.

Route needs (`NAVPERM`, `W/data/org.ts:91-113`): `leads → pricing`, `billing → pricing`. `/clients/$clientCode`
has no nav item; it is guarded by `CLIENT_CAPABILITY = 'pricing'` (`W/domain/company/clients.ts:6`).

Server accounts: the web derives its keys from the server's (`web/CLAUDE.md`, "A signed-in server user");
`pricing` is **never derived**, it must be granted as `pricing` itself. Server keys used here:

| Server key | Needed for |
| --- | --- |
| `leads.view` | read leads, follow-up count, lead settings (`B/leads/queries.py:29,51,83,88`) |
| `leads.manage` | every lead write, import (`B/leads/service.py:116-340`) |
| `clients.manage` | winning a lead (creates a client), editing clients (`B/leads/service.py:253`) |
| `pricing` | setting or seeing a lead's expected value; every invoice endpoint (`B/leads/loading.py:103,112`, `B/invoices/queries.py`) |
| `invoices.view` | read invoices, unbilled orders, matrix, CSV |
| `invoices.manage` | draft, issue, void, credit note (`B/invoices/service.py:62,118,162,224`) |
| `payments.record` | record a payment (`B/invoices/service.py:194`) |
| `clients.view`, `rates.view`, `rates.manage` | client page data, Rates tab (`B/clients/queries.py:86,99`, `B/clients/service.py:105-146`) |

The role chip is "Company admin" with `people`, "Lead" with `all`, otherwise "Staff".

### 1.3 Pricing invariant (must survive the redesign)

- Every money element is behind `can('pricing')` (`web/CLAUDE.md` invariant 6, "Pricing is behind
  `can('pricing')` on every money element"). In this section that means the whole route (via `RequireCap`)
  **and** a second check on deal/expected-value fields (`NewLeadPage.tsx:214`, `LeadForm.tsx:55`,
  `LeadDetailPage.tsx:270`, `ClientDetailPage.tsx:177`, `ClientForm.tsx:115`, server `book.caps.priced`).
- The backend strips money for accounts without `pricing` (lead `expected_value` → `null`,
  `B/leads/loading.py:112`) and refuses invoice reads without it.
- `npm run check:pricing` (`web/scripts/pricing.mjs`) signs in as a Lead (`ashok.s@keystoneabstract.com`),
  visits 20 routes and every `role="tab"` on each, searches the palette for "MGR", and fails on any line in
  `<main>` matching `/\$\s?\d/`. Then as admin it removes `pricing` from the Company admin role and walks every
  `/company` tab failing on `$` or `₹`, and requires the Payroll tab to say `“pricing” capability`. The
  Business routes are not in the list because the Lead is stopped at the refusal page; **the refusal page,
  alerts, sidebar badges and palette results must therefore never show money.**
- Money format: seed numbers via `money()` (`W/shared/lib/format.ts:88-93`): `$` + en-US grouping + 2
  decimals, true minus `−` for negatives, never wraps. Server amounts stay decimal strings and are shown by
  `usd()` (`W/domain/clients/clients.map.ts`, last function) and added in whole cents (`sumMoney()`,
  `W/domain/invoices/invoices.map.ts:16`).

### 1.4 Domain model

**Lead** (seed `Lead`, `W/data/types.ts:314-325`; server `LeadOut`/`LeadDetail`, `B/leads/schemas.py:163-185`)

| Seed field | Server field | Meaning |
| --- | --- | --- |
| `id` (`l1`…) | `id` (uuid) | identity |
| `co` | `company_name` (1–120 chars) | firm name |
| `loc` (free text, `—` when blank) | `location_note` (≤120, nullable) | "City, state" |
| `st` (`new/contacted/interested/notnow/won/lost`) | `status` (`new/contacted/interested/not_now/won/lost`) | pipeline stage |
| `own` (staff id) | `owner_id` (account id, nullable = "nobody yet") | who chases it |
| `flag` | `flagged` | marked by hand for follow-up |
| `deal` (USD number) | `expected_value` (decimal string, pricing only) | "Deal value" vs "Expected value (USD) — A year of work" |
| — | `next_follow_up_on` (ISO day) | optional follow-up date (server only) |
| — | `lost_reason`, `won_at`, `client_id` | close-out facts (server only) |
| `client` (client name once converted) | `client_id` | the client it became |
| `contacts[]` `{n, role, e, p, main}` | `contacts[]` `{id, full_name, role, email, phone, is_main}` | 1–20 contacts, one main |
| `notes[]` `{w/who, at, t}` | `activities[]` `{id, kind, summary, occurred_at, created_by_id}` | history; server kinds `note, call, email, meeting` |
| — | `notes` (≤2000, free text) | a single notes field (server only, shown read-only) |
| derived `lastTouch`, `leadAge`, `staleness` | `last_activity_at`, `days_idle`, `staleness`, `needs_follow_up` | computed (server computes them) |

**Invoice (seed)** (`W/data/types.ts:285-297`): `id` (`INV-2026-0401`), `cl` (client name), `code`, `m`
(`Aug 2026`), `mi` (month index), `amt`, `paid`, `orders` (count, not a list), `issued` (Date), `st`
(derived), `sent?`. One invoice = one client-month amount; there are **no line items** in the seed.

**Invoice (server)** (`W/domain/invoices/invoices.api.ts`, `B/invoices/schemas.py`): `id`, `number`
(`INV-2026-0001`, null while draft), `client_id/code/name`, `period_month` (`2026-07`, null for
per-order clients), `month` (period or issue month), `issued_on`, `due_on`, `status`, `line_count`,
`subtotal`, `total`, `paid`, `credited`, `outstanding`, `voided_at`; detail adds `void_note`,
`client_snapshot`, `lines[]` `{order_id, description, quantity, unit_amount, amount}`, `payments[]`
`{received_on, amount, method (ach/wire/check/card/other), reference}`, `credit_notes[]`
`{number CN-0001, issued_on, amount, reason_note}`.

**Unbilled order (server)**: `order_id, number, client_*, invoices_every_order, client_file_number,
delivered_at, month (client zone), fee`.

**Client** (seed `Client`, `W/data/types.ts:165-181`; server `ClientOut`, `B/clients/schemas.py:94-107`)

| Seed | Server | Note |
| --- | --- | --- |
| `n` name (fixed once created; the URL key) | `name` | the route param `$clientCode` is actually the **name** |
| `dn` code (2–6, seed) | `code` (2–8, `^[A-Z0-9]{2,8}$`) | "Code on orders" |
| `orders, inv, total, paid` | — (undefined on server, shown as `—`) | lifetime figures |
| `e`, `p` | — | billing email, phone (seed only) |
| `terms` (`Net 15/30/45`, `Per order`, `Prepaid`) | `invoices_every_order`, `payment_terms_days` (0–365) | the web shows only "Net 30" or "Per order" for server clients (`clients.map.ts` `clientFrom`) |
| `active` | `active` | inactive = no new orders |
| `deal` | — | deal value from the won lead (seed only) |
| `priorityDivisor`, `rushDivisor`, `rushMinimumHours` | same, nullable | turnaround tier terms |
| — | `timezone` (7 US zones) | deadlines and invoice dates follow it |

**Rate card (server only)**: `client_id|null` (null = every client), `product_id|null` (null = any product),
`effective_from`, `amount`, `priority_surcharge` (default 4.00), `rush_surcharge` (default 9.00)
(`B/clients/service.py:22-23`).

**Product catalog (seed)** (`W/data/catalog.ts:10-21`): `{id, n, fee (USD per order), h (turnaround hours)}`:
COS $21/24h, TOS $29/24h, Update $18/24h, PRLP $29/24h, LIEN $23/24h, 10Y $24/24h, 20Y $30/24h,
30Y $34/48h, 40Y $40/48h, FS+ $48/48h. The fee prices seed orders (`W/domain/orders/orders.ts:231`,
`NewOrderPage.tsx:63`); seed invoicing does not use it (it uses the client's average per-order rate, 3.2.4).
On the server, products and prices come from rate cards; an order freezes its price (decision M5).

Seed clients (`W/data/catalog.ts:237-298`): MGR (1,436 orders, $99,613.58 / $73,382.59 paid, Net 30),
CSS, NJ, Morris James (code MJ, Net 15), NTC (Per order, no email). Seed invoices: 30, one per client per
month Mar–Aug 2026 (`W/data/business.ts:7-368`). Seed leads: 6 (`W/data/business.ts:372-545`). Seed "now"
is fixed at 3 Aug 2026 17:30 (`W/shared/lib/clock.ts:1`).

#### Lead stages

Labels and chip tones (`W/data/budget.ts:36-43`, `W/domain/leads/leads.map.ts:4-11`): New (neutral),
Contacted (brand), Interested (amber), Not now (neutral), Won (green), Lost (red).

Seed: any status can be chosen from the Status select, including Won and Lost; choosing Won or Lost clears
the flag (`LeadDetailPage.tsx:62-65`).

Server (authoritative):

```mermaid
stateDiagram-v2
    [*] --> new: add or import, in any open status
    [*] --> contacted
    [*] --> interested
    [*] --> not_now
    new --> contacted: any activity logged (automatic)
    new --> interested: change (API only, no UI)
    contacted --> interested: change (API only)
    interested --> not_now: change (API only)
    not_now --> contacted: change (API only)
    new --> won: Win (creates client, needs clients.manage)
    contacted --> won
    interested --> won
    not_now --> won
    new --> lost: Lose (reason required)
    contacted --> lost
    interested --> lost
    not_now --> lost
    lost --> new: change status, API only, clears lost_reason
    won --> [*]: closed, cannot change or lose
```

Rules: `B/leads/service.py:125-147` (change; won is refused, lost→open clears the reason, won/lost clear
the flag), `:150-160` (activity moves new→contacted), `:251-281` (win: refused if won or lost; links the
client; adds activity "Won. Client {code} created."), `:284-295` (lose: refused if won; adds activity
"Lost: {reason}").

#### Follow-up and staleness

| Rule | Seed | Server |
| --- | --- | --- |
| Days idle | whole days since the newest note (`leads.ts:56-59`, `daysSince` floors, min 0) | whole days since newest activity, or creation (`B/leads/rules.py:31-32`) |
| Amber ("warn") | ≥ 14 days (`STALE_WARN`, `W/data/business.ts:547`) | ≥ `stale_warn_days` (default 14, company setting 1–365) |
| Red ("bad") | ≥ 30 days (`STALE_BAD`) | ≥ `stale_bad_days` (default 30, 2–730, must exceed amber) |
| Never stale | Won, Lost, Not now (`leads.ts:61-70`) | same (`RESTING`, `B/leads/rules.py:7`) |
| Needs follow-up | not Won/Lost **and** (flagged **or** stale) (`leads.ts:72`) | not Won/Lost **and** (flagged **or** follow-up date ≤ today **or** stale) (`B/leads/rules.py:45-50`) |
| "Today" | seed clock | staff zone date (`B/leads/loading.py:82-83`) |

There is no screen to change the server thresholds (`POST /leads/settings/change` exists, no UI).

#### Invoice statuses

Seed (derived on read, `W/domain/invoices/invoices.ts:96-121`): label/tone Open (brand), Part paid (amber),
Overdue (red), Paid (green) (`ISTATUS`, `W/data/business.ts:370`). Plus a separate "Not sent" chip.

```mermaid
stateDiagram-v2
    [*] --> open: Issue invoice (seed form)
    open --> part: payment, balance > 0, not past due
    open --> overdue: today > issued + Net N days (end of day)
    part --> overdue: past due
    open --> paid: balance <= 0
    part --> paid
    overdue --> paid
    note right of open: "Not sent" chip until Send is used (seed invoices count as sent on issue)
```

Server (`B/invoices/rules.py:185-194`, labels `W/domain/invoices/invoices.map.ts:22-30`): Draft (neutral),
Open = `issued` (brand), Part paid (amber), Overdue (red), Paid (green), Credited (green), Void (neutral).

```mermaid
stateDiagram-v2
    [*] --> draft: Create draft (month, or one order)
    draft --> void: Void draft, reason required, orders unbilled again
    draft --> issued: Issue (number, date, due date, client snapshot)
    issued --> partly_paid: payment, outstanding > 0, not past due
    issued --> overdue: today (client zone) > due_on and outstanding > 0
    partly_paid --> overdue
    issued --> paid: outstanding <= 0 and paid > 0
    partly_paid --> paid
    overdue --> paid
    issued --> credited: outstanding <= 0 by credit notes only (paid = 0)
    overdue --> credited
    void --> [*]
    paid --> [*]
    credited --> [*]
```

`outstanding = total − paid − credited` (`B/invoices/rules.py:64-65`). `due_on = issued_on + payment_terms_days`
(`:68-69`, default 30). Status is computed, never stored.

---

## 2. Shared states and patterns (apply to every screen below)

| State | What shows | Source |
| --- | --- | --- |
| No `pricing` | PageHead "You do not have access to this", sub "Signed in as {name} — {role}.", card ⊘ "This screen needs the “pricing” capability. Ask a company admin to change your role if you should be able to see it.", button "Back to where you were" | `W/shared/ui/RequireCap.tsx` |
| Server account, missing server key | PageHead `{title}`, card ⊘ "{title} needs “leads.view” on your account, and the server has not given it. Ask a company admin to change your role if you should be able to see it." (plural "and … them" for several) | `ServerScreen.tsx:30-38` |
| Server account, book not yet loaded | PageHead `{title}`, note "Loading {title lowercased} from the server." (e.g. "Loading leads from the server.", "Loading invoicing from the server.") | `ServerScreen.tsx:22-28` |
| Record not found | PageHead (back link) "That {lead/client} is not here", sub "It may have been removed, or the link may be out of date.", card "Nothing matches that reference." + "Back to {leads/clients}" | `W/shared/ui/NotFoundRecord.tsx` |
| Seed capability refusal | "{Doing} needs the “pricing” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability." (server account variant: "…and the server has not given it to your account. …") | `W/domain/auth/permissions.ts:46-50` |
| Server capability refusal | "{Doing} needs the “{key}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability." | `leadBook.ts:36-37`, `invoiceBook.ts:30-31`, `clientBook.ts:94-95` |
| Server slice unread | "{Doing} is off. The leads/invoices could not be read from the server, so changes here are off. Reload to try again." | `leadBook.ts:42`, `invoiceBook.ts:38` |
| Server network failure | "The server could not be reached. Try again." | `useLeadsServer.ts:87`, `useInvoicesServer.ts:102` |
| Writes pending | every write button of the group disabled while one runs (one queue per group) | `createWriteQueue()` |
| Seed form | react-hook-form: field errors under the field once left; domain refusal in `FormAlert` inside the form, never a toast; leaving a dirty form asks first; page forms show `SaveState` ("Unsaved changes" → "Saved {time} ET") | `web/CLAUDE.md` §7 |
| Server forms | plain state; one red Banner (`role="alert"`) at the top with the first problem; no unsaved-changes guard | `Server*.tsx` |
| Dialogs | `openModal({title, body, footer})`; opening another replaces the current one | `UiProvider` |
| Tables | `DataTable`: search box, pill filters with counts (urgent pills highlighted), sortable columns, empty text; scrolls sideways **inside its own box** with a minimum width | `W/shared/ui/DataTable.tsx:251-252` |

Phone width (all screens): below 1080 px the two-column `.two` layout stacks (aside goes under the main
column, `W/styles/design.css:614-616`); below 820 px the sidebar becomes a drawer and the page gutter is
16 px; below 560 px KPI tiles are two per row and the page header stacks (title above, actions wrapping to
full width, `design.css:641-645`). Wide tables and matrices keep their `min` width and scroll inside their
card (`.tsc { overflow-x: auto }`); the page itself never scrolls sideways.

---

## 3. Screens

### 3.1 Leads list — `/leads`

**Route & access.** `screen('/leads')` (`W/app/router.tsx:90`). `RequireCap pricing` → `ServerScreen`
needs `leads.view` (`LeadsPage.tsx:180-187`). Entry points: sidebar Business › Leads (glyph ◎) with a
warning badge = follow-up count (`W/app/badges.ts:9`, `Sidebar.tsx:36`); notifications alert
"{n} lead(s) need following up — Flagged, or gone quiet on their own" → `/leads` (`W/domain/alerts/alerts.ts:60-69`);
back link from Add a lead and lead detail.

**Job.** See every lead, find the ones that need chasing, open one.

#### Seed variant (`W/features/business/leads/LeadsPage.tsx`)

Layout top to bottom:
1. PageHead "Leads", sub "Firms you are trying to win. A lead that has gone quiet is the point of this
   screen." Actions: ghost "Import", primary "＋ Add lead".
2. Amber banner (only when follow-up count > 0), icon ◷: title "{n} lead(s) need(s) following up"; body
   "{flagged} flagged by hand, and {quiet} that has/have simply gone quiet — no contact in over 14 days.";
   sub "There are no due dates to keep up to date. A lead goes amber on its own once it has been left long
   enough."; button "Show them" (sets the pill to Needs follow-up).
3. DataTable (min width 960, search "Search company or contact").
4. Note: "Amber after 14 days without contact, red after 30. Won, lost and “not now” leads are left alone."

Pills: All · Needs follow-up (urgent) · Open · New · Contacted · Interested · Not now · Won · Lost, each with
a count.

| Column | Value | Sub-line / format |
| --- | --- | --- |
| Company (210) | **company** (sort by name) | "{n} contact(s) · {n} note(s)" |
| Main contact (210) | main contact's name, else first contact, else `—` | their email |
| Location (130) | `loc` grey small | — |
| Status (130) | chip with stage label/tone | — |
| Last contact (150) | `fmtDate(lastTouch)` mono (company date format, no zone), sorts by time | "{n} day(s) ago", amber at ≥14, red at ≥30 |
| Follow up (110) | red chip "Flagged" if flagged, else red chip "Gone quiet" if stale, else `—` | — |

Counts (`LeadsPage.tsx:35-38`): `fu = followUpCount(leads)`; `flagged` = flagged and not won/lost; `quiet` =
stale and not flagged; `open` = not won/lost. Row click (or Enter) opens `/leads/{id}`; accessible label
"Open the {company} lead". Search matches company, location, every contact's name and email.

Actions:

| Control | Effect | Copy |
| --- | --- | --- |
| Import | opens the "not available" dialog (`W/shared/hooks/useNotBuilt.tsx`) | title "Importing a CSV is not available yet"; "It needs **a file picker and a column mapper — the same one Bulk import uses**, which is not connected yet."; grey "CSV carries the same fields and is working now — every value on this screen. Everything around this action is real; what is missing is the part that has to reach outside the workspace."; buttons "Close", "Export CSV instead" |
| Export CSV instead | downloads `leads-YYYY-MM-DD.csv` (seed date), toast "{file} — {n} rows" | columns Company, Location, Status, Owner, Main contact, Email, Last contact, Days, Follow up ("Flagged" / "Gone quiet" / blank) (`LeadsPage.tsx:40-57`) |
| ＋ Add lead | navigate `/leads/new` | — |
| Show them | pill → Needs follow-up | — |

Empty: "No leads match this filter."

#### Server variant (`W/features/business/leads/ServerLeads.tsx`)

Same header copy. Differences:

- Import and ＋ Add lead are **disabled** with the refusal as tooltip when `leadRefusal(book, 'Adding or
  importing leads')` refuses (no `leads.manage`, or leads unread) (`ServerLeads.tsx:26,64-87`).
- Red banner when leads unread: "The leads could not be read from the server" / "Reload to try again.
  Changes are off until they load."
- Follow-up banner body: "{flagged} flagged by hand, and {quiet} that has/have gone quiet or reached a
  follow-up date." Counts from `countsOf()` (`leads.map.ts:91-100`): `follow` = server `needs_follow_up`;
  `quiet` = open, staleness not ok, not flagged. (Observation: a lead due only by date is in `follow` but in
  neither `flagged` nor `quiet`, so the two numbers can sum to less than the title.)
- Company sub-line: "owned by {name}" (`ownerName()`: "nobody yet", your own name, the staff name with that
  account id, else "a teammate").
- Location `—` when null.
- Last contact column: `idleText(days_idle)` = "today" or "{n} day(s) ago", sorts by days idle, tone from
  server `staleness`; **sub-line is the expected value** in USD when the account holds `pricing`.
- Follow up column: "Flagged" chip, else "Follow up" chip when `needs_follow_up`, else `—`.
- Footer note: "Amber after {warn} days without contact, red after {bad}. A lead also needs following up when
  its follow-up date arrives. Won, lost and “not now” leads are left alone." (thresholds from
  `/leads/settings`; the first sentence is dropped when settings are unread).
- No CSV export on the server list.
- Order: newest created first (`B/leads/queries.py:37`). The sidebar badge and alerts use the server count
  `/leads/follow-ups/count` while it answers (`leads.ts:74-77`).

Import dialog (server only, `ServerLeadImport.tsx`), title "Import leads":
- Note: "Paste the whole file, header line included. Columns: company_name and note (required),
  location_note, status, owner_email, expected_value, next_follow_up_on, contact_name, contact_email,
  contact_phone, contact_role. Nothing is added until the check is clean."
- Textarea "Rows" (editing it clears the last report).
- Buttons: "Cancel", ghost "Check the file" (dry run), primary "Add them" (enabled only after a clean dry
  run with ≥1 row, `mayCommitImport`, `leads.map.ts:111`).
- Empty paste: "Paste the file’s rows first."
- Report banner (green ✓ clean / red ⚑ problems): "{valid} rows are ready to add." or "{valid} of {rows}
  rows are ready. {n} need fixing before anything is added."; up to 12 lines "Row {n} ({company}): {errors
  joined by ; }" (rows numbered from 2, the header is row 1).
- After commit: dialog closes, toast "{n} lead(s) added."
- Server refusals (`B/leads/service.py:320-408`): "The first row must name the columns, including
  {missing}."; "The file is not valid CSV."; "Import at most 1000 rows at a time."; row errors
  "company_name: a lead with that name already exists", "company_name: repeated earlier in this file",
  "owner_email: no active account has that email", "expected_value: needs the pricing permission", plus field
  validation messages; committing with problems: "Some rows have problems; run a dry run, fix them and
  import again." File limit 250,000 characters.
- Fallback faults: "The server could not check the file." / "The server could not add them."

**Phone width.** Header actions wrap under the title below 560 px; the banner's "Show them" stays at the
right of the banner; the table (min 960 px) scrolls inside its frame.

---

### 3.2 Add a lead — `/leads/new`

**Route & access.** `W/app/router.tsx:91`; `RequireCap pricing` → `ServerScreen` "New lead", needs
`leads.view`. Entry: "＋ Add lead" on the list.

**Job.** Create a lead with a company, someone to reach and a first note, without duplicating a client or
an existing lead.

#### Seed variant (`NewLeadPage.tsx`, schema `newLeadSchema.ts`)

Layout: PageHead (back "Leads") "Add a lead", sub "A company, someone to call, and what you already know.
The note starts the follow-up clock." Then duplicate banners, then a two-column form (main + sticky aside).

Duplicate banners (`NewLeadPage.tsx:95-174`), computed live from the company and email fields:

| Condition | Banner | Action |
| --- | --- | --- |
| Company text is contained in, or contains, an existing client's name (case-insensitive) | red ⚑ "{client} is already a client" / "{orders} orders, {$ invoiced} invoiced. Worth checking before anyone cold-calls them." | "Open the client" → `/clients/{name}` |
| else, same test against lead companies | amber ⚑ "{company} is already on the leads list" / status chip · "owned by {owner} · last contact {n} days ago." | "Open it" |
| Email equals a contact email on another lead (shown in addition, unless it is the same lead) | amber ✉ "That email is already on {company}" / "The same person may work at both, or this is a duplicate." | "Open it" |

Main column:
- Card "Company": Company name (wide, placeholder "e.g. Ridgeline Title Services"), Location ("City,
  state"), Status (New, Contacted, Interested, Not now — Won and Lost are not offered), Deal value (USD)
  (number, step 1, min 0; **only with `pricing`**).
- Card "Someone to contact": Contact name, Role ("e.g. places the orders"), Email, Phone. Note: "One is
  enough to start. You can add the rest — the orders desk, whoever signs — once you know who they are."
- Card "What you know so far": textarea (placeholder "How you came across them, what was said, what you
  promised") and five starter pills that fill the note: "Cold email sent", "Inbound enquiry through the
  website", "Referred by an existing client", "Met at a conference", "Called in" (each fills the full
  sentence from `NOTE_STARTERS`, `NewLeadPage.tsx:29-35`). Note: "This becomes the first note. The follow-up
  clock runs from it, so a lead with nothing recorded is a lead nobody will chase."

Aside (sticky):
- "Owner": combobox of active staff (default `hw`); "Whoever will actually chase it."
- "Follow-up": checkbox card **Flag it now** / "Surfaces it immediately rather than waiting for it to go
  quiet." (background turns flag colour when on); note "Otherwise it turns amber on its own after 14 days
  with no note, red after 30. Nothing to schedule."
- "Check" list (○ pending, ✓ done, ! warning): Company named · Someone to reach · First note written ·
  Not a duplicate / Already a client / Already a lead.
- Primary "Add lead" (full width), ghost "Cancel" (→ `/leads`), `SaveState` (ET).

Validation (`newLeadSchema.ts`): "A company name is required."; "Write a first note — it is what the
follow-up clock runs from."; "Give at least a name or an email — otherwise there is nobody to contact."
(on Contact name); "That email does not look right.". Duplicates **warn but do not block**.

On save (`NewLeadPage.tsx:179-193`): `addLead()` (refusal "Changing a lead needs the “pricing” capability…"
in the form alert); blank location stored as `—`; blank contact name `—`, blank role "Contact"; the contact
is main; the note is dated now by the owner. Toast "{company} added", navigate to the new lead. New ids
`l{n}` (first free number, `leads.ts:21-25`).

#### Server variant (`ServerNewLead.tsx`)

PageHead sub "A company, one person to talk to, and what you know so far." Single column, three cards,
buttons at the bottom ("Add lead", ghost "Cancel"). No starter pills, no flag, no checklist, no aside.

| Field | Notes |
| --- | --- |
| Company (wide) | required |
| Location | placeholder "Houston, TX" |
| Status | New, Contacted, Interested, Not now |
| Owner | "Nobody yet" + staff who have a server account (`ownerOptions`) |
| Follow up on | hint "YYYY-MM-DD, optional.", placeholder "2026-08-20" (raw ISO text, not a date picker) |
| Expected value (USD) | hint "A year of work, optional."; only with `pricing` |
| Contact name / Role ("places the orders") / Email / Phone | — |
| What you know so far (wide textarea) | required |

Duplicate banner (amber ⚠, exact company-name match only): "There is already a lead called {company}
({status}). Open that one instead of adding it twice." (no link).

Checks in order (`ServerNewLead.tsx:30-39`, `leads.map.ts:29-68`): refusal; "A company name is
required."; "Write what you know so far, so the lead starts with a note."; "A name or an email, one of the
two."; "That email does not look right."; "Write the value as dollars and cents, like 12000 or 12000.50.";
value without pricing "Setting an expected value needs the “pricing” capability.". Server may answer
"That owner is not an active account." or field errors. Submit disabled while pending or refused.
Success: toast "{company} added", go to the lead. The value `12000` is sent as `12000.00`; email is lower-cased.

---

### 3.3 Lead detail — `/leads/$leadId`

**Route & access.** `W/app/router.tsx:92`, param `leadId` (seed `l1`…, server uuid). `RequireCap pricing` →
`ServerScreen` "Lead", needs `leads.view`. Entry: list rows, duplicate banners on Add a lead, redirect after
adding.

**Job.** Record every touch, keep contacts right, keep the lead from going quiet, close it.

#### Seed variant (`LeadDetailPage.tsx`, `LeadBanner.tsx`, `LeadContacts.tsx`, `ContactForm.tsx`, `LeadForm.tsx`)

Layout:
1. PageHead (back "Leads"): title company; sub "{location} · {n} contact(s) · owned by {owner}"; actions:
   **Status select** (all six stages, changes immediately) and a toggle button "Flag for follow-up" /
   primary "✓ Flagged for follow-up".
2. State banner (`LeadBanner.tsx`), one of:
   - Won (green ✓): "Won" / either "{company} is the client {client}." or "Make them a client — the form
     starts with the company, its main contact and the deal value." then " This lead stays here as the history
     of how it was won." Button "Open client" or "Create client".
   - Lost (red ✕): "Lost" / "Kept so the reason is on record. Reopen by changing the status."
   - Flagged or stale (amber ◷): "Flagged for follow-up" with "Someone marked this one to come back to." (+ "
     It has also had no contact for {n} days." when stale), or "This lead has gone quiet" with "No contact for
     {n} days. Nothing is scheduled — it turned amber on its own."; sub "Adding a note below clears the quiet
     flag, because the clock runs from the last thing you recorded."; button "Clear flag" when flagged.
3. Two columns. Main: card "Notes" (header right "{n} · last {n} day(s) ago"):
   - Textarea "Add a note" (placeholder "What happened — what they said, what you quoted, what you agreed");
     Ctrl/⌘+Enter submits.
   - Row: small "Add note" (disabled when empty), checkbox " Keep flagged for follow-up" (toggles the flag
     **immediately**, not on submit), right "Adding a note resets the quiet clock"; `SaveState` (ET).
   - Note list newest first: initials avatar, text, author name; right: date (company format) and "{n}
     day(s) ago".
4. Aside: card "Contacts" (each: name, blue "Main" chip, ghost "Edit"; role; email as mail link; phone mono;
   ghost "＋ Add contact"; note "A firm usually has an orders desk, a manager and someone who signs. Keep them
   separate.") and card "Lead" (KeyValues: Status chip, Owner, Location, Deal value (pricing only, `—` when
   none), First contact (oldest note date), Last contact (newest note date), Notes count; ghost "Edit
   details").

Actions:

| Control | Effect / rule | Copy |
| --- | --- | --- |
| Status select | `updateLead`; Won/Lost clear the flag; no reason asked | toast "{company} — {Status}" |
| Flag toggle / Clear flag / Keep flagged checkbox | flip `flag` | toast "Flagged for follow-up" / "Flag cleared" |
| Add note | appends `{w: me, at: now, t}`; resets idle days | empty: "A note needs something in it" (form alert); toast "Note added — the quiet clock resets" |
| Edit contact / ＋ Add contact | dialog "Edit contact" / "Add a contact at {company}": Name, Role ("e.g. places the orders"), Email, Phone, checkbox " Main contact for this company"; "Cancel" / "Save contact". Marking main un-marks the others | validation "A name or an email — one of the two."; toast "{name or email} saved/added" |
| Edit details | dialog "Edit {company}": Company (required "A company name is required."), Location ("City, state"), Status (all six), Owner (active staff, current owner kept as "{name} (disabled)"), Deal value (USD) (pricing only); "Cancel" / "Save changes". Won/Lost clears the flag | toast "{company} saved" |
| Create client (Won banner) | opens the client form "Add a client" prefilled: name = company, email and phone from main contact, deal value (`clientDraft`, `leadDetail.ts:10-13`); saving calls `convertLead()` | see 3.3.1 |
| Open client | → `/clients/{client name}` | — |

Write refusals: "Changing a lead needs the “pricing” capability, and the {Role} role does not have it…";
"That lead is no longer in the book." (toasts for status/flag, form alert for forms).

##### 3.3.1 Won lead → client (seed)

`convertLead()` (`W/domain/leads/leads.ts:43-54`), checked at the write:
- needs `pricing`: "Turning a lead into a client needs the “pricing” capability…";
- "That lead is no longer in the book.";
- not Won: "Only a won lead becomes a client — {company} is {status lowercased}.";
- already converted: "{company} is already the client {client}.";
- then `saveClient()` (`W/domain/company/clients.ts:11-22`): "{name} is already a client.".

Client form (`W/shared/editors/ClientForm.tsx`, schema `clientSchema.ts`): Client name ("e.g. Ridgeline
Title"; "A client name is required."; "There is already a client called {n}."), Code on orders (max 6,
upper-cased, "A short code is required — it is what appears on orders.", "The code should be 2–6 letters or
numbers, no spaces.", "{code} is already used by {client}."; hint "Short code shown instead of the full name
on internal screens and order numbers."), Email ("orders@client.com", "That email does not look right."),
Phone, Payment terms (Net 15, Net 30, Net 45, Per order, Prepaid; default Net 30), Status (Active /
"Inactive — no new orders"), Deal value (USD) (pricing only). Banner "Set their turnaround next" / "A new
client falls back to the 24h default until you give them their own SLA." Buttons "Cancel", "Add client".
Toast "{name} added". The lead keeps the client's name and the banner becomes "Open client".

#### Server variant (`ServerLeadDetail.tsx`)

States: loading "Loading the lead." (plain text); **any** read error shows the not-found page
(observation: a network failure reads as "That lead is not here").

Layout:
1. PageHead: title company; sub "{location or 'no location'} · {n} contact(s) · owned by {owner}"; actions:
   status chip; while open: toggle "Flag for follow-up" / "✓ Flagged for follow-up", ghost "Lost", primary
   "Won". Each is disabled with the refusal as tooltip (`Changing this lead`, or for Won `Winning a lead`,
   which also needs `clients.manage`).
2. Banner: Won (green) "Won — this lead is now a client" + ghost "Open {client}" (or "The client was
   created." if the client is not in the store); Lost (red) "Lost" + the reason or "No reason recorded.";
   needs follow-up (amber) title "Flagged for follow-up" or "No contact for {idle text}", body "Follow-up
   date {YYYY-MM-DD}. " (if set) + "Add a note once you have been in touch."
3. Main card "Activity" (header "{n} · last {idle text}"): Kind select (Note, Call, Email, Meeting), textarea
   "Add to the activity" (same placeholder), small "Add" (disabled empty/pending/refused), "Adding resets the
   quiet clock". List (server order, newest first): summary; "{kind} · {author or 'system'}"; right
   "{date time} ET".
4. Aside: "Contacts" (name or email or "Unnamed contact", Main chip, Edit; role, email link, phone; "＋ Add a
   contact"); "Lead" KeyValues: Status, Owner, Location, Expected value (pricing only), Follow up on (raw
   ISO), Notes (server free-text notes, read-only); "Edit details" only while open.

Dialogs:

| Dialog | Fields / buttons | Client checks | Server refusals | Success |
| --- | --- | --- | --- | --- |
| Edit contact / Add a contact at {company} | Name, Role, Email, Phone, " Main contact"; Cancel, **Remove** (danger, edit only, no confirm), Save contact | "A name or an email, one of the two."; "That email does not look right." | "A contact needs a name or an email."; "There is no such contact on this lead."; remove last: "A lead keeps at least one contact." | toasts "Contact saved" / "Contact added" / "Contact removed". Removing the main contact promotes the oldest remaining one (`B/leads/service.py:239-248`) |
| Win {company} | intro "Winning {company} creates the client below. The lead is closed and keeps its history."; Client code (hint "2 to 8 capital letters or digits, what staff type.", upper-cased as typed, default from initials `codeFor()`), Client name, Time zone (Eastern, Central, Mountain, Arizona, Pacific, Alaska, Hawaii; hint "Deadlines and invoice dates follow it."); Cancel, "Win and create the client" | "A client code is 2 to 8 capital letters or digits."; "A client needs a name." | "{company} has already become a client."; "A lost lead must be reopened before it can be won."; "Another client already uses that code." | toast "{company} is now the client {code}" |
| Mark {company} lost | "Why was it lost?" textarea; Cancel, danger "Mark lost" | "A reason is required, so the next person knows why." | "A won lead is closed; it is now a client." (≤500 chars) | toast "{company} marked lost" |
| Edit {company} | Company, Location, Follow up on ("YYYY-MM-DD, empty to clear."), Expected value (USD) (pricing only); Cancel, Save changes | "A company name is required."; value format | "A won lead is closed; it is now a client."; "Setting an expected value needs the pricing permission." | toast "{company} saved" |

Flag toggle: toast "Flag cleared" / "Flagged for follow-up" or the error. Add activity: "A note needs
something in it." then toast "Note added, the quiet clock resets". An activity may not be future-dated
("An activity cannot be dated in the future." — API only, the UI always sends now).

`codeFor()` (`leads.map.ts:37-42`): upper-case, drop punctuation, initials of the words if ≥2 words, else
the first 4 letters of the single word, at most 8.

**Not possible in the server UI** (observation): change status among New/Contacted/Interested/Not now
(only automatic New→Contacted), change the owner, edit the notes field, reopen a lost lead, backdate an
activity, set the deal value on the new client.

**Phone width.** Below 1080 px the aside (Contacts, Lead facts, Edit details) moves under the notes card,
so contacts are far below the fold; the header's Status select and flag button (seed) or Flag/Lost/Won
(server) wrap under the title below 560 px.

---

### 3.4 Invoicing — `/billing`

**Route & access.** `W/app/router.tsx:93`. Sidebar Business › "Invoicing" (glyph `$`). `RequireCap pricing` →
`ServerScreen` "Invoicing", needs `invoices.view` (the server group only loads with `invoices.view` **and**
`pricing`, `useInvoicesServer.ts:65`). Entry points: sidebar only.

**Job.** Turn delivered work into invoices, know who owes what, chase the overdue, record money in.

#### 3.4.1 Seed variant (`InvoicingPage.tsx`, `InvoiceMatrix.tsx`, `InvoiceTable.tsx`, `OutstandingList.tsx`, `SendInvoice.tsx`, `forms/*`)

Layout:
1. PageHead "Invoicing", sub "Raised when an order is delivered. Every figure below follows the filters."
   Actions: combobox "Filter by client" (All clients + client names), select "Filter by month" (All months,
   each invoice month `Mar 2026`…`Aug 2026`, plus "Custom range" when the dates do not match a month), ghost
   "Export", primary "New invoice".
2. Filter bar: label "Issued", date pickers "Invoices issued from" and "to" (zone ET, company date format);
   right: preset pills "All time", "This month", "Last 3 months", "Year to date".
3. Filter bar: status pills All · Open · Part paid · Overdue (urgent when >0) · Paid, counts within the
   client + date scope; "Clear filters" when any filter is set.
4. Custom-range line: "ⓘ Custom range — **{from} to {to}**. Choosing a month replaces it." (`anything` /
   `now` for an open end).
5. KPI row (all clickable):

| KPI | Value | Detail | Click |
| --- | --- | --- | --- |
| Invoiced | Σ amount of rows in scope | "{n} invoice(s) · {scope}" | status → All |
| Paid | Σ paid (green) | "{round(paid/invoiced×100)}% collected" (0 when nothing invoiced) | status → Paid |
| Outstanding | Σ amount − Σ paid (amber when >0) | "still to collect" / "all settled" | opens Outstanding dialog |
| Overdue | outstanding of overdue rows (red tone when any) | "{n} invoice(s)" | status → Overdue |

   `scope` (`invoiceView.ts:14-20`): "{client} · {month or custom range} · {status}" joined, or "everything".
6. Section "By client and month — click any figure to filter to it": matrix (min 920 px, first column
   pinned). Header cells = months (click toggles that month; the selected month is brand-tinted; months
   outside the date range are dimmed to 35% with title "outside the date range"); rows = clients (click name
   toggles client filter; selected row tinted); cells = amount without `$` (`bare()`), `—` for none, title
   "{client}, {month} — {n} invoice(s)", click sets client **and** month; right column "Total"; bottom row
   "All clients" with month totals and the corner grand total. Cells follow the status filter and date range.
   Note: "Amounts invoiced, in dollars. The bottom row totals each month, the right column totals each client,
   and the corner is everything[ marked {status}][ inside the date range]. [Months outside the range are dimmed
   and excluded from every total.]"
7. Section "All invoices" or "Invoices — {scope}"; line "ⓘ Showing **{rows}** of **{all}** invoices".
8. Invoice table (min 1130 px):

| Column | Value |
| --- | --- |
| Invoice | id mono; sub "issued {date}" |
| Client | link button (→ client page), sub code |
| Month | `Aug 2026` (sorts by month index) |
| Orders | count |
| Amount | `$` |
| Paid | `$` green, `—` when 0 |
| Outstanding | `$` amber when >0, else `—` |
| Status | chip; if not sent, chip + amber "Not sent" |
| (action) | "Send" if not sent; else "Record payment" if balance > 0; else nothing |

   Empty: "No invoices match {scope}. Clear the filters, or pick another client or month in the grid above."
   + "Clear filters".
9. Totals card (when rows): "Total for {scope}" **{$invoiced}** · "{$paid} paid" · "{$out} outstanding" +
   ghost "Export selection".

Formulas (`W/domain/invoices/invoices.ts`):
- `balance = r2(amt − paid)`; sums rounded to cents (`r2`).
- Date filter: issued ≥ from (00:00) and ≤ to (23:59:59), local; from > to is swapped (`normalise`).
- Status (`statusOf`, `:105-109`): balance ≤ 0 → Paid; today > issued + N days (end of that day), N from
  the client's terms "Net N" (Per order / Prepaid → 0) → Overdue; paid > 0 → Part paid; else Open.
- Presets are fixed to the seed months: This month = Aug 2026, Last 3 months = Jun–Aug, Year to date =
  Mar–Aug (`:68-82`), not the calendar.
- Seed invoices count as sent on their issue date (`:111`); payments add to `paid` (`invoiceStore.ts`).

Actions:

**Export / Export selection**: `invoices-2026-08-03.csv`, columns Invoice, Client, Code, Month, Orders,
Amount, Paid, Outstanding, Status, Issued; rows = the filtered table; toast "{file} — {n} invoice(s)".

**Outstanding dialog**: title "Still to collect — {$}", rows "{client} · {month}" / "invoiced {$}, {$}
received" or ", nothing received" · status; right balance (red when overdue). Empty: "Everything in scope has
been settled." Note "Follows whatever client and date filters are set above, so this total and the card
always agree." Footer "Just the overdue ones" (status → Overdue), "Close". (Lists client+date scope, ignores
the status pill.)

**New invoice dialog** (`forms/InvoiceForm.tsx`): fields Client (combobox; picking one redrafts every
field), Issued (date picker, ET; hint = why nothing is free, else "One invoice a month per client; the day
sets the month."), Orders (hint "{n} unbilled"), Amount (USD) (hint "{$rate} an order on past invoices");
summary line "{client or 'No client'} · {month or 'no month yet'} · {$amount}"; "Cancel" / "Issue invoice".
- Default client: the client filter, else the first client with unbilled orders, else the first client.
- Draft (`draftFor`, `invoices.ts:157-172`): orders = client lifetime orders − orders on its invoices (min 0,
  `unbilledOrders`); amount = orders × average per-order rate on its past invoices (Σamt/Σorders);
  issued = today if this month has no invoice for the client, else the last day of the latest earlier month
  without one (back to its first invoice month); when every month is taken the hint says "{client} has an
  invoice for every month from {first} to {this month}, so nothing is left to invoice until {next month}
  begins."
- Validation: "Choose the client to bill."; "Write the day as MM/DD/YYYY." (or DD/MM/YYYY).
- Write checks (`invoiceWrites.ts:24-62`), in order: pricing refusal ("Issuing an invoice needs…"); "Choose
  the client to bill."; "The day it is issued, as a date."; future month: "{Mon YYYY} has not begun — an
  invoice is for a month that has ended or is under way, so date it {this month} or earlier."; same month:
  "{client} already has {id} for {month} — record a payment against it, or choose another month."; "At least
  one order — {client} has {n} unbilled."; "More orders than {client} has unbilled ({n})."; "An invoice has to
  be above zero."
- Id: `INV-{YYYY-MM of issue}` + two digits, one past the highest used (`INV-2026-0801`).
- Toast: "{id} issued to {client} for {$} — send it from its row". New invoices start Open and **Not sent**.

**Send dialog** (`SendInvoice.tsx`), title "Send {id} to {client}": KeyValues To (billing email or `—`),
Subject "Invoice {id} — {month}", Message ("Hello,", "", "Invoice {id} covers {n} order(s) in {month}: {$},
issued {date}. Terms: {terms}.", "", "Thank you."). Note "Send marks the invoice sent and opens your mail app
with this filled in, until the server mails invoices itself." Refusals (red, `sendRefusal`,
`invoiceWrites.ts:64-71`): pricing; "That invoice is not in the register."; "{id} was already sent on {date
time} ET."; "{client} has no billing email — add one on the client first." Buttons: "Cancel" (or "Close"
when refused), "Open {client}" when there is no email, "Send" (a `mailto:` link; marks sent first). Toast
"{id} marked sent — finish it in your mail app".

**Record a payment dialog** (`forms/PaymentForm.tsx`), title "Record a payment on {id}": line "{client} ·
{month} · {$owed} owed of {$amount}."; field "Amount received" (default = balance, hint "Held for this
session until the server accepts writes."); "Cancel" / "Record". Checks (`invoiceWrites.ts:12-22`): pricing
("Recording a payment needs…"); "That invoice is not in the register."; "A payment has to be above zero.";
"That is more than the {owed.2} still owed on {id}." Toast "{$} recorded — {$left} still owed on {id}" or
"{id} is paid in full".

States: no invoices in scope (table empty text); no loading or error states (bundled data).

#### 3.4.2 Server variant (`ServerInvoicing.tsx`, `ServerInvoiceDetail.tsx`, `ServerInvoiceForms.tsx`)

Layout:
1. PageHead "Invoicing", sub "Raised from delivered orders. Every figure comes from the server and is exact
   to the cent." Actions: ghost "Export CSV" (disabled while pending or invoices unread), primary "New
   draft" (disabled with refusal tooltip).
2. Amber banner ◔ when any slice is unread: "Part of the billing book could not be read" / "{The invoices,
   The unbilled orders, The client × month grid} did not load, so that part is left out and changes are off
   where they depend on it. Reload to try again."
3. Blue banner with the manage refusal when the account cannot manage invoices (and nothing is unread).
4. KPI row (not clickable), over the **filtered** register, drafts and voids excluded (`totalsOf`,
   `invoices.map.ts:68-76`):

| KPI | Value | Detail |
| --- | --- | --- |
| Invoiced | Σ total | "{n} issued invoices" |
| Paid | Σ paid (green) | "payments recorded" |
| Outstanding | Σ outstanding of invoices still owing (amber when ≠ 0) | "still to collect, after credit notes" |
| Overdue | Σ outstanding of overdue (red when ≠ 0) | "past terms" |

5. Tabs: **Invoices · Unbilled · Client × month**.
6. Footer note: "A draft takes its lines from delivered orders at the fee they were priced at. Issuing fixes
   the number, the date and the client’s details; after that only payments and credit notes change it." +
   neutral chip "server".

**Invoices tab.** Filter bar: combobox "Filter by client" (only clients that already have an invoice),
combobox "Filter by month" (`YYYY-MM`, newest first), pills All · Draft · Open · Part paid · Overdue
(urgent) · Paid · Credited · Void with counts over the whole register; "Clear filters". Loading: card
"Loading the invoices." Table (min 1100, row click opens detail):

| Column | Value |
| --- | --- |
| Invoice | number or "Draft · {code}[ · {YYYY-MM}]", sub "{n} line(s)" |
| Client | name, sub code |
| Month | `YYYY-MM` or `—` |
| Issued, Due | company date format, `—` for drafts (dates have no zone shown; they are client-zone days) |
| Total | `usd(total)` |
| Outstanding | amber `usd` when the invoice owes, else `—` |
| Status | chip |
| (action) | ghost "Open" (aria "Open {name}") |

Empty: "No invoices match. Clear the filters, or start a draft from the Unbilled tab." Order: newest
created first.

**Unbilled tab.** Delivered orders not on any invoice, grouped by client (A–Z) then month (ascending).
Each client card: header name, right "{code} · an invoice for every order" or "one invoice a month"; each
month: **{YYYY-MM}**, "{n} order(s) · {$total}", button "Draft {month}" (monthly clients); each order line:
number, client file number, fee, and "Invoice this order" (per-order clients). Empty: ✓ "Every delivered
order is on an invoice." Unread: "The unbilled orders could not be read from the server."

**Client × month tab.** Issued invoices only. Matrix (min 220 + 110 per month): Client (name + code),
months (`YYYY-MM`), each cell `usd(amount)` + "{n} invoice(s)" or `—`, Total; last row "Everyone" with
month totals and grand total. Amount is the invoice total before payments and credits
(`B/invoices/queries.py`, `matrix`). Not clickable. Empty: "No invoice has been issued yet, so the grid is
empty." Unread: "The client × month grid could not be read from the server."

**Invoice detail dialog** (title = invoice name). Loading "Loading the invoice."; error "The invoice could
not be read from the server." KeyValues: Client "{name} ({code})", Status, Month, Issued, Due, Total, Paid,
Credited, **Outstanding**. Void banner "Voided: {note}". "Lines" table: Description, Qty, Unit, Amount (a
line per order: "{order number} · {client file number} · {street}, {city}, {state}", qty 1, unit = the
order's frozen fee, `B/invoices/rules.py:82-90`). "Payments": "{date} · {$} · {ACH|Wire|Check|Card|Other}[ ·
{reference}]". "Credit notes": "{CN-0001} · {date} · {$} · {reason}". "Nothing more can be done to this
invoice." when it can neither be issued nor paid. Buttons by status (`actionsFor`, `invoices.map.ts:49-54`):

| Status | Buttons |
| --- | --- |
| Draft | Close · Void draft (danger) · Issue |
| Open / Part paid / Overdue with outstanding > 0 | Close · Credit note · Record payment |
| Paid / Credited / Void | Close |

Issue, Void, Credit note need `invoices.manage`; Record payment needs `payments.record`; all need `pricing`.
Each sub-form's "Back" returns to the detail dialog.

Sub-forms:

| Form | Fields | Client checks | Server refusals (`B/invoices/rules.py`, `service.py`) | Success toast |
| --- | --- | --- | --- | --- |
| New draft invoice | Client (combobox), Month (hint "Like 2026-07. Leave empty for a client that is invoiced for every order.", hidden when drafting one order); note "The draft takes every delivered, unbilled order of that month at the fee it was priced at. Nothing is final until you issue it."; Back, "Create draft" | "Choose the client to bill."; "Write the month as 2026-07." | "There is no such client."; "This client is invoiced for every order, so name the order to invoice."; "That order is not delivered, or it is already on an invoice."; "Choose the month to invoice."; "Nothing delivered in {month} is waiting to be invoiced."; "This client is invoiced monthly, so choose the month instead of an order."; "Another draft or invoice already covers these orders or this month." | "Draft {name} created — open it from the register to issue it" |
| Issue {name} | line "{client} · {$total} · {n} line(s). Issuing gives it a number and fixes the client’s details on it."; "Issued on" (hint "YYYY-MM-DD. Empty means today in the client’s time zone."); Back, "Issue invoice" | "Write the day as 2026-07-31, or leave it empty for today." | "That draft was voided."; "That invoice is already issued."; "An order on this draft is no longer delivered, so void the draft and start again."; "An invoice has to be above zero."; "An invoice cannot be dated in the future."; "An invoice cannot be dated before {first day of last month}." | "{INV-YYYY-NNNN} issued for {$total}" |
| Void {name} | Reason textarea; Back, danger "Void draft" | "A reason is required, so the register explains itself later." | "An issued invoice is corrected with a credit note."; "That draft was already voided." | "The draft is void and its orders are unbilled again" |
| Record a payment on {name} | line "{client} owes {$} on {name}."; Amount received (USD) (default = outstanding), Method (ACH default, Wire, Check, Card, Other), Received on ("YYYY-MM-DD, empty for today."), Reference ("Check number, wire reference"); Back, "Record payment" | "Write the amount as dollars and cents, like 250.00."; "A payment has to be above zero."; "That is more than the {owed} still owed."; date format | "That invoice is still a draft."; "A payment has to be above zero."; "A payment cannot be dated in the future."; "A payment cannot be dated before the invoice was issued on {date}."; "That is more than the {owed} still owed on this invoice." | "{name} is paid in full" or "{$} recorded on {name}" |
| Credit note on {name} | line "{$} is outstanding on {name}. A credit note lowers it; leave the amount empty to credit all of it."; Amount (USD) ("Empty credits the whole outstanding balance."), Reason; Back, "Add credit note" | "A credit note needs a reason."; amount checks as payment | "Nothing is left on this invoice to credit."; "A credit note has to be above zero."; "A credit note cannot exceed the {owed} still owed on this invoice."; future / before-issue date | "Credit note added to {name}" |

Numbers (`B/invoices/service.py:28-38`): invoice `INV-{year of issue}-{4 digits}` from a company-wide
counter; credit note `CN-{4 digits}`. Issue stores a client snapshot (code, name, terms days, zone,
per-order flag) and `due_on = issued_on + payment_terms_days`. Dates "today" are the **client's** zone.

**Export CSV**: `GET /invoices/export.csv` with the current client/status/month filter; issued invoices
only; columns Invoice, Client code, Client, Month, Issued, Due, Status (raw code, e.g. `partly_paid`), Total,
Paid, Credited, Outstanding; refused over 5000 rows: "That export would hold more than 5000 invoices;
narrow the filter."; file `invoices-{today}.csv`; toast "{file} — {n} invoices".

There is no Send, email or PDF on the server (`docs/business-logic-review.md` §4).

**Phone width.** Header actions (4 controls on seed) wrap under the title; the two filter bars wrap; KPI
tiles go 2×2; the matrix and table scroll inside their cards; dialogs are single column below 560 px
(`.frm`).

---

### 3.5 Client detail — `/clients/$clientCode`

**Route & access.** `W/app/router.tsx:94`; the param is the client's **name** (`c.n`), e.g.
`/clients/Morris%20James`. `RequireCap pricing` (`CLIENT_CAPABILITY`). No `ServerScreen`: one page that reads
the company store, which holds server clients while the Clients book answers (`W/domain/clients/clientBook.ts:60-79`).
Entry points: Company › Clients tab rows (`ClientsTab.tsx:48`), Reports › Received (`Received.tsx:156`),
palette (clients listed only with pricing, `W/app/palette.ts:55-58`), Invoicing client links (seed),
"Open the client" on Add a lead, "Open client" on a won lead. Not found → "That client is not here" with back
to `/company` ("Clients").

**Job.** Everything about one client in one place: how much business, how they are billed, what was
promised, how their mail is recognised, what they are charged.

Layout:
1. PageHead (back "Clients" → `/company?tab=Clients`): title name; sub "Client code {code} · {orders or
   —} orders · {terms or 'Net 30'}"; actions: neutral chip "Inactive" (when inactive), ghost "Edit client".
2. Tabs. Seed: **Overview · Turnaround · Invoices · Order prefixes**. Server: Overview · Turnaround · Order
   prefixes, plus **Rates** when the account holds `rates.view` and `pricing` (`ClientDetailPage.tsx:55,352`).

**Overview tab.**
- KPIs (`:148-180`): Orders (lifetime; hint "How this client is served", click → Turnaround tab), Invoiced
  (lifetime `$`, click → Invoices, seed only), Paid (green `$`, detail "{round(paid/total×100)}% collected"),
  Outstanding (`total − paid`, amber when > 0, "still to collect" / "all settled", click opens the
  outstanding dialog, seed only), Deal value (pricing only; "agreed when won" / "not recorded"). On a server
  client the four figures are `—` with detail "not on the server yet" and a note: "Orders, invoiced, paid and
  outstanding are not on the server yet, so they show a dash here. Email, phone and deal value are not either."
- Seed only, when unbilled > 0: amber banner "{n} orders with no invoice" / "{orders} orders, of which {billed}
  are billed on {n} invoices. Either work that never completed, or billing that never happened." sub "Worth
  reconciling before it becomes a year of drift." Button "Investigate" → not-available dialog "The
  reconciliation report is not available yet" / needs "your ledger, to compare against".
- Card "Details": Name, Code on orders (mono), Email (mail link or grey "not recorded"), Phone (or "not
  recorded"), Payment terms (default "Net 30"), Status chip Active/Inactive. Buttons "Edit client", ghost
  "Set turnaround" (→ Turnaround tab).
- Outstanding dialog (seed): title "{client} — {$} outstanding"; rows per owing invoice: month, "invoiced
  {$}, {$} received" / ", nothing received", balance (red if overdue); empty "Nothing outstanding — every
  invoice is settled."; note "Invoices are raised when an order is delivered, so a gap here is either work
  that never completed or billing that never happened."; footer "Every invoice" (→ Invoices tab), "Close".

**Turnaround tab.** Card "What you’ve promised {client}" with "＋ Add product". Table (min 640): Product,
Turnaround "{h}h", Clock ("24/7 incl. weekends" or "Business hours only", company clock), ghost "Edit". Empty:
"No SLA set — orders for {client} fall back to the 24h default. Set a turnaround for each product you have
promised them." + "Set turnaround". Every button goes to `/company?tab=Turnaround & SLA&sub=Client promise`
(editing happens there).

**Invoices tab (seed only).** Table (min 880, search "Search by invoice or month"), pills All · Owing
(urgent) · Overdue (urgent) · Settled; columns Invoice, Month, Orders, Amount, Received, Outstanding, Status.
Empty "Nothing has been invoiced to {client} yet." Not clickable, no actions.

**Order prefixes tab.** Card "Order number prefixes that belong to {client}" + "＋ Add". Each row "↳
**{prefix}…**" / "Incoming mail carrying this prefix resolves to {client}" + ghost "Remove" (no confirm;
toast "{prefix} removed — mail with that prefix now needs matching by hand"). Empty: "No prefixes — mail for
{client} has to be matched by hand." + "Add one". Add dialog "Add a prefix for {client}": Prefix (default the
client code, placeholder "{code}OH-", hint "Any incoming order number starting with this resolves to
{client}. Keep them distinct — an ambiguous prefix routes mail to the wrong client silently."); "Cancel" /
"Add"; toast "{prefix} added — mail carrying it now resolves to {client}". Validation (`prefixSchema.ts`):
"A prefix cannot be empty."; "{client} already claims {p}."; "{p} already belongs to {other}. One prefix
cannot resolve to two clients."; "{p} overlaps {existing}, which {client} already claims. An order number
matching one matches the other, so only one of them can decide where the mail goes."; "{p} overlaps
{existing}, already used by {other}. Overlapping prefixes route mail to whichever matches first, which is not
a decision anyone made." Refusal "Changing a client’s order-number prefixes needs the “pricing”
capability…". Seed defaults per client: `{code}MI-`, `{code}PA-`, `{code}FL-`, `{code}WV-`
(`prefixes.ts:6`). Prefixes are seed-side even for a server account (observation).

**Rates tab (server only, `ClientRates.tsx`, `RateForm.tsx`).** Card "Rate cards that price {client}" +
"＋ Add rate" (disabled without `rates.manage`). Table (min 760): Product (code or "Any"), Applies to
({client} or "Every client"), From (date), Price, Priority "+{$}", Rush "+{$}", "Change" / "Remove". Cards
shown: this client's and every-client cards, newest effective date first. Empty: "No rate card prices
{client} yet. Add one, or a card for every client." Note: "The newest card whose day has come wins, and a
card for this client beats one for every client. Amounts are exact dollars and cents from the server."
- Rate dialog "Add a rate for {client}" / "Change this rate": Applies to ("{client} only" / "Every client
  without a card of their own"), Product ("Any product" + active products "{code} — {name}"), Effective from
  ("MM/DD/YYYY", hint "The first day this price is charged. A later card takes over from its own day."), Price
  per order (USD) ("29.00"), Priority surcharge (USD) and Rush surcharge (USD) (hint "Leave blank for the
  server’s default."; defaults 4.00 and 9.00). When changing, scope, product and date are fixed (hint "Fixed
  once the card exists. Add a new card to change it."). Buttons "Cancel" / "Add rate" or "Save".
  Validation: "An amount in dollars, like 29 or 29.50, up to two decimals."; "Write the day as
  {format}." Server: "A rate card for that client, product and day already exists."; "a price is not
  negative". Toasts "Rate added" / "Rate saved".
- Remove confirm "Remove this rate?": "**{product} from {date}** at {$} stops applying to new orders." Buttons
  "Keep it" / danger "Remove"; toast "Rate removed". Hard delete (open decision 3).
- Which card prices an order (`B/clients/rules.py:28-59`): only cards matching the client (or every client)
  and the product (or any) with `effective_from ≤ day`; highest specificity wins (client-specific +2,
  product-specific +1), ties broken by the latest effective date; price = amount + surcharge for the tier
  (standard 0, priority, rush), rounded to cents. No card: "No rate card covers this client and product on
  that day."

**Edit client** (`ClientForm`, see 3.3.1). On a server client: name read-only ("Fixed once the client
exists — invoices, turnaround promises and order prefixes are filed under it."), code read-only ("Fixed once
the client exists on the server."), email, phone and deal value disabled, terms only "Net 30" / "Per order",
blue banner "The server keeps the name, code, whether invoices are raised per order, and active or inactive.
Email, phone, other payment terms and deal value stay in this browser’s seed data for now.", no Remove;
refusal without `clients.manage`. Seed edit shows "**{n} orders** and **{$}** invoiced to date. Changing the
code does not rewrite past order numbers." and a danger "Remove" → "Remove {client}?" dialog ("They have
{n} orders and {$} invoiced. Removing them takes that history with them." / "They have no orders or
invoices."; amber "Marking them inactive stops new orders without losing anything. Removing is only right
when the record should never have existed."; "Cancel" / danger "Remove {client}"; toast "{client} removed").

**Phone width.** Five KPI tiles go two per row; tabs scroll; tables scroll inside their cards; header
actions wrap.

---

## 4. Front end vs backend differences (business rules)

| # | Topic | Seed (today's screens) | Server / backend (authoritative) |
| --- | --- | --- | --- |
| 1 | Invoice shape | one amount per client-month with an order count | lines per delivered order at the order's frozen fee |
| 2 | Creating an invoice | issued directly, amount typed (default = unbilled × average past rate) | draft (from delivered, unbilled orders) → issue; amount is the sum of lines, cannot be typed |
| 3 | Statuses | Open, Part paid, Overdue, Paid (+ "Not sent") | Draft, Open, Part paid, Overdue, Paid, Credited, Void |
| 4 | Due date | issued + "Net N" days, Per order/Prepaid = 0 | issued + `payment_terms_days` (0–365); web shows server terms only as Net 30 / Per order |
| 5 | Issue date | any day in a month that has begun | today or earlier, not before the first day of last month, in the client's zone |
| 6 | One per month | refused in `issueInvoice` naming the clash | one draft/invoice per client-month by database constraint ("Another draft or invoice already covers…") |
| 7 | Sending | Send marks sent, opens `mailto:` | no sending, email or PDF |
| 8 | Payments | amount only | amount, method, received date, reference; not before issue, not future |
| 9 | Corrections | none | credit notes (issued invoices), void (drafts) |
| 10 | Lead stage changes | free select, Won/Lost without reason | Win (creates the client, `clients.manage`), Lose (reason), New→Contacted automatic, other moves API-only |
| 11 | Follow-up | flag or ≥14 days quiet, fixed thresholds | flag, follow-up date, or quiet by company thresholds |
| 12 | Activity | notes only | note/call/email/meeting, backdatable in API |
| 13 | Client code | 2–6 | 2–8 |
| 14 | Duplicates | substring match on clients and leads, email match, warning only | exact name match warning on create; import refuses duplicates |
| 15 | Deal/expected value | "Deal value", carried to the client on conversion | "Expected value", not carried (clients hold no deal value) |
| 16 | Client money | lifetime figures stored on the client | none on the server client (dash) |
| 17 | Rates | none (catalog fee per product) | rate cards with priority/rush surcharges |

Open owner decisions touching this area (`docs/open-decisions.md`): 3 (rate cards edited in place and
hard-deleted), 8 (part-paid invoices can never be reopened; void a payment or refund?), 9 ($0 orders cannot
be invoiced and stay unbilled). Review findings (`docs/business-logic-review.md` §4): drafting goes through
order visibility, so a billing role without `orders.view.all` drafts partial invoices; issued invoices show
the live client name, not the snapshot; invoice month uses the client zone while revenue reports use the
staff zone. (The §8 finding "seed invoices on a real client's Invoices tab" no longer holds: the tab is
hidden for server clients, `ClientDetailPage.tsx:70,352`.)

---

## 5. Redesign notes

### 5.1 Observed friction (observations, not decisions)

- **Two designs for one screen.** Seed and server variants differ in layout, copy and capability (e.g. Add a
  lead has a checklist aside and note starters on the seed, a plain form on the server). Pick one design that
  can carry the server's data.
- **Server lead workflow gaps.** No way in the UI to move a lead between New/Contacted/Interested/Not now,
  change its owner, edit its notes field, or reopen a lost lead; the backend supports all of them.
- **Lead dates.** Server activity times are printed with the browser's clock and labelled "ET"
  (`ServerLeadDetail.tsx:308`, `fmtDT` uses local time); follow-up dates are raw `YYYY-MM-DD` text inputs
  and raw ISO on screen; seed note dates have no zone.
- **Hidden money in a date column.** The server list puts the expected value under "Last contact".
- **Follow-up banner arithmetic.** Server banner's "{flagged} … and {quiet} …" can sum to less than its
  title (date-due leads are in neither).
- **Errors that look like absence.** Any read error on server lead detail shows "That lead is not here".
- **Destructive actions without confirm.** Removing a lead contact (server) and an order prefix; seed Status
  select can set Won/Lost in one click with no reason.
- **Checkbox with side effect.** "Keep flagged for follow-up" next to the note box toggles the flag at once,
  not when the note is added.
- **Seed Import is a dead end** (not-available dialog whose only working path is an export); the seed list
  has no direct Export.
- **Invoicing filters.** Seed presets are pinned to the seed's last month, not today; status pills on the
  server count the whole register while KPIs follow the filters; the server client filter lists only clients
  that already have an invoice, so "New draft" cannot pick a first-time client (use the Unbilled tab).
- **Seed table actions.** An unsent invoice offers only "Send", so a payment cannot be recorded on it until
  it is marked sent.
- **Server invoicing dialogs nest.** Detail → sub-form → "Back" re-opens the detail; dates are typed as
  `YYYY-MM-DD` / months as `YYYY-MM` instead of pickers in the company format.
- **Client page figures disagree after edits (seed).** KPI Paid/Outstanding read the client's stored
  lifetime numbers; the outstanding dialog reads `invoicesNow()`, so a payment recorded on Invoicing changes
  the dialog but not the KPI.
- **Client URL is the name.** `/clients/$clientCode` carries `c.n`; a server rename breaks saved links.
- **Orders KPI goes to Turnaround** (hint "How this client is served"), not to orders.
- **Prefixes are local** even for server clients, with no note saying so.
- **Alerts without capability.** The seed alert "{n} leads need following up" is listed for anyone, though
  only `pricing` holders can open Leads (no money is shown).
- **Exports ignore `export`.** Lead and invoice CSVs need only `pricing`.

### 5.2 Must preserve

1. **Pricing gate**: every Business route behind `pricing`; every money figure, field and CSV column behind
   it again; refusal pages, alerts, badges, palette and tooltips never show `$`. `check:pricing` must keep
   passing.
2. **Refusals explain** (product rule "Explain, don't hide"): disabled controls carry the refusal sentence
   (tooltip today), forms show the server's or writer's sentence verbatim in the form, and the sentence names
   the capability and how to get it.
3. **Rules at the write**: the seed writers (`addLead`, `updateLead`, `convertLead`, `issueInvoice`,
   `sendInvoice`, `recordPayment`, `saveClient`, `addPrefix`) and the backend re-check everything; the UI's
   disabling is presentation only.
4. **Lead clock semantics**: the first note is required and starts the clock; any note/activity resets it;
   amber/red thresholds (14/30 or company settings) and "Won, lost and not now are left alone"; needs
   follow-up = flagged or stale (or date due on server); Won/Lost clear the flag.
5. **Win creates the client in one step** (server: code 2–8, name, time zone; needs `clients.manage`); the
   lead stays as history and links to the client. Lost needs a reason. A won lead is closed.
6. **Duplicate warnings** on adding a lead (existing client, existing lead, shared email) stay warnings with
   a way to open the other record.
7. **Contacts**: at least one; exactly one main (making one main un-marks the others; removing the main
   promotes another); a contact needs a name or an email.
8. **Invoice integrity**: one invoice per client per month (monthly clients) or per order (per-order
   clients); drafts take delivered, unbilled orders at their frozen fee; issuing fixes number, date, due date
   and client snapshot; after issue only payments and credit notes change it; void only drafts (with a
   reason); payments and credits never exceed the outstanding, never future-dated, never before issue.
9. **Money exactness**: server amounts as decimal strings added in cents; display via `usd()`/`money()`
   with a true minus, mono figures that never wrap; amounts entered as dollars and cents.
10. **Time zones**: every time carries its zone; client and invoice dates are client time (ET on the seed;
    each client's zone on the server); staff dates IST; dates in the company's chosen format.
11. **Filters drive every figure** (seed Invoicing): KPIs, matrix, table, totals card and the outstanding
    dialog follow the same client/date/status scope; the matrix stays a filter (click a month, a client, a
    cell); months outside the range are visibly excluded.
12. **Status is derived**, never stored: overdue appears on its own when terms run out (`invoicesNow()` on
    the seed, `standing()` on the server).
13. **Server vs seed honesty**: unread slices disable their writes and say "could not be read"; server
    clients show `—` with "not on the server yet" rather than `0`; seed-only fields are disabled with the
    note on server clients.
14. **Phone width**: no page-level sideways scroll; wide tables/matrices scroll in their own box with the
    first column pinned; AA contrast and 24 px targets in light and dark.
15. **Unsaved-changes guard** on seed forms and `SaveState` with zone; form errors in the form, success in a
    toast.
16. **Rate card resolution** wording must stay true to the rule: most specific card wins (this client over
    every client, a named product over any), then the newest whose day has come.

### 5.3 Unresolved gaps (could not be settled from the code)

- Whether the server-variant gaps in 3.3 (status, owner, reopen) are deliberate scope or unfinished work.
- Whether activity times should be ET, the client's zone or IST for staff readers; today they are browser
  local labelled ET.
- Whether prefixes will move to the server (no backend module was found for them).
- No UI exists for the company's lead thresholds (`/leads/settings/change`) or for the invoice credit-note
  date; where those belong is undecided.
