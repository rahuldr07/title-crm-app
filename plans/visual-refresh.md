# Visual refresh (navy header) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every screen in `web/` except the Commitment report the look the owner chose: the DataTable's colours, a navy header band per page, table-like panels, clearer fields, and phone layouts that work.

**Architecture:** Restyle, not rebuild. Tokens change in `tokens.css`, kit rules in `kit.css`, and a few shared components in `src/shared/ui` grow a prop. Pages then opt in group by group. The Commitment report route is marked `data-look="classic"`, and every new rule skips that subtree, so that screen stays pixel-identical.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind 4 over the kit's `tf-*` classes, vitest, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-17-visual-refresh-design.md`. Mockup: https://claude.ai/artifact/Uv4sHt8ZfnJZZkWNTWH3oS. Read `web/CLAUDE.md` invariant 2 (tokens) and 5 (type) before starting.

## Global Constraints

- Colours come from the DataTable: the header band is `color-mix(in oklab, var(--primary) 13%, var(--card))` and its line is `… 34% …` (`kit.css` `--th-bg` / `--th-rule`). Do not add a new hue. The stage colours stay company data.
- The page band is a navy gradient `#0f2240 → #1f4e8c` in light and `#08111f → #173761` in dark, with white text.
- Nothing under `src/features/production/commitment/` is edited, and the Commitment report looks the same before and after (Task 2's guard).
- Never write a colour, radius or shadow literal in a component. Add a token with a `body.dark` value.
- There is no grey text. Use the type scale and nothing under 12 px (`web/CLAUDE.md` 5).
- Field borders stay on `--input` (3:1 on `--card`, WCAG 1.4.11). The mockup's lighter border is not used.
- Field height is 42 px (`2.625rem`). Touch targets are 44 px on touch or below 640 px.
- No comments in code. Commits are one short imperative line with no AI tag. Pull before any push. Never push unless asked.
- After every task run the five gates from `web/`: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`.
- Before calling a group done, run the browser checks against `npm run preview`: `SMOKE_DEMO=true npm run smoke`, `npm run journeys`, `npm run flows:orders` (and the group's own `flows:*`), and `npm run check:pricing`.

## Review Focus

1. **Dark theme.** Every new token needs a `body.dark` value, and the band text must stay at least 4.5:1 there. Task 1's contrast pairs cover both themes.
2. **The Commitment report changing by accident through a shared rule.** Task 2's guard must still pass after every later task.
3. **Phone width with long values** (a long client name, an address, six figures in the strip). Nothing may scroll sideways. The smoke run at 420 px covers this, and Task 9 adds the strip's scroll.
4. **Keyboard focus on the navy band.** The focus ring must show on a see-through button and on a white tab. Task 3 adds `--hero-ring`.
5. **A page with no figures or tabs passed to the band.** It must render the title alone without an empty strip. Task 3's gallery case covers it.

---

### Task 1: Hero and field tokens

**Files:**
- Modify: `web/src/styles/tokens.css` (the `:root, body` block and `body.dark`)
- Modify: `web/src/styles/index.css` (`@theme inline` map, only if a utility is needed)
- Test: `web/tests/repo/contrast.test.ts`

**Interfaces:**
- Produces these tokens, each with light and dark values:
  - `--hero-from`, `--hero-to`: hex. Light `#0f2240`, `#1f4e8c`; dark `#08111f`, `#173761`.
  - `--hero`: `linear-gradient(115deg, var(--hero-from), var(--hero-to))`. It replaces `--hero-gradient`; update `.tf-hero`'s one use.
  - `--hero-foreground`: exists already. Keep `#ffffff`.
  - `--hero-soft`: hex. Light `#c9d6ea`; dark `#b4c3da`.
  - `--hero-mark`: hex. Light `#8fb4ef`; dark `#8fb4ef`.
  - `--hero-glass`: `rgb(255 255 255 / 0.1)`. `--hero-glass-line`: `rgb(255 255 255 / 0.26)`.
  - `--hero-ring`: hex `#ffffff`, the focus ring on the band.
  - `--band`: `color-mix(in oklab, var(--primary) 13%, var(--card))`. `--band-line`: `… 34% …`. Move `--th-bg` / `--th-rule` in `kit.css` onto these so there is one source.
  - `--field-h`: `2.625rem`.

- [ ] **Step 1: Add the failing contrast pairs**

In the `it.each` table of `tests/repo/contrast.test.ts` add:

```ts
['--hero-foreground', '--hero-from', 4.5],
['--hero-foreground', '--hero-to', 4.5],
['--hero-soft', '--hero-to', 4.5],
['--hero-mark', '--hero-to', 3],
```

- [ ] **Step 2: Run it and see it fail**

Run: `npx vitest run tests/repo/contrast.test.ts`
Expected: FAIL with `--hero-from` undefined.

- [ ] **Step 3: Add the tokens above to `tokens.css`, and point `kit.css` lines `--th-bg` / `--th-rule` at `--band` / `--band-line`**

- [ ] **Step 4: Run the contrast test and all five gates**

Run: `npx vitest run tests/repo/contrast.test.ts && npm run lint && npm run typecheck && npm test && npm run build && npm run knip`
Expected: all pass. `classes.test.ts` must see every new `var()` defined.

- [ ] **Step 5: Commit**

```bash
git add web/src/styles web/tests/repo/contrast.test.ts
git commit -m "Add the navy band and field tokens"
```

### Task 2: Keep the Commitment report as it is

**Files:**
- Modify: `web/src/app/router.tsx` (`page()` and the `/commitment` route)
- Create: `web/scripts/look-guard.mjs`
- Modify: `web/package.json` (script `look:guard`)

**Interfaces:**
- Produces: `page(load: Load, look?: 'classic')`. With `'classic'`, the screen renders inside `<div data-look="classic" className="contents">`.
- Produces: the selector guard every later kit rule uses: `:not([data-look="classic"] *)` on the rule's subject.
- Produces: `npm run look:guard -- --save` (writes baselines) and `npm run look:guard` (compares). Both run against `PREVIEW_URL` (default `http://localhost:4173`).

- [ ] **Step 1: Take the baseline before any visual change**

Write `scripts/look-guard.mjs`. It follows the sign-in pattern of `scripts/journeys.mjs` (fresh context, demo identity, `/api` blocked). It opens `/commitment` and `/commitment?tab=Preview` at 1440 and 390 px, in light and dark, and writes full-page PNGs to `web/.look-guard/`, which is gitignored. Add `.look-guard/` to `web/.gitignore`. With `--save` it writes; without it, it compares byte for byte and exits 1, naming each shot that differs. Then run:

Run: `npm run build && (npm run preview &) && npm run look:guard -- --save`
Expected: 8 files in `web/.look-guard/`.

- [ ] **Step 2: Mark the route classic**

`page(() => import('@/features/production/commitment/CommitmentReportPage'), 'classic')`.

- [ ] **Step 3: Check that nothing moved**

Run: `npm run build && npm run look:guard`
Expected: `8 of 8 unchanged`.

- [ ] **Step 4: Gates, then commit**

```bash
git add web/src/app/router.tsx web/scripts/look-guard.mjs web/package.json web/.gitignore
git commit -m "Hold the Commitment report to its current look"
```

From here on, every task ends with `npm run look:guard` passing as well as the gates.

### Task 3: PageHead band

**Files:**
- Modify: `web/src/shared/ui/PageHead.tsx`
- Modify: `web/src/styles/kit.css` (new `tf-pagehead--band` rules)
- Modify: `web/src/app/Gallery.tsx` (three cases)

**Interfaces:**
- Produces: `PageHead` gains these props:
  - `band?: boolean`
  - `aside?: ReactNode`: right-aligned, under the actions. Used later by the order page's due block.
  - `figures?: ReactNode`: a `Kpis strip` from Task 4.
  - `tabs?: ReactNode`: a `Tabs` or `QuickViews` that sits on the band's bottom edge.
- With `band`, the root is `<header className="tf-pagehead tf-pagehead--band">`. The band takes the main column's full width: negative inline margins equal to the page gutter, and `margin-top` equal to minus the page's top padding. It stops under the top bar.
- Band colours: background `--hero`, title `--hero-foreground`, `sub` and the `parent` link `--hero-soft` and `--hero-mark`.
- Inside the band, a `.tf-btn` that is not primary is see-through (`--hero-glass`, border `--hero-glass-line`, text `--hero-foreground`). The primary button is white with `--hero-from` text. Focus is a 2 px `--hero-ring` outline.

- [ ] **Step 1: Add the props and markup; keep the existing look when `band` is false (every current caller)**
- [ ] **Step 2: Add the kit rules, each carrying the classic guard from Task 2**
- [ ] **Step 3: Add the Gallery cases: band with title only; band with actions and a strip; band with tabs**

Run: `npm run dev`, open `/gallery`, then toggle dark from the account menu.
Expected: title only shows no empty strip. White text in both themes. Tab focus shows a white ring.

- [ ] **Step 4: Gates and look guard, then commit**

```bash
git commit -am "Let PageHead draw the navy band"
```

### Task 4: Figure strip

**Files:**
- Modify: `web/src/shared/ui/Kpi.tsx`
- Modify: `web/src/styles/kit.css`
- Modify: `web/src/app/Gallery.tsx`

**Interfaces:**
- Produces:
  - `Kpis` gains `strip?: boolean`.
  - `Kpi` gains `cap?: string`, a colour value set as the inline custom property `--kpi-cap`. Inline style computed from data is allowed. Callers pass a stage colour from `statusColour()`, or omit `cap` for the default `var(--primary)`.
- Strip layout: one white box with a radius only on the top corners and 1 px dividers between tiles. Each tile has a 4 px top cap of `--kpi-cap`.
  - A `tone="bad"` tile is filled `--tone-danger-fill`, with its value in `--destructive-strong`.
  - The value is `--font-mono`, `--text-3xl`.
- Below 640 px the strip scrolls sideways with `scroll-snap-type: x mandatory` and tiles at `42%` width, so it does not stack.

- [ ] **Step 1: Implement the props and the rules (guarded)**
- [ ] **Step 2: Add a Gallery strip with five tiles, one `tone="bad"` and one clickable (`onClick`)**

Expected at 390 px: the strip swipes, and the page does not scroll sideways.

- [ ] **Step 3: Gates and look guard, then commit** (`Add the figure strip to Kpis`)

### Task 5: Tabs, segments and pills: one selected style

**Files:**
- Modify: `web/src/styles/kit.css` (`.tf-underline-tabs`, `.tf-segmented`, `.tf-pill` / quick views)
- Modify: `web/src/shared/ui/Tabs.tsx` only if a class hook is missing

**Interfaces:**
- Consumes: `tf-pagehead--band` from Task 3.
- Inside the band:
  - `.tf-underline-tabs` loses its bottom border.
  - A tab is `--hero-soft` text.
  - The selected tab is a folder tab: `--background` fill, `--foreground` text, top corners `--radius-lg`, flush with the page below.
  - Count badges use `--hero-glass`.
- Outside the band, a selected tab keeps the 3 px underline but in `--primary`, with `--weight-bold`.
- A selected segment or quick-view pill is a `--primary` fill with `--primary-foreground` text. This is already true for `.tf-segmented`; make quick-view pills match.

- [ ] **Step 1: Write the rules (guarded) and check the Gallery tabs inside and outside the band, both themes**
- [ ] **Step 2: Gates and look guard, then commit** (`Give tabs one selected style and a band variant`)

### Task 6: Panels and tables read the same

**Files:**
- Modify: `web/src/styles/kit.css` (`.tf-panel__head`, `.tf-table tr.is-flagged`)

**Interfaces:**
- `.tf-panel__head`: background `--band`, bottom border `--band-line`, padding `--space-3` `--space-4`. Its `h2` is `--weight-extrabold`, `--text-sm` + 1 step (`--text-base`).
- Late rows: `.tf-table tbody tr.is-flagged > td:first-child` gets `box-shadow: inset 3px 0 0 var(--destructive)`. Keep the existing `--alert-surface` fill. On cards (`mobile="cards"`) the card gets the same left edge.

- [ ] **Step 1: Write the rules (guarded)**
- [ ] **Step 2: Check `/dash`, `/orders`, `/leave`, `/company` in light and dark at 1440 and 390**
- [ ] **Step 3: Gates and look guard, then commit** (`Band panel heads and edge late rows like the table`)

### Task 7: Fields

**Files:**
- Modify: `web/src/styles/kit.css` (`.tf-input`, `.tf-textarea`, `.tf-input-group`, `.tf-input-group__addon`, `.tf-field`, `.tf-label`, the field error and hint, `.tf-switch`, `.tf-radio`)
- Modify: `web/src/shared/ui/Form.tsx` (`Field`: the `Optional` tag)
- Modify: `web/src/shared/ui/Controls.tsx` (`Radio`: `card` variant)
- Modify: `web/src/app/Gallery.tsx`

**Interfaces:**
- `Field` gains `optional?: boolean`. It prints "Optional" right-aligned in the label row, `text-xs`, weight regular.
- `Radio` gains `card?: { title: string; detail?: ReactNode }`. It renders a `label.tf-choice` holding the radio, visually hidden but focusable, plus the title and detail. Checked shows a `--primary` border with a `--band` fill. Use it for leave kinds.
- Fields: height `--field-h`, radius `--radius-md`, border `--input`, hover border `--foreground` at 45% mix, focus border `--ring` with the existing `--focus-ring-input`.
- `.tf-input-group__addon` is a filled add-on inside the box: `--muted` fill and a 1 px divider on its inner side, in the mono face. It is used for `prefix`/`suffix`/`zone`, which `Input` already supports.
- Field error text is `--destructive-strong`, 12 px bold, with a round "!" mark. It is still tied to the control by `aria-describedby`, as `Field` does today.
- A disabled field is dashed with the `--muted` fill and keeps its `why` line.

- [ ] **Step 1: Write the rules and the two props; add a Gallery form with every field state (empty, filled, focus, error, disabled with reason, prefix, suffix, zone, switch, radio cards)**
- [ ] **Step 2: Check axe in smoke stays clean for forms**

Run: `npm run build && SMOKE_DEMO=true npm run smoke`
Expected: no new axe violations.

- [ ] **Step 3: Gates and look guard, then commit** (`Restyle fields: taller boxes, units inside, clear errors`)

### Task 8: Sidebar, top bar and stage colour

**Files:**
- Modify: `web/src/styles/kit.css` (`.tf-nav-item[aria-current="page"]`)
- Modify: `web/src/app/TopBar.tsx` (page name below 700 px)
- Modify: `web/src/shared/ui/Kanban.tsx` (`columns[].colour?: string`)
- Modify: `web/src/shared/ui/Chip.tsx` / the status glyph (a filled tint behind the ring)

**Interfaces:**
- Sidebar selected item:
  - `--weight-extrabold`.
  - `box-shadow: inset 3px 0 0 var(--sidebar-primary)`.
  - `--sidebar-accent` fill, unchanged.
- `TopBar` below 700 px: the clock pills and search collapse. The trail already shows the page name; keep `trailOf()` as the one source.
- `Kanban` column: `colour?: string`. When set, the column head gets a 3 px top border in that colour and a `--band` fill.
- `OrdersBoard` passes `statusColour(stage)`.
- Status glyph ring: a `color-mix(in oklab, <colour> 12%, var(--card))` fill inside the ring. The colour comes in as data through the existing inline custom property.

- [ ] **Step 1: Implement, then gates and look guard**
- [ ] **Step 2: Commit** (`Mark the selected nav item and colour board columns by stage`)

### Task 9: Production group pages on the band

**Files:**
- Modify: the root pages in `web/src/features/production/dashboard/`, `my-work/` (seed and `ServerMyWork`), `my-performance/`, `assignment/` and `intake/`
- Not touched: `web/src/features/production/commitment/`, and the order page and Orders list, which belong to `plans/orders-redesign.md`.

**Interfaces:**
- Consumes: `PageHead {band, figures, tabs, aside}`, `Kpis strip`, `Kpi cap`.
- Each page passes `band`. Its existing `Kpis` move into `figures` with `strip`. Its top-level `Tabs` or `QuickViews` move into `tabs`. Every `DataTable` on the page passes `mobile="cards"` unless it already does. Tasks 10 and 11 follow the same rule.
- My work: when the person has a worked stage (`workingStage()` in `orderMoves.ts`), it is shown in a `Card` with the `tf-panel--now` modifier. That modifier is a new kit rule: `--hero` background and `--hero-foreground` text. The card holds the order number, address, stage, checkpoint (IST), the `WorkButton`, and Finish. Today's repeated "no staff record" lines on My work collapse into one `Banner`.
- Dashboard: the pipeline chips become one stacked bar plus a legend of stage chips with count and late count. Build them from the existing `StagePipeline` data; do not compute new figures.

- [ ] **Step 1: Convert each page; keep every control, label and count it has today (journeys find controls by name)**
- [ ] **Step 2: Run the browser checks**

Run: `npm run build && SMOKE_DEMO=true npm run smoke && npm run journeys && npm run flows:orders && npm run check:pricing && npm run look:guard`
Expected: all pass. If a journey step was renamed, update `scripts/journeys.mjs` in the same commit.

- [ ] **Step 3: Commit** (`Put the production pages on the navy band`)

### Task 10: Business and HRMS pages

**Files:**
- Modify: the root pages in `web/src/features/business/{leads,clients,invoicing}/` and `web/src/features/hrms/{attendance,leave,payroll,payslips,recruitment,petty-cash,loans}/`

**Interfaces:**
- Consumes: as Task 9.
- Leave:
  - Balances become `Kpis strip`, each tile with `cap` set to the leave kind's colour, or `--primary` when the kind has none.
  - The Apply form's kind picker uses `Radio card`, with the balance as `detail`.
  - The Days / Left after / Unpaid summary sits in a `--band` box under the form. The figures come from the existing `/leave/preview` call.

- [ ] **Step 1: Convert each page**
- [ ] **Step 2: Browser checks, including `npm run flows:billing` and `npm run flows:hr`**
- [ ] **Step 3: Commit** (`Put the business and HR pages on the navy band`)

### Task 11: Reports, Company and settings

**Files:**
- Modify: `web/src/features/insight/reports/` (the root page; the tabs keep their folders)
- Modify: `web/src/features/configure/{company,people,integrations,onboarding}/` and `web/src/features/auth/security/`

**Interfaces:**
- Consumes: as Task 9, plus `DraftBar`.
- A settings page with more than one section gets a section list: a `nav` of `Pill`s, sticky on the left at 1024 px and up, and a sideways chip strip below that. Each section is a `Card` with a `CardHead`. `DraftBar` is `position: sticky; bottom: var(--space-3)`, above `BottomNav` on a phone.
- Company › SLA stage budgets: a stacked bar of the five shares in stage colours. Each input uses `suffix="%"`. Below them a total line is `--tone-success-fill` at 100 and `--tone-danger-fill` otherwise. Its sentence comes from the existing budget rule, not a new check.

- [ ] **Step 1: Convert, then run the browser checks with `npm run flows:setup`**
- [ ] **Step 2: Commit** (`Put reports and settings on the navy band`)

### Task 12: Records

**Files:**
- Modify: `web/CLAUDE.md` (invariant 2: the band tokens, `--band`, `--field-h`, the classic guard and `look:guard`)
- Modify: `docs/STATUS.md` (a "Visual refresh" entry)
- Modify: `TASKS.md` if it lists the refresh

- [ ] **Step 1: Write the records**

Write them in the files' own voice: what was built, where it lives, and how the Commitment report is held still.

- [ ] **Step 2: Full run**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip && npm run budget && SMOKE_DEMO=true npm run smoke && npm run journeys && npm run flows:orders && npm run flows:billing && npm run flows:hr && npm run flows:setup && npm run check:pricing && npm run look:guard`
Expected: all pass. The CSS stays inside the 40 KB gzip budget.

- [ ] **Step 3: Commit** (`Record the visual refresh`)
