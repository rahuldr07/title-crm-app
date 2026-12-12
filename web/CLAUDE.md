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

CI runs lint, typecheck, test and knip as parallel jobs, and builds once in a
`build` job whose output the `budget` and `browser` jobs reuse. `budget` holds it to the bundle budget in
`scripts/budget.mjs` (`npm run budget`); its lab vitals are reported as a warning,
not a failure, because shared runners vary too much to gate on. The `build` job
also fails a stale `src` permission registry (`npm run registry -- --check`).
`smoke` and `browser` serve the build (`npm run preview`, :4173) as parallel jobs
and run these scripts against it (smoke alone in its job, the rest in `browser`),
each one even when an earlier one fails, and upload their logs on a failure or a
timeout: `npm run smoke` (every route, as an admin; its themes are under Keyboard, theme and phones),
`npm run check:pricing` (invariant 6), `npm run journeys`
(`scripts/journeys.mjs`) and the four `npm run flows:*` scripts
(`scripts/flows-{orders,billing,hr,setup}.mjs`, every business flow end to end as
its real role-holder at 1440 and 390 px, against `PREVIEW_URL`). The journeys are a journey per role — staff land on My work and find no `$`,
send a shift swap from My time's New request, open the order their card names and
press `f`, a lead reassigns a stage and sees the exception count
fall, an admin searches the palette and saves a new lead and a new order — plus
a menu walk (staff, QC, the lead and the admin each see their own `Main
navigation` list, and every link in it opens without a refusal) and a redirect
walk (`/company?tab=Roles`, `/leave?apply=leave`, `/staff/pd?tab=Work` land on
their new addresses with the query kept). Smoke keeps every old address in its
route list on purpose, beside the new ones: that is where the redirects stay
tested. All
of them block `/api/*` (smoke through `SMOKE_DEMO=true`), so they sign in through
the demo identity on seed data (`VITE_DEMO_IDENTITY`, set in `.env.production`)
whether a server is up or not: the sign-in form speaks the FastAPI contract, and
`web/server` serves no sign-in: `/api/auth/*` answers 503 on purpose, so a demo build falls back to the
seed identity (open decision 89 closes that before real records).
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
invariant 3), the new order's due preview, the lock screen's clock and the names of exported files. Everything the seed draws stays on `now()`, because the design's figures are
pinned to it. Reaching for `wallNow()` anywhere else breaks the reproducible numbers, so a new use needs the
same reason: the figure is computed by the server, not the seed.

The company's SLA-clock
setting is `setSlaClock()` in `src/domain/assignment/turnaround.ts` and has nothing to
do with this one.

## 2. The tokens are the visual contract, and the kit draws with them

There are four stylesheets, and they stay four, apart from `public/reference.css`
(open decision 115). Each person picks a layout in Settings › Appearance:
`data-ui="reference"` (the default) or `data-ui="main"` on `<html>`, set by
`public/theme.js` and `src/shared/lib/appearance.ts`, saved per person and on the
server through `src/domain/appearance`. `public/reference.css` is generated and
holds only `:root[data-ui="reference"]` rules; it is linked only for that layout.
A screen that differs in markup reads `useVariant()`. The four:

- [`src/styles/tokens.css`](src/styles/tokens.css) is the contract: every
  colour, radius, shadow, space, size, face, duration and z-index as a custom
  property. The colours are one block per theme, keyed by `data-theme` on
  `<html>` (Day is also `:root`), and every block defines the same carriers:
  `--background`, `--card`, `--surface2`, `--surface3`, `--border`,
  `--control`, `--foreground`, `--ink2`, `--placeholder`, `--primary` and
  its partners, the `-solid` / `-soft` / `-text` trio of each state (`danger`,
  `warning`, `success`, `info`) and of the six hues (`--hue-blue` …
  `--hue-green`), `--edge` and `--bw` (a card's edge, drawn only in the contrast
  themes), `--link-deco`, `--scrim`, `--shadow-float`, `--shadow-modal`. The
  scales are on `:root`, with `:root[data-text="large"]` and
  `:root[data-density="compact"]` changing them. There is no alias block: step 2
  of the redesign retired it, and nothing outside the Commitment report names an
  old token (`--muted`, `--input`, `--destructive-strong`, `--hero-*`, `--band`,
  `--ink-*`, `--field-h`, `--radius-md`, `--shadow-sm` …). Last comes the report's
  own copy of the old tokens and fonts on `[data-look="classic"]` and
  `main:has([data-look="classic"])`, light, with its dark values under the four
  dark theme ids. It sits in the `base` cascade layer.
- [`src/styles/kit.css`](src/styles/kit.css) is the component kit, the `tf-*`
  classes drawn from the redesign's base (`docs/redesign/ui-2026-11/base/components.css`)
  under the class names the wrappers already emitted, and extended where a screen
  needed a piece the base lacks. It sits in the `design` layer and draws only with
  tokens.
- [`src/styles/classic.css`](src/styles/classic.css) is the Commitment report's
  frozen kit: the old kit rules the report renders, copied once in step 2 and never
  restyled, each selector scoped by `C` = `:is([data-look="classic"], [data-look="classic"] *)`.
  It is edited only when the report is meant to change. It is imported after
  `kit.css`, in the same `design` layer.
- [`src/styles/index.css`](src/styles/index.css) holds Tailwind, the `@theme`
  map that names the tokens for the utilities, a compact element reset, the
  fonts, and the few rules that are the app's own and not a kit component: the
  signed-in and signed-out cards (`.si-*`, `.so-*`), the stage-budget slider
  rows (`.sharerow`), `BarRow` (`.barrow`), the two-card `.pair` and the print
  sheet.

**The guard.** Every comma part of every selector in `kit.css` carries `G` =
`:not([data-look="classic"], [data-look="classic"] *)` on its subject, before any
pseudo-element, layout rules included, so no kit rule reaches the report and the
report draws only from `classic.css`. `G` names the element that carries
`data-look` as well as what is inside it, so a popup opened from the report is
classic throughout: a portalled popup, menu, tooltip or dialog escapes the
wrapper, so the primitives read `useLook()` (`shared/ui/look.ts`, provided by
`page(load, 'classic')` in `src/app/router.tsx`) and set `data-look` on their
content. Three rules stand outside the guard on purpose: `.is-lit`, `:root`'s toast
sizes (`--toast-w`, `--toast-edge`) and `[data-look="classic"] .tf-menu__item`,
which keeps the report's menu item on its old corner. The guard is a selector and
not `@scope (:root) to ([data-look="classic"])` because `@scope` needs Firefox 146
and the floor is Firefox 128 (Tailwind 4's); moving the floor is the owner's call.
`tests/repo/kitGuard.test.ts` holds every part to `G` (and every `classic.css` rule to
`C`), and fails on the guard inside an at-rule's prelude, where it mangles the rule.
`tests/repo/kitNames.test.ts`
fails when a block class starts twice in `kit.css`: wrappers keep their class
names, and a new block name is used only for a new piece.

Two things follow from the copy. A `@keyframes` is global whatever layer it sits
in: `classic.css`, read last, defines `tf-spin`, `tf-pop-in`, `tf-modal-in` and
`tf-sheet-up`, and the report reads `tf-fade-in` from `kit.css`, so those five
names are frozen and new kit motion takes a new name (`tf-sheet-in`,
`tf-drawer-in`, `tf-pulse`, `tf-rise-in`, `tf-ring`). And `.tf-content`, `.tf-main`
and `.tf-column` are ancestors of the report, which `C` cannot reach: a rule that
restyles them adds a `:has([data-look="classic"])` hold (the page frame's padding reads `--frame-top`, `--frame-bottom` and `--frame-bottom-narrow`, which the classic block pins to the old values) or keeps the report's
frame geometry.

`npm run look:guard` (`scripts/look-guard.mjs`, against `PREVIEW_URL`) screenshots
the report's `<main>` with the top bar hidden — the Capture, Preview and Documents
views at 1440 and 390 px under `data-theme` `day` and `night`, plus a print shot of
each view at 1440 — and compares them with the baselines in `.look-guard/`; it must
print "18 of 18 unchanged". Its shots hold the old frame around `<main>` (a
16rem sidebar above 820 px, `.tf-column` with no margin, border or corner, a
64 px top bar), so the shell's own geometry never reaches the comparison, and
`.tf-column:has([data-look="classic"])` takes the report's background, so the
sheet's frame draws no seam around it. The baselines are local (`.look-guard/` is not
committed) and are saved with `--save` from commit 4c2ca03, before the first token
change. Never run it with `--save` to make it pass; save a baseline only when the
report is meant to change.

**The classic reverse map.** Step 2 renamed the utilities in the shared wrappers to
the new names (`bg-surface2`, `text-danger-text`, `border-control`, `rounded-ctl` …),
and the report renders some of those wrappers. So the first classic block ends by
pointing the new names back at the old values — `--surface2` and `--surface3` at
`--muted`, `--control` at `--input`, `--ink2` at `--foreground`, `--accent-soft` at
`--secondary`, each state trio at the old strong, soft-tone and base colours,
`--radius-ctl` at `--radius-lg`, `--shadow-float` and `--shadow-modal` at
`--shadow-lg` and `--shadow-xl`, `--ctl-h` and `--btn-h-sm` at the old control
heights — and the report draws as it did. Two `@theme` lines in `index.css` are
kept only for the report, which is never edited: `--font-weight-bold` and
`--color-success-strong` (its `font-bold` and `text-success-strong`). The tooltip's
classic branch (`primitives/tooltip.tsx`) reads `--radius-md`, `--sidebar` and
`--shadow-lg` through Tailwind's bare `(--x)` form; those names now exist only in
the classic block. `tests/repo/legacyNames.test.ts` fails on an old name (one the classic
blocks define and no other block does) anywhere in `src/` outside
`features/production/commitment/`, `classic.css`, the two classic blocks, the report's
menu item rule, those two `@theme` lines and the tooltip's classic branch, in the
`var(--x)` and the bare `(--x)` form alike.

A colour, radius or shadow changes by changing its token, never by a new
literal in a rule or a component. The old `design.css` and its compatibility
aliases (`--brand`, `--gr`, `--hair`, `--flag`, `--sh1`, `--r-md`, `--t-small`
and the rest) are gone; `tests/repo/classes.test.ts` fails when a `var()`
names a custom property that no stylesheet or inline style defines, and when a
`className` names a kit, sign-in or state class (`tf-*`, `si-*`, `so-*`,
`is-*`, or an old `design.css` name) that has no rule. The frozen `classic.css` is
not held to the first: it still reads the `--c` and `--v` the old wrappers set. Tailwind utilities are
not checked there; a utility on a token is the way to style a one-off.

**Fields are pills (owner, 29 Nov 2026).** An input, a select trigger and an input group are `--radius-full` with a 1 px `--control` outline on `--card` (hover darkens the line, focus and invalid draw it in `--primary` or `--danger-solid` with an inner ring); a textarea is `--radius-card`. The table footer is not sticky: it sits under its table, whose rows scroll in the fill box or the capped box. **Radii are six**, with no other name: `--radius-xs` 6 px, `--radius-ctl` 12,

**Radii are six**, with no other name: on the main layout `--radius-xs` 6 px, `--radius-ctl` 12,
`--radius-card` 18, `--radius-sheet` 24, `--radius-dialog` 28 and `--radius-full`; the reference layout (`data-ui="reference"`) draws ctl 8, card 10, sheet 12 and dialog 14
(`rounded-xs`, `rounded-ctl`, `rounded-card`, `rounded-sheet`, `rounded-dialog`,
`rounded-full`), the owner's reference theme of 25 Nov 2026 (`plans/reference-theme.md`).
`full` is every chip, pill, status, avatar and switch; `card` every card-like
surface (a card, a figure tile, a table's frame, a list item, a menu, a popover, a picker,
a banner, a request card, the paper); `ctl` a button, a field, a tab, a view toggle (`tf-segmented`, as the reference draws List and Board), a sidebar item, a
listbox option, a menu item, a toast and a note or quote box inside a card; `xs` the small things inside them (a checkbox, a kbd, the tooltip,
a toast's record chip, the header's sort and ⋯, a chart swatch); `sheet` the peek
panel and a phone popup; `dialog` the dialog, a phone bottom sheet and the lock
card. **Shadows are two**, set per theme: `--shadow-float` (what floats over the
page: a menu, popover, picker, toast, the bulk and draft bars, a dragged card) and
`--shadow-modal` (dialog and sheet), plus the focus halo `shadow-ring`
(`--focus-ring-input`, 3 px of `--ring`); nothing has a shadow at rest. Tailwind's
own radius and shadow steps are reset in `index.css` (`@theme inline reference`,
`--radius-*: initial`, `--shadow-*: initial`), so no other step exists, and `cn()`
(`src/shared/lib/cn.ts`) knows only these. A line drawn with `box-shadow` — a
spread with no blur, such as a hairline or a selected outline — is a border, not a
shadow: it takes a colour token through `ring` / `inset-ring`. Spacing is
Tailwind's scale in 2 px half-steps, no quarter steps. In CSS, and in an inline
style, a radius or shadow is a `var()` of its token.

**Motion is off**, as in the owner's theme of 26 Nov: `--duration-fast`, `-base`, `-medium` and
`-slow` are 0 ms, so hovers, selections, page changes, menus, dialogs, panels and toasts change
at once, and a new effect takes one of those tokens rather than a literal time. `--duration-turn`
(150 ms) is the one motion left, a chevron or arrow turning. Spinners, the skeleton pulse, the
toast's countdown ring and a card following the pointer in drag-and-drop keep their own timing,
because they show work in progress or follow the hand. `.is-lit` is a still ring for its 1.5 s,
and a row you return to keeps `--accent-soft` (`is-back`).

**Density** is the person's, never the screen's: `:root[data-density="compact"]`
changes `--ctl-h`, `--row-h` and `--nav-h` (40 px, 36 compact), `--cell-py` (8 px, 4 compact),
`--card-pad` (16 px, 12 compact), `--gap` (12 px, 8) and `--stack` (20 px, 16). Under
`@media (pointer: coarse), (max-width: 639.98px)` `--ctl-h`, `--row-h`, `--nav-h` and `--btn-h-sm`
are 44 px in both densities, and `--touch-target` is `var(--ctl-h)` (resolved once on `:root`, so a subtree that sets its own `--ctl-h` must set `--touch-target` too), so every control keeps a 44 px target
on touch and a phone width. The classic block restates the old values (and the old compact ones) so the report
does not move.

**Toasts are a soft colour fill (owner's pick of four, 30 Nov 2026).** The whole toast is tinted by its tone: the tone's `-soft` as the fill, its `-text` for every word, and its `-solid` as the icon's circle (success by default; `data-tone` `info`, `warn`, `err` on `.tf-toast`, read by `li:has()`). The record chip, the close hover and the progress track are a `color-mix` of `currentColor`; Undo, View and Retry are underlined text in the same ink. Toasts stay bottom right. Sonner sets its own `--success-text`, `--warning-text` and `--info-text` on the toaster, so the kit reads the tones through `--toast-ok*`, `--toast-warn*` and `--toast-info*`, aliases declared on `:root` beside `--toast-w`; a toast rule never names those three tokens directly. What the next paragraph says about a toast's colours is the old design; it still holds for the draft bar, the tooltip and the "+N more" pill.

**The inverse surface.** The toaster, the draft bar and the tooltip
are the theme turned inside out: an `--inverse` fill with `--card` text, a pair
that holds AA in every theme (`--inverse` is navy `#16365F` in Day, after the owner's
theme of 26 Nov, and each other theme's `--foreground`), with their focus rings and quiet hovers in `--card`
(the hover a `color-mix` of `--card` into transparent). There is no fixed dark
family any more: the `--ink-*` tokens are retired. A toast's tone is the shape of
its icon, drawn in `--card`, not a colour; its record is mono on a faint `--card`
chip; in the two contrast themes it draws `--shadow-float` alone, with no `--card`
ring. `tests/repo/contrast.test.ts` holds every pair in `PAIRS` (the base's pair list,
`docs/redesign/ui-2026-11/base/audit.js`, in the app's names, plus `--placeholder` and
`--ink2` on `--warning-soft`) to AA in every theme of `THEMES`, and fails when a theme
leaves out a colour Day defines.
The print sheet must stay dark text on white: `@media print` in `index.css` pins
the Day carriers on white under any theme.

Besides its block in `tokens.css`, a new dark theme is added in four places: `THEMES` in
`src/shared/lib/appearance.ts`, the night list in `public/theme.js`, the
`dark` variant in `index.css` (`@custom-variant dark`) and the classic-dark
selector in `tokens.css`. A light theme needs `THEMES` and `public/theme.js`.

`tests/repo/hygiene.test.ts` fails on `rounded-[…]`, `shadow-[…]`, a radius
or shadow step that is not on the scale, an arbitrary px spacing utility, a
`-px` spacing step (`gap-px`), any fractional step but a half (`w-5.25`,
`mt-1.75`) and an inline `borderRadius` written as a number or in px, anywhere
in `src/`. It names no exceptions: the kit draws the
pinned column (`tf-table--pin`) and the selected tab itself. The wrapper props
that take a number (`Inline gap`; `top`, `bottom` and `margin` on `Note`,
`Card` and `Banner`) and the inline styles computed from data are not
utilities and are not checked.

The cascade is `@layer theme, base, design, components, utilities`. The
tokens and the reset are `base`; the kit, `classic.css` and every rule in
`index.css` are `design`, so a Tailwind utility beats a kit rule without
`!important` (and a kit rule never uses it). The theme map is `@theme inline`: a
utility inlines `var(--token)` and never reads a Tailwind copy of it. The steps
whose names match their tokens (`--radius-ctl`, `--shadow-float`, `--text-sm`,
`--font-mono` …) are in an `@theme inline reference` block, so Tailwind makes the
utility without emitting a `--radius-ctl: var(--radius-ctl)` that would only
resolve because a later layer wins. A new text step goes in `tokens.css`, the
reference block and `cn()`'s `text` list (`src/shared/lib/cn.ts`), or
tailwind-merge takes `text-13` for a colour and drops the `text-foreground` beside it.

Tailwind scans `src/` only (`source('..')` on the import) and is told to skip
a few words it would otherwise turn into utilities from ordinary code
(`@source not inline(...)`: `filter`, `transform`, `ring`, `table`, `grow` and
the like appear as identifiers and props, not as classes). If one of those is
ever wanted as a class, take it off that list. The preflight is not imported;
the reset in `index.css` keeps the parts the app relies on (box sizing, margins,
borders, headings, lists, replaced elements, form controls, `[hidden]`). The CSS
budget in `scripts/budget.mjs` is 50 KB gzip. The owner lifted it from 24 to 40
on 11 Nov 2026 so readability work is not traded against size; it was raised to
48 on 19 Nov 2026 for the same reason, because the redesign's kit and shell left
47 B spare before the screen steps, and to 50 on 11 Dec 2026 when the two layouts were merged (`docs/open-decisions.md` asks the owner to
confirm it); `classic.css` is
about a fifth of it, so a restyle replaces a family's rules and never adds beside them.

A state class is `is-*` (`is-now`, `is-done`, `is-lit` for the focus flash,
`is-entering` for the page's short fade on arrival, `is-flagged` for a table row or
card on `--warning-soft`); a tone in a screen is a utility on its text token
(`text-success-text`, `text-warning-text`, `text-danger-text`), mapped from the
domain's `ok`/`warn`/`bad` words by `toneText` in `src/shared/ui/style.ts`.

**Surfaces carry their own.** A piece that must match or oppose what it sits on
reads a carrier its surface sets, never a surface named by hand. `--sf` is the
surface a piece sits on (a card sets `--surface2`, a card inside a card `--card`; a
request card, a table card and a list item set their own), read by an avatar's
presence ring and by a `frame={false}` table's header and pinned cells. `--sf2` is
the opposite surface, read by a request card's note and a feed's quote, so the box
is always the other surface from its card. `--lf` is a list's item fill
(`--surface2`, `--card` inside a card). `--cp` is the card's padding
(`--card-pad`, `--space-4` under 640 px), which a card head and a bare list's rows
read so they line up with the card's edge. A new piece that sits on a card reads
these.

**Status by hue.** A company status keeps whatever colour Company gives it; on
screen it is the nearest of the six palette hues by hue angle (`hueOf()` in
`src/shared/lib/hue.ts`). A colour with under 40 of 255 between its channels, a
missing one or one that is not a 6-digit hex has no hue and draws the neutral pill
(a `--control` outline); distance in RGB was rejected because it sends navy to
teal. `Status` (`Chip.tsx`) and the status options in `FilterBar` set `data-hue`,
and the kit turns it into three carriers: `--ps` the soft fill, `--pt` the text and
`--pd` the 8 px dot (that hue's `-soft`, `-text` and `-solid`). A toned `Chip`
(`.tf-badge--danger` …) sets the same three from its state's trio, and the stage
row (`.tf-srow`) reads `--pd`.

**Containers.** `.tf-column` (the main column) is an inline-size container, and so
are `.tf-set` (named `tf-set`), `.tf-checkin`, `.tf-hbars`, each `ColumnChart` group,
`.tf-req`, `.tf-nowcard` and a `fill` table's scroll box, which lay themselves out
by their own width with `@container` rules. Containment makes each the containing
block for anything fixed inside it, so a fixed element there must render through a
portal (the popups and the toaster do), and gives it no width of its
own, so one of them in a shrink-to-fit parent (a flex row without `flex: 1`, an
`auto` grid track) collapses: put them in a stack or a grid cell. A screen beside the
form panel (`DocDock`) does not have the window's width, so the Order inbox and the
order page lay out by Tailwind's `@container` and `@min-[…]` variants, not a viewport
breakpoint: the inbox's queue sits outside the panel and is a rail only at `@min-[52rem]` of the
inbox's width (where it folds away under "Hide list" when the room is short, `useListFold.ts`), a detail row has three columns only at `@min-[34rem]`, and the order page's
two columns are off while the panel is open. A new part of either screen does the same.

**Buttons and targets.** `Btn` sizes are `sm` 36 px, `md` 44, `lg` 56 and `icon` a
44 px circle, and every button is a pill. `primary` is the one filled accent action
on a view, `secondary` tonal, `outline` the bare button, `ghost` text only,
`destructive` the quiet red outline (17 callers, so no screen grows a loud button)
and `danger` the filled red, used only for a confirmed loss (`useConfirm`'s
`loss`). `inverse` and `hero` still compile and draw as `ghost` and `primary` until
their screens are rebuilt; the pill variant no longer carries classic utilities.
A button keeps its width in a row and wraps its label only when it is wider than its
container, so it never pushes a page sideways. Every target is `--touch-target`
(`--ctl-h`: 40 px on a fine pointer, 44 px on touch), with two exceptions on a fine pointer: `sm` is 32 px (`--btn-h-sm`) with a hit area 4 px
above and below, and a row tool beside another (`CopyButton`, the Orders Quick look)
is 28 px through its caller's `h-7 w-7`, which meets WCAG 2.5.8. On a coarse
pointer or under 640 px the kit's touch block (`@media (pointer: coarse),
(max-width: 639px)` in `kit.css`) makes `sm`, every icon button and a clickable
avatar 44 px, a link in a table cell or card a 44 px box, and a checkbox or radio
inside a `label` sit in a 44 px row. A `.tf-btn--link` outside a table cell or card gets the same 44 px
hit area through an `::after` that reaches 10 px above and below it. A hit area is never stretched over a
neighbour: the pseudo-element that once did it sent Copy clicks to Quick look.

**One fact per cell (the owner's UI bar, 18 Nov 2026).** `Due` says one thing first, the time left or
the `Late · 3h` pill, with the date and time as its one quiet line; `bare` drops the zone chip where
the column header carries it (`Due (ET)`), and `note` puts a shortfall ("Short 16.8h for the stages
left") in its tooltip, which the order peek and the order page repeat in full. `Status` is one calm
pill, the soft fill of its hue with an 8 px dot (a small mark for paused, sent and cancelled), and no
numbered circle. `Owners` shows the avatars of the stages that are held and the word
"Unassigned" when nobody holds the stage the order is on (`Owner.now`) or no stage is held; no empty
circle is drawn. On Orders, the last column is `Stage owners` (`StageHolders.tsx`): one avatar per stage in `ASSIGN_STAGES`, a dashed circle for a stage nobody holds, seen by everyone; with `assign` on an open order an avatar opens the person picker (`useListAssign.tsx`, which writes through `setAssignee()` and sends a refusal to the order page; a server order opens its page). On Orders, `Stage` is the status pill alone: the checkpoint and "on track" lines
are gone, lateness is the `Due` pill and "sent back" is in Signals. The column after it is
`With` for a lead and `Your part` for everyone else. On a coarse pointer or under 640 px a row tap
opens the peek, so Copy and Quick look need no inline target; on a fine pointer the row opens the
order. An `abbr` keeps its tooltip and has no dotted underline. Row tools that are not the
row's own action (copy, quick look) sit in `tf-reveal`, shown on row hover, focus and keyboard
focus, and always shown on a pointer that cannot hover, where each is a 44 px target. A table cell
reads `--row-h` (40 px) as its height and `--cell-py` as its padding, so a one-line row is 40 px and a
row with a sub-line about 52 (about 44 compact); a pill or an avatar over a sub-line makes 57 to 61,
which the screen steps trim by putting less in the cell. A cell's primary line is 15 px
(`--text-15`) and its sub-line one 13 px line in `--ink2` with an ellipsis, so first lines share a
baseline. The header is 48 px, 13 px semibold `--ink2` on `--card` over one `--border` line, with
no column dividers. A late row has no fill and no stripe: `DataRow.tone` `late` adds no class, and
the lateness is the `Late · 3h 20m` pill (`LateChip`, from `dueMeta`'s `late`) in the Due cell, so it
is text and not colour alone; no coloured stripe is drawn on any edge anywhere. `is-flagged` is the
`--warning-soft` fill and `tone: 'waiting'` (`is-waiting`) the `--surface2` one. The pinned column's
divider shows only while the table is scrolled sideways (`data-scrolled`, set by `useMoreRight`). A
value that is only read is text: `KeyValues` (`tf-kv`, a label beside its value; a value the record
does not hold is left out) and `ReadOnly` inside a `Field`; never a disabled input. The order page's
side sections read as `KeyValues`, and a server order's details become inputs under **Edit
details**. A page head shows one primary button and at most three in all; the rest go in
`PageHead`'s `more` (`RowAction[]`, a ⋯ menu). A card is the `--surface2` fill with no border and no
shadow, on `--radius-card`, padded `--card-pad` (`Card padded`, `CardBody`); `Card outline` is a
hairline box with no fill, for rows inside a card. `Card`'s `top` and `bottom` between 11 and 24 snap
to the 24 px section gap (`sectionGap()` in `style.ts`); a list of item cards passes
`var(--space-3)` (12 px) as a string, which the snap leaves alone. `Chip` (`.tf-badge`) is the same
pill as `Status`: a toned chip takes its state's trio, a plain one a `--control` outline.

**The parts the order page, the Orders list and Team are built from (spec 12.2).** Each is a prop on
a component that already existed, and its default leaves every other caller as it was; `/gallery`
shows each one. `Track` is the stage rail: a step takes `who`,
one `meta` line, `onPick` (the holder becomes a button; the caller opens the `PersonPicker`) and
`by` (the stage deadline, printed "By …"), `tone: 'waiting'` on a `blocked` step (the pause mark), `end` adds the last stop ("Sent"), and below
640 px it is one row per stage on a subgrid (name, holder, deadline, with the `meta` line under the name). `WorkButton` takes `size`, `display="timer"` (the minutes large, with
"Working since … IST", "Paused" or "Not started") and a render prop that receives its `WorkState`,
so Finish sits beside Pause; `WorkControl` is the same thing without the session and the writes.
`Seg` is the score input: an option's tone with no count colours the chosen option, `caption` prints
the scale word, and a digit picks the option of that value while the group has focus (`digitKey()`
in `shared/lib/digitKeys.ts`). `Timeline` (the loan page; the order, client, prospect and invoice pages use `ActivityFeed`) entries take `kind` (the dot's colour), `quote` and
`action`. `DataRow.tone` is `late` (no class) or `waiting` (`is-waiting`), in place of a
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
reason in place and opens no dialog (Approve before Decline, the reason optional), and `ask` words its label (Approvals on the seed says "Reason (optional)", because the seed writes keep no note for the person to read). Decisions are made only in Approvals: that is the one screen that mounts `DecideButtons`, and Leave, comp-off, Loans and Team time show "N to decide in Approvals" with a link (`/approvals?kind=`) in place of the buttons. `ActionBar` is the
bar that sticks to the bottom, a `--card` band over a hairline, above `BottomNav` on a phone, and
`SaveState` is built on it; a page with one gets
`scroll-padding-bottom`, so a focused field is never left under it. Below 1080 px the new order form wraps its body in `.tf-formbody`, which scrolls on its own above the bar, so nothing sits under the bar. `Due note` is focusable for its tooltip and prints as a line on a touch pointer. `OrderPeek` takes `waiting`
(the reason and the follow-up) and adds when the clock stopped and where the order comes back to.

**The pieces steps 3 to 6 compose (redesign step 2).** Presentational, in `src/shared/ui`, each on
`/gallery` in every state and with long text in a narrow box:

- `Steps` (`Steps.tsx`): a monthly checklist (Payroll), an `<ol>` of `done`, `now` and
  `todo` steps; `body` shows while now (or done with `keep`), `action` only while now, `undo` only
  while done. `status` adds a pill to each step (Current step, Pending, Done; Payroll's run). Each slot is a fresh node that ignores clicks for 700 ms after it mounts, so a double
  click does one thing, and after a step's own action or Undo its `<li>` takes focus (no scroll)
  when focus fell to `<body>`; a change from a refetch moves nothing. Its one caller is Payroll; Billing's
  This month reads the same `billingSteps()` (`billingMonth.ts`: `bill`, `issue`, `send`, `pay`,
  `overdue`, the first step with rows is `now`; the seed has no `issue`, the server no `send`) but
  draws each step as a foldable card, the way Reports folds its tables (`BillingSteps.tsx`: the
  step's count and a Current step, Pending or Done tag in its head, the current step open). Payroll's
  checklist is `PayrollSteps.tsx` over `payrollSteps()` in `runChecklist.ts`: `attendance`, `figures`,
  `review`, `approve`, `publish`, `bank`; "Finish the review" is page state and decides nothing,
  and `bank` stays open with `publish`.
- `SettingsLayout`, `SettingsSection` (`SettingsLayout.tsx`): the one Settings page. One `nav` holds
  a grouped list beside the body and, under 44 rem of the layout's own width (`@container tf-set`,
  not the viewport), a strip of pills that starts on the current one. The page draws its title as
  the `h1` (`SettingsHead page`) and wraps the section in `SectionLevel` `h2`, so section titles are
  `h2` and a card inside one `h3`; on the gallery sheet, under an `h2` head, they are `h3` and `h4`.
- `Paper`, `PaperHead` (`Paper.tsx`): an invoice or payslip sheet, with an optional diagonal `mark`
  drawn under the content and read as "This is a draft." or "This is a void." Its callers are the invoice
  (`InvoiceSheet.tsx`, marked `DRAFT` or `VOID` by `invoiceMark()`) and the payslip
  (`PayslipParts.tsx`, marked `DRAFT` by `payslipMark()` until the run is published, and never on a
  person's own slip). Every pay screen reads one split from `payParts()` with the `PAY_WORDS`
  labels (`domain/payroll/payWords.ts`): Salary after deductions, Claims repaid, Paid to account (the
  net, which already includes claims); My pay (its latest card adds Claims repaid beside Gross earnings and
  Deductions, so the three add up to Paid to account), Payslips, the Payroll card, the register and its
  file, Pay settings and the slip and its file print the same figures under the same words.
- `RequestCard`, `ApprovalCard`, `DecidedRow` (`RequestCard.tsx`): a person's own request with its
  status and one action; a request to decide (who and kind, the fact large, `facts` as a `<dl>`, the
  person's `note`, the `actions`, or with `own` that sentence and no actions); and the decided line.
  Every action slot shares one guard: a click on a button or link within 700 ms of the last one let
  through, or of any slot mounting or unmounting, is swallowed, so a card leaving after a slow server
  cannot hand the same click to the next one. `ApprovalCard line` draws the request as a row of the Approvals panel (`.tf-reqs`, one bordered box with dividers): the name, the kind as a blue tag, the fact and reason on one line and the facts on a quiet line, as the reference does. `ApprovalCard` is an `<article tabIndex={-1}>` named
  "who, kind", so a screen can move focus to the next card after a decision.
- `ActivityFeed`, `Composer` (`ActivityFeed.tsx`): one list of who, what, an optional quote and when
  (`who: null` is "Title CRM"), or `empty`'s line; and the note box, which answers a blank note with
  "Write a note first.", is busy until `onSend` settles, clears and refocuses on `null` and keeps the
  text under the returned sentence otherwise. The order page's Activity is these two, and the
  client's Contacts and notes, the prospect page and the invoice page read the feed
  (`ClientContacts.tsx` and `ProspectBody.tsx` add the composer).
- `BarList`, `ColumnChart`, `StackBar`, `Legend` (`BarCharts.tsx`): bars with an optional target mark,
  grouped columns (`role="img"`, its name lists every value through `spoken`, which words a value the
  way a person would say it; in a narrow group the printed values and
  every second label hide, the largest and the last never; `peaks` prints only each group's tallest value), one stacked bar with its key, and a
  legend. Every length goes through `share()` (`src/shared/lib/share.ts`), which clamps to 0–100 and
  turns `NaN` or a max of 0 into 0, so nothing prints `NaN`.
- `CheckinCard` (`clock/CheckinCard.tsx`): the one check-in card, first on My work and My time, one
  row of ring, text and actions (actions below, full width, under 40 rem of its own width) in five
  states from `src/domain/attendance/checkin.ts`: before the shift (greeting, "starts in", "late after"
  from the grace rule), late (warned only when the rules mark it), working (worked, breaks, the shift
  bar, the same-day place switch), on a break and done (the correction link opens My time's New request
  with `apply=fix`). `Checkin` (`clock/Checkin.tsx`) feeds it from the seed time clock or the server's
  punches; the server records breaks only as an out and an in, so it has no break state and offers
  "Check in again" once out.
- `WorkingCard` (`WorkingCard.tsx`): what a person is working on now, the due block at the side and
  an actions row that swallows clicks for 700 ms after the card mounts or after the last press. My
  work's `NowCard` is the caller and keys it by order id, so the next order mounts a fresh card, and
  sets `busy` on its Finish button while the write is pending, so a slow server cannot let one click
  finish the next order. A QC stage offers "Open and rate", because the score is given on the order page.
- `HuePicker` (`HuePicker.tsx`): one of the six palette hues as a radiogroup with arrow, Home and
  End keys, a swatch and a tick per hue (`tf-hue`); it is the status colour on the status form, and
  on the server, where a status keeps no colour, it shows read-only with that reason.
- **Press holds.** A second press must not reach what the first one uncovered. Two kinds, both
  shared. A press inside a dialog that then closes arms a 400 ms swallow of `click`, `pointerdown`
  and `pointerup` on the window for everything outside a dialog (`notePress`, `holdPageBeneath` in
  `src/shared/ui/pressHold.ts`): `UiProvider` runs it when a dialog closes and `Sheet` whenever a
  peek closes, by ×, Escape, the backdrop or its own state. A press in a card that stays on screen
  is held in place for 700 ms: `WorkingCard`, `RequestCard`, `Steps` and the hiring peek
  (`PeekActions.tsx`) hold themselves, and `shared/ui/Held.tsx` is the one guard for a screen's own
  row of buttons (Billing and Payroll's steps, the invoice page, Late marks' waive): it swallows a
  press on a button or link within 700 ms of the last. Two more holds sit in the dialogs:
  `UiProvider.ask` ignores an ask whose title is already open, and `ConfirmDialog` ignores a press
  on its scrim for 700 ms after it opens. A screen that adds a dialog, a peek or an action slot gets
  these for free and writes no guard of its own.
- `WebLink` (`WebLink.tsx`) takes `row`, which makes the link a 44 px row on a coarse pointer and
  under 640 px, for a link that stands alone in a card or a list. `ListItem` (`List.tsx`) takes
  `href`, which draws the row as a link that opens in a new tab.

The wrappers that changed in step 2 (everything else kept its props):

| Wrapper | Change |
| --- | --- |
| `Btn`, `Press` | `variant` gains `danger`; `destructive` is the quiet red outline, `secondary` tonal, `inverse` and `hero` draw as `ghost` and `primary`. Sizes `sm` 36, `md` 44, `lg` 56, `icon` a 44 px circle |
| `Card` | `outline` (a hairline box, no fill); the default is the tonal fill |
| `Empty` | `good` (the ring in the success pair, for "nothing left to do") |
| `Avatar` | `state` (`in`, `break`, `off`: the presence dot; chat adds `work`, blue, and `away`, hollow) and `big` (56 px) |
| `DataTable`, `MatrixTable` | `density` removed; `cellChips` gone (a badge in a table never wraps) |
| `DataRow.tone` | `late` draws nothing, `waiting` is the `--surface2` fill |
| `PageHead` | `band` keeps its layout and draws no band |
| `Kpis`, `Kpi` | a row of solid pastel tiles, one palette hue's `-soft` each in turn (`--kt`), no gradient; `tone` colours the value |
| `Status` | draws the nearest palette hue (`hueOf`), neutral when there is none |
| `Pill` | the kit's `tf-chip` instead of utilities |
| `ToastSpec` | `action.quiet` is gone |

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
there is no second reader. The Reference group (County coverage and Link check) is the first group migrated: `useCoverageServer()` in `src/domain/counties/useCoverageServer.ts`, mounted once in `AppShell`, reads `/api/counties` and `/api/link-checks` through `counties.api.ts` whenever `/auth/me` answers, maps them to the `County` shape with `counties.map.ts`, and puts them in the same coverage store the screens already read (`server` on it says which is in force). Writes go through `useCoverageWrites()` while on the server and through the store functions in `counties.ts` otherwise; the server has no link types, check schedule or notify setting, so those stay seed-side and the schedule controls are disabled on the server. Counties is one page (`CountiesPage.tsx`, no host): the link check is its head's sub-line (`checkLine()`), All counties, On my orders (not for a lead), Broken links and Missing links are its views, a county opens a `CountyPeek`, and a link type that is only nice to have still counts as missing (today's rule; an owner question). The register's link types, the nightly check and bulk import are Settings › Counties and links. With no server, or when the read fails, the store is the seed, which is what the demo, smoke and journeys run on. The Clients group is the second: `useBookServer()` in `src/domain/clients/useBookServer.ts`, mounted beside it in `AppShell`, reads `/api/clients`, `/products`, `/rate-cards`, `/promise-rules` and `/statuses` (each only when the account holds `clients.view`, `rates.view` and `pricing`, or `settings.workflow.view`) through `clients.api.ts` and `clients.map.ts`, and puts clients, turnaround rules and statuses in the company store the screens already read, with `useBook()` in `clientBook.ts` saying `server` and holding products, rate cards and the server capabilities; leaving the server restores the seed it replaced. Writes go through `useBookWrites()` and refuse on the server's `clients.manage`, `rates.manage` and `settings.workflow.manage`. Rate cards (a client's Rates tab, shown only with `pricing`) and products are server-only; money from the server stays a decimal string and is only parsed by `amountOf()` and shown by `usd()`. The SLA engine is the third: `useSlaServer()` in `src/domain/sla/useSlaServer.ts`, mounted in `AppShell`, reads `/api/sla/settings`, `/sla/splits` and `/company/holidays` (this and next year) through `sla.api.ts` and `sla.map.ts`, puts stage shares, product splits, buffer and clock mode in the company store, and keeps the rest in `slaBook.ts` (`useSlaBook()`). Settings › SLA and turnaround › Stage budgets and How the clock runs write through `useSlaWrites()`; the clock section also holds the business day, working days, at-risk threshold and the two holiday lists (US client holidays move deadlines, India staff holidays do not). The server has no email, phone, terms other than per-order, deal value, order or invoice totals, status colours, status add, delete or reorder, clock start, deadline zone, pause list or tier splits editing, so those stay seed-side and are disabled or noted while connected. The Production › Orders group is the fourth: `useOrdersServer()` in `src/domain/orders/useOrdersServer.ts`, mounted in `AppShell`, holds the order caps and reads no orders: the book (`orderBook.ts`, `useOrderBook()`: `server`, `held`, `caps`) holds only the orders the app has fetched (every list page, `GET /orders/{id}` on the order page and its refetch after each write, the ‹ › neighbours, an order read by number, a created order), the 300 most recent, so a screen never totals orders in the browser on the server. Every screen that needs a count, a list or a search asks the server through `useOrdersList()` (`features/production/orders`) with a `viewQuery()`: Counties (`counts.county` of the open view, and its peek `?county=`), the Workflow tab (`counts.stage`), the dashboard's oldest late order (`view=late&limit=1`), My work (`view=mine_now`, the queue's missing orders by number, and `view=waiting&with=me`), a client's page (`client=` filter, `counts.view`, the month's received and sent from the newest 100, shown "100+" past that), the search box (its own `GET /api/search` through `useFound()`, not this hook; see Palette in section 7), and the Commitment report (the asked order by number, never another). The seed runs the same query over the seed, so every screen reads one hook on both paths. People and the person page read `/assignment/capacity`; the order page's "next in your queue" reads `/assignment/my-work`. Company export leaves the orders file out on the server. Stage budgets' "What this catches right now" reads `GET /orders/budget-risks` (`useBudgetRisks()`, saved budgets, the 100 due first). `orderById()`, `allOrders()` and `useOrders()` in `orders.ts` answer from that book while `server` is true (an order outside it is fetched by number, `useOrderByNumber`), so the register, order detail, dashboard, palette and reports read one source; with no server the seed and session-created orders are unchanged (smoke, journeys and pricing run on them). A server order is a screen `Order` with the server's facts on `srv` (`ServerOrder` in `src/data/types.ts`: uuid, `lock_version`, status code, standing, SLA standing, stage checkpoints, the fee as a decimal string); the order number is the screen id, the due and received instants are read as the Eastern wall clock (`etWall()`), and the due chip and the pills use the server's `standing` and `sla_standing` rather than the web's own plan. The register, the detail page and the new order page add the order's county from the Reference store and the client and product from the Clients store, falling back to the `client_name` and `product_code` each order carries (staff cannot read `/clients`); the order page's Activity reads `GET /orders/{id}` (`useOrderDetail`, its `activity` list). Each server stage carries its assignee (`ServerStage.assignee`, an account id) and the order's `a` maps stage names to them, so My work and the day load find the signed-in person's stages; a holder without `orders.move` is offered only the onward move from their stage (`ownTargets()`), and `rateChance()` mirrors the server's QC-holder rule. A stage's holder starts and pauses work on it with `WorkButton` (`src/shared/ui/WorkButton.tsx`, on My work's queue and on the order page's `WorkingLine`); `workChoice()` in `orderMoves.ts` says whether Start is offered and why not, `ServerStage.workingSince` is the server's mark (a real instant, shown in IST), the worked row leads My work's queue, and the order page names who is working the current stage. The work desk (`WorkDesk`, `src/shared/ui/WorkDesk.tsx`, over `useDesk()` and `GET /orders/desk`, polled every 60 s) lists who is working on what for the people the server lets the viewer follow: on My work it shows the people a QC checks (hidden when there are none) with a button to Team. Team (`TeamPage.tsx` in the assignment feature, the page at `/team`, a page and not a host) is the page for whoever the desk returns others to: tabs Now, Today's load, Nobody on it, To give out and Given out (`TEAM_TABS` in `team.ts`; `assign` sees the first three, anyone else only Now; To give out only on the server to `assign.manage`, the waiting mail orders with a preview modal (`shared/editors/GiveOut.tsx`); Given out only on the server, `GET /assignment/given` for a day (default the plan day of `/assignment/capacity`, so it matches Today's load and give out) drawn as `AssignTree` (`shared/ui/AssignTree.tsx`, the same tree the preview draws; a person's open branch starts with a link to their `/people/$personId` page when `staff_member_id` is set) under a summary `AssignFlow` Sankey of client, stage and person that is `aria-hidden` and hidden under 640 px, with the day, find box, chips and open branches in the address (`day`, `q`, `show`, `open`)), a strip of Working, Needs a look, Idle and Done today (`teamCounts()`), the views Needs a look, Everyone else (the team without the viewer; Overview and Team time count the whole team, the viewer included, by the one presence rule in `presence.ts`), Working and Idle (`teamView()`), and a sidebar item, also found in the palette, whose badge is the Needs a look count plus the orders on Nobody on it that cannot wait. **Nobody on it** has one meaning on both paths: an open order whose current stage has nobody on it and can start now (`nobodyOn()` in `ordersFilter.ts`, the server's `view=nobody`). Overview's need, Team's tab count and Orders' chip read it (`seedNobody()` in `unplaced.ts` on the seed; `useServerNobody()`, the first 100 of `view=nobody`, on the server), orders whose only unplaced stages come later are folded under Later on Team and never counted, and "cannot wait" is one rule (`cannotWait()` in `nobody.api.ts`: the current stage's checkpoint is past or within 4 hours); `tests/domain/oneCount.test.ts` holds the seed screens to one number. Only accounts holding `quality.rate`, `assign` or `all` poll the desk (`useFollowsOthers()`), and the old `/assign` goes by its tab (`movedTo()`: Exceptions to Team's Nobody on it, Capacity to Today's load, Rules and Levels to `/settings/assignment`, anything else to Team); the rules and levels screen is `AssignmentRulesSection` at `/settings/assignment`, seed only, shown with `assign`, and reached from Team's ⋯ "How work is given out"; `desk.ts` holds the words, tones, "Needs a look" (idle, or working past the stage checkpoint) and the order. My performance's "Time on orders" reads `GET /orders/time-worked` through `useTimeWorked()` and `timeSummary()`. Writes go through `useOrderWrites()` on the group's own queue and refuse on `orders.create`, `orders.move`, `orders.cancel` and `orders.reopen` (`orderRefusal()`, also off while the read failed). Move, cancel and reopen send `expected_status` and `lock_version` from the order on screen; the allowed targets are computed in `orderMoves.ts` the way the backend's `allowed_targets` does, reason-required statuses come from `/statuses` (`needs_reason`) and the form asks before sending. A 409 `orders.status_changed` or `orders.version_changed` is not an error dialog: `failureOf()` marks it `stale`, the orders are refetched and a toast names the order and says someone else changed it. Creating an order posts to `/orders/add` and the page shows the server's due date in the toast and on the order (the form's aside calls `POST /orders/preview` through `useOrderPreview()` (debounced) and `orderPreview.map.ts` while on the server: due in ET and IST, the price build-up only when the server sent `pricing`, who would pick up each stage and the county's link health; `tierHours()` is the local preview only with no server, or while the server answer is pending). **The order page was cut down on 29 Nov 2026 (owner: every role sees only the client's order form, the side view and the extracted fields).** It is now the head (due in both zones, the Order form toggle, and Commitment report, Add a charge, Reopen and Cancel in its ⋯), the work panel as the one action bar, a folded Stages card (`Track`, the holder a button, Assign all), and `OrderDetails` ("Order details": the only place the order's facts are shown, from the order record on a server order and the form otherwise; compact rows in up to three columns, each with Copy, a tag only where the source differs from the head's "Read from" line, and Edit details in its head on a server order) beside the docked client form (`DocDock`). Under it sit four cards in one fixed column: Notes and activity (`OrderActivity`, open, with the note box), County links, Charges and From the mail, the last three folded. Read this first, the stage board ("Search with") and Discuss are gone from the page and their files deleted; what follows describes the parts that remain. **The order page before that** (`OrderDetailPage.tsx`, spec `docs/superpowers/specs/2026-11-17-order-page-redesign-design.md`) had no tabs: the head (due in both zones, Report, Reopen and Cancel in its ⋯), the Stages rail (`Track`, the holder a button that opens the `PersonPicker`, Assign all), the work panel, one Activity feed (`ActivityFeed` and `Composer`; events, notes and charges, `activityFeed.ts`), Charges, Edit details and the fact cards. What the work panel offers is `nextStep()` in `src/domain/orders/nextStep.ts`, one pure function of the order, the viewer, the instant and a context (names, the waiting grid, the scale words, ratings): a kind, a title, a line and the actions, each with the sentence that says why it is off, seed and server alike (`orderView.ts` and `useOrderView.ts` build its context). On a server order it reads the order's `viewer` block from `GET /orders/{id}` instead (the move targets with `needs_reason` and `needs_rating`, `may_start`, `may_note`, `may_rate`, `may_add_charge`, and the server's refusal sentences word for word); without the block the local rule over `useWorkflow()` decides. A stage holder sets and lifts the waiting statuses the grid allows at their stage, with a reason (`WaitingBand` shows it, who set it and where the order comes back to); a QC holder rates the stage it checks with one score and passes it in one `POST /move` carrying `rating` (Start is sent first while the QC stage is only assigned; the note goes only with a defect), or sends it back to that stage with a reason. Rate & pass is disabled, with its reason beside it, until a score is picked and while a defect score has no note; Send back's reason form stays enabled and checks its reason on submit, as a form does. Charges (`ChargeForm` on the server: kind, amount, paid to, paid how, receipt, and "What for" for Other; `CostForm` on the seed) are recorded by anyone `may_add_charge` lets, seen with their amounts by everyone on the order, and refused once the order is Sent or Canceled or the charge is on an invoice; billable and the client's fee stay behind the fees permission. Nobody approves a charge, and recording one never moves the order. The Orders list's rows (`orderRows.ts`) show who holds the order and their desk state, "sent back" and the charge count from the server's row fields. **Orders asks one query** (`OrdersQuery` in `domain/orders/ordersQuery.ts`: view, facets, `q` of at least two characters, sort and dir, and an `offset` or an `after` cursor, at most 100 rows) and gets `{ rows, total, counts, next }`; the address is the query (`queryOf()` and `viewOf()` in `ordersView.ts`: filters, `sort` and `dir`, `p`, and the search written 250 ms after typing stops, `useUrlQuery`). On the server it is `GET /api/orders/list` (`ordersList.api.ts` words the view, status codes and ids and reads the counts back into screen terms); with no server `seedList()` runs the same query over the seed with `ordersFilter.ts`, and `seedNeighbours()` answers the stepper, so both paths agree (`tests/domain/ordersQuery.test.ts` runs the same cases through both). The due windows are the server's (the staff-zone day, `istDay()`), and a seed order in Upload belongs to RTS. `useOrdersList()` (`features/production/orders`) is the one hook: a queue (the open views, the board) appends windows by cursor, a record list (Delivered, Finished, All) is a page by offset, and on a phone a record list appends too; the last rows and counts stay while the next ones load, and a failed read keeps them with a retry line. The tab counts and the Needs-you line are `counts.view`, the filter options' counts the other facets; the denominator in "12 of 76 open orders" is one more `limit=1` call on the view alone, asked only while a filter is on. The Inbox tab keeps its own count from `GET /intake/drafts/count`. **The Order inbox and the client's documents** (spec `docs/superpowers/specs/2026-11-23-pdf-orders-and-order-form-design.md`): `InboxPage` reads the drafts through `useInbox()` in `src/domain/intake/useInbox.ts`, the server hooks of `useIntakeServer.ts` or, with no server, a seed twin over `seedDrafts(now())` whose writes replay the backend's rules and refuse with its words (still reading, to check, duplicate), so a rule changed on one side is changed on the other. The rows, problems, chips and queue order are `takeIn.ts`, the stage's search, type and check values `searchForms.ts`. A draft's or an order's documents come from `useDraftDocuments()` / `useOrderDocuments()` (`useDocuments.ts`: `/intake/drafts/{id}/documents`, `/intake/orders/{id}/documents`, page images by `pageImageHref()`; the seed's `seedDocs.json`, imported dynamically); an order's values still come from its `OrderDetail`, since the documents carry none. Every row carries its history: `DraftDetail.history` and `OrderDocumentsOut.history` (events of `{at, step, result, detail, by}`) are drawn by `IntakeHistory` (`src/shared/ui/IntakeHistory.tsx`) through `stepLine()` in `src/domain/intake/history.ts`, and the seed twin writes the same events (`seedHistory.ts`) as its writes replay the backend's; a mail the server could not read (`problem`: `too_large`, `unreadable`) is a row with a chip from `chipOf()` and a sentence in `PROBLEMS_OF_MAIL`, and Try again (`POST /intake/drafts/{id}/retry`) is offered by `canRetry()` only for an open row not reading whose last reading step failed. The server has no documents, borrower or findings fields or product change; on a server order those fields are left out with a short note, the register's owner avatars and the order peek come from each stage's `assignee_name` (`ServerStage.assigneeName`), and nothing seed-side is mixed in. Staff without `pricing` never receive a fee from the server and the screens do not render one. The People, Quality, Invoicing and Leads groups follow the same pattern. People: `useStaffServer()` (`src/domain/people/`) reads `/api/staff`, `/departments`, `/permissions/roles` and `/permissions/capabilities` per resource through `staff.api.ts` and `staff.map.ts` into the company store (staff, departments, roles, permissions), with `useStaffBook()` saying `server`, `caps` and `unread`; writes go through `useStaffWrites()` on one queue and refuse on `people.manage`, `departments.manage`, `permissions.manage`, `auth.accounts.invite` and an unread slice (`staffRefusal()`). The staff, department and role forms switch to `ServerStaffForm`, `ServerDeptForm` and `ServerRoleForm` while connected; roles are named and removed here, but what a role can do changes through a reviewed permission change, so the permission editor is hidden. Staff import runs a dry run first and commits only a clean report. The person page adds an Employment card (invite, role, notice, leaving, reactivate). Pay details are never fetched sealed: `PersonPay` reads `/staff/{id}/pay` (which numbers are on file, regime, CTC), shows masks, and `Show` posts `/pay/reveal`, wrapped in `useStepUp().guard` (`src/shared/editors/StepUp.tsx`), which opens a confirm dialog (password, authenticator or recovery code, `stepUpWithPassword` and friends in `staff.api.ts`) when the server answers 401 `auth.step_up_required`, then retries once; that 401 does not sign the person out (`AppError.stepUp`). Revealed values live only in component state. Quality: a server order is rated in its work panel (one score, above), My performance is `ServerPerformance` and Reports › Quality is `ServerQuality`, both from `/quality/people|departments|clients|entries` through `useQualityStats()`; time-against-budget and the QC log stay seed-side and are left out while connected. Invoicing: `useInvoicesServer()` reads `/invoices`, `/invoices/unbilled` and `/invoices/matrix` (only with `invoices.view` and `pricing`) and `ServerBilling` (`BillingPage` picks it through `ServerScreen`; the seed twin is `Billing` in the same file) shows This month as the `Steps` checklist (no `send` step: the server has no send write), All invoices (`ServerInvoices`, with the client by month grid; the list is `GET /invoices/list` a page at a time through `useInvoiceList()`, its client, month, status, search, sort and page in the address (`billingSearch`), the status pills from the response's `counts` and the footer from its `totals`; the seed screen `AllInvoices` is client mode over a small store and ignores those address keys). This month reads drafts, the month's invoices and earlier overdue ones from `/invoices/list` (`useBillingMonth()`, 100 each) and Who owes what reads `/invoices/ageing`, so no screen counts the 200 newest invoices, Unbilled orders and Who owes what, and the invoice page (`InvoicePage` picks `ServerInvoiceDetail`, with `ServerInvoiceForms` for draft, issue, void, payment and credit note) draws the invoice on `Paper` with the CSV export (`http` takes `text: true` for the CSV). Money stays a decimal string and is added in whole cents (`sumMoney()`), shown by `usd()` and only under `pricing`. Clients and prospects: `useLeadsServer()` reads `/leads`, `/leads/follow-ups/count` and `/leads/settings`; staleness, days idle and needs-follow-up come from the server, the sidebar badge and alerts use the server count while it answers (`followUpCount()`). The leads feature moved into `features/business/clients`, and one page holds both: `ClientsPage` picks `ServerClients` when the client book or the lead book is on the server, else `SeedClients`, and the list is `clientRows()` in `clientRows.ts`, clients and prospects in one table with the views All, Clients, Prospects, Needs follow-up and Inactive and a prospects board (`?view=board`; `/leads` redirects to `/clients?view=prospects`, `/leads/new` to `/clients?add=prospect`, `/leads/$leadId` to `/clients/prospects/$leadId`). `ServerProspectForm`, `ServerLeadImport` and `ServerLeadDetail` (under `detail/`) cover create, contacts, activity, import (dry run then commit), win (creates the client, needs `clients.manage` too) and lose. A prospect is still its own record, store and API (`src/domain/leads`). On a server order the product, stage, borrower, dates, parcel, address and names run are read-only text, and the address omits an absent county (`addressOf()`). Everything else on screen is still seed data. The company's workflow (waiting statuses, the waiting grid, department access and the QC scale words) has one reader on both paths: `useWorkflow()` / `currentWorkflow()` in `src/domain/company/workflow.ts`, with `waitsAt()` (the waiting statuses a viewer may set or lift at a stage, in the statuses' order, retired ones left out, every active one for a lead) and `worksOf()`. On the server `useWorkflowServer()`, mounted in `ServerSync`, reads `GET /api/workflow` (with `orders.view`) through `workflow.api.ts` and `workflow.map.ts` into the company store's `workflow` slice (`server: true`); with no server, or when the read fails, the reader builds the seed from `WAITING_ON`, `WAITS`, `STAGE_ACCESS` and `SCALE` in `src/data/workflow.ts`, with the names from `statusName()` and the pause from `pausesClock()`. Codes are the server's on both paths (`statusKey()` in `clients.map.ts` turns one into a seed key, `statusCode()` back); department ids are `DEPTLIST` ids on the seed and uuids on the server. `nextStep()` takes the statuses from `ctx.statuses`, else from `currentWorkflow()`.

**Reports, Notifications, Attendance and Leave (wire B).** Each follows the same shape: `*.api.ts` (zod/mini), a `*.map.ts` of pure helpers, a `*Book.ts` store holding `server`, `caps`, `unread` slices and a `*Refusal()`, and a `use*Server()` hook mounted in `AppShell` that reads every resource on its own (`Promise.all` over `read()` so one failing GET marks only its slice unread), with query keys carrying the account and company ids and writes on one queue per group that invalidate the group's key. Reports: `useReportsServer()` (`src/domain/reports/`) reads `/dashboard` (with `dashboard.view` and `orders.view`), `/alerts` and `/badges`, polls every 60 s with `poll: true`, and puts them in `reportsBook`; `ServerDashboard` is four tiles (open, due within 4 h, sent today, on time against the company's target in basis points), Needs your attention beside Open orders by stage (with each stage's late count), Today's workload (`serverWork()`: department load joined to `/assignment/capacity`, with `assign`) and Money (billing, order value, busiest clients) only when the server sent `money` and the account holds `pricing`; the oldest late order still comes from the order list. `alerts()` returns the server's alerts while `reportsBook.server`, and the Sidebar badges come from `/badges` (`navCountsFrom`, an absent count is no badge). Notifications: `useNotificationsServer()` polls `/notifications/unread-count`; the bell opens `NoticePanel` (alerts needing attention, each opened alert marked read, the message list with keyset paging and mark read or read all, and per-kind in-app and email preferences posted as the whole list), a link opens only a first path segment of our own (`routeOfLink`), and the bell label names unread and alert counts. Attendance (`src/domain/attendance/`): `useAttendanceServer()` reads `/attendance/today`, `/sites`, `/shifts`, `/settings` and the three approval lists with `attendance.punch`; an account with no staff record gets `noRecord` and a sentence, not an error. `ServerAttendance` is Team time (`/time`) with Today (the punch clock and the team, under "Today's staff attendance", and "N available time requests in Approvals" with a link), Schedule (the roster: seven days from today in India time, cell edits with `attendance.manage`), Month and Late arrivals (reason and waive; the old Roster, Late marks and Late logins addresses land on Schedule and Late arrivals); the old Approvals tab opens Today, and the sites, shifts and rules are Settings › Attendance rules and locations (`AttendanceRulesSection`, with `SetupPanel` on the server). The punch clock (`src/shared/ui/clock/`, also on My work for server accounts in place of the seed card) asks the browser for a location, sends consent and coordinates only when it got a fix, and shows the server's flag. Corrections, overtime and swaps are decided in Approvals (the colleague asked to cover a swap agrees or declines on My time), the one place that mounts `DecideButtons` (`src/shared/ui/`), which shows the server's `can_decide` and says why a request cannot be decided here (your own, or another department); the server enforces it. Leave (`src/domain/leave/`): `useLeaveServer()` reads types, policy, balances, requests, comp-offs and eligible days with `leave.request`, and cover rules and patterns with `leave.view`; `ApplyForm` calls `/leave/preview` as the dates and kind change and shows the server's counted days, unpaid days, remaining balance, notice, document and department cover, then posts `/leave/requests/add`; requests, comp-offs, calendar, policy (the whole policy is posted with the `version` the server gave), kinds of leave, department cover rules and balance adjustments are server-backed, and My work shows the server's balances and month. Days are decimal strings from the server and only trimmed for display (`daysText`). Every date on these screens is an India date (`src/shared/lib/ist.ts`: `istDay`, `istClock`, `istStamp`, `addDays`), and a server-backed date window starts from `wallNow()` through `istToday()`, never `now()`. A typed correction time is sent as an instant pinned to `+05:30` (`istInstant`). The derived `all` need comes from `orders.view.all`, which the server's Lead and Company admin roles hold and Staff does not, so a server Staff account is Staff and lands on My work. Screens still on seed data for a server account: the dashboard's birthdays (left out, not mixed in), By month's conversation panel and the Rules and sites tab of Attendance, and leave's stage-owner clash notes.

**Personal stats.** `PersonStats` (`src/shared/ui/stats/`, shared because My time and People both host it; `StatsPanel` adds the month pills, from the person's joining month back at most twelve months) is the one month page: My time's Stats part and People › person › Time, with Team time's Month names linking to the latter. Its numbers are pure functions in `src/domain/stats/` over `DayFact` rows: `statsSeed.ts` builds them from the ledger, leave, absences, late log, home days and holidays, and `statsServer.ts` from `GET /attendance/days`, `GET /leave/days` (`fetchLeaveDays`, `useLeaveDays`), the shifts and the SLA staff holidays. A seed day with no record has its in, out and break derived from the shift and a hash of person and day, so it is stable; only today uses the real marks. Expected hours are the shift net of the rest break, so a full day reads 100%; "Left early" is out earlier than the shift end by more than the late grace, measured from the shift start so night shifts work. Work output is read as How I'm doing reads it (`stageWorkOf` on the seed: stages, orders, on time; `timeSummary` over `/orders/time-worked` on the server: time on orders), and the seed never claims timed work. Viewer rule (`statsRefusal`): the person; `attendance.view` or `people`; `all` for a lead (seed: same department only, server: the server decides), and the refusal names `attendance.view`. A read that fails is a reload message, never a refusal, and a pending read is a page-shaped skeleton. My profile and a person's Work tab read the same functions over a week, a month or six months (`periodWindow()` in `src/domain/stats/profile.ts`, the day facts through `useSeedDayFacts()` / `useServerDayFacts()` in `src/shared/hooks/useDayFacts.ts`, which reads `/attendance/days` in chunks of at most 61 days); a figure with no server source is left out, not estimated.

**Rules the review added to the server groups.** A server order never takes a seed overlay: `change()` and `orderAsEdited()` skip it, every write in `orderWrites.ts` refuses it with a sentence, and the detail page binds no `n`, `f` or `r` shortcut for it. Billing and the invoice page render through `ServerScreen` (`src/shared/ui/ServerScreen.tsx`, choice in `screenChoice.ts`): a server account sees the server screen, a loading note or a refusal naming `invoices.view`, never the bundled screens; Clients does the same by `ClientsPage`, behind `CLIENT_CAPABILITY`. People and staff names from an account id go through `accountName()` (account id, not staff id). The staff form sends `department_ids` only when departments were readable and changed. `personFrom()` blanks phone, address, birth date, emergency contact and personal email unless the viewer holds `people.manage` or is that person, and a field the server returns as null stays blank. An unpriced server order shows "not priced" (`orderFee.ts`) and fees add in whole cents. A cancelled server order is `done`. An order past the five pages is fetched by number (`useOrderByNumber`, held in `extra` on the order book). The backend has no idempotency key on `/orders/add`, so Take in is disabled while pending, an unconfirmed create (timeout, network, 5xx) is looked up by client file number or address before it is posted again (`createLookup.ts`), and the page navigates only once the order is in the book (`waitForOrder`). A dialog opened with `openModal` can carry `onClose`, which runs on Escape, overlay and the close button, so a promise waiting on it settles (the step-up confirm resolves false).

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
  doing anything. The one exception above `http` is a chat send: its pending
  row's Retry sends it again with the same `client_id`, which the server
  dedupes (`chatServer.ts`); nothing retries it on its own.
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
(`serverCaps.ts`) to `setServerAuthority()`, so `can()`, the nav (`menuFor(whoOf(me))`, section 7, "Addresses and
the menu"), `routeNeeds()`, `mayVisit()` and every write's `refusal()` read the server's answer. The server keys are kept as they are (the server-backed groups
read `clients.view`, `counties.manage` and the rest), and the screens' own needs are derived from them:

| Screen need | Held when the account has any of |
| --- | --- |
| `own` | always |
| `all` (Dashboard, Intake, Reports, Attendance) | `orders.view.all` (every role holds `orders.view`, which is only the orders one works) |
| `assign` (Assignment) | `assign.view` |
| `qc` (QC ratings) | `quality.rate` or `quality.rate.own` |
| `pricing` (Billing, Clients and prospects, Payroll, Payslips, Petty cash) | `pricing` itself, never derived |
| `config` (Integrations, workflow editors) | `settings.workflow.manage` or `company.manage` |
| `people` (People, Hiring, Settings' company, access, workflow and pay sections) | `permissions.manage` or `people.manage` (never `company.view`, which every role holds) |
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
it (`landingFor()`), else on the person's home, `homeOf()` (the first item of their menu; a demo sign-in lands
the same way); a failed `/auth/me` shows an error instead of bouncing.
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
depends on the clock takes the instant from its caller, as `seedDrafts(now())` in
`src/domain/intake/seedDrafts.ts` does.

## 5. Type sizes come from the scale, and there is no grey text

The sizes are tokens in `tokens.css`, each a utility through the reference
block in `index.css`:

```
--text-xs   12   --text-15    15   --text-xl      20   --text-fig  36
--text-13   13   --text-base  16   --text-page    22
--text-sm   14   --text-lg    18   --text-title   28
```

Each is `calc(<rem> * var(--ts))`: `--ts` is 1, and 1.125 under
`:root[data-text="large"]` (the person's Large text size), so every step grows
together and the browser's own font size still counts.

**No text is under 12 px**, and the page title (`PageHead`, `.tf-page-title`)
is `--text-xl`, 20 px semibold (`--text-lg`, 18 px, under 640 px), and its sub-line 13 px (owner, 28 Nov:
small and the same on every page). Body copy is
`--text-sm` (14 px, set on `body`), and so are a table cell, a button, a tab and a field
(typed fields go back to `--text-base` on touch and under 640 px, so a phone does not zoom
into them), and meta lines — `.tf-muted`,
a table's sub-line, a hint, a figure's, fact's or column's label — are `text-13` or `text-sm`
in `--ink2`. A card heading (`Label`, `CardHead`) is `.tf-heading`: sentence case, 15 px,
semibold; `SectionHead` adds `.tf-heading--sec`, also 15 px, and takes `action`, a node that sits at the end of the line. An eyebrow is `.tf-eyebrow`
(13 px semibold `--ink2`, sentence case) and a view has at most one; only the sidebar's group
labels are uppercase (`--tracking-eyebrow`). A size is a class —
`text-13`, `text-lg` — and an inline size is `var(--text-…)`; `Note`'s `size`
prop maps its names (`small`, `label`, `body` …) onto these steps
(`textStyle()` in `src/shared/ui/style.ts`). **Never write a raw px font
size**: a literal `'12.5px'` appearing again is a regression, not a local
choice. The old `--t-*` scale (`text-small`, `text-label`, `text-h1` …) is
gone, and so are `--text-3xl` and `--text-display` outside the Commitment report; a new step goes in `tokens.css`, the reference block and `cn()`'s `text`
list.

The weights are three: `--weight-regular` 400, `--weight-medium` 500 and
`--weight-semibold` 600 (`font-normal`, `font-medium`, `font-semibold`).
`--weight-bold` and `--weight-extrabold` exist only in the Commitment report's
classic block, and `font-bold` only in the report (invariant 2).

**There is no grey text.** There are two inks, `--foreground` and `--ink2`
(a meta line: `.tf-muted`, a table's sub-line, a hint, a label), and one heading colour,
`--heading` (`#253247` in Day, each other theme's `--foreground`; owner, 28 Nov: the reference file's
colours), on the page title, card, section and dialog headings and nowhere else. A field's edge is
`--field` (`#D6DFED` in Day, the reference's; each other theme's `--control`), and the sidebar's group
labels are `--placeholder`. A stage pill and a stage bar draw violet, teal and pink as blue, as the
reference draws every working stage, so the hue picked in Settings › Workflow shows only as amber, green
or blue.
`--muted-foreground` exists only in the classic block; the screens that used
`text-muted-foreground` now say `text-foreground` and keep full ink until they are
rebuilt. Do not reintroduce another text
colour, hardcoded or through a new token. The one exception is `--placeholder`, the
placeholder's own colour (upright, at least 4.5:1 on `--card`, clearly quieter than a value;
`tests/repo/foundation-kit.test.ts` holds it there, with the type scale, density and the six radii). This does not touch opacity used as a
state (a disabled control at `--disabled-opacity`, a zero-count chip) — that
is a different signal from a text colour.

The face is **the device's own** (`--font-sans`: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
sans-serif`, the owner's reference file's stack after the Inter it never loads; owner, 28 Nov: Segoe UI on
Windows, San Francisco on a Mac, Roboto on Android) for everything, nothing is downloaded for it, and **Roboto Mono** (variable, 400–600) only where digits line up in a column
of figures: money and counts (`Cell.mono`, a `num` column). Dates, times, zones and the
clock are the system face with tabular numerals, and an order number is semibold (`Cell.id`). The mono faces are vendored under
[`src/styles/fonts/`](src/styles/fonts) (OFL, `LICENSE.txt`) rather than
fetched, so there is no third-party request at first paint and no `<link>` in
`index.html` to keep in step. Roboto Mono has no rupee sign, so the IBM Plex
Mono `-Rupee` subsets are declared under the `Roboto Mono` name for `U+20B9`
only; the system faces draw their own, as well as ↑, ↓ and ∕. **Manrope** and **IBM Plex Mono** stay vendored only for the Commitment
report, whose classic block sets them as its faces. The fallbacks carry
`ascent-override`, `descent-override`, `line-gap-override` and `size-adjust`
measured from the vendored files — that, not a preload, is what stops the
swap from shifting layout: `Roboto Mono Fallback` (Courier New or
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
| A person's load today | `dayLoadOf()` / `useDayLoad()` in `src/domain/orders/dayLoad.ts` — work carried in (`open`) plus the stages they hold on today's orders as they stand, by the run or by hand, split into done and on the desk. On the desk (`onDesk`) is today's held stages still to finish, the same list My work's queue shows; work carried in counts toward the load and the target only, so every screen that says "on your desk" reads the same number. The company-wide views (Reports › Work, Team's Today's load and Nobody on it, People) read everyone's through `useDayLoads()` / `loadOf()`, and a department's through `teamLoad()` | `run.load`, which counted different things (19 against 14) and never saw a hand assignment. The engine keeps `run.load` for placement only |
| Today's work by person or department (Reports › Work, the department and person pages, My work) | `liveWork()` / `useLiveWork()` in `src/domain/orders/liveWork.ts` — the same orders `dayLoadOf()` reads, grouped by `staffRows()` / `deptRows()` in `src/domain/assignment/workload.ts` | the engine's once-computed rows, which a hand reassignment never moved; the board no longer carries any |
| Stages nobody holds, and today's order count on Team and Overview | `openExceptions()` / `pipelineToday()` in `src/domain/orders/orders.ts` — every open seed order's unheld stages from the one it is on, on any day, plus Doc Req while an order is on Doc Req with nobody holding it (`waitingOn()`), with the engine's reason where it gave one and `unplaced` otherwise; `pipelineToday().placed` counts today's orders only | `run.exc` / `run.today`, which an order taken in on screen never reached |
| A date on screen | `fmtDate()` for a `Date`, `fmtUsDate()` for a date the seed keeps as text, `fmtDT()` with its zone for an instant (`src/shared/lib/format.ts`); a day used as a key is `iso()`, never a printed date. `tests/repo/dates.test.ts` fails on `toLocaleDateString`, a hand-built `d/m/y`, a date literal, a printed date compared with `===`, a printed `.dk` and a raw seed date field | a printed date as a key (`receivedOn(orders, fmtDate(now()))`), which stopped matching the moment the company switched format |
| QC ratings, for any person or report | `useQcLog()` in `src/shared/hooks/useQcLog.ts` — the seed log plus every rating made in the app (`sessionQcEntries()` in `src/domain/orders/ratings.ts`) | `loadQcLog()` alone, which never saw a rating saved on an order |
| A stage's or department's name on screen | `stageName()` / `useStageName()` in `src/domain/company/naming.ts`, over the naming Settings › Workflow edits. The keys in `STAGES`, `person.dep`, `a.stage`, a department's `n` and its `pair` stay identifiers and never change; only what is printed goes through the reader. Renaming a department (`saveDept()`) writes its naming row, and a new department whose name was once another's key gets a fresh key. Every pipeline stage has a row, and the status an order is in while on it (`search`, `sq`, `typing`, `tqc`, `rts`, `docreq`, and `sent`) takes its name from the same row, so `statusName()`, a status edit and a department rename agree | printing a key from `STAGES` or `.stage`, or rewriting `dep`/`n` on a rename — which orphaned every Search assignment (exceptions 32 → 121) |
| Whether a county link is broken or missing | `isBrokenLink()` (a check found it failing) / `isMissingLink()` (nothing on file) / `linkGaps()` in `src/domain/counties/links.ts` — the link monitor's badge counts broken; an order's County links tab names both | `BADSTATES.includes(...)` inline, which one screen counted with `'none'` and the badge without |
| Stages waiting on a person (Exceptions, the sidebar badge, the dashboard tiles, an order's row and its Assignment badge) | `openExceptions()` / `waitingOn(o)` | `run.exc`, which a hand assignment never lowers, or counting `o.a` by hand |
| Whether an order is open | `isOpen()` in `src/domain/orders/orderState.ts` — not delivered and not cancelled; Open orders, the open boards and every open count read it | `!o.done`, which counted cancelled orders as open |
| What a client has been billed and owes | `clientFigures()` in `src/domain/invoices/billing.ts` | `Client.total/paid/orders/inv`, frozen seed numbers that never move with invoices or payments |
| An invoice, and its status | `invoicesNow()` in `src/domain/invoices/invoices.ts`, which works each status out from the client's terms and what has been paid — the seed plus what `src/domain/invoices/invoiceStore.ts` holds: invoices issued on screen, sent marks and payments | `INVOICES[].st`, a stored status that did not move when terms ran out |
| A month's attendance | `attendanceOf(mn, p)` in `src/domain/payroll/payruns.ts` — for an open month, live from `src/domain/attendance/month.ts` (approved leave in working days, leave over the balance and Unpaid leave as unpaid days, the absences in `src/data/absences.ts` less days with an approved correction); frozen by Lock attendance; a closed month keeps what it was approved with | `ATT`, frozen seed numbers that no leave decision reaches |
| A closed pay run | `runOf(mn).kept` in `src/domain/payroll/payruns.ts` — the settings, roster and overtime it was approved with | today's `currentPayCfg()`, which rewrote a month already paid |
| Who is on the roster, and one person | `currentStaff()` / `useStaff()` / `personById()` / `findPerson()` / `whoName()` in `src/domain/people/roster.ts` | `STAFF`, which the staff form's edits never reach, or a hand-written `staff.find((s) => s.id === id)` |
| The requests waiting on a person | `useApprovals()` / `useApprovalCount()` in `src/domain/approvals` — one row type (`ApprovalRow`) over seven kinds (leave, correction, overtime, swap, comp-off, loan, claim), each row carrying its own decide write; `seedRows()` and `serverRows()` build it, and the seed has no comp-off requests, the server no claims. Approvals, Overview, the sidebar count and the person page's Time tab read it | a second filter of a pending list in a screen (`LEAVE`, the loan list, the overtime store), which let one request be decided in two places |
| Who holds a capability | `can()` in `src/domain/auth/permissions.ts` — the server's answer for the signed-in person once `/api/me` has given one, otherwise the company's roles (`src/domain/auth/roles.ts`): a registry key (`leave.approve`) from the union of the person's job role and an active second role (`grantsOf()`, roles edited by area and scope in `src/domain/auth/grants.ts`), an old capability (`all`) from the role's `p`, which a role's areas compile to (`seedCaps()`); `useSession().can` is the same function | `ROLELIST`, which a role edited on screen never changes, or `ADMIN_FLOOR` from `@/data/org`, which leaves out “all” (a lint error; read it from `roles.ts`) |
| An order's history | the order's events, each written with the values it describes at the time (a product change carries was → now and the SLA it re-read), opened by `historyRows()` from the order as received (`orderById()`, not as edited) | recomputing a past row from the order as it stands, which turned “MGR · LIEN” into “· FS+” |
| Whether an order is late | `dueMeta(due, deliveryOf(o))` / `<Due at sent>` — a delivered order is measured to when it was sent (`sentAt`, set by the write that sent it, or the run's finish time) and reads “delivered 3h late” or “on time” | `dueMeta(o.due)` on a sent order, which measured to now and called 337 of 364 delivered orders “overdue” |
| A new record's id | `nextId(prefix, taken, width?)` in `src/shared/lib/ids.ts` — one past the highest number used under that prefix, zero-padded to `width`, so a removed id is never handed out again | a counter written by hand in a store or a form |
| Who is free on a day | `availOn()` / `onLeaveOn()` in `src/domain/leave/leave.ts` | `person.avail` alone, which ignores approved leave |
| Leave requests, policy, types and balances | `useLeave()` / `useLeavePolicy()` / `useLeaveTypes()` in `src/domain/leave/leaveStore.ts`; `leaveBalance()` / `useLeaveBalance()` in `src/domain/leave/balance.ts` | `LEAVE`, `LEAVEPOLICY`, `LEAVETYPES`, which a decision or a policy edit never reaches |
| A comp-off balance | `leaveBalance()` — earned is fixed by the seed (one per approved comp-off, plus two in hand); a request only holds or spends it | counting requests as earnings, which made a declined or cancelled request raise the balance |
| The current workspace's name | `useWorkspaces()` / `currentWorkspaces()` in `src/domain/company/company.ts`, which carry the name Settings › Company profile edits | `TENANTS`, which a rename never reaches |
| An order status's name and colour | `useStatuses()` / `currentStatuses()` / `statusName()` in `src/domain/company/statuses.ts` | `STATUS`, which a status renamed under Company never reaches |
| A QC average | `qcAverage()` in `src/domain/quality/quality.ts` — `null` with nothing rated, printed through `averageText()` | an inline mean, which printed 0.00 for "nothing rated" |
| The reasons behind lost marks | `reasonCounts()` in `src/domain/quality/quality.ts` — a note counts only where a mark was lost | counting every note, which would call a comment on clean work a fault |
| The pay settings a month is figured with | `payCfgOf(mn)` in `src/domain/payroll/payruns.ts` — what a closed month kept, today's settings for an open one | `PAYCFG`, which the payroll settings form never reaches |
| Counties, link types and the link-check schedule | `useCoverage()` / `currentCounties()` / `currentLinkTypes()` / `currentCheck()` in `src/domain/counties/counties.ts` | `COUNTIES`, `LINKTYPES`, `LINKCHECK`, which County coverage edits never reach |
| Chat conversations, messages, unread and read state | `useChatSource()` in `src/domain/chat/source.ts` — one `ChatSource` on both paths: the seed's `useSeedChat()` (`chatSeed.ts`, a `persistedStore` over `src/data/chat.ts`) with no account, the server's `useServerChat()` (`chatServer.ts`, over the cache, sync and stream in `chatCache.ts` and `chatStream.ts`) for a signed-in account; chat sends are the one write a caller retries, by the pending row's Retry with the same `client_id` (see `http` below); the rules (who may post, the 15-minute edit window, mentions, orders, unread, the badge, refusals) are `src/domain/chat/chat.ts`, the button's count is `useChatBadge()` (`chatBadge.ts`) and the panel's open state `useChatPanel()` / `openChat()` (`chatPanel.ts`) | `CHAT_CONVERSATIONS` / `CHAT_MESSAGES`, which a message sent on screen never reaches, or counting unread messages by hand |
| The stage an order is at | `curStageOf()` in `src/domain/assignment/sla.ts`, on the order as edited — `arrivalOrder()` in `src/domain/orders/orders.ts` for an arrival from the run | the engine's simulated clock, which a finished or hand-set stage never moves |

Every seed value that has an edit store is a lint error to import anywhere but
the module that owns it (`SEED_OWNED` in `eslint.config.js`): the company store
(`src/domain/company/companyStore.ts` — clients, roster, roles, permissions,
departments, statuses, stage names, the SLA clock, workspaces, pay settings, SLA
and budgets), counties, orders and their starting documents, invoices, leads, leave, the time rules, the timeclock's swaps, overtime,
loans, assignment rules, levels, QC rules, petty cash, hiring, updates and chat. Two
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
Settings › Company profile's date-format select. Nothing may cache a printed date — the board's day keys are
`iso()` for that reason.

**Payroll starts from one figure, the monthly salary (owner, 30 Nov 2026).** HR enters `Person.salary`, a month's gross, in the staff form ("Monthly salary"), and `structureOf()` in `src/domain/payroll/structure.ts` works out the rest with the pay settings: Basic `basicPct` of the salary (50), House rent allowance `hraPctOfBasic` of basic (40), Variable dearness allowance `vdaPct` of the salary (17) and Other allowance, the remainder, so the four always add back to the salary. Deductions are three pure functions beside it: provident fund at `pfPct` of basic plus VDA (`pfWageOf()`, capped at `pfWageCeiling` unless `pfOnFullBasic`), ESI at `esiPct` of the gross up to `esiGrossLimit` (`esiOf()`), and professional tax by band and by state (`ptOf(gross, cfg, state)`): a person pays by the state they work in (`Person.workState`, the staff form's "State they work in", else the company's `ptState`; `ptStateOf()`), the way Zoho Payroll, greytHR and Keka key it to the work location. Every state's bands are in `ptStates[state]` (`PtBands`: `slabs`, each "under this gross, this much", then `top`); Andhra Pradesh ships with the owner's (nothing under 10,000, 150 under 20,000, 200 from there), and a state with none takes no professional tax and the form says so (`ptBandsOf()` is null). Settings › Pay settings › Professional tax by state (`PtBandsCard.tsx`) lists them with the people working in each, warns about a state people work in that has none, and adds, edits or removes a state's bands through `setPtBands()` / `removePtBands()` in `company.ts`; the typed rows are read by `readBands()` in `src/domain/payroll/ptBands.ts`, which refuses a blank, a band that does not stop higher than the one before and a missing top amount. The company's own state cannot be removed. No other state is pre-loaded, since published slabs disagree between sources. `salaryPreview()` is the same sum for a salary alone, which the staff form shows live under the field; `tests/domain/payroll.salary.test.ts` holds it to the owner's April 2026 sample (15,282 gives 7,641, 3,056, 2,598 and 1,987, deductions 1,494, net 13,788). The yearly cost is derived, never typed: `Structure.ctc` is twelve times the salary plus the company's PF and gratuity, and the form stores it on `Person.ctc` for the screens that still read it. A seed person with only a `ctc` keeps the gross the old formula gave them (`grossFromCtc()`), split the new way. This is the seed path; the server's payroll is the backend's. **Rules are checked where the write happens**, not only in the control that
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
  on the order, `isHeld()` / `heldFrom()`), stop the clock where Settings › Delivery time targets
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
- **A request the company has turned off** — `askOff()` in `src/domain/company/asks.ts`, called by `fileLeave()` (for one's own leave), `requestCorrection()`, `claimOvertime()`, `requestSwap()`, `requestLoan()` (advance and loan apart) and `fileClaim()`. Settings › What staff can ask for (`RequestsSection.tsx`, `people`) sets each through `setAsk()`; everything is on until switched off, the Ask-for list keeps an off request with its reason, and requests already sent are untouched. Seed path only.
- **What someone on an order may change** — in `src/domain/orders/orderWrites.ts`:
  the header (product, borrower, property address, loan amount) needs `all`
  (`headerRefusal()`); notes, documents and the search's findings (effective
  dates, parcel, names run, vesting, legal description — also on the commitment
  report) are for whoever holds the stage the order is on now, or `all`
  (`stageWorkRefusal()`, which names the stage and its holder).
- **A hand assignment past someone's daily target** — `targetBreach()` refuses
  it while the target rule (r3) is on, with the person's load and target, until
  the assigner confirms (`setAssignee(..., { overTarget: true })`); the order's
  Assignment tab and Team's Nobody on it ask first.
- **A new order** is placed by `addOrder()` through `previewAssign()` against
  `pipelineLoad()`, the same call the new-order preview makes; a stage it cannot
  place becomes an exception with the engine's reason.
- **An invoice** — `issueInvoice()` in `src/domain/invoices/invoiceWrites.ts` refuses a
  month that has not begun, a second invoice for a client in the same month
  (naming the one on file), a client with no delivered orders waiting up to the
  issue day, and an amount of zero; `issueProblem()` holds those checks and the
  draft page reads the same one, so the page refuses what the write would. An invoice bills delivered orders:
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
  `/people/:id`) — `personAccess().performance` in
  `src/features/configure/people/detail/personDetail.ts`: the person themselves,
  `people` or `assign`. `personAccess().time` (the Time tab: attendance, leave and
  requests) is the person themselves, `people` or `all`, the same gate as Team time,
  and `tabsFor(access)` lists the tabs the person page shows: Work and Quality with
  `performance`, Time with `time`, Overview with `personal` (the person or `people`),
  Access with `edit` (`people`). The page opens on Overview for whoever holds `people`
  and on the first tab they hold (Work) for anyone else, and so does a tab they do not hold.
  The Time tab's days worked to date come from `monthSoFar()` in
  `src/domain/attendance/month.ts`, which counts the working days from the 1st to today and
  not the whole month, beside `liveRow()`, which the payroll month reads whole.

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

**The document viewer is lazy.** `DocViewer` (`src/shared/ui/DocViewer.tsx`) is loaded only
through `lazy(() => import('@/shared/ui/DocViewer'))` (in `DocDock` and the pop-out
`FormWindow`), and the web has no PDF library: a page is the server's PNG, or a seed page's
text lines drawn at their boxes. After a build, `ls dist/assets | grep -E
'^(cn|style|preload-helper)-'` prints nothing: a lazy chunk that imports `cn`, Skeleton or
Layout and nothing that reaches a Button makes the bundler split them into chunks of their own,
about 0.4 KB of first load each. Code shared by two lazy screens moves down to `shared/lib`
(as `tagOf` moved to `docView.ts`) rather than become a split chunk.

**Logic goes in a `.ts` beside its page** (`src/features/**/*.ts`); a `.tsx`
only renders. `src/features/production/orders/inbox/draftText.ts` and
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
- The staff screens: `hrms/my-time` (My time: `AskFor`, `MyRequests`, the month card, `forms/`) and
  `hrms/my-pay` (My pay: `LatestPay`, `ComingNext`, `MyLoans`, `forms/ClaimForm`), each with a
  `Server*` twin; `production/orders/inbox` (the order inbox, a view of Orders);
  `production/my-work/doing` (How I'm doing, lazy inside My work); and `shared/editors/requests`
  (the leave, comp-off and loan request forms, which My time, My pay and the leave screens all
  open, so they sit below the features).
- Chat: `domain/chat` holds the rules (`chat.ts`), the `ChatSource` both paths implement
  (`source.ts`; the seed's `chatSeed.ts` and `seedFacts.ts` over `src/data/chat.ts`, the server's
  `chatServer.ts` over `chatCache.ts`, `chatStream.ts`, `chat.api.ts` and `chat.map.ts`) and the two
  stores the shell reads, `chatBadge.ts` and `chatPanel.ts`. `features/chat` is the panel, the
  `/chat` page and everything drawn inside them (list, thread, message, composer, dialogs, details,
  the order card and `browserNotice.ts`), one lazy chunk. `app/` holds only what the shell needs:
  `ChatSync.tsx` (the stream, the badge and the toasts, its own lazy chunk) and `chatMode.ts`
  (dock, float or page). The order page opens a thread through `openChat()` and reads its count
  through the source (`production/orders/detail/OrderThread.tsx`), never through `features/chat`.
  What each does: the chat row of section 6 and "Keyboard, theme and phones".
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
  stylesheet classes and custom properties, the kit guard, old token names, contrast,
  the type scale and corners, the gallery, toasts; `tests/repo/css.ts` reads the stylesheets),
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
  messages in `eslint.config.js` still name FlexTable: read DataTable). Every list
  table pages (owner, 29 Nov 2026, `plans/gemini-heroui.md`): 10 rows by default, and each person
  can choose 10, 25 or 50 under the table ("Rows per page", `tablePrefs.ts` keeps it, a saved 100
  reads as 50), so a table neither caps its rows nor offers "Show all" or "Show more".
  `paged={false}` is only for a document's own lines (invoice lines) and the gallery.
  **The footer** (`TableFoot`, one slim bar in a `tf-table-stack` with the table, so it sticks
  only to its own table) has one mode at a time, chosen by `footMode()` in `tableGrid.ts`:
  selected (the bulk bar, "N selected · Copy · Clear", in its place), loading (a skeleton bar),
  none (no rows match, or `paged={false}`), filtered ("12 of 76 open orders · Clear filters")
  and count ("1–10 of 364 delivered orders", or "8 people" on one page). Beside the count is
  Rows per page (over 10 rows) and at the right the pager: previous, the numbered pages with gaps
  (`pageList()` in `tableGrid.ts`: 1 … 4 5 6 … 12), next; the current page is the filled primary
  button. `countNoun` words the count ("open orders") while `noun` keeps the
  accessible names. A screen that filters outside the table (Orders' bar, All invoices,
  Reports work) passes `total` (the unfiltered count) and `onClear` (only while a filter is
  on), and prints no count of its own. A phone's cards page the same way.
  One polite live region in the footer announces the page, the selection and the
  row the arrow keys moved to. **Totals:** `footer` is one node per column, or a
  function of the ids of every row that matches the table's own filters, so it totals all pages;
  it pins above the footer (and in a card list becomes one line above the cards) and the first cell
  gains "· all pages" once the table has more than one page. **Server mode:** a list the server
  answers a page at a time (Orders, All invoices) passes `server` (`ServerList` in `tableModel.ts`): the
  rows it holds, `matched` (the total under the filters), the sort it was asked for, `more` (the next
  window, while there is one), `fetching`, `failed` and `onRetry`. The table then neither filters nor
  sorts (TanStack's `manual*` options with `rowCount`), a column sorts only if it names the server's
  key (`skey`) and a click goes to `onSort`. With `page` and `onPage` (the address's) the rows are one
  page asked by offset and are not sliced; without them the table pages over the windows it holds and
  calls `more` when a page reaches past them, showing skeleton rows until they come. `loading` is the
  skeleton, shown only while there are no rows; a failed read keeps the last rows and adds a retry line.
  Selection spans the loaded rows, and the bulk bar reads "N selected on this page" while not all are
  loaded. Client mode stays for small lists. **Coming back:** opening a row notes the
  page, both scroll positions and the row (`tableReturn.ts`, one slot, kept ten minutes);
  returning to the same address restores them, focuses the row and flashes it (`is-back`, a
  static fill under reduced motion), and arrow keys then walk rows from it; in server mode the page is the
  address's and the loaded window comes back from the query cache (kept ten minutes). **Inside an order,** `OrderStepper`
  (`production/orders/OrderStepper.tsx`) steps ‹ › through the list Orders last showed: it remembers the query,
  not the ids (`rememberOrderList()` and `rememberedList()` in `ordersView.ts`), and `useNeighbours()` asks
  `GET /orders/{id}/neighbours` on the server and `seedNeighbours()` on the seed, so it crosses page edges and
  shows the place in the whole list; the order header places it. A `fill` table's
  header is sticky in its own scroll box; any other table scrolls inside its capped box
  (`tf-table-wrap--cap`) under the same sticky header. A column sorts when its cells carry text or a number (`sort: false` on
  the column turns it off; `Cell.sort` gives a date or a rank its value).
  There is no `density` prop on `DataTable` or `MatrixTable`: the row height is
  the person's, an appearance setting (`data-density` on `<html>`, under Keyboard,
  theme and phones) that sets the cells' `--cell-py` (invariant 2), so no screen
  picks it and the View menu does not offer it. The View menu (an icon button,
  "View options") offers column visibility, kept per table in `tablePrefs.ts` (localStorage),
  and appears only on a table with a column to hide.
  `emptyText` is required and says why the table is empty and what to do next;
  with a pill or search active, the empty row also offers "Clear filters". A table whose
  default pill is not All passes it as `homePill`, so that pill shows no "Clear all". A pill's `detail` is the note under a `tiles` figure, a pill with `chip` is drawn as a chip in the bar instead of a tile (People's All), and `reset` names a button in the bar shown only while a pill, search or `onClear` filter is set (Team's Reset filters). A pill's
  `said` is the phrase the count line uses for it ("3 of 90 counties with a broken link"); without it the label,
  lowercased, is used. Orders keeps
  its views in the band's tabs instead: `pillsFor()` in `src/domain/orders/ordersFilter.ts` gives each
  role its own (staff Mine now, QC To check, a lead Open first), `matchesPill()` and
  `matchesFilters()` decide an order, and `facetCounts()` counts each option with the other
  filters applied.
  Beyond `raw` for a rich cell there are `Cell.tone`, `small`, `mono` (a figure) and `id` (an order number), `DataRow.label`
  (a clickable row's accessible name) and `className`, `footer` (one node per
  column, a totals row on every page), `below` (a last row, such as "Show N
  more"), `frame={false}`
  inside a card that already frames it, `loading` (skeleton rows), and `fill` on a
  screen whose last piece is the table (a table inside a card or a settings section never takes
  it; without it the rows scroll inside a box capped at the viewport less 15 rem,
  `tf-table-wrap--cap`): the page stops scrolling, the rows scroll in a
  box that takes the rest of the viewport (never under `--table-min-height`; below that
  the page scrolls again), and the footer stays in view. `DataTable` turns
  `fill` off by itself below 640 px and whenever anything visible follows the table on the
  page (`contentAfter()` in `tableGrid.ts`), so the page scrolls instead of a box inside it. On a phone a `fill` table's bar is compact:
  search and a **Filters** button on one row, the pills as a sideways chip strip, and `more`
  (`RowAction[]`) in a ⋯ menu for what the page head hides there, such as Export. A column takes
  `pin: 'end'` (its cells stay at the right edge, for row actions), `hideBelow` (`sm`, `md`, `lg`,
  `xl`: dropped below 640, 820, 1024 or 1280 px) and `card`; `mobile="cards"` shows each row below
  640 px as a card with the primary column, up to three secondary ones and the pinned actions
  (`cardLayout()` in `tableGrid.ts`). When the rows scroll sideways a "More columns" cue shows
  at the right edge of the header band (`MoreRight` in `TableCards.tsx`): a 24 px arrow disc,
  named "More columns, scroll sideways" for a screen reader, that takes no pointer events, so a
  click on it reaches the header or the row beneath and it does not scroll the table. On a coarse
  pointer it straddles the table's top edge, clear of the header's ⋯ glyph. It is never drawn over
  the rows. `num: true` on a money or count column right-aligns its header, cells and
  footer with tabular figures, so no cell aligns itself by hand. `page` and `onPage` make the page
  controlled, for a screen that keeps it in the address (Orders' `p`); a change of filter, search
  or sort sends page 0 back through `onPage`.
  It is one component for every table: a screen switches parts on or off with
  `features` (`TableFeatures` in `src/shared/lib/tableGrid.ts`): `resize` (drag
  or ←/→ on a column edge, double-click to fit; widths per person and table in
  `tablePrefs.ts`), `menu` (the header's ⋯: sort, fit, hide, reset widths),
  `keys` (↑/↓, Home/End, Shift to extend, Space to tick, Enter to open, Esc to
  clear, acting only when the table's scroll box itself has focus; `[` and `]` turn the page,
  `x` ticks the focused row and Esc clears, from anywhere inside the table's own box and
  never from a menu or dialog opened from it, and all three follow the single-key switch) and `sizes`
  are on by default; `select` (a tick column, Shift-click ranges, a header box
  that takes every matching row, and the footer's bulk bar) is off unless a screen asks,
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
  Every control in the bar is 44 px. The bar puts the quick views and the find group (search,
  sort, View, ⋯) first and the pipeline and facets after them; a short bar is one row, and the
  pipeline and facets wrap as a unit onto a second row only when they do not fit beside the
  search, which keeps a 28 rem width so its placeholder is never squeezed.
  A new screen passes its filters this way rather than laying out its own. The two card lists that are not tables keep a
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
  with every step announced; the lane logic is `src/shared/lib/kanban.ts`, tested. The prospects board is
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
with its refusal; `Tip`, which names the tooltip of what it wraps (`data-tip`, and `aria-description` when the text is not already the accessible name; an `IconButton`'s `label`, a clickable
`Kpi`'s `hint` and a `Bar`'s `title` go through it), drawn by `AutoTip` (`src/shared/ui/AutoTip.tsx`, mounted once in `AppShell`; the rules are `tipFor()` and `tipPlace()` in `shared/lib/autoTip.ts`), the one tooltip of the whole app (owner, 30 Nov 2026): it shows after 350 ms of hover, and at once on keyboard focus, for anything with `data-tip`, for a control with no drawn text (its accessible name) and for text cut short by an ellipsis (the whole text), so a new icon-only control or truncated cell needs no wiring; it never shows on touch, over an open menu's trigger or on something with a native `title`, and `data-tip-side="right"` puts it beside (the collapsed sidebar's items). Inside the Commitment report `Tip` keeps the old Radix tooltip; `LineChart` (`Chart.tsx`, Recharts, kept in its lazy route's chunk); and
`Loading` around `Skeleton` pieces the size of what replaces them. `.tf-skeleton` is a `--surface3` fill with a slow
opacity pulse (`tf-pulse`, 1.6 s), appears only after 250 ms through an `animation-delay` (a fast load shows nothing), and
holds still under reduced motion. The hold sits on the container (`Loading`, the shell: `.tf-skel-hold`), so the frames wait
with the bars, and the router's `defaultPendingMs` is 0 so the two delays do not stack; `index.css`'s reduced-motion
reset skips `.tf-skeleton` and `.tf-skel-hold` so the 250 ms hold survives it. A pending route shows `SkeletonPage` (`RoutePending`), whose shape (`list`, `detail`,
`dashboard`, `settings`) `shapeAt()` picks by top-level segment in `shared/lib/navMenu.ts`, built from `--row-h`, `--card-pad`
and `--radius-card` so nothing moves when the page arrives; `RequireAuth` shows `SkeletonShell` (sidebar, top bar, list)
while the session opens, with "Opening your workspace…" for screen readers only. `Palette`
(Ctrl+K or ⌘K, or the top bar's Search; the shell is `shared/ui/Palette.tsx` and draws from `PaletteView`, the
content is `app/search/SearchBox.tsx`, lazy-loaded on first open) opens on what the person has: On your desk now (their
Mine now queue, five), Waiting to be assigned (Nobody on it, five, with `all`), Opened lately (recents) and Often used,
under "Try" chips (`homeGroups()` and `TRIES()`, `app/search/localSearch.ts`; the rows are read by `useHome`, and only
while the box is open). Typing finds, instantly and in the browser, Things you can do (New order with `all`, Add prospect with
`pricing`, Add staff with `people`, Apply for leave where My time's Leave part shows, Appearance, Keyboard shortcuts and the
account menu's Sign-in and security, Reset demo data and Sign out, each only where that menu offers it), Pages (the person's menu,
the parts of each host they see, the pages a menu leaves out: Team time and Order inbox with `all`, Counties, the Commitment
report) and Settings (each section the person may open, `sectionsFor()`, the You group left out; a section that applies to
everyone but only an admin changes, `APPLIES`, is still found with a lock and "Set by your admin"). A word matches where it
starts a word of the label, the hint or the item's `also` words (`localSearch.ts` `ALSO`, and `SECTION_WORDS` in
`settingsFind.ts` for sections), so "day off", "dark mode" and "late mark" find their screen; filler words are dropped
(`shared/lib/words.ts` `FILLER`, but "order" and "orders" stay for pages) and one `strengthOf()` ranks a result 3, 2 or 1
(title starts with the first word, every word in the title, anywhere else), best five per group, a group's strength its
best result's. Every result goes through the check its own screen makes — `menuFor()`, `partsFor()`,
`sectionsFor()` — and no result line shows money (`check:pricing` searches it as a lead).

**The box reads plain filter words as chips.** `readWords(text, stages, today)` in `domain/search/searchWords.ts` is the one
reader, never a model: `@name`, rush, late, due today or tomorrow, yesterday, last weekday, mine, unassigned and
`in <stage>` become removable chips under the input (`withoutChip()` takes the words back out), and `q` (what a search
sends) and `rest` (what is left after the chips) drop `FILLER` and the pay words (`SENSITIVE`, which also raise the
"never in search" note). A stage is read from `useStatuses()` with `statusCode()`, never `useWorkflow()` (waiting statuses
only), and only when a status of that name, or starting with the words, exists. Callers pass the stages and today in so a
second reading of the same text (the chips dropped) never derives them again. `FACET_KEY` lives in
`domain/orders/ordersQuery.ts`, the one list of the Orders page's address keys.

**The box shows the server's answer under the local one.** With a session, `useFound()` (`domain/search/useFound.ts`) asks
`GET /api/search` (`search.api.ts`: `searchParams()` sends `q`, `rest` and the chips' filters as words, never a browser
date; `foundOf()` maps the answer to `Found`, a structural type with no `shared/ui` import) for the text `SearchBox`
has debounced 150 ms; `staleTime` 30 s, no retry, key with account and tenant. With no server it answers from
`seedSearch()` (`seedSearch.ts`, orders in `seedOrders.ts`) with the server's rules and no wait: the one word matcher in
`seedMatch.ts` (`holdsOrder()`, buyer and parcel read through `partiesOf()` so an edit is found, a number's digits with
leading zeros dropped, an identifier only from four digits, lender from the seed drafts) decides both the box and the
Orders page's `q` (`matchesFilters()` calls `matchesQuery()`), so "See all N in Orders" shows the same N, and the filters
go through `matchesFilters()`, so the seed's due windows and holders are the Orders page's. A group
the person may not search comes back `null` and shows nothing, no count, no hint; money shows only in an invoice's line,
which the server sends only with `pricing`. Order lines come from the hit: why-lines by `WHY_LABEL` (an identifier marks
the whole value), pills Rush, Late, Due today or Due date, Sent from the server's `standing` (a paused order is never
Late). The pure parts are `app/search/merge.ts`: `arrange()` sorts all groups by strength while the cursor has not
moved and, once it has, keeps what is shown and appends new groups below; `dropsChips()` drops the chips when they
leave no order and something else matched, and then the Orders group is the whole text (one more call, chips off);
`leftover()` reruns the local groups on the words no server result used ("uma salary" shows Open my payslips beside
Uma); `holdsEnter()` and `exactOf()` make Enter on a number-like text wait up to 1.5 s for the answer and open the
exact order (`Palette`'s `onHold`). "See all N in Orders" is `ordersAddress()` (`searchWords.ts`) over `FACET_KEY`;
a chip with no Orders address is named in "See all in Orders, without Due tomorrow", and a corrected answer (totals are
only the kept count) has no "See all". Nothing found offers "Without “Rush”: n results" for the first three chips
(`useFoundWithout()`, one `useQueries`).

**The box keeps the entry small and recents on the device.** `CommandPalette` is the only part of the box in
the entry chunk: the Ctrl K listener and the idle prefetch of `./search/SearchBox`; nothing else imports
`app/search` or `domain/search` but `ordersFilter.ts` (`seedMatch.ts` only), so the box stays a lazy chunk (the budget script and
`ls dist/assets | grep -E '^(cn|style|preload-helper)-'` catch a split). Recents are only a page's key and label
or an order's number, in `localStorage` under `titlecrm.recent.<personId>` (`domain/search/recents.ts`, at most 20,
every access in try/catch; `rememberedOf()` keeps only pages, settings and order numbers, never an action or a name; an order recent is shown on the seed only while `ordersSeenBy` still holds it, and on the server it can be a number the person once saw, which the order page refuses if they no longer may); `clearRecents()` lives in `domain/auth/lastSeen.ts` beside `clearLastSeen()` because
`forget()` runs in the entry and must not import the box's code. The box's own styles are the `tf-search` block in
`kit.css` and nothing in `Palette.tsx` is a Tailwind utility but the input's reset and `sr-only`. Enter opens, Ctrl or ⌘ Enter is
the second action, Escape clears a non-empty box and closes an empty one.

**The box previews the highlighted row.** `Palette` tracks the row cmdk highlights and draws `preview(key)` in an aside
beside the list; the box is 60rem and an `@container` rule in the `tf-search` block shows the aside from 900 px of its own
width (below that it is hidden). `actsOf()` in `app/search/actions.ts` is the one list of what a row
can do: the first act is Enter's, the second Ctrl or ⌘ Enter's (the footer names the modifier with `onApple()`), a locked
setting has none, Copy address goes through `useCopy()` (`shared/ui/useCopy.ts`, the same copy and toast as `CopyButton`),
Assign or Reassign only with `assign.view` and `assign.manage` (the seed's `assign`) and never on a closed order, Open profile
only with `people`, Their orders for a person only with `all`. The preview shows no fee and no money but an invoice's line,
which the server sends only with `pricing`, and a person the viewer cannot open shows only a name. `OrderPreview` waits 150 ms
on a row before it reads `useOrderDetail(uuid, false)`, then draws `orderById()` (the seed at once).

**The box on a phone is the whole screen, and a row's ⋮ opens the preview as a sheet.** Below 640 px the `tf-search` dialog is
`100dvh` with a Close button (`CloseX`), rows of 3.75 rem and 44 px chips; while the box is under 900 px of its own width
(the same `@container` line that hides the aside) each row carries a "⋮" named "More about <label>" that opens a nested
`Dialog` drawn by the existing `tf-dialog` phone rules (`--radius-dialog`, `tf-sheet-up`, no new animation) holding the
same `preview(key)` and the same acts. Escape or the scrim closes the sheet and not the box, focus goes back to the row's
"⋮", and any act closes both, since every act leaves the box. Between 640 and 900 px the sheet is the centred `tf-dialog`, a bottom
sheet only under 640 px; the "⋮" is a sibling of the `role="option"` row, never inside it, and the box arms `holdPageBeneath()` so a second
tap after Close or an act does not reach the page. axe's `aria-required-children` on the listbox is the accepted cost of the sibling "⋮": hiding it would lock touch
screen-reader users out of the sheet.

**A form is `Form` over react-hook-form.** `useZodForm(schema, defaults)`
(`src/shared/hooks/useZodForm.ts`) takes a zod/mini schema kept beside the form
(`swapSchema.ts` beside `SwapForm.tsx`, built from the checks in
`src/shared/lib/forms.ts`) and validates a field once it is left, then as it is
typed. `<Field name>` binds its control through the form and shows the schema's
message under it, so that control takes no `value` or `onChange`. What a schema
cannot know — the sentence a domain writer refuses with — goes to
`useFormAlert().fail()` and shows in `FormAlert` inside the form, never in a
toast; a submit that drew no refusal counts as saved. A settings panel that is not
a `Form` keeps a draft instead of writing on every keystroke: `useDraft(saved, write, names)`
(`src/shared/hooks/useDraft.ts`, over `src/shared/lib/draft.ts`) holds the changed
fields, and `DraftBar` shows “N unsaved changes” with Discard and Save, writes every
changed field, keeps a refused one in the draft with its sentence in the bar while the
rest save (`commitDraft()` goes on past a refusal and names the first refused key, which
`names` turns into the field's label so the bar says which one, and the toast says how
many were saved), and asks before leaving while a change is unsaved. On the server
`useServerDraft(saved, write, onSaved)` posts the whole value in one write and clears
the draft only when it was accepted, so a save does not drop what was typed after it.
Typed values go through the draft and a switch or one-click toggle acts at once with a
toast: one behaviour per kind of control. Every panel of Settings that holds typed
values uses it: Workflow, Delivery time targets, Assignment levels, QC scoring,
Attendance rules and locations, Leave policy, Pay settings, Loan and advance policy and Petty
cash. The company profile still saves as it changes. Every `Form` blocks leaving while it is dirty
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
for a control in a filter bar, the sign-in
page's own classes for its inputs and checkbox.

**Addresses and the menu.** Who sees which item is one table, `SHOW` in
`src/domain/auth/menu.ts`, over the items and groups of `MENU` in
`src/shared/lib/navMenu.ts`. `menuFor(who)` reads a `MenuWho`: `has` (a seed
grant or a server key) and three facts, each set on both paths by `whoOf(person)`
(`accountWho()` for a server account): `server`; `queue`, the person works a
stage (a seed person with a department, an account with `assign.own`); and
`checks`, the person rates the stage they check (a seed person in a QC
department, an account with `quality.rate`). A group left with one item folds
into the first group, and so does Me for anyone without `all`; an empty group
drops. `barFor(who)` takes the phone bar from that menu (Overview, Orders, Chat,
Approvals and Team with `all`, else My work, Orders, Chat, My time and My pay, each
but Chat only if the menu has it; Chat has no menu item and is always kept) and `homeOf(who)` is its first item, where sign-in and
`/` land. The sidebar, the phone bar, the drawer, the palette and the landing
all read it; nothing else decides an item. An address that merges several of
today's screens is a host: `HOSTS` in `src/app/parts.ts` (`/payroll` with Payroll and Payslips, `/me/time`, `/me/pay`) lists its parts,
each a lazy screen with its own `show(who)`; `hosted()` (`src/app/Hosted.tsx`) opens the part
`?part=` names, else the first the person sees, shows a `Seg` named Section when they see more
than one, and renders an asked part they may not see so that its own gate refuses. My
work, Team, Counties and Clients are pages of their own and no longer hosts (My work holds How
I'm doing as a tab; Clients holds clients and prospects in one list), and so is Settings, whose
sections are `SECTIONS` in `src/app/settings.ts`. `/me/time` and `/me/pay` are one page for
most people and have a switch only for those who read more there: `/me/time` also lists Team
leave and Leave calendar (`leave.view` or `leave.approve`; `leave.request` on the server) and
`/me/pay` All loans; those parts read and open requests and decide none, since a decision is
made only in Approvals. New request
opens on arrival from `?apply=` on My time and `?ask=loan|advance` on My pay (`/loans/new`
redirects to the latter). Every old path stays registered
(`MOVED_PATHS`) and renders `moved()` (`src/app/Moved.tsx`), which replaces the
address with `movedTo()` from the one table in `src/app/redirects.ts`, keeping the
query and params; `/attend`, `/settings` and `/` go by who is asking, so the
redirect runs in a component that reads the session, not in `beforeLoad`. `/assign` goes by
its tab (above), `/company` by its tab to a Settings section or to People, `/leads*` into Clients
and `/staff/$personId` to `/people/$personId`. A tab that was renamed or folded in is read by
the screen that owns it: Reports has five tabs under one period row (`REPORT_TABS`: Day, Work,
Quality, Turnaround, Money, the last only with `pricing`) and `tabOf()` in `reportView.ts` maps
the old Received, Assigned, By staff, By department, Aging and SLA breaches onto a tab and its
sub-view; `clientTab()` takes Turnaround, Prices, Order prefixes and Rates to Rates and
turnaround; `billingView()` takes To bill, Ageing and Client × month onto their views;
`attendanceTab()` opens Today for the old Approvals. The
old paths stay because the existing `to:` call sites, toasts, setup steps and
scripts still name them; a new link uses the new address. `NAVPERM`
(`src/data/org.ts`, read by `routeNeeds()` and `mayVisit()`) answers "may this
person open the screen", by the path's first segment; the menu answers "is it
in their menu". They differ on purpose: Team time opens with `all` (a lead
reaches it from Approvals and the palette) but is in the menu only with
`people` too, and Counties opens for everyone but is in the menu only without
`all`. A navigation that changes only the search (a tab, a filter, a day, a
part) keeps the scroll, because `useGo()` passes `resetScroll: false`; a new
path scrolls to the top in `AppShell`.

**Settings is a table.** `SECTIONS` in `src/app/settings.ts` lists every section once:
`id`, `group`, `label`, the one-line `sub` the page prints under the title, a lazy `load`
and `show(who)`. The table is in `app/` because a section is a screen of a feature, and
a feature may not import another feature; only `app/` can name them all. A section is a
default-exported component in its own feature folder (`*Section.tsx`), a lazy chunk of
its own, that draws `SettingsSection` panels and saves through the draft (above); the page
draws the heading and the frame. `show(who)` copies the section screen's own gate, so the
list and the screen agree (Company profile, Holidays, Setup checklist, Departments, Roles
and access, Workflow, Delivery time targets and Products and prices need `people`; Assignment
rules `assign`, seed only; QC scoring `all`; Attendance rules and locations `all` and `people`;
Leave rules and types `people`, or `leave.manage` on the server; Pay settings `people` and
`pricing`; Loan and advance policy `people`, or `loans.request`; Petty cash `pricing`;
Counties and links `all` or `config`; Integrations `config`; Security and company log the
server only; Appearance and Notifications everyone, as the You group). `SettingsPage` at
`/settings/$section` reads the table: an id nobody has goes to the first section the person
sees, a known id they do not hold renders a framed refusal under that section's own head
and not a bare gate, one visible section has no list beside it, and the old Company tab
names go to their sections (`companyTab()`). A daily screen links to the rules it runs on
from its page head's ⋯ or one `LinkButton` ("Pay settings", "How work is given out",
"Products and standard prices") and never edits them in place; the trail names a section
through `trailOf()`. A new rule screen is a row here and a section file, and nothing else
registers it.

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
changes), so no Undo outlives the person who made it. A decision in Approvals has no Undo, because the writes cannot be taken back, and after one focus moves to the next
card's `article`, or to the list when none is left (`nextFocus()`). A refusal is never a toast: it is an inline
`Refusal` or the form's `FormAlert` (`tests/repo/toastRules.test.ts` fails on a
`toast()` whose title names a refusal). Money never appears in a toast for
someone without `pricing`; the same test fails on a toast with money in a file
that never checks `pricing`, and `check:pricing` is the real net. A toast is the
inverse surface (invariant 2): its tone is the shape of its icon, not a colour, and
`ToastSpec.action` has no quiet form.

**A dialog asks before a consequential write, and says only what is true.**
`useConfirm()` (`src/shared/ui/Confirm.tsx`) takes an `intent`: `check` for an
ordinary confirmation, `override` for going past a rule (a warning icon and the
rule named in the body), `loss` for something that cannot be undone (the filled
red `Btn variant="danger"`, the one place it is used, and `typeToConfirm` when the
loss is large). `facts` lists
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

**The sidebar collapses and the icons are a sprite.** Above 820 px the menu button at the top of
the sidebar shrinks it to an icon rail (`data-nav="mini"` on `<html>`, set by `Sidebar`, kept in
`localStorage` as `titlecrm.nav`; `--sidebar-width` becomes `--sidebar-mini`). In the rail a link
keeps its name for a screen reader, shows it as a `title`, and draws its count as a small badge.
Every icon is Hugeicons' free stroke set (MIT, the owner's pick on 29 Nov) in
`public/icons.svg`, one `<symbol>` per `IconName`, drawn at a 1.5 px rounded stroke in
`currentColor`. `Icon` (`src/shared/ui/Icon.tsx`; `app/navIcons.tsx` re-exports it and maps routes)
draws `<use href="/icons.svg#name">` and takes `size`, `className` and `style`; a screen never
writes an `<svg>` for an icon. What stays hand-drawn is a mark, not an icon: the status marks inside
a pill or dot (`Glyph`, `PauseMark`, `Chip`'s and `LinkPill`'s marks, `Track`'s), the check-in ring's
dot and the toast's progress ring. No path
data is in the bundle; a new icon is a new symbol in the sprite and a new name in `IconName`.

**Shortcuts** are one table, `SHORTCUTS` in `src/shared/lib/shortcuts.ts`: on the
production seat `j`/`k`/Enter move through the queue, `n` opens the next order
in it (`myQueue()` in `src/domain/orders/ordersFilter.ts` over the Mine now view, the same order My work lists),
`f` finishes the stage the Finish button would and `r` goes to its rating; `o`
shows or hides the client's order form on an order or the Order inbox (`DocDock`; never `f`,
which finishes a stage), and the inbox moves with ↑ ↓ (`j` `k` behind the switch) and
Enter creates or goes to the next fix; `c` opens or closes chat; `?`
lists them (`ShortcutHelp`) and Ctrl K or ⌘K searches (Enter opens the highlighted result, Ctrl or ⌘ Enter does its second action, Escape clears a typed box and closes an empty one; see Palette in section 7). Single keys are a
per-person setting, off in the help dialog's switch
(`titlecrm.singleKeys.<personId>`), because WCAG 2.1.4 requires a way to turn
them off. They do nothing while focus is in a field or inside a combobox,
listbox, menu, sheet or dialog, or inside chat (`[data-chat]`, the panel and the `/chat` page, so `f` typed
there never finishes the stage behind it), or while another dialog is open:
`useShortcuts` asks `shortcutAllowed(document.activeElement)` and
`otherDialogOpen()` (`src/shared/lib/shortcuts.ts`) before it runs a single
key, and `tests/domain/shortcuts.test.ts` holds `shortcutAllowed()` to that
list. A new popup that takes focus carries one of those roles, or `j`, `k`,
`n`, `f`, `r` and `o` fire inside it.

**What a person marks on a screen stays theirs, in this browser.** The form panel's width and
whether they closed it are `titlecrm.docs.<personId>` (`docsKept()` / `keepDocs()` in
`src/shared/lib/docView.ts`); the stage board's Used marks and QC ticks are
`titlecrm.orderChecks.<personId>`, per order (`useOrderChecks()` in
`src/domain/orders/orderChecks.ts`). Both are `localStorage` read through try/catch with shape
checks, never sent to the server, and a QC tick blocks nothing (open decision 98). A new
per-person mark follows them: a key with the person's id, and a broken or missing value reads as
none.

**Theme, text size and density** are one `Appearance` (`mode` system, day or
night; the `day` and `night` theme ids; `text` normal or large; `density`
compact, the default since 30 Nov 2026 (owner), or comfortable; the default text is Normal, the smaller of the two), chosen on Settings › Appearance (`/settings/appearance`,
`src/features/configure/settings/AppearanceSection.tsx`), which the account menu's
Appearance item and the palette's Appearance action open. The seven themes are
`THEMES` in [`src/shared/lib/appearance.ts`](src/shared/lib/appearance.ts):
Warm stone (the id is still `day`), Blue-grey (`sky`), Cool grey (`slate`), Lavender, Mint, Paper and High contrast in the light; Night, Catppuccin Mocha, Lamplight
and High contrast night in the dark. On Match system the device's
`prefers-color-scheme` picks between the day and the night theme, and follows
it while the app is open. The store in `appearance.ts` sets `data-theme`, and
`data-text="large"` when chosen and `data-density="compact"` unless Comfortable is chosen, on `<html>`. It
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
block, not a literal. Nothing checks that by itself: the kit holds no literal
colour (a mask's `#000` is not one), the print sheet in `index.css` pins its
colours, and every other colour is a token (the scrims are `--scrim`). What is enforced is the
result: `npm run smoke` runs axe on every route and fails below AA. The final
test phase makes it run every theme at 1440 and 420 px; until then it still
toggles `body.dark`, which no longer themes anything, so it audits Day only. Text on `--primary` is `--primary-foreground`, which is dark in the
dark themes because white on their lighter primary is under 3:1.

**The top bar** (`TopBar`) holds Search (a wide button with its shortcut; at 820 px and below a
burger leads the bar and Search is an icon beside the bell), the IST and ET clocks ("your time" and "client time" on wide screens), the chat button ("Chat, N
unread", the count from `useChatBadge()`), the bell and the account button, a 40 px avatar (36 compact, 44 on touch) with the name beside it above 1099 px. Its height is one token,
`--topbar-height` (64 px, 60 px at 820 px and below), which the sticky table heads and section navs
read. The account menu has six entries: My profile (`/me/profile`, read-only: the person, How you're doing over a week, a month or six months, Coming up, Recently finished, About me naming who to ask, and links to How I'm doing, My time and My pay), Security (a server account only),
Notifications (`/settings/notifications`, a server account only, since the demo has no choices to keep; the bell's own panel still sits beside it), Appearance, Keyboard shortcuts and Sign out (Sign out or switch person on the demo), which asks in a small confirm naming the company and signs out from there; `/signin` while signed in still shows the sign-out card, under the company's name,
plus Reset demo data where the demo keeps its data. The trail (`Trail`, `trailOf()` in
`src/app/crumbs.ts`: Orders / 4192254-2, the parent a link) is no longer in the bar: it sits at the
top of the page, inside `<main>`, only on detail and sub-pages, and links a parent only where the
page's own rule lets the person open it (`mayVisit()`, and a host with a part they see). The page
scrolls with the window under the sticky bar (fill tables, sticky heads and focus handling depend on
that), inside the sheet's frame, `.tf-column`: a `--card` sheet with a border and
`--radius-sheet` corners beside the `--sidebar-width` sidebar, flush and with top corners only at
820 px and below. The bell counts
what is unread: on seed data the alerts (`src/domain/notifications/seedInbox.ts`, read marks kept for
the session, an alert raised again when its wording changes), each dated by when it arose or was first
seen, and only alerts whose screen the person may open. **Chat** shows by width (`useChatMode()` in
`src/app/chatMode.ts`): at 1536 px and wider, while `.tf-main` leaves the page at least 880 px beside it,
the panel docks as a 400 px column (`--chat-w`) 8 px from the page sheet; down to 821 px it floats
over the page with `--shadow-modal`, no overlay and no focus trap; at 820 px and below the button and the
bar's Chat tab go to `/chat`, and `/chat/$id` is one conversation, so Back works. The panel is an
`aside` named Chat (`ChatPanel`, lazy, with the `/chat` page, in `features/chat`); Esc closes it and
returns focus to the button, and a navigation started inside it leaves focus there. `ChatSync`
(lazy, beside `ServerSync`) writes the badge, so the seed conversations stay out of the first load,
and raises the chat toasts: a direct message or a mention, never from a muted conversation, only
while the panel and `/chat` are not showing and the tab is visible and focused, folded to one toast per 10 s. On the server it shows `/api/chat/unread` until the first sync, then the badge from the synced conversations. While the tab is hidden, the stream's leader (`leads()` in `chatStream.ts`, false while another tab of the browser has said over the channel, within the last 45 s, that it is visible and focused; a focused tab repeats it every 15 s) raises a browser notification for each direct message or mention instead (`browserNotice.ts` in `features/chat`, `tag` the message id), only for a person who turned on Browser notifications at the foot of the conversation list (kept per account in this browser; permission is asked only from that switch; a browser whose `Notification` cannot be constructed, as on Android Chrome, counts as unsupported). Presence comes from `GET /api/chat/presence`, asked for the people a conversation row, the details or the away line names (not the person pickers) and refetched for that account alone on a `presence` wake, folded with 0.5–2.5 s of jitter (`want()` and `freshen()` in `chatCache.ts`); a failed ask is asked again; its five dots are green in, blue working, amber break and a hollow dot for leave and off shift, told apart by the sentence.
It takes `toast` as a prop from `AppShell`: importing `useUi` or the toaster from the lazy chunk
splits a shared chunk into the first load.
Under 360 px the bar leaves Chat out, since six labels do not fit; the top bar's button stays.

**Phones.** At 820 px and below everyone gets `BottomNav`: the bar `barFor()` picks (Overview,
Orders, Chat, Approvals and Team for whoever holds `all`; My work, Orders, Chat, My time and My pay for everyone
else; section 7, "Addresses and the menu") and More, which opens the drawer with only what the bar
lacks, while the top bar's burger opens it with the whole menu. The bar is `--bar-h` tall plus the
safe area, and the page, the action bar and the toasts sit above it. Buttons, fields, triggers, chips, menu items and list
options are 44 px targets everywhere, and on a touch pointer or below 640 px so are
tabs, a `Seg` option, a small button, an icon button, a link in a table cell or card,
the back link and the toast's close (invariant 2, "Buttons and targets"); nothing
keeps less than the 24 px AA floor that `npm run smoke` checks with axe at 420 px. A
checkbox is a 22 px box in a 44 px hit area, and inside a `label` on a touch pointer
its row is 44 px, so the hit area stays inside the row.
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

`/gallery` (`src/app/Gallery.tsx`, its sections in `src/app/sheet/`) shows every
shared piece a screen composes, in every state, in eighteen sections in the order of
the foundations mockup, with long-text specimens of each new piece in a 20 rem box;
its head switches the theme, the text size and the density. The route exists only
under `import.meta.env.DEV` (`src/app/router.tsx`), so it is not in `dist`.
`SMOKE_ROUTES` (a comma list) replaces smoke's route list; while it is set the CSP
header is not applied (the dev server's scripts are inline). The 420 px sideways
check runs a second time with `data-text="large"` and `data-density="compact"` on
every smoke route, whether or not `SMOKE_ROUTES` is set. The
gallery audit is `npm run dev` (on a free port) and then
`SMOKE_URL=http://localhost:<port> SMOKE_DEMO=true SMOKE_ROUTES=/gallery npm run smoke`,
which must report no problems. `tests/repo/gallery.test.ts` fails when a PascalCase export of `src/shared/ui` that a screen composes is
not on the gallery; `NOT_SHOWN` lists only what cannot render without a session, a
server book or the app shell and has a shown presentational twin (`UiProvider`,
`ErrorBoundary`, `RequireCap`, `ServerScreen`, `NotFoundRecord`, `Checkin`,
`WorkButton`, `WorkDesk`, `Palette`, and the shell's `ConfirmDialog`,
`ModalGuard` and `DialogTop`).

## No comments, no docs

The code carries no comments and the repository no documentation besides this
file. The only comments allowed are functional directives — `eslint-disable…`
with its reason, `@ts-expect-error`, `/// <reference>` — plus the
`AUTO-GENERATED` header a data generator may write. A reason that needs writing
down goes in this file. `tests/repo/hygiene.test.ts` fails the test gate on a
comment or a document anywhere else.
