# R2 — Data table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every `DataTable` screen gets the approved table: rounded soft look, columns you can resize, a header menu per column, row selection with a bulk bar, keyboard row movement, and a footer with the count, the selection, rows per page and numbered pages.

**Architecture:** One common component that works anywhere: each screen switches parts on or off with a single `features` prop (selection is off unless a screen asks for it; the rest is on). The work lands in the one shared `DataTable` (`web/src/shared/ui/DataTable.tsx`), so the 65 screens that use it change without being touched. The decisions that can be tested without a browser go in a pure helper, `web/src/shared/lib/tableGrid.ts`. Per-person choices (widths, rows per page) join density and column visibility in `tablePrefs.ts`. The look is kit CSS in `kit.css` on tokens only.

**Tech Stack:** React 19, TypeScript, TanStack Table v9 (`@tanstack/react-table` ^9.2.4, already installed), Radix dropdown (`primitives/dropdown-menu`), Tailwind 4, Vitest (node environment), Playwright journeys.

**Spec:** `docs/redesign/data-table-preview.html`. This is the approved preview (artifact https://claude.ai/artifact/J64VMQbH6vMextodTsyiAJ, v4). Open it in a browser. Its look and behaviour are the target, except for the parts this plan scopes out below.

## Scope

**In scope**, drawn from the preview:
- **Look:**
  - the table sits in a rounded well;
  - no lines between rows: a row lights up as a rounded strip on hover, selection and keyboard focus;
  - pill and round controls;
  - round pager buttons;
  - the bulk bar is a pill on the Ink surface.
- **Columns:**
  - drag the right edge to resize;
  - double-click the edge to fit;
  - the edge works from the keyboard too: ←/→ by 16 px;
  - widths are kept per person and per table.
- **Header ⋯ menu:** sort ascending, sort descending, fit width, hide column, reset widths.
- **Selection:** a tick column; Shift-click for a range; a header box that is ticked, mixed or clear; selection survives paging and sorting; it clears when the pill, the search or the rows change.
- **Keyboard:** while the scroll box has focus:
  - ↑/↓ move the row focus;
  - Shift+↑/↓ extends the selection;
  - Space ticks;
  - Enter runs the row's `onClick`;
  - Esc clears the selection.
- **Bulk bar:** "N selected", **Copy** (the selected rows as tab-separated text with a header line, ready to paste into Excel), and ✕ Clear.
- **Footer status line:** "Orders 1–25 of 284 · 3 selected", rows per page (25, 50 or 100, kept per person), and numbered pages with gaps.

**Out of scope**, because they are screen-level or rest on business rules the owner has not decided:
- group-by;
- the peek panel;
- saved-view tabs and KPI pills (the screens' existing pills stay);
- facet popovers;
- per-screen bulk actions such as Assign or Move stage;
- totals that follow the selection.

`footer` stays one node per column, as today.

## Global Constraints

- Work from `web/`. Run every command there.
- **No new dependencies.** TanStack's `rowSelectionFeature`, `columnSizingFeature` and `columnResizingFeature` ship in the installed `@tanstack/table-core`. Use them, or plain state, whichever is shorter.
- **No comments in code.** Commit messages are one short imperative line with no AI tag.
- **Styles:**
  - Colours, radii and shadows are `var()` of tokens. Radii are only `--radius-xs` … `--radius-full`, and shadows only `--shadow-xs` … `--shadow-xl`.
  - No new literal colours.
  - `tests/repo/hygiene.test.ts` and `tests/repo/classes.test.ts` must stay green. Every `tf-*` or `is-*` class used in TSX needs a rule.
- **CSS budget:** raised from 22 KB to 24 KB gzip in `scripts/budget.mjs` (Ruling R2-1 below). The new CSS must stay under 24 KB.
- **Money:** only shows with `can('pricing')`. Copy reads the cells the screen already rendered, so it can never carry a column the screen hid.
- **No refusal toasts.** Copy's success is a toast ("Copied 3 rows"). A clipboard failure is an error toast ("Could not copy — your browser blocked the clipboard."), because it is not a refusal.
- **Prop compatibility:** every existing `DataTableProps` prop keeps its meaning. Callers need no edits.
- **Gates** before each commit:
  - `npm run lint`
  - `npm run typecheck`
  - `npm test`
  - `npm run knip`
  - Task 6 also runs `npm run build && npm run budget` and the journeys against `npm run preview`.

## Rulings

- **R2-1:** The CSS budget rises to 24 KB.
  - Why: 22 KB had about 60 B of headroom, and the user asked for this table on every screen.
  - Cost if wrong: about 2 KB of gzip per first load; a later pass can win it back.
- **R2-2:** Generic bulk actions are only Copy and Clear.
  - Why: Assign, Move stage and Export per screen are business rules (`docs/open-decisions.md`).
  - Cost if wrong: the screens add actions later through a prop.
- **R2-3:** The default page size stays 25, with 50 and 100 offered. `web/CLAUDE.md` §7 changes from "pages at 25" to "pages at 25 by default".

## Review Focus

1. **A table with `paged={false}`** (all rows on one page): no rows-per-page control and no page numbers, but the status line still shows the count and the selection. Pinned by `pageList` tests and the Task 3 step.
2. **A saved width for a column that has since been renamed or removed** must be ignored, not crash, and a width is never below 64 px. Pinned by the `readPrefs` and `clampWidth` tests.
3. **Typing in a cell's input or button** (for example a `raw` cell with a link, or the search box) must not be taken by the table's ↑/↓/Space/Enter keys. Keys act only when the event target is the scroll box itself. Pinned by the `isGridKey` test.
4. **Copy of a cell whose `v` is a React node** (chips, `raw`) must fall back to the cell's `sort` value, then `s`, then empty, never `[object Object]`. Pinned by the `toTsv` test.
5. **Selection after the rows change** (a filter or a new pill): ticked ids no longer in the rows must drop out of the count. Pinned by the `keepSelected` test.

---

### Task 1: Grid helpers and saved preferences

**Files:**
- Create: `web/src/shared/lib/tableGrid.ts`
- Modify: `web/src/shared/ui/tablePrefs.ts`
- Test: `web/tests/lib/tableGrid.test.ts`

**Interfaces:**
- Produces, in `tableGrid.ts`:
  - `export interface TableFeatures { select: boolean; resize: boolean; menu: boolean; keys: boolean; sizes: boolean }` and `featuresOf(given: Partial<TableFeatures> | undefined, paged: boolean): TableFeatures` — defaults `select: false`, `resize: true`, `menu: true`, `keys: true`, `sizes: paged`; a given value wins, except `sizes` is always `false` when `paged` is false.
  - `pageList(index: number, count: number): (number | 'gap')[]`. Zero-based pages: at most 7 entries. Up to 7 pages lists them all. With more:
    - within 3 of either end, it shows a run of 5 at that end, then a gap, then the other end;
    - otherwise it shows the first page, a gap, the current page with one neighbour each side, a gap, and the last page.
  - `clampWidth(px: number): number`, which holds a width between 64 and 640 and rounds it.
  - `fitWidth(widths: number[]): number`, which is `clampWidth(Math.max(...widths) + 24)`, or 64 for an empty list.
  - `rangeIds(ids: string[], from: string, to: string): string[]`, the inclusive run between two ids in list order, whichever comes first. It returns `[to]` when `from` is not in the list.
  - `keepSelected(selected: ReadonlySet<string>, ids: string[]): Set<string>`, which keeps only the ids still present.
  - `isGridKey(e: { key: string; target: unknown; currentTarget: unknown }): boolean`. It is true only when `target === currentTarget` and the key is one of `ArrowUp ArrowDown Home End ' ' Enter Escape`.
  - `cellText(c: { v?: unknown; sort?: string | number; s?: unknown } | undefined): string`. It returns the string or number `v`, else `sort`, else the string `s`, else `''`. Tabs and newlines are turned into spaces.
  - `toTsv(head: string[], rows: string[][]): string`: lines joined by `\n`, cells by `\t`.
- Produces, in `tablePrefs.ts`:
  - `TablePrefs` gains `widths: Record<string, Record<string, number>>` and `size: 25 | 50 | 100 | undefined`.
  - `export const readPrefs = (raw: unknown): TablePrefs`, the old `saved()` parsing. It drops non-number and out-of-range widths and keeps `size` only if it is 25, 50 or 100.
  - `setWidth(table: string, col: string, px: number | undefined)`: `undefined` removes the width.
  - `resetWidths(table: string)`
  - `setSize(size: 25 | 50 | 100)`

- [ ] **Step 1: Write the failing tests** in `web/tests/lib/tableGrid.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { cellText, clampWidth, featuresOf, fitWidth, isGridKey, keepSelected, pageList, rangeIds, toTsv } from '@/shared/lib/tableGrid'
import { readPrefs } from '@/shared/ui/tablePrefs'

describe('pageList', () => {
  it('lists every page when there are few', () => expect(pageList(0, 5)).toEqual([0, 1, 2, 3, 4]))
  it('gaps both sides in the middle', () => expect(pageList(9, 20)).toEqual([0, 'gap', 8, 9, 10, 'gap', 19]))
  it('gaps one side near the start', () => expect(pageList(1, 20)).toEqual([0, 1, 2, 3, 4, 'gap', 19]))
  it('gaps one side near the end', () => expect(pageList(18, 20)).toEqual([0, 'gap', 15, 16, 17, 18, 19]))
  it('is one page for a single page', () => expect(pageList(0, 1)).toEqual([0]))
})

describe('widths', () => {
  it('holds a width between 64 and 640', () => {
    expect(clampWidth(10)).toBe(64)
    expect(clampWidth(900)).toBe(640)
    expect(clampWidth(120.6)).toBe(121)
  })
  it('fits to the widest cell plus padding', () => expect(fitWidth([80, 140, 96])).toBe(164))
  it('fits an empty column to the minimum', () => expect(fitWidth([])).toBe(64))
})

describe('selection', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  it('takes the run between two rows either way', () => {
    expect(rangeIds(ids, 'b', 'd')).toEqual(['b', 'c', 'd'])
    expect(rangeIds(ids, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })
  it('takes only the target when the anchor is gone', () => expect(rangeIds(ids, 'z', 'c')).toEqual(['c']))
  it('drops ticked rows that left the list', () => expect([...keepSelected(new Set(['a', 'x', 'e']), ids)]).toEqual(['a', 'e']))
})

describe('keys', () => {
  const box = {}
  it('acts on the scroll box itself', () => expect(isGridKey({ key: 'ArrowDown', target: box, currentTarget: box })).toBe(true))
  it('leaves keys typed inside a cell alone', () => expect(isGridKey({ key: ' ', target: {}, currentTarget: box })).toBe(false))
  it('ignores other keys', () => expect(isGridKey({ key: 'a', target: box, currentTarget: box })).toBe(false))
})

describe('copy', () => {
  it('reads text, then the sort value, then the sub line', () => {
    expect(cellText({ v: 'Wayne, MI' })).toBe('Wayne, MI')
    expect(cellText({ v: { type: 'span' }, sort: 3.2 })).toBe('3.2')
    expect(cellText({ v: { type: 'span' }, s: 'Typing QC' })).toBe('Typing QC')
    expect(cellText({ v: { type: 'span' } })).toBe('')
    expect(cellText(undefined)).toBe('')
  })
  it('flattens tabs and line breaks', () => expect(cellText({ v: 'a\tb\nc' })).toBe('a b c'))
  it('joins a sheet Excel can paste', () => expect(toTsv(['Order', 'Age'], [['4180119-1', '3.2d']])).toBe('Order\tAge\n4180119-1\t3.2d'))
})

describe('features', () => {
  it('turns everything but selection on by default', () =>
    expect(featuresOf(undefined, true)).toEqual({ select: false, resize: true, menu: true, keys: true, sizes: true }))
  it('lets a screen pick its parts', () =>
    expect(featuresOf({ select: true, resize: false }, true)).toMatchObject({ select: true, resize: false, menu: true }))
  it('offers no page sizes on an unpaged table', () => expect(featuresOf({ sizes: true }, false).sizes).toBe(false))
})

describe('saved table choices', () => {
  it('keeps good widths and a known page size', () => {
    const p = readPrefs({ widths: { t: { Order: 120, Bad: 'x', Tiny: 5 } }, size: 50 })
    expect(p.widths).toEqual({ t: { Order: 120 } })
    expect(p.size).toBe(50)
  })
  it('drops an unknown page size and junk', () => {
    const p = readPrefs({ size: 33, widths: 'no' })
    expect(p.size).toBeUndefined()
    expect(p.widths).toEqual({})
  })
  it('starts empty from nothing', () => expect(readPrefs(null)).toEqual({ density: undefined, columns: {}, widths: {}, size: undefined }))
})
```

- [ ] **Step 2: Run `npx vitest run tests/lib/tableGrid.test.ts`.** Expected: FAIL, because the module `@/shared/lib/tableGrid` is not found.
- [ ] **Step 3: Implement `tableGrid.ts` and the `tablePrefs.ts` changes** with the signatures above.
  - `saved()` becomes `readPrefs(JSON.parse(localStorage.getItem(KEY) ?? 'null'))` inside the existing try.
  - The rule `readPrefs` uses for a good width: a finite number from 64 to 640.
- [ ] **Step 4: Run `npx vitest run tests/lib/tableGrid.test.ts`, then `npm run typecheck && npm run knip`.** Expected: PASS. Knip may flag exports that nothing uses yet; Tasks 3–5 use them, so for this commit only add them to the test import, which already happens.
- [ ] **Step 5: Commit** with `git commit -m "Add the grid helpers and keep table widths and page size"`.

### Task 2: The soft table look

**Files:**
- Modify: `web/src/styles/kit.css` (the `.tf-table*` rules at lines 140–150, 329–342 and 550–557)
- Modify: `web/scripts/budget.mjs` (`css: 22 * KB` → `css: 24 * KB`)

**Interfaces:**
- Produces classes used by Tasks 3–5. Each gets its rule in this task so `classes.test.ts` passes once they are used:
  - `tf-table__grip`, plus `is-on` while dragging;
  - `tf-table__hmenu`;
  - `tf-table__tick`;
  - `tf-tablefoot`;
  - `tf-pages`, and `tf-pages__n` with `aria-current="page"`;
  - `tf-bulk`.
  - The row states are `is-sel` for a selected row and `is-focus` for the keyboard row.

- [ ] **Step 1: Restyle the `.tf-table` rules** to match the spec's "Soft pass" block (the last block of `<style>` in `docs/redesign/data-table-preview.html`), translated to tokens:
  - **The well:** `.tf-table-wrap` keeps `--radius-xl`.
  - **Rows:** `border-collapse: separate; border-spacing: 0 2px`, with no `border-bottom` on body cells. The first and last body cells of a row take `--radius-lg` on their outer corners.
  - **Hover:** `--muted` mixed 40% over `--card`, as today.
  - **Selected:** `tr.is-sel > td` gets `--accent` mixed 60%.
  - **Keyboard row:** `tr.is-focus > td` gets inset `--ring` top and bottom lines, and on the first and last cell the side lines too, written as `box-shadow` with a `--ring` colour.
  - **Header:** `thead th` on `--card` with a `--border` bottom line.
  - **Footer:** `tfoot td` on `--card` with a `--border` top line.
  - **Pinned column:** `.tf-table--pin` keeps its sticky first column and its `--card` background, so pinned cells are not see-through.
  - **The 3 px inset hover edge** on `.is-click:hover > td:first-child` goes; the rounded strip replaces it.
- [ ] **Step 2: Add the rules for the classes in Interfaces.**
  - **Grip:** absolutely placed 10 px strip at the right of `th`, with `cursor: col-resize`. It shows a 1 px `--border` line that becomes 2 px `--primary` on hover, focus or `is-on`. Its `th` needs `position: sticky`, which it already has, so the grip anchors to it.
  - **Header ⋯ menu:** `--radius-full`. It sits at 35% opacity and goes to 1 on `th:hover`, `:focus-visible` and `[aria-expanded=true]`.
  - **Tick column:** `width: 2.75rem`.
  - **Status line:** a flex row that wraps, `--text-13`, `--muted-foreground` text with `b` in `--foreground` mono.
  - **Page numbers:** round `--radius-full` 2rem buttons, mono; the current page is on `--primary` with `--primary-foreground`.
  - **Bulk bar:** `position: fixed`, centred at the bottom with `env(safe-area-inset-bottom)`, `--ink` background, `--ink-foreground` text, `--radius-full`, `--shadow-lg`, `z-index: var(--z-toast)`, or the nearest token below the toaster (read `tokens.css` and pick the one under toasts). Its buttons are `--radius-full` with an `--ink-line` hover.
  - **Motion:** inside `@media (prefers-reduced-motion: no-preference)`, give `.tf-bulk` a 180 ms rise animation, using the existing `--duration-*` and easing tokens.
- [ ] **Step 3: Raise the CSS limit** in `scripts/budget.mjs` to `24 * KB`.
- [ ] **Step 4: Run `npm test && npm run lint && npm run build && npm run budget`.** Expected: all pass, with CSS ≤ 24 KB. Then open `/orders` in `npm run dev`, take a light and a dark screenshot, and compare them with the spec's rows.
- [ ] **Step 5: Commit** with `git commit -m "Give tables the rounded soft look"`.

### Task 3: Footer status, rows per page and numbered pages

**Files:**
- Modify: `web/src/shared/ui/Pager.tsx` (rewrite)
- Modify: `web/src/shared/ui/DataTable.tsx` (the `PAGE` constant, `size` and the `<Pager>` call)

**Interfaces:**
- Consumes `pageList` (Task 1), `setSize` and `useTablePrefs().size` (Task 1).
- Produces:
  ```ts
  Pager(props: {
    index: number; size: number; count: number; total: number; noun: string;
    selected: number; sizes: boolean; onPage: (i: number) => void
  })
  ```
  It renders `<nav className="tf-tablefoot" aria-label={`Pages of ${noun}`}>`. Task 5 passes `selected`.

- [ ] **Step 1: Rewrite `Pager`.**
  - **Hiding:** it returns `null` only when `total === 0`.
  - **Left side:** `{Noun} <b>{from}–{to}</b> of <b>{total}</b>`, plus ` · <b>{selected}</b> selected` when `selected > 0`.
  - **Right side, when `sizes`:**
    - a native `<select>` styled with the kit's small control, labelled "Rows per page", with options 25, 50 and 100, which calls `setSize`;
    - then, when `count > 1`, ← Previous as an icon button with `aria-label="Previous page"`;
    - the `pageList` buttons as `tf-pages__n`, with `aria-label={`Page ${n + 1}`}` and `aria-current="page"` on the current page;
    - a `…` span for each `'gap'`;
    - Next → as an icon button with `aria-label="Next page"`.
  - **Live announcement:** keep the existing `aria-live` sentence.
- [ ] **Step 2: Wire it in `DataTable`.**
  - Set `size = paged ? (prefs.size ?? 25) : Math.max(rows.length, 1)`.
  - Add `features?: Partial<TableFeatures>` to `DataTableProps` and compute `const on = featuresOf(features, paged)` once. Pass `sizes={on.sizes}` and `selected={0}`. Task 5 replaces the 0.
  - Add `size` to `pageKey`, so a new size returns to page 1.
- [ ] **Step 3: Run `npm run typecheck && npm test && npm run lint`.** Expected: PASS. In `npm run dev`, on `/orders`:
  - choose 50, and 50 rows show;
  - reload, and 50 is still chosen;
  - jump to a page by number;
  - on a `paged={false}` table (Payslips' One person tab) the status line shows the count with no page controls.
- [ ] **Step 4: Commit** with `git commit -m "Show numbered pages and rows per page under every table"`.

### Task 4: Resizable columns and the header menu

**Files:**
- Create: `web/src/shared/ui/TableHead.tsx`, which holds the header cell with its sort button, ⋯ menu and grip, moved out of `DataTable.tsx`.
- Modify: `web/src/shared/ui/DataTable.tsx`

**Interfaces:**
- Consumes `clampWidth` and `fitWidth` (Task 1), and `setWidth`, `resetWidths` and `useTablePrefs().widths[prefsKey]` (Task 1).
- Produces:
  ```ts
  HeadCell(props: {
    label: string; width: number | undefined; minWidth: number | undefined;
    sort: false | 'asc' | 'desc' | 'none'; canHide: boolean;
    onSort: (dir: 'asc' | 'desc' | 'toggle') => void; onHide: () => void;
    onWidth: (px: number | undefined) => void; onFit: () => void; onReset: () => void
  })
  ```
  `sort: false` means the column cannot sort.

- [ ] **Step 1: Build `HeadCell` in `TableHead.tsx`.**
  - **Cell:** a `th scope="col"` with `aria-sort`. Its `style` carries `width` and `minWidth` when a width is saved.
  - **Sort button:** the existing `tf-sort` button.
  - **⋯ menu:** a `tf-table__hmenu` button with `aria-label={`${label} column menu`}`, opening the Radix `DropdownMenu` with these items:
    - Sort ascending, Sort descending (both only when sortable);
    - Fit width;
    - Hide column (only when `canHide`);
    - a separator;
    - Reset widths.
  - **Grip:** a `<div role="separator" aria-orientation="vertical" aria-label={`Resize ${label}`} tabIndex={0} className="tf-table__grip">`.
    - **Pointer:** `pointerdown` captures the pointer, and `pointermove` sets a live width of the start width plus dx, through `clampWidth`. `pointerup` saves it with `onWidth`. Add `is-on` while dragging.
    - **Double-click:** `onFit`.
    - **Keys:** ←/→ change the width by 16 px and save it; Enter or Delete calls `onWidth(undefined)`.
    - **Value:** `aria-valuenow` is the width.
- [ ] **Step 2: Use `HeadCell` in `DataTable`.** `HeadCell` gains `resize: boolean` and `menu: boolean`; with `on.resize` false there is no grip and saved widths are ignored, with `on.menu` false there is no ⋯ button.
  - **Table layout:** when any width is saved for this table, set `table-layout: fixed` with an inline style, and give unsized columns their `Col.w` or the measured width.
  - **`onFit`:** measure that column's cells. Use `scrollWidth` of each `td:nth-child(k) > *` and of the header label, via the `box` ref and the shown column's position counting the tick and number columns, and pass the list to `fitWidth`.
  - **`onHide`:** `column.toggleVisibility(false)`, already persisted by `setShown`.
  - **`onReset`:** `resetWidths(prefsKey)`.
  - **The View menu** keeps its column list.
- [ ] **Step 3: Run `npm run typecheck && npm test && npm run lint && npm run knip`.** Expected: PASS. In dev, on `/orders`:
  - drag the Client edge, and the width holds after a reload;
  - double-click it to fit;
  - focus the grip, press → three times, and the width grows by 48;
  - the ⋯ menu's Hide removes the column, and the View menu brings it back;
  - Reset widths restores the defaults.
- [ ] **Step 4: Commit** with `git commit -m "Let people resize and fit table columns from the header"`.

### Task 5: Row selection, keyboard and the bulk bar

**Files:**
- Create: `web/src/shared/ui/BulkBar.tsx`
- Modify: `web/src/shared/ui/DataTable.tsx`

**Interfaces:**
- Consumes `rangeIds`, `keepSelected`, `isGridKey`, `cellText` and `toTsv` (Task 1), and `Pager`'s `selected` (Task 3).
- Produces `BulkBar(props: { count: number; noun: string; onCopy: () => void; onClear: () => void })`. It renders `<div className="tf-bulk" role="region" aria-label={`Selected ${noun}`}>` with:
  - "**{count}** selected";
  - a **Copy** button;
  - a ✕ button with `aria-label="Clear selection"`.
- No new prop: selection is `on.select` from Task 3's `features`, and the keyboard is `on.keys`. With `on.select` false there is no tick column, no bulk bar and Space/Shift do nothing; with `on.keys` false the scroll box takes no row keys.

- [ ] **Step 1: Add selection state to `DataTable`.**
  - **State:** `const [picked, setPicked] = useState<Set<string>>(new Set())` and `const [anchor, setAnchor] = useState<string>()`. Derive `const live = keepSelected(picked, filteredIds)`, where `filteredIds` are the ids of `table.getFilteredRowModel().rows`.
  - **Tick column:** a first `th`/`td` with class `tf-table__tick`. The header box uses the kit `Checkbox` with label `Select all ${matched} ${noun}`:
    - it shows checked when every filtered row is picked, and mixed (`aria-checked="mixed"`) when some are;
    - clicking it ticks every filtered row, on all pages, or clears them.
  - **Row boxes:** each row's box is labelled `Select ${r.label ?? r.id}`. A click toggles the row. Shift-click picks `rangeIds(pageIds, anchor, r.id)`. Each click sets `anchor`.
  - **Row state:** a row in `live` gets `is-sel` and `aria-selected="true"`. The table gets `aria-multiselectable="true"`.
  - **Clicks:** clicking a box must not fire the row's `onClick`, so stop propagation on the tick `td`.
  - **Pinned column:** when a tick column shows, the pinned column moves to the second column. Reuse the `tf-table--num` pinning rules, giving the tick column the same 2.75rem as the number column. If `numbered` is also set, the order is tick, then #, then the first data column; pin only the tick column there.
- [ ] **Step 2: Add the keyboard on the scroll box `div` (`box`).**
  - Keep `const [cursor, setCursor] = useState<number>()`, an index into `pageRows`.
  - `onKeyDown` returns early unless `isGridKey(e)`, then `preventDefault()`.
    - ↑/↓ move the cursor within the page, and Home/End jump to its ends.
    - With Shift held, the move also picks `rangeIds` from `anchor`.
    - Space toggles the cursor row.
    - Enter calls the cursor row's `onClick`.
    - Esc clears `picked`.
  - The cursor row gets `is-focus` and is scrolled into view with `scrollIntoView({ block: 'nearest' })`.
  - An `aria-live="polite"` line says "Row {n} of {pageRows.length}: {label}" when the cursor moves.
  - The scroll box's `aria-label` becomes `${noun}. Arrow keys move, Space selects, Enter opens.`
- [ ] **Step 3: Build `BulkBar` and wire it in.**
  - It shows when `live.size > 0`.
  - **`onCopy`:** builds `toTsv` from the shown columns' labels and, for each picked row in table order, `cellText(r.c[i])` for each shown column. It calls `navigator.clipboard.writeText` inside the click.
    - On success: `toast({ tone: 'ok', title: `Copied ${n} ${noun}` })`.
    - On rejection: `toast({ tone: 'err', title: 'Could not copy', body: 'Your browser blocked the clipboard.' })`.
    - Use the toast call the codebase already uses; `grep -rn "toast({" src/shared` shows its exact shape.
  - **Pager:** pass `selected={live.size}`.
- [ ] **Step 3b: Switch selection on** where people work through lists of records: `features={{ select: true }}` on `src/features/production/orders/OrdersPage.tsx` and `src/features/production/my-work/MyQueue.tsx`. Every other screen keeps the defaults.
- [ ] **Step 4: Run `npm run typecheck && npm test && npm run lint && npm run knip`.** Expected: PASS. In dev, on `/orders`:
  - a screen without `select` (Payslips) shows no tick column
  - tick two rows, and the bar says "2 selected" and the status says "· 2 selected";
  - Copy, then paste into a text editor: a header line plus two tab-separated lines;
  - Shift-click picks a range;
  - the header box selects all matching rows across pages;
  - focus the table and press ↓ ↓ Space Enter, and the order opens;
  - typing in the search box does not move rows;
  - changing a pill drops picks that are no longer shown.
- [ ] **Step 5: Commit** with `git commit -m "Let people select table rows and copy them"`.

### Task 6: Journeys, rules and status

**Files:**
- Modify: `web/scripts/journeys.mjs`, adding an admin step on `/orders`.
- Modify: `web/CLAUDE.md` §7 (the DataTable bullet).
- Modify: `docs/STATUS.md`.

- [ ] **Step 1: Add the journey.** In the `admin` journey, after it reaches `/orders`, check each of these with `expect(...)`, named in plain words like the existing ones:
  1. Focus the `Resize Client` separator and press `ArrowRight` twice. Its `aria-valuenow` grows by 32.
  2. Tick the first two `Select …` checkboxes. A region `Selected orders` contains "2 selected".
  3. Choose 50 in `Rows per page`. The status line says "1–50".
  4. Press `Escape` with the table focused. The region is gone.
- [ ] **Step 2: Update `web/CLAUDE.md` §7's DataTable bullet** in its own voice. It should cover:
  - pages at 25 by default, with 25/50/100 per person;
  - widths per person through the grip and the header menu;
  - selection, with Copy as the only generic bulk action;
  - the keyboard;
  - the `features` prop: `select`, `resize`, `menu`, `keys`, `sizes`, their defaults, and that a screen switches on only what it needs.
  Say the CSS budget is now 24 KB, both in §2's last paragraph and in the gates list if it names 22.
- [ ] **Step 3: Update `docs/STATUS.md`:** add a dated line (2026-11-03) for the table rebuild with the rulings R2-1 to R2-3, and list the out-of-scope items as next candidates. Per-screen bulk actions wait on the owner.
- [ ] **Step 4: Run all the gates.**
  - `npm run lint && npm run typecheck && npm test && npm run knip && npm run build && npm run budget`
  - then `npm run preview` in the background and `npm run smoke && npm run check:pricing && npm run journeys`.
  - Expected: all pass.
- [ ] **Step 5: Commit** with `git commit -m "Check the table in the journeys and note it in the rules"`. Move this plan to `.superpowers/archive/plans/`.
