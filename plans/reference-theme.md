# Reference theme

Apply the look of `Title_CRM_Reports_Simplified.html` (the owner's reference, 25 Nov 2026) to the
whole front end, on branch `newchanges`. Look only: no screen, option, route, write, rule or data
changes; nothing in `domain/`, `data/`, `web/server`, `backend/` or `contracts/`.

## Owner's rulings (25 Nov)

- Day takes the reference's colours. The other six themes keep their colours and take the shared
  shapes, type and spacing; no theme is removed.
- The Commitment report stays frozen (`classic.css`, `look:guard` 18 of 18).
- Inter is vendored (OFL, `@fontsource-variable/inter` 5.3.0, Latin and Latin Extended variable
  files) and replaces Google Sans Flex; Roboto Mono stays for figures.
- Local commits on `newchanges` only. Nothing is pushed, merged or deployed without the owner's yes;
  a hosted preview is asked for separately, naming the host.

## The reference, as tokens

| Reference | Token or rule |
| --- | --- |
| shell `#f0f4fa`, page sheet white, border `#e6ebf3`, 16 px corner | `--background`, `--card`, `.tf-column`, `--radius-sheet` 16 |
| ink `#18243a`, meta `#647187` | `--foreground`, `--ink2` |
| primary `#0861e7`, hover `#004ec5`, soft `#e0ebff` / `#075bd8` | `--primary`, `--accent-soft`, `--accent-text` |
| table head `#f3f6fb`, row hover `#f6f9ff`, nav hover `#e1eaf8` | `--surface2`, `--surface3` |
| tags and metric tints (blue, green, purple, amber, red, teal, gray) | the state and hue trios |
| buttons and fields 8 px, cards and panels 12, dialog 14, chips and tags round | `--radius-ctl` 8, `--radius-card` 12, `--radius-dialog` 16, buttons on `ctl` |
| Inter 14 px body, h1 27 semibold tight, h2 17, small 12 | `--font-sans`, body `--text-sm`, `.tf-page-title`, `.tf-heading` |
| sidebar 222 px, filled-blue current item, uppercase group labels, company card | `.tf-sidebar*`, `.tf-nav-item` |
| top bar 64 px on the shell colour with a rule under it | `.tf-topbar`, `--topbar-height` |
| metric tiles: tinted card, icon square, 25 px figure | `.tf-kpi*` / figures |
| underline tabs (3 px), pill chips, grey table head, navy toast, soft dialog backdrop | the kit families |

## Where the reference gives way to the hard floors

- Field and control borders stay at 3:1 against the card (WCAG 1.4.11); the reference's `#d6dfed` is
  about 1.3:1. They take the reference's blue-grey family, darker.
- Touch targets stay 44 px on touch and under 640 px; the desktop control height is the reference's 40.
- Weights stay three (400, 500, 600); the reference's 650 to 750 headings draw at 600.
- Every colour pair stays AA in `contrast.test.ts`.

## Steps

1. Tokens: Day palette, radii, the font, body size, shadows, scrim.
2. Kit families: buttons, fields, cards and panels, figures, tabs and chips, tables, badges, banners,
   dialogs, toasts, menus, board.
3. Shell: sidebar, top bar, sheet, page head.
4. Slice check: Overview and Reports at 1440 and 420 px in Day, shown to the owner.
5. Every screen: walk each route at 1440 and 420 px in Day and one dark theme, fix what the kit
   does not reach.
6. Gates: lint, typecheck, test (no new failures beyond the four on `main`), build, knip, budget,
   look:guard, smoke, journeys, flows.
7. Preview: local first; a hosted link only on the owner's yes.

## Baseline on `main` (ca8729fc), before any change

- typecheck and lint pass; vitest 4 files fail of 169 (`dates`, `gallery`, `hygiene`,
  `legacyNames`).
