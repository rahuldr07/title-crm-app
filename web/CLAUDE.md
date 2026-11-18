# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in `web/`,
the front end of this repository (the root `CLAUDE.md` maps the rest).

# Title CRM — the rules that are not local

An implementation of the Claude Design "Title CRM 897": one application for a US
title-abstracting vendor's production pipeline, workload assignment, invoicing,
HRMS for an offshore team in India, county coverage, reports and configuration.
There is no other documentation in `web/` and no comments in the code, so
this file carries the product rules and the seven invariants that hold across
files — nothing in the file you are editing will tell you about them.

## The product rules

- **The production seat comes first.** Staff work a queue for a full shift; admin
  density never costs them legibility.
- **WCAG 2.2 AA is a hard floor** on every screen, and **phone width is real**: no
  screen may scroll sideways as a page.
- **Explain, don't hide.** Every exception, refusal and "late" names its cause and
  the fix.
- **Rules are structural.** A rule is checked where the write happens, not only in
  the control that should have prevented it.
- **One record, many views.** A personal view and a company view read the same
  data and narrow to the caller.
- Money is USD on the client side and INR on the staff side; staff read times in
  IST, clients in ET, so every time on screen carries its zone.

## Running

```bash
npm run dev                              # front end on :5173, seed data, no database needed
npx vitest run tests/repo/paths.test.ts  # one test file
```

The API side:

```bash
cp .env.example .env      # the two database URLs and BETTER_AUTH_SECRET
npm run db:push           # tables, as the owner
npm run db:rls            # app_user and row-level security
npm run db:seed           # workspaces, people, counties, catalog; every person can sign in
npm run server            # API on :8787, proxied from the dev server at /api
```

There are two connection strings on purpose. `DATABASE_URL` is the owner, which
bypasses row-level security, and is used only by `db:push`, `db:rls` and
`db:seed`. `APP_DATABASE_URL` is `app_user`, which owns and bypasses nothing, and
is the only one the server uses; the server refuses to start if its role would
bypass the policies. Seeded accounts sign in with any seeded email and the
password `titlecrm-dev`. Without a database the build signs in on seed data
(`VITE_DEMO_IDENTITY`, `src/shared/lib/demo.ts`), which checks no password and
must be off before real records are connected.

## Gates

```bash
npm run lint        # eslint . --max-warnings 0
npm run typecheck   # tsc -b
npm test            # vitest run: the repository and domain rules in tests/
npm run build       # tsc -b && vite build
npm run knip        # knip
```

All five must pass. CI runs the same five scripts rather than the commands
behind them, so a script and CI cannot drift apart
([`.github/workflows/ci.yml`](../.github/workflows/ci.yml), which runs from `web/`).

CI's browser job first holds the build to the bundle and lab-vitals budget in
`scripts/budget.mjs` (`npm run budget`). It then serves the build
(`npm run preview`, :4173) and runs these
scripts against it: `npm run smoke` (every route, as an admin; its themes are under Keyboard, theme and phones),
`npm run check:pricing` (invariant 6), `npm run journeys`
(`scripts/journeys.mjs`) and the four `npm run flows:*` scripts
(`scripts/flows-{orders,billing,hr,setup}.mjs`, every business flow end to end as
its real role-holder at 1440 and 390 px, against `PREVIEW_URL`). The journeys are a journey per role — staff open an order from their
queue and find no `$`, a lead reassigns a stage and sees the exception count
fall, an admin searches the palette and saves a new lead and a new order. All
of them block `/api/*` (smoke through `SMOKE_DEMO=true`), so they sign in through
the demo identity on seed data (`VITE_DEMO_IDENTITY`, set in `.env.production`)
whether a server is up or not: the sign-in form speaks the FastAPI contract, and
`web/server` has no `/api/auth/*`, so it answers 404 and the form never falls back.
They find everything by role and name, so a change that renames a control or
reshapes a step they walk updates `journeys.mjs` in the same commit.

`typecheck` is `tsc -b`, and all three project configs set `noEmit: true`
(`tsconfig.app.json`, `tsconfig.node.json`, `tsconfig.test.json`). Keep it
that way. A stray `.js` emitted beside a source
file wins Vite's resolution over the `.tsx` it was built from, so the app serves
the stale copy and every later edit looks like it did nothing — which is why
`.gitignore` ignores compiler output under `src/`, `server/`, `api/` and
`tests/`. The reason lives here, because `.gitignore` may not carry a comment.

## 1. Time is read through `now()`

```ts
import { now } from '@/shared/lib/clock'
```

`new Date()` and `Date.now()` are lint errors, matched by selector, with the
message naming the replacement (the `no-restricted-syntax` block in
`eslint.config.js`).

Everything dated measures against that one instant: every countdown, overdue
flag, SLA checkpoint, ageing figure and payroll period. It is pinned to
`SEED_NOW` — Mon 3 Aug 2026, 5:30 PM, the end of the working day the design
shows (`src/shared/lib/clock.ts`) — which is what makes the figures on screen the
design's figures, and makes them reproducible in a test. More than 50 modules
under `src/` read it.

The rule is enforced because it was once only documented. The payroll screen drifted
back to the wall clock, so approving a run stamped it with a date the rest of
the register disagreed with, and the stamped value could not be pinned in a test.

`new Date(2026, 7, 3)` with arguments is fine, and is how seed dates are written
— the selector rejects only the zero-argument form and `Date.now()`.

The restriction is scoped to `**/*.{ts,tsx}`, so the `.mjs` scripts are outside
it by file type. Three paths are exempted explicitly, each in its own config
block: `clock.ts` and `main.tsx` drop only the clock selectors and keep the
dynamic-`import()` boundary selectors that share `no-restricted-syntax` with
them (invariant 7), and the server keeps only its own dynamic-import selectors:

| Path | Why |
| --- | --- |
| `src/shared/lib/clock.ts` | where the clock is defined |
| `src/app/main.tsx` | the entry point, the one place allowed to read the wall clock once the application stops running pinned. It holds no clock call today. |
| `server/**/*.ts` | the server has no seed clock to pin |

`clock.ts` also exports `wallNow()`, the real wall clock, and it is the second allowed point. Use it
only for what the server decides against its own clock while connected: the quality period windows
(`windowOf()` in `src/domain/quality/qualityView.ts`, so "Last 30 days" counts back from today and not
from 3 Aug 2026, which would hide every rating after the pinned day — My performance and Reports › Quality
read it), the Reports server tabs' date window (`reportWindow(days, istToday())` in
`src/features/insight/reports/server/ServerReports.tsx`), the India-date windows of Attendance, Leave,
Payroll and Recruitment on the server (`istToday()` in `src/domain/attendance/useAttendanceServer.ts`,
invariant 3), the new order's due preview, and the names of exported files. Everything the seed draws stays on `now()`, because the design's figures are
pinned to it. Reaching for `wallNow()` anywhere else breaks the reproducible numbers, so a new use needs the
same reason: the figure is computed by the server, not the seed.

The company's SLA-clock
setting is `setSlaClock()` in `src/domain/assignment/turnaround.ts` and has nothing to
do with this one.

## 2. The tokens are the visual contract, and the kit draws with them

There are three stylesheets, and they stay three:

- [`src/styles/tokens.css`](src/styles/tokens.css) is the contract: every
  colour, radius, shadow, space, size, face, duration and z-index as a custom
  property. The colours are one block per theme, keyed by `data-theme` on
  `<html>` (Day is also `:root`), and every block defines the same carriers:
  `--background`, `--card`, `--surface2`, `--surface3`, `--border`,
  `--control`, `--foreground`, `--ink2`, `--placeholder`, `--primary` and
  its partners, the `-solid` / `-soft` / `-text` trio of each state and of the
  six stage hues, `--scrim`, `--shadow-float`, `--shadow-modal`. The scales
  are on `:root`, with `:root[data-text="large"]` and
  `:root[data-density="compact"]` changing them. Below the themes, one alias
  block on `:root, [data-theme]` keeps the old kit's names (`--muted`,
  `--input`, `--destructive-strong`, `--sidebar-*`, `--hero-*`, `--band` …)
  pointing at the new carriers, so the kit and the screens draw in every
  theme before they are restyled; step 2 of the redesign deletes the block
  once no rule names an alias. Last comes the Commitment report's own copy of
  the old tokens and fonts on `[data-look="classic"]` and
  `main:has([data-look="classic"])`, light, with its dark values under the
  four dark theme ids. It sits in the `base` cascade layer.
- [`src/styles/kit.css`](src/styles/kit.css) is the component kit, the `tf-*`
  classes ported from `docs/redesign/design-system` (`components.css`) and
  extended where a screen needed a piece the design system lacks (the stage
  pipeline, the toaster, the calendar). It sits in the `design` layer and draws
  only with tokens.
- [`src/styles/index.css`](src/styles/index.css) holds Tailwind, the `@theme`
  map that names the tokens for the utilities, a compact element reset, the
  fonts, and the few rules that are the app's own and not a kit component: the
  signed-in and signed-out cards (`.si-*`, `.so-*`), the stage-budget slider
  rows (`.sharerow`), `BarRow` (`.barrow`), the two-card `.pair`, the boot
  screen and the print sheet.

A colour, radius or shadow changes by changing its token, never by a new
literal in a rule or a component. The old `design.css` and its compatibility
aliases (`--brand`, `--gr`, `--hair`, `--flag`, `--sh1`, `--r-md`, `--t-small`
and the rest) are gone; `tests/repo/classes.test.ts` fails when a `var()`
names a custom property that no stylesheet or inline style defines, and when a
`className` names a kit, sign-in or state class (`tf-*`, `si-*`, `so-*`,
`is-*`, or an old `design.css` name) that has no rule. Tailwind utilities are
not checked there; a utility on a token is the way to style a one-off.

**Radii are six**: `--radius-xs` 6 px, `--radius-ctl` 12, `--radius-card` 18,
`--radius-sheet` 24, `--radius-dialog` 28 and `--radius-full` (`rounded-xs`, `rounded-ctl` …
`rounded-full`). The kit still draws with the legacy names until step 2 removes them:
`--radius-sm` is `--radius-xs`, and `--radius-md`, `--radius-lg`, `--radius-xl` and
`--radius-2xl` are `--radius-ctl`, so on screen there are still three sizes. Use 12 px (`md`/`lg`/`xl`) for anything
seen as a control or surface (button, input, trigger, tab, card, panel, table, menu, popover,
dialog, toast), 6 px (`xs`/`sm`) for small things inside them (checkbox, tag, kbd, add-on, menu
item, focus outline) and `full` for pills, avatars, count badges and switches. The classic
wrapper pins the old sizes in `tokens.css`, and `[data-look="classic"] :is(.tf-zone, .tf-option, .tf-menu__item)` keeps
their old step (the rule moved them to 6 px). A portalled popup, menu, tooltip or dialog escapes the wrapper, so the primitives
read `useLook()` (`shared/ui/look.ts`, provided by `page(load, 'classic')`) and set `data-look` on
their content. The one corner off the three sizes is `.tf-panel__head`'s 11 px (the panel's 12 px
minus its 1 px border), which draws as 12 px. **Shadows are two**, set per theme:
`--shadow-float` (raised over the page: menu, popover, tooltip) and `--shadow-modal` (dialog and
sheet), plus the focus halo `shadow-ring` (`--focus-ring-input`); nothing has a shadow at rest.
The legacy names stay until step 2 removes them: `--shadow-xs` and `--shadow-sm` are
`0 0 #0000` (not `none`, which would void a comma list such as a hairline plus a shadow),
`--shadow-md` and `--shadow-lg` are `--shadow-float`, `--shadow-xl` is `--shadow-modal`. Tailwind's own radius and shadow
steps are reset in `index.css` (`@theme inline reference`, `--radius-*:
initial`, `--shadow-*: initial`), so no other step exists. A line drawn with
`box-shadow` — a spread with no blur, such as a hairline or a selected outline
— is a border, not a shadow: it takes a colour token through `ring` /
`inset-ring`. Spacing is Tailwind's scale in 2 px half-steps, no quarter steps.
In CSS, and in an inline style, a radius or shadow is a `var()` of its token.

The **Ink** tokens are the toaster's dark surface, the same in every theme:
`--ink` and `--ink-surface` (the toast's background), `--ink-foreground` and
`--ink-text` (title and body), `--ink-meta` (the record and the time),
`--ink-line` (dividers and the quiet action), `--ink-shadow`, and the tone marks
`--ink-ok`, `--ink-warn`, `--ink-err`, `--ink-info` and `--ink-brand`; a toast
carries its mark as `--toast-tone` (`kit.css`). `tests/repo/contrast.test.ts`
is to hold `--ink-text` and `--ink-meta` to 4.5:1 on `--ink`, and every pair in
`PAIRS` to AA in every theme; it still checks the old two-theme pairs and is
rewritten in the final test phase. The print sheet must stay dark text on
white: `@media print` in `index.css` pins the Day carriers on white under any theme.

Besides its block in `tokens.css`, a new dark theme is added in four places: `THEMES` in
`src/shared/lib/appearance.ts`, the night list in `public/theme.js`, the
`dark` variant in `index.css` (`@custom-variant dark`) and the classic-dark
selector in `tokens.css`. A light theme needs `THEMES` and `public/theme.js`.

`tests/repo/hygiene.test.ts` fails on `rounded-[…]`, `shadow-[…]`, a radius
or shadow step that is not on the scale, an arbitrary px spacing utility, a
`-px` spacing step (`gap-px`), any fractional step but a half (`w-5.25`,
`mt-1.75`) and an inline `borderRadius` written as a number or in px, anywhere
in `src/`. It names no exceptions now: the tab underline, the brand glow and
the pinned column's fade went with the old stylesheet, and the kit draws the
pinned column (`tf-table--pin`) and the selected tab itself. The wrapper props
that take a number (`Inline gap`; `top`, `bottom` and `margin` on `Note`,
`Card` and `Banner`) and the inline styles computed from data are not
utilities and are not checked.

The cascade is `@layer theme, base, design, components, utilities`. The
tokens and the reset are `base`; the kit and every rule in `index.css` are
`design`, so a Tailwind utility beats a kit rule without `!important`. The
theme map is `@theme inline`: a utility inlines `var(--token)` and never reads a
Tailwind copy of it. The steps whose names match their tokens (`--radius-md`,
`--shadow-lg`, `--text-sm`, `--font-mono` …) are in an `@theme inline
reference` block, so Tailwind makes the utility without emitting a
`--radius-md: var(--radius-md)` that would only resolve because a later layer
wins. A new text step goes in `tokens.css`, the reference block and `cn()`'s
`text` list (`src/shared/lib/cn.ts`), or tailwind-merge takes `text-13` for a
colour and drops the `text-white` beside it.

Tailwind scans `src/` only (`source('..')` on the import) and is told to skip
a few words it would otherwise turn into utilities from ordinary code
(`@source not inline(...)`: `filter`, `transform`, `ring`, `table`, `grow` and
the like appear as identifiers and props, not as classes). If one of those is
ever wanted as a class, take it off that list. The preflight is not imported;
the reset in `index.css` keeps the parts the app relies on (box sizing, margins,
borders, headings, lists, replaced elements, form controls, `[hidden]`). The CSS
budget in `scripts/budget.mjs` is 40 KB gzip (the owner lifted it from 24 on
11 Nov 2026 so readability work is not traded against size).

A state class is `is-*` (`is-now`, `is-done`, `is-lit` for the focus flash,
`is-entering` for the page's short fade on arrival, `is-flagged` for a table row on
`--alert-surface`); a tone in a screen is a utility on its strong token
(`text-success-strong`, `text-warning-strong`, `text-destructive-strong`),
mapped from the domain's `ok`/`warn`/`bad` words by `toneText`
in `src/shared/ui/style.ts`.

**The navy refresh.** Its tokens are aliases until step 2, so the band now draws flat in the
sheet's colours. `PageHead` draws the band, and fields, strips, tabs,
panel heads and late rows follow the same look. Its tokens are in `tokens.css`: `--hero-from`,
`--hero-to`, `--hero` (the gradient), `--hero-foreground`, `--hero-soft`, `--hero-mark`,
`--hero-glass`, `--hero-glass-hover`, `--hero-glass-line` and `--hero-ring` for the band and what
sits on it; `--band` and `--band-line` for the panel
head, the choice card, `.tf-sum` and the board column head (the DataTable header no longer reads
them: it is `--card` with one `--border` line, no column dividers and no `#` column, and a
`--shadow-sm` appears under it only while rows scroll beneath it, via `data-lifted` from
`useHeadLifted`, cast once by the wrap's `::before` strip and never per cell, so it draws no column seams); and `--field-h` (42 px) for the height of an input, a
select trigger and an input group. Field borders stay on `--input`. The Commitment report is held
to its old look: `page(load, 'classic')` in `src/app/router.tsx` wraps `/commitment` in
`data-look="classic"`, and every new kit rule that sets a colour, fill or border ends in
`:not([data-look="classic"] *)` so it never reaches inside (a layout-only rule may stay
unguarded). A new colour, fill or border rule without the guard changes that report. The one
place the guard is not in `kit.css` is the button primitive's `pill` variant
(`shared/ui/primitives/button.tsx`), which carries `in-data-[look=classic]` and
`not-in-data-[look=classic]` utilities for the pressed state; moving it into a kit rule would
change the guard's bytes, so it stays. `npm run look:guard`
(`scripts/look-guard.mjs`, against `PREVIEW_URL`) screenshots the report area, `<main>` only (2 views at 1440 and 390 px,
under `data-theme` `day` and `night`, plus a print shot of each view at 1440) and compares it with the
baselines in `.look-guard/`; it must print "12 of 12 unchanged". The baselines are local
(`.look-guard/` is not committed) and are regenerated with `--save` from commit 4c2ca03, before the
first token change. The script still switches themes by `body.dark`, which no longer themes anything,
until the final test phase moves it to `data-theme`. Never run it with `--save` to make it pass; save a baseline only when the report is
meant to change. `.tf-column` (the main column) is a size container so the band can reach its
edges, which makes it the containing block for anything fixed inside `<main>`: a fixed element
there must render through a portal. `is-late` marks a late row or card with a faint `--late-surface` fill and nothing else:
no coloured stripe is drawn on any left or top edge anywhere, and the lateness itself is the
`Late · 3h 20m` pill (`LateChip`, from `dueMeta`'s `late`) in the Due cell, so it is text and not
colour alone; `is-flagged` is only the `--alert-surface` fill. A row opts into `is-late` itself.

**One fact per cell (the owner's UI bar, 18 Nov 2026).** `Due` says one thing first, the time left or
the `Late · 3h` pill, with the date and time as its one quiet line; `bare` drops the zone chip where
the column header carries it (`Due (ET)`), and `note` puts a shortfall ("Short 16.8h for the stages
left") in its tooltip, which the order peek and the order page repeat in full. `Status` is one calm
pill, a soft fill of the status colour with a 6 px dot (a small mark for paused, sent and cancelled),
and no numbered circle. `Owners` shows the avatars of the stages that are held and the word
"Unassigned" when nobody holds the stage the order is on (`Owner.now`) or no stage is held; no empty
circle is drawn. An `abbr` keeps its tooltip and has no dotted underline. Row tools that are not the
row's own action (copy, quick look) sit in `tf-reveal`, shown on row hover, focus and keyboard
focus, and left out on a touch pointer, where the row opens the record. A table row is 44 px with one
line and about 56 px with two (40 and 52 when compact), the pinned column's divider shows only while
the table is scrolled sideways (`data-scrolled`, set by `useMoreRight`), and a cell's first lines
share a baseline because every primary line is 14 px and every sub-line 13 px. A value that is only
read is text: `KeyValues` (`tf-kv`, a label beside its value; a value the record does not hold is
left out) and `ReadOnly` inside a `Field`; never a disabled input. The order page's side sections
read as `KeyValues`, and a server order's details become inputs under **Edit details**. A page head shows one primary button
and at most three in all; the rest go in `PageHead`'s `more` (`RowAction[]`, a ⋯ menu). A card is
padded 20 px (`Card padded`, `CardBody`), and `Card`'s `top` and `bottom` between 11 and 24 snap to
the 24 px section gap (`sectionGap()` in `style.ts`); a list of item cards passes `var(--space-3)` (12 px) as a string, which the snap leaves alone. `Chip` (`.tf-badge`) draws the same borderless pill as `Status` outside the classic report. Every card-like surface has 12 px on all four
corners, the band's KPI strip included.

**The parts the order page, the Orders list and Team are built from (spec 12.2).** Each is a prop on
a component that already existed, and its default leaves every other caller as it was; `/gallery`
shows each one under "Order page" and "Orders list". `Track` is the stage rail: a step takes `who`,
one `meta` line, `onPick` (the holder becomes a button; the caller opens the `PersonPicker`) and
`tone: 'waiting'` on a `blocked` step (the pause mark), `end` adds the last stop ("Sent"), and below
640 px it stands as a column. `WorkButton` takes `size`, `display="timer"` (the minutes large, with
"Working since … IST", "Paused" or "Not started") and a render prop that receives its `WorkState`,
so Finish sits beside Pause; `WorkControl` is the same thing without the session and the writes.
`Seg` is the score input: an option's tone with no count colours the chosen option, `caption` prints
the scale word, and a digit picks the option of that value while the group has focus (`digitKey()`
in `shared/lib/digitKeys.ts`). `Timeline` entries take `kind` (the dot's colour), `quote` and
`action`. `DataRow.tone` is `late` (`is-late`) or `waiting` (`is-waiting`, a neutral `--muted` fill, never the warm late one), in place of a
`className`, and `DataTable groupBy` puts a heading row with its count over each group
(`groupsOf()` in `shared/lib/groups.ts`), on the phone cards too. A pill, a quick view and a table
pill take `tone: 'waiting'`. `Kanban` takes `lanes` (each a headed strip of its own columns;
`tone: 'waiting'` puts them on the alert surface; `fill` is off with lanes), and `onMove` may return
`{ ask }`, a node or a function of `close`: the card waits in the column it was dropped on with that
form inside it, and goes back when `close` runs or Escape is pressed, unless the item has moved.
`Kpi` has the `pause` icon. `WorkDesk summary="stages"` prints a tile per stage above the table
(`stageSummary()` in `desk.ts`; an idle person counts on the stage their department is named for).
`Banner` takes `below` for a block under its sentence, in full ink. A `RowAction` takes a `hint`
line and a `group` heading. `Card` takes `collapsible` and `defaultOpen` (the head's title is the
button), and `CardHead eyebrow` is a quiet line over the title, not an uppercase eyebrow. `Due`
takes `both` (the other zone on a second line) and `pausedAt` ("Clock paused · 14h 41m left when it
stopped", from `leftWhenStopped()` in `shared/lib/due.ts`). `DecideButtons inline` asks for the
reason in place and opens no dialog. `ActionBar` is the dark bar that sticks to the bottom, above
`BottomNav` on a phone, and `SaveState` is built on it; a page with one gets
`scroll-padding-bottom`, so a focused field is never left under it. Below 1080 px the new order form wraps its body in `.tf-formbody`, which scrolls on its own above the bar, so nothing sits under the bar. `Due note` is focusable for its tooltip and prints as a line on a touch pointer. `OrderPeek` takes `waiting`
(the reason and the follow-up) and adds when the clock stopped and where the order comes back to.

## 3. Two data paths, and the screens are on the seed one

The application runs both ways, and only one of them is wired to the screens.

- **Seed.** The screens read `src/data/*.ts`, bundled at build time rather than
  fetched. That is why `npm run dev` alone shows all of it with no database, and
  why the numbers are the design's. Two datasets are not static imports:
  `loadDeliveries()` in `src/data/deliveries.ts` pulls the 767-row delivery
  history (`deliveries.json`) in dynamically, and `loadQcLog()` in
  `src/data/quality.ts` the 1,048-row QC log (`quality-log.json`), so each chunk
  is requested only by the four screens that read it
  (`src/shared/hooks/useDeliveries.ts`, `src/shared/hooks/useQcLog.ts`).
- **Server.** A Hono API mounts six route modules under `/api` (the
  `app.route()` calls in `server/index.ts`). Queries go through `withTenant()`, so they are
  scoped by row-level security rather than by remembering a `WHERE` clause.
  There is one deliberate exception: the memberships lookup is what you call to
  find a workspace, so it cannot run inside one. It is a narrow
  `SECURITY DEFINER` function returning only the caller's own rows
  (`preflightRoutes.get('/memberships')` in `server/routes/session.ts`,
  `app_memberships` in `server/db/rls.sql`).

Exactly one module under `src/` imports `@/shared/lib/api`, the prototype's
session calls: `src/domain/auth/SessionProvider.tsx`. Capabilities are the one thing already migrated —
`can()` answers from `/api/me` whenever a server is reachable and falls back to
the bundled roles otherwise, and `authority` on the session says which is in
force (`src/domain/auth/SessionProvider.tsx`). The session hands the server's
answer to `setServerAuthority()` in `src/domain/auth/permissions.ts`, so the
`can()` / `refusal()` every write calls give the same answer as the screen;
there is no second reader. The Reference group (County coverage and Link check) is the first group migrated: `useCoverageServer()` in `src/domain/counties/useCoverageServer.ts`, mounted once in `AppShell`, reads `/api/counties` and `/api/link-checks` through `counties.api.ts` whenever `/auth/me` answers, maps them to the `County` shape with `counties.map.ts`, and puts them in the same coverage store the screens already read (`server` on it says which is in force). Writes go through `useCoverageWrites()` while on the server and through the store functions in `counties.ts` otherwise; the server has no link types, check schedule or notify setting, so those stay seed-side and the schedule controls are disabled on the server. With no server, or when the read fails, the store is the seed, which is what the demo, smoke and journeys run on. The Clients group is the second: `useBookServer()` in `src/domain/clients/useBookServer.ts`, mounted beside it in `AppShell`, reads `/api/clients`, `/products`, `/rate-cards`, `/promise-rules` and `/statuses` (each only when the account holds `clients.view`, `rates.view` and `pricing`, or `settings.workflow.view`) through `clients.api.ts` and `clients.map.ts`, and puts clients, turnaround rules and statuses in the company store the screens already read, with `useBook()` in `clientBook.ts` saying `server` and holding products, rate cards and the server capabilities; leaving the server restores the seed it replaced. Writes go through `useBookWrites()` and refuse on the server's `clients.manage`, `rates.manage` and `settings.workflow.manage`. Rate cards (a client's Rates tab, shown only with `pricing`) and products are server-only; money from the server stays a decimal string and is only parsed by `amountOf()` and shown by `usd()`. The SLA engine is the third: `useSlaServer()` in `src/domain/sla/useSlaServer.ts`, mounted in `AppShell`, reads `/api/sla/settings`, `/sla/splits` and `/company/holidays` (this and next year) through `sla.api.ts` and `sla.map.ts`, puts stage shares, product splits, buffer and clock mode in the company store, and keeps the rest in `slaBook.ts` (`useSlaBook()`). Company › SLA › Stage budgets and How the clock runs write through `useSlaWrites()`; the clock tab also holds the business day, working days, at-risk threshold and the two holiday lists (US client holidays move deadlines, India staff holidays do not). The server has no email, phone, terms other than per-order, deal value, order or invoice totals, status colours, status add, delete or reorder, clock start, deadline zone, pause list or tier splits editing, so those stay seed-side and are disabled or noted while connected. The Production › Orders group is the fourth: `useOrdersServer()` in `src/domain/orders/useOrdersServer.ts`, mounted in `AppShell`, reads `/api/orders` (newest first, keyset pages of 200, at most 5 pages, `truncated` says so) when the account holds `orders.view` through `orders.api.ts` and `orders.map.ts`, and puts the orders in `orderBook.ts` (`useOrderBook()`: `server`, `loading`, `unread`, `truncated`, `caps`). `orderById()`, `allOrders()` and `useOrders()` in `orders.ts` answer from that book while `server` is true, so the register, order detail, dashboard, palette and reports read one source; with no server the seed and session-created orders are unchanged (smoke, journeys and pricing run on them). A server order is a screen `Order` with the server's facts on `srv` (`ServerOrder` in `src/data/types.ts`: uuid, `lock_version`, status code, standing, SLA standing, stage checkpoints, the fee as a decimal string); the order number is the screen id, the due and received instants are read as the Eastern wall clock (`etWall()`), and the due chip and the pills use the server's `standing` and `sla_standing` rather than the web's own plan. The register, the detail page and the new order page add the order's county from the Reference store and the client and product from the Clients store, falling back to the `client_name` and `product_code` each order carries (staff cannot read `/clients`); the order page's Activity reads `GET /orders/{id}` (`useOrderDetail`, its `activity` list). Each server stage carries its assignee (`ServerStage.assignee`, an account id) and the order's `a` maps stage names to them, so My work and the day load find the signed-in person's stages; a holder without `orders.move` is offered only the onward move from their stage (`ownTargets()`), and `rateChance()` mirrors the server's QC-holder rule. A stage's holder starts and pauses work on it with `WorkButton` (`src/shared/ui/WorkButton.tsx`, on My work's queue and on the order page's `WorkingLine`); `workChoice()` in `orderMoves.ts` says whether Start is offered and why not, `ServerStage.workingSince` is the server's mark (a real instant, shown in IST), the worked row leads My work's queue, and the order page names who is working the current stage. The work desk (`WorkDesk`, `src/shared/ui/WorkDesk.tsx`, over `useDesk()` and `GET /orders/desk`, polled every 60 s) lists who is working on what for the people the server lets the viewer follow: on My work it shows the people a QC checks (hidden when there are none) with a button to Team. Team (`/team`, `TeamPage.tsx` in the assignment feature) is its own page for whoever the desk returns others to: a strip of Working, Needs a look, Idle and Done today (`teamCounts()`), the views Needs a look, Everyone, Working and Idle (`teamView()`), and a sidebar item with the Needs a look count, also found in the palette. Only accounts holding `quality.rate`, `assign` or `all` poll the desk (`useFollowsOthers()`), and Assignment links to Team from its head (`?tab=Desk` redirects there); `desk.ts` holds the words, tones, "Needs a look" (idle, or working past the stage checkpoint) and the order. My performance's "Time on orders" reads `GET /orders/time-worked` through `useTimeWorked()` and `timeSummary()`. Writes go through `useOrderWrites()` on the group's own queue and refuse on `orders.create`, `orders.move`, `orders.cancel` and `orders.reopen` (`orderRefusal()`, also off while the read failed). Move, cancel and reopen send `expected_status` and `lock_version` from the order on screen; the allowed targets are computed in `orderMoves.ts` the way the backend's `allowed_targets` does, reason-required statuses come from `/statuses` (`needs_reason`) and the form asks before sending. A 409 `orders.status_changed` or `orders.version_changed` is not an error dialog: `failureOf()` marks it `stale`, the orders are refetched and a toast names the order and says someone else changed it. Creating an order posts to `/orders/add` and the page shows the server's due date in the toast and on the order (the form's aside calls `POST /orders/preview` through `useOrderPreview()` (debounced) and `orderPreview.map.ts` while on the server: due in ET and IST, the price build-up only when the server sent `pricing`, who would pick up each stage and the county's link health; `tierHours()` is the local preview only with no server, or while the server answer is pending). **The order page** (`OrderDetailPage.tsx`, spec `docs/superpowers/specs/2026-11-17-order-page-redesign-design.md`) has no tabs: the head (due in both zones, Report, Reopen and Cancel in its ⋯), the Stages rail (`Track`, the holder a button that opens the `PersonPicker`, Assign all), the work panel, one Activity feed (events, notes and charges, `activityFeed.ts`), Charges, Edit details and the fact cards. What the work panel offers is `nextStep()` in `src/domain/orders/nextStep.ts`, one pure function of the order, the viewer, the instant and a context (names, the waiting grid, the scale words, ratings): a kind, a title, a line and the actions, each with the sentence that says why it is off, seed and server alike (`orderView.ts` and `useOrderView.ts` build its context). On a server order it reads the order's `viewer` block from `GET /orders/{id}` instead (the move targets with `needs_reason` and `needs_rating`, `may_start`, `may_note`, `may_rate`, `may_add_charge`, and the server's refusal sentences word for word); without the block the local rule over `useWorkflow()` decides. A stage holder sets and lifts the waiting statuses the grid allows at their stage, with a reason (`WaitingBand` shows it, who set it and where the order comes back to); a QC holder rates the stage it checks with one score and passes it in one `POST /move` carrying `rating` (Start is sent first while the QC stage is only assigned; the note goes only with a defect), or sends it back to that stage with a reason. Charges (`ChargeForm` on the server: kind, amount, paid to, paid how, receipt, and "What for" for Other; `CostForm` on the seed) are recorded by anyone `may_add_charge` lets, seen with their amounts by everyone on the order, and refused once the order is Sent or Canceled or the charge is on an invoice; billable and the client's fee stay behind the fees permission. Nobody approves a charge, and recording one never moves the order. The Orders list's rows (`orderRows.ts`) show who holds the order and their desk state, "sent back" and the charge count from the server's row fields. The server has no documents, borrower or findings fields or product change; on a server order those fields are left out with a short note, the register's owner avatars and the order peek come from each stage's `assignee_name` (`ServerStage.assigneeName`), and nothing seed-side is mixed in. Staff without `pricing` never receive a fee from the server and the screens do not render one. The People, Quality, Invoicing and Leads groups follow the same pattern. People: `useStaffServer()` (`src/domain/people/`) reads `/api/staff`, `/departments`, `/permissions/roles` and `/permissions/capabilities` per resource through `staff.api.ts` and `staff.map.ts` into the company store (staff, departments, roles, permissions), with `useStaffBook()` saying `server`, `caps` and `unread`; writes go through `useStaffWrites()` on one queue and refuse on `people.manage`, `departments.manage`, `permissions.manage`, `auth.accounts.invite` and an unread slice (`staffRefusal()`). The staff, department and role forms switch to `ServerStaffForm`, `ServerDeptForm` and `ServerRoleForm` while connected; roles are named and removed here, but what a role can do changes through a reviewed permission change, so the permission editor is hidden. Staff import runs a dry run first and commits only a clean report. The person page adds an Employment card (invite, role, notice, leaving, reactivate). Pay details are never fetched sealed: `PersonPay` reads `/staff/{id}/pay` (which numbers are on file, regime, CTC), shows masks, and `Show` posts `/pay/reveal`, wrapped in `useStepUp().guard` (`src/shared/editors/StepUp.tsx`), which opens a confirm dialog (password, authenticator or recovery code, `stepUpWithPassword` and friends in `staff.api.ts`) when the server answers 401 `auth.step_up_required`, then retries once; that 401 does not sign the person out (`AppError.stepUp`). Revealed values live only in component state. Quality: a server order is rated in its work panel (one score, above), My performance is `ServerPerformance` and Reports › Quality is `ServerQuality`, both from `/quality/people|departments|clients|entries` through `useQualityStats()`; time-against-budget and the QC log stay seed-side and are left out while connected. Invoicing: `useInvoicesServer()` reads `/invoices`, `/invoices/unbilled` and `/invoices/matrix` (only with `invoices.view` and `pricing`) and `ServerInvoicing` shows the register, unbilled orders grouped by client and month, the client by month grid, invoice detail, draft, issue, void, payment, credit note and the CSV export (`http` takes `text: true` for the CSV). Money stays a decimal string and is added in whole cents (`sumMoney()`), shown by `usd()` and only under `pricing`. Leads: `useLeadsServer()` reads `/leads`, `/leads/follow-ups/count` and `/leads/settings`; staleness, days idle and needs-follow-up come from the server, the sidebar badge and alerts use the server count while it answers (`followUpCount()`), and `ServerLeads`, `ServerNewLead` and `ServerLeadDetail` cover the register, create, contacts, activity, import (dry run then commit), win (creates the client, needs `clients.manage` too) and lose. On a server order the product, stage, borrower, dates, parcel, address and names run are read-only text, and the address omits an absent county (`addressOf()`). Everything else on screen is still seed data. The company's workflow (waiting statuses, the waiting grid, department access and the QC scale words) has one reader on both paths: `useWorkflow()` / `currentWorkflow()` in `src/domain/company/workflow.ts`, with `waitsAt()` (the waiting statuses a viewer may set or lift at a stage, in the statuses' order, retired ones left out, every active one for a lead) and `worksOf()`. On the server `useWorkflowServer()`, mounted in `ServerSync`, reads `GET /api/workflow` (with `orders.view`) through `workflow.api.ts` and `workflow.map.ts` into the company store's `workflow` slice (`server: true`); with no server, or when the read fails, the reader builds the seed from `WAITING_ON`, `WAITS`, `STAGE_ACCESS` and `SCALE` in `src/data/workflow.ts`, with the names from `statusName()` and the pause from `pausesClock()`. Codes are the server's on both paths (`statusKey()` in `clients.map.ts` turns one into a seed key, `statusCode()` back); department ids are `DEPTLIST` ids on the seed and uuids on the server. `nextStep()` takes the statuses from `ctx.statuses`, else from `currentWorkflow()`.

**Reports, Notifications, Attendance and Leave (wire B).** Each follows the same shape: `*.api.ts` (zod/mini), a `*.map.ts` of pure helpers, a `*Book.ts` store holding `server`, `caps`, `unread` slices and a `*Refusal()`, and a `use*Server()` hook mounted in `AppShell` that reads every resource on its own (`Promise.all` over `read()` so one failing GET marks only its slice unread), with query keys carrying the account and company ids and writes on one queue per group that invalidate the group's key. Reports: `useReportsServer()` (`src/domain/reports/`) reads `/dashboard` (with `dashboard.view` and `orders.view`), `/alerts` and `/badges`, polls every 60 s with `poll: true`, and puts them in `reportsBook`; `ServerDashboard` shows the server's counts (past due, due within 4 h, open, on-time against the company's target in basis points, today and week throughput, department load, busiest clients) and money only when the server sent `money` and the account holds `pricing`; the pipeline chips and past-due table still come from the order book. `alerts()` returns the server's alerts while `reportsBook.server`, and the Sidebar badges come from `/badges` (`navCountsFrom`, an absent count is no badge). Notifications: `useNotificationsServer()` polls `/notifications/unread-count`; the bell opens `NoticePanel` (alerts needing attention, each opened alert marked read, the message list with keyset paging and mark read or read all, and per-kind in-app and email preferences posted as the whole list), a link opens only a first path segment of our own (`routeOfLink`), and the bell label names unread and alert counts. Attendance (`src/domain/attendance/`): `useAttendanceServer()` reads `/attendance/today`, `/sites`, `/shifts`, `/settings` and the three approval lists with `attendance.punch`; an account with no staff record gets `noRecord` and a sentence, not an error. `ServerAttendance` has Today (the punch clock and the team), Approvals (corrections, overtime and swaps, with the cover's agree or decline), Roster (seven days from today in India time, cell edits with `attendance.manage`), This month, Late logins (reason and waive) and Setup (sites, shifts, rules). The punch clock (`src/shared/ui/clock/`, also on My work for server accounts in place of the seed card) asks the browser for a location, sends consent and coordinates only when it got a fix, and shows the server's flag. Approvals use `DecideButtons` (`src/shared/ui/`), which shows the server's `can_decide` and says why a request cannot be decided here (your own, or another department); the server enforces it. Leave (`src/domain/leave/`): `useLeaveServer()` reads types, policy, balances, requests, comp-offs and eligible days with `leave.request`, and cover rules and patterns with `leave.view`; `ApplyForm` calls `/leave/preview` as the dates and kind change and shows the server's counted days, unpaid days, remaining balance, notice, document and department cover, then posts `/leave/requests/add`; requests, comp-offs, calendar, policy (the whole policy is posted with the `version` the server gave), kinds of leave, department cover rules and balance adjustments are server-backed, and My work shows the server's balances and month. Days are decimal strings from the server and only trimmed for display (`daysText`). Every date on these screens is an India date (`src/shared/lib/ist.ts`: `istDay`, `istClock`, `istStamp`, `addDays`), and a server-backed date window starts from `wallNow()` through `istToday()`, never `now()`. A typed correction time is sent as an instant pinned to `+05:30` (`istInstant`). The derived `all` need comes from `orders.view.all`, which the server's Lead and Company admin roles hold and Staff does not, so a server Staff account is Staff and lands on My work. Screens still on seed data for a server account: the dashboard's birthdays and unplaced-stage panels (left out, not mixed in), By month's conversation panel and the Rules and sites tab of Attendance, and leave's stage-owner clash notes.

**Rules the review added to the server groups.** A server order never takes a seed overlay: `change()` and `orderAsEdited()` skip it, every write in `orderWrites.ts` refuses it with a sentence, and the detail page binds no `n`, `f` or `r` shortcut for it. Invoicing and Leads render through `ServerScreen` (`src/shared/ui/ServerScreen.tsx`, choice in `screenChoice.ts`): a server account sees the server screen, a loading note or a refusal naming `invoices.view` or `leads.view`, never the bundled screens. People and staff names from an account id go through `accountName()` (account id, not staff id). The staff form sends `department_ids` only when departments were readable and changed. `personFrom()` blanks phone, address, birth date, emergency contact and personal email unless the viewer holds `people.manage` or is that person, and a field the server returns as null stays blank. An unpriced server order shows "not priced" (`orderFee.ts`) and fees add in whole cents. A cancelled server order is `done`. An order past the five pages is fetched by number (`useOrderByNumber`, held in `extra` on the order book). The backend has no idempotency key on `/orders/add`, so Take in is disabled while pending, an unconfirmed create (timeout, network, 5xx) is looked up by client file number or address before it is posted again (`createLookup.ts`), and the page navigates only once the order is in the book (`waitForOrder`). A dialog opened with `openModal` can carry `onClose`, which runs on Escape, overlay and the close button, so a promise waiting on it settles (the step-up confirm resolves false).

**Reading and writing the three server groups.** Each resource is read on its own (`Promise.allSettled`
style, `read()` in `useBookServer.ts` and `useSlaServer.ts`), so one failing GET marks only its slice as
unread (`unread` on `useBook()` and `useSlaBook()`) instead of dropping the whole group back to the seed.
Products are fetched only with `clients.view`. While connected, a write whose slice is unread is refused by
`bookRefusal()` and the screens say "could not be read" and disable the control; a write never falls through
to the seed store while connected. All writes of a group go through one queue (`writeQueue.ts`), the controls
that depend on them are disabled while one is pending, and a weekday or pause toggle is computed from the
latest query data (`setWeekday`, a status change sends only the changed field). Query keys carry the
account and company ids, and the rate cards in the store are cleared when the account stops being priced.
Client money (`orders`, `inv`, `total`, `paid`) is `undefined` on a server client, never `0`: the Clients
list shows a dash and leaves the columns out of the CSV, and the client page shows the same note. The
server does not hold how long a product takes, so the under-promise banner is off while connected and says
so. Link types, check schedule and the notify setting stay seed-side, so the Link types editor is hidden
while connected and a refetch keeps whatever the store holds. A county's state is read-only on the server.
County link writes re-diff against fresh data after the county change, treat a duplicate link as done, and
refuse a county with no id. Holidays are read for the year before and two after the current one and a date
outside that range is refused in the form. `tierHours()` takes the client's `priority_divisor`,
`rush_divisor` and `rush_minimum_hours` (null means the default 2, 4 and 4) and rounds half up like the
backend; `tests/domain/tierTerms.test.ts` checks it against the backend's defaults, custom values and the
constants in `backend/.../orders/rules.py`.

**One transport.** Every request goes through `http` in
`src/shared/lib/http/client.ts` (`get`, `post`, `put`, `patch`, `del`, each
returning the parsed JSON, `undefined` for a 204), and it speaks the FastAPI
contract (`contracts/openapi.yaml`). `api.ts` is the prototype's calls over it,
`src/domain/auth/auth.api.ts` is the FastAPI sign-in and security calls, and the
API modules (`orders.api.ts`) will be the next; besides those two, only
`SessionProvider` imports the client, to set `onUnauthorized`.

- The base is `/api`, cookies go with every request, and an attempt times out
  after 8 s.
- A GET is retried on a network error, a timeout, a 429, 502, 503 or 504: three
  attempts, 300 ms then 900 ms apart plus up to 100 ms of jitter. A
  `Retry-After` in seconds replaces the backoff; one longer than 10 s is not
  waited for but carried on the error as `retryAfter`. A write is never retried,
  except once after a stale cross-site token, which the server refuses before
  doing anything.
- An unsafe method sends `X-CSRF-Token`, fetched once from `GET /api/auth/csrf`
  and cached (`http/csrf.ts`). A 403 with code `auth.csrf` fetches it again and
  retries once; sign-in, sign-out and any 401 forget it. Sign-in and sign-out
  pass `csrf: false`, because the backend asks for none there.
- `poll: true` sends `X-Poll: 1`, so polling does not keep an idle session
  alive.
- `probe: true` marks a call that asks whether a server and a session are there
  (`/me`, `/memberships`, sign-in, sign-out). It is never retried, so the demo
  falls back at once, and its 401 is an answer, not a lost session.
- `tenant` sends the prototype's `x-tenant-id`. Only `/me` and `/memberships`
  pass one: the FastAPI contract has no tenant header and takes the company
  from the session.
- `schema` parses the body at the edge (zod/mini); a body that fails it, or is
  not JSON, is a `server` error naming the request and the path.
- Every failure is an `AppError` (`src/shared/lib/errors.ts`). `problemOf()`
  (`http/problem.ts`) reads problem+json (`ProblemOut`) and the prototype's
  `{ error }` and `{ message }` bodies into `code`, `fields`, `confirm`,
  `retryAfter` and `requestId`. The request id is the server's `X-Request-ID`:
  the backend makes its own and ignores one a client sends, so the client sends
  none. With no sentence in the body, the message is `messageFor(kind)`; a 403's
  sentence is the capability the server names.
- A 401 outside a probe calls the one `onUnauthorized` hook, which
  `SessionProvider` sets. `auth.session_idle` (`error.idle`) refetches the
  account, which puts the session in `locked`: `AppShell` keeps the page, makes
  it inert and shows `LockScreen` (`src/app/LockScreen.tsx`) for the password.
  Any other 401 signs out, and `RequireAuth` sends the person to sign in. The
  client never navigates. A probe that reaches no server (status 0) skips the
  prototype's `/memberships` and lands on the seed fallback at once.

**Sign-in against the FastAPI backend.** `npm run dev` with
`VITE_API_URL=http://localhost:8000` proxies `/api` to the backend (start it and
Mailpit with `backend/scripts/dev.sh`; codes land in the inbox on :8025).
`SignInPage` runs `signInFlow.ts`: password with an unticked "Keep me signed in
on this device" (12 h cookie, otherwise a browser session), a company picker
when the email has several, then the emailed 6-digit code on a browser the
account has not used (`SignInSteps.tsx`, `CodeBoxes.tsx`). Authenticator,
passkey and recovery steps show a not-supported card until they are built. A 409 `auth.wrong_step` on the code or company step returns to the password step with the server's sentence; a 429 `auth.too_many_codes` on a resend shows the message and turns the resend link off.
The emailed links open public screens in `LinkPages.tsx` (`/invite`, `/reset-password`, `/recover`,
`/forgot-password`); the token rides in the URL fragment, is checked with `/auth/links/check`, and a
used or expired link offers a renewed invitation or a new reset request. A reset that needs a second
factor shows the not-supported card. Pure helpers are in `linkFlow.ts`.
`/security` (`src/features/auth/security/`) lists devices with sign-out per
device and for all others, the person's own sign-in history, and the company
log for `audit.view`; labels and IST times are in `src/domain/auth/security.ts`.
Signing out in one tab signs out the others (`crossTab.ts`, a BroadcastChannel
with a storage-event fallback).

**A signed-in server user is that account, not a seed person.** While `/auth/me` answers, `SessionProvider`
builds `me` from the account (name, email, id; the role label comes from the capabilities, `roleLabelFor()`),
takes the company from `tenant_id` and `company_name`, and feeds `capabilitiesFor(account.capabilities)`
(`serverCaps.ts`) to `setServerAuthority()`, so `can()`, the nav, `routeNeeds()`, `mayVisit()` and every
write's `refusal()` read the server's answer. The server keys are kept as they are (the server-backed groups
read `clients.view`, `counties.manage` and the rest), and the screens' own needs are derived from them:

| Screen need | Held when the account has any of |
| --- | --- |
| `own` | always |
| `all` (Dashboard, Intake, Reports, Attendance) | `orders.view.all` (every role holds `orders.view`, which is only the orders one works) |
| `assign` (Assignment) | `assign.view` |
| `qc` (QC ratings) | `quality.rate` or `quality.rate.own` |
| `pricing` (Billing, Leads, Payroll, Payslips, Petty cash) | `pricing` itself, never derived |
| `config` (Integrations, workflow editors) | `settings.workflow.manage` or `company.manage` |
| `people` (Company, Hiring, Company log) | `permissions.manage` or `people.manage` (never `company.view`, which every role holds) |
| `export` | `company.manage` |

The role chip is Company admin with `people`, Lead with `all`, otherwise Staff. `/auth/me` also carries `grants` (each new permission with its scope, own, department or company, derived on the server from the old keys) for the role model of `plans/rbac.md`; nothing reads it yet. The permission registry, `src/domain/auth/registry.ts`, is generated from the contract's `x-catalogue` (`GET /api/permissions/catalogue`) by `npm run registry` and carries the `AUTO-GENERATED` header; `tests/repo/registry.test.ts` fails when it is stale and on a `.includes('…')` server key in `src/`, or a key in `serverCaps.ts` or `capWords.ts`, that is neither a catalogue permission nor an old key the catalogue maps. The company switcher lists
only the account's own company for a server user (the seed workspaces are not theirs), and `TenantScope`
does not hide anything for a server user. Screens still on seed data (everything outside Reference,
Clients and SLA) show that seed data under the real company's name until they migrate; a server user's
writes there pass the capability check but change the bundled seed only. The lock holds the whole shell:
`AppShell` makes the sidebar, skip link, top bar, page and palette inert, closes every open modal, the
drawer and the palette on lock, and `useShortcuts` and Ctrl+K do nothing while `authState` is `locked`.
`SessionProvider` refetches `['account']` every 60 s and on window focus (`poll: true`, so it does not
keep the session alive), which is what shows the lock without a failing request. A failed refetch that is
not a 401 keeps the user signed in on the last good account. The last name, email, company and ids are
kept in `sessionStorage` (`lastSeen.ts`) so a reload while locked greets the right person. Sign-out
forgets and broadcasts only when the server confirmed it (or answered 401); otherwise the error shows and
the session stays.

**The demo fallback.** `PasswordStep` falls back to `onSeed` only on a status-0 failure (network or timeout)
while no server has answered (`noService()`), or, on a demo build, a 503 (`serviceDown()` in
`src/shared/lib/errors.ts`: the Vercel function answers 503 at once when it has no database, and
`SessionProvider` then skips `/memberships` too); any other 404, 5xx or contract mismatch is shown as an error.
`onSignedIn` runs outside that `try`. `'demo'` needs `!backendAnswered`. `.env.production` still sets
`VITE_DEMO_IDENTITY=true`, because `journeys.mjs`, `smoke.mjs` and `pricing.mjs` need it (they block `/api`); that is a
risk for any real deployment of this build, since an unreachable API plus any roster email signs in as that
person with no password check. Remove it from the deployed environment before real records are connected.
After a real sign-in the page awaits `/auth/me` and lands on `next` only when the server capabilities allow
it (`landingFor()`), else on `/dash` or `/mywork`; a failed `/auth/me` shows an error instead of bouncing.
`next` must be a same-site path (`safeNext()`: no `//`, no backslash, no control characters), and
`RequireAuth` keeps the query string in it. Link tokens are read from the fragment once, the fragment is
removed with `history.replaceState`, and a malformed escape is an expired link.

**Migrating a screen: do it a navigation group at a time, not a screen at a
time.** A group shares its data, so a half-migrated group is the only genuinely
confusing state — half a register from the API and half from the bundle, with no
way to tell which figure came from where.

`src/data/types.ts` and the database describe the same domain but do not share
field names — `Order` is `{cl, pr, stt, st, co, prop}` where the `orders` table
is `{clientId, productId, status, state, county, property}`
(`interface Order` in `src/data/types.ts`, `orders` in `server/db/schema.ts`),
and the routes return table rows unmapped (`c.json(rows)` throughout
`server/routes/reference.ts`). So a migrated
screen needs a mapping, not only a different source.

## 4. The short field names stay short

Six files under `src/data/` are generated from the design export by a script
that is not in this repository — `business`, `catalog`, `hrms`, `org`, `people`
and `production`, plus the two JSON datasets. They carry no header, so
`.gitattributes`, which marks them `linguist-generated`, is the list. The rest of
`src/data/` is hand-written: the domain types (`types.ts`), the loaders that
revive the two JSON datasets (`deliveries.ts`, `quality.ts`), and eight smaller
modules of values — among them `workflow.ts` (the stage names and the SLA clock)
and `documents.ts` (the documents every order starts with).

The field names are the design's own: `n` a name, `k` a key, `st` a status, and
`d` a date in most shapes but a description in three (`Shift`, `Connector`,
`LeaveType`) — the design's own inconsistency, copied on purpose. `types.ts`
cannot say so itself (no comments), so this paragraph is where it is said.

Where the seed keeps a date as text (`doj`, `dob`, a holiday's, swap's,
overtime claim's or punch's `d`, a document's `recorded`, a closed run's `at`),
the text is always `MM/DD/YYYY`, whatever the company's format: `usDate()` writes
it, `parseUsDate()` reads it, `fmtUsDate()` prints it in the company's format,
and a date typed on a form is read in that format by `parseDate()` and stored
through `usDate()` — `claimOvertime()` and `requestSwap()` refuse one that does
not parse, naming the format (`src/shared/lib/format.ts`).

Renaming them makes the seed data and the design disagree, and a regeneration
would put them straight back. For the same reason, a defect fixed in the
generated output is a defect a regeneration reintroduces, so fix the generator's
output again after every regeneration. The typed
rule set skips every `src/data/*.ts` except `types.ts`, because that one is the
hand-maintained domain model, and only the import-boundary rules (static and
dynamic) and the clock rule run over the rest (`eslint.config.js`). Seed data is
the bottom layer and imports nothing but `./types` and its own JSON: a value that
depends on the clock takes the instant from its caller, as `MAILBOX(now())` in
`src/data/intake.ts` does.

## 5. Type sizes come from the scale, and there is no grey text

The sizes are tokens in `tokens.css`, each a utility through the reference
block in `index.css`:

```
--text-xs   12   --text-15    15   --text-xl      20   --text-fig  44
--text-13   13   --text-base  16   --text-page    24
--text-sm   14   --text-lg    18   --text-title   32
```

Each is `calc(<rem> * var(--ts))`: `--ts` is 1, and 1.125 under
`:root[data-text="large"]` (the person's Large text size), so every step grows
together and the browser's own font size still counts.

**No text is under 12 px**, and the page title (`PageHead`, `.tf-page-title`)
is `--text-page`, 24 px. Body copy is `--text-sm` (14 px, set on `body`) until
step 2 of the redesign moves it to `--text-base`;
secondary lines, table sub-lines and hints are `text-13` or `text-xs`. A section
or card heading (`SectionHead`, `Label`, `CardHead`) is `.tf-heading`: sentence case, 16 px,
semibold. An eyebrow is `.tf-eyebrow` (12 px, uppercase, `--tracking-eyebrow`, the one
tracking for every uppercase label) and a view has at most one, such as the hero's. A size is a class —
`text-13`, `text-lg` — and an inline size is `var(--text-…)`; `Note`'s `size`
prop maps its names (`small`, `label`, `body` …) onto these steps
(`textStyle()` in `src/shared/ui/style.ts`). **Never write a raw px font
size**: a literal `'12.5px'` appearing again is a regression, not a local
choice. The old `--t-*` scale (`text-small`, `text-label`, `text-h1` …) is
gone, and so are `--text-3xl` and `--text-display` outside the Commitment report; a new step goes in `tokens.css`, the reference block and `cn()`'s `text`
list.

The weights are three: `--weight-regular` 400, `--weight-medium` 500 and
`--weight-semibold` 600. `--weight-bold` and `--weight-extrabold` are legacy
aliases of semibold until step 2.

**There is no grey text.** There are two inks, `--foreground` and `--ink2`
(a secondary line), and no third. `--muted-foreground` is `--foreground` in
every theme, so `.tf-muted`, `text-muted-foreground` and every
kit rule that names it print in full ink. Do not reintroduce another text
colour, hardcoded or through a new token. The one exception is `--placeholder`, the
placeholder's own colour (upright, at least 4.5:1 on `--card`, clearly quieter than a value;
`tests/repo/foundation-kit.test.ts` is to hold it there and is rewritten in the final test phase). This does not touch opacity used as a
state (a disabled control at `--disabled-opacity`, a zero-count chip) — that
is a different signal from a text colour.

The faces are **Google Sans Flex** (variable, 400–700, its optical size fixed
at 18 in the vendored file) for everything and **Roboto Mono** (variable,
400–600) only where digits line up in a column of figures: money and counts
(`Cell.mono`, a `num` column). Dates, times, zones and the clock are Google
Sans Flex with tabular numerals, and an order number is Google Sans Flex
semibold (`Cell.id`). Both are vendored under
[`src/styles/fonts/`](src/styles/fonts) (OFL, `LICENSE.txt`) rather than
fetched, so there is no third-party request at first paint and no `<link>` in
`index.html` to keep in step. Roboto Mono has no rupee sign, so the IBM Plex
Mono `-Rupee` subsets are declared under the `Roboto Mono` name for `U+20B9`
only; Google Sans Flex draws its own. ↑ and ↓ are in neither face, and ∕ only in
Roboto Mono, so they fall back. **Manrope** and **IBM Plex Mono** stay vendored only for the Commitment
report, whose classic block sets them as its faces. The fallbacks carry
`ascent-override`, `descent-override`, `line-gap-override` and `size-adjust`
measured from the vendored files — that, not a preload, is what stops the
swap from shifting layout: `Google Sans Flex Fallback` (Arial or Helvetica)
96.35%, 28.53%, 0%, 100.26%, and `Roboto Mono Fallback` (Courier New or
Courier) 104.79%, 27.1%, 0%, 100%. If the fonts are ever replaced, those
numbers have to be measured again from the new files.

## 6. One source per fact, and the seed is read-only

A usability review in September 2026 found the same thing on screen after screen: two views of one fact, disagreeing. Each fact
below now has one reader, and a screen that reaches past it is the bug.

| Fact | Read it through | Never |
| --- | --- | --- |
| Orders — to list, count or find one | `allOrders()`, `useOrders()`, `orderById()` in `src/domain/orders/orders.ts` | `ORDERS` or `board().run.orders` directly: the seed holds 8, the run 90, and the dashboard and assignment each counted a different set |
| The orders a person may open | `ordersFor()` / `mayOpenOrder()` in `src/domain/orders/orders.ts` — every order with `all`, otherwise the ones they are on; Orders, an order's page, the commitment report and every order write read it | filtering `o.a` by hand, which let the commitment report list all 440 to someone on 69 |
| The orders received on a day | `receivedOn()` / `receivedDays()` in `src/domain/orders/received.ts` — the run's arrivals and any order taken in on screen, by the day it arrived; the seed's eight worked examples carry no intake record and are not counted | `board().run.orders` / `run.today`, which an order taken in on screen never reached |
| A person's load today | `dayLoadOf()` / `useDayLoad()` in `src/domain/orders/dayLoad.ts` — work carried in (`open`) plus the stages they hold on today's orders as they stand, by the run or by hand, split into done and on the desk. On the desk (`onDesk`) is today's held stages still to finish, the same list My work's queue shows; work carried in counts toward the load and the target only, so every screen that says "on your desk" reads the same number. The company-wide views (Reports › Work, Assignment › Capacity and Exceptions, Company › Staff) read everyone's through `useDayLoads()` / `loadOf()`, and a department's through `teamLoad()` | `run.load`, which counted different things (19 against 14) and never saw a hand assignment. The engine keeps `run.load` for placement only |
| Today's work by person or department (Reports › Work, the department and person pages, My work) | `liveWork()` / `useLiveWork()` in `src/domain/orders/liveWork.ts` — the same orders `dayLoadOf()` reads, grouped by `staffRows()` / `deptRows()` in `src/domain/assignment/workload.ts` | the engine's once-computed rows, which a hand reassignment never moved; the board no longer carries any |
| Stages nobody holds, and today's order count on Assignment and the dashboard | `openExceptions()` / `pipelineToday()` in `src/domain/orders/orders.ts` — every open seed order's unheld stages from the one it is on, on any day, plus Doc Req while an order is on Doc Req with nobody holding it (`waitingOn()`), with the engine's reason where it gave one and `unplaced` otherwise; `pipelineToday().placed` counts today's orders only | `run.exc` / `run.today`, which an order taken in on screen never reached |
| A date on screen | `fmtDate()` for a `Date`, `fmtUsDate()` for a date the seed keeps as text, `fmtDT()` with its zone for an instant (`src/shared/lib/format.ts`); a day used as a key is `iso()`, never a printed date. `tests/repo/dates.test.ts` fails on `toLocaleDateString`, a hand-built `d/m/y`, a date literal, a printed date compared with `===`, a printed `.dk` and a raw seed date field | a printed date as a key (`receivedOn(orders, fmtDate(now()))`), which stopped matching the moment the company switched format |
| QC ratings, for any person or report | `useQcLog()` in `src/shared/hooks/useQcLog.ts` — the seed log plus every rating made in the app (`sessionQcEntries()` in `src/domain/orders/ratings.ts`) | `loadQcLog()` alone, which never saw a rating saved on an order |
| A stage's or department's name on screen | `stageName()` / `useStageName()` in `src/domain/company/naming.ts`, over the naming Company › Workflow edits. The keys in `STAGES`, `person.dep`, `a.stage`, a department's `n` and its `pair` stay identifiers and never change; only what is printed goes through the reader. Renaming a department (`saveDept()`) writes its naming row, and a new department whose name was once another's key gets a fresh key. Every pipeline stage has a row, and the status an order is in while on it (`search`, `sq`, `typing`, `tqc`, `rts`, `docreq`, and `sent`) takes its name from the same row, so `statusName()`, a status edit and a department rename agree | printing a key from `STAGES` or `.stage`, or rewriting `dep`/`n` on a rename — which orphaned every Search assignment (exceptions 32 → 121) |
| Whether a county link is broken or missing | `isBrokenLink()` (a check found it failing) / `isMissingLink()` (nothing on file) / `linkGaps()` in `src/domain/counties/links.ts` — the link monitor's badge counts broken; an order's County links tab names both | `BADSTATES.includes(...)` inline, which one screen counted with `'none'` and the badge without |
| Stages waiting on a person (Exceptions, the sidebar badge, the dashboard tiles, an order's row and its Assignment badge) | `openExceptions()` / `waitingOn(o)` | `run.exc`, which a hand assignment never lowers, or counting `o.a` by hand |
| Whether an order is open | `isOpen()` in `src/domain/orders/orderState.ts` — not delivered and not cancelled; Open orders, the open boards and every open count read it | `!o.done`, which counted cancelled orders as open |
| What a client has been billed and owes | `clientFigures()` in `src/domain/invoices/billing.ts` | `Client.total/paid/orders/inv`, frozen seed numbers that never move with invoices or payments |
| An invoice, and its status | `invoicesNow()` in `src/domain/invoices/invoices.ts`, which works each status out from the client's terms and what has been paid — the seed plus what `src/domain/invoices/invoiceStore.ts` holds: invoices issued on screen, sent marks and payments | `INVOICES[].st`, a stored status that did not move when terms ran out |
| A month's attendance | `attendanceOf(mn, p)` in `src/domain/payroll/payruns.ts` — for an open month, live from `src/domain/attendance/month.ts` (approved leave in working days, leave over the balance and Unpaid leave as unpaid days, the absences in `src/data/absences.ts` less days with an approved correction); frozen by Lock attendance; a closed month keeps what it was approved with | `ATT`, frozen seed numbers that no leave decision reaches |
| A closed pay run | `runOf(mn).kept` in `src/domain/payroll/payruns.ts` — the settings, roster and overtime it was approved with | today's `currentPayCfg()`, which rewrote a month already paid |
| Who is on the roster, and one person | `currentStaff()` / `useStaff()` / `personById()` / `findPerson()` / `whoName()` in `src/domain/people/roster.ts` | `STAFF`, which the staff form's edits never reach, or a hand-written `staff.find((s) => s.id === id)` |
| Who holds a capability | `can()` in `src/domain/auth/permissions.ts` — the server's answer for the signed-in person once `/api/me` has given one, otherwise the company's roles (`src/domain/auth/roles.ts`): a registry key (`leave.approve`) from the union of the person's job role and an active second role (`grantsOf()`, roles edited by area and scope in `src/domain/auth/grants.ts`), an old capability (`all`) from the role's `p`, which a role's areas compile to (`seedCaps()`); `useSession().can` is the same function | `ROLELIST`, which a role edited on screen never changes, or `ADMIN_FLOOR` from `@/data/org`, which leaves out “all” (a lint error; read it from `roles.ts`) |
| An order's history | the order's events, each written with the values it describes at the time (a product change carries was → now and the SLA it re-read), opened by `historyRows()` from the order as received (`orderById()`, not as edited) | recomputing a past row from the order as it stands, which turned “MGR · LIEN” into “· FS+” |
| Whether an order is late | `dueMeta(due, deliveryOf(o))` / `<Due at sent>` — a delivered order is measured to when it was sent (`sentAt`, set by the write that sent it, or the run's finish time) and reads “delivered 3h late” or “on time” | `dueMeta(o.due)` on a sent order, which measured to now and called 337 of 364 delivered orders “overdue” |
| A new record's id | `nextId(prefix, taken, width?)` in `src/shared/lib/ids.ts` — one past the highest number used under that prefix, zero-padded to `width`, so a removed id is never handed out again | a counter written by hand in a store or a form |
| Who is free on a day | `availOn()` / `onLeaveOn()` in `src/domain/leave/leave.ts` | `person.avail` alone, which ignores approved leave |
| Leave requests, policy, types and balances | `useLeave()` / `useLeavePolicy()` / `useLeaveTypes()` in `src/domain/leave/leaveStore.ts`; `leaveBalance()` / `useLeaveBalance()` in `src/domain/leave/balance.ts` | `LEAVE`, `LEAVEPOLICY`, `LEAVETYPES`, which a decision or a policy edit never reaches |
| A comp-off balance | `leaveBalance()` — earned is fixed by the seed (one per approved comp-off, plus two in hand); a request only holds or spends it | counting requests as earnings, which made a declined or cancelled request raise the balance |
| The current workspace's name | `useWorkspaces()` / `currentWorkspaces()` in `src/domain/company/company.ts`, which carry the name the Company tab edits | `TENANTS`, which a rename never reaches |
| An order status's name and colour | `useStatuses()` / `currentStatuses()` / `statusName()` in `src/domain/company/statuses.ts` | `STATUS`, which a status renamed under Company never reaches |
| A QC average | `qcAverage()` in `src/domain/quality/quality.ts` — `null` with nothing rated, printed through `averageText()` | an inline mean, which printed 0.00 for "nothing rated" |
| The reasons behind lost marks | `reasonCounts()` in `src/domain/quality/quality.ts` — a note counts only where a mark was lost | counting every note, which would call a comment on clean work a fault |
| The pay settings a month is figured with | `payCfgOf(mn)` in `src/domain/payroll/payruns.ts` — what a closed month kept, today's settings for an open one | `PAYCFG`, which the payroll settings form never reaches |
| Counties, link types and the link-check schedule | `useCoverage()` / `currentCounties()` / `currentLinkTypes()` / `currentCheck()` in `src/domain/counties/counties.ts` | `COUNTIES`, `LINKTYPES`, `LINKCHECK`, which County coverage edits never reach |
| The stage an order is at | `curStageOf()` in `src/domain/assignment/sla.ts`, on the order as edited — `arrivalOrder()` in `src/domain/orders/orders.ts` for an arrival from the run | the engine's simulated clock, which a finished or hand-set stage never moves |

Every seed value that has an edit store is a lint error to import anywhere but
the module that owns it (`SEED_OWNED` in `eslint.config.js`): the company store
(`src/domain/company/companyStore.ts` — clients, roster, roles, permissions,
departments, statuses, stage names, the SLA clock, workspaces, pay settings, SLA
and budgets), counties, orders and their starting documents, invoices, leads, leave, the time rules, the timeclock's swaps, overtime,
loans, assignment rules, levels, QC rules, petty cash, hiring and updates. Two
modules keep a seed value on purpose, each with the reason on its
`eslint-disable`: a run closed in the seed keeps the seed's settings, roster,
overtime and loans (`src/domain/payroll/payruns.ts`), and the engine's synthetic
day draws on the seed's counties so an order's county does not move when
coverage is edited (`src/domain/assignment/day.ts`). A value that gains an edit store gets a row in
`SEED_OWNED` and in this table.

**No screen writes into `src/data/`.** Anything a screen changes goes in a
`createStore` store (`src/shared/lib/store.ts`), and nothing under `src/` writes
into the seed any more. A seed store is made with `persistedStore(key, seed)`
(`src/shared/lib/persisted.ts`): on a demo build it keeps its state in
`localStorage` under `titlecrm.demo.<key>` (versioned, fingerprinted against the
seed so a changed seed drops an old save, shape-checked, shared across tabs), and
writes nothing while a real server is connected (`holdPersistence()` from
`setServerAuthority()`) or under test. The account menu's Reset demo data clears
every key and reloads. A browser script that needs the seed starts in a fresh
context (journeys, pricing, smoke and the `flows:*` scripts do).
`createStore` stays over Zustand (decided September 2026): it serves 23
modules, and Zustand would add a dependency for no gain.
`tests/repo/seed.test.ts` parses every non-test module under `src/` and fails on
an assignment, `delete`, `++`, mutating method or `Object.assign` into anything
imported from `@/data/` — including through a `const x = SEED.find(...)` alias.
The company's settings live in one store (`src/domain/company/companyStore.ts`) so a
reset is atomic, and are read and written by concept: `company.ts` (profile, pay
settings, date format, workspaces), `naming.ts`, `statuses.ts`, `departments.ts`,
`clients.ts`, `src/domain/people/roster.ts`, `src/domain/auth/roles.ts` and
`src/domain/assignment/turnaround.ts`. The date format is company state:
the company store hands it to `applyDateFormat()` on every change and reset,
`fmtDate()` reads it, and `onDateFormat()` tells a listener. Every route's
screen is wrapped by `page()` in `src/app/router.tsx`, which subscribes through
`useDateFormat()` (`src/shared/hooks/useDateFormat.ts`), so a change redraws the
page in place: nothing remounts, local state survives, and focus stays on the
Company tab's select. Nothing may cache a printed date — the board's day keys are
`iso()` for that reason.

**Rules are checked where the write happens**, not only in the control that
should have prevented it: `selfReviewAt()` (over `wouldSelfReview()` in
`src/domain/assignment/narrow.ts`) inside `setAssignee()` / `setAssignments()`
in `src/domain/orders/orderWrites.ts` for QC pairing, `decidesOwn()` in
`src/domain/auth/permissions.ts` for any overtime, correction, swap, loan or
leave, `saveStaff()` in `src/domain/people/roster.ts`, which refuses
a record `staffProblem()` in `src/domain/people/people.ts` rejects in the same `refused`
it gives an actor without the capability, and these, each also shaping what the
screen offers:

- **An order's status** — `statusRefusal()` in `src/domain/orders/statusMoves.ts`,
  called by `setOrderField()`: cancelling needs `all`; marking Sent needs `all`
  or holding the last stage (RTS) while the order is on it, and then the same
  rating check as finishing; anyone else on the order can only move it on from a
  stage they hold while it is on that stage. `statusChoices()` is the list the
  Stage select offers: no forward move (Finish is the one way on), only the
  current status, the exception statuses, Cancel and the stage the order left
  or an earlier one. A cancelled order keeps the stage it left in `was` too, and
  `statusRefusal()` brings it back only on that stage or an earlier one. Hold, Doc Req,
  Fee Approval, Eff Date and Clarification keep the stage the order left (`was`
  on the order, `isHeld()` / `heldFrom()`), stop the clock where Company › SLA
  pauses it (`pausesClock()`, standing "clock paused"), take a reason on the
  order page (kept on its history), cannot be finished while they wait, are set
  and lifted by the stage holder only where the waiting grid allows it (`WAITS` in
  `src/data/workflow.ts`: Search and Search QC) or by `all`, and coming off returns to that stage; Doc Req goes to the Doc Req
  holder's queue and `finishStage()` on it returns the order to the stage it
  left; while nobody holds Doc Req the clock keeps running (`orderState.ts`) and
  the dialog names who is away. A cancelled order is out of every queue and neither delivered nor
  billable. Sent on screen joins the delivery history (`sessionDeliveries()`,
  merged in `useDeliveries()`), so Turnaround, on-time and timing move. Intake
  decisions and "created as" are in `src/domain/orders/intakeMail.ts`. An order
  keeps the due date it was promised on arrival: the run's arrivals read the
  seed's turnaround (`arrivalHours()` in `src/domain/assignment/sla.ts`), an
  order taken in on screen stores its due, and only a product change re-reads
  today's turnaround.
- **A QC rating** — `rateRefusal()` in `src/domain/orders/ratings.ts`, called by
  `markRated()`: only the stages a QC stage checks are rated, Search (by Search
  QC) and Typing (by Typing QC), as the backend's `RATED_STAGES`
  (`ratedStagesOf()`); Search QC, Typing QC and RTS are never rated, so their
  holders can send without a lead. A stage is rated by whoever holds its paired
  QC stage or by `all`, and never by the person who worked it
  (`wouldSelfReview()`). `ratedForSending()` counts a rating only while
  its rater is not the stage's current holder; `finishStage()` and marking Sent
  both go through `sendingRefusal()` when the “rating required” QC rule is on.
- **A loan or advance** is asked for by the person who repays it (`requestLoan()`).
- **What someone on an order may change** — in `src/domain/orders/orderWrites.ts`:
  the header (product, borrower, property address, loan amount) needs `all`
  (`headerRefusal()`); notes, documents and the search's findings (effective
  dates, parcel, names run, vesting, legal description — also on the commitment
  report) are for whoever holds the stage the order is on now, or `all`
  (`stageWorkRefusal()`, which names the stage and its holder).
- **A hand assignment past someone's daily target** — `targetBreach()` refuses
  it while the target rule (r3) is on, with the person's load and target, until
  the assigner confirms (`setAssignee(..., { overTarget: true })`); the order's
  Assignment tab and Assignment › Exceptions ask first.
- **A new order** is placed by `addOrder()` through `previewAssign()` against
  `pipelineLoad()`, the same call the new-order preview makes; a stage it cannot
  place becomes an exception with the engine's reason.
- **An invoice** — `issueInvoice()` in `src/domain/invoices/invoiceWrites.ts` refuses a
  month that has not begun, a second invoice for a client in the same month
  (naming the one on file), a client with no delivered orders waiting up to the
  issue day, and an amount of zero. An invoice bills delivered orders:
  `billableOrders()` in `src/domain/invoices/billing.ts` — the client's orders
  that are `done` (delivered at `sentAt ?? due`) and not covered (an invoice
  issued on screen keeps the order `ids` and `lines` it billed; a seed invoice
  covers what was delivered before its issue day); a cancelled order is not
  `done`, so it is never billable. Lines group by product and the price fixed
  on each order (`linesOf()`); the New invoice form shows them for the day
  chosen (`draftOn()`), dated by `draftFor()` as before. An order already on an
  invoice cannot change product (`billedRefusal()` in
  `src/domain/orders/billedLock.ts`). A client's lifetime orders, invoiced,
  paid, outstanding and waiting-to-bill figures come from `clientFigures()`
  (never `Client.orders/inv/total/paid`, frozen seed numbers), and a client with
  invoices or orders cannot be removed (`removeClient()` in
  `src/domain/company/clientRemoval.ts`; mark it inactive). Payments are kept
  one by one with day and reference (`invoiceStore.payments`), feeding the
  client's Statement tab (`statementOf()`) and ageing (`ageing()` in
  `aging.ts`, Reports › Money). Client prices per product: `priceFor()` /
  `setClientPrice()` in `src/domain/clients/clientPrices.ts` (`pricing`; falls
  back to the catalogue), kept as a dated history: an arrival reads the price in
  force when it arrived (`priceFor(cl, pr, undefined, recv)`), an order taken in
  stores its fee, and only a product change reads today's price. The id is `INV-<year>-<month>` plus a
  two-digit number (`nextId(prefix, taken, 2)`). `sendRefusal()` refuses one
  already sent and a client with no billing email, and `sendInvoice()` records
  `sent`; the screen then opens a prefilled `mailto:` until the server mails it.
  Seed invoices count as sent when issued, and a payment finds its invoice
  through `invoicesNow()`, so it can be recorded on one issued on screen.
- **A lost lead** — `updateLead()` / `addLead()` in `src/domain/leads/leadWrites.ts`
  refuse Lost without a reason (`loseLead()`); the reason is kept in `Lead.lost`
  and as a note, and is cleared when the lead is reopened.
- **A lead turned into a client** — `convertLead()` in `src/domain/leads/leadWrites.ts`
  needs `pricing` and refuses a lead that is not Won or is already a client,
  and the client is written through the same `saveClient()` that the Clients
  tab uses, with the lead's deal value behind `pricing`. The Won banner opens
  `ClientForm` drafted from the lead; once saved the lead keeps the client's
  number and the banner becomes "Open client".
- **A recruit who joins** — `joinCandidate()` in
  `src/features/hrms/recruitment/hiring.ts` writes the staff record through
  `saveStaff()` and marks the candidate Joined in one step, and
  `moveCandidate()` refuses Joined, so a recruit cannot join without a record.
  An opening has `n` seats: once that many of its candidates have joined
  (`freeSeats()`), the next is refused until a new opening is raised.
  The hiring board opens `StaffForm` drafted from the candidate (`joinDraft()`)
  with the date of joining as today in IST.
- **An opening** — `openingProblem()` in `src/features/hrms/recruitment/hiring.ts`,
  called by `addOpening()`, which also numbers it.
- **A payroll file carrying PAN, UAN, ESIC numbers or bank accounts** —
  `exportRefusal()` in `src/features/hrms/payroll/payrollFiles.ts` needs
  `people` as well as `pricing`, the same capability those fields need on a
  person's page.
- **A colleague's performance record** (quality scores, defects, stage timings on
  `/staff/:id`) — `personAccess().performance` in
  `src/features/configure/people/detail/personDetail.ts`: the person themselves,
  `people` or `assign`.

**Every write takes its actor and checks the capability itself.** A store
writer's first argument is the `Actor` (`src/domain/auth/permissions.ts`) —
the decision writers too (`decideOvertime`, `decideCorrection`, `decideSwap`,
`decideLoan`), and a correction has one writer, in `timeclock.ts` — and it
returns `refusal()`'s sentence (or `null` once written; `Saved` where it makes an id) — naming the capability and the actor's role —
instead of writing; the screen shows that sentence and disables what it cannot
do. A route guard or a hidden button is presentation, not the rule. The
capabilities: `people` for staff, roles, departments, the company profile, the
leave policy, the time rules and hiring; `config` for SLA, budgets, the SLA
clock, statuses, naming and link types; `pricing` for pay settings, pay runs,
loans, invoices and payments, clients, prefixes, leads, petty cash, order costs and payroll
files (with `people` too where a file carries identifiers); `assign` for
assignment, assignment rules and levels, and for reading a
colleague's performance record (as does `people`); `all` for county records, the
link check (refused as “Changing the link check”, not as a county record),
QC scoring rules, new orders,
cancelling an order and rating any stage but your own; `qc` for ratings, within
the pairing above. Order edits are split as above; finishing a
stage needs it to be yours or `assign`. Clocking in, filing
leave, claiming overtime and asking for a swap are for your own record only.
Leave and attendance decisions are the first checks on registry keys:
`leave.approve` decides leave, `leave.view` shows colleagues' leave and the
whole calendar, `attendance.approve` decides corrections, swaps, overtime and
late marks, and `attendance.view` opens the team attendance; on the server
`attendance.approve` is derived from the three `attendance.approve_*` keys
(`serverCaps.ts`). The seed's Lead and Company admin hold all four, Staff none.
A role editor can grant or take away only what their own role holds
(`grantRefusal()`), which also bounds the role they can hand a person, and a
locked role keeps its lock and cannot be removed.

**Pricing is behind `can('pricing')` on every money element**, and
`npm run check:pricing` (`scripts/pricing.mjs`, run in CI's browser job) signs
in as a lead and fails on any dollar figure on any route or tab. A new money
element that forgets the check fails there. It skips one named exception: the
charge rows and the charges total on the order page (`data-charge`) and the
charge entries in its Activity (`data-kind="charge"`), which everyone on the order
sees (owner, 17 Nov 2026); the client's fee and the fee + charges total stay checked.

**Logic goes in a `.ts` beside its page** (`src/features/**/*.ts`); a `.tsx`
only renders. `src/features/production/orders/fromMail.ts` and
`src/features/insight/reports/money/money.ts` are the pattern.

Three smaller rules hold across screens: every time on screen carries its zone
(`TZ`), because for staff in India a bare time is a 9.5-hour misreading — an
arrival hour is client time, `fmtHour()` (`9:00 ET`); a shift, a punch, a late
mark and a correction are staff time, `ist()` / `shiftHours()` in
`src/domain/attendance/workingDay.ts` (`09:30 IST`), and the time clock stamps a
punch with `clockNow()`, on the India clock the shifts are written in; a table
or chart axis may carry the zone once in its heading instead of on every cell; a
`Field` labels its control, so a new form needs no `aria-label`; and a money
figure never breaks, so negatives use a true minus (`signed()` in
`src/shared/lib/format.ts`) and KPI figures scale rather than wrap.

## 7. Where code goes

Layers, bottom up: `src/data` → `src/shared/lib` → `src/domain` →
`src/shared/{hooks,ui,editors}` → `src/features/<group>/<feature>` → `src/app`.
A module imports only from its own layer or the ones below it.

- A module used by one feature lives in that feature's folder. Once a second
  feature needs it, it moves down by what it is. Rules, stores and the facts
  they answer go to `domain/`, which holds no rendered UI — its only `.tsx` files
  are the context providers over its stores. A pure helper that knows nothing
  about the business goes to `shared/lib`. A component, hook or form goes to
  `shared/{ui,hooks,editors}` whether or not it knows the business: that layer
  sits above `domain/` so it can (`StaffForm`, `RatingsTable`, the `Due` chip),
  and it is the only place UI shared by two features can live.
- Facts the app shell shows (badges, alerts) live in `domain/` even when only
  one feature uses them.
- A feature never imports another feature, and nothing imports `app/`.
- Leave a folder only through `@/`. Only a same-folder `./x`, or a `./sub/x`
  into a folder beneath it, stays relative, so the boundary rules in
  `eslint.config.js` see every crossing. The rules match plain paths, so a path
  written any other way is refused outright (`STRAIGHT`): a `./`, `../`,
  doubled or trailing slash after `@/`, or a `.ts`/`.tsx` suffix
  (`allowImportingTsExtensions` would otherwise let `@/data/people.ts` past the
  seed rules). A seed module an edit store owns may not be `import()`ed at all
  (`SEED_DYNAMIC`), since a dynamic import names none of what it takes, and
  `tests/repo/seed.test.ts` normalises a specifier before it looks. A bare `src/…` specifier is a lint error
  (and no longer resolves: the tsconfigs have `paths` and no `baseUrl`), and a
  dynamic `import()` is held to the same boundaries as a static one, by
  `ImportExpression` selectors in `no-restricted-syntax` built from the same
  patterns (`dynamic()` in `eslint.config.js`). `server/` imports nothing from
  `src/` but `src/data`, by a straight path — a `..` after `src/data` is a lint
  error too. A module at the root of `src/` belongs to no layer and may import
  nothing.
- A feature's page files sit at its root. Its sections split into the same
  sub-folders everywhere: `tabs/` for the tabs of a root page (`*Tab.tsx`),
  `forms/` for the forms a root page opens (`*Form.tsx`), and `detail/` for a
  detail page (`*DetailPage.tsx`) together with everything only it uses — its
  tabs, sections, forms and their `.ts` logic. What a root page and the detail
  page share stays at the root. `src/features/insight/reports/` is the one
  exception by size: each report tab is a folder of its own, with what the tabs
  share at the root.
- Two paths under `src/`, `server/` or `tests/` never differ only by case or
  by `.ts`/`.tsx`, because on a case-insensitive disk `./leavePolicy` then
  resolves to `LeavePolicy.tsx` (`tests/repo/paths.test.ts`). A domain folder's
  main module takes the folder's name (`people/people.ts`, `orders/orders.ts`).
- Hooks live in `src/shared/hooks/` even when they return UI (`useNotBuilt`,
  `useBudgetHelp`); `shared/{hooks,ui,editors}` are one layer and may import
  each other.
- Tests live in three folders: `tests/repo` holds the repository rules (comments
  and documents, seed writes, path collisions, date formatting, console calls,
  stylesheet classes and custom properties, contrast, toasts),
  `tests/domain` the domain rules (permissions, roles, status moves, ratings,
  order writes, leads, hiring, money, invoices and their writes, payroll, pay
  runs, loans, the single-key switch) and `tests/lib` the pure helpers in
  `src/shared/lib` (the HTTP client and its error parsing, on a stubbed
  `fetch`, and the logger's redaction and levels). There are no tests
  of features, and `tests/repo/paths.test.ts` fails on a `*.test.ts` anywhere
  else. `tests/domain/setup.ts` puts every store back to its seed and the clock
  back on `SEED_NOW` after each test; a test that needs another instant calls
  `setClock()` from `tests/domain/clock.ts`. They are type-checked as strictly
  as the app (`tsconfig.test.json`).
- A component file stays under 400 lines and a hand-written `.ts` module under
  300 (`max-lines` in `eslint.config.js`, blank lines not counted; `src/data` is
  exempt). A longer screen splits by section into files beside
  it; a longer module splits by concept — the engine into `day.ts` (the
  synthetic day), `narrow.ts` (one stage's pool and why it emptied), `engine.ts`
  (the run and the board) and `workload.ts` (who and which department has what);
  payroll into `payroll.ts`, `structure.ts`, `fiscalYear.ts`, `settlement.ts`
  and `amountInWords.ts`; orders into `orders.ts` (the store and every read) and
  `orderWrites.ts` (every write and the rule it checks).
- A table is a `DataTable` (`src/shared/ui/DataTable.tsx`, on TanStack Table);
  FlexTable is gone, and a hand-made `.trow`/`.cell` is a lint error (two lint
  messages in `eslint.config.js` still name FlexTable: read DataTable). It pages
  at 25 rows by default, and each person can choose 25, 50 or 100 under the
  table (`tablePrefs.ts` keeps it); the line under it gives the count, the
  selection and numbered pages (it is left out when every row fits on a 25-row
  page), so a table neither caps its rows nor offers "Show all". A `fill` table's
  header is sticky in its own scroll box; any other table takes its natural
  height, so a table with more of the page after it never scrolls inside the page. A column sorts when its cells carry text or a number (`sort: false` on
  the column turns it off; `Cell.sort` gives a date or a rank its value).
  The `density` prop is the screen's default (`compact` on My work and Orders).
  Density is no longer a table preference: a person's own is an appearance
  setting (`data-density` on `<html>`, under Keyboard, theme and phones), whose
  tokens no kit rule reads until step 2. Column visibility (per table) is kept
  in `tablePrefs.ts` (localStorage) and offered in the View menu only on a
  table with a filter bar and a column that can hide.
  `emptyText` is required and says why the table is empty and what to do next;
  with a pill or search active, the empty row also offers "Clear filters". A table whose
  default pill is not All passes it as `homePill`, so that pill shows no "Clear all". Orders keeps
  its views in the band's tabs instead: `pillsFor()` in `src/domain/orders/ordersFilter.ts` gives each
  role its own (staff Mine now, QC To check, a lead Open first), `matchesPill()` and
  `matchesFilters()` decide an order, and `facetCounts()` counts each option with the other
  filters applied.
  Beyond `raw` for a rich cell there are `Cell.tone`, `small`, `mono` (a figure) and `id` (an order number), `DataRow.label`
  (a clickable row's accessible name) and `className`, `footer` (one node per
  column, a totals row on every page), `below` (a last row, such as "Show N
  more"), `frame={false}`
  inside a card that already frames it, `loading` (skeleton rows), and `fill` on a
  screen whose last piece is the table: the page stops scrolling, the rows scroll in a
  box that takes the rest of the viewport (never under `--table-min-height`; below that
  the page scrolls again), and the footer and the bulk bar stay in view. `DataTable` turns
  `fill` off by itself below 640 px and whenever anything visible follows the table on the
  page (`contentAfter()` in `tableGrid.ts`), so the page scrolls instead of a box inside it. On a phone a `fill` table's bar is compact:
  search and a **Filters** button on one row, the pills as a sideways chip strip, and `more`
  (`RowAction[]`) in a ⋯ menu for what the page head hides there, such as Export. A column takes
  `pin: 'end'` (its cells stay at the right edge, for row actions), `hideBelow` (`sm`, `md`, `lg`,
  `xl`: dropped below 640, 820, 1024 or 1280 px) and `card`; `mobile="cards"` shows each row below
  640 px as a card with the primary column, up to three secondary ones and the pinned actions
  (`cardLayout()` in `tableGrid.ts`). When the rows scroll sideways a "More columns →" cue shows
  at the right edge. `num: true` on a money or count column right-aligns its header, cells and
  footer with tabular figures, so no cell aligns itself by hand. `page` and `onPage` make the page
  controlled, for a screen that keeps it in the address (Orders' `p`); a change of filter, search
  or sort sends page 0 back through `onPage`.
  It is one component for every table: a screen switches parts on or off with
  `features` (`TableFeatures` in `src/shared/lib/tableGrid.ts`): `resize` (drag
  or ←/→ on a column edge, double-click to fit; widths per person and table in
  `tablePrefs.ts`), `menu` (the header's ⋯: sort, fit, hide, reset widths),
  `keys` (↑/↓, Home/End, Shift to extend, Space to tick, Enter to open, Esc to
  clear, acting only when the table's scroll box itself has focus) and `sizes`
  are on by default; `select` (a tick column, Shift-click ranges, a header box
  that takes every matching row, and the bulk bar) is off unless a screen asks,
  as Orders and My work do. The bar's only actions are Copy (the shown columns
  as tab-separated text for Excel) and Clear; per-screen actions wait on the
  owner. The decisions sit in `tableGrid.ts` and are tested there. The
  pivot grids stay on `MatrixTable`.
  Filters follow one pattern (the approved `docs/redesign/filters-preview.html`,
  "Balanced"): `FilterBar` tucks every dropdown filter that is not set
  (`Combobox facet`, or anything marked `data-facet`) behind one **+ Filter**
  button once a bar has three or more, while a set one stays out as a chip and
  quick buttons, ranges and selects always show. Status buttons go through
  `QuickViews` (four out, the rest under **More**; `out` changes the four). Orders passes
  `mode="chips"`: Stage, Due, With, Client and More always out, each a `Combobox facet multi`
  with counts and "Show N orders", the set values as removable `tags`, a `sort`, Clear all and
  Save as view (kept per person by `saveView()` in `tablePrefs.ts`, joining the band's tabs).
  `RangeBar` shows its dates
  only for Custom; `StagePipeline` is one **Stage** button in the bar whose list hides empty waiting stages behind "Show empty" (on the dashboard, `hideEmpty`, every empty stage).
  A new screen passes its filters this way rather than laying out its own. The Two card lists that are not tables keep a
  cap, My work's Finished today and the Quality report's defects:
  `useCappedList()` (over `src/shared/lib/cap.ts`) with `ShowAll`, which folds
  back when the list's items change. Anything a row needs worked out is worked
  out once for the list in a `.ts` helper, not per row in render.
- A board is a `Kanban` (`src/shared/ui/Kanban.tsx`, on dnd-kit): the caller gives the columns,
  the items, `renderCard` and an `onMove` that returns a refusal sentence (or throws a `Refusal`),
  `HANDLED` when it handed the move to a dialog (the card goes back with no refusal), or `{ undo }`;
  the card moves at once (each card's pending move kept on its own), goes back with the refusal shown
  on it if the write refuses, and `moved` gives a toast with Undo only when the move returned its own
  `undo`, which captures what it changed. `canMove` refuses before the write and shows on the column
  under the pointer. Cards move by their grip, by mouse, touch or keyboard (Space, arrows, Space),
  with every step announced; the lane logic is `src/shared/lib/kanban.ts`, tested. Leads' board is
  the reference; the Orders board and the hiring boards use it too. When the columns scroll
  sideways the right edge fades, as a tab strip's does.
- A store module that sits beside the rules for the same thing is
  `<thing>Store.ts` (`company/companyStore.ts`, `leave/leaveStore.ts`,
  `loans/loanStore.ts`, `petty-cash/pettyStore.ts`); a module that is both the
  store and its rules takes the thing's name (`orders.ts`, `leads.ts`,
  `hiring.ts`, `payruns.ts`).
- A new feature folder must be added to `FEATURES` in `eslint.config.js`;
  until it is, it cannot import from any feature, its own included.

**Screens are built from shared components only.** No `.tsx` outside
`src/shared/ui` writes a raw `<button>`, `<input>`, `<select>`, `<textarea>`,
`<table>`, `<label>` or `<a>`; each comes from `src/shared/ui` (`Btn`, `Press`,
`IconButton`, `Pill`, `LinkButton`, `Seg`, `Input`, `Select`, `Textarea`,
`Checkbox`, `Radio`, `MatrixTable`/`Th`, `Anchor`), which carries the
kit's classes and an accessible name. `Field` is the one thing that writes a
`<label>`: a control inside it takes `field`, a control with no visible label
takes `label` (its accessible name), and one with neither does not type-check.
The `RAW` entries of `no-restricted-syntax` in `eslint.config.js` fail the lint
gate on any of the seven in `src/features`, `src/app` and
`src/shared/{editors,hooks}`, naming the component to use. Recurring spacing
goes through `Note`, `Inline`, the `top`/`bottom`/`margin` props of `Card` and
`Banner`, or a utility class, rather than a fresh inline style.

The other shared pieces: `DataTable` for a table (above); `DatePicker` for a
date, typed in the company's format or picked from a calendar, with its `zone`
printed beside it (staff dates `IST`, order and client dates `ET`) and stored as
before, `usDate()` or `iso()`; `Combobox` for choosing a client, county or
person, on `Select`'s props; `RowActions` for a row with two or more actions,
never on a queue, where an action that cannot run stays in the menu, disabled,
with its refusal; `Tip`, the tooltip on an `IconButton`'s `label`, a clickable
`Kpi`'s `hint` and a `Bar`'s `title`, which opens on hover and on keyboard
focus; `LineChart` (`Chart.tsx`, Recharts, kept in its lazy route's chunk); and
`Loading` around `Skeleton` pieces the size of what replaces them, while a route
slower than 300 ms shows `RoutePending` (`src/app/RoutePending.tsx`). `Palette`
(Ctrl+K or ⌘K, or the top bar's Search; lazy-loaded on first open) opens on its actions (New order,
Add lead, Add staff and Apply for leave, each only where the person's nav shows that screen and
`can()` allows it, plus Appearance and Keyboard shortcuts) and finds pages (with the Company tabs and the setup checklist for whoever may open Company), the account menu's Sign-in and security, Reset demo data and Sign out (each only where that menu offers it), orders, people and clients
(`src/app/palette.ts`), each through the check its own screen makes —
`visibleNav()`, `ordersFor()`, `personAccess().performance`, `CLIENT_CAPABILITY`
— and no result line shows money (`check:pricing` searches it as a lead).

**A form is `Form` over react-hook-form.** `useZodForm(schema, defaults)`
(`src/shared/hooks/useZodForm.ts`) takes a zod/mini schema kept beside the form
(`swapSchema.ts` beside `SwapForm.tsx`, built from the checks in
`src/shared/lib/forms.ts`) and validates a field once it is left, then as it is
typed. `<Field name>` binds its control through the form and shows the schema's
message under it, so that control takes no `value` or `onChange`. What a schema
cannot know — the sentence a domain writer refuses with — goes to
`useFormAlert().fail()` and shows in `FormAlert` inside the form, never in a
toast; a submit that drew no refusal counts as saved. A settings panel that is not
a `Form` keeps a draft instead of writing on every keystroke: `useDraft(saved, write)`
(`src/shared/hooks/useDraft.ts`, over `src/shared/lib/draft.ts`) holds the changed
fields, and `DraftBar` shows “N unsaved changes” with Discard and Save, writes field
by field until one is refused (the refusal shows in the bar, the rest stay in the
draft) and asks before leaving while a change is unsaved. Leave policy and Payroll
settings use it; the company profile still saves as it changes. Every `Form` blocks leaving while it is dirty
(`useUnsavedGuard`: a route change, a reload or closing its dialog asks first),
except sign-in, which passes `guard={false}`, and a page form shows `SaveState`
(“Unsaved changes”, then “Saved” with the time and zone) in a polite live
region. That question, `confirmLeave()`, stacks on top of the dialog it guards;
`openModal()` still replaces whatever dialog is open.

Those components are wrappers over the shadcn primitives in
`src/shared/ui/primitives/`: a screen uses the wrapper, never a primitive, so
the wrapper's API is the only thing a screen depends on. The one exception is
the app shell (`src/app/AppShell.tsx`), which renders the `Toaster`, the
`TooltipProvider`, the navigation `Sheet` and the modal `Dialog` itself; `tests/repo/paths.test.ts`
fails on any other module under `src/features` or `src/app` that imports a
primitive. The shell's dialog takes a spec with a new title as a new dialog and
focuses its first control, or the dialog itself when its body has none (focusing
× would open its tooltip, and the first Escape would close only that); one opened again under the same title keeps focus
where it is, because the rule editor reopens itself to show a refusal. The rule
editor reads its draft from a store rather than being reopened as it is typed
into, so a controlled field keeps every keystroke.
A primitive is added the first time a wrapper needs it, and exports only what
is used (knip). A primitive knows nothing of the screen it sits in: no
`in-[.class]` variant. The wrapper or caller that renders the context passes
the look instead — `inBar` (`src/shared/ui/style.ts`) and `DatePicker`'s `bar`
for a control in a filter bar, `cellChips` on `DataTable`'s cells, the sign-in
page's own classes for its inputs and checkbox.

## Toasts, dialogs, listboxes and disabled controls

**A toast reports what happened, and nothing else.** `toast()` from `useUi()`
takes a `ToastSpec` (`src/shared/lib/toastSpec.ts`): a `title` that says what
happened (“Split added”), `rec` for the record it happened to (an order number,
a person, a client, printed in mono), `text` for one line more, and optionally
an `action`, a `link` or a `progress`. The `tone` defaults to `ok`; `ok`, `info`,
`warn` and `mini` time out, `err` and `loading` stay until dismissed. An Undo is
an `action` with `undo: true` (it holds the toast for 10 s), offered only when
the write can really be undone. Signing in, out or as someone else clears every
toast and dialog (`toast.clear()`, run by `UiProvider` when the signed-in person
changes), so no Undo outlives the person who made it. A refusal is never a toast: it is an inline
`Refusal` or the form's `FormAlert` (`tests/repo/toastRules.test.ts` fails on a
`toast()` whose argument names a refusal). Money never appears in a toast for
someone without `pricing`; the same test fails on a toast with money in a file
that never checks `pricing`, and `check:pricing` is the real net.

**A dialog asks before a consequential write, and says only what is true.**
`useConfirm()` (`src/shared/ui/Confirm.tsx`) takes an `intent`: `check` for an
ordinary confirmation, `override` for going past a rule (a warning icon and the
rule named in the body), `loss` for something that cannot be undone (a
destructive button, and `typeToConfirm` when the loss is large). `facts` lists
what will change, `reason` makes the person write why, and `blocked` disables
the confirm with its reason. The body and the button claim only what the write
does: if the action cannot happen here (no server, no capability), `onConfirm`
throws a `Refusal` (`src/shared/lib/refusal.ts`) and the dialog shows its
sentence in place and stays open, rather than closing as though it worked.
The inline `Refusal` panel (`src/shared/ui/Banner.tsx`) names what was refused,
what the permission lets someone do and who can grant it, and always offers a way
back (Go back, unless `back` gives another). A refusal sentence never shows a
capability code: `capWords()` in `src/domain/auth/capWords.ts` turns a key into
words (“see every order”), and `denied()` / `deniedByServer()` build the sentence
every book and `refusal()` return (“… needs permission to see pricing and
invoices, and … Ask a company admin for access.”), which the toast guard
recognises.

Both dialog paths draw the same frame: `DialogTop` (`src/shared/ui/DialogParts.tsx`:
intent icon, title, an optional description that becomes `aria-describedby`, and
the one × button, `CloseX`), a `.tf-dialog__body` that alone scrolls, and a footer
band that stays in view — `.tf-dialog__footer` for `ModalSpec.footer`, and a form's
own `FormActions` inside a dialog get the same band. On a phone the dialog is a
bottom sheet whose footer stacks full width (primary on top) above the safe area,
and its checkboxes, switches and inputs get 44 px targets. A `Disabled` reason
(`tf-why`) sits on its own line above the buttons. While a `Btn` or `Press` with
`busy`, or a submitting `Form`, sits in an `openModal()` dialog, Escape, the
backdrop, × and `closeModal()` do nothing (`useModalHold` in `UiProvider.tsx`).
`Peek` returns focus to its opener, or to the same control or row (`data-row-id`)
when the opener was re-rendered.

**A listbox finds; it does not hide.** Choosing a client, county or person is a
`Combobox` (`src/shared/ui/Combobox.tsx`, `tf-trigger` and `tf-listbox`, typed
search, groups); choosing who does a stage is a `PersonPicker` on top of it,
which lists everyone in the stage's department with their load and
availability as the option's description. Anyone can be selected: someone on
leave, off shift or at their target is described, never hidden or disabled,
and picking someone at their target goes to `onOverTarget`, where the screen
says so before it assigns. A lead overriding availability is what the picker
is for.

**A disabled control says why.** `Btn`, `Press`, `IconButton`, `Pill` and
`LinkButton` take `why` beside `disabled`; the `Gate` type in
`src/shared/lib/buttonProps.ts` requires it when `disabled` is a boolean, the
controls throw at render without it, and the reason is a `Why` note the control
points at with `aria-describedby`. `Select` and `Combobox` take `why` too but do
not yet require it: nine call sites still disable one without a reason, and
each needs its sentence before the check can be turned on. `blockedBy(…)` picks the first reason that
applies. The reason is the sentence the person needs (“Enter all six digits of
the code.”), not a restatement of the label.

## Keyboard, theme and phones

**Shortcuts** are one table, `SHORTCUTS` in `src/shared/lib/shortcuts.ts`: on the
production seat `j`/`k`/Enter move through the queue, `n` opens the next order
in it (`nextInQueue()` in `src/domain/orders`, the same order My work lists),
`f` finishes the stage the Finish button would and `r` goes to its rating; `?`
lists them (`ShortcutHelp`) and Ctrl K or ⌘K searches. Single keys are a
per-person setting, off in the help dialog's switch
(`titlecrm.singleKeys.<personId>`), because WCAG 2.1.4 requires a way to turn
them off. They do nothing while focus is in a field or inside a combobox,
listbox, menu, sheet or dialog, or while another dialog is open:
`useShortcuts` asks `shortcutAllowed(document.activeElement)` and
`otherDialogOpen()` (`src/shared/lib/shortcuts.ts`) before it runs a single
key, and `tests/domain/shortcuts.test.ts` holds `shortcutAllowed()` to that
list. A new popup that takes focus carries one of those roles, or `j`, `k`,
`n`, `f` and `r` fire inside it.

**Theme, text size and density** are one `Appearance` (`mode` system, day or
night; the `day` and `night` theme ids; `text` normal or large; `density`
comfortable or compact), chosen on Settings › Appearance (`/settings/appearance`,
`src/features/configure/settings/AppearancePage.tsx`), which the account menu's
Appearance item and the palette's Appearance action open. The seven themes are
`THEMES` in [`src/shared/lib/appearance.ts`](src/shared/lib/appearance.ts):
Day, Paper and High contrast in the light; Night, Catppuccin Mocha, Lamplight
and High contrast night in the dark. On Match system the device's
`prefers-color-scheme` picks between the day and the night theme, and follows
it while the app is open. The store in `appearance.ts` sets `data-theme`, and
`data-text="large"` and `data-density="compact"` when chosen, on `<html>`. It
keeps two keys: `titlecrm.theme.<personId>`, each person's own (JSON of
`Appearance`), written only when they choose, and `titlecrm.theme`, a device
copy of the last one applied. [`public/theme.js`](public/theme.js) reads the
device copy and sets the same attributes before first paint, because the
person is not known that early; signed-out screens keep that copy, and
`SessionProvider` swaps in the person's own on sign-in (`setAppearanceOwner`).
It is a file and not an inline script because the CSP is `script-src 'self'`;
it repeats the theme ids, so a new theme goes in both lists. An old stored
`dark` or `light`, an unknown id or broken JSON falls back field by field. A
colour a component or a new rule needs is a token with a value in every theme
block, not a literal. Nothing checks that by itself: the kit
keeps a few literal translucent whites on the Ink toaster (the quiet action and
the progress track) and the print sheet in `index.css` pins its colours, and every
other colour is a token (the scrims are `--overlay`). What is enforced is the
result: `npm run smoke` runs axe on every route and fails below AA. The final
test phase makes it run every theme at 1440 and 420 px; until then it still
toggles `body.dark`, which no longer themes anything, so it audits Day only. Text on `--primary` is `--primary-foreground`, which is dark in the
dark themes because white on their lighter primary is under 3:1.

**The top bar** carries a trail on detail and sub-pages (`trailOf()` in `src/app/trail.ts`:
Orders / 4192254-2, the parent a link), only the page's name on a phone, and nothing on a root page,
a refusal or a 404 on wider screens, where the sidebar already says where you are. The bell counts
what is unread: on seed data the alerts (`src/domain/notifications/seedInbox.ts`, read marks kept for
the session, an alert raised again when its wording changes), each dated by when it arose or was first
seen, and only alerts whose screen the person may open.

**Phones.** Below 820 px anyone without `all` gets `BottomNav` — My work,
Orders, Leave, My payslips and More, which opens the drawer with only what the bar lacks — and the page and
its toasts sit above it. On a touch pointer or below 640 px, buttons, inputs, triggers,
tabs, menu items, quick-view pills, the back link and the toast's close are 44 px targets;
everything else keeps the 24 px AA floor that `npm run smoke` checks with axe
at 420 px. A checkbox is an 18 px box in a 24 px hit area.
`MatrixTable` scrolls in its own box with its first column pinned, so the
first column is the row's name (the Assigned pivots carry no rank column for
that reason), and a first column that would fill a phone's box is capped
there (Roles' Permission column is `40vw` below 561 px); a `Kanban` shows one
column at a time below 640 px, snapping as it scrolls, with the next column peeking and a
`Seg` of every column and its count above the board that scrolls to it (`laneAt()` in
`src/shared/lib/kanban.ts`).

## Logging

Everything is logged through `log` in `src/shared/lib/log.ts` (`debug`, `info`,
`warn`, `error`, each `(message, detail?, context?)`), and nothing else under
`src/` calls `console`: `tests/repo/console.test.ts` fails on a `console.`
anywhere in `src/` but `log.ts`. It is a test rather than `no-console` because
`eslint.config.js` is closed to edits.

- Every entry carries the route, tenant and role, set once through
  `setLogContext()` (the route by `AppShell`, the tenant and role by
  `SessionProvider`), plus a request id where there is one.
- The message and the detail are redacted before anything sees them,
  recursively through objects and arrays: by value (PAN, Aadhaar spaced or not,
  bank account numbers, IFSC, email, phone) and by key name (a key with a word
  such as `password`, `token`, `secret`, `authorization`, `pan`, `aadhaar`,
  `account`, `uan`, `esic`, `email` or `phone` loses its whole value).
- In development every level goes to the console. In production `debug` and
  `info` are dropped and `warn` and `error` go to the sink, which is the console
  until `setLogSink()` replaces it. There is no log endpoint on the backend and
  no Sentry yet; whichever comes is a sink, not a dependency of the callers.
- The HTTP client logs every failed request by method, path, status, code and
  request id, never a body: a network error, a timeout or a 5xx as `warn`, any
  other answer (a refusal the screen shows, a probe's 401) as `info`.
  `ErrorBoundary` and `RouteError` log what they catch as `error`.

## Security headers and the gallery

`vercel.json` sends a Content-Security-Policy (scripts, fonts and connections
from the app's own origin only, so no inline script: the theme boot is `public/theme.js`; inline styles allowed, no framing), `Referrer-Policy: same-origin`, `nosniff` and a
Permissions-Policy. `npm run smoke` applies the same CSP to every response it
serves (read from `vercel.json`, so the two cannot drift) and fails on a
violation. `tests/repo/hygiene.test.ts` fails on `dangerouslySetInnerHTML` or
`.innerHTML` under `src/`, and on a `VITE_` variable whose name looks like a
secret (`SECRET`, `TOKEN`, `KEY`, `PASSWORD`, `PRIVATE`), because every
`VITE_` value is bundled into the page.

`/gallery` (`src/app/Gallery.tsx`) shows the shared components on one page
for development. The route exists only under `import.meta.env.DEV`
(`src/app/router.tsx`), so it is not in `dist`.

## No comments, no docs

The code carries no comments and the repository no documentation besides this
file. The only comments allowed are functional directives — `eslint-disable…`
with its reason, `@ts-expect-error`, `/// <reference>` — plus the
`AUTO-GENERATED` header a data generator may write. A reason that needs writing
down goes in this file. `tests/repo/hygiene.test.ts` fails the test gate on a
comment or a document anywhere else.
