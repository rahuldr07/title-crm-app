# Visual refresh: design (v2, navy header)

Date: 17 Nov 2026 · Status: direction chosen by the owner, nothing built · Scope: every screen in `web/` except the Commitment report

Mockups:

- Whole pages, desktop and phone: https://claude.ai/artifact/Uv4sHt8ZfnJZZkWNTWH3oS (latest version: six pages in direction B)
- The orders redesign in the same look: https://claude.ai/artifact/BH2H8UggiA7ZA8nvUfjkry (see `2026-11-17-order-page-redesign-design.md`)

## 1. What the owner decided

- The colours to use are the ones of the shared `DataTable` (`web/src/shared/ui/DataTable.tsx`, `kit.css` `--th-bg` / `--th-rule`): the navy sidebar, the header band (primary 13% on card) with its line (primary 34%), white rows, the coloured stage rings and the status dots. No new palette. Version 1 (cobalt #1d4fd7 and gold #f6b21b, new stage colours) was rejected and is dropped.
- Direction **B · Navy header**, chosen over A (crisp white) and C (soft blue): each page opens on a navy gradient band that matches the sidebar, holding the page title, its figures and its tabs. Content below stays white in the DataTable look.
- Ease of use, phone layouts and a very good UI matter more than decoration.
- **The Commitment report (`src/features/production/commitment/`) is not touched**, by this refresh or the orders redesign.
- Forms and fields get a new look (section 4).

## 2. Constraints from `web/CLAUDE.md`

- Colours change through tokens in `tokens.css`; the kit draws with tokens; no literal colours in components.
- No grey text, nothing under 12 px, sizes from the scale, seven radii, five shadows.
- WCAG 2.2 AA in light and dark (`npm run smoke` runs axe); `tests/repo/contrast.test.ts` holds the pairs.
- Screens use shared components only; each change below lands in a shared component or the kit, so every page picks it up.
- Stage colours stay company data (Company › Workflow) and keep being editable.

## 3. The changes

| # | Change | Where it lands |
| --- | --- | --- |
| 1 | **Page header band.** `PageHead` gains a banded variant: navy gradient (`#0f2240 → #1f4e8c`, dark `#08111f → #173761`), white title, soft-blue subtitle and crumb, see-through secondary buttons, the main action solid white. Figures and tabs can sit inside it. | `PageHead.tsx`, new tokens `--hero`, `--hero-foreground`, `--hero-soft`, `--hero-glass`, `--hero-glass-line` (today's `--hero-gradient` is the starting point) |
| 2 | **Figure strip.** A row of `Kpi` tiles inside the band becomes one white strip, each figure with a 4 px colour cap (stage or tone colour); an attention tile (past due) is filled red. A tile can be a link to the list behind it. | `Kpi.tsx` (`Kpis` strip variant, `cap` prop, `to` prop) |
| 3 | **Tabs in the band.** The selected tab is white and joins the page below; counts sit in small pills. Elsewhere the selected tab, segment or pill is a navy fill. | `Tabs.tsx` (`Tabs`, `Seg`), `QuickViews` |
| 4 | **Panels look like the table.** `CardHead` gets the table's header band and line, so a card reads like a DataTable. | `Card.tsx`, `kit.css` `tf-panel__head` |
| 5 | **Stage colour wherever a stage shows.** The rings from the table's Stage column are used on the order page's stage tracker, the board's column heads, My work and Assignment; a stage tracker card on the band is see-through, the current one solid white. | `Chip` / status glyph, `Kanban` column head, the order page rail |
| 6 | **Late rows.** A late row is tinted red with a 3 px red left edge, in every table. | `kit.css` `tf-table tr.is-flagged` |
| 7 | **"Working now" card.** On My work the order being worked sits in a navy card with the live timer, Pause, Open and the Finish button. | My work page, using `WorkButton` |
| 8 | **Sidebar.** The selected item gets a light left edge and bolder text. | `Sidebar` nav item |
| 9 | **Settings layout.** Settings pages get a section list on the left (a chip strip on a phone), banded sections and a sticky save bar (`DraftBar`). | Company pages, `DraftBar` |

## 4. Forms and fields

Shown working in the colour-and-forms version of the refresh mockup.

- Fields are 42 px tall, label on top (13 px, bold), an "Optional" tag where it applies, help underneath (12 px).
- A unit sits inside the box as an add-on: `$`, `%`, `IST`, `ET`, `h`.
- Border `--input`-family token, hover darker, focus: accent border plus a 3 px ring.
- An error turns the border red with a ring and says what to fix under the field ("Over the $25.00 limit. It will go to Fee approval.").
- A value set for you is a dashed, filled box with a line saying why.
- Choices with consequences are cards (leave kind with the balance on each); on/off is a switch; a select has its own arrow.
- A form ends in an action band; on a phone the buttons are full width and stay at the bottom.
- A live summary (days, left after, unpaid; budgets adding to 100%) updates as the person types.

These land in `Form.tsx`, `Controls.tsx` (`Input`, `Select`, `Textarea`, `Checkbox`), `fieldContext.ts` and `kit.css`; react-hook-form and the zod schemas stay as they are.

## 5. Phone

- Below 860 px the sidebar gives way to the bottom nav (already `BottomNav` below 820 px; keep one breakpoint).
- The top bar shows the page name only.
- Figures, tabs and the stage tracker scroll sideways with snap instead of stacking.
- Table rows become cards (`DataTable mobile="cards"`), late ones tinted.
- The main action of a page sits in a bar above the bottom nav; buttons are at least 44 px.
- No page scrolls sideways.

## 6. Build order

1. Tokens: the hero tokens and their dark values; contrast pairs added to `contrast.test.ts`.
2. Kit: card head band, late row edge, field styles, tab and segment states.
3. Shared components: `PageHead` band variant, `Kpi` strip, `Tabs`, `Card`, form controls, sidebar.
4. Pages, one navigation group at a time: Production (Dashboard, My work, Orders and the order page with the orders redesign), then Business, HRMS, Reports, Company and settings. The Commitment report is skipped.
5. Gates after each step: lint, typecheck, knip, test, build; then smoke (light, dark, 420 px), journeys, the `flows:*` scripts and `check:pricing`.

## 7. Open

- None for the look. The orders redesign's open items are in its own document.
