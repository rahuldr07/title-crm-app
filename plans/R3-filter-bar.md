# R3 — Balanced filter bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Every screen's filter bar follows the approved "Balanced" option. Dropdown filters that are not set are tucked behind one **+ Filter** button, set ones stay on the bar as chips, quick buttons stay out, and waiting stages with nothing in them fold into "+N empty".

**Architecture:** The behaviour lives in the shared `FilterBar` and `StagePipeline` (`web/src/shared/ui/FilterBar.tsx`), so all 22 filter screens get it without edits. Orders is the one screen that also trims its own filters, as the user chose.

**Tech Stack:** React 19, TypeScript, kit CSS on tokens, Playwright journeys.

**Spec:** the approved preview https://claude.ai/artifact/CWpSyNxVrWidKCUPJuNua6 ("Balanced"), kept at `docs/redesign/filters-preview.html`.

## Global Constraints

- Work from `web/`. No new dependencies, no comments in code, and only tokens in CSS.
- Commit messages are one short imperative line.
- **What hides:** only dropdown filters hide. A dropdown filter is a `Combobox facet` (`.tf-facet`), or an element marked `data-facet`.
  - Quick buttons (`Pill`), `Seg`, `Select` and date pickers in a screen's `facets` stay visible, unless marked `data-facet`.
  - A filter that has a value (`data-on`) never hides.
- **When the button shows:** **+ Filter** appears only when a bar has 3 or more dropdown filters. With 1 or 2, they stay out as they are today, so small screens gain no extra click.
- **Gates:** lint, typecheck, test, knip, build, budget (CSS ≤ 24 KB), check:pricing and journeys. Smoke keeps only its 3 known failures.

## Rulings

- **R3-1:** The generic bar expands in place (**+ Filter** reveals the hidden dropdowns in the same row) instead of the preview's two-level menu.
  - Why: the screens pass ready-made filter controls, and a menu would need every screen rewritten as data.
  - Cost if wrong: one more row shows while open.
- **R3-2:** Chips for set filters are the existing solid `Combobox facet` (label | value). There is no ✕ on each chip, because a button can't sit inside a button. Removing a filter happens in its list, or with **Clear all**.
  - Cost if wrong: one more click to drop a single filter.
- **R3-3:** Orders drops "At risk" and "On track" from its status buttons, and removes the Department and Stage owner filters. Staff is renamed "Assigned to". The due-date box becomes a hidden filter shown with the others.
  - Why: this is the approved Balanced option.
  - Old links holding `pill=risk|open`, `dept` or `own` still filter as before. Only the controls are removed.

## Review Focus

1. **A bar with 3 or more dropdowns where one is already set from the URL:** that chip shows without opening **+ Filter**.
2. **Clear all collapses the bar:** after clearing, the hidden dropdowns are hidden again.
3. **Keyboard:** **+ Filter** is a real button with `aria-expanded`. Tab reaches every revealed dropdown.
4. **Phone width (420 px):** the bar wraps with no sideways scroll.
5. **A waiting stage that has a filter set but 0 orders** stays visible, as today.

---

### Task 1: The bar and the pipeline

**Files:**
- Modify: `web/src/shared/ui/FilterBar.tsx` (`FilterBar`, `StagePipeline`)
- Modify: `web/src/styles/kit.css`
- Copy: the preview → `docs/redesign/filters-preview.html`

- [ ] **`FilterBar`:**
  - Wrap `facets` in `<div className="tf-filterbar__facets" data-open={open || undefined}>`.
  - After render, count `.tf-facet, [data-facet]` inside it (`useLayoutEffect` plus state). With `count >= 3`, render a button before the facets: `+ Filter` when closed, `Hide filters` when open, with `aria-expanded`, and with `· n` when n hidden filters are set.
  - CSS: `.tf-filterbar__facets { display: contents }`. While collapsed and `data-tucked` (count ≥ 3), `:is(.tf-facet, [data-facet]):not([data-on])` hides.
  - **Clear all** also sets `open` to false.
- [ ] **`StagePipeline`:** replace the "…: none" line with a dashed `tf-stage` button, "+N empty". It shows the empty waiting tiles (disabled, as now) and turns into "Hide empty". Remove `.tf-pipe__rest`.
- [ ] **Verify:**
  - `npm run typecheck && npm run lint && npm test`.
  - In dev, check Leave, Loans, Attendance and Counties: with fewer than 3 dropdowns nothing changes; with 3 or more, **+ Filter** works.
- [ ] **Commit:** "Tuck unused filters behind one Filter button"

### Task 2: Orders follows Balanced

**Files:** `web/src/features/production/orders/OrdersPage.tsx`

- [ ] **Status buttons:** All, Late (`late`), Due soon (`soon`), Delivered (`done`).
- [ ] **Filters:**
  - Remove the Department and Stage owner `Combobox`es, but keep their URL params working.
  - Rename Staff to "Assigned to", with options from the whole roster rather than one department.
  - Wrap the `DatePicker` in `<span data-facet data-on={dueDate !== 'all' ? '' : undefined} className="contents">`.
- [ ] **Verify:** in dev, Orders shows search, **+ Filter** and 4 status buttons. **+ Filter** reveals Client, Product, Assigned to, County, Due and Due date. Picking a client leaves its chip out after closing.
- [ ] **Commit:** "Trim the Orders filters to the balanced set"

### Task 3: Journeys, rules, status

- [ ] **`scripts/journeys.mjs`:** in the admin Orders step, check four things:
  - County is not visible;
  - **+ Filter** shows County;
  - picking a client keeps "Client" visible after **Hide filters**;
  - **Clear all** hides it again.
- [ ] **`web/CLAUDE.md`:** add the filter-bar rule (what hides, the threshold of 3, `data-facet`).
- [ ] **`docs/STATUS.md`:** add a dated line.
- [ ] **Run all gates**, commit "Check the filter bar in the journeys and note it", and archive this plan.
