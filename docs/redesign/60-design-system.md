# 60 — Current design system (inventory for the redesign)

What the Title CRM front end (`web/`) ships today, read from the code on 30 Oct 2026 (commit `4c5ab03`).
Sections 1.1–1.11, 2 and 3 are the inventory of what ships today. Sections 1.12–1.15 map it onto the new
Titleflow design system (`titleflow-design-system/`) and list the decisions that mapping forces. Keep every
pattern and state listed here covered.

Sources read: `web/CLAUDE.md` (invariants 2 and 5, the shared-component rules, keyboard, theme and
phones), `web/src/styles/design.css`, `web/src/styles/index.css`, `web/src/styles/fonts/`,
`web/src/shared/ui/**`, `web/src/app/Gallery.tsx`, `web/src/app/{AppShell,TopBar,BottomNav,RoutePending,ImpersonationBanner}.tsx`,
`web/tests/repo/hygiene.test.ts`, `web/components.json`, `web/src/shared/lib/{format,clock,ist,cn}.ts`,
`web/src/domain/company/money.ts`, `web/src/domain/clients/clients.map.ts` (`usd`),
`web/src/domain/orders/orderState.ts`, `web/src/data/brand.ts`, `STATUS` in `web/src/data/org.ts`.

Usage counts ("files") are the number of modules under `src/features`, `src/app`, `src/shared/{editors,hooks}`
that import the component. They are rough: they are counts of importing files, not of render sites.

---

## 0. The rules that bind any redesign

These are enforced in code, CI or the review rules. A new token set has to live inside them or change them on purpose.

| Rule | Where it is enforced | What it means for new tokens |
| --- | --- | --- |
| Tokens are the visual contract | `web/CLAUDE.md` invariant 2 | A colour, radius or shadow changes by changing its token, never by a new literal in a rule or component. The tokens are the `:root` / `body.dark` custom properties at the top of `design.css`, the extra `:root` block in `index.css`, and the `@theme inline` map in `index.css`. |
| Two stylesheets, no more | invariant 2 | `design.css` for the design's rules, `index.css` for Tailwind, the token map, the type scale and the corrections. Both sit in the `design` cascade layer (between Tailwind `base` and `utilities`). |
| One radius scale, four steps | `@theme inline` resets `--radius-*`; `hygiene.test.ts` fails on `rounded-[…]` and on an inline `borderRadius` written as a number or px | `rounded-sm/md/lg/full` only. |
| One shadow scale, three steps | `@theme inline` resets `--shadow-*`; `hygiene.test.ts` fails on `shadow-[…]` | `shadow-sh1/sh2/ring` only. A no-blur spread (hairline, selected outline) is a border: `ring` / `inset-ring` with a colour token. |
| Spacing on Tailwind's scale in half steps | `hygiene.test.ts` fails on an arbitrary px spacing utility (`p-[13px]`), a `-px` step (`gap-px`), and any fractional step but `.5` | Spacing is the Tailwind `--spacing` unit (4 px) in 2 px half-steps. |
| Four named exceptions | `SCALE_EXCEPTIONS` in `hygiene.test.ts` | `-mb-px` (tab underline over the list border); the primary button's brand glow at rest and hover; the `MatrixTable` pinned-column edge. |
| Type sizes from the scale | invariant 5 | Never a raw px font size. Ten `--t-*` steps; a new step goes in `index.css`, the `@theme inline` map **and** `cn()`'s `text` list in `src/shared/lib/cn.ts` (otherwise tailwind-merge drops `text-white` next to `text-small`). |
| No grey text | invariant 5 | `--gr`, `--gr2`, `--navtx` alias to `--ink` / `--navon`. Dimming with opacity as a state (disabled, zero count) is allowed; a grey text colour is not. |
| Every colour has a dark value | "Theme" in `web/CLAUDE.md` | Theme is `body.dark` (per person, falls back to `prefers-color-scheme`). Enforced by result: `npm run smoke` runs axe on every route in light, dark and at 420 px and fails below AA. |
| Screens use wrappers only | `RAW` entries of `no-restricted-syntax` in `eslint.config.js`; `tests/repo/paths.test.ts` | No raw `<button> <input> <select> <textarea> <table> <label> <a>` outside `src/shared/ui`. No primitive import outside `src/shared/ui` except `AppShell` (Toaster, TooltipProvider, Sheet, Dialog). |
| No comments in CSS or code | `hygiene.test.ts` | A reason for a CSS rule goes in `web/CLAUDE.md`, not the stylesheet. |
| Fonts vendored | invariant 5 | Geist and Geist Mono under `src/styles/fonts/` (OFL). Replacing them means recomputing the four fallback metric overrides. |
| CSP | `vercel.json`, checked by `npm run smoke` | Scripts, fonts and connections from the app's own origin only. A new web font must be vendored, not fetched from Google Fonts or a CDN. Inline styles are allowed. |

---

## 1. Token inventory

### 1.1 Colour tokens (core, `design.css` `:root` and `body.dark`)

"Uses" counts `var(--x)` occurrences in CSS / in `.tsx`. The Tailwind name is the `@theme inline`
utility (`bg-brand`, `text-ink`, `border-hair`…); a dash means the token has no utility and is reached
only through `var()` or an arbitrary `(--x)` value.

#### Surfaces and ink

| Token | Light | Dark | Tailwind | Role / where used | Uses css/tsx |
| --- | --- | --- | --- | --- | --- |
| `--bg` | `#f6f7f9` | `#0b1120` | `bg` | Page background (`body`, `.authshell`); hover fill for pills, top-bar icons, dialog close; **dark text on brand fills** (`dark:text-bg` on primary button, selected calendar day, tab badge, sidebar badge, pay-run step numbers) | 9 / 0 |
| `--card` | `#fff` | `#131c2e` | `card` | Card, table, KPI, filter bar, menu, popover, dialog, input focus fill, bottom nav; avatar ring (`border: 1.5px solid var(--card)`) | 25 / 5 |
| `--ink` | `#0f172a` | `#e8edf6` | `ink` | All text. Also the target of the grey aliases | 25 / 15 |
| `--tint` | `#f8f9fc` | `#18223a` | `tint` | Input resting fill, table header row, row hover, totals row, dialog footer, matrix hover, timeline/chat context box | 14 / 11 |
| `--tint2` | `#f1f3f7` | `#1b2540` | `tint2` | Neutral chip fill, read-only field, `Seg` track, skeleton base, weekend calendar cell, current pay-run step | 8 / 2 |
| `--hair` | `#e6e9ef` | `#25314a` | `hair` | Every 1 px border and divider; skeleton highlight; chart grid | 32 / 19 |
| `--hair2` | `#d6dbe5` | `#34435f` | — (`inset-ring-(--hair2)`) | Ghost button border on hover | 0 / 0 (arbitrary value) |
| `--rail` | `#e6e9ef` | `#243050` | — | Track behind `Bar`, `.split`; inactive timeline dot; inactive pay-run step | 5 / 1 |

#### Sidebar

| Token | Light | Dark | Tailwind | Role | Uses css/tsx |
| --- | --- | --- | --- | --- | --- |
| `--nav` | `#131a2b` | `#080d18` | `nav` | Sidebar background; **toast and tooltip background** (`bg-nav`) | 2 / 0 (+2 `bg-nav`) |
| `--nav2` | `#1b2438` | `#131c2e` | — | Tenant switcher tile in the sidebar | 1 / 0 |
| `--navtx` | `#94a3b8` → aliased to `var(--navon)` | `#8fa0bc` → aliased | — | Sidebar text (now full white by the no-grey rule) | 8 / 0 |
| `--navon` | `#fff` | `#fff` (not redefined) | — | Sidebar active/hover text, close button | 5 / 0 |

#### Brand

| Token | Light | Dark | Tailwind | Role | Uses css/tsx |
| --- | --- | --- | --- | --- | --- |
| `--brand` | `#4f46e5` | `#818cf8` | `brand` | Primary actions, focus outline (`:focus-visible` 2 px), selected tab underline and text, checked checkbox/switch, selected calendar day, links (`.br`), selected KPI/pchip border, active step, `.lit` highlight | 30 / 8 |
| `--brand2` | `#6366f1` | `#a5b4fc` | — | Second stop of the primary-button gradient; sidebar active left rule; row-hover left rule; `Bar` / `hbar` fill; `LineChart` stroke and dots | 5 / 18 |
| `--brandsoft` | `#eef0fe` | `#1e2544` | `brandsoft` | Brand chip fill, pressed pill, highlighted menu/select/command item, avatar fill, focus halo (`--ring`), info banner, chat "me" bubble, budget bar track | 14 / 5 |
| `--brandline` | `#d5d8fb` | `#3a4280` | — | Border of the info (`b`) banner | 1 / 0 |

#### Semantic (ok / warn / bad / flag)

| Token | Light | Dark | Tailwind | Role | Uses css/tsx |
| --- | --- | --- | --- | --- | --- |
| `--ok` | `#0f7b4f` | `#4ade80` | `ok` | Success text (`.ok`, chip `v`, due `ok`, banner `v` title), done step | 10 / 10 |
| `--oksoft` | `#e7f5ee` | `#12301f` | `oksoft` | Success chip and banner fill | 3 / 1 |
| `--oktint` | `#e7f5ee` | `#12301f` | — | Same value as `--oksoft` in both themes; used inline by features | 0 / 6 |
| `--okline` | `#bfe3d0` | `#1f5a3a` | — | Success banner border | 1 / 0 |
| `--warn` | `#b45309` | `#fbbf24` | `warn` | Warning text (`.warn`, chip `r`, due `soon`, banner `r` title, KPI `warnk` value); dark heading of an assumption | 8 / 16 |
| `--warnsoft` | `#fef3e2` | `#3a2a10` | `warnsoft` | Warning chip and banner fill | 3 / 0 |
| `--warntint` | `#fef3e2` | `#3a2a10` | — | Same value as `--warnsoft`; second stripe of `.asm` | 2 / 5 |
| `--bad` | `#be2a2a` | `#f87171` | `bad` | Error/late text (`.bad`, chip `d`, due `late`, danger button, field error), badges (sidebar count, chat unread, notification dot), self-assigned avatar ring, invalid code box | 15 / 7 |
| `--badsoft` | `#fdecec` | `#3a1717` | `badsoft` | Danger chip and banner fill, danger-button hover, urgent pill pressed | 3 / 0 |
| `--badtint` | `#fdecec` | `#3a1717` | — | Same value as `--badsoft`; KPI `alert` gradient top | 1 / 3 |
| `--badline` | `#f3cfcf` | `#6b2b2b` | — (`inset-ring-(--badline)`) | Danger banner and alert KPI border; danger button border | 2 / 0 |
| `--flag` | `#fef9ee` | `#332711` | — | First stripe of `.asm`; warn KPI gradient; holiday chip and panel on the leave calendar | 5 / 4 |
| `--flagline` | `#f0d9ae` | `#7a5b23` | — | Assumption dashed border, warn banner border, warn KPI border, holiday chip border | 4 / 2 |

#### Grey aliases (kept only because rules still name them)

| Token | Declared | Resolved | Note |
| --- | --- | --- | --- |
| `--gr` | `#64748b` light / `#94a3b8` dark in `design.css` | `var(--ink)` in both (`index.css`) | The `.gr` utility alone has ~296 call sites; it prints in full ink |
| `--gr2` | only in `index.css` | `var(--ink)` | No CSS rule reads it any more |
| `--navtx` | see sidebar | `var(--navon)` | |

#### Print overrides (`@media print` in `index.css`)

Every surface goes white (`--bg --card --tint --oksoft --warnsoft --badsoft --brandsoft --flag` → `#fff`),
`--hair #d8dde6`, `--flagline #e6e9ef`, semantic inks back to their light values, `--sh1/--sh2: none`.
Sidebar, top bar, skip link and page-head actions are hidden; cards avoid page breaks.

#### Scoped sub-theme: sign-in, sign-out and lock screen

`.si`, `.so` and `.lk` define their own teal palette (not in the core set). The redesign must cover it.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--si-teal` | `#136b8a` | `#5cb8d6` | Accent, links, focus, submit gradient |
| `--si-on-teal` | `#fff` | `#062230` | Text on teal |
| `--si-navy` | `#0f2d44` | `var(--ink)` | Headings |
| `--si-ring` | `rgba(19,107,138,.2)` | `rgba(92,184,214,.25)` | Focus halo; overrides `--ring` inside the scope |
| `--si-line` | `#d5dde5` | `var(--hair)` | Borders, code boxes, step connectors |
| `--si-tile` | `#e6eef3` | `#1a2a42` | Icon tiles, note fill |
| `--si-sky1` / `--si-sky2` | `#e2edf5` / `#f7fafc` | `#10203a` / `#0b1120` | Hero sky gradient |
| `--si-slant-a` / `--si-slant-b` | `rgba(19,107,138,.5)` / `rgba(12,74,102,.94)` | `rgba(40,130,160,.4)` / `rgba(20,90,120,.9)` | Hero slant |
| `--si-wall --si-shade --si-roof --si-roof2 --si-glass --si-door --si-tree --si-lawn --si-kerb` | `#eef1f4 #d3dae2 #5f6d7b #4b5866 #9db3c5 #6d7f90 #86a08a #93b08a #c9d1d8` | `#2a3950 #212e46 #1a2436 #131b2a #e2b65c #3a4a62 #20392f #1b3227 #2c3a50` | The illustrated street scene in the hero and sign-out art |

`.lk` (lock screen) redeclares only `--si-teal --si-on-teal --si-navy --si-ring --ring`.

#### Literal colours still in rules (not tokens)

| Literal | Where | Why it is literal today |
| --- | --- | --- |
| `#fff` | `.logo`, `.tenant .nm b`, `.me b`, `.skip`, `.needsYou .sw i`, sidebar/needsYou/chat badges, `.step.done/.now .sn` (light), switch-free code | White on dark fills |
| `#232e45` | `.tenant:hover` | Sidebar tile hover |
| `#334155` | `.tenant .av`, `.me .av` | Sidebar avatar fill |
| `#5a6b86` | `.navlbl` (overridden to `--navon` in `index.css`) | |
| `#818cf8` | `.logo i` gradient second stop | |
| `#c8cfdb` | `.ava.none` dashed ring (overridden to `--ink` in `index.css`) | |
| `#92610a` | `.asm b.at` light heading | 2.6:1 on dark stripes, so dark uses `--warn` |
| `rgba(79,70,229,.1–.45)` | `.logo i` glow, `.who:hover`, clickable `.kpi:hover`, `::selection` (.18), primary button glow | Brand-tinted glows; `--sh1` would turn them grey |
| `rgba(255,255,255,.04/.08)`, `rgba(99,102,241,.16)` | sidebar link hover/active, `.me` border, `.navclose:hover` | |
| `rgba(15,23,42,.42)` / `.5` | sheet scrim / dialog scrim (`primitives/sheet.tsx`, `primitives/dialog.tsx`) | Same in both themes |
| `#6366F1` | `StatusForm.tsx` default colour for a new status | |

### 1.2 Typography

#### Families

| Token | Value | Use |
| --- | --- | --- |
| `--sans` | `'Geist', 'Geist Fallback', system-ui, sans-serif` | `body`, toasts, tooltips (`font-sans`) |
| `--mono` | `'Geist Mono', 'Geist Mono Fallback', ui-monospace, monospace` | Every number a reader compares (see "Mono usage") |
| Fallback metrics | `Geist Fallback` = local Arial/Helvetica, ascent 96.2 %, descent 28.24 %, line-gap 0 %, size-adjust 104.47 %. `Geist Mono Fallback` = local Courier New/Courier, ascent 100.5 %, descent 29.5 %, line-gap 0 %, size-adjust 100 % | Stops layout shift on swap. Recompute if the faces change |
| Files | `Geist-Variable.woff2`, `GeistMono-Variable.woff2` (weights 100–900, `font-display: swap`), `LICENSE.txt` (OFL) | |

`design.css` still declares `font-family: Inter` on `body` and `--mono: 'IBM Plex Mono'` in its `:root`; both are
overridden by `index.css` (same layer, later). Neither Inter nor Plex is loaded.

`body`: `line-height: 1.5`, `-webkit-font-smoothing: antialiased`. `.mono` adds `font-variant-numeric: tabular-nums`.

#### Type scale (`--t-*`, `index.css`)

| Step | Size | Utility | Call sites (utility / inline var) | What sits at this step (from the selector restatement in `index.css`) |
| --- | --- | --- | --- | --- |
| `--t-mini` | 11 px | `text-mini` | 16 / 3 | Avatar initials, sidebar group label, chart tick and tooltip text, tab badge, kbd hint, sign-in footnotes |
| `--t-eyebrow` | 12 px | `text-eyebrow` | 20 / 0 | Section heads (`h2.sec`), card label (`.lb`), KPI title, table header, matrix header, sidebar badge and tenant meta, `Parent` back link, bottom-nav label |
| `--t-label` | 13 px | `text-label` | 95 / 5 | Field label and hint, chip, KPI detail, cell secondary line, top-bar clock, pill count, timeline time, tooltip, `SaveState`, refusal under a menu item |
| `--t-small` | 13.5 px | `text-small` | 159 / 18 | Pill, `.cnt` count line, due chip, mono cell value, banner secondary, assumption, key-value term, matrix body, `Note` default, pager, dropdown menu |
| `--t-body` | 14.5 px | `text-body` | 44 / 15 | Body, sidebar links, cell value, inputs, buttons, tabs, banner, rows, key-values, empty text, timeline |
| `--t-lead` | 16 px | `text-lead` | 64 / 0 | Card title (`.ch h2`), logo, top-bar icons, palette input, bottom-nav glyph |
| `--t-h3` | 18.5 px | `text-h3` | 12 / 1 | Dialog title, `EmbedHead` title, banner icon |
| `--t-h2` | 20.5 px | `text-h2` | 5 / 0 | Dialog/drawer close `×`, code boxes, lock-screen title |
| `--t-h1` | 25 px | `text-h1` | 13 / 8 | Page title (`h1.pg`), sign-in wordmark |
| `--t-display` | 28 px | `text-display` | 5 / 0 | KPI value (clamped to `min(28px, 13cqi)`), empty-state icon, sign-in welcome |

The scale replaced 13 unrelated design sizes; every step is larger than what it replaced. Sign-in hero title
is the only fluid size: `clamp(var(--t-display), 3vw, 40px)`.

#### Weights in use

| Weight | Where |
| --- | --- |
| 400 | Body |
| 500 | Pills, tabs at rest, `Seg` items, ghost secondary text, `.kpi .d`, tooltip |
| 550 | Toast (`font-[550]`) |
| 600 | Buttons, chips, field labels, card titles, `h1.pg`, selected tab/pill/seg, banner title, mono figures |
| 650 | Dialog title (`font-[650]`, 15 sites), sign-in wordmark and code boxes |
| 700 | Section heads, eyebrows (`.lb`, KPI title, table header), avatars, badges, logo, step numbers |

Letter-spacing: page title `-0.02em`; KPI value `-0.025em`; uppercase eyebrows `0.06–0.12em`
(`.navlbl` 0.12, `h2.sec`/`.kpi .t` 0.1, `.lb`/`Parent`/command group heading 0.09, table header 0.07, matrix header 0.06).

#### Mono usage (`--mono`, `.mono`, `font-mono`, `mono` prop)

Order numbers, money, counts in KPIs and pills, pager figures, due date+time, dates in tables, times in the top-bar
clock and timeline, DatePicker input, mono `Input`/`Select`/`Combobox` (`mono` prop), sidebar badges, chart x-axis
ticks and tooltip values, calendar day numbers, link addresses (`FixLink`). `.mono` has ~195 call sites.

### 1.3 Spacing

| Item | Value |
| --- | --- |
| Base | Tailwind `--spacing` (4 px); allowed steps are integers and `.5` (2 px half-steps) |
| Forbidden | `p-[13px]`-style px spacing, `gap-px`/`-px` steps (except `-mb-px`), quarter steps (`mt-1.75`) |
| Not checked | Arbitrary *sizes* (`w-[170px]`, `size-[30px]`, `max-w-[520px]`, `min-h-[74px]`), the numeric `gap` on `Inline`, `top/bottom/margin` on `Note`, `Card`, `Banner`, and inline styles computed from data |
| Legacy design spacings still in `design.css` | odd values from the port: card head `15px 20px`, card body `19px 21px`, KPI `15px 17px`, table row `12px 18px` gap 13, banner `14px 17px`, filter bar `9px 12px`, page wrap `24px 26px 64px`, page head bottom 20, section head `26px 2px 11px` |

Layout constants: sidebar 232 px (262 px as phone drawer), top bar 56 px tall, page max width 1360 px
(`.wrap`), `.brkout` breaks out to `100vw − 232 − 26` above 1593 px, `.two` = `1fr 320px`, `.lcal` = `1fr 380px`,
`.pair` = auto-fit `minmax(min(100%,500px),1fr)`, `.kpis` = auto-fit `minmax(168px,1fr)` gap 13, `.frm` = auto-fit
`minmax(230px,1fr)` gap 15.

### 1.4 Radius (four steps)

| Token | Value | Utility | Typical use |
| --- | --- | --- | --- |
| `--r-sm` | 5 px | `rounded-sm` | Menu/select items, checkbox, `Seg` item, skeleton, focus outline radius, bar fills |
| `--r-md` | 9 px | `rounded-md` | Buttons, pills, inputs, select trigger, popovers/menus, tooltip, toast, filter bar, tenant tile, assumption, rows |
| `--r-lg` | 13 px | `rounded-lg` | Card, table frame, KPI, banner, dialog |
| `--r-full` | 99 px | `rounded-full` | Chips, avatars, badges, switch, status dots, step numbers |

Tailwind's default radii are reset (`--radius-*: initial`), so no other step exists.

### 1.5 Shadows (three steps)

| Token | Light | Dark | Utility | Use |
| --- | --- | --- | --- | --- |
| `--sh1` | `0 1px 2px rgba(15,23,42,.05), 0 4px 14px rgba(15,23,42,.05)` | `0 1px 2px rgba(0,0,0,.4), 0 4px 14px rgba(0,0,0,.3)` | `shadow-sh1` | Card at rest: card, table, KPI, filter bar, pchip, ghost-button hover, `Seg` selected item, chart tooltip |
| `--sh2` | `0 4px 10px rgba(15,23,42,.07), 0 18px 44px rgba(15,23,42,.1)` | `0 4px 10px rgba(0,0,0,.45), 0 18px 44px rgba(0,0,0,.4)` | `shadow-sh2` | Raised over the page: menu, popover, select panel, tooltip, toast, dialog, phone drawer, KPI/pchip hover |
| `--ring` | `0 0 0 3px var(--brandsoft)` | same expression (resolves to dark brandsoft) | `shadow-ring` | Focus halo on inputs (`focus:shadow-ring`); sign-in scope points it at `--si-ring` |

Scale exceptions (literal by design): primary button `0 1px 2px rgba(15,23,42,.16), 0 3px 10px rgba(79,70,229,.24)`,
hover `0 2px 4px rgba(15,23,42,.16), 0 7px 18px rgba(79,70,229,.3)`; `MatrixTable` pinned edge
`inset -1px 0 0 var(--hair), 6px 0 6px -6px color-mix(in srgb, var(--ink) 30%, transparent)`.

### 1.6 Focus

| Context | Treatment |
| --- | --- |
| Global `:focus-visible` | `outline: 2px solid var(--brand); outline-offset: 2px; border-radius: var(--r-sm)` |
| Text inputs, select trigger, textarea | `focus:border-brand focus:bg-card focus:shadow-ring focus:outline-none` |
| Calendar day, DatePicker button | `outline-2 outline-brand`, offset 1 |
| Table row in matrix, calendar day | outline offset `-2px` (inside) |
| Sidebar | `outline-color: var(--brand2)` |
| Sign-in scope | `outline: 3px solid var(--si-ring)`; code box uses `box-shadow: var(--ring)` |
| Section jump | `.lit`: 1.5 s fading 3 px brand ring when `focusSection()` scrolls to a section |

### 1.7 Breakpoints

| Width | Kind | What changes |
| --- | --- | --- |
| ≥1593 px | min | `.brkout` widens past the 1360 px wrap |
| ≤1180 px | max | Sign-in features one column; floating card hidden |
| ≤1080 px | max | `.two` and `.lcal` stack |
| ≤980 px | max | Sign-in hero hidden |
| **≤820 px** | max | **Phone/off-canvas threshold**: sidebar becomes a drawer (`Sheet`), burger shows, top-bar clock and back-button label hide, page gutter 16 px, filter-bar groups go full width, `BottomNav` for anyone without `all`, `who` chip collapses to avatar; `inBar` controls flex `1 1 190px` |
| ≥821 px | min | `.fbar.wide` search docks right; drawer close button hidden |
| ≤640 px | max | Timeline single column |
| **≤560 / 561 px** | max | **Narrow phone**: KPIs 2-up, forms 1-up, page head stacks, **DataTable rows reflow to a two-column card with `data-label` captions and no header row**, sticky table scroll box released, chips wrap, banners wrap, `.rw.tagged`, `.barrow`, `.covrow`, `.sharerow` re-flow, `inBar` controls full width, My work queue moves first, leave calendar compacts, Roles' first column capped at `40vw` |
| ≤520 px | max | Sign-in card padding and code boxes shrink |
| 420 px | test width | `npm run smoke` runs axe at 420 px |

Tailwind `sm:` (640) appears twice (Gallery only); the rest are arbitrary `max-[820px]`, `max-[561px]`, `max-[560px]`, `max-[821px]`.
`pointer-coarse:hidden` hides the Ctrl K hint on touch.

### 1.8 Z-index layers

| z | Element |
| --- | --- |
| 1 | `MatrixTable` pinned first column |
| 10 | DataTable sticky header |
| 20 | Top bar (sticky) |
| 50 | `BottomNav` |
| 55 | Phone drawer scrim (`.side` overlay / Sheet overlay) |
| 60 | Phone drawer (`.side`, Sheet content), dialog overlay+content, lock screen `.lk` |
| 70 | Tooltip |
| 80 | Skip link |
| 100 | Dropdown menu, select panel, popover (`panelLook`) |

### 1.9 Motion

| Thing | Duration / easing |
| --- | --- |
| Button hover lift (`-translate-y-px`), glow, brightness | 140 ms ease |
| Pill background/colour | 130 ms |
| Tabs underline/colour, Seg, inputs, switch thumb | 150 ms |
| Table row hover (bg + 3 px brand2 inset rule) | 120 ms |
| KPI hover (`translateY(-2px)`, sh2) | 200 ms; pchip 160 ms (`-1px`) |
| Dialog overlay fade + content `zoom-in-95` | 200 ms (`tw-animate-css`) |
| Phone drawer slide-in-from-left + scrim fade | 220 ms ease |
| Tooltip fade + zoom-95 + 1-unit slide from the trigger side | tw-animate default |
| Tab panel `fade-in-0` | 200 ms |
| Page entrance `main.anim > *` (`fu`): opacity 0→1, `translateY(7px)`→0 | 300 ms `cubic-bezier(.2,.7,.3,1)`, staggered 0 / 40 / 80 / 120 ms |
| Section highlight `.lit` | 1.5 s ease-out |
| Skeleton shimmer (`animate-skel`) | 1.4 s ease infinite, gradient `tint2 25% / hair 37% / tint2 63%` at 400 % |
| Horizontal bar fill (`.hbar-f`) | height 250 ms |
| Boot screen | fades in after a 300 ms delay |
| Sign-in: card rise 450 ms, step slide 320 ms, float bob 6 s, spinner 0.7 s, code shake 320 ms; lock screen 250/350 ms | |
| **Reduced motion** | `@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important } }` in `design.css`, plus explicit sign-in/lock opt-outs and `motion-reduce:` on skeleton (static `tint2`) and switch thumb |

### 1.10 Status and stage colours

#### Order statuses (`STATUS` in `src/data/org.ts`, editable per company)

These are data, not tokens: a company renames and recolours them under Company › Workflow (`StatusForm`,
default `#6366F1` for a new one), and they are read through `useStatuses()` / `statusColour()`. Today they
paint only an 8 px dot (`.pchip .dt`) in the dashboard pipeline row, falling back to `var(--ink)`. The same hex in
both themes.

| Key | Name | Colour |
| --- | --- | --- |
| `search` | Search | `#3B82F6` |
| `wip` | WIP | `#6366F1` |
| `sq` | Search QC | `#8B5CF6` |
| `typing` | Typing | `#A855F7` |
| `tqc` | Typing QC | `#C026D3` |
| `rts` | RTS | `#06B6D4` |
| `upload` | Upload | `#10B981` |
| `sent` | Sent | `#0F7B4F` |
| `hold` | Hold | `#F97316` |
| `docreq` | Doc Req | `#EAB308` |
| `fee` | Fee Approval | `#F59E0B` |
| `eff` | Eff Date | `#EC4899` |
| `clar` | Clarification | `#14B8A6` |
| `canc` | Canceled | `#94A3B8` |

#### Chip kinds (`ChipKind = 'n' | 'b' | 'v' | 'r' | 'd'`, `src/data/types.ts`)

| Kind | Fill / text | Meaning in use |
| --- | --- | --- |
| `n` | `tint2` / `ink` | Neutral, inactive, unknown, cancelled |
| `b` | `brandsoft` / `brand` | Open, in progress, informational |
| `v` | `oksoft` / `ok` | Done, working, won, approved |
| `r` | `warnsoft` / `warn` | Needs attention, review, paused |
| `d` | `badsoft` / `bad` | Late, broken, lost, refused, absent |

Mappings that feed chips (all to the five kinds):

| Map | Values |
| --- | --- |
| Order state (`ORDER_CHIP`, `orderState.ts`) | done `v`, late `d`, soon `b`, open `b`, paused `r`, canceled `n` |
| Due chip (`dueMeta`) | `late` → `text-bad`, `soon` (within 4 h) → `text-warn`, `ok` → `text-ok`; absolute "MM/DD/YYYY h:mm AM ET" plus relative ("3h overdue", "in 5h", "in 2d", "delivered 3h late", "delivered on time", "clock paused") |
| County link (`LSTATE`) | Working `v`; Slow, Moved, Login required `r`; Not working `d`; No link on file, Never checked `n` |
| Lead (`LSTATUS`) | New `n`, Contacted `b`, Interested `r`, Not now `n`, Won `v`, Lost `d` |
| Attendance day (`DAY_STATUS`) | Rest day, Upcoming `n`; In `v`; Present `b`; Absent `d`; Missing punch `r` |
| QC marks (`markTone`) | `.ok` / `.warn` / `.bad` text per 1–5 mark |

### 1.11 Brand (`src/data/brand.ts`)

| Constant | Value |
| --- | --- |
| `COMPANY_NAME` | `Firstkey Title` |
| `LOGO_URL` | `/firstkey-logo.jpg` (sign-in, sign-out; dark theme puts it on a white rounded tile because it is a JPEG with a white ground, `mix-blend-mode: multiply` in light) |
| `LOGO_HEIGHT` | 56 |
| `COMPANY_GLYPH` | `◧` (sidebar logo tile: 26 px, `r-md`, brand → `#818cf8` gradient, brand glow) |

### 1.12 Old → new token mapping

The new set is the Titleflow design system (the client/vendor portal look), committed beside this pack in
`titleflow-design-system/`: `tokens.css` (light default, dark under `.dark` / `[data-theme="dark"]`),
`tokens.json` (W3C tokens), `components.css` (`tf-*` classes), `tailwind-shadcn-theme.css` (Tailwind v4
`@theme inline` map) and `index.html` (visual reference, open it in a browser). Its names follow shadcn/ui
(`--primary`, `--muted-foreground`, `--popover`…), which the app's primitives already use.

Contrast figures were computed from the hex values (WCAG 2.x ratios; `color-mix` tones resolved in OKLab). All
the text pairs below pass AA in both themes. "≈" marks a value that the new set computes with `color-mix`.

#### Colour

| Old token | Old light | Old dark | Role | New token | New light | New dark | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `--bg` | `#f6f7f9` | `#0b1120` | Page; text on brand in dark | `--background` | `#fafcfb` | `#0b1419` | Text on a brand fill becomes `--primary-foreground` (`#fff` / `#032220`, 5.2:1 / 6.5:1). That retires the `dark:text-bg` workaround in §5 |
| `--card` | `#fff` | `#131c2e` | Surfaces | `--card` | `#ffffff` | `#101c22` | Menus, popovers, select panels and dialogs move to `--popover` (`#fff` / `#14232a`), one step lighter in dark |
| `--ink` | `#0f172a` | `#e8edf6` | All text | `--foreground` | `#173240` | `#e2edf2` | 13.0:1 on background in light, 15.6:1 in dark. Same for `--card-foreground` and `--popover-foreground` |
| `--tint` | `#f8f9fc` | `#18223a` | Input fill, header row, hover | `--muted` | `#f2f7f6` | `#17262d` | Inputs lose the resting fill: they sit on `--card` with an `--input` border and `--shadow-xs`. Table header = muted at 60 %, row hover = muted at 40 %, dialog footer = muted (`tf-table`, `tf-dialog__footer`) |
| `--tint2` | `#f1f3f7` | `#1b2540` | Neutral chip, read-only, track | `--muted` | `#f2f7f6` | `#17262d` | Merges with `--tint`. Where two levels show together (a weekend cell in a muted grid, the current pay-run step), use `--secondary` (`#e5f3f0` / `#16302f`). The `Seg` track is muted + 6 % primary (`tf-segmented`), the skeleton is foreground at 7 % (`tf-skeleton`). The neutral chip becomes `tf-badge--outline` |
| `--hair` | `#e6e9ef` | `#25314a` | Borders | `--border` | `#e0eae8` | `#1f3039` | Cards draw their edge with `--hairline` (a 1 px ring, foreground at 8 % / 10 %), not a border |
| `--hair2` | `#d6dbe5` | `#34435f` | Hover border | `--input` | `#d6e3e0` | `#2a3d46` | Border of inputs, selects, checkboxes, outline toggles |
| `--rail` | `#e6e9ef` | `#243050` | Bar tracks | `--muted` | `#f2f7f6` | `#17262d` | Track of `tf-progress` and `tf-stack-bar`. Fainter than the old rail in light; bars always carry a label and figure |
| `--nav` | `#131a2b` | `#080d18` | Sidebar, toast, tooltip | `--sidebar` | `#103a38` | `#0a2627` | Sidebar only. Toast becomes a light `--popover` card with a tone icon (`tf-toast`, DM Sans). Tooltip becomes `--foreground` fill with `--background` text (`tf-tooltip`). That fixes observation 21 |
| `--nav2` | `#1b2438` | `#131c2e` | Sidebar tile | `--sidebar-accent` | `#205b58` | `#164a4a` | Tenant switcher tile. Hover is `rgb(255 255 255 / .08)` as on `tf-nav-item` |
| `--navon` | `#fff` | `#fff` | Sidebar text | `--sidebar-accent-foreground` | `#ffffff` | `#ffffff` | Active item text, 7.8:1 / 9.9:1 on the active fill |
| `--navtx` | alias | alias | Sidebar text (alias) | `--sidebar-foreground` | `#d2e8e4` | `#d7ebe9` | 9.7:1 / 12.9:1. A tinted near-white, not grey. Group labels use it at 70 % (5.4:1 / 6.5:1), see D2 |
| `--gr` / `--gr2` | alias | alias | Former grey text | alias of `--foreground` | | | Keep the alias. The new set also has `--muted-foreground` (`#546e71` / `#9aacb4`, 5.5:1 / 7.4:1 on card). Whether screens may use it is D2 |
| `--brand` | `#4f46e5` | `#818cf8` | Primary, focus, selection | `--primary` | `#117a76` | `#2fb3ac` | Hover `--primary-hover` (`#0f6e6a` / `#2aa29c`), pressed `--primary-active` (`#0e6763` / `#26938d`). Focus outline → `--ring` (`#1f8f87` / `#3cc0b9`, 3.9:1 / 7.8:1 on card). Links → `--secondary-foreground` (`#0f6a65` / `#93dcd6`, `tf-link`). Selected tab underline, checked box and switch → `--primary` |
| `--brand2` | `#6366f1` | `#a5b4fc` | Gradient stop, bars, chart | split | | | The primary button gradient goes (buttons are flat). Sidebar active marker → `--sidebar-primary` (`#5ccbc1` / `#6de0da`). `Bar` fill → `--primary`. `LineChart` stroke → `--chart-1` (`#2aa7a1` / `#3cc0b9`). Row-hover left rule → `--primary` |
| `--brandsoft` | `#eef0fe` | `#1e2544` | Brand fill, halo | `--accent` | `#e5f3f0` | `#16302f` | Highlighted menu, select and command item, and pressed pill (`--accent-foreground` text). Brand chip fill → `--tone-brand-soft` (≈`#edf4f3` / ≈`#14262c`). Avatar fill → `--tone-brand-fill` (`#d3ecea` / `#143c3a`). Focus halo → `--focus-ring-input`. Chat "me" bubble → `--secondary` |
| `--brandline` | `#d5d8fb` | `#3a4280` | Info banner border | `--tone-info-line` (new) | ≈`#2563eb` 25 % | ≈`#7aa2ff` 25 % | The info banner becomes `tf-alert--info` (blue). See "Line tokens" below |
| `--ok` | `#0f7b4f` | `#4ade80` | Success | `--success` | `#128052` | `#5cc78f` | Text on a soft fill → `--success-strong` (`#0f6b45` / `#7fd3a5`, 5.8:1 / 8.5:1). White on a solid fill 5.0:1 |
| `--oksoft` | `#e7f5ee` | `#12301f` | Success fill | `--tone-success-soft` | ≈`#ebf3ee` | ≈`#16292b` | Stronger fill: `--tone-success-fill` (`#d2ecdd` / `#163a29`) |
| `--oktint` | `#e7f5ee` | `#12301f` | Duplicate of oksoft | `--tone-success-soft` | | | Retire |
| `--okline` | `#bfe3d0` | `#1f5a3a` | Success border | `--tone-success-line` (new) | ≈`#128052` 20 % | ≈`#5cc78f` 20 % | |
| `--warn` | `#b45309` | `#fbbf24` | Warning | `--warning` | `#b45309` | `#f0a04b` | Light is unchanged. Text on a soft fill → `--warning-strong` (`#8f3f07` / `#f7bd78`, 6.4:1 / 8.9:1) |
| `--warnsoft` | `#fef3e2` | `#3a2a10` | Warning fill | `--tone-warning-soft` | ≈`#f9eee8` | ≈`#242828` | Stronger: `--tone-warning-fill` (`#fde6cf` / `#3d2a14`), which the `tf-count` badge uses |
| `--warntint` | `#fef3e2` | `#3a2a10` | Duplicate of warnsoft | `--tone-warning-soft` | | | Retire |
| `--bad` | `#be2a2a` | `#f87171` | Error / late | `--destructive` | `#c0271b` | `#ff7a68` | 5.9:1 / 6.8:1 on card. Text on a soft fill → `--destructive-strong` (`#a3221a` / `#ff9a8b`). Count badges (sidebar, unread, bell dot) → `tf-badge--danger tf-badge--solid` |
| `--badsoft` | `#fdecec` | `#3a1717` | Error fill | `--tone-danger-soft` | ≈`#fdefed` | ≈`#222428` | Stronger: `--tone-danger-fill` (`#f6d9d5` / `#41201c`) |
| `--badtint` | `#fdecec` | `#3a1717` | Duplicate of badsoft | `--tone-danger-soft` | | | Retire |
| `--badline` | `#f3cfcf` | `#6b2b2b` | Error border | `--tone-danger-line` (new) | ≈`#c0271b` 20 % | ≈`#ff7a68` 20 % | |
| `--flag` | `#fef9ee` | `#332711` | Assumption / holiday fill | `--alert-surface` | `#fff7ea` | `#2a1f10` | Assumption, holiday chip and panel, warn KPI (`tf-metric--alert`) |
| `--flagline` | `#f0d9ae` | `#7a5b23` | Assumption / warn border | `--alert-surface-border` | `#f0c58a` | `#6b4a1c` | |
| `--sh1` | see 1.5 | see 1.5 | Rest elevation | `--hairline` + `--shadow-xs` | see `tokens.css` | | Cards: hairline only (`tf-card`). Panels, KPI tiles, inputs, buttons: `--shadow-xs`. Selected tab or `Seg` item: `--shadow-sm` |
| `--sh2` | see 1.5 | see 1.5 | Raised elevation | `--shadow-lg` / `--shadow-xl` | see `tokens.css` | | Menus, popovers, select panels: `--shadow-lg` + 1 px ring. Dialogs, toasts, sheets: `--shadow-xl` |
| `--ring` | `0 0 0 3px brandsoft` | same | Focus halo | `--focus-ring-input` | ring at 20 % | ring at 20 % | Buttons and choice cards: `--focus-ring` (40 %). Invalid fields: `--focus-ring-danger`. Global `:focus-visible` = `--focus-outline` (3 px `--ring`, offset 2) |
| `--r-sm` | 5 px | — | Items, checkbox, skeleton | `--radius-md` | 9.6 px | — | Menu, select and command items, `Seg` items, skeleton. Checkbox → `--radius-xs` (4 px). Kbd → `--radius-sm` (7.2 px). Bar fills → `--radius-full` |
| `--r-md` | 9 px | — | Buttons, inputs, menus | `--radius-lg` | 12 px | — | Buttons, inputs, select trigger, pills, toggles, filter bar. Menus, popovers, toasts → `--radius-xl`. Tooltip → `--radius-md`. Extra-small button → `--radius-md` |
| `--r-lg` | 13 px | — | Card, table, KPI, banner, dialog | `--radius-xl` | 16.8 px | — | Cards, table frame, KPI, banner, accordion, empty state. Dialog → `--radius-2xl` (21.6 px) |
| `--r-full` | 99 px | — | Chips, avatars | `--radius-full` | 9999 px | — | Badges, avatars, switch, progress. The `tf-count` and nav badges are `--radius-md` squares, not pills |
| `--sans` | Geist | — | Everything | `--font-sans` / `--font-heading` | Manrope 500–800 | — | Toasts use `--font-secondary` (DM Sans 400–700). Vendor the files (D6) |
| `--mono` | Geist Mono | — | Compared figures | `--font-mono` | IBM Plex Mono 400/500 | — | `tabular-nums` stays on every compared figure (`tf-num`) |
| `--t-mini` | 11 | — | Initials, ticks, badges, kbd | `--text-xs` | 12 px | — | Sidebar group label → `--text-2xs` (10 px, 800, 0.17em caps). See D3 |
| `--t-eyebrow` | 12 | — | Eyebrows, table header | `--text-xs` | 12 px | — | Eyebrows 800 at 0.16em (`tf-eyebrow`). Table headers become sentence case 500 (`tf-table th`) |
| `--t-label` | 13 | — | Labels, hints, chips | `--text-13` | 13 px | — | Help and error text (`tf-help`, `tf-error`), breadcrumbs, small buttons. Field labels → `--text-sm` 500 (`tf-label`). Chips → `--text-xs` 500 (`tf-badge`) |
| `--t-small` | 13.5 | — | Pills, counts, secondary | `--text-13` | 13 px | — | Menu items and pager → `--text-sm` |
| `--t-body` | 14.5 | — | Body, inputs, buttons | `--text-sm` | 14 px | — | Inputs on phones → `--text-base` (16 px, stops iOS zoom) |
| `--t-lead` | 16 | — | Card title, palette input | `--text-base` | 16 px | — | Card title 600 (`tf-card__title`) |
| `--t-h3` | 18.5 | — | Dialog title | `--text-lg` | 18 px | — | Dialog and section titles 600–700 (`tf-dialog__title`, `tf-h2`) |
| `--t-h2` | 20.5 | — | Close ×, code boxes, lock title | `--text-xl` | 20 px | — | Also the page title on phones |
| `--t-h1` | 25 | — | Page title | `--text-page` | 22 px | — | 800 at −0.01em (`tf-page-title`). Hero title → `--text-2xl` (24 px) |
| `--t-display` | 28 | — | KPI value, welcome | `--text-3xl` | 30 px | — | KPI value 800 tabular (`tf-metric__value`). Sign-in welcome → `--text-display` (33 px, −0.04em) |
| `--si-*` (21) | see 1.1 | see 1.1 | Sign-in sub-theme | folded into core | | | `--si-teal` → `--primary`, `--si-on-teal` → `--primary-foreground`, `--si-navy` → `--foreground`, `--si-ring` → `--focus-ring`, `--si-line` → `--border`, `--si-tile` → `--tone-brand-fill`, `--si-sky1/2` → `--muted` / `--background`, `--si-slant-a/b` → `--hero-gradient`. The nine street-scene colours become illustration-only `--art-*` tokens or go with the illustration (D4) |
| Status colours (14) | see 1.10 | same | Data, company-editable | unchanged data + dark-safe text tones | see 1.15 | see 1.15 | Dots keep the company's hex. Text or fills use the derived tones in 1.15 |

Weights: 550 (toast) → 400 body + 600 title in DM Sans; 650 (dialog title, wordmark, code boxes) → 600;
page title 600 → 800; eyebrows 700 → 800. Letter-spacing: `--tracking-display` −0.04em,
`--tracking-tight` −0.01em (every `h1–h3`), `--tracking-eyebrow` 0.16em, `--tracking-label` 0.17em.

Disabled: `opacity .45` → `--disabled-opacity` (0.5).

#### Line tokens to add (the new set inlines them)

`components.css` writes tone borders inline as `color-mix(in oklab, var(--x) 20–25 %, transparent)`.
Invariant 2 wants them as tokens, so add these to `tokens.css` once:

| New token | Value | Replaces |
| --- | --- | --- |
| `--tone-brand-line` | `color-mix(in oklab, var(--primary) 30%, transparent)` | selected KPI/pchip border, checked choice card |
| `--tone-success-line` | `color-mix(in oklab, var(--success) 20%, transparent)` | `--okline` |
| `--tone-warning-line` | `color-mix(in oklab, var(--warning) 25%, transparent)` | warn banner border (today `--flagline`) |
| `--tone-info-line` | `color-mix(in oklab, var(--info) 20%, transparent)` | `--brandline` |
| `--tone-danger-line` | `color-mix(in oklab, var(--destructive) 20%, transparent)` | `--badline` |

#### New tokens with no old counterpart

| Family | Tokens | Use in Title CRM |
| --- | --- | --- |
| Secondary | `--secondary` `#e5f3f0` / `#16302f`, `--secondary-foreground` `#0f6a65` / `#93dcd6` | Secondary button, brand chip (`b`), links, chat "me" bubble |
| Info | `--info` `#2563eb` / `#7aa2ff`, `-strong`, `-foreground`, `--tone-info-soft/-fill` | The old `b` banner ("how this works") becomes blue info, so brand teal stays for actions |
| Hero | `--hero-gradient`, `--hero-gradient-calm`, `--hero-foreground` | A banner card for the one thing that needs you now ("A new order needs an answer in 1h 11m." / "Nothing needs you right now."). Fits My work's "Needs you" and the dashboard head |
| Charts | `--chart-1…5` (teal, blue, amber, violet, rose; brighter in dark) | `LineChart` series and the CSS bars that take colours inline today (observation 19) |
| Overlay | `--overlay` `rgb(15 39 51 / .32)` / `rgb(0 0 0 / .62)` | Dialog and drawer scrims, replacing the literals in observation 12 |
| Selection, scrollbar | `--selection`, `--scrollbar-thumb(-hover)` | `::selection` (today a literal indigo) |
| Spacing | `--space-0 … --space-16` (4 px grid, half steps to 3.5) | Same 4 px base as Tailwind `--spacing`. The legacy odd paddings in §1.3 snap to it |
| Control sizes | `--control-h-xs/sm/-/lg` 24/32/36/40, `--touch-target` 44, `--icon-xs…lg` 12–19, `--control-w-xs…2xl` 112–320 | Buttons and inputs get fixed heights. 44 px on `pointer: coarse` covers the queue-action rule |
| Layout | `--sidebar-width` 256, `--topbar-height` 79 (65 narrow), `--content-max-width` 1510, `--page-gutter` 46 (16 narrow) | Replaces 232 / 56 / 1360 / 26 (see D7) |
| Motion | `--ease-out` `cubic-bezier(.2,.7,.2,1)`, durations 100/160/200/240/260 ms, `--stagger-step` 40 ms; keyframes fade, rise, pop, modal, toast, slide-down | Same easing family and 40 ms stagger as the page entrance today |
| Layers | `--z-sticky` 10, `--z-sidebar` 30, `--z-overlay/modal/popover` 50, `--z-toast` 100 | Keep today's order from §1.8 (drawer 60, tooltip 70, skip link 80, menus 100). The new set puts dialog and popover on the same layer, and the BottomNav (50) would tie with them |

### 1.13 Component mapping (old wrapper → `tf-*` class)

The wrappers keep their APIs (`web/CLAUDE.md`). Only their insides change.

| Old | New | Notes |
| --- | --- | --- |
| `Btn` primary / ghost / danger | `tf-btn` / `tf-btn--outline` / `tf-btn--destructive` | Also available: `--secondary`, `--ghost`, `--destructive-solid` (confirm dialogs), `--link`, `--on-hero`, `--ghost-inverse` (dark surfaces). `small` → `--sm` (32 px); default 36 px; `--lg` 40 px. Busy: `aria-busy` + `tf-spinner` (D8) |
| `IconButton` | `tf-btn tf-btn--ghost tf-btn--icon` | Square at the control height, 44 px on touch |
| `LinkButton`, `MailLink`, `WebLink` | `tf-btn--link` / `tf-link` | Coloured `--secondary-foreground` (observation 8) |
| `Pill` (`on`, `urgent`) | `tf-toggle tf-toggle--outline` with `aria-pressed` | Urgent pressed: danger soft fill + `--destructive` text |
| `Chip` n / b / v / r / d | `tf-badge--outline` / `--secondary` / `--success` / `--warning` / `--danger`, with `tf-badge__dot` | `plain` = no dot. Sidebar and tab counts → `tf-badge--sm` or `tf-count` |
| `Due` late / soon / ok | `--destructive` / `--warning` / `--success` text, mono figure | No `tf-*` counterpart. Build from the badge tones and keep the relative sentence |
| `Input`, `Textarea`, `Select` trigger | `tf-input`, `tf-textarea`, `tf-select` (`--sm`) | Invalid via `aria-invalid` (border and danger halo). Read-only keeps a dashed `--input` border on `--muted` |
| `Field`, `FormAlert`, `Fields` | `tf-field` (`tf-label`, `tf-label__req`, `tf-help`, `tf-error`), `tf-alert--danger`, `tf-form-grid` | Grid min 14 rem (224 px) against 230 px today |
| `Checkbox`, `Radio`, `Switch` | `tf-check`, `tf-radio`, `tf-switch` | Styled radio closes observation 17. Keep the 24 px hit area around the 16 px box |
| `Seg` | `tf-tabs` + `tf-tab` (default segmented) | `tf-segmented` when each option carries a count (`<b data-tone>`) |
| `Tabs` (underline) | `tf-underline-tabs` | `tf-pill-tabs` for a page-level section bar with icons |
| `Card`, `CardHead`, `CardBody`, `Label` | `tf-card`, `__header` + `__title` + `__action`, `__content`, `tf-eyebrow` | `__description` for the sub-line, `__footer` for actions on muted |
| `Kpis` / `Kpi` (alert, warn, selected) | `tf-metric` (`--alert`) with `__label`, `__icon`, `__value`, `__hint` | Selected: `--tone-brand-line` border + inset ring. Values stay mono-figured and scale rather than wrap |
| `Banner` b / v / r / d | `tf-alert--info` / `--success` / `--warning` / `--danger` | `kind="n"` → plain `tf-alert` (closes observation 4) |
| `Assumption` | none | Keep the striped note: `--alert-surface` stripes, dashed `--alert-surface-border`, heading in `--warning-strong` |
| `Empty`, `LoadFailed` | `tf-empty` (`__icon`, `__title`, `__text`) | Dashed frame, icon tile |
| `DataTable`, `Pager`, `MatrixTable` | `tf-table-wrap` + `tf-table` (`tf-cell-num`, `tf-cell-sub`), `tf-pager` | Phone reflow to labelled cards, sticky header, pinned matrix column and compact density have no `tf-*` counterpart. Keep today's behaviour on the new tokens |
| `KeyValues`, `DetailRow` | `tf-kv` | Terms in 12 px semibold caps |
| `Rows` / `Row` | `tf-list` + `tf-item` (`__media`, `__content`, `__title`, `__description`) | |
| `Bar`, `.split` | `tf-progress` (`--value`), `tf-stack-bar` | Budget bar: a `tf-progress--lg` track behind a `tf-progress` bar |
| `Skeleton*` | `tf-skeleton` | Pulse instead of shimmer; static under reduced motion |
| `Avatar` (self, unassigned) | `tf-avatar` (`--brand`, `--sm`, `--lg`), `tf-avatar-group` | Self ring: 2 px `--destructive`. Unassigned keeps the dashed ring |
| Modal (`openModal`) | `tf-overlay` + `tf-dialog` (`__title`, `__description`, `__close`, `__footer`) | 32 rem (512 px) wide against 520 px; footer on muted, stacks on phones |
| Navigation drawer (`Sheet`) | `tf-sheet` | The new sheet opens on the right. The navigation drawer stays on the left (D9) |
| `RowActions`, dropdown menu | `tf-menu` (`__label`, `__item`, `--danger`, `__shortcut`, `__sep`) | The refusal sentence under a disabled item stays |
| Popover, DatePicker, Combobox | `tf-popover`, `tf-menu__item` for options | Calendar and command list have no `tf-*` counterpart; style them with the tokens |
| `Tip` | `tf-tooltip` | Dark tooltip in light, light tooltip in dark |
| Toast | `tf-toast` (`--success`, `--warning`, `--info`, `--danger`, `__actions`) | Light card with an icon, DM Sans. Keeps bottom-centre placement above the BottomNav |
| Sidebar, links, badges | `tf-sidebar` (`__brand`, `__logo`, `__group`, `__cta`), `tf-nav-item` (`aria-current="page"`, `__badge`) | Past-due badge → `__badge` with danger tone (the new set only has `data-tone="warning"`; add `danger`) |
| Top bar, crumb | `tf-topbar`, `tf-breadcrumb` | Keep the dual-zone clock, Ctrl K (`tf-kbd`), bell, who-chip |
| Pay-run steps, sign-in steps | `tf-steps` + `tf-step` (`data-state` `done` or `current`) | |
| `SaveState` with unsaved changes | `tf-savebar` | Sticky dark bar. Its `#102d3e` fill is a literal: make it a token |
| Disclosure (none today) | `tf-accordion` | Available for long settings pages |

Missing from the new set and still needed: `Due`, `Assumption`, `RangeBar`, the leave calendar, the chat thread,
`MatrixTable` pinned column, DataTable phone reflow, `BottomNav`, the command palette, sign-in code boxes and the
password meter, the lock screen, the impersonation banner (use `tf-alert--warning`).

### 1.14 Status colours on the new palette

The 14 status colours stay company data (Company › Workflow). Pages paint them as dots next to the name, and a
dot needs no contrast because the name carries the meaning. If a redesign uses a status colour as **text** or as
the edge of a fill, use the derived tone, which keeps the hue and reaches 4.5:1 on `--muted` (the lowest-contrast
surface) in that theme. The light tone is the hex darkened in OKLab and the dark tone lightened. The fill for a
status pill is `color-mix(in oklab, var(--card), <status> 10%)` with `--foreground` text.

| Key | Name | Company hex | Hex on card, light / dark | Text tone, light | Text tone, dark |
| --- | --- | --- | --- | --- | --- |
| `search` | Search | `#3B82F6` | 3.7 / 4.7 | `#256CDE` | `#4087FC` |
| `wip` | WIP | `#6366F1` | 4.5 / 3.9 | `#5D5FE9` | `#757CFF` |
| `sq` | Search QC | `#8B5CF6` | 4.2 / 4.1 | `#8151EA` | `#9C6FFF` |
| `typing` | Typing | `#A855F7` | 4.0 / 4.4 | `#9943E6` | `#B462FF` |
| `tqc` | Typing QC | `#C026D3` | 4.7 / 3.7 | `#BD22D0` | `#DA47ED` |
| `rts` | RTS | `#06B6D4` | 2.4 / 7.1 | `#007B98` | `#06B6D4` |
| `upload` | Upload | `#10B981` | 2.5 / 6.8 | `#00824F` | `#10B981` |
| `sent` | Sent | `#0F7B4F` | 5.3 / 3.3 | `#0F7B4F` | `#3C9B6D` |
| `hold` | Hold | `#F97316` | 2.8 / 6.2 | `#C84500` | `#F97316` |
| `docreq` | Doc Req | `#EAB308` | 1.9 / 9.0 | `#9A6600` | `#EAB308` |
| `fee` | Fee Approval | `#F59E0B` | 2.2 / 8.1 | `#AD5B00` | `#F59E0B` |
| `eff` | Eff Date | `#EC4899` | 3.5 / 4.9 | `#CF2981` | `#EE4A9B` |
| `clar` | Clarification | `#14B8A6` | 2.5 / 7.0 | `#007F6F` | `#14B8A6` |
| `canc` | Canceled | `#94A3B8` | 2.6 / 6.8 | `#647286` | `#94A3B8` |

Because a company can pick any colour, compute the tones in code (`statusColour()` adjusting OKLab lightness until
the pair passes) rather than storing them. Two clashes with the new palette: Clarification (`#14B8A6`) and RTS
(`#06B6D4`) sit close to the brand teal, and Sent (`#0F7B4F`) is nearly `--success`. Moving the seeded defaults
away from teal is a cheap fix. A company's own choices stay theirs.

### 1.15 What the new set changes in the binding rules (decisions)

**2 Nov 2026:** the owner replaced teal with navy (`#1f4e8c`, dark `#86aceb`). The navy set and the decided elements (N1–N8) are in `design-system/`; its `index.html` is the element sheet awaiting approval. The teal `titleflow-design-system/` stays as the source sample.

**Decided by the owner, 30 Oct 2026:** D2 keeps today's rule (no grey text; `--muted-foreground`
aliases `--foreground`). Every other row takes the recommendation below: D3 = the new scale with
nothing under 12 px and a 24 px page title; D7 = 256 px sidebar, 1510 px content, 64 px top bar.
The prototype in `prototype/` is built to these answers.

| # | Topic | What the new set does | Today's rule | Recommendation |
| --- | --- | --- | --- | --- |
| D1 | Brand | Teal `#117a76` replaces indigo `#4f46e5` everywhere | Indigo, plus literal indigo glows (observation 11) | Adopt. Drop the glows; buttons use `--shadow-xs` |
| D2 | Secondary text | Descriptions, help, captions, table headers, sidebar group labels and the pager use `--muted-foreground` or 70 % sidebar text (all ≥5.4:1) | Invariant 5: no grey text; `--gr` = ink | **Owner decides.** Until then, keep the alias (`--muted-foreground` → `--foreground` in the app) and let hierarchy come from size and weight |
| D3 | Type sizes | Body 14 (was 14.5), page title 22 (was 25), chips 12 (was 13), sidebar labels 10 | Every step was raised on purpose for the production seat (rule 1 in `00-index.md`) | **Owner decides.** Option: take the new scale but floor text at 12 px and keep the page title at 24 px (`--text-2xl`) |
| D4 | Sign-in, sign-out, lock | One palette for the whole app | Separate teal sub-theme with 21 `--si-*` tokens (observation 13) | Fold into the core. The new brand is already teal |
| D5 | Radius and shadow scales | Seven radius steps (xs 4, sm 7.2, md 9.6, lg 12, xl 16.8, 2xl 21.6, full) and five shadows plus `--hairline` | `hygiene.test.ts` allows exactly four radii and three shadows | Rewrite the hygiene lists to the new steps in the same change that lands the tokens |
| D6 | Fonts | Loads Manrope, DM Sans and IBM Plex Mono from Google Fonts | CSP allows fonts from the app's own origin only; Geist is vendored with metric fallbacks | Vendor all three (OFL) as variable `woff2` under `src/styles/fonts/` and recompute the fallback overrides. The README's `<link>` will not load in this app |
| D7 | Layout | Sidebar 256, top bar 79, content 1510, gutter 46 | 232 / 56 / 1360 / 26 | Adopt the sidebar width and content width. Top bar 79 px costs 23 px of queue height on every screen, so consider 64 px for staff |
| D8 | Busy buttons | `aria-busy` + `tf-spinner` | No spinners in the app (only sign-in submit); busy = disabled + relabel | Adopt the spinner on buttons only. It closes observation 7 |
| D9 | Sheets | Right-hand sheet | Left navigation drawer only; no detail drawers (observation 16) | Keep the left navigation drawer; a right sheet becomes available for detail views |
| D10 | Toast and tooltip | Light card toast with tone icon; tooltip in `--foreground` | Both on `--nav` (observation 21) | Adopt. Refusals still never go to a toast inside a form |
| D11 | Dark selector | `.dark` or `[data-theme="dark"]` on any ancestor | `body.dark` | `.dark {}` already matches `body.dark`. Keep `body.dark` and point the Tailwind `dark` variant at `.dark` |

Two contrast notes. Input borders (`--input` on `--card`) are 1.3:1, as the old `--hair` was, which is under the
3:1 that WCAG 1.4.11 asks for a control's boundary. The `--shadow-xs` under every input helps, but axe does not
check it. A darker `--input` would pass: about `#7a9490` in light (3.2:1 on card, 3.1:1 on background) and `#56707a` in
dark (3.3:1 on card). Focus (`--ring`) is 3.9:1 in light and 7.8:1
in dark, so it passes.

---

## 2. Component inventory

All wrappers live in `web/src/shared/ui/`. Primitives (`web/src/shared/ui/primitives/`, shadcn "new-york" style,
Radix + Tailwind, `components.json` alias `@/shared/ui/primitives`) are never imported by a screen.

### 2.1 Primitives

| Primitive | Built on | Look | States | Used by |
| --- | --- | --- | --- | --- |
| `button.tsx` (`Button`, `buttonVariants`) | `<button>`, cva | Variants below; `small` = `px-3 py-1.5 text-small` | hover lift −1 px, active reset, `disabled` → opacity .45 + `not-allowed`, `aria-pressed` for pills | `Btn`, `Press`, `IconButton`, `LinkButton`, `Pill`, `Parent`, `MailButton` |
| `badge.tsx` (`Badge`) | `<span>`, cva | Chip variants `n b v r d` (dot via `::before`, `rounded-full px-2 py-1 text-label 600`); due variants `late soon ok` (mono `text-small` 600, column) ; `plain` hides the dot | wraps below 561 px | `Chip`, `Due` |
| `card.tsx` | `<div>` | `rounded-lg border-hair bg-card shadow-sh1`; header `px-5 py-4 border-b`; title `text-lead 600`; content `p-5`; description = uppercase eyebrow 700 `0.09em` | — | `Card`, `CardHead`, `CardBody`, `Label` |
| `input.tsx` (`Input`, `control`) | `<input>` | `rounded-md border-hair bg-tint px-3 py-2 text-body` | focus `border-brand bg-card shadow-ring`; `readonly` dashed border + `tint2` | `Input`, DatePicker, `Textarea`, select trigger |
| `textarea.tsx` | `<textarea>` | `control` + `min-h-[74px] resize-y` | as input | `Textarea` |
| `select.tsx` | Radix Select | trigger = `control` + chevron; panel `panelLook` (`z-100 rounded-md border-hair bg-card text-body shadow-sh2`), items `rounded-sm px-2.5 py-1.5` | highlighted `bg-brandsoft`, checked 600, scroll arrows | `Select`; `Chevron`, `triggerLook`, `panelLook`, `itemLook` reused by Combobox/Popover/Command |
| `checkbox.tsx` | Radix Checkbox | 24 px hit (`size-6`, `-m-1`) with a 3 px transparent border → 18 px visible box, `rounded-sm`, inset ring `ink 60% / card` | hover ring `ink`; checked `bg-brand` + tick in `bg` colour; disabled .45 | `Checkbox` |
| `switch.tsx` | Radix Switch | `h-5 w-9 rounded-full border-ink bg-card`, thumb `size-3.5 bg-ink` | checked `bg-brand border-brand`, thumb `bg-card` +16 px | `Switch` |
| `radio-group.tsx` | Radix RadioGroup | Segmented: track `rounded-md bg-tint2 p-1 gap-0.5`; item `rounded-sm px-3 py-1.5 text-small 500` | checked `bg-card 600 shadow-sh1` | `Seg` |
| `tabs.tsx` | Radix Tabs | List `mb-5 flex-wrap gap-1 border-b hair`; trigger `px-3.5 py-2 text-body 500`, 2 px bottom border, `-mb-px` | `aria-selected` → `border-b-brand text-brand 600` | `Tabs` |
| `dialog.tsx` | Radix Dialog | Overlay `z-60 rgba(15,23,42,.5) backdrop-blur 3px p-5`, content `max-w-[520px] max-h-[88vh] rounded-lg bg-card shadow-sh2`; title `text-h3 650` | open/close fade + zoom 95 | AppShell `Modal`, `Palette` |
| `sheet.tsx` | Radix Dialog | Left drawer `z-60`, scrim `z-55 rgba(15,23,42,.42)`, sr-only title | slide 220 ms | AppShell navigation drawer |
| `popover.tsx` | Radix Popover | `panelLook`, `min-w = trigger width`, align start, offset 4; Escape stops propagation (so a popover inside a dialog closes alone) | | DatePicker, Combobox |
| `dropdown-menu.tsx` | Radix DropdownMenu | `z-100 min-w-[190px] rounded-md border-hair bg-card p-1 text-small shadow-sh2`, align end; label = mini uppercase 600; separator `h-px bg-hair`; items `rounded-sm py-1.5 pl-7 pr-2.5` with tick/dot indicator | highlighted `bg-brandsoft`, disabled .45 | `RowActions`, `TableBar` View menu |
| `command.tsx` | cmdk | input `border-b px-3 py-2 text-body`; list `max-h-[300px]`; group heading mono eyebrow uppercase 0.09em | `data-[selected]` `bg-brandsoft` | `Combobox`, `Palette` |
| `calendar.tsx` | react-day-picker | 36 px cells `rounded-md tabular-nums`, caption 600, weekday `text-label 500` | hover `tint`; today inset ring brand; selected `bg-brand text-white` (dark `text-bg`); disabled struck through .40 | `DatePicker` |
| `tooltip.tsx` | Radix Tooltip | `z-70 max-w-[280px] rounded-md bg-nav px-2.5 py-1.5 text-label 500 text-white shadow-sh2`, dark adds `border-hair`; delay 300 ms; hidden in print | fade/zoom | `Tip` |
| `sonner.tsx` (`Toaster`) | sonner | Unstyled toast: `rounded-md bg-nav px-4.5 py-3 text-body 550 text-white shadow-sh2`, dark `border-hair` | bottom-center, offset 26 px (or 78 px + safe area above BottomNav), 2600 ms, one visible | AppShell |
| `skeleton.tsx` | `<span>` | shimmer gradient, `animate-skel` | reduced motion → flat `tint2` | `Skeleton*` |
| `chart.tsx` | Recharts `ResponsiveContainer` | `text-mini`, x-axis ticks mono, all text `fill-ink`; tooltip card `rounded-md border-hair bg-card text-mini shadow-sh1`, series swatch 10 px, value mono | | `LineChart` |

#### Button variants (`buttonVariants`)

| Variant | Rest | Hover | Pressed / selected | Disabled |
| --- | --- | --- | --- | --- |
| `primary` | gradient `135deg brand → brand2`, white text (dark: `bg`), brand glow shadow (exception) | brightness 1.06, larger glow, −1 px | — | .45, no lift, no filter |
| `ghost` | `bg-card`, ink, `inset-ring hair` | `bg-tint`, `inset-ring hair2`, `shadow-sh1`, −1 px | — | .45 |
| `danger` | `bg-card`, `text-bad`, `inset-ring badline` | `bg-badsoft` | — | .45 |
| `pill` | transparent, ink, `px-3 py-1.5 text-small 500` | `bg-bg` | `aria-pressed` → `bg-brandsoft text-brand 600` | .45 |
| `urgent` | pill in `text-bad` | `bg-bg` | `bg-badsoft text-bad` | .45 |
| `link` | `inline-flex min-h-6 min-w-6` (24 px target), inherits colour | — | — | — |
| `eyebrow` | mono `text-eyebrow` 600 uppercase `0.09em`, `pb-1` | `text-brand` | — | hidden in print |
| `small` (modifier) | `px-3 py-1.5 text-small` | | | |

Base: `rounded-md px-4 py-2 text-body 600 gap-2 whitespace-nowrap`.

### 2.2 Actions

| Component | Purpose | Variants / visual props | States | Accessibility | Usage |
| --- | --- | --- | --- | --- | --- |
| `Btn` (`Button.tsx`) | Every labelled action | `variant` primary (default) / ghost / danger; `small`; `submit` | hover, active, disabled. **No loading variant**: busy is `disabled` plus, in places, a changed label ("Ending…") | Native button; `type` fixed by `submit` | 174 files — the most used component |
| `Press` | A button that is not a design button (rows, tiles, bottom-nav "More") | unstyled unless `className`; `label` sets `aria-label` | as button | `Spoken` type forces either text children or a `label` | 25 |
| `IconButton` | Glyph-only button (×, ⋯) | any `buttonVariants` variant; caller sizes it (dialog close `size-[30px] text-h2`) | as button | `label` required → `aria-label` and a `Tip` tooltip | 6 (+ dialog close, RowActions) |
| `LinkButton` | Text-styled button (inline actions, "View" menu trigger) | `link` variant, 24×24 min | — | `Spoken` | 7 |
| `Pill` | Filter/toggle chip in filter bars and range bars | `on` (pressed), `urgent`, `count` (mono `text-label`) | hover `bg`, pressed `brandsoft`, urgent pressed `badsoft`, disabled | `aria-pressed` | 19 |
| `Parent` | "← Back to parent" above a page title | eyebrow variant | hover brand | Navigates; text is the parent's name | via `PageHead parent` |
| `Anchor` | Plain link (`href`) | inherits | — | — | 3 (+ BottomNav) |
| `MailLink` | `mailto:` address in brand colour (`.br`) | — | — | — | 3 |
| `MailButton` | `mailto:` styled as primary button | primary | — | — | 1 |
| `WebLink` | External link | appends `↗` (aria-hidden) | — | sr-only "(opens in a new tab)"; `rel=noopener noreferrer`; non-web schemes render as text | 3 |
| `RowActions` | `⋯` menu for a row with two or more actions (never on a queue) | ghost small `IconButton`; `danger` item in `text-bad` | refused item stays in the menu at .45 with its refusal sentence (`text-label`, max 260 px) under it | Trigger `aria-label="Actions for {name}"`; refused items `aria-disabled` + `aria-describedby` the sentence; action runs after focus returns (`onCloseAutoFocus`) | 6 |
| `DecideButtons` | Approve / Refuse on approval lists | small primary Approve, small ghost Refuse | disabled while `busy`; when `can` is false, shows the reason text instead (`whyNot`: "Yours, so someone else decides" / "Another department’s lead or an admin decides") | Refuse opens a dialog "Refuse this {noun}?" with an optional reason textarea ("Reason (optional, the person sees it)"), error in a `role=alert` danger banner; success toasts "{noun} approved/refused" | 3 (attendance and leave approvals) |

### 2.3 Form controls

All controls take either `label` (accessible name, no visible label) or `field` (named by the enclosing `Field`);
the `Named` type makes one of the two mandatory. Inside `Field name=…` they bind to react-hook-form.

| Component | Purpose | Visual props | States | Accessibility | Usage |
| --- | --- | --- | --- | --- | --- |
| `Field` (`Form.tsx`) | Label + control + hint + error | `wide` (span full row), `layout` field / bare / wrap, `as` control / group / text | error message `text-bad` below (`.hint.text-bad`) | Writes the only `<label>`; wires `htmlFor`, `aria-describedby` (hint + error), `aria-invalid`; `group` uses `aria-labelledby` | 86 |
| `Fields` | Responsive form grid `.frm` (auto-fit 230 px, gap 15; 1-up ≤560) | — | — | — | 63 |
| `Form` | `<form noValidate>` over react-hook-form + zod/mini | — | validates on blur then on change; dirty form blocks leaving (`useUnsavedGuard`, "Leave without saving?") unless `guard={false}`; on failed submit scrolls the first invalid field into view | — | 41 |
| `FormAlert` | A writer's refusal inside the form | danger `Banner` with `⚑` | — | `role=alert`, focused when a new fault arrives | 40 |
| `SaveState` | "Unsaved changes" / "Saved · 5:30 PM ET" | `zone` ET or IST | — | `role=status` (polite) | 4 |
| `FormActions` | Right-aligned action row, gap 9, top 18 | — | prevents mousedown focus steal | — | 48 |
| `ReadOnly` | Value shown where a control would be (`.ro`: `tint2`, hair border, `r-md`) | — | — | — | 6 |
| `Input` (`Controls.tsx`) | Text, email, password, search, number, tel, color, range, date, time | `mono`, `bare` (unstyled `<input>`) | focus ring, disabled, readonly (dashed), invalid via Field | named by `label`/`field` | 76 |
| `Textarea` | Multi-line | min 74 px, vertical resize | as input | as input | 28 |
| `Select` | Fixed list (Radix) | `mono`; takes `[value, label][]` | open panel, highlighted, checked 600, disabled | Radix listbox; trigger width fixed to the longest option (all labels stacked, inactive invisible) | 58 |
| `Combobox` | Searchable pick of a client, county or person | same props as `Select`, `placeholder`, `mono` | open, filtering, empty ("Nothing matches “x”."), selected | `role=combobox`, `aria-expanded`; opens on ↑/↓ or on typing a character (seeded into the filter); `aria-activedescendant` kept on the filter input; popover modal | 13 |
| `DatePicker` | Date typed in the company's format or picked | `zone` ET / IST printed beside it (required), `bar` (filter-bar sizing), `min`/`max`, `placeholder` = format | invalid text → `aria-invalid`; disabled; calendar today ring, selected, out-of-range struck | Calendar button `aria-label="Open calendar for {label}"`; zone text is in `aria-describedby`; popover `aria-label="Choose a date, {zone}"`, focus goes to the selected/today day | 12 |
| `Checkbox` | Tick | — | checked, hover, disabled | 18 px box in a 24 px hit area | 21 |
| `Radio` | Native radio (unstyled) | — | — | via `Field layout="wrap"` | 2 |
| `Switch` | On/off | — | checked | Radix switch | 2 (single-key shortcuts, notifications) |
| `Seg` | Segmented choice (period, theme, view) | — | checked item raised | Radix radio group, named | 10 |

### 2.4 Surfaces and layout

| Component | Purpose | Visual props | States | Accessibility | Usage |
| --- | --- | --- | --- | --- | --- |
| `Card` | Framed surface | `padded` (p-5), `top`/`bottom`/`margin`, `id` | — | — | 138 |
| `CardHead` | Card header row with title and right-hand actions (`.ch`, `.r`) | string title → `h2 text-lead` | — | heading level 2 | 32 |
| `CardBody` | `p-5` body | — | — | — | 4 (most cards use `padded`) |
| `Label` | Eyebrow label inside a card (`CardDescription`) | — | — | plain div, not a heading | 67 |
| `PageHead` | Page title block (`.hd`) | `title`, `sub`, `actions`, `parent` back link | stacks ≤560 | `h1.pg`; sets the document title part | 58 |
| `SectionHead` | Uppercase section heading between blocks (`h2.sec`, 12 px 700 0.1em) | `id` for jump links | — | `h2` | 38 |
| `SecHead` | Explanatory sub-line + actions at the top of a tab (max 70ch, `text-small`) | — | — | — | 7 |
| `EmbedHead` | Title + sub for an embedded panel (`h2` at `--t-h3`) | — | — | `h2` | 2 |
| `Note` | Paragraph of supporting text | `size` (mini…lead, default small), `plain`, spacing | — | `<p>` | 172 |
| `Inline` | Flex row with numeric gap | `gap`, `align`, `justify`, `wrap` | — | — | 61 |
| `Rows` / `Row` | Stacked list with hairline gaps (`.rows`/`.rw`: 22 px icon, text, right slot) | `bare`, `onClick` makes the row a button; `.rw.tagged` for a chip in the first slot | hover none (button default) | button rows are real buttons | 64 / 22 |
| `KeyValues` | `<dl>` two-column term/value grid (`.kv`) | — | values wrap anywhere | semantic `dl` | 9 |
| `DetailRow` / `DetailList` | Label left, bold value right, hairline between | `last`, `gap`, `padding`, `center`, `labelClass` | — | — | 14 / 1 |
| `Timeline` | History list (`.tl`): time column (mono, `text-label`), dot on a vertical rule, who (600) and what | `current` entry → brand dot | single column ≤640 | — | 1 (order history) |
| `ShowAll` | "Showing the first N of M … Show all M" under a capped card list | ghost small button | — | — | 1 (My work Finished today, Quality defects) |

### 2.5 Status and feedback

| Component | Purpose | Visual props | States | Accessibility | Usage |
| --- | --- | --- | --- | --- | --- |
| `Chip` | Status pill with a dot | `kind` n / b / v / r / d, `plain` (no dot) | wraps in cells (`cellChips`) and ≤560 | text only; colour never the only signal (label always present) | 70 |
| `Due` | Due date+time with zone and a relative line | from `dueMeta`: late / soon / ok | — | the relative sentence carries the meaning ("past due", "3h overdue") | 5 |
| `Avatar` | Initials circle (`.ava` 25 px, `brandsoft`/`brand`, 1.5 px card ring + hair halo) | `self` (bad ring: someone rating their own work), no name → dashed "·" "Unassigned" | clickable → button with hover brightness + `brandsoft` halo | unnamed gets `role=img aria-label`; `title` tooltip | 23 |
| `Banner` | Explanation, warning, refusal or confirmation (`.bnr`) | `kind` b (info) / v (ok) / r (warn) / d (danger) / n (no style defined, see §6), `icon` glyph, `title`, `actions` (right), spacing | wraps ≤560 | no role by default; callers wrap it in `role=alert` for refusals | 97 |
| `Assumption` | "What this screen takes for granted" note (`.asm`, ✎, diagonal flag stripes, dashed border) | `title` (block heading) + body | dark heading uses `--warn` | — | 11 |
| `Empty` | Empty or failed state (`.empty`, 26→28 px icon at .4 opacity, centred, padding 46) | `icon` (default ☰; ⊘ no access / not found, ⚠ load failed), `action` | — | — | 22 (+ every DataTable) |
| `LoadFailed` | "{What} could not be loaded — {reason}" card with Try again | — | — | — | 3 |
| `ErrorBoundary` | Catches a render error, shows `LoadFailed` with retry, logs it | — | — | — | 8 |
| `NotFoundRecord` | "That {thing} is not here" page with back button | — | — | — | 6 |
| `RequireCap` | Access-refused page naming the capability | — | — | — | 18 |
| `ServerScreen` | Server/seed/loading/refused switch for migrated groups | loading note "Loading {title} from the server." or refusal card | — | — | 18 |
| `Tip` | Tooltip on `IconButton` label, clickable `Kpi` `hint`, `Bar` `title` | — | opens on hover and on **keyboard** focus only (not on mouse focus) | Radix tooltip | 1 direct (+ IconButton, Kpi, BarRow) |
| Toast (`useUi().toast`) | One-line confirmation | — | 2.6 s, one at a time | sonner live region | via `useUi` everywhere |
| `SaveState` | see forms | | | | |

### 2.6 Data display

| Component | Purpose | Visual props | States | Accessibility | Usage |
| --- | --- | --- | --- | --- | --- |
| `DataTable` | Every list table (TanStack Table on a CSS grid) | `cols` (`l` label, `w` min px, `f` fr, `sort`, `hide`), cells (`v`, `mono`, `s` secondary line, `bad`, `chip`, `raw`, `tone` ok/warn/bad/gr, `small`, `sort` value), `pills`, `filters`, `dateFilter`, `search`, `wideFilters`, `numbered`, `min` width (default 860), `frame`, `foot` (totals row), `footer`, `loading`, `emptyText` (required), `emptyAction` | sort asc/desc/none (↑ ↓ ↕ at .5), hover row (tint + 3 px brand2 left rule) only when clickable, compact density (`py-1.5`), loading = 6 skeleton rows, empty (+ "Clear filters" when filtered), sticky header + 70vh scroll box when a page has >15 rows, pages of 25 | `role=table/row/columnheader/cell`, `aria-sort`, `aria-busy`, clickable row = `pressable` (`role=button`, Enter/Space, inner controls excluded) with `aria-label` from `DataRow.label`; ≤560 px each row reflows to a 2-column card with `data-label` captions | 64 |
| `TableBar` | The filter bar + count line above a `DataTable` | pills, select filters, a date filter, search box; `wide` docks search right ≥821 | — | search box named by its placeholder text; "ⓘ Showing **N** of **M** {noun}"; "View" menu: density radio (Comfortable / Compact) and column checkboxes (kept per table in `localStorage` `titlecrm.tables`) | inside DataTable |
| `Pager` | Previous / Next under a table | ghost small buttons | ends `aria-disabled` (.45) rather than `disabled`, so focus stays | `nav aria-label="Pages of {noun}"`; polite live region announces "Orders 26–50 of 440 · page 2 of 18" | inside DataTable |
| `MatrixTable` / `Th` / `CellButton` | Pivot grids (client × month, stage × department…) on a real `<table class="mat">` | `label` (required, `aria-label`), `min` width; `Th num` right-aligns; `td.n` mono right, `td.tot` mono bold tint | row hover tint; clickable row `tr.clk` → `brandsoft`; pinned first column with hairline + fade edge | `Th` sets `scope`; `CellButton` is a bare 24 px button in a cell | 17 |
| `RatingsTable` / `RatingMarks` | QC ratings list on DataTable; marks "acc · comp · fmt" toned by `markTone` | `legend`, `highlightDefectsOnly` | note tone: defect `bad`, comment `warn`, clean `gr` ("clean — nothing raised") | — | 2 / 1 |
| `Kpis` / `Kpi` | KPI row and tile | `title` (eyebrow), `value` (mono display, never wraps, scales to `13cqi`), `valueTone`, `valueSize`, `detail` + `detailTone`, `tone` alert (bad border + gradient) / warn, `icon`, `chevron` (›), `onClick`, `selected`, `hint` | clickable: hover brand border + tinted glow + lift; `selected` brand border + inset 1 px; non-clickable: no hover | clickable = `pressable` + `aria-pressed` when `selected` is given; `hint` tooltip on hover/keyboard focus | 39 |
| `Bar` / `BarRow` / `BarGrid` | Horizontal bars (`.bar` 6 px, `rail` track, `brand2` fill, `r-sm`) with label and right figure | `cols` grid template, `color`, `budget` (16 px brandsoft budget behind an 8 px actual), `title` | reflow ≤560 | titled bar = `role=img aria-label`, focusable, with tooltip | 7 / 11 / 6 |
| `RangeBar` | Date range presets + custom from/to in a filter bar | `zone`, `showCustom`, `note` | pressed preset | `role=group aria-label="Date range"`; count line "Showing {from} to {to} — every figure below follows this range. History goes back N days." | 3 |
| `LineChart` (`Chart.tsx`) | The one chart type (Recharts, lazy chunk) | `label`, `points` (tick, value or null gap, heading, text), `max`, `xLabel`, `yLabel`; 178 px tall; stroke `brand2` 2 px, dots r4/r5; grid `hair` horizontal only; axis lines ink at .4 | tooltip card | `role=img aria-label`, Recharts `accessibilityLayer` (keyboard through points) | 2 |
| `Skeleton`, `SkeletonText`, `SkeletonLines`, `SkeletonValue`, `Loading` | Placeholders the size of what replaces them | `className` widths; `SkeletonText` = 0.7 lh bar in a 1 lh row | shimmer / static under reduced motion | all `aria-hidden`; `Loading` adds sr-only `role=status` "Loading…" and `aria-busy` on the box | 6 / 7 / 6 / 7 / 8 (+ DataTable, RoutePending) |

### 2.7 Overlays and app-level

| Component | Purpose | Visual | Behaviour | Accessibility | Usage |
| --- | --- | --- | --- | --- | --- |
| Modal (`AppShell` `Modal`, opened by `useUi().openModal({title, body, footer?, onClose?})`) | Every dialog and form-in-a-dialog | 520 px max, header `px-5.5 py-5` with `text-h3` title and a 30 px `×` IconButton, body `px-5.5 py-5`, optional footer on `tint` with top hairline | One dialog at a time (`openModal` replaces); a new title is a new dialog; same title keeps focus; `onClose` runs on Escape, overlay and ×; a dirty `Form` inside asks "Leave without saving?" (stacked layer, Stay / Leave danger) | Radix focus trap; focus goes to the first focusable in the body (or the dialog itself, never ×); focus returns to the opener | via `useUi` |
| `Palette` | Ctrl K / ⌘K search over pages, orders, people, clients | dialog 560 px at 10vh from top; input `px-4.5 py-3.5 text-lead`; grouped results with "Heading · 8 of 40"; hint right-aligned `text-label` | loop navigation; no money in results | `aria-activedescendant` kept on the input; focus returns to the opener, or to the page landing after a pick | 1 (`CommandPalette`) |
| Navigation drawer (`Sheet`) | Sidebar below 820 px | 262 px, left, scrim | opened by the burger or BottomNav "More" | sr-only title "Navigation"; main is `inert` while open | AppShell |
| `BottomNav` (`src/app`) | Phone quick nav for people without `all` | fixed bottom, `border-t hair bg-card`, 44 px items, glyph `text-lead` + `text-eyebrow` 600 label, current `text-brand` | — | `nav aria-label="Quick navigation"`, `aria-current=page`, More has `aria-haspopup=dialog` | AppShell |
| `UiProvider` / `modalSlot` | Holds modal, confirm layers and toast | — | — | — | — |
| `pressable()` | Makes a div a button (KPI, table row) | — | ignores clicks from inner controls; Enter/Space | `role=button tabIndex=0` | DataTable, Kpi |
| `focusElement` / `focusSection` / `stepFocus` | Scroll to + `.lit` highlight; j/k queue stepping | — | — | — | shortcuts |
| `PunchCard` / `PunchStrip` (`clock/`) | Time clock card on My work and Attendance (server accounts) | `Card padded`, day chip, punches with `IST` stamps, Check in/out primary, ghost secondary actions | disabled with `title` = refusal; asks for location | toasts "Checked in at 9:31 AM IST · no location" | 2 |
| `CorrectionForm`, `OvertimeClaimForm`, `SwapAskForm` | Attendance requests in a dialog | `Fields`, `DatePicker zone=IST`, danger banner on fault | — | `role=alert` fault | via PunchStrip |
| `FixLink` | Edit a county link inside a dialog, with check status banners | `Input mono`, `v`/`d`/`b` banners | — | — | 2 |
| `YourWish` / `TeamWishes` | Birthday/anniversary banner and card list | `v` banner; `Rows` of button rows with `Avatar` | — | — | 1 / 2 |
| `ImpersonationBanner` (`src/app`) | Support-session warning above the page | raw `.bnr r` | End session primary, "Ending…" while busy | `role=region aria-label="Support session"` | AppShell |
| `RoutePending` (`src/app`) | Route slower than 300 ms | skeleton title + 8 skeleton lines in a card | — | `Loading` | router |

### 2.8 Component gallery (`/gallery`, dev only)

`src/app/Gallery.tsx` shows: Buttons (Btn primary/ghost/danger/small, disabled; Press, LinkButton, IconButton; Pill on/off/urgent/disabled),
Controls (Input with hint, disabled, mono, with a zod error; Select, disabled; Combobox; DatePicker ET; Textarea; Seg; Checkbox
checked/unchecked/disabled; Radio; Switch), Surfaces (Chip ×5, Tip, RowActions with a refused and a danger item, Tabs with a badge,
Kpis plain/alert/selectable, Banner ×4, Assumption, Empty), Data (DataTable with search, DataTable loading, MatrixTable, LineChart
with a null gap, Loading skeletons), plus a theme `Seg`, a toast and a dialog with footer.

Not in the gallery: `Due`, `Avatar` (all three looks), `Banner kind="n"`, `Rows`/`Row`, `KeyValues`, `DetailRow`, `Timeline`,
`BarRow` (plain and budget), `RangeBar`, `Pager` (shown only past 25 rows), `TableBar` with pills/filters/date filter, `DataTable`
empty-with-filters, compact density, sticky header, foot row, `PageHead` with parent, `SectionHead`, `SecHead`, `EmbedHead`,
`FormAlert`, `SaveState`, `ReadOnly`, `DecideButtons`, `ShowAll`, `LoadFailed`, `RequireCap`, `NotFoundRecord`, `Palette`, the drawer,
`BottomNav`, the sign-in/lock screens, the `.pchip` pipeline row.

---

## 3. Recurring patterns

| Pattern | How it is built | Rules a redesign must keep |
| --- | --- | --- |
| **App shell** | Sidebar `.side` (232 px, `nav`, sticky full height): logo tile + company, tenant switcher tile, uppercase group labels, links with glyph `i`, active = `brand2` left rule + `rgba(99,102,241,.16)` fill + 600, count badge (mono, `bad`, `r-full`), "me" footer with sign-out. Top bar `.top` (56 px, sticky, `card`, bottom hairline): burger (≤820), back button, crumb (truncates), clock "5:30 PM ET · 3:00 AM IST", Search with `Ctrl K` kbd, bell with a dot coloured by the worst alert, theme/help icons, "who" chip (avatar + name + role) | Every time carries its zone; crumb truncates rather than wraps; skip link "Skip to content" appears on focus |
| **Page head** | `PageHead`: optional `Parent` eyebrow link, `h1.pg` 25 px 600, `p.sub`, actions group `.r` (wraps; full width ≤560); a `Chip` with class `r` in the head becomes a flex group | One `h1` per page; title also goes into the document title |
| **Section heads** | `SectionHead` (uppercase eyebrow `h2`), `Card` + `CardHead` (`h2` lead), `Label` eyebrow inside a padded card, `SecHead` explanation at the top of a tab | |
| **KPI rows** | `Kpis` grid (auto-fit 168 px; 2-up ≤560) of `Kpi`. Clickable KPIs filter the list below and show `selected`; tones alert/warn; figure is mono and scales with the tile (`13cqi`) rather than wrapping | A money figure never breaks; clickable ones have a hint tooltip; non-clickable ones have no hover |
| **Pipeline chips** | Dashboard `.pchip` row: card-like chip with an 8 px status-colour dot, name and mono count; `.on` brand border + 2 px brandsoft halo | Colour comes from the company's status list |
| **Filter bar** | `.fbar` card (r-md, sh1): pills left, `.sp` group right (selects, date filter, search); wraps; ≤820 the group goes full width; `wide` docks the search right. Followed by `.cnt` "ⓘ Showing N of M {noun}" and the View menu | Must not cause horizontal page scroll at phone width (it once did — `index.css` fix) |
| **Data tables** | `DataTable` (see 2.6). Sorting by header button with ↑/↓/↕; paging at 25 with `Pager`; density global, column visibility per table, only on tables with a filter bar; first column cannot be hidden; `numbered` adds a `#` column; `foot` totals row on every page; skeleton rows while loading; required `emptyText` that says why and what next | A table neither caps rows nor offers "Show all"; >15 rows → sticky header in its own 70vh scroll box; phone reflow to labelled cards |
| **Pinned column / matrix** | `MatrixTable` scrolls in its own box (callers wrap it in `overflow-x-auto` / `.xscroll`), first column sticky with the hairline + fade edge; first column is the row name; capped at `40vw` on phones where needed | The page itself never scrolls sideways |
| **Row actions** | One action → a button in the cell; two or more → `RowActions` `⋯` menu; on a queue there is no menu. An action that cannot run stays visible, disabled, with its sentence | "Explain, don't hide" applies inside menus too |
| **Detail lists** | `KeyValues` (dl grid), `DetailRow`/`DetailList` (label left, bold value right, hairlines), `Rows`/`Row` (icon, title + detail, right slot), `Timeline` | |
| **Banners and notes — "explain, don't hide"** | `Banner` b (information, "how this works"), v (done/healthy), r (needs attention, e.g. support session), d (refusal/failure, `⚑`); `Assumption` (striped, ✎) for a default or a modelling choice the reader should know is not a measurement; `Note` for a sentence under a control; `SecHead` for the paragraph at the top of a tab. Icons are text glyphs: ℹ ✓ ⚠ ⚑ ◷ ✎ ⊘ ☰ ⓘ | Every exception, refusal and "late" names its cause and the fix |
| **Refusal display** | Writers return a sentence. Forms show it in `FormAlert` (danger banner, `role=alert`, focused) inside the form, never a toast; disabled buttons carry it as `title`; `RowActions` shows it under the item; `DecideButtons` prints why it cannot decide; whole screens use `RequireCap` / `ServerScreen` (⊘ Empty) | The sentence is always visible near the control, not only on hover |
| **Fix links** | The banner or empty state carries the action that fixes it (Banner `actions`, Empty `action`, emptyText naming the button: "Add a rule with ＋ Add rule"); `FixLink` dialog for a broken county link with its check history | |
| **Dialogs / sheets / drawers** | One modal dialog (`openModal`), confirm layer stacked on top for unsaved changes, `Palette` dialog, left navigation `Sheet`. No right-hand drawers, no bottom sheets | Focus trap, focus first control, return focus, Escape closes, dirty guard |
| **Toasts** | `toast(message)`: one at a time, bottom-centre, 2.6 s, dark `nav` pill, lifted above BottomNav | Confirmation only; refusals never go to a toast in a form (they do for one-click actions like Approve) |
| **Empty states** | `Empty` with glyph, sentence and optional action; DataTable's required `emptyText`; "Clear filters" when filtered | Says why it is empty and what to do |
| **Skeletons** | `Loading` + `Skeleton*` sized like the content; DataTable `loading`; `RoutePending` after 300 ms; `.boot` splash fades in after 300 ms | No spinners in the app (only the sign-in submit spinner) |
| **Charts** | `LineChart` only (one series, nulls are gaps, y from 0 to `max`), plus CSS bar patterns: `Bar`/`BarRow` (horizontal, with budget), `.hbars` vertical columns, `.split` stacked 9 px bar | Axis/table heading may carry the zone once |
| **Date pickers** | `DatePicker` with the zone beside it (staff `IST`, order/client `ET`); typed in the company's format; calendar popover; `RangeBar` presets + custom range | |
| **Comboboxes** | `Combobox` for client, county, person; `Select` for short fixed lists | |
| **Approve / decline** | `DecideButtons` (Approve primary small / Refuse ghost small → reason dialog) | Server's `can_decide` decides visibility of the buttons; otherwise the reason text |
| **Tabs** | `Tabs` (underline, optional brand count badge; tab name goes in the document title; nested tabs allowed); `Seg` for a view switch inside a panel | |
| **Chips / badges** | `Chip` five kinds; `Due`; sidebar/nav count badges (`bad`); tab count badge (`brand`); `needsYou` pill with a count and a faux switch; chat unread | |
| **Steps** | Pay-run `.step` buttons (number circle rail / done `ok` / now `brand`, dark text on `--bg` in dark), `.stepn` list, sign-in `.si-steps` | |
| **Leave calendar** | `.lcal` month grid (7 cols, hairline gaps, 92 px cells, weekend `tint2`, selected inset brand ring + brandsoft, today dot, holiday chip on `flag`, coloured dots per request) with a 380 px side panel | |
| **Chat** | `.chat-*` thread: me bubble `brandsoft` right, them `tint2` with hair border left, `r-lg` with one `r-sm` corner, compose row | |
| **Sign-in / sign-out / lock** | Separate teal sub-theme (`.si`, `.so`, `.lk`): illustrated hero, 480 px card with 4 px teal→navy top rule, 52 px gradient submit, 6 code boxes 60 px, step dots, password meter, company picker rows, frosted lock overlay | Hero hides ≤980; card fits 320 px |
| **Print** | Light palette, no shadows, no shell | |

---

## 4. Content and formatting conventions

### 4.1 Money

| Side | Formatter | Output | Rules |
| --- | --- | --- | --- |
| Client (US) | `money(n)` in `src/shared/lib/format.ts` (numbers), `usd(amount)` in `src/domain/clients/clients.map.ts` (server decimal strings, BigInt whole part) | `$1,234.50`, `−$95.00` (true minus U+2212) | Always 2 decimals, `en-US` grouping. Server money stays a decimal string and adds in whole cents (`sumMoney()`); an unpriced server order reads "not priced"; a server client's absent totals show "—" |
| Staff (India) | `inr(n)` / `inr2(n)` in `src/domain/company/money.ts` | `₹1,23,456` / `₹1,23,456.00` (lakh grouping `en-IN`, symbol from pay settings `currentPayCfg().sym`) | Whole rupees by default, 2 decimals where a payslip needs them |
| Both | `signed()` | | Negative always a true minus before the symbol; a money figure never breaks across lines; KPI figures scale, not wrap |
| Gate | `can('pricing')` on every money element | | `npm run check:pricing` signs in as a lead and fails on any `$` on any route or tab; the palette never shows money |

### 4.2 Time zones

| Who / what | Zone | How it is printed |
| --- | --- | --- |
| Clients, orders, due dates, arrival hours | `TZ = 'ET'` | `fmtDT(d) + ' ET'` → "08/03/2026 5:30 PM ET"; `fmtHour(9)` → "9:00 ET"; due chip "08/04/2026 11:00 AM ET" |
| Staff: shifts, punches, late marks, corrections, leave, payroll dates | `TZ2 = 'IST'` (`zoneLabel()`; `Asia/Kolkata`, can be another configured zone) | "09:30 IST" (shift hours, 24 h), `istClock` "9:31 AM" + " IST" |
| Top bar | both | "5:30 PM ET · 3:00 AM IST" |
| Forms | `SaveState zone` | "Saved · 5:30 PM ET" |
| Tables / chart axes | once in the heading | instead of on every cell |

Every time on screen carries its zone, because for staff in India a bare time is a 9.5-hour misreading
(`toIst()` adds 9.5 h to the ET wall clock). Every date is measured against `now()`, pinned to Mon 3 Aug 2026
5:30 PM (`SEED_NOW`), except server-computed windows (`wallNow()`).

### 4.3 Dates

| Item | Rule |
| --- | --- |
| Display | `fmtDate()` in the company's format: `MM/DD/YYYY` (default) or `DD/MM/YYYY`, chosen under Company and applied live without remounting |
| Seed text dates | always stored `MM/DD/YYYY` (`usDate()`), printed through `fmtUsDate()` |
| Keys | `iso()` `YYYY-MM-DD`, never a printed date (`tests/repo/dates.test.ts` fails on `toLocaleDateString`, hand-built d/m/y, printed dates compared or used as keys) |
| Time | `fmtTime()` 12-hour "5:30 PM"; shift times 24-hour "09:30" |
| Months | `monthLabel()` "Aug 2026" (`MONTHS` short names) |
| Typed dates | `parseDate()` in the company format; the placeholder is the format string; a bad date is refused naming the format |

### 4.4 Numbers

| Item | Rule |
| --- | --- |
| Figures | Mono with tabular numerals wherever compared (counts, money, ids, dates) |
| Ratios | `ratioText()` "1.25×" |
| Rounding | `r2()` 2 dp; QC averages `null` → "nothing rated" via `averageText()`, never 0.00 |
| Sorting | DataTable strips `$ ₹ ,` and reads `−` as minus to sort money numerically; "—" sorts last |
| Durations | "3h overdue", "in 2d", "delivered 3h late", worked minutes via `minutesText` |
| Days (leave) | decimal strings from the server, trimmed for display (`daysText`) |

### 4.5 Initials and avatars

`initials(name)`: split on spaces and dots, first two parts, first letter each, upper-case ("Priya R. Nair" → "PR").
No name → "·" with a dashed ring, labelled "Unassigned". `self` adds a `bad` ring. A server order with no owners shows
"not on the server yet" in place of the avatars. No photos anywhere.

### 4.6 Copy voice

Plain, full sentences; names the actor, the capability and who can fix it; never "Error" or "Invalid" alone; uses the
person's own words for the domain (stage names via `stageName()`); curly quotes around capability keys. Examples from the code:

| Kind | Example |
| --- | --- |
| Capability refusal (`refusal()`) | "Changing staff records, roles or departments needs the “people” capability, and the Lead role does not have it. A company admin can make the change, or give your role that capability." |
| Grant refusal | "Granting or taking away “pricing” needs you to hold it yourself, and the Lead role does not. A company admin can make this change." |
| Status move refusal | "You hold Search QC, so you can move 4193518-1 on to Typing when your part is done. Cancelling it, holding it or moving it anywhere else is for …" |
| Domain refusal | "Only a won lead becomes a client — Acme Title is interested." · "Score accuracy, format from 1 to 5 first." · "There is already a department called Typing." |
| Not here | "That order is not here" / "It may have been removed, or the link may be out of date." / "Nothing matches that reference." |
| No access | "This screen needs the “pricing” capability. Ask a company admin to change your role if you should be able to see it." |
| Load failure | "Orders could not be loaded — {reason}" + "Try again" |
| Empty with fix | "No turnaround rules, so no order can be given a due date. Add a rule with ＋ Add rule." · "No ratings in this range. Widen the range, or check that this work goes through a QC stage." · "No open order has missed a departmental checkpoint. Raise a share above and this list will fill — it is computed, not stored." |
| Assumption titles | "The 50/11/25/10/4 split is a default, not a measurement" · "Waiving is a record, not an erasure" · "Not built, and not something to fake" |
| Explanation | "Checked every 7 days. Last run 2 days ago, next 08/10/2026." · "First seen 12 days ago. Searchers working Shelby have been without it since." |
| Unsaved | "Leave without saving?" / "What you changed here has not been saved, and leaving drops it." / Stay · Leave |
| Decide | "Refuse this overtime?" · "Reason (optional, the person sees it)" · "Yours, so someone else decides" |
| Toasts | "Correction sent for approval" · "Sent to your cover, then to your manager" · "Checked in at 9:31 AM IST · no location" |
| Support session | "Support session: {name} is acting as {account}. Reason: … Ends … Everything done here is logged." |

---

## 5. Accessibility and responsive rules the redesign must keep

| Rule | Detail | Checked by |
| --- | --- | --- |
| WCAG 2.2 AA on every screen, light and dark | Contrast, names, roles, focus | `npm run smoke` (axe, every route, light + dark + 420 px) |
| No horizontal page scroll at phone width | Wide content scrolls in its own box (`MatrixTable`, `.tsc`, `.xscroll`); DataTable reflows ≤560; filter bars wrap; chips wrap ≤560; KPI figures scale | smoke at 420 px; product rule |
| Touch targets | Queue actions and bottom-nav items 44 px; everything else ≥24 px (2.5.8): link buttons `min-h-6 min-w-6`, checkbox 18 px box in 24 px hit, sort header buttons `min-h-6`, `.me .lo`, matrix cell buttons, `.cell .s > a` | axe target-size |
| Focus visible | 2 px brand outline (offset 2) or brand border + 3 px halo on inputs; never removed without a replacement | |
| Focus management | Dialog focuses its first control (not ×), traps, returns focus; palette returns to opener or page; `FormAlert` takes focus on a new refusal; RowActions runs the action after focus returns; skip link; `inert` shell under lock and drawer | |
| Keyboard | Single-key shortcuts (j/k/Enter/n/f/r, `?` help) can be turned off per person (2.1.4); Ctrl K / ⌘K palette; clickable rows/KPIs respond to Enter/Space; Combobox opens on arrows/typing; tooltips open on keyboard focus | |
| Names | Every control named by `Field` or `label` (type-checked); icon buttons have `label`; clickable rows carry `DataRow.label`; tables and matrices are labelled; charts `role=img` with a label | type system, lint |
| Live regions | Pager announcement, `SaveState`, `Loading` status, toasts | |
| Colour is not the only signal | Chips always have text; due chips carry a sentence; status dots sit next to the status name | |
| Contrast pairs that bit before | White on `--brand` in dark is under 3:1 → use `--bg` (`dark:text-bg`) on primary buttons, selected calendar day, tab badge, step numbers, sidebar/needsYou/chat badges, skip link. `.asm b.at` `#92610a` is 2.6:1 on dark stripes → `--warn` in dark. Grey text was removed entirely (`--gr` = ink). Status colours are dots only, not text | smoke |
| Reduced motion | Global kill of transitions and animations; skeleton static; sign-in/lock opt-outs | |
| Phones | Below 820 px: drawer nav, BottomNav for non-`all` people, toasts and page padding lifted above it with safe-area insets; hiring board stacks ≤561 | |
| Print | Light palette, no chrome | |

---

## 6. Redesign notes (observations)

| # | Observation |
| --- | --- |
| 1 | **Observation:** `--t-micro` is referenced by `.lcal-hol` and `.lcal-chip` (leave calendar) but never defined, so those chips fall back to the inherited size. The type scale has no step below 11 px. |
| 2 | **Observation:** Three token pairs are identical in both themes: `--oksoft`/`--oktint`, `--warnsoft`/`--warntint`, `--badsoft`/`--badtint`. `--hair` equals `--rail` in light. In dark `--nav2` equals `--card`. A new set can collapse them. |
| 3 | **Observation:** `design.css` still declares `body { font-family: Inter }`, `--mono: 'IBM Plex Mono'`, `body { font-size: 13.5px }`, and dark `--gr`/`--navtx` greys; `index.css` overrides all of them. Dead declarations a designer reading `design.css` alone will misread. |
| 4 | **Observation:** `Banner kind="n"` is accepted by the type but `.bnr.n` has no rule, so it renders as an unstyled bordered box (border colour = `currentColor`). |
| 5 | **Observation:** Chip semantics are inconsistent across maps: order "soon" is a `b` (brand) chip but the `Due` badge for soon is `warn`; the gallery labels the `r` chip "Late" while order state maps late to `d`; "Interested" lead is `r` (warning) though it is good news. The five kinds are colour slots, not named meanings. |
| 6 | **Observation:** Status colours are 14 fixed hex values, identical in both themes and company-editable, with no contrast check. Today they are 8 px dots only; using them as fills or text in a redesign needs a dark-safe derivation. |
| 7 | **Observation:** No loading state on buttons. Busy is `disabled` (opacity .45) and sometimes a relabel ("Ending…"). There is no spinner in the app outside sign-in. |
| 8 | **Observation:** No `ok`/`warn`/`bad` variants for `Btn` beyond `danger`, and no tertiary/text button other than `LinkButton` (which has no colour of its own). |
| 9 | **Observation:** Many legacy `design.css` paddings sit off the 2 px half-step scale (15/17/19/21/13/9 px). The hygiene test only checks Tailwind utilities in `.ts(x)`, not CSS rules, and does not check arbitrary sizes (`size-[30px]`, `w-[170px]`, `min-w-[190px]`, `max-w-[520px]`, `max-h-[300px]`). |
| 10 | **Observation:** Inline styles remain common in wrappers (`DetailRow`, `FormActions`, `SecHead`, `EmbedHead`, `ShowAll`, `BarRow`, `Inline`, `Note`), carrying spacing and `fontSize: 'var(--t-…)'`. A redesign that changes spacing has to edit these components, not only tokens. |
| 11 | **Observation:** Brand-tinted glows are literals tied to the old indigo (`rgba(79,70,229,…)` in the primary button, logo, `.who:hover`, clickable KPI hover, `::selection`; `rgba(99,102,241,.16)` on the active sidebar link). They will not follow a new `--brand` unless they become tokens (e.g. via `color-mix` on `--brand`). |
| 12 | **Observation:** Scrims are literal `rgba(15,23,42,.5)` / `.42` in both themes; the sidebar keeps literal `#232e45`, `#334155`, `#fff`. |
| 13 | **Observation:** The sign-in/sign-out/lock screens use a separate teal sub-theme (21 `--si-*` tokens) that does not share the core brand. Decide whether the new token set absorbs it. |
| 14 | **Observation:** Two breakpoint spellings for the same threshold: `max-[560px]` and `max-[561px]` (and `max-[820px]` / `max-[821px]`). No named breakpoint tokens exist; Tailwind `sm:` is used only in the gallery. |
| 15 | **Observation:** Icons are Unicode glyphs (☰ ⚑ ✎ ◷ ⊘ ⓘ ↗ ⋯ ← ›), the sidebar's `i` glyphs and two inline SVGs (chevron, calendar, tick). There is no icon set or icon size token; glyph rendering depends on the system font. |
| 16 | **Observation:** Dialog width is fixed at 520 px (palette 560) with no size variants; forms that need more room have no wide dialog. There are no side drawers or bottom sheets for detail views. |
| 17 | **Observation:** `Radio` is a native, unstyled `<input type=radio>`, unlike every other control. |
| 18 | **Observation:** `Label` (card eyebrow) is a `div`, not a heading, though it often titles a card; `CardHead` gives an `h2`. Heading structure varies by which one a screen picked. |
| 19 | **Observation:** Only one chart type (`LineChart`) is a component; the bar charts are CSS (`.bar`, `.hbars`, `.split`) with colours passed inline per feature, so chart colours are not a token family. |
| 20 | **Observation:** The gallery leaves out roughly 30 shared pieces and states (listed in 2.8), including `Due`, `Avatar`, `Pager`, `TableBar` filters, empty-with-filters, compact density and sticky header. A redesign review needs them on one page. |
| 21 | **Observation:** Tooltip and toast both use `--nav` with white text, tying them to the sidebar colour; changing the sidebar changes both. |
| 22 | **Observation:** `.kpi` has a hover lift and pointer in `design.css` that `index.css` cancels for non-clickable tiles; the same double definition exists for table rows (`.tb .trow`). |
