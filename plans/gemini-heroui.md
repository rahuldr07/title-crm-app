# Gemini look, HeroUI components, paged tables

Owner request, 29 Nov 2026, on `main` (the Familiar redesign): push the theme towards Google
Gemini, take HeroUI as the model for inputs and every other component, restyle the shadcn
primitives to match, page every table with a footer at its bottom (10, 25 or 50 rows, no
scrolling inside the table), and redesign each screen so no space is left unused.

HeroUI is a reference for shapes and states only. It is not added as a dependency (`TASKS.md`:
no second component library); the kit (`kit.css`) and the wrappers in `src/shared/ui` draw it.

## Decisions

- **Page sizes** are 10, 25 and 50, one choice per person (`tablePrefs`), default 10. A saved 100
  reads as 50. The choice is in the footer ("Rows per page"), not the view menu.
- **Every list table pages, and scrolls inside itself.** `kind="queue"` and the "Show N more"
  cards are gone. A screen's main table fills the room left on the page (`fill`) and its rows
  scroll inside it, under a sticky header, with the footer pinned to the table's bottom edge, so
  the page itself does not scroll (owner, 29 Nov). A table inside a card or beside other content
  is as tall as its page of rows. `paged={false}` stays only on a document's own lines (invoice
  lines) and the gallery.
- **The footer** is one band under the table: the range and total on the left ("1–10 of 76
  orders"), rows per page beside it, and the pager on the right: previous, numbered pages with
  gaps (1 … 4 5 6 … 12), next. It shows whenever the table has rows; the pager and the size
  choice only when there is more than one page at the smallest size.
- **Orders** pages every list view through the server's `offset` (the record path, `p` in the
  URL); the board keeps loading more.
- **Day palette**: warm stone, the owner's pick of five on 30 Nov (it replaced the clean white of
  29 Nov, which read as too pale): a `#F4F2EE` shell, a white canvas, `#F5F3EF` cards, `#E3DFD8` lines, the selected nav `#E3EDFD`, the primary `#0B57D0`, the dark themes `#131314` / `#1E1F20`. Colour is solid
  everywhere: no gradient on any surface, mark or text (owner, 29 Nov, after seeing gradients).
  AA holds (`tests/repo/contrast.test.ts`).
- **Figure tiles**: a `Kpis` strip is a row of solid pastel tiles, one palette hue's `-soft`
  each, cycling blue, violet, teal, amber, pink, green; cards stay the flat `--surface2`.
- **HeroUI shapes**: fields are the flat variant (a filled `--control-fill`, no border, a darker
  fill on hover, the focus ring on focus, 12 px corner); tables are a card with a tinted, rounded
  header row and no row lines; chips, tabs (a pill cursor in a tinted track), menus, popovers and
  dialogs follow. Buttons stay pills (Gemini), with HeroUI's press scale.
- **No gaps**: the frame drops its max widths, side-by-side cards stretch to one height, a card
  grid fills its row, and each screen is checked at 1440 × 900 and 390 px.

## Steps

1. Tables: page sizes, the footer, no inner scroll, Orders on offsets, tests and journeys.
2. Tokens towards Gemini.
3. Kit and primitives after HeroUI, inside the 48 KB CSS budget (replace, never add beside).
4. Screens: the frame, then each route in `scripts/smoke.mjs` at 1440 and 390.
5. Gates, budget, smoke; `docs/STATUS.md`, `web/CLAUDE.md` (invariant 2's table and button
   paragraphs) updated in the same commits.
