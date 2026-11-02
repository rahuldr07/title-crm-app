# Reference and Insight — County coverage, Link monitor, Reports

Paths are from the repository root. `W/` is `web/src/`, `B/` is
`backend/src/titlecrm/modules/`. Quoted copy is verbatim; `{x}` is a value filled in at run time.
"Seed" is the bundled data the screens run on with no server; "server" is the FastAPI backend
answering (`web/CLAUDE.md` §3).

---

## 1. Section overview

### Purpose

- **Reference** (`County coverage`, `Link monitor`): the workspace's own record of the counties its
  searchers work in, and the web addresses of each county's online records (recorder, assessor,
  judgment, tax). Order intake and an order's County links tab read this record. A checker visits
  every address on a schedule and flags the ones that stopped working.
- **Insight** (`Reports`): one page of tabs about the day and the recent past: what came in, who it
  went to, how fast it went, how good it was, and (with `pricing`) what was billed.

### Navigation

Sidebar groups (`W/shared/lib/navMenu.ts:41-48`):

| Group | Item | Route | Glyph | Sidebar badge |
| --- | --- | --- | --- | --- |
| Reference | County coverage | `/counties` | ◈ | none |
| Reference | Link monitor | `/linkcheck` | ◉ | count of failing links, not amber (`W/app/badges.ts:10`) |
| Insight | Reports | `/reports` | ▤ | none |

The Link monitor badge is the number of links whose status is `broken`, `moved`, `auth` or `slow`.
Seed: `useBrokenLinks().length` (`W/app/Sidebar.tsx:36`). Server: `/api/badges` `broken_links`
(`W/domain/reports/reports.map.ts:73`). That count is `null` without `counties.view`, so no badge
appears (`B/reports/queries.py:244`). A zero shows no badge.

### Who sees what

Capabilities are defined in `W/data/org.ts:44-54`, and the built-in roles at `W/data/org.ts:58-70`:
Staff `own, qc`; Lead `own, all, assign, qc`; Company admin everything except `override`.

| Thing | Seed rule | Server rule |
| --- | --- | --- |
| See `/counties`, `/linkcheck` in the nav | everyone (`NAVPERM.counties/linkcheck = null`, `W/data/org.ts:102-103`) | same in the nav. Reading needs `counties.view` (`B/counties/queries.py:45`); without it the list is empty (see States) |
| Add, edit or remove a county; fix a link | `all` (`COUNTY_EDITOR`, `W/domain/counties/counties.ts:28`) | `counties.manage` (`B/counties/service.py:46` and following) |
| Run the check, change its schedule or who it tells | `all` (`W/domain/counties/counties.ts:40-45`) | `counties.manage`. Schedule and recipients are not editable on the server |
| Add, rename, reorder or remove link types | `config` (`LINK_TYPE_EDITOR`, `W/domain/counties/counties.ts:29`) | not possible: the server stores no link types (`counties.ts:46-49`) |
| Open `/reports` | `all` (`RequireCap cap="all"`, `W/features/insight/reports/ReportsPage.tsx:173-179`; `NAVPERM.reports`) | the web derives `all` from `orders.view`; each report also needs `reports.view` + `orders.view` (`B/reports/rules.py:76-84`) |
| Reports › Money tab | `pricing` (`ReportsPage.tsx:35`) | `pricing` (`W/features/insight/reports/server/reportTabs.ts:14`) |
| Reports › Quality tab (server) | n/a | `quality.view` (`reportTabs.ts:13`) |
| Received › Who ordered, "Value" column | `pricing` (`W/features/insight/reports/day/Received.tsx:38,110`) | n/a |
| Change the QC scoring rules | `all` (`W/domain/quality/qcRules.ts:11-17`) | not on the server |
| Export a report | nobody is checked: the Export button works for anyone who can open Reports | `reports.export` (`B/reports/service.py:19`, `B/reports/queries.py:257-284`). The web maps its own `export` from `company.manage` |

`export` is listed as a capability but no web code checks it (no use outside `W/data/org.ts`).
The CSV exports on these screens are open to anyone who can see the screen.

Refusal sentence shape, used everywhere below (`W/domain/auth/permissions.ts:46-50`):

> `{Doing} needs the “{capability}” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability.`

On the server, when the account lacks `counties.manage` (`W/domain/counties/counties.ts:31-32`):

> `{Doing} needs the “counties.manage” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.`

### Domain model

```
County      { id? (server uuid), n: name, st: 2-letter state, idx: recorder index start year | null,
              links: { [linkTypeKey]: CountyLink } }                    W/data/types.ts:128-134
CountyLink  { u: address ('' = none), s: LinkStatus, err?: what failed, since?: failing since,
              id? (server), at?: last checked, ms?: response time }      W/data/types.ts:118-126
LinkStatus  ok | slow | moved | auth | broken | none | unchecked         W/data/types.ts:116
LinkType    { k: key, n: name, req: required?, note: what it is for }    W/data/types.ts:146-151
LinkCheckConfig { every: days, last: Date|null, running, notify: 'admins'|'leads'|'everyone' }
                                                                          W/data/types.ts:627-632
Delivery    { id, d: delivered, cl, pr, slaH: promise hours, st: {stage: hours}, by/byName: {stage: who},
              hrs: total hours, late }                                    W/data/deliveries.ts:1-12
QcEntry     { d, order, cl, pr, stage, on/onName: worked by, by/byName: rated by, acc, comp, fmt (1-5),
              avg, defect, crit: lowest criterion if < 5, note }          W/data/quality.ts:1-18
```

- **Link status words and chip tones** (`LSTATE`, `W/domain/counties/links.ts:11-19`):
  `ok` "Working" (green `v`) · `slow` "Slow" (amber `r`) · `moved` "Moved" (amber) · `auth`
  "Login required" (amber) · `broken` "Not working" (red `d`) · `none` "No link on file" (neutral
  `n`) · `unchecked` "Never checked" (neutral).
- **Broken** = status in `BADSTATES` = `broken, moved, auth, slow` (`W/data/catalog.ts:181`,
  `isBrokenLink`, `links.ts:36`). **Missing** = no link or status `none` (`links.ts:38`). `unchecked`
  is neither. Backend: the same four are `FAILING` (`B/counties/rules.py:37`).
- **County display name** (`countyName`, `W/domain/counties/counties.ts:55-56`): AK →
  "{n} Recording District", LA → "{n} Parish", otherwise "{n} County". It is used in form titles
  and the remove confirmation only; tables show the bare name.
- **Same county** = same state, and the name equal ignoring case and surrounding spaces
  (`counties.ts:58-59`). The backend matches the same way: unique on state + lower(name)
  (`B/counties/service.py:52`).
- **Seed data** (`W/data/catalog.ts:23-181`): 11 counties in PA (3), GA (2), TN (2), CT (2), KY (1)
  and AK (1). Four link types, all required: Recorder ("Deeds and mortgages as recorded"),
  Assessor ("Parcel, owner of record, assessed value"), Judgment ("Court and lien search") and Tax
  ("Collector — amounts, status, payment history"). That gives 44 slots: 34 working, 5 failing
  (Allegheny recorder `broken` "404 — page no longer exists"; Allegheny tax `slow` "Took 14s to
  respond"; Fulton `moved`; Shelby judgment `auth` "Now asks for a login"; Killingworth `broken`),
  4 missing and 1 never checked (West Haven tax). McIntosh GA and Palmer AK have `idx: null`
  (manual). Check: every 3 days, last run Sat 1 Aug 2026 17:30, notify `admins`.
- **"Who covers what"** is not on these screens. Coverage levels (states, counties, products a
  person may take) belong to the assignment engine (rules `r6` "State and county coverage" and `r7`
  "Product coverage", `W/data/org.ts:158-175`) and are edited on the person's page
  (`W/features/configure/people/detail/PersonLevelCard.tsx`); see `11-production-workflow.md`. The
  only place this section mentions them is the Reports "Never placed" cause `coverage` (§4.5).

### Time

`now()` is pinned to Mon 3 Aug 2026 17:30 (`W/shared/lib/clock.ts:1-3`). Every age, "days ago",
"next check", report day and report range on these screens uses `now()`. The one `wallNow()` use
here is the server Quality window (`W/domain/quality/qualityView.ts:13-18`), and that component
cannot be reached (§4.7). Times print with a zone: `fmtDT(d) + " ET"` for link-check stamps,
`fmtHour(h)` = "{h}:00 ET" for arrival hours (`W/shared/lib/format.ts:80-82`). Dates follow the
company's date format, MM/DD/YYYY by default (`format.ts:31-32`).

---

## 2. County coverage — `/counties`

### Route and URL parameters · who · entry points

- `/counties?f=` with `f` one of `bad` | `gap` | `ok`; anything else, or no value, means `all`
  (`W/app/router.tsx:135-140`, `CountiesPage.tsx:40-43`). Changing the filter rewrites `f` with
  `replace` (no history entry). The search box is not in the URL.
- Everyone can open it. Editing is for `all` (seed) or `counties.manage` (server); a Link types
  button appears for `config` holders, and only on seed.
- Entry points: sidebar; the Link monitor's "County coverage" button and KPI cards (they open
  `?f=ok` / `?f=gap`); an order's County links tab (`W/features/production/orders/detail/OrderCountyLinksTab.tsx:94`);
  the new-order aside (`W/features/production/orders/NewOrderAside.tsx:193`).

### Job to be done

Keep one correct address per county per record type, so a searcher opens the right portal. See at
a glance which counties have a broken or missing address, and fix it.

### Layout, top to bottom

1. **Page head.** Title "County coverage". Subtitle "Your own county record — this workspace
   maintains it, and nobody else can see or change it." Actions, left to right: `Link types` (ghost,
   only `config` and not server) · `Link monitor` (ghost, always) · `Import CSV` (ghost, editors) ·
   `＋ Add county` (primary, editors).
2. **Danger banner**, only when a link is failing. Title "{n} link stopped working" / "{n} links
   stopped working". Body: the distinct county names joined with ", ", then ". Found by the check
   {age}." where age is "today", "{d} days ago", or "not yet" (`lastCheckAge`, `links.ts:65-70`).
   Action `See them` → `/linkcheck`.
3. **Four KPI cards** (clickable; the tooltip is the `hint`):
   | Title | Value | Detail | Click |
   | --- | --- | --- | --- |
   | Counties on file | `counties.length` | "across every state we search" | filter `all` ("Show all counties") |
   | Links held | `{covered}` + grey " / {total}" | "{types} per county" | filter `ok` ("Counties with every link working") |
   | Not working | count of failing links, red if > 0 else green; card tone alert | "needs attention" / "all good" | filter `bad` ("Filter to broken links") |
   | Missing | count of status `none`, amber if > 0 else grey; card tone warn | "no address on file" | filter `gap` ("Filter to missing links") |
   `covered` = links on file whose status is not `none`; `total` = every slot (`linkStats`,
   `links.ts:77-90`).
4. **Filter bar** ("Which counties"): pills with counts — `All` · `Broken links` (urgent style when
   > 0) · `Missing links` · `All working`. On the right a search box, label "Search counties",
   placeholder "Search county or state". It matches a substring of the county name or the state code,
   ignoring case.
5. **Count line**: "ⓘ Showing **{rows}** of **{all}** counties".
6. **Table** (`DataTable`, minimum width 1000 px, 25 rows a page, sortable). Columns: County (bold
   name) · State (mono) · Index from (year, mono, or amber "manual" when `idx` is null) · one column
   per link type, in link-type order · an `Edit` column (editors only).
   Each link cell holds:
   - the status chip (`LSTATE`);
   - if `since`: red "{days}d" (whole days since it started failing, `daysSince`);
   - if `at`: "{MM/DD/YYYY h:mm} ET" plus " · {ms} ms" when known (server data only; seed links have
     no `at`);
   - if `err`: the error in small red;
   - if the address parses as a web link (`webHref`): an `Open` link that opens the portal (label
     "{type} for {county}").
   For editors, chip, age and stamp together are one button (accessible name "{status} — {type}
   for {county}", tooltip the error, else the address, else "no link on file") that opens Fix link.
   The sort key is the status word.
7. **Footer note**: "Click any status to see the address and fix it. " (editors only) + "All {n}
   types are checked automatically every {every} days" + (link-type editors: " — **add another
   type** and every county gets a slot for it") + "." + for non-editors a space and the refusal
   sentence: "Changing a county record needs the “all” capability, and the Staff role does not have
   it. A company admin can make the change, or give your role that capability." On the server
   `every` is 1, so it reads "every 1 days" (observation).

**Phone width.** Below 820 px the sidebar becomes a drawer. Staff (no `all`) get the bottom bar
and reach this screen through More. At 560 px and below the page-head actions wrap under the
title, KPI cards go two per row, and the filter bar's search drops to a full-width row. The table
keeps its 1000 px minimum and scrolls inside its own box; the page never scrolls sideways.

### Data elements

| Element | Calculation | Source |
| --- | --- | --- |
| Filter `bad` | county has at least one link type whose link is failing | `linkGaps().broken`, `links.ts:47-53` |
| Filter `gap` | county has at least one link type with no link or `none` | `linkGaps().missing` |
| Filter `ok` | every current link type's link is `ok` (`unchecked` excludes it) | `CountiesPage.tsx:55,70` |
| Pill counts | the same four filters over all counties, ignoring the search | `CountiesPage.tsx:50-57` |
| "Not working" KPI | failing *links* (not counties) | `brokenLinks()` |
| Missing KPI | links with status exactly `none` (a slot with no entry at all counts in the filter but not in the KPI) | `linkStats().by.none` |
| Index from | first year the recorder's online index covers; "manual" means no online index | form hint: "A search that has to go deeper than this needs a courthouse trip. Quoting uses it." |

### Actions

| Control | Effect | Validation / refusal / confirmation copy |
| --- | --- | --- |
| `＋ Add county` | modal "Add a county" with CountyForm | see Add or edit a county below |
| `Edit` (row; aria "Edit {n}, {st}") | modal "{County name}, {st}", for example "Allegheny County, PA" | as below |
| Status button in a link cell | modal "{Type} link — {n}, {st}" with Fix link | see Fix link |
| `Open` | opens the address in a new tab | — |
| `Import CSV` | modal "Importing a CSV is not available yet". Body: "It needs **a file picker and a column mapper**, which is not connected yet." + "CSV carries the same fields and is working now — every value on this screen. Everything around this action is real; what is missing is the part that has to reach outside the workspace." Buttons `Close` · `Export CSV instead` (`W/shared/hooks/useNotBuilt.ts`) | Export CSV downloads `counties-2026-08-03.csv` with columns County, State, Index from ("manual" if none), then per type "{Type}", "{Type} status" (status word). **Only the rows currently filtered and searched** are written. Toast "{file} — {n} rows". This modal is the only way to export counties |
| `Link types` / "add another type" | modal "Link types" (§2.3) | — |
| KPI cards, pills | set the `f` filter | — |
| Empty-state button | `Show every county` clears the filter and search; `＋ Add the first county` opens Add | — |

#### 2.1 Add or edit a county (CountyForm)

`W/features/reference/counties/forms/CountyForm.tsx`, schema `forms/countySchema.ts`.

Fields:
- **County** (`n`) — required: "A county name is required."
- **State** (`st`) — two letters, upper-cased; placeholder "PA", max length 2: "Use a two-letter
  state code." Read-only when editing a server county, with the hint "The state of a county on the
  server cannot be changed. Remove it and add it again under the right state."
- Duplicate check, on the county field: "{n}, {st} is already on file." (same state; the record
  being edited is excluded).
- **Recorder index starts** (wide), placeholder "leave blank if manual", the hint quoted above. The
  value goes through `parseInt`; anything that is not a number becomes `null` (manual) without a
  message. Backend: an integer from 1600 to 2100 (`B/counties/schemas.py:60`).
- **Links** heading, then one field per link type, labelled with the type name plus (when editing)
  the current status chip. Mono input, placeholder "no link on file". A failing link's input gets
  the flag colours (`--flagline` border, `--flag` fill). If the link has an error: "{err} — first
  seen {d} days ago" ("—" when there is no `since`).
- **Info banner** ◷: "All {n} are checked automatically every {every} days. Anything that stops
  working is reported to {company admins | leads | everyone}."
- **Buttons**: `Cancel` · `Remove` (danger, edit only) · `Save county` / `Add county`.

Seed save rules (`W/domain/counties/counties.ts:61-75`, form `:39-73`): an empty address → `none`; an
unchanged address keeps its status, error and age; a new address → `unchecked`. No address
validation on seed (any text is accepted). Toast on success: "{n} saved" or "County added".

Server save (`W/domain/counties/useCoverageServer.ts:84-95`): change name and index, re-read the county, then per
link type: an emptied address removes the link; a changed one is changed (the server resets
status to `unchecked` and clears error, age and stamps, `B/counties/service.py:128-139`); a new one
is added. "That county already has a link of this kind." (`counties.link_exists`) is treated as
done. The server rejects an address that is not a web link: "an address is a web link, such as
https://records.example.gov/search" (`B/counties/schemas.py:14-18`). It also refuses "That county is
already on file." (`counties.exists`), "There is no such county.", "A company can keep at most 2000
county links." (`counties.too_many_links`), and, when a county has no server id, "That county is not
on the server yet. Reload and try again." A network failure reads "The server could not be reached.
Try again." Every server error shows in the form alert.

**Remove confirmation** (replaces the form inside the same modal):
- "Removing **{County name}, {st}** takes it off the coverage record. " + "The {n} link on file goes
  with it." / "The {n} links on file go with it." / "It has no links on file, so nothing else is
  lost."
- Danger banner ⚑: "Order intake validates against this record, so an order for {n} can no longer
  be taken."
- `Cancel` · `Remove {n}` (danger). A refusal returns to the form and shows the sentence.

#### 2.2 Fix link (modal; shared with the Link monitor)

`W/shared/ui/FixLink.tsx`.
- Field **Address** (wide, mono, placeholder "no link on file").
- When last checked (`at`): a green ✓ or red ⚑ banner "{Status}, checked {MM/DD/YYYY h:mm} ET in {ms} ms. {err}".
- When failing: a danger banner, title "{Status} — {err}", body "First seen {d} days ago. Searchers
  working {n} have been without it since."
- Info banner ◷: "Checked every {every} day|days. Last run {age | never}, next {MM/DD/YYYY}."
- Buttons: `Cancel` · `Mark working` (ghost, **seed only**: sets status `ok` and clears the error
  and age) · `Save link`.
- Toasts: "{Type} — {n} saved, awaiting a check" (address given) · "{Type} — {n} link removed"
  (emptied) · "{Type} — {n} marked working". A refusal shows in the form alert.

#### 2.3 Link types (modal, seed only, `config`)

`W/features/reference/counties/LinkTypes.tsx`. One modal with three views; the title changes with
the view.
- **List** ("Link types"): note "Every county holds one link of each type. Adding a type gives all
  {N} counties a new empty slot, and the checker picks it up on its next run." Rows: **name** + blue
  "Required" chip when required, the note, then "{held} of {N} counties have one" + " · {bad} not
  working" (red) + " · {missing} missing". A row-actions menu holds Move up / Move down and `Edit`.
  Buttons `Close` · `＋ Add a link type`.
- **Edit / Add** ("Edit {name}" / "Add a link type"): Name (placeholder "e.g. Municipal lien";
  "A name is required."; "There is already a link type called {n}."), Required (select "Yes — a
  county without it counts as a gap" / "No — nice to have"), What it is for (wide, placeholder "One
  line, shown to whoever fills it in"). Editing shows the banner "**{held} of {N}** counties have
  this link, and {bad} of those are not working." Adding shows the banner "All {N} counties get an
  empty slot" with "Nothing is invented — each one shows as **no link on file** until someone fills
  it in, and the checker starts covering it on the next run." Buttons `Back` · `Remove` (edit) ·
  `Save` / `Add link type`.
- **Confirm remove** ("Remove {name}?"): "**{n} counties have** a {name} link on file. Removing the
  type discards those addresses." or "No county has one on file, so nothing is lost." When it is the
  last type, a danger banner "This is the last link type. A county with no links is not much use."
  appears and the `Remove {name}` button is disabled.
- Rules (`counties.ts:119-174`): the new key is the name lower-cased with non-alphanumerics removed,
  20 characters at most, with "2", "3"… on a clash. Adding gives every county a `none` slot.
  Removing deletes that key from every county. A refusal goes to a toast. On the server every write
  is refused: "The server does not store link types yet, so they cannot be changed while it is
  connected."
- The **Required** flag is stored and shown, but no rule reads it: a missing optional link still
  counts in "Missing links".

### States

- **Empty** (`CountiesPage.tsx:326-351`): with a search, "No county matches “{q}” under this
  filter. Check the spelling, or show every county." + `Show every county`. With a filter only, "No
  counties match this filter. Show every county to see the rest." With nothing on file, an editor
  sees "No counties on file yet. Add the first county your searchers work in." + `＋ Add the first
  county`; anyone else sees "No counties on file yet. An admin adds the counties your searchers work in."
- **Loading:** there is none. The screen shows the seed until the server answers, then swaps
  (`useCoverageServer`, mounted in AppShell, stale after 30 s).
- **Error:** a failed read (not a 403) falls back to the seed silently (`useCoverageServer.ts:34`).
  A render crash shows "County coverage could not be loaded — {detail}" + `Try again`.
- **Refused:** a 403 on the read (no `counties.view`) shows an empty server list with no
  explanation — the editor's empty-state copy appears (`useCoverageServer.ts:33`).
- **Server differences:** link types are the seed four plus any kind the server holds, named from
  the key ("municipal_lien" → "Municipal lien", `counties.map.ts:47-61`); the Link types button is
  hidden; the state cannot be edited; Mark working is hidden; addresses are validated; a server
  status `login_required` maps to `auth` (`counties.map.ts:4-11`); `since` is shown only while
  failing.

### Business rules (citations)

- Edit rights: `counties.ts:28,34-39`. Link-type rights: `counties.ts:29,46-49`.
- Seed save keeps an unchanged link's state: `counties.ts:100-113`.
- A link goes to `unchecked` on any address change: web `counties.ts:110`, backend
  `B/counties/service.py:133`.
- Broken versus missing: `links.ts:36-53`. Per-type usage: `links.ts:55-63`.
- Backend county name: whitespace collapsed (`B/counties/rules.py:61-62`), at most 100 characters;
  state `^[A-Z]{2}$`; link kind `^[a-z][a-z0-9_]{0,29}$` (`B/counties/schemas.py:10-11,29`).

### Links out

`/linkcheck`; the browser (county portals). Order intake and the order's County links tab read
this record (`W/features/production/orders/detail/OrderCountyLinksTab.tsx`).

---

## 3. Link monitor — `/linkcheck`

### Route · who · entry points

- `/linkcheck`, no parameters (`W/app/router.tsx:142`).
- Everyone can open it. Fix, Run and the schedule controls need `all` (seed) or `counties.manage`
  (server). The schedule is never editable on the server.
- Entry points: sidebar (with the badge); County coverage's "Link monitor" button and banner "See
  them"; alerts "{n} county links not working" and "Link check is due" (`W/domain/alerts/alerts.ts:28-53`);
  an order's County links tab; the new-order aside.

### Job to be done

Know which county portals are broken right now, why, and since when. Fix them, or re-run the check.

### Layout, top to bottom

1. **Page head.** Title "Link monitor". Subtitle "Every county link is checked every {day | N days |
   night}. Anything that stops working is reported here." (server: "night", `LinkMonitorPage.tsx:66`).
   Actions: `County coverage` (ghost) · `Run the check now` (primary, editors).
2. **Banner.** When something is failing (danger ⚑): title "{n} link is not working" / "{n} links are
   not working"; body "Across {c} county|counties. A searcher working that county|those counties is
   doing it without the portal." and a second line "Found by the check that ran {age}. Notifying
   **{company admins | leads | everyone}**." The raw keys `leads` and `everyone` print as they
   are (observation). Otherwise (green ✓): "Every link is working" / "Last checked {age}."
3. **Five KPI cards:**
   | Title | Value | Detail | Click (hint) |
   | --- | --- | --- | --- |
   | Links on file | covered | "of {total} possible across {N} counties" | `/counties` ("Every county") |
   | Working | `ok` count, green | "{round(ok/covered×100)}% of what we hold" | `/counties?f=ok` |
   | Not working | failing count, red/green; alert tone | "listed below" / "none" | scroll and focus to the broken list ("What is broken and why"), or `/counties` when 0 ("Every county") |
   | No link at all | `none` count, amber/grey | "nothing to check" | `/counties?f=gap` ("Counties missing an address") |
   | Next check | "Due now" (warn tone) or MM/DD/YYYY | "every {every}" | focus the schedule ("How the check runs") |
   Next check = last + every × 24 h, or `now()` when it never ran (`links.ts:72-75`). Due =
   `now() ≥ next`.
4. **"What is broken, grouped by what went wrong"** (only when failing). One card per cause, in the
   fixed order Not working → Moved → Login required → Slow (No link on file never appears: it is not
   failing). Card head: the status word + a chip "{n} link(s)". The table (minimum width 820 px) has
   County (bold, state below) · Link (type) · What happened (error or "—", then the address as a link or "no
   address", then "Checked {date time} ET · {ms} ms" when known) · Broken for ("{d} days", red over 7
   days, else amber; "—") · `Fix` (editors; aria "Fix the {type} link for {county}"). Empty row
   text: "Every link that failed this way has been fixed. Run the check again to confirm."
5. **"The check"** — two cards side by side, stacked below 1080 px:
   - **Schedule**: `Run every` select 1 / 2 / 3 / 7 / 14 days, hint "County portals change without
     warning. Three days keeps it fresh without hammering them." `Tell` select "Company admins" /
     "Admins and department leads" / "Everyone", hint "Currently {active admin names, or nobody}."
     (server: "Everyone who manages counties."). Both are disabled for non-editors and on the server.
     Under them: the refusal sentence (non-editors) or, on the server, "The server checks every link
     nightly. Use “Run the check now” for an extra pass." Then two rows: **Last run** "{date time} ET" or
     "Not yet run", right side "{age}"; **Next run** "{date}", right side "due now" (amber) /
     "scheduled".
   - **What counts as broken**: one row per cause with its chip — Not working "The page does not
     load at all — 404, timeout, or the host has gone"; Moved "It redirects somewhere else. Still
     works, but the address on file is stale"; Login required "It now asks for a login that the
     searchers do not have"; Slow "It answers, but slowly enough to hold up a search"; No link on file
     "No address on file. Nothing to check, and nothing for the searcher to open". Note: "A redirect
     is reported rather than followed silently — a county that moved its portal usually changed how
     the search works too."

**Phone width:** KPIs two per row at 560 px and below; the two check cards stack below 1080 px;
cause tables scroll inside their card; a chip row (`.rw.tagged`) stacks to one column.

### Actions

| Control | Effect | Copy |
| --- | --- | --- |
| `Run the check now` (seed) | every `unchecked` link that has an address becomes `ok`; `last` = `now()`. It does **not** re-test failing links (`counties.ts:191-209`) | toast "Checked — {n} link(s) resolved, {m} still not working" or "Checked — nothing new, {m} still not working", or the refusal "Changing the link check — its schedule, who it tells, or running it needs the “all” capability…" |
| `Run the check now` (server) | `POST /link-checks/run` queues the job; the page refetches after 2.5 s (`useCoverageServer.ts:106-110`). The backend does nothing if a check is already running (`B/counties/service.py:162-163`) | toast "Check started — results appear here in a few seconds", or the server's message |
| `Fix` | the Fix link modal (§2.2) | same toasts |
| `Run every` / `Tell` | save at once (seed) | a refusal → toast; days ≤ 0 → "Every how many days? A number above zero." (not reachable from the select) |

### States

- Nothing failing: the green banner and no broken section.
- Server: the schedule is fixed (nightly at 02:00 America/New_York, `B/counties/service.py:24-43`),
  `every` = 1, the selects are disabled, and the note is shown.
- **Time-zone gap (server):** ages, "Broken for", "Next check" and "due" are measured against the
  pinned `now()` (3 Aug 2026), but server stamps are real. Any failure after that day reads "0
  days", "today", and never "due". The backend's own due rule is 1 day + a 2-hour grace
  (`B/reports/rules.py:28-33`) and its alert prints IST stamps (`W/domain/reports/reports.map.ts:43`),
  while this page prints ET. Unresolved: it needs `wallNow()` for server-sourced link stamps.

### Business rules — how the server classifies a link

Source: `B/counties/rules.py:119-130`. A bare host gets `https://` added.

1. A transport error or no answer → `broken` (the detail is the error, or "no answer").
2. Status 401 or 403 → `login_required`, "{status} - the site asks for a login"; any other status
   ≥ 400 → `broken`, "{status} - the page does not load".
3. The final host differs from the requested host (ignoring a leading `www.`) → `moved`, "moved to
   {host}".
4. The page body contains a password field or "sign in to continue", "please log in", "please sign
   in" or "login required" → `login_required`, "the page shows a login form".
5. Slower than 5000 ms → `slow`, "answered in {ms} ms".
6. Otherwise `ok`.

`status_since_at` moves only when the status changes (`B/counties/jobs.py:51-52`), so "Broken for"
is the time since the link entered its current failing state. After each run the backend queues the
broken-links notice (`jobs.py:58-59`). The web's seed "check" is a stand-in and classifies nothing.

---

## 4. Reports — `/reports`

### Route and URL parameters

`/reports?tab=&sw=&dw=&focus=` (`W/app/router.tsx:144-155`). The parameters are read once, when the
page mounts. Tab changes are not written back to the URL, so the URL does not follow the tab.

| Param | Values | Effect |
| --- | --- | --- |
| `tab` | `Received`, `Assigned`, `Turnaround`, `By staff`, `By department`, `Quality`, `Money` (exact, with spaces) | the starting tab; an unknown value, or `Money` without `pricing`, falls back to Received |
| `sw` | a staff id, or `all` | By staff opens on that person |
| `dw` | a department (stage) key, or `all` | By department opens on that department |
| `focus` | Received: `done` · `wip` · `clients`. By department: `done` · `pend` · `exc` | the starting focus card; used only when `tab` names that tab |

Server mode (orders group connected) ignores every parameter.

Entry points: sidebar; dashboard cards (Received; Received `focus=done` and `wip`; By department
`focus=exc`; the on-time modal's "Turnaround report", `W/features/production/dashboard/DashboardPage.tsx:130,179,307-331`);
Orders "workload" (By staff `sw`, or By department `dw`, `W/features/production/orders/OrdersPage.tsx:165-168`);
a person's page (By staff `sw`, `W/features/configure/people/detail/PersonDetailPage.tsx:133`);
Company › Staff (`W/features/configure/company/tabs/StaffTab.tsx:149`); the server dashboard.

Who: `all` (the RequireCap page). Without it the page shows "You do not have access to this",
"Signed in as {name} — {role}.", and "This screen needs the “all” capability. Ask a company admin
to change your role if you should be able to see it." with `Back to where you were` (to the
dashboard, or My work).

### Page frame (seed)

- Page head: title "Reports", subtitle "Everything about the day in one place — what came in, who it
  went to, how fast, and how good." Action: `Export` (ghost).
- Tabs: Received · Assigned · Turnaround · By staff · By department · Quality · Money (`pricing`).
- Switching tabs clears the chosen department and person unless you land on their own tab
  (`ReportsPage.tsx:52-56`). By staff's department cards call `openDept` (By department on that
  department); By department's person rows call `openStaff`.
- **Export**: each tab registers its own CSV builder (`W/features/insight/reports/reportExport.ts`).
  `Export` downloads it and toasts "{file} — {n} rows". It is disabled while the history loads or when
  no builder is registered (Quality › How scoring works). File names come from `csvName` using
  `now()`, so they read `{name}-2026-08-03.csv` (`W/shared/lib/csv.ts:25`). `web/CLAUDE.md` says export
  names should use `wallNow()`; Invoicing does, Reports does not.
- Turnaround and Quality load the delivery history (767 rows) and the QC log (1,048 rows) on
  demand. While they load, the tab shows skeleton KPIs and a skeleton card. If either fails, the
  whole page shows the head (subtitle "Everything about the day in one place.") and "The delivery
  history could not be loaded — {detail}" or "The QC log could not be loaded — {detail}" with `Try
  again` (`ReportsPage.tsx:70-84`).

**Drill-down pattern used by every tab ("focus").** KPI cards are toggles (`FocusKpis`,
`W/features/insight/reports/FocusKpis.tsx`). A card with a count of 0 is not clickable. The detail line ends
"· click to see", or "· showing these" when selected, and the selected card has `aria-pressed`.
Choosing a card replaces the report body with a focus view headed by a blue ▤ banner (title +
context) and `Back to the report`.

**Charts.** There is no charting library on these tabs. Every "chart" is a `BarRow`: a label, a
horizontal bar (value / max), a right-hand figure, and optionally a pale budget bar behind a
thinner solid bar (`W/shared/ui/Bar.tsx:43-103`). Split bars (`.split`) show done (green) against
pending (amber). At 560 px and below a BarRow wraps: label and figure on one line, the bar on a
full-width line under them.

### 4.1 Received

`W/features/insight/reports/day/Received.tsx`. **Job:** what came in on a day, from whom, and where each order is now.

Data: orders that came through intake (`receivedOn`, `W/domain/orders/received.ts:5-12`). The 8
hand-written seed orders are excluded. The run's arrivals cover 5 working days, hourly from
9:00 to 17:00 ET, with 90 arriving today (`W/domain/assignment/day.ts:40-77`). "Current stage" =
`curStageOf()`: the first Search / Search QC / Typing / Typing QC / RTS stage not yet done, or
null = completed (`W/domain/assignment/sla.ts:160-163`).

1. **Day picker** ("Choose a day"): one option per run day, "{Today | Mon…} · {date} — {n}", then
   "All {d} days — {total}". Default: today (`now()`).
2. **Focus KPIs**: Orders received ({n}; detail = the date, or "all {d} days") · Completed (green;
   "{round(done/n×100)}% of intake") · Work in progress (amber when > 0; "still moving through the
   stages") · Clients ordering ({c}; "of {books} on the books").
3. **Default body:**
   - Section "By client and stage — where every order is sitting right now". A matrix (minimum
     880 px, first column pinned): Client · Received · one column per stage (Search, Search QC,
     Typing, Typing QC, RTS, Doc Req) · Completed (green) · WIP; a zero prints "—"; footer row
     "All clients". Cell tooltip "{client} — {n} in {stage}". With no orders: "No orders received on
     {scope}." Note: "A stage column counts orders *currently* in that stage, so the stage columns
     plus Completed equal Received. Doc Req is raised by hand when a document is missing, which is
     why it is usually empty." `curStageOf` never returns Doc Req, so that column is always "—"
     (observation).
   - Section "By client and product — what kind of work came in". A matrix: Client · one column
     per product code that appeared (tooltip = product name) · Total; footer "All clients".
   - Card "Product mix — {scope}": one BarRow per product, sorted by count (label "{code}
     {name}", bar = n / received, right "{n} · {pct}%", colour `--brand2`).
4. **Focus `done` / `wip`**: banner "The {n} completed — {scope}" ("Through every department and
   ready to send.") or "The {n} still in progress — {scope}" ("Grouped by the stage each one is
   sitting in right now."). WIP lists one section per stage "{Stage} — {n}". The table has # ·
   Arrived ("{h}:00 ET", date below) · Order · Client · Product · Where it is now ("{stage}" with
   "stage {i} of 5" below, or green "Completed" with "all 5 stages done") · County (county name, else
   the state). Empty text: "Nothing is sitting in {stage} right now." / "Nothing received on
   {scope} has been completed yet. Open Work in progress above to see where it is sitting."
5. **Focus `clients`**: banner "{n} client(s) ordered — {scope}" + "{q} on the books sent
   nothing." / "Every client on the books ordered." + (pricing) "Volume alone does not say who
   matters; the value column does." Table "Who ordered": Client · Orders · Share of intake (bar
   + "{pct}%") · Value (`pricing`; the sum of the order fees) · Terms. Empty: "No client ordered on
   {scope}. Pick another day above to see who sent work." Then "On the books, but nothing {scope}":
   each quiet client, "{orders all time} orders all time · terms {terms}", and `Open` → the client page.
   Note: "A quiet day is not a lost client, but a quiet fortnight usually is. This is the list worth
   checking against."
- **Export** `received-…csv`: Client, Received, each stage, Completed, WIP (`reportCsv.ts:19-39`).

### 4.2 Assigned

`W/features/insight/reports/day/Assigned.tsx`. **Job:** who the engine gave each department's work to,
by product.

- The day picker (the counts in its options are *received* orders, not assignments — observation).
- Info banner ◔: "{n} assignments across 5 departments — {scope}" / "Every order passes through
  each department, so one order appears once per row of stages. A person listed with no orders was
  eligible but not needed." Action `Per-person detail` → By staff.
- Select "Filter by department": "All departments", or "{Stage} — {n}".
- Per department: section "{Stage} — {n} assigned", then a matrix whose first column is the person
  (a brand-coloured link to `/staff/{id}`, with an amber chip "On leave" / "Off shift" when not
  available) · one column per product · Total; footer "All of {Stage}". A person with 0 is dimmed
  (opacity 0.62).
- Note: "Counts come from the assignment engine, not from a separate tally, so this and the
  Assignment screen can never disagree."
- Source: `board().run.assigns` filtered by day; it ignores hand reassignments.
- **Export** `assigned-…csv`: Department, Staff, each product, Total (`reportCsv.ts:41-55`).

### 4.3 Turnaround

`W/features/insight/reports/turnaround/*`. **Job:** are we keeping the promise, and which stage
eats the time.

Data: `Delivery` rows from `deliveries.json` (767 rows, 6 May to 3 Aug 2026, 63 late). Delivery
times are revived as India wall-clock time (`W/data/deliveries.ts:18-29`). Stage budget = the
checkpoint hours for that order's promise and product (`checkpoints(slaH, pr)`, Company › SLA).

- **Range bar** (`W/shared/ui/RangeBar.tsx`, custom dates hidden here): pills `Last 7 days` · `Last
  30 days` (default) · `Last 90 days` · `This month`. Then "ⓘ Showing **{from}** to **{to}** — every
  figure below follows this range. History goes back 90 days." A range ends today (`now()`) and
  starts `days − 1` before it; "This month" runs from the 1st (`W/shared/lib/range.ts:30-46`); a
  delivery is in range by calendar day (`range.ts:48-50`).
- **Focus KPIs:**
  | Card | Value | Detail |
  | --- | --- | --- |
  | On time | `round1(onTime/n×100)`%, green when ≥ 98, else amber (warn tone) | "target 98%" (`ONTIMETARGET`, `W/data/budget.ts:3`) |
  | Late | count (red / green; alert tone) | "of {n} delivered" |
  | Median turnaround | median hours, `hh()`: "{x.x}h", or "{m}m" under 1 h | "mean {hh(avg)}" |
  | Worst stage | the stage with the highest share of orders over budget | amber "over budget on {p}%" |
- **Default body** (`TurnaroundOverview.tsx`):
  - Card "Where the time goes — median hours per department, against the budget it was given",
    note "The pale bar is the budget from **Company → Stage budgets**; the solid bar is what actually
    happened." (the link only for those who can open Company). One BarRow per stage. Solid bar =
    the stage's median hours; pale bar = the median budget; both scaled to the sum of the stage
    medians. The solid bar is amber when over budget on more than 25% of orders. Right side: "{med}
    of {budget} · over on {p}%". Note: "**{Stage}** misses its checkpoint on {p}% of orders — " +
    (over 25%) "either the budget is wrong or the department is under-resourced, and the two need
    telling apart before anything is fixed." or "which is within tolerance. No stage is systematically
    starved."
  - Two matrices, "By client" and "By product" (`.pair`: side by side when there is room, at least
    500 px each): Delivered · On time (green ≥ 95%, amber ≥ 85%, red below) · Late · Median ·
    Promise ("{median slaH}h"); footer "All". These thresholds differ from the 98% target
    (observation).
  - "The {min(late,12)} worst overruns": # · Delivered · Order (client · product below) · Promise ·
    Took (red) · Over by (+hh, amber) · Where it went ("**{Stage}** took {h} against {budget}" + " +{n}
    more over", or "no single stage — a doc request held it"). Empty: "Nothing was late in this range.
    Pick a longer range above to look further back." Note: "Every late delivery is attributed to the
    stage that actually overran, not to whoever happened to be holding it at the deadline."
- **Focus `ontime` / `late`**: "The {n} that met the promise" (tightest margin first: "Tightest first —
  the ones at the top cleared by the smallest margin and are the ones to watch.") / "All {n} late
  deliveries" ("Worst overrun first, each attributed to the department that actually went over.").
  The table (`DeliveryRows`) has # · Delivered · Order · Client · Promise · Took · Outcome (a red chip
  "+{over}" or a green chip "{spare} spare") · Where the time went ("every department inside its
  budget" when none is over). On time note: "{t} of these cleared with less than 10% of the promise to
  spare. They are late deliveries that happened not to be." (`tightCount`: spare < 10% of the
  promise). Late note: "Attribution is by budget, not by who was holding it at the deadline."
- **Focus `spread`**: "How the {n} turnarounds are spread" / "A median of {med} against a mean of
  {avg}. When the mean sits above the median, a small number of very slow orders is pulling it —
  those are the ones worth reading." Card "Turnaround as a share of the promise": six BarRows for the
  bands taken/promise < 0.5 "under half the promise", 0.5–0.75 "50–75%", 0.75–0.9 "75–90%", 0.9–1
  "90–100%", 1–1.25 "up to 25% over", ≥ 1.25 "more than 25% over" (green below 1, amber at or above;
  right "{n} · {pct}%"). Note "Measured against each order's own promise, so a 48-hour full search and a
  4-hour rush can sit in the same bar." Then "Slowest first" (by share of the promise used).
- **Focus `worst`**: "{Stage} went over budget on {k} of {n} deliveries" / "That is {p}% — far
  enough above the other departments that it is worth asking whether the budget is right before
  asking anything of the people." Card "Who was on those stages": the top 10 people, amber bars,
  scaled to the top count. Note "Spread across the whole department, which is the signature of a
  budget that is too tight rather than a person who is too slow. **Adjust the split**" (→ Company ›
  Turnaround & SLA). Table "Every {Stage} overrun, worst first": # · Delivered · Order · Client · Took
  · Budget · Over by ("{r.rr}×", red over 2×) · Outcome (chip "Delivered late" / "Absorbed"). Note
  "{a} of these were absorbed by the buffer and the other departments. Overrunning is not the same as
  being late — but it spends the slack that covers everything else." (The banner copy is fixed, so it
  claims "far enough above" even when it is not — observation.)
- **Empty** (no delivery in range): "Nothing was delivered in this range." + `Back to the last 30
  days`.
- **Export** `on-time-…csv`: Delivered, Order, Client, Product, Promise hrs, Took hrs, Late (yes/no),
  "{Stage} hrs" for each stage (`reportCsv.ts:57-83`). The empty state still exports a header-only file.

### 4.4 By staff

`W/features/insight/reports/work/ByStaff.tsx`. **Job:** today's load per person, done against
pending. **Today only**; there is no day picker.

Data: `liveWork()` (`W/domain/orders/liveWork.ts:20-50`). Tasks are every stage of today's received
orders that has an assignee; a task is done when its stage index is before the order's current
stage; the hour is the order's arrival hour (ET). Each person row counts done, pending, total and
pct; `worked` = the people with at least one task, sorted by total.

- Embedded head "Staff workload", "Today's {n} orders across {p} people. Completed means that person
  finished their stage." Right side: select "Staff member" ("All staff — {p} people", or "{name} —
  {d} done, {p} pending").
- **Focus KPIs**: Stage tasks today ("across {p} people") · Completed ("{pct}% of the day") · Still
  pending (warn tone; "on someone's desk now") · **Nobody idle** (value = people holding pending
  work; "people with work in hand"; the title never changes even when someone is idle — observation).
- Default: table "Everyone — completed against pending": Staff (avatar → `/staff/{id}`; below,
  the availability word when not available) · Departments · Completed / pending (split bar + "{pct}%
  complete") · Done · Pending · Total. A row click opens that person. Empty: "Nobody has stage work
  today. People appear here as soon as the engine assigns them an order." Note "Green is completed,
  amber still pending. Click anyone for their orders." Then "By department": one KPI per stage ("{d}
  done · {p} pending"), each opening By department on that stage.
- **Person view**: `← All staff`; head "{name}" / "{departments} · target {cap} a day · {availability}",
  actions `Full profile`, the picker. KPIs: Assigned today ("of a {cap} target") · Completed ("{pct}%")
  · Pending ("still on their desk" / "nothing outstanding") · Room left (max(0, cap − day load);
  "at target" amber, or "before the target"). The day load is `dayLoadOf()`, which includes work
  carried in, so it can differ from Assigned. "By stage": a split bar per stage, "{done} / {pend}".
  "Their orders": pills All / Completed / Pending (urgent when pending) + "Search order number",
  "ⓘ Showing {s} of {t} stage tasks". Table: # · Order (client below) · Stage · Product · State ·
  Arrived · Status (Completed / Pending); a row click → the order. Empty: "Nothing {completed|pending|assigned} for {name} today." + " Pick All or clear the search to see every stage task." (when filtered) or " Stage tasks appear here as soon as the engine assigns them."
- **Focus `done` / `pend` / `all`** (`WorkFocus.tsx:213-241`): "The {n} stages finished today" / "The
  {n} stages still open" / "All {n} stage tasks today" + "One order passes through every department,
  so a single order appears once per stage. Grouped by person." One table per person: # · Arrived ·
  Order · Client · Stage · Status ("Completed" / "On their desk"). Note "Ordered by arrival time,
  because that is the order the engine placed them in."
- **Focus `idle`**: "{busy} of {roster} have work in hand" + "{i} finished everything assigned to them,
  or were never given any. Those are two different situations and the list separates them." / "Nobody
  is sitting without work." Table "Nothing on their desk — {i}": Person · Departments · Today ({tot},
  "{done} done") · Why ("{availability} — not eligible today" amber / "finished all {n} of theirs"
  green / "never given anything — capacity going unused" red). Table "Working now — {b}": In hand ·
  Progress. Note: "\"Nobody idle\" counts people holding unfinished work. Somebody who cleared their queue
  is not idle in any way worth worrying about — somebody who was never given any is."
- **Export** `staff-workload-…csv`: Staff, Completed, Pending, Total, % complete — always everyone,
  whichever person is selected (`reportCsv.ts:121-135`).

### 4.5 By department

`W/features/insight/reports/work/ByDepartment.tsx`. Today only.

- Embedded head "Department workload", "Today's {n} orders across {d} departments." Select
  "Department" ("All departments — {d}", or "{Stage} — {d} done, {p} pending").
- **Thin banner** (danger ⚠, when any department has ≤ 1 person available): "{A} and {B} has|have one
  person or none available" / "{Stage}: {m} member(s), {a} available today. … A department this thin
  stops the moment that person is away."
- **Focus KPIs**: Stage tasks today ("across {k} active departments") · Completed · Still pending ("in
  a queue right now") · Never placed (unplaced stages from `openExceptions()`; alert tone; "no one
  could take them" / "none").
- Default table "Every department — completed against pending" (minimum 1000 px): Department (bold;
  "exception branch" below when not auto-assigned) · People ("{available} / {members}", "available") ·
  Completed / pending (split bar, or "not auto-assigned") · Done · Pending · Unplaced (red) ·
  Capacity used (bar of the free members' day load against the sum of their targets: green up to 75%,
  amber over 75%, red over 90%, `W/domain/orders/metrics.ts:46-58`; "{used} of {cap}"). A row click
  opens the department. Empty: "No department has been set up yet. Add departments under Company,
  and their work appears here." Note: "Doc Req shows no tasks because it is an exception branch —
  work only enters it when an order needs a document, so it is never part of the automatic pass."
- **Department view**: `← All departments`; head "{Stage}" / "{m} member(s) · {a} available today ·
  {part of the automatic pass | exception branch, assigned on demand}". Banner when ≤ 1 available:
  "One person available in {Stage}" / "Nobody available in {Stage}" + "{name} — {availability}, …"
  + "If they are away, this stage stops." / "Anything needing this stage today has nowhere to go."
  KPIs: Assigned today · Completed · Pending ("in the queue" / "clear") · Never placed ("became
  exceptions" / "none") · Capacity used ("{cu}%", "{used} of {cap}" in the capacity colour). Table "Who
  is in {Stage}": Person (red availability word below when not available) · split bar, or "nothing
  assigned today" / "unavailable" · Done · Pending · Load ("{load} / {cap}"); a row click → By staff
  for that person. Empty: "Nobody belongs to {Stage} yet. Add people to it under Company → Staff so
  its stages can be assigned." "Orders at this stage": the same filter and table as the person view,
  but with an Owner column (avatar → staff page). For an exception branch the empty text is "{Stage}
  is an exception branch — work only arrives when an order needs it. Raise a document request on an
  order to send it here."
- **Focus `exc`** (`WorkFocus.tsx:55-111`): "{n} stage(s) the engine could not place" / "These are not
  lost — they are waiting for a person to place them by hand. Grouped by why, because each cause has a
  different fix." One section per cause, with an amber banner "What would clear these":
  | Cause key | Heading | Fix copy |
  | --- | --- | --- |
  | `capacity` | Everyone eligible was already at their daily target | Raise the target, add someone to that department, or accept the queue. |
  | `unavailable` | Everyone eligible was on leave or off shift | Cover, or a rule that routes elsewhere when a department is empty. |
  | `no-dept` | Nobody belongs to that department | Add a member, or the stage cannot run at all. |
  | `self` | The only person free had already done the paired stage | Self-review is blocked, so the work waited rather than being checked by its author. |
  | `coverage` | Nobody covers that county or product | Widen somebody’s level, or hire for the place the work keeps arriving from. |
  Table: # · Order · Stage · Client · What happened. Note "Every one of these arrived today and found
  no home. The Assignment screen shows the full decision trail for any of them." (There is no link to
  Assignment from here.)
- `done` / `pend` focus views are grouped by department, with a "Who has it" column.
- **Export** `department-workload-…csv`: Department, Completed, Pending, Total, % complete.

### 4.6 Quality (seed)

`W/features/insight/reports/quality/*`, domain `W/domain/quality/quality.ts`. A segmented control,
"Quality view": `The scores` | `How scoring works`.

**Definitions** (single source, `web/CLAUDE.md` §6):
- Scale 1–5, **1 is worst**: 1 Critical (red) · 2 Non critical (amber) · 3 MIS (amber) · 4 Average
  (blue) · 5 Good (green) (`QC_SCALE`, `quality.ts:163-169`).
- Three criteria: Accuracy "Do the typed values match the instrument?" · Completeness "Is every
  required section present?" · Formatting "Dates, names, money and recording references to the
  client format" (`quality.ts:188-196`).
- A **rating** = one QC check on a Search or Typing stage. `avg` = the mean of its three marks.
  **Defect** = any mark ≤ 3. `crit` = the lowest criterion when any mark is < 5
  (`W/domain/orders/ratings.ts:109-127`).
- **QC average** = the mean of `avg` over ratings, `null` when there are none, printed "—"
  (`qcAverage` / `averageText`, `quality.ts:98-101`). A person's **Quality** `o` = (Σacc + Σcomp +
  Σfmt) / (3 × count) (`quality.ts:133-155`).
- **Reasons** count a note only where a mark was lost (`reasonCounts`, `quality.ts:157-161`).
- **Opportunities** = deliveries × 2 (one Search check and one Typing check each). **Rated** % =
  ratings / opportunities (`qcStats.ts:5-14`). **Spread** = the number of distinct rounded `avg`
  values.
- **Time against budget** (`stageWorkOf`, `quality.ts:36-96`): for each delivery and each stage with
  a named worker and a budget, ratio = hours / budget, over = hours > budget. Per department: rate =
  % of stages inside budget. Per person: onBudget %, median ratio, causedLate (over on a late order),
  **expected** = the weighted mean of the department rates over the stages they worked, **vsPeers** =
  onBudget − expected (points), **erratic** = median ratio ≤ 1.02 and onBudget < 65.
- **Standing** (`quality.ts:103-120`): clean = o ≥ team − 0.03; quick = vsPeers ≥ −5.
  "Fast and clean" (green) "Hits the budget and the quality bar. Nothing to do." · "Careful but slow"
  (amber) "Quality holds up; the time does not — and not just because of the stages they are given,
  since this compares them with others doing the same ones." · "Quick, but marks come off" (amber)
  "Faster than their peers and below the quality line — the classic trade, being made without anyone
  deciding to make it." · "Behind on both" (red) "Below the quality line and over the budget. This is
  the one to look at first."
- **Weak department** = a department rate below 70% (`qcStats.ts:16-19`).

**The scores** (range bar *with* Custom: two date pickers "From" / "to" in ET, limited to the last 90
days up to `now()`; if from > to the other end is moved to match, `range.ts:57-65`):

1. Amber banner ★, title "These scores are not separating anyone" (spread ≤ 2) or "Coverage is the
   weak point, not the scale". Body "{cover}% of the work in this range was rated at all, and the
   average is {avg} out of 5{ with almost no spread}. A measure where everyone is near-perfect ranks
   nobody." / "Making a rating mandatory before delivery, and scoring three criteria instead of one,
   fixes both." Action `How scoring works`.
2. Focus KPIs: Delivered ({n}; "last 30 days") · Rated ({cover}%, amber below 90; "{r} of {opp}
   checks") · Average score ({avg}, amber when spread ≤ 2; "no spread" / "{s} distinct levels") ·
   Defects logged (alert tone; "a 3 or below on any criterion").
3. Default: card "By person" ("{n} rated in this range · click a row for the detail"). The matrix
   (minimum 860 px) has Staff (plus a neutral chip "no longer here" when the name is not on staff) ·
   Rated · Defects (amber) · Quality (2 decimals) · Stages (stage tasks in range) · On budget ("{x}%",
   green when vsPeers ≥ −5, amber ≥ −15, red below; "peers {e}%" below) · vs budget (median ratio
   "{r.rr}×", green ≤ 1) · Standing chip + "›". Header tooltips: "Stages of work they did in this
   range", "How often they finished inside budget, next to what others doing the same stages manage",
   "Median time taken as a multiple of the budget". Rows sort by ratings, descending; a row click
   opens the person. Footer "Everyone": total ratings, defects, team average, total stages, team
   on-budget %, median ratio.
4. Amber banner ◷ "Neither column ranks people on its own": "Quality runs {lo} to {hi} — a spread of
   {d}, which is noise. Against peers on the same stages, hit rates run {min} to +{max} points, and
   only {names} sit(s) meaningfully below. | nobody sits meaningfully below. Raw on-budget percentages
   would have been unfair — somebody doing Search is judged against a department that misses {x}% of
   the time, somebody on RTS against one that almost never does. The peers figure corrects for that."
   ("Meaningfully below" = vsPeers < −5.) The "+" is written before the max even when it is negative
   (observation).
5. Danger banner ⚑ (when a department is weak): "{Stage} is missed by everyone {x}% of the time · …" /
   "When a whole department misses its budget this often, it is the budget or the staffing that is
   wrong — not the people in it. No amount of coaching moves a number that everyone shares." / "Either
   widen {Stage}'s share of the clock, or put more people in it." Action `Stage budgets` (when the
   Company page can be opened).
6. Note: "Every figure is computed from the {n} ratings in range, so the table and the four cards
   above cannot disagree. Somebody who has left the company still appears against the work they did
   — the name is recorded on the rating, not looked up afterwards."

Focus views (`QcTeamFocus.tsx`; banner "{from} to {to}. The rest of the report is hidden while you
are looking at this."):
- `delivered`: "The {n} deliveries behind that number" / section "Delivered — {n}, of which {l}
  late". Table: # · Date · Order · Client · Promise · Took · Outcome (Late / On time) · Rated ("both
  checks rated" green / "1 of 2 — {Stage} only" amber / "neither check rated" red). Note "Two checks
  are expected on every delivery — one on the search, one on the typing. The right-hand column is
  where the {cover}% coverage figure comes from."
- `unrated`: "The checks that were never filled in" / "{g} checks were never filled in". Danger
  banner "This is the gap, and it is bigger than any score on the page": "{g} of {2n} checks have no
  rating at all. Nothing was recorded, so nothing can be reviewed — and every average on this report
  is drawn from the {cover}% that were. Making a rating mandatory before an order can be marked Sent
  closes this without asking anyone to work differently." Card "Whose work went unchecked": the top
  12 workers, amber bars. Note "Spread fairly evenly, which says the gap is a process problem rather
  than one person being skipped. **The rule that fixes it**" (→ How scoring works). The copy is fixed
  whatever the spread is (observation). Table "Every unrated check": # · Delivered · Order · Client ·
  Stage · Whose work.
- `spread`: "Every mark that made up that average" / "Every one of the {m} marks behind {avg}". Card
  "How the marks fall" (`MarkSpread`): five BarRows for 5 → 1, each labelled with its scale chip
  ("5 · Good"), green for 4–5 and amber for 1–3, right "{n} · {pct.1}%". Note "**{p}% of all marks are
  a 5.** An average built from that cannot rank anyone — the question is not who scores lower, it is
  whether raters are willing to give a 3." Card "Everyone, best to worst — and how little separates
  them": a dot plot. Each person's dot sits at (o − lo) / (hi − lo) across the width, at 50% when
  all are equal, with the value on the right. Note "The dots span the full width, but the scale
  underneath runs only from {lo} to {hi}. Stretching a {d} range across a chart is how a flat measure
  gets mistaken for a meaningful one."
- `defects`: "All {n} defect(s) in this range" / "What the {n} defect(s) was|were". Card "Grouped by
  reason": rows with ⚑ (seen more than once; "seen {n} times across the team — worth fixing in the
  process, not with one person") or ·. Table: # · Date · Order · Who (link to the person, "by {rater}"
  below) · Stage · Marks · What the rater said (the note, or "no reason recorded", with the
  criterion below). Empty: "No defects were logged in this range — every mark was a 4 or 5. Pick a
  longer range above to look further back." Note "Click a name to see everything about that person.
  A reason appearing more than once is a process problem — the same mistake made by different people
  is not a coincidence."

**Person detail** (`QcStaffDetail.tsx`; it replaces the tab body and keeps the range bar):
- `← Everyone`. With no ratings in range: "**{name}** has no ratings in this range. Widen the range,
  or check whether their work is being rated at all."
- Header card: avatar and name (both → `/staff/{id}` when on staff), "{departments | no longer on
  staff} · {n} ratings · {range label}", `Full profile`. A standing strip (tinted green, red or amber)
  with chip + sentence + "Quality {o} against a team {avg}, and inside budget on {x}% of {c} stages —
  a median {r}× the time allowed." A gap strip: "=" grey when |gap| < 0.05 ("Indistinguishable from
  everyone else"), ▾ amber ("{g} below the team average"), ▴ green ("{g} above the team average");
  detail "{o} against {avg} across everyone. " + (|gap| < 0.15) "On a scale where almost every mark is
  a 5, a gap this small is noise — read the reasons below, not the number." / (below) "Large enough to
  be worth a conversation, if the reasons below show a pattern." / (above) "Consistently clean work in
  this range." + (fewer than 20 ratings) " Only {n} ratings, so treat all of this as indicative."
- Focus KPIs: Quality · Defects ("a 3 or below") · Inside budget ("{x}%", amber below 70; "{k} of {c}
  stages" or "no stage work in range") · Late deliveries they overran on ("their stage went over on a
  late order"). The focus banner reads "Everything above is unchanged — only the list below is filtered."
  - `defects` → `QcDefects`: a "By criterion" chip row ("{criterion} · {n}"; red when > 1). Then a
    card list (capped, with "Show all"), one entry per defect: ⚑ (red when any mark ≤ 2), the note
    or "No reason was recorded", "{Criterion} scored {v} — {word}", the order, "{client} · {product} ·
    {stage}", "{date} · rated by {rater}", and the three marks. Note "A defect is any criterion scored
    3 or below. The bold line is what the rater wrote — that, not the number, is the thing worth acting on."
  - `over` / `late` → `QcOverBudget`: Delivered · Order (with "delivered late" / "still delivered on
    time") · Stage · Took · Budget · How far over ("{r}× · +{h}"). Notes as in the code.
- Default body: "Where the marks come off" (a BarRow per criterion = ratings that lost a mark on it,
  amber for the top one; right "{avg} · {n}"; "**{criterion}** accounts for {p}% of the marks lost —
  that is the thing to coach, not the average." when it lost ≥ 2) beside "Spread of individual marks"
  ("{m} criterion marks across {r} ratings.", MarkSpread person mode, "Counted per criterion rather
  than per rating, so a single order can contribute a 5 and a 3."). "Who did the rating" (a BarRow per
  rater, "{c} · avg {a}"; a note on rater disagreement when the averages differ by more than 0.2).
  "Why the marks came off — most common first" ("happened {n} times in this range — a habit, not a
  slip" / "once"). "Time against the budget, department by department" (`QcStaffBudget`: per stage,
  the median ratio on a 0–2× scale with the budget marker at 1×, amber when > 1, "{r}× budget · over on
  {k} of {n}" amber when over 30%; a narrative note chosen by erratic / ratio > 1.05 / vsPeers ≥ 5 /
  otherwise). "Late deliveries where their stage overran" (at most 10). "Every rating in range"
  (`RatingsTable` with legend, defects highlighted).

**How scoring works** (`QcScoringConfig.tsx`): note "How work is checked, and what a score is allowed
to mean." Card "Rating scale" ("Note the direction: **1 is the worst outcome and 5 the best** — the
opposite of what most people assume, so the word is shown next to the number everywhere it
appears."), one row per score with "blocks delivery until resolved" (1), "logged as a defect"
(2–3) or "passes" (4–5). Nothing in the web enforces "blocks delivery" for a 1 (observation).
Card "What gets scored" ("One number couldn't say *what* was wrong. Three can."). Card "Rules": five
checkboxes, saved at once; a refusal goes to a toast ("Changing how QC is scored needs the “all”
capability…"):
| Key | Rule | Enforced where |
| --- | --- | --- |
| `mand` | A rating is required before an order can be marked Sent | `W/domain/orders/ratings.ts:59`; backend `rating_required`, default on |
| `self` | A person cannot QC a stage they performed | always enforced (`wouldSelfReview`), whatever the toggle |
| `note` | A score of 1 or 2 requires a comment | read for display only; not checked by the web or the backend (observation) |
| `see` | Scores are visible to the person rated | when off, hides scores on My work and How I'm doing (`MyWorkPage.tsx:75`, `MyPerformancePage.tsx:61`) |
| `field` | Defects also attach to the field and page | descriptive only |
Each rule's description is in `quality.ts:206-242`. When any rule is off, an amber banner "{n} rule(s)
is|are off, and each has a cost" joins the cost sentences. A closing amber banner "Worth deciding what
a rating is for": "Today it is 67% coverage and almost every score is a 5, which means it isn't
separating anyone. Coaching, pay, or a filing requirement — the answer changes whether the person rated
should see it, and whether raters will ever give a 3." The 67% is hard-coded (observation).

**Export** `quality-…csv`: Date, Order, Client, Product, Stage, Worked by, Rated by, Accuracy,
Completeness, Formatting, Defect, Reason — the ratings in range.

### 4.7 Quality (server component, unreachable)

`ServerQuality.tsx` renders only when `useOrderBook().server` is true *inside* the seed `Reports`.
But `ReportsSwitch` shows the server report page whenever that flag is true
(`ReportsPage.tsx:168-171`), so this component never mounts on `/reports`. For the record, it would
show: a Period control (All time / Last 30 days / Last 90 days, counted from `wallNow()`); KPIs Rated,
Average score ("out of 5 across every rating"), Defects ("{rate} of the ratings"), Rating before
sending (Required / Optional / —; "A score of {n} or below on any criterion counts as a defect.");
tables By department, By person and By client (Rated, Defects, Defect rate, Accuracy, Completeness,
Formatting, Quality); without `quality.view`, "Team quality is not shown to this account"; on error
"The quality figures could not be read from the server" / "Reload to try again."; and the note "Every
figure is computed by the server from the ratings in the period. Time-against-budget and the QC log
are not on the server yet, so they are left out." Unresolved: a designer should not draw it until
the wiring is decided.

### 4.8 Money (`pricing`)

`W/features/insight/reports/money/*`. Seed invoices in the invoice store, all time; no range.

- KPIs: Billed ("{i} invoices · {o} orders") · Paid (green; "{round(paid/billed×100)}% of what was
  billed") · Still owed (amber when > 0; "billed and not yet paid") · Overdue (red, alert tone; "past
  the client’s terms").
- "By month" (sorted by month index): Month · Invoices · Orders · Billed · Paid against it · Still owed
  (amber, "—" when 0) · Overdue (red) · Payroll cost (₹, company cost for that pay month, "—" when there
  is no payroll month). Note: "“Paid against it” is what has been paid on that month’s invoices,
  whenever it arrived — the register records how much of an invoice is paid, not the day the money came
  in. Payroll cost is in rupees and billing in dollars, so there is no margin here until an exchange rate
  is set." Empty: "No invoices have been raised yet, so there is nothing to total by month. Invoices
  raised on the Billing screen appear here."
- "By client" (by billed, descending): Client · Invoices · Orders · Billed · Paid · Still owed ·
  Overdue. Empty: "No client has been invoiced yet. Raise invoices on the Billing screen and each client's
  totals appear here."
- Rules (`money.ts:15-22`): owed = Σ balance; overdue = Σ balance of invoices with status `overdue`;
  rounded to cents. USD through `money()`, INR through `inr()`.
- **Export** `money-by-month-…csv`: Month, Invoices, Orders, Billed, Paid against it, Still owed,
  Overdue (no payroll column).

### 4.9 Server mode — `ServerReports`

Used when the orders group answers from the backend (`useOrderBook().server`).

- Page head: the same title and subtitle. Actions: a select "Export format" (CSV / XLSX) and `Export`
  ("Preparing…" while busy).
- Tabs, in this order, filtered by capability (`reportTabs.ts:7-17`): Received (`received_delivered`)
  · Turnaround · By staff (`productivity`) · Aging · SLA breaches · Quality (`quality.view`) · Money
  (`revenue`, `pricing`). Assigned and By department do not exist on the server. No URL parameter
  is honoured; the first tab is selected.
- Each tab is one generic table (`ServerReport.tsx`): a neutral banner "{since} to {until}, grouped by
  {group}." (raw ISO dates and the raw group key — observation), then a matrix (minimum 640 px) built
  from the server's columns. The first text column is bold, numbers are right-aligned, and a totals row
  is bold. Cell formats (`reportTabs.ts:19-26`): empty → "—"; `bps` → "{x.x}%"; `money` →
  "$1,234.00"; `hours` → up to 2 decimals, no unit; `count` → thousands separators; `score` and
  `text` as sent. Loading: "Loading the {title} report…". Error: "The {title} report could not be
  loaded — {message}" + `Try again`. Empty: "No rows between {since} and {until}."
- The web sends no window, group or filter, so every tab is the backend default: the **last 90 days
  ending today in the staff time zone**, and the first grouping (`B/reports/rules.py:67-75,90-131`):
  | Tab | Default grouping (others the API allows) | Columns | Rules (`B/reports/builders.py`) |
  | --- | --- | --- | --- |
  | Received | day | Day · Received · Delivered · Delivered late | received excludes canceled; delivered = Sent with a delivery stamp in the window; late = delivered after due (94-138) |
  | Turnaround | client (product, stage) | Client · Delivered · Late · On time (bps) · Average hours taken · Average promised hours | the total row recomputes on time from the totals (152-196); by stage: Stages finished, Average hours taken (199-227) |
  | By staff | staff | Staff · Stages finished · Orders touched · Average hours per stage | credited to the stage's finisher; total has no orders-touched figure (230-265) |
  | Aging | bucket | Age · Open orders · Past due · Open value (`pricing` only) | open = not Sent or Canceled; age in whole days since received: under 1, 1–2, 2–3, 3–7, over 7; past due = not paused and due before now (358-391). Bucket keys print raw ("under_1_day" — observation) |
  | SLA breaches | day | Deadline day · Delivered late · Still open and past due · Breaches · Average hours late | only days with a breach appear (394-441) |
  | Quality | staff (stage) | Staff · Ratings · Accuracy · Completeness · Format · Defects · Defect rate | by the person rated; a defect is decided at rating time (268-319) |
  | Money | client (month) | Client · Orders delivered · Revenue | the fee of Sent orders delivered in the window; months in the staff zone (322-355) |
  Every report counts only the orders the caller may see (`visible_order_ids`).
- **Export (server)** (`useServerExport.ts`): `POST /reports/exports/add {kind, format}` → poll
  `GET /reports/exports/{id}` every second, up to 60 times → download `/reports/exports/{id}/file`.
  Toasts: "{filename} downloaded" (+ " {note}"), the server's error or "The export failed. Try again.",
  "The export is still being prepared. Try again in a minute.", "The export could not be made. Try
  again." Backend rules: needs `reports.export`, which is blocked during a support session
  (`BLOCKED_IN_SUPPORT`, `backend/src/titlecrm/core/context.py:18-34`); at most 5
  queued per person in 15 minutes ("Wait for your earlier exports to finish."); files over 5 MB fail
  ("The export is too large. Narrow the dates or filters."); kept 7 days ("This export has expired. Make
  a new one."); XLSX falls back to CSV with the note "Spreadsheet files are not available on this
  server, so this is a CSV file."; the file name is `{kind}-{since}-{until}.{ext}` (aging:
  `aging-{date}`); a download is refused if the person has since lost `pricing`, `orders.view.all` or
  `quality.view` ("You no longer have the permissions for this file.") (`B/reports/service.py`,
  `jobs.py`, `files.py`, `queries.py:279-300`).

### Seed against server — differences a designer must know

| Topic | Seed (web) | Server (backend) |
| --- | --- | --- |
| Report window | per tab: a day picker (Received/Assigned), today (work tabs), 7/30/90/month/custom (Turnaround, Quality), all time (Money) | fixed 90 days to today, staff zone; the API allows up to 366 days but the UI sends none |
| On-time target | 98% constant | the company's `target_bps` (dashboard only) |
| Turnaround attribution | per-stage budget overrun, median-based | averages only; no budget attribution |
| Quality | coverage, standing, time against budget, reasons, rater view | counts and averages only; the server component is unreachable |
| Export | CSV in the browser, ungated | queued CSV/XLSX, `reports.export` |
| Money | invoice register, billed/paid/owed, payroll ₹ | revenue = fees of delivered orders (staff-zone month), not invoices |
| Link checks | "Run" flips unchecked → ok; every 1–14 days | real HTTP check, nightly 02:00 ET; slow > 5 s |

---

## 5. Redesign notes

### Observed friction (observations, not decisions)

1. The Reports URL follows only the first load: changing a tab, day, range, focus or person does not
   update it, so a view cannot be shared or bookmarked, and Back leaves the page.
2. Focus cards behave like toggles but look like KPI cards; the only hint is "· click to see". The
   rest of the report disappears while one is selected.
3. Counties can be exported only through the "Import CSV is not available" modal, and the export
   holds just the filtered rows.
4. A 403 on counties shows "No counties on file yet. Add the first county…", which hides the real
   cause (no `counties.view`).
5. Link monitor server ages run against the pinned clock (§3 States): "0 days", "today", never "due".
6. Raw keys reach the screen: "Notifying **leads**", "grouped by day", "under_1_day", "search_qc",
   and ISO dates on the server report banner.
7. Link times print ET on the page and IST in the alert for the same check.
8. "every 1 days" on the server; the "Nobody idle" card title never changes; Assigned's day picker
   counts received orders, not assignments.
9. The Doc Req column on Received is always empty; the copy says "usually".
10. Hard-coded copy can contradict the data: "67% coverage", "Spread fairly evenly…", "far enough above
    the other departments…", and the "+" before a negative peers maximum.
11. Several thresholds sit side by side: on-time 98% (KPI), 95/85% (client/product tables), 25% (stage
    bar amber), 90% (rated), 70% (inside budget, weak department), −5/−15 (peers), 0.05/0.15
    (person gap), capacity 75/90%.
12. The link type "Required" flag, the QC rules `note` and `field`, and the `self` toggle (self-rating
    is always blocked) look enforceable but change nothing; "1 blocks delivery until resolved" is not enforced.
13. Tables carry fixed minimum widths (640–1000 px), so on a phone they scroll inside their own box.
14. Reports Export is not gated by `export`, though that capability exists.

### What a redesign MUST preserve

- **Capability gates exactly as in §1:** county edits `all` / `counties.manage`; link types `config`
  and seed only; Reports `all`; Money and every `$` figure (the Received Value column) behind
  `pricing` (`npm run check:pricing` signs in as a lead and fails on any `$`). A hidden control is
  not the rule: writes still return the refusal sentence, and non-editors still see it in the footer
  note and on the Link monitor schedule card.
- **Status vocabulary and meaning:** the seven link states, their words and their tone family;
  "broken" = broken, moved, login required or slow; "missing" ≠ "never checked". The sidebar badge
  counts failing links, and no badge shows at 0.
- **Explain, don't hide:** each failing link shows what happened, since when, when it was last checked
  and how fast it answered; "What counts as broken" stays; each unplaced stage shows its cause and fix;
  each late delivery is attributed to the stage that overran, not to whoever held it.
- **Confirmations with consequence copy:** removing a county (the links lost and the intake warning)
  and removing a link type (addresses discarded; the last type cannot be removed).
- **The drill-down contract:** every KPI that drills down opens a filtered list with `Back to the
  report`; a card with 0 cannot be clicked; the deep links (`tab`, `sw`, `dw`, `focus`, `f`) keep
  working from the dashboard, Orders and a person's page.
- **Formulas, not just numbers:** opportunities = deliveries × 2; defect = any mark ≤ 3; QC average
  `null` → "—"; peers-adjusted on-budget; standing quadrants; median not mean for turnaround; the
  spread bands as fractions of each order's own promise; capacity colour bands.
- **QC scale direction** (1 worst, 5 best) with the word next to the number everywhere.
- **Time:** the zone on every time ("ET" on arrival hours and check stamps); the range line "Showing
  {from} to {to} — every figure below follows this range. History goes back 90 days."; figures pinned to
  `now()` on seed.
- **Phone:** nothing scrolls the page sideways; matrices keep the row name as the pinned first column;
  BarRows wrap the bar under the label; 24 px minimum targets (44 px in the bottom bar); WCAG 2.2 AA in
  light and dark.
- **Server honesty:** server-only tabs (Aging, SLA breaches) and seed-only tabs (Assigned, By
  department) stay distinct; anything not on the server is left out with a note, never mixed with seed.

### Unresolved gaps

- Server Quality on `/reports` is unreachable (§4.7); decide whether the server Quality tab should be
  `ServerQuality` or the generic table.
- Server link ages and due need `wallNow()` (§3); the web and the backend disagree on the grace.
- No server UI for report windows, groupings, or client/product filters, though the API supports them.
- Export file names use `now()` instead of `wallNow()` (contrary to `web/CLAUDE.md` §1).
- The `export` capability is unused by the web.
