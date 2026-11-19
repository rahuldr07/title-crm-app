# UI redesign step 2: Kit and shared components Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redraw the kit and every shared wrapper in direction A so every existing screen picks the look up unchanged in behaviour, port the `DataTable`, add the shared pieces steps 4 to 6 compose, and retire step 1's alias block.

**Architecture:** `kit.css` is rewritten one component family at a time under the class names the wrappers already emit, so wrappers keep their DOM and props. Every new rule carries one guard selector that keeps it out of the Commitment report; the report reads a frozen copy of today's rules in a fourth sheet, `classic.css`. Once the kit draws with step 1's carriers, a mechanical rename moves the screens' utilities to the new names and the alias block is deleted, with a small reverse map left inside the classic block.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind 4 (`@theme inline`), TanStack Table, dnd-kit, vitest (node), Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-18-ui-redesign-design.md` (sections 6, 8, 9, 10). Step 1: `plans/ui-redesign-1-foundations.md` (its "Contract for steps 2 and 3" is the only thing consumed from it). Look reference: `docs/redesign/ui-2026-11/base/{components.css,datatable.js,base.js,README.md}`, `docs/redesign/ui-2026-11/mockups/foundations.html` (Components, DataTable, Shell views), and for the new pieces `mockups/{staff-qc,lead-team,business-settings}.html`. House rules: `web/CLAUDE.md`.

**Order:** after step 1 and before step 3 (1 → 2 → 3, never side by side). What this plan owns where it met the other two is in "Cross-plan rulings" in `plans/ui-redesign-1-foundations.md`.

All paths below are under `web/` and all commands run from `web/`, unless they start with `docs/` or `plans/`.

## Global Constraints

- No comments in code or CSS. Tokens only: no literal colour, radius, shadow or px font size in a rule or component (a border width, a dot size, a unitless line height and a `color-mix()` of two tokens are fine). Layers and file limits as `web/CLAUDE.md` section 7 (component 400 lines, `.ts` module 300).
- Every public prop and behaviour of every wrapper in `src/shared/ui` stays, except the ones the Ledger lists (rulings 6 and 7). No file under `src/features/**` changes except by Task 12's rename table, the callers Ledger 6 names, an `is-late` class literal Task 7 deletes, and the Appearance page in Task 13.
- `src/features/production/commitment/` is never edited. `npm run look:guard` prints `12 of 12 unchanged` after every task. Never `--save`.
- The guard, exactly: `G` = `:not([data-look="classic"], [data-look="classic"] *)`. Every comma part of every selector in `kit.css` carries `G` on its subject, before any pseudo-element. The classic scope, exactly: `C` = `:is([data-look="classic"], [data-look="classic"] *)`.
- Wrappers the report renders keep their DOM and class names: `Card`, `CardHead`, `CardBody`, `Zone`, `Tabs`, `PageHead`, `List`, `ListItem`, `Note`, `Field`, `Fields`, `Fault`, `Input`, `Select`, `Textarea`, `Chip`, `Btn`, `LinkButton`, and what they import. A JSX change there is gated by `useLook() === 'classic'` or proved by `look:guard`.
- Colour rules of spec section 6: accent only for the one primary action, selection, progress and links; red, amber and green only in pills, counts and bars, always with a word; two inks (`--foreground`, `--ink2`) and `--placeholder`; no tinted header, no coloured edge or stripe; a line at rest, a shadow only on what floats (`--shadow-float`) or is modal (`--shadow-modal`).
- Every target is `--touch-target` (44 px); a smaller control extends its hit area with a pseudo-element. Nothing under `--text-xs`. Weights 400, 500, 600 only.
- Budgets: CSS 40 KB gzip, initial JS 260 KB, CLS 0.05 (`npm run budget`). New components stay out of the initial chunk unless the shell imports them.
- **Gate A** (after every task): `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`.
- **Gate B** (after every task, with `npm run preview &` on the fresh build): `npm run look:guard && npm run smoke && npm run budget`. `SMOKE_THEMES=day,night,contrast` narrows a fix loop; the last run of a task is all seven.
- **Gate C** (Tasks 7, 8, 12, 14): `npm run journeys && npm run check:pricing && npm run flows:orders && npm run flows:billing && npm run flows:hr && npm run flows:setup`. A script that walks a renamed control changes in the same commit.
- A contrast failure is fixed by repointing to a pair in `PAIRS` (`tests/repo/contrast.test.ts`); a new pair is added to the test first and must pass in all seven themes.
- Commits: one short imperative line, no body, no AI tag. Stage named paths only. Do not push.
- Models (spec section 10): Fable implements the look tasks, Opus the mechanical ones (Tasks 1, 12, 14); the reviewer is the other model.

## Review Focus

1. A popup opened inside the Commitment report (a `Select` list, a tooltip, a dialog): the popup root carries `data-look` itself, so it must draw wholly classic, not half new. Test in Task 1 (`G` and `C` both name the element and its descendants).
2. A company status colour that is grey, missing, or not a 6-digit hex: `Status` draws the neutral pill and never throws. Test in Task 2 (`hueOf`).
3. A sideways-scrolling table with the "More columns" cue showing: a click anywhere on a row opens the row. Tests in Task 7 (the cue's rules, and a journey that clicks under it).
4. Chart data that is zero, negative, `NaN`, above its maximum, or all zero: bars clamp to 0–100 %, nothing prints `NaN`, the chart keeps its label. Test in Task 11 (`share`).
5. Long names, Large text, Compact density and a 420 px screen together: no new piece pushes the page sideways. Test in Task 13 (long-text specimens in the gallery, and the gallery audit with `data-text="large"`).

## Contract for steps 3 to 6

Tasks 2 to 11 produce this. Screens compose these and style nothing themselves beyond a utility on a token.

**New tokens** (`tokens.css`, `:root`): `--btn-h-sm: 2.25rem`, `--peek-w: 27.5rem`. `--sidebar-width` stays `16rem` here: step 3 widens it with the rest of the shell's geometry. Everything else is step 1's contract. After Task 12 the legacy names are gone; `tests/repo/legacyNames.test.ts` fails on any of them in `src/`.

**New components** (all in `src/shared/ui`, presentational, no domain import unless said):

```ts
// Steps.tsx — a monthly checklist (Billing, Payroll)
export type StepState = 'done' | 'now' | 'todo'
export interface Step { id: string; title: string; tag?: string; text: ReactNode; state: StepState; body?: ReactNode; keep?: boolean; action?: ReactNode; undo?: ReactNode }
export function Steps(p: { label: string; steps: Step[] }): ReactNode

// SettingsLayout.tsx — the one Settings page
export interface SettingsGroup { label: string; items: readonly { id: string; label: string }[] }
export function SettingsLayout(p: { groups: readonly SettingsGroup[]; current: string; onPick: (id: string) => void; children: ReactNode }): ReactNode
export function SettingsSection(p: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }): ReactNode

// RequestCard.tsx — My requests, Approvals
export interface RequestStatus { kind: ChipKind; label: string }
export function RequestCard(p: { kind: string; status: RequestStatus; fact: ReactNode; action?: ReactNode }): ReactNode
export function ApprovalCard(p: { who: string; kind: string; status?: RequestStatus; fact: ReactNode; facts?: readonly (readonly [string, ReactNode])[]; note?: { from: string; text: ReactNode }; actions?: ReactNode; own?: string }): ReactNode
export function DecidedRow(p: { outcome: 'approved' | 'declined'; children: ReactNode }): ReactNode

// ActivityFeed.tsx — order activity, prospect activity, invoice history
export interface FeedEntry { id: string; who: string | null; text: ReactNode; quote?: ReactNode; when: ReactNode; kind?: 'move' | 'note' | 'charge' | 'waiting' | 'rating'; action?: ReactNode }
export function ActivityFeed(p: { label: string; entries: FeedEntry[]; empty: string }): ReactNode
export function Composer(p: { label: string; placeholder?: string; send: string; onSend: (text: string) => Promise<string | null> }): ReactNode

// BarCharts.tsx — Overview, Team, Reports
export type BarTone = 'accent' | 'carry' | 'rest' | HueName
export interface BarSeg { tone: BarTone; value: number }
export interface BarListRow { id: string; label: ReactNode; sub?: ReactNode; segs: BarSeg[]; mark?: number; value: ReactNode; valueSub?: ReactNode }
export function BarList(p: { label: string; rows: BarListRow[]; max: number }): ReactNode
export function ColumnChart(p: { label: string; series: readonly { name: string; tone: BarTone }[]; groups: readonly { x: string; values: number[] }[]; format?: (v: number) => string; short?: boolean }): ReactNode
export function StackBar(p: { label: string; parts: readonly { name: string; tone: BarTone; value: number; text: string }[] }): ReactNode
export function Legend(p: { items: readonly { name: string; tone: BarTone | 'mark' }[] }): ReactNode

// clock/PunchClock.tsx — My time, My work
export function PunchClock(p: { status: { kind: ChipKind; label: string }; shift: string; figure: string; unit?: string; actions: ReactNode; facts: readonly (readonly [string, ReactNode])[]; zone: 'IST'; children?: ReactNode }): ReactNode

// WorkingCard.tsx — My work, the order page
export function WorkingCard(p: { label: string; stage?: ReactNode; state?: ReactNode; children: ReactNode; due?: { label: string; value: ReactNode; lines?: readonly ReactNode[] }; actions?: ReactNode }): ReactNode

// Paper.tsx — invoice, payslip
export function Paper(p: { mark?: string; children: ReactNode }): ReactNode
export function PaperHead(p: { children: ReactNode; aside?: ReactNode }): ReactNode
```

```ts
// src/shared/lib/hue.ts
export const HUES = ['blue', 'violet', 'teal', 'pink', 'amber', 'green'] as const
export type HueName = (typeof HUES)[number]
export const HUE_HEX: Record<HueName, string>
export function hueOf(hex: string | null | undefined): HueName | null
// src/shared/lib/share.ts
export function share(value: number, max: number): number
```

**Changed wrappers** (everything not listed keeps its signature):

| Wrapper | Change |
| --- | --- |
| `Btn`, `Press` | `variant` gains `'danger'` (the filled red, for a confirmed loss). `destructive` is the quiet red outline. `secondary` is tonal. `inverse` and `hero` stay as names and draw as `ghost` and `primary`. Sizes: `sm` 36 px, `md` 44, `lg` 56, `icon` a 44 px circle. |
| `Card` | `outline?: boolean`: a hairline box with no fill, for a list of rows inside a card. Default is the tonal fill, no border, no shadow. |
| `Empty` | `good?: boolean`: the ring in the success pair, for "nothing left to do". |
| `Avatar` | `state?: 'in' | 'break' | 'off'` (the presence dot) and `big?: boolean` (56 px). |
| `DataTable`, `MatrixTable` | `density` prop removed (Ledger 6). Row height is the person's (`data-density`). |
| `DataRow.tone` | `'late'` draws nothing (the Late pill says it); `'waiting'` is the `--surface2` fill. |
| `PageHead` | `band` keeps its layout (a `<header>`, tabs and figures inside the head) and draws no band. |
| `Kpis`, `Kpi` | Always the figure strip (hairlines, no boxes). `tone` colours the value like `valueTone`. |
| `Status` | Same props; draws the nearest palette hue of the company's hex (`hueOf`), neutral when there is none. |
| `Pill` | Same props; a kit class (`tf-chip`) instead of utilities. |
| `PunchCard` | Same props; renders through `PunchClock`. |

## File map

| File | Change |
| --- | --- |
| `src/styles/classic.css` | new, frozen (T1) |
| `src/styles/kit.css` | rewritten by family (T2–T11), last legacy names out (T12) |
| `src/styles/index.css` | import of `classic.css` (T1); body size (T2); app-own rules (T8); `@theme` map trimmed (T12) |
| `src/styles/tokens.css` | two tokens (T2, T5); alias block out, reverse map in (T12) |
| `tests/repo/kitGuard.test.ts`, `tests/repo/legacyNames.test.ts`, `tests/repo/gallery.test.ts` | new (T1, T12, T13) |
| `tests/repo/{classes,foundation-kit,statusPill,hygiene,contrast}.test.ts` | updated as each family moves |
| `tests/lib/{hue,share}.test.ts` | new (T2, T11) |
| `src/shared/lib/{hue,share}.ts` | new (T2, T11) |
| `src/shared/ui/*.tsx`, `primitives/*.tsx` | classes and the listed prop changes (T2–T7) |
| `src/shared/ui/{Steps,SettingsLayout,Paper,RequestCard,ActivityFeed,BarCharts,WorkingCard}.tsx`, `clock/PunchClock.tsx` | new (T9–T11) |
| `src/shared/hooks/useHeadLifted.ts` | deleted (T7) |
| `src/app/sheet/*`, `src/app/Gallery.tsx` | every piece, every state (T13) |
| `scripts/{smoke,journeys}.mjs` | `SMOKE_ROUTES` (T13), the cue journey (T7) |
| `web/CLAUDE.md`, `docs/STATUS.md` | T14 |

## Name map: the reference base to the product

`components.css` is ported under these names. Phone rules written as `[data-device=phone] X` become `@media (max-width: 639.98px) { X }`.

| Base | Product |
| --- | --- |
| `--bg` | `--background` |
| `--surface`, `--sheet` | `--card` |
| `--card`, `--surface2` | `--surface2` |
| `--surface3`, `--control`, `--edge`, `--bw`, `--link-deco`, `--ink2`, `--accent-soft`, `--accent-text`, `--state`, `--state-strong`, `--scrim`, `--shadow-float`, `--shadow-modal` | same name |
| `--line` | `--border` |
| `--ink` | `--foreground` |
| `--accent`, `--on-accent`, `--focus` | `--primary`, `--primary-foreground`, `--ring` |
| `--danger` (and `warning`, `success`, `info`) | `--danger-solid`; `-soft` and `-text` keep their suffix |
| `--st1` … `--st6` | `--hue-blue`, `-violet`, `-teal`, `-pink`, `-amber`, `-green` + `-solid`; `-soft` and `-text` keep their suffix |
| `--t-12 13 14 15 16 18 20 24 32 44` | `--text-xs 13 sm 15 base lg xl page title fig`; `--t-28` is `--text-page` |
| `--w-regular`; `--w-medium`, `--w-display`; `--w-bold`, `--w-heavy` | `--weight-regular`; `--weight-medium`; `--weight-semibold` |
| `--s-N` | `--space-N` |
| `--r-xs ctl card sheet dialog`; `--r-btn`, `--r-pill`, `--r-nav` | `--radius-xs ctl card sheet dialog`; `--radius-full` |
| `--target`, `--btn-h`; `--btn-h-small` | `--touch-target`; `--btn-h-sm` |
| `--ctl-h`, `--row-h`, `--cell-py`, `--card-pad`, `--gap`, `--stack`, `--nav-h` | same name |
| `--side-w`, `--peek-w` | `--sidebar-width`, `--peek-w` |
| `--dur-1 2 3`, `--ease`, `--ease-out` | `--duration-fast medium slow`, `--ease-out` |
| `--z-*` | today's `--z-*` |

Class map (base class, kit block, wrapper). A block not in this table keeps its name and is ported from the nearest base piece.

| Base | Kit | Wrapper |
| --- | --- | --- |
| `.btn` `.primary` `.tonal` `.text` `.danger` `.danger-quiet` `.small` `.big` | `.tf-btn` `--primary` `--secondary` `--link` `--danger` `--destructive` `--sm` `--lg`; `--outline` is the bare `.btn`; `--ghost` is `.btn.text` in `--foreground` | `Btn`, `Press`, `LinkButton` |
| `.iconbtn`, `.reason`, `[data-tip]` | `.tf-btn--icon`, `.tf-why`, `.tf-tooltip` | `IconButton`, `Why`, `Tip` |
| `.pill.p-*`, `.tag`, `.badge` | `.tf-badge--*` and `.tf-status`, `.tf-zone`, `.tf-dot` / `.tf-nav-item__badge` | `Chip`, `Status`, `LateChip`, `Zone` |
| `.chip`, `.chip.set`, `.chip.add` | `.tf-chip`, `--set`, `--add`, `--urgent`, `--waiting` | `Pill`, `QuickViews`, `FilterBar` tags and + Filter |
| `.tabs`, `.seg` | `.tf-underline-tabs` + `.tf-tab`, `.tf-segmented` | `Tabs`, `Seg` |
| `.field`, `.control`, `.input`, `.addon`, `.help`, `.error` | `.tf-field`, `.tf-input`, `.tf-input-group`, `.tf-trigger`, `.tf-input-group__addon`, `.tf-help`, `.tf-error` | `Field`, `Input`, `Textarea`, `Select` |
| `.pop`, `.option`, `.load`, `.cal` | `.tf-pop`, `.tf-listbox`, `.tf-option`, `.tf-load`, `.tf-cal` | `Combobox`, `PersonPicker`, `DatePicker` |
| `.check`, `.switch`, `.choices` / `.choice` | `.tf-check`, `.tf-radio`, `.tf-switch`, `.tf-choices`, `.tf-choice--card` | `Checkbox`, `Radio`, `Switch` |
| `.form`, `.actionbar`, `.unsaved` | `.tf-fields`, `.tf-form-actions`, `.tf-savebar` (the `ActionBar`), `.tf-savebar--draft` (the `DraftBar`) | `Fields`, `FormActions`, `ActionBar`, `SaveState`, `DraftBar` |
| `.card`, `.card.outline`, `.card-head`, `.figs` / `.figitem`, `.facts`, `.lines`, `.list` / `.item` | `.tf-panel`, `.tf-panel--outline`, `.tf-panel__head`, `.tf-kpis` / `.tf-kpi`, `.tf-facts` and `.tf-kv`, `.tf-list` | `Card`, `Kpis`, `Kpi`, `KeyValues`, `DetailList`, `List` |
| `.banner.b-*`, `.refusal`, `.empty`, `.skel` | `.tf-alert--*`, `.tf-refusal`, `.tf-empty`, `.tf-skeleton` | `Banner`, `Refusal`, `Empty`, `Skeleton` |
| `.menu`, `.scrim` / `.dlg`, `.peek`, `.toast` | `.tf-menu`, `.tf-scrim` / `.tf-dialog`, `.tf-sheet`, `.tf-toaster` / `.tf-toast` | `RowActions`, `Confirm`, `Peek`, `InkToast` |
| `.avatar`, `.avatars`, `.who-line` | `.tf-avatar`, `.tf-owners` | `Avatar`, `Owners` |
| `.board` / `.col` / `.kcard`, `.track`, `.segs`, `.bar` | `.tf-board` / `.tf-lane`, `.tf-track`, `.tf-meter` | `Kanban`, `Track`, `Meter`, `BarRow` |
| `.crumbs`, `.pagehead`, `.title`, `.sub`, `.sechead` | `.tf-crumb`, `.tf-pagehead`, `.tf-page-title`, `.tf-pagehead__sub`, `.tf-heading` | `PageHead`, `SectionHead` |
| section 14 `.dt-*` | `.tf-table*`, `.tf-filterbar*`, `.tf-tablefoot`, `.tf-pages`, `.tf-bulk`, `.tf-cards`, `.tf-edge` | `DataTable` and its parts |
| section 2 shell | `.tf-app`, `.tf-sidebar*`, `.tf-nav-item`, `.tf-topbar`, `.tf-main`, `.tf-content`, `.tf-bottomnav` | `src/app` (moved to the new names in T8; drawn from this section by step 3, Task 3) |

---

### Task 1: Freeze the classic look and guard the kit

**Model:** Opus. **Files:**
- Create: `src/styles/classic.css`, `tests/repo/kitGuard.test.ts`
- Modify: `src/styles/index.css` (one import), `tests/repo/classes.test.ts` (`SHEETS`), `tests/repo/kitNames.test.ts`

**Interfaces:**
- Consumes: step 1's classic token block and `look:guard` (12 baselines).
- Produces: `classic.css`; `G` and `C`; in `kitGuard.test.ts` the exported-in-file list `RESTYLED: string[]` (family names such as `'tf-btn'`) that Tasks 2 to 11 append to, and the `LEGACY` pattern.

- [ ] **Step 1: Record where the step starts**

Run Gate A, then `npm run preview &`, `npm run look:guard`, `npm run budget`.
Expected: all pass, `12 of 12 unchanged`. Write the CSS and initial-JS figures into Ledger 12. If anything fails, stop: step 1 is not finished.

- [ ] **Step 2: Write `tests/repo/kitGuard.test.ts`**

Parse `kit.css` and `classic.css` into rules of `{ parts: string[]; body: string }`, skipping `@keyframes` blocks and reading through `@media` and `@container`. A class's family is its name up to the first `--` or `__` (`tf-btn--sm` → `tf-btn`).

```ts
const G = ':not([data-look="classic"], [data-look="classic"] *)'
const C = ':is([data-look="classic"], [data-look="classic"] *)'
const RESTYLED: string[] = []
const LEGACY = /var\(--(?:muted|muted-foreground|input|popover|popover-foreground|card-foreground|secondary|secondary-foreground|accent|accent-foreground|destructive|warning|success|info|overlay|hairline|primary-hover|primary-active|font-heading|field-h)\)|var\(--(?:destructive|warning|success|info)-(?:strong|foreground)\)|var\(--(?:tone|sidebar|hero|band|late|alert|chart)-(?!width\))[a-z0-9-]+\)|var\(--(?:sidebar|hero|band)\)|var\(--ink(?:-[a-z]+)?\)|var\(--radius-(?:sm|md|lg|xl|2xl)\)|var\(--shadow-(?:xs|sm|md|lg|xl)\)|var\(--weight-(?:bold|extrabold)\)|var\(--control-h[a-z-]*\)|var\(--focus-(?!ring-input\))[a-z-]+\)/

it('keeps every restyled rule out of the classic report', () => {
  const bad = kitRules.flatMap((r) => r.parts.filter((p) => names(p).some((c) => RESTYLED.includes(family(c))) && !p.includes(G)))
  expect(bad).toEqual([])
})
it('draws every restyled rule with the new names only', () => {
  const bad = kitRules.filter((r) => r.parts.some((p) => names(p).some((c) => RESTYLED.includes(family(c)))) && LEGACY.test(r.body)).map((r) => r.parts.join(', '))
  expect(bad).toEqual([])
})
it('puts the guard on the subject, before any pseudo-element', () => {
  for (const p of kitRules.flatMap((r) => r.parts).filter((p) => p.includes(G))) expect(p, p).toMatch(/:not\(\[data-look="classic"\], \[data-look="classic"\] \*\)(?:::[\w-]+(?:\([^)]*\))?)?$/)
})
it('scopes every classic rule to the report, popups included', () => {
  expect(classicRules.length).toBeGreaterThan(50)
  expect(classicRules.flatMap((r) => r.parts).filter((p) => !p.includes(C))).toEqual([])
})
it('never leaves the old short guard beside the new one', () => expect(kit.split('\n').filter((l) => l.includes(G) && l.includes(':not([data-look="classic"] *)'))).toEqual([]))
```

Run: `npx vitest run tests/repo/kitGuard.test.ts`
Expected: FAIL, `classic.css` not found.

- [ ] **Step 3: Build `classic.css` once, with a throwaway script in the scratch folder (not committed)**

Source: `git show HEAD:web/src/styles/kit.css`. The report set is every `tf-*` and `is-*` class name found by `/\b(?:tf|is)-[a-z][\w-]*/g` in the transitive `src/shared/ui/**` imports of `CommitmentReportPage.tsx` and `CommitmentPreview.tsx`, taken as families. Keep a rule when it carries no `:not([data-look="classic"] *)` and one of its classes is in a report family; keep every `@keyframes` such a rule names; the rule `[data-look="classic"] :is(.tf-zone, .tf-option, .tf-menu__item)` becomes `:is(.tf-zone, .tf-option, .tf-menu__item)` with `C`. Drop the shell families, which sit outside the wrapper and its portals: `tf-app`, `tf-sidebar`, `tf-nav-item`, `tf-topbar`, `tf-crumb`, `tf-who`, `tf-clock`, `tf-dot`, `tf-bottomnav`, `tf-lock`, `tf-skip`, `tf-toast`, `tf-toaster`, `tf-main`, `tf-column`, `tf-content`. In each kept part, insert `C` on the subject compound, before any pseudo-element.

In `index.css`, after the kit import: `@import './classic.css' layer(design);`. Add `'styles/classic.css'` to `SHEETS` in `classes.test.ts`. `kitNames.test.ts` keeps reading `kit.css` only.

- [ ] **Step 4: Prove it**

Run: `npx vitest run tests/repo`, Gate A, Gate B.
Expected: PASS; `12 of 12 unchanged` (the old unguarded rules still apply too, with the same declarations); CSS under 40 KB. If CSS is over, the report set is too wide: narrow it to the families present in the DOM of `/commitment` (both tabs, a `Select` open, a tooltip showing), collected in the browser, and say so in Ledger 12.

- [ ] **Step 5: Commit**

```bash
git add web/src/styles/classic.css web/src/styles/index.css web/tests/repo/kitGuard.test.ts web/tests/repo/classes.test.ts
git commit -m "Freeze the Commitment report's kit rules in their own sheet"
```

### How Tasks 2 to 8 restyle a family

Each of these tasks does the same five things for the families it names; the task lists only what differs.

1. Append the families to `RESTYLED`; run `npx vitest run tests/repo/kitGuard.test.ts`; expected FAIL naming their rules.
2. In `kit.css`, delete every rule that names one of the families (unguarded and short-guarded alike, cross rules such as `.tf-panel--now .tf-btn` included) and write the new rules from the base section named, under the two maps above, each part ending in `G`. One rule per line, as the file is today. No `text-transform: uppercase`, no `box-shadow` at rest, no `border-left|right|top` wider than 1 px as decoration.
3. Change wrapper JSX only where the task says so.
4. Run Gate A and Gate B. `look:guard` must stay `12 of 12 unchanged`; if it moves, a deleted rule was missing from `classic.css`: add that rule there from `git show <Task 1's parent>:web/src/styles/kit.css` with `C`, never edit the baseline.
5. Write the CSS gzip figure beside the task in Ledger 12, then commit the named paths.

### Task 2: Base, buttons, chips, pills and status

**Model:** Fable. **Files:**
- Create: `src/shared/lib/hue.ts`, `tests/lib/hue.test.ts`
- Modify: `src/styles/kit.css`, `src/styles/index.css` (`body`), `src/styles/tokens.css` (`--btn-h-sm`; classic block font size), `src/shared/ui/primitives/button.tsx`, `src/shared/ui/{Button,Chip,FilterBar,ConfirmDialog,PageHead}.tsx`, `tests/repo/{statusPill,foundation-kit}.test.ts`

**Interfaces:**
- Consumes: `G`, `RESTYLED` (Task 1); the hue carriers and the six day solids (step 1 contract).
- Produces: `hueOf`, `HUES`, `HueName`, `HUE_HEX`; `Btn variant="danger"`; kit blocks `tf-btn`, `tf-chip`, `tf-badge`, `tf-status`, `tf-zone`, `tf-kbd`, `tf-spinner`, `tf-why`, `tf-muted`, `tf-eyebrow`, `tf-heading`, `tf-page-title`, `tf-sr-only`.

- [ ] **Step 1: Write `tests/lib/hue.test.ts`**

```ts
describe('hueOf', () => {
  it('names each palette hue from its own day hex', () => {
    expect(HUE_HEX).toEqual({ blue: '#387BCC', violet: '#8864C1', teal: '#038C8C', pink: '#B65286', amber: '#9F7106', green: '#2E9046' })
    for (const h of HUES) expect(hueOf(HUE_HEX[h])).toBe(h)
  })
  it('gives a stored hex its nearest hue', () => {
    expect(hueOf('#0284C7')).toBe('blue')
    expect(hueOf('#8B5CF6')).toBe('violet')
    expect(hueOf('#06B6D4')).toBe('teal')
    expect(hueOf('#EC4899')).toBe('pink')
    expect(hueOf('#F59E0B')).toBe('amber')
    expect(hueOf('#0F7B4F')).toBe('green')
    expect(hueOf('#ec4899')).toBe('pink')
  })
  it('has no hue for a grey', () => { for (const x of ['#94A3B8', '#777777', '#000000', '#FFFFFF']) expect(hueOf(x)).toBeNull() })
  it('has no hue for what is not a 6-digit hex', () => { for (const x of [undefined, null, '', 'red', '#12', '#0af', '#GGGGGG', 'rgb(1,2,3)']) expect(hueOf(x)).toBeNull() })
})
```

Run: `npx vitest run tests/lib/hue.test.ts` — expected FAIL, module not found.

- [ ] **Step 2: Write `hueOf(hex: string | null | undefined): HueName | null` in `src/shared/lib/hue.ts`**

The hue angle of the hex (HSL hue, degrees), then the palette hue whose own angle is nearest going round the circle. A colour whose largest and smallest channel differ by less than 40 of 255 has no hue. Run the test: PASS.

- [ ] **Step 3: Rewrite `tests/repo/statusPill.test.ts`**

```ts
it('draws a status in a palette hue, never in the raw company colour', () => {
  expect(css).not.toMatch(/var\(--c[,)]/)
  for (const h of ['blue', 'violet', 'teal', 'pink', 'amber', 'green']) {
    const r = rules.find((x) => x.sel === `.tf-status[data-hue="${h}"]${G}`)
    expect(r?.body).toContain(`--ps: var(--hue-${h}-soft)`)
    expect(r?.body).toContain(`--pt: var(--hue-${h}-text)`)
    expect(r?.body).toContain(`--pd: var(--hue-${h}-solid)`)
  }
})
it('falls back to the neutral outline', () => {
  const pill = rules.find((x) => x.sel === `.tf-status${G}`)
  expect(pill?.body).toMatch(/background:\s*var\(--ps, transparent\)/)
  expect(pill?.body).toMatch(/color:\s*var\(--pt, var\(--foreground\)\)/)
})
it('draws a chip as the same pill', () => {
  for (const prop of ['min-height', 'padding', 'gap', 'border-radius']) expect(prop_of(`.tf-badge${G}`, prop)).toBe(prop_of(`.tf-status${G}`, prop))
})
```

`prop_of(sel, prop)` reads one declaration's value from the rule whose selector is exactly `sel`. In `foundation-kit.test.ts`: `rule(sel)` looks up `sel + G`; the page-title case becomes "sets the page title at 32 px, and 24 on a phone" (`var(--text-title)` in the rule, `var(--text-page)` in its `max-width: 639.98px` rule); the heading case expects `.tf-heading` at `var(--text-lg)`, weight `var(--weight-semibold)`; the uppercase-tracking case becomes `expect(kit).not.toMatch(/text-transform:\s*uppercase/)`. Run both: FAIL.

- [ ] **Step 4: Restyle (base sections 1, 4, 5 and the chip part of 6)**

Families: `tf-sr-only`, `tf-page-title`, `tf-muted`, `tf-kbd`, `tf-btn`, `tf-spinner`, `tf-why`, `tf-chip`, `tf-badge`, `tf-status`, `tf-zone`, `tf-eyebrow`, `tf-heading`.

- `body` in `index.css`: `font-size: var(--text-base); line-height: 1.5`. In the classic token block add `font-size: var(--text-sm)` and today's body `line-height`, so the report inherits what it does now.
- `tf-muted`: `color: var(--ink2)` (Ledger 9). Where axe then fails on a soft fill, the fix is `color: inherit` for `.tf-muted` inside that block, not a new pair.
- `tf-eyebrow`: sentence case, `--text-13`, semibold, `--ink2`. `tf-heading`: `--text-lg`. `SectionHead` adds `tf-heading--sec` (`--text-xl`, medium).
- Focus, for every control in the kit: `outline: 3px solid var(--ring); outline-offset: 2px`, no focus `box-shadow`.
- `primitives/button.tsx`: `primary|secondary|outline|ghost|destructive|link` keep their classes; add `danger: 'tf-btn tf-btn--danger'`; `inverse` becomes `'tf-btn tf-btn--ghost'` and `hero` `'tf-btn tf-btn--primary'`; `pill`, `urgent`, `waiting` become `'tf-chip'`, `'tf-chip tf-chip--urgent'`, `'tf-chip tf-chip--waiting'` and the `in-data-[look=classic]` utilities go (the report renders no `Pill`; `look:guard` proves it). `eyebrow` keeps its utilities on new names.
- A disabled button: `--surface3` fill, `--ink2` text, a dashed `--control` border, no opacity.
- `Chip`: the `.pill` of the base (soft fill, text colour, an 8 px dot); `kind="n"` is the neutral outline. `LateChip` is the danger pill with its clock glyph.
- `Status` and `StagePipeline`'s rows (`FilterBar.tsx`): replace the inline `--c` with `data-hue={hueOf(statusColour(code, statuses)) ?? undefined}`. The kit sets `--ps`, `--pt`, `--pd` per hue; `.tf-srow` (restyled in Task 6) reads `--pd`.
- `ConfirmDialog`'s `loss` button uses `variant="danger"`.

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run tests/repo tests/lib/hue.test.ts`, Gate A, Gate B (sideways scroll at 420 px is checked by smoke; body is now 16 px).

```bash
git add web/src/styles web/src/shared/lib/hue.ts web/src/shared/ui web/tests
git commit -m "Redraw buttons, chips, pills and status in the new kit"
```

### Task 3: Tabs, fields, pickers, choices and forms

**Model:** Fable. **Files:**
- Modify: `src/styles/kit.css`, `src/shared/ui/{Tabs,Controls,Combobox,DatePicker,PersonPicker,Form,DraftBar}.tsx` and `primitives/{tabs,input,textarea,select,popover,command,calendar,radio-group}.tsx` (class names only), `tests/repo/foundation-kit.test.ts`

**Interfaces:**
- Consumes: Task 2's focus rule and `tf-chip`.
- Produces: kit blocks `tf-tab`, `tf-segmented`, `tf-underline-tabs`, `tf-input`, `tf-textarea`, `tf-input-group`, `tf-field`, `tf-label`, `tf-optional`, `tf-help`, `tf-error`, `tf-check`, `tf-radio`, `tf-switch`, `tf-choice`, `tf-choices`, `tf-trigger`, `tf-pop`, `tf-listbox`, `tf-option`, `tf-load`, `tf-cal`, `tf-fields`, `tf-ro`, `tf-form-actions`, `tf-formbody`, `tf-savebar`, `tf-sum`, `tf-total`, `tf-secs`, `tf-seg`.

- [ ] **Step 1: Tests first**

Append the families to `RESTYLED`. In `foundation-kit.test.ts`: the placeholder case looks up the one `::placeholder` rule with `G` and still expects `var(--placeholder)` and no `italic`; the segmented and toaster radius case drops the toaster selectors (Task 5 owns them); add:

```ts
it('sizes a field and a trigger from the density token', () => { for (const s of ['.tf-input', '.tf-input-group', '.tf-trigger']) expect(rule(s)).toContain('var(--ctl-h)') })
it('keeps a 44 px target on a tick box and a switch', () => { for (const s of ['.tf-check::before', '.tf-switch::before']) expect(kit).toContain(s.replace('::', `${G}::`)) })
```

Run: `npx vitest run tests/repo` — FAIL.

- [ ] **Step 2: Restyle (base sections 6, 7 and 8)**

- A field is `--ctl-h` tall with a `--control` border, `--radius-ctl`, `--card` fill, body-size text; the label is `--text-sm` semibold above it; only optional fields are marked. Invalid: `--danger-solid` border plus a 1 px inset of the same, and the error line in `--danger-text` with its icon. Read-only and disabled: `--surface2`, dashed border.
- Tabs: an underline strip, the selected tab in `--foreground` semibold with a 3 px `--primary` bar; `data-edge` keeps its "›" cue. `Seg`: the bordered pill group, the chosen option on `--accent-soft`; an option's tone colours its count only (`--warning-text`, `--danger-text`).
- Tick box and radio 22 px with a 44 px hit area; switch 52 by 32. Choice cards: `--radius-card`, checked is `--accent-soft` with a `--primary` border and a tick.
- Listbox: `--radius-card`, `--shadow-float`, options 44 px, the active one on `--state`, the chosen one on `--accent-soft`. `tf-load` is the five-bar load mark. Calendar days are round, today has a `--control` ring, the chosen day is `--primary`.
- `ActionBar` (`tf-savebar`): the sheet-coloured bar with a top hairline that sticks to the bottom, above `BottomNav`. `DraftBar` adds `tf-savebar--draft`: the dark pill (`--foreground` fill, `--card` text, `--shadow-float`). `FormActions` outside a dialog is a plain right-aligned row; below 640 px it stacks, primary on top.
- `Sections` (`tf-secs`) takes the look of `.set` (Task 9 draws `SettingsLayout` with its own block).

- [ ] **Step 3: Verify and commit**

Gate A, Gate B.

```bash
git add web/src/styles/kit.css web/src/shared/ui web/tests/repo
git commit -m "Redraw tabs, fields, pickers and forms in the new kit"
```

### Task 4: Cards, figures, facts, lists, messages and the page head

**Model:** Fable. **Files:**
- Modify: `src/styles/kit.css`, `src/shared/ui/{Card,Kpi,Banner,Avatar,PageHead,Skeleton,List,DetailList}.tsx`, `tests/repo/foundation-kit.test.ts`

**Interfaces:**
- Produces: `Card outline`, `Empty good`, `Avatar state` and `big`; kit blocks `tf-panel`, `tf-kv`, `tf-facts`, `tf-fact`, `tf-list`, `tf-alert`, `tf-refusal`, `tf-assume`, `tf-empty`, `tf-skeleton`, `tf-avatar`, `tf-owners`, `tf-kpis`, `tf-kpi`, `tf-metric`, `tf-hero`, `tf-pagehead`, `tf-now`, `tf-copy`, `tf-reveal`.

- [ ] **Step 1: Tests first**

Append the families to `RESTYLED`. Add to `foundation-kit.test.ts`:

```ts
it('draws a card as a tonal fill with no line and no shadow', () => {
  const card = rule('.tf-panel')
  expect(card).toContain('background: var(--surface2)')
  expect(card).toContain('border: var(--bw) solid var(--edge)')
  expect(card).toContain('border-radius: var(--radius-card)')
  expect(card).not.toContain('box-shadow')
})
it('draws no band behind a page head', () => expect(kit).not.toMatch(/\.tf-pagehead--band[^{]*\{[^}]*background/))
```

Run: FAIL.

- [ ] **Step 2: Restyle (base sections 3, 9, 10, 12)**

- `Card`: `tf-panel`, padded by `--card-pad` through `CardBody` and `padded` as today; `outline` adds `tf-panel--outline` (transparent, a `--border` line). `CardHead` is a plain row, no fill, no divider; a collapsible head keeps its button. Inside a card, a nested surface (`--card`) is how a note or a quote stands out.
- `Kpis`: the figure strip, items divided by a `--border` hairline, two to a row on a phone; `strip` changes nothing now. `Kpi`: label `--text-13` semibold `--ink2`, value `--text-title` medium tabular, detail `--text-sm` `--ink2`; `valueTone ?? tone` gives the value `--<state>-text`; a clickable one gets `--state` on hover and `--accent-soft` when `pressed`. `Hero` is a card with a title and its actions.
- `PageHead`: title `--text-title` (`--text-page` on a phone), sub in `--ink2`, actions right; `band` keeps `<header>` and the `--tabs` class and draws no fill; delete the `not-in-data-[look=classic]:text-(--hero-mark)` utilities on `Parent`.
- `Banner`: the soft state fill, icon in the state text colour, body in `--foreground`. `Refusal`: `--card` with a `--danger-solid` line, cause, fix and the way back. `Empty`: a 64 px ring (`--surface2`; with `good`, `--success-soft` and `--success-text`), title `--text-xl`, text `--ink2`, no dashed box.
- `Avatar`: 40 px (`small` 32, `big` 56), `--surface3`; `state` sets `data-state` and draws the presence dot (`in` `--success-solid`, `break` `--warning-solid`, `off` `--control`); the dot never stands alone, the caller prints the word.
- `Skeleton`: `--surface3` with the moving `--state-strong` sheen, still under reduced motion.
- `tf-now` and `tf-panel--now` (My work's navy panel): the same flat card.

- [ ] **Step 3: Verify and commit**

Gate A, Gate B.

```bash
git add web/src/styles/kit.css web/src/shared/ui web/tests/repo/foundation-kit.test.ts
git commit -m "Redraw cards, figures, messages and the page head in the new kit"
```

### Task 5: Menus, dialogs, sheets and toasts

**Model:** Fable. **Files:**
- Modify: `src/styles/kit.css`, `src/styles/tokens.css` (`--peek-w`), `src/shared/ui/{InkToast,Peek,DialogParts,ConfirmDialog,RowActions,Palette}.tsx` and `primitives/{dialog,sheet,dropdown-menu,popover,tooltip,sonner}.tsx` (class names only), `tests/repo/foundation-kit.test.ts`

**Interfaces:**
- Produces: kit blocks `tf-menu`, `tf-popover`, `tf-tooltip`, `tf-scrim`, `tf-dialog`, `tf-sheet`, `tf-toaster`, `tf-toast`, `tf-stagepop`.

- [ ] **Step 1: Tests first**

Append the families to `RESTYLED`. Add:

```ts
it('floats a menu and seats a dialog on the two shadows', () => {
  for (const s of ['.tf-menu', '.tf-popover', '.tf-pop']) expect(rule(s)).toContain('box-shadow: var(--shadow-float)')
  for (const s of ['.tf-dialog', '.tf-sheet']) expect(rule(s)).toContain('box-shadow: var(--shadow-modal)')
})
it('draws a toast as the page turned inside out', () => {
  const t = rule('.tf-toaster > li')
  expect(t).toContain('background: var(--foreground)')
  expect(t).toContain('color: var(--card)')
})
```

Run: FAIL.

- [ ] **Step 2: Restyle (base section 11)**

- Menu: `--radius-card`, 44 px items on `--radius-ctl`, `--state` hover, a checked item shows the `--primary` tick; `hint` and `group` keep their lines.
- Dialog: `--radius-dialog`, `--scrim` with no blur; `DialogTop`, the scrolling body and the footer band stay, the band on `--card` with a top hairline. Below 640 px it is the bottom sheet with the grab bar and full-width stacked buttons.
- `Peek` (`tf-sheet`): `--peek-w` wide, 8 px off the edges, `--radius-sheet`; a bottom sheet on a phone.
- Toast: inverse surface, `--radius-ctl`, `--shadow-float`; the tone is its icon's shape, drawn in `--card`, never a colour; `rec` stays mono; Undo is an underlined text button; the progress track is `color-mix(in srgb, var(--card) 24%, transparent)`. Nothing reads an `--ink-*` token after this task.
- Tooltip: the same inverse pair, `--radius-xs`, `--text-13`.

- [ ] **Step 3: Verify and commit**

Gate A, Gate B.

```bash
git add web/src/styles web/src/shared/ui web/tests/repo/foundation-kit.test.ts
git commit -m "Redraw menus, dialogs, sheets and toasts in the new kit"
```

### Task 6: Board, track, timeline, meters and the other work pieces

**Model:** Fable. **Files:**
- Modify: `src/styles/kit.css`, `src/shared/ui/{Kanban,KanbanParts,Track,DetailList,Bar,Chip,WorkButton,WorkDesk,FilterBar,DeliveryColumns,RatingsTable,MatrixTable,Wishes}.tsx` (class names only), `src/shared/ui/primitives/chart.tsx`

**Interfaces:**
- Consumes: Task 2's `data-hue` on `.tf-srow`.
- Produces: kit blocks `tf-board`, `tf-lane`, `tf-track`, `tf-timeline`, `tf-meter`, `tf-stack`, `tf-due`, `tf-work`, `tf-srow`, `tf-stagebtn`; `MatrixTable` without `density`.

- [ ] **Step 1: Tests first**

Append the families to `RESTYLED`. Run `npx vitest run tests/repo/kitGuard.test.ts`: FAIL.

- [ ] **Step 2: Restyle (base section 13)**

- `Kanban`: a column is a `--surface2` card with a pill and a count; a card is `--card` on `--radius-ctl`, an inset `--control` ring on hover; a lane with `tone: 'waiting'` is `--surface2`, never the warm fill; the right edge keeps its fade as a mask.
- `Track`: one 6 px bar per step: done `--control` filled, now `--primary`, to do an empty `--control` outline, blocked the pause mark beside its label; `who`, `meta`, `onPick` and `end` keep their places; a column below 640 px.
- `Timeline`: rows divided by hairlines, the dot's `kind` is its shape and a neutral `--control` or `--primary` fill, the quote on `--card`. (Step 4 moves the order page to `ActivityFeed`.)
- `Meter` and `BarRow`: a 10 px track with a 1.5 px `--control` border; fill `--primary`; `ok` `--success-solid`, `warn` `--warning-solid`, `bad` `--danger-solid`; budget `--surface3`; carried `--ink2`, added `--primary`.
- `Due`: the time left first, the date line in `--ink2`; `LateChip` from Task 2. `WorkControl`'s timer is `--text-fig` medium tabular.
- `MatrixTable`: delete `density` and pass nothing from `DeliveryColumns`; the table look itself arrives in Task 7.
- `primitives/chart.tsx`: series colours are `var(--hue-blue-solid)`, `teal`, `amber`, `violet`, `pink`, in the order the `--chart-N` aliases held.

- [ ] **Step 3: Verify and commit**

Gate A, Gate B.

```bash
git add web/src/styles/kit.css web/src/shared/ui
git commit -m "Redraw the board, the track and the work pieces in the new kit"
```

### Task 7: Port the DataTable

**Model:** Fable. **Files:**
- Modify: `src/styles/kit.css`, `src/shared/ui/{DataTable,tableModel,tablePrefs,TableCards,TableCells,TableHead,FilterBar,QuickViews,Pager,BulkBar}.tsx|ts`, `src/features/production/my-work/{MyQueue,MyWaiting}.tsx` and `src/features/production/orders/OrdersPage.tsx` (delete the `density="compact"` line each), `scripts/journeys.mjs`, `tests/repo/foundation-kit.test.ts`
- Delete: `src/shared/hooks/useHeadLifted.ts`

**Interfaces:**
- Consumes: `tf-chip`, `tf-input-group`, `tf-menu`, `tf-empty`, `tf-skeleton` (Tasks 2 to 5); `--row-h`, `--cell-py` (step 1).
- Produces: `DataTableProps` without `density`; kit blocks `tf-table`, `tf-table-wrap`, `tf-table-box`, `tf-cell`, `tf-num`, `tf-sort`, `tf-edge`, `tf-filterbar`, `tf-facet`, `tf-tablefoot`, `tf-pages`, `tf-bulk`, `tf-cards`, `tf-fill`.

Behaviour that must be the same after this task, each shown in the gallery (Task 13) and walked by hand once here: search; quick views with counts and More; + Filter with set chips and Clear all; Orders' `mode="chips"` with tags, sort and Save as view; View menu (columns); header ⋯ (sort, fit, hide, reset widths); drag, double-click and ←/→ resize; sort; first column and `pin: 'end'` pinned; tick, Shift ranges, tick-all, the bulk bar's Copy and Clear; pager 25/50/100 and the count line; ↑/↓, Home/End, Space, Enter, Esc; `num`; `footer`; `below`; `groupBy`; `fill` (and its turning itself off); the More columns cue; empty with Clear filters; `loading`; the phone's compact bar, chip strip, ⋯ and `mobile="cards"`; `page`/`onPage`.

- [ ] **Step 1: Tests first**

Append the families to `RESTYLED`. Add to `foundation-kit.test.ts`:

```ts
describe('the table', () => {
  it('takes its row height from the person’s density', () => {
    expect(rule('.tf-table td')).toContain('height: var(--row-h)')
    expect(rule('.tf-table td')).toContain('padding-block: var(--cell-py)')
    expect(kit).not.toContain('.tf-table--compact')
    expect(read('src/shared/ui/tableModel.ts')).not.toContain('density')
  })
  it('divides rows by a hairline and nothing else', () => {
    expect(rule('.tf-table')).toContain('border-spacing: 0')
    expect(rule('.tf-table td')).toContain('border-bottom: 1px solid var(--border)')
    expect(rule('.tf-table th')).toContain('background: var(--card)')
    expect(kit).not.toContain('data-lifted')
  })
  it('keeps the More columns cue off the rows', () => {
    const edge = rule('.tf-edge')
    expect(edge).toContain('pointer-events: none')
    expect(edge).toContain('height: 3rem')
    expect(edge).not.toMatch(/\bbottom:|inset:/)
    expect(rule('.tf-edge__more')).toContain('pointer-events: auto')
  })
  it('shows keyboard focus on a column resize handle', () => expect(rule('.tf-table__grip:focus-visible')).toMatch(/outline: 3px solid var\(--ring\)/))
})
```

Run: FAIL.

- [ ] **Step 2: Add the cue journey to `journeys.mjs` (admin, on `/orders`, viewport 1100 by 800)**

Wait for the text `More columns →` to be visible. Take the first body row's box and the header cell's box of the pinned actions column; click at `x = pinned.left − 24`, `y = row.top + row.height / 2`. Expected: the row's own click runs (the order opens), not a sideways scroll. Then go back, click the cue: the table's scroll box has `scrollLeft > 0`.

Run `npm run journeys` against the current build: this journey passes today (the product's cue never covered rows); it is the regression net for the port.

- [ ] **Step 3: Restyle (base section 14) and change the JSX**

- `tableModel.ts`: delete `density`. `tablePrefs.ts`: delete the `Density` type. `DataTable.tsx`: delete `compact`, `tf-table--compact`, `useHeadLifted` and `data-lifted`; `TONE` becomes `{ waiting: 'is-waiting' }` and `late` adds no class; delete the `.is-late` rules and any `is-late` literal a `className` still names.
- Header: plain text on `--card`, `--text-13` semibold `--ink2`, 48 px, one `--border` line, no dividers; the sort arrow and the ⋯ show on hover, focus and on the sorted column; the grip is a hairline that thickens to `--primary`.
- Rows: hover on a clickable row `--surface2`; selected `--accent-soft`; the keyboard row gets a 3 px inset `--ring` bar on its first cell; a sub-line `--text-13` `--ink2`; `is-waiting` `--surface2`; `is-flagged` `--warning-soft`. The frame is one `--border` line on `--radius-card`; `frame={false}` has none. Pinned cells sit on `--card`, and the pinned column's hairline shows only under `data-edge` and `data-scrolled`, with no shadow.
- The cue: `MoreRight` keeps its markup. `.tf-edge` is a `pointer-events: none` box across the header only (`top: 0; right: 0; height: 3rem`, left of the pinned column by `--pin-w`); `.tf-edge__more` is the dark pill (`--foreground`, `--card`, `--shadow-float`) centred in it. No fade strip over the rows.
- `FilterBar`: one toolbar. DOM and tab order: quick views, then the find group at the right (search, + Filter, View, ⋯). `view` renders in that group when the first row exists, otherwise in the summary line as today. Tags are `tf-chip tf-chip--set` with their × ; + Filter is `tf-chip tf-chip--add`. The summary line is the sentence from `filterSummary()`, the tags, Clear all and Save as view. `ViewMenu`'s trigger is an `IconButton` labelled `View: columns`.
- `Pager`: the count line, Rows per page, round page buttons, the current one on `--accent-soft`. `BulkBar`: the inverse pill, still portalled and fixed. Footer row: sticky, `--surface2`, semibold. Group heading rows: `--text-13` semibold on `--card`.
- Phone: search and Filters on one row, the quick views as a sideways strip, ⋯ for `more`; cards are `--surface2` on `--radius-card` with the facts as label and value.

- [ ] **Step 4: Verify and commit**

Run: `npx vitest run tests/repo tests/lib/tableGrid.test.ts`, Gate A, Gate B, Gate C.

```bash
git add web/src web/scripts/journeys.mjs web/tests/repo/foundation-kit.test.ts
git commit -m "Port the DataTable to the calmer look"
```

### Task 8: The shell's names and the app's own rules

**Model:** Fable. **Files:**
- Modify: `src/styles/kit.css`, `src/styles/index.css` (the design-layer rules: `.si-*`, `.so-*`, `.sharerow`, `.barrow`, `.pair`, the boot screen), `src/app/LockScreen.tsx` only where a class name changes

**Interfaces:**
- Produces: kit blocks `tf-dot`, `tf-lock`, `tf-skip`, `tf-bare`, restyled; and the eleven shell families `tf-app`, `tf-sidebar`, `tf-nav-item`, `tf-column`, `tf-main`, `tf-content`, `tf-topbar`, `tf-crumb`, `tf-who`, `tf-clock`, `tf-bottomnav`, guarded and on the new names with the shape, sizes and DOM they have today. Step 3 (`plans/ui-redesign-3-shell.md`, Task 3) draws those eleven in direction A, together with `--sidebar-width`, the top bar's height, the gutters and the sheet's frame. Nothing here changes the size of `<main>`, so `look:guard` stays at 12 of 12 with no change to its script.

- [ ] **Step 1: Tests first**

Append the families to `RESTYLED`. Add to `kitGuard.test.ts`:

```ts
it('draws the app’s own rules with the new names', () => expect(LEGACY.test(read('src/styles/index.css').split('@layer design')[1] ?? '')).toBe(false))
```

Run: FAIL.

- [ ] **Step 2: Port the shell by name; restyle the rest (base section 2 for the lock and sign-in)**

- The eleven shell families: every part gets `G`, and each legacy name is swapped by Task 12's rename table (`--sidebar` → `--background`, `--sidebar-hover` → `--state`, `--sidebar-accent` → `--accent-soft`, `--weight-extrabold` → `--weight-semibold`, `--radius-lg` → `--radius-ctl`). No other declaration changes and no file under `src/app` changes for them.
- `tf-dot` (the count on the bell and on a phone-bar item): `--primary` under `--primary-foreground`; `data-tone="danger"` is `--danger-text` under `--card`.
- `tf-skip` and `tf-bare`: the new names, `tf-skip` on `--radius-ctl`.
- Lock screen and sign-in: `--card` on `--background`, `--radius-dialog`, `--shadow-modal` for the lock only; the sign-in keeps its markup and classes.
- `.barrow`, `.pair`, `.sharerow` and the boot screen move to the new names with no change of layout.

- [ ] **Step 3: Verify and commit**

Gate A, Gate B, Gate C (the journeys find the nav by role and name; nothing is renamed here).

```bash
git add web/src/styles web/src/app/LockScreen.tsx web/tests/repo/kitGuard.test.ts
git commit -m "Move the shell to the new names and redraw the lock and sign-in"
```

### Task 9: Steps, SettingsLayout and Paper

**Model:** Fable. **Files:**
- Create: `src/shared/ui/{Steps,SettingsLayout,Paper}.tsx`
- Modify: `src/styles/kit.css`, `src/app/sheet/Showcase.tsx` (a first specimen of each, so knip sees a user; Task 13 completes it)

**Interfaces:**
- Consumes: `Chip`, `Pill` (`tf-chip`), `SectionHead`, `tf-heading`.
- Produces: `Steps`, `Step`, `StepState`, `SettingsLayout`, `SettingsGroup`, `SettingsSection`, `Paper`, `PaperHead` exactly as the Contract; kit blocks `tf-steps`, `tf-set`, `tf-paper`.

- [ ] **Step 1: Tests first**

Append `tf-steps`, `tf-set`, `tf-paper` to `RESTYLED` and add to `kitGuard.test.ts`:

```ts
it('has the blocks the new pieces draw with', () => { for (const b of NEW_BLOCKS) expect(kit, b).toContain(`\n.${b}${G} {`) })
```

with `const NEW_BLOCKS = ['tf-steps', 'tf-set', 'tf-paper']`, which Tasks 10 and 11 extend. Run: FAIL.

- [ ] **Step 2: Build the three (reference: `business-settings.html` `.steps`, `.set`, `.paper`)**

- `Steps`: an `<ol aria-label={label}>`; each `<li data-state>` is a 36 px round mark (the number; a tick when done; `--primary` when now; 28 px on a phone) and a main column: title (`tf-heading`) with `tag` as a neutral `Chip`, `text`, then `action` at the right of the head. `body` shows for `now`, and for `done` only with `keep`. `action` shows for `now` only, `undo` for `done` only. A `todo` title is `--ink2`. Each `<li>` carries `aria-current="step"` when now, and the mark's state is also said in words in a `tf-sr-only` span (`Done`, `Now`, `Not yet`).
- `SettingsLayout`: a two-column grid, `15rem` and the rest, `--space-10` apart. The nav is `<nav aria-label="Settings sections">`, sticky, group labels then one button per item, `aria-current="true"` on `current`, `onPick(id)` on click. Below 640 px the nav is replaced by a sideways strip of `Pill`s (one per item, `on` for `current`). The body is at most `48.75rem` wide. `SettingsSection` is a titled group: `tf-heading` title, `sub` in `--ink2`, `actions` at the right, then its children.
- `Paper`: a `--card` sheet with a `--control` line on `--radius-card`, padded `--space-8` (`--space-4` on a phone). `mark` draws the word across it, rotated, in `color-mix(in srgb, var(--foreground) 9%, transparent)`, `aria-hidden`, `pointer-events: none`, and is also said once in a `tf-sr-only` line (`This is a ${mark.toLowerCase()}.`). `PaperHead` is a spread row with `aside` at the right.

- [ ] **Step 3: Verify and commit**

Gate A (knip passes because the gallery uses each export), Gate B.

```bash
git add web/src/styles/kit.css web/src/shared/ui web/src/app/sheet/Showcase.tsx web/tests/repo/kitGuard.test.ts
git commit -m "Add the checklist, the settings layout and the paper sheet"
```

### Task 10: Request and approval cards, activity feed and composer

**Model:** Fable. **Files:**
- Create: `src/shared/ui/{RequestCard,ActivityFeed}.tsx`
- Modify: `src/styles/kit.css`, `src/app/sheet/Showcase.tsx`, `tests/repo/kitGuard.test.ts` (`NEW_BLOCKS`)

**Interfaces:**
- Consumes: `Avatar`, `Chip`, `ChipKind`, `Fault`, `Input`, `Btn`, `DecideButtons` (the caller passes it as `actions`).
- Produces: `RequestCard`, `ApprovalCard`, `DecidedRow`, `RequestStatus`, `ActivityFeed`, `FeedEntry`, `Composer` exactly as the Contract; kit blocks `tf-req`, `tf-feed`, `tf-composer`.

- [ ] **Step 1: Tests first**

Add `'tf-req', 'tf-feed', 'tf-composer'` to `NEW_BLOCKS` and `RESTYLED`. Run: FAIL.

- [ ] **Step 2: Build (reference: base section 13 `.req`; `staff-qc.html` `.feed`, `.composer`)**

- `RequestCard` (mine): `kind` in semibold with the status `Chip`, `fact` under it in `--ink2`, `action` at the right (Withdraw, for leave only, is the caller's).
- `ApprovalCard`: avatar, then who (semibold), `kind` in `--ink2`, the status chip; `fact` at `--text-lg` semibold; `facts` as a list of a `--text-13` semibold `--ink2` key (min 5.75rem) and its value; `note` as a `--card` box headed `${from} wrote`; `actions` at the right, full width under the card on a phone. When `own` is set it is printed in place of `actions`, and `actions` is not rendered even if passed. The card is an `<article aria-label={`${who}, ${kind}`}>`.
- `DecidedRow`: one row, a success `Chip` "Approved" or a neutral `Chip` "Declined", then the children. No Undo (spec section 4, call 3).
- `ActivityFeed`: a `<ul aria-label={label}>`; each row is a small `Avatar` (for `who: null`, a neutral mark and the name "Title CRM"), a line of who in semibold and `text`, `quote` in a `--card` box, `when` in `--text-13` `--ink2`, `action` at the right. Each `<li>` carries `data-kind={kind}`: `check:pricing` reads `data-kind="charge"`. With no entries it prints `empty` as a line.
- `Composer`: a `<form>` of one `Input` (its accessible name is `label`) and an outline `Btn submit` reading `send`. A blank text shows `Write a note first.` through `Fault` and calls nothing. Otherwise the button is `busy` until `onSend` settles; `null` clears the field and keeps focus in it; a sentence is shown through `Fault` and the text stays.

- [ ] **Step 3: Verify and commit**

Gate A, Gate B.

```bash
git add web/src/styles/kit.css web/src/shared/ui web/src/app/sheet/Showcase.tsx web/tests/repo/kitGuard.test.ts
git commit -m "Add the request and approval cards and the activity feed"
```

### Task 11: Bar charts, punch clock and working card

**Model:** Fable. **Files:**
- Create: `src/shared/lib/share.ts`, `tests/lib/share.test.ts`, `src/shared/ui/{BarCharts,WorkingCard}.tsx`, `src/shared/ui/clock/PunchClock.tsx`
- Modify: `src/shared/ui/Bar.tsx` (its private `fill` becomes `share`), `src/shared/ui/clock/PunchCard.tsx`, `src/styles/kit.css`, `src/app/sheet/Showcase.tsx`, `tests/repo/kitGuard.test.ts` (`NEW_BLOCKS`)

**Interfaces:**
- Consumes: `HueName` (Task 2), `Chip`, `Card`, `Btn`.
- Produces: `share`; `BarList`, `ColumnChart`, `StackBar`, `Legend`, `BarTone`, `BarSeg`, `BarListRow`; `PunchClock`; `WorkingCard`, exactly as the Contract; kit blocks `tf-hbars`, `tf-vbars`, `tf-stackbar`, `tf-legend`, `tf-punch`, `tf-nowcard`.

- [ ] **Step 1: Write `tests/lib/share.test.ts`**

```ts
describe('share', () => {
  it('is the whole-number percentage of a maximum', () => { expect(share(1, 4)).toBe(25); expect(share(1, 3)).toBe(33); expect(share(2, 3)).toBe(67) })
  it('never leaves 0 to 100', () => { expect(share(9, 4)).toBe(100); expect(share(-3, 4)).toBe(0) })
  it('is 0 when there is nothing to measure against', () => { for (const [v, m] of [[5, 0], [5, -2], [NaN, 4], [5, NaN], [Infinity, 4], [0, 0]] as const) expect(share(v, m)).toBe(0) })
})
```

Run: FAIL, module not found. Write `share(value: number, max: number): number`; run: PASS. `Bar.tsx` imports it in place of `fill`.

- [ ] **Step 2: Add `'tf-hbars', 'tf-vbars', 'tf-stackbar', 'tf-legend', 'tf-punch', 'tf-nowcard'` to `NEW_BLOCKS` and `RESTYLED`; run: FAIL**

- [ ] **Step 3: Build the charts (reference: `lead-team.html` `.x-hb`, `.x-vb`, `.x-stack`, `.x-keys`, `.x-legend`)**

Tones: `accent` `--primary`; `carry` `--ink2`; `rest` `--surface3` with an inset 1.5 px `--control` line; a hue its `--hue-<name>-solid`; `mark` (legend only) a 3 px `--foreground` tick. Every bar is a `<i data-tone>` whose size is an inline percentage from `share()`.

- `BarList`: a grid of label, track, value per row (label over the track below 640 px). A row's segments sit side by side in one 12 px track with a 1.5 px `--control` border, each `share(seg.value, max)` wide; `mark` draws the tick at `share(mark, max)`. `value` and `valueSub` are printed, tabular, so no figure is read from a bar alone. The list is `role="list"` with `aria-label={label}`.
- `ColumnChart`: one group per `x`, one column per series, each `share(v, max) * 0.82` percent high where `max` is the largest value in `groups` (all zero draws 2 px stubs), the value printed over it through `format` (default `String`), the `x` label under the group. 14.5rem tall, 11rem with `short`. With more than six groups, a phone hides every second `x` label and the printed values. The chart is `role="img"` with `aria-label` built as `${label}: ` plus, per group, `${x} ` and each `${series.name} ${format(v)}`, so the picture has its numbers in words. It always renders a `Legend` of the series when there are two or more.
- `StackBar`: one 28 px bar of parts by `share(value, total)`, and under it a key list of swatch, `text` (semibold, tabular) and `name`. `role="img"`, `aria-label` = `${label}: ` plus each `${name} ${text}`.

- [ ] **Step 4: Build `PunchClock` and `WorkingCard` (reference: base section 13 `.punch`; `staff-qc.html` `.nowcard`)**

- `PunchClock`: a `Card`; the status `Chip` and `shift` in `--ink2`; `figure` at `--text-fig` medium tabular with `unit` small beside it; `actions` at the right (the caller passes `Btn size="lg"`), full width on a phone; a hairline, then `facts` as `label **value**` pairs and a last item `All times ${zone}`; `children` under it for a banner or a refusal.
- `PunchCard`: same props (`extra`). It maps the book to `PunchClock`: `status` from `DAY_STATUS`, `shift` from `shift_name` and the day label, `figure` from `minutesText(worked_minutes)` with `unit="worked"`, `facts` from the punches (`In`, `Out`, a flag as its own pair), `actions` the Check in or Check out `Btn size="lg"` then `extra`. The no-record sentence and the refusal banner are its `children`. Its toasts and writes do not change.
- `WorkingCard`: a `Card`; first row `label` (`--text-13` semibold `--ink2`), `stage`, `state`; `children` under it; `due` at the right as its `label`, `value` at `--text-page` medium and each of `lines` in `--ink2` (left-aligned under the main column on a phone); `actions` in a row under a hairline.

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run tests/lib/share.test.ts tests/repo`, Gate A, Gate B, and `npm run flows:hr` (it walks the punch clock by role and name).

```bash
git add web/src/styles/kit.css web/src/shared web/src/app/sheet/Showcase.tsx web/tests
git commit -m "Add the bar charts, the punch clock and the working card"
```

### Task 12: Retire the alias block

**Model:** Opus. **Files:**
- Create: `tests/repo/legacyNames.test.ts`
- Modify: `src/styles/{tokens,index,kit}.css`, `src/app/sheet/gallery.css`, `src/shared/lib/cn.ts`, every `src/**/*.{ts,tsx}` the rename table touches (never `src/features/production/commitment/`), `tests/repo/{kitGuard,hygiene,contrast,foundation-kit}.test.ts`

**Interfaces:**
- Consumes: a kit that names no legacy token (Tasks 2 to 11).
- Produces: `tokens.css` without the alias block; the reverse map in the classic block; `legacyNames.test.ts`.

- [ ] **Step 1: Write `tests/repo/legacyNames.test.ts`**

Walk `src/**/*.{ts,tsx,css}` except `src/features/production/commitment/` and `src/styles/classic.css`; in `tokens.css` skip the two classic blocks. Split on `/[\s'"`{}]+/`; ignore a token that starts with `in-data-[look=classic]:`.

```ts
const COLOUR = /^(?:[^\s:]+:)*(?:text|bg|border|ring|outline|fill|stroke|divide|from|to|via|inset-ring|decoration|accent|caret)-(?:muted|muted-foreground|input|popover|popover-foreground|card-foreground|secondary|secondary-foreground|accent|accent-foreground|destructive|warning|success|info|(?:destructive|warning|success|info)-(?:strong|foreground)|primary-(?:hover|active)|tone-[a-z-]+|sidebar[a-z-]*|chart-[1-5]|ink(?:-[a-z]+)?)(?:\/\d+)?$/
const SCALE = /^(?:[^\s:]+:)*(?:rounded(?:-[a-z]{1,2})?-(?:sm|md|lg|xl|2xl)|shadow-(?:xs|sm|md|lg|xl)|font-(?:bold|extrabold))$/
it('names no retired utility', () => expect(tokensOf(files).filter((t) => COLOUR.test(t.word) || SCALE.test(t.word)).map((t) => `${t.file}: ${t.word}`)).toEqual([]))
it('names no retired custom property', () => expect(files.flatMap((f) => (LEGACY.test(f.src) ? [f.file] : []))).toEqual([]))
it('has no alias block left', () => {
  expect(tokens).not.toMatch(/\n:root,\n\[data-theme\] \{/)
  for (const gone of ['--muted:', '--input:', '--hero:', '--band:', '--sidebar:', '--tone-brand-soft:', '--destructive-strong:', '--shadow-lg:', '--radius-lg:', '--weight-bold:', '--ink:']) expect(outsideClassic(tokens), gone).not.toContain(gone)
})
```

`LEGACY` is the pattern of `kitGuard.test.ts`, moved to a shared constant in `tests/repo/legacy.ts`. The second case skips the two `@theme` lines Step 3 keeps for the report. In `kitGuard.test.ts`, replace `RESTYLED` by "every part that names a `tf-` or `is-` class". Run: FAIL, with the list of every file still to rename. A kit family that is still unguarded now belonged to no task: restyle it here from its nearest base piece, by the five steps above.

- [ ] **Step 2: Rename, with a throwaway script (not committed), then by hand what it lists as unsure**

Utilities, whole word after the last variant prefix, in any of the colour families of the test:

| Old suffix | New suffix |
| --- | --- |
| `muted` | `surface2` |
| `muted-foreground`, `card-foreground`, `popover-foreground`, `secondary-foreground`, `accent-foreground` | `foreground` |
| `popover` | `card` |
| `input` | `control` |
| `secondary`, `accent`, `tone-brand-soft`, `tone-brand-fill` | `accent-soft` |
| `destructive`, `destructive-strong` | `danger-text` |
| `warning`, `warning-strong`; `success`, `success-strong`; `info`, `info-strong` | `warning-text`; `success-text`; `info-text` |
| `destructive-foreground`, `warning-foreground`, `success-foreground`, `info-foreground` | `card` |
| `tone-danger-soft`, `tone-danger-fill` (and `warning`, `success`, `info`) | `danger-soft` (and the same three) |
| `sidebar`, `sidebar-foreground`, `sidebar-primary`, `sidebar-accent`, `sidebar-border`, `sidebar-ring` | `background`, `foreground`, `primary`, `accent-soft`, `border`, `ring` |
| `chart-1` … `chart-5` | `hue-blue-solid`, `hue-teal-solid`, `hue-amber-solid`, `hue-violet-solid`, `hue-pink-solid` |
| `rounded-sm` | `rounded-xs` |
| `rounded-md`, `-lg`, `-xl`, `-2xl` (with any side infix) | `rounded-ctl` |
| `shadow-md`, `shadow-lg`; `shadow-xl` | `shadow-float`; `shadow-modal` |
| `shadow-xs`, `shadow-sm` | deleted |
| `font-bold`, `font-extrabold` | `font-semibold` |

Custom properties in a `var()` (inline styles, `index.css`, `gallery.css`): the same table with `--` in front, plus `--overlay` → `--scrim`; `--alert-surface` → `--warning-soft`; `--alert-surface-border` → `--warning-solid`; `--primary-hover` → `color-mix(in srgb, var(--primary) 88%, var(--foreground))`; `--font-heading` → `--font-sans`; `--weight-bold`, `--weight-extrabold` → `--weight-semibold`; `--radius-sm` → `--radius-xs`; `--radius-md|lg|xl|2xl` → `--radius-ctl`; `--control-h`, `--control-h-lg`, `--field-h` → `--ctl-h`; `--control-h-sm` → `--btn-h-sm`; `--hairline` → a `1px solid var(--border)` border. `src/shared/ui/style.ts`'s `toneText` becomes `text-success-text`, `text-warning-text`, `text-danger-text`.

- [ ] **Step 3: Delete the legacy definitions**

- `tokens.css`: the whole alias block except `--state` and `--state-strong`, which move to `:root`; the legacy radius, shadow and weight names; `--control-h*`, `--field-h`, `--font-heading`, `--hairline`, `--focus-ring`, `--focus-ring-danger`, `--focus-outline`, `--focus-offset`, the `--ink*` family, and any other custom property with no user left (`classes.test.ts` names a `var()` that lost its definition; a definition with no `var()` is found with `grep`). `--focus-ring-input` stays as `0 0 0 3px var(--ring)` for `shadow-ring`. `--scrollbar-thumb` and `--selection` stay, on `--control` and `--accent-soft`.
- `index.css` `@theme inline`: delete every `--color-*` line of a retired name. Two lines stay for the report's own files: `--color-success-strong: var(--success-strong);` and `--font-weight-bold: var(--weight-bold);`, both defined only in the classic block. The reference block drops `--shadow-xs|sm|md|lg|xl` and `--radius-sm|md|lg|xl|2xl`.
- `cn.ts`: `shadow: ['ring', 'float', 'modal']`, `radius: ['ctl', 'card', 'sheet', 'dialog']`.
- `hygiene.test.ts`: the radius alternation is `xs|ctl|card|sheet|dialog|full|none`, the shadow one `float|modal|ring|none`; both skip `src/features/production/commitment/`.
- `contrast.test.ts` `PAIRS`: delete the `--destructive-foreground`, `--secondary-foreground`, `--sidebar-foreground`, `--hero-*` and `--ink-*` rows.
- `foundation-kit.test.ts`: the classic case still expects `--primary: #1f4e8c`, Manrope, `--text-sm: 0.875rem`, `--radius-xs: 4px`.

- [ ] **Step 4: Give the classic block its reverse map**

The wrappers the report renders now read new names, which the classic block does not define. Add to the first classic block, after the verbatim copy:

```css
--surface2: var(--muted); --surface3: var(--muted); --control: var(--input); --ink2: var(--foreground);
--accent-soft: var(--secondary); --accent-text: var(--primary); --scrim: var(--overlay);
--danger-text: var(--destructive-strong); --danger-soft: var(--tone-danger-soft); --danger-solid: var(--destructive);
--warning-text: var(--warning-strong); --warning-soft: var(--tone-warning-soft); --warning-solid: var(--warning);
--success-text: var(--success-strong); --success-soft: var(--tone-success-soft); --success-solid: var(--success);
--info-text: var(--info-strong); --info-soft: var(--tone-info-soft); --info-solid: var(--info);
--radius-ctl: var(--radius-lg); --shadow-float: var(--shadow-lg); --shadow-modal: var(--shadow-xl); --ctl-h: var(--control-h); --btn-h-sm: var(--control-h-sm);
```

A utility that was `rounded-md` or `rounded-xl` in a report-set wrapper and is now `rounded-ctl` would move by a pixel or two inside the report: where `look:guard` shows it, that one utility keeps its old step under `in-data-[look=classic]:` and takes `not-in-data-[look=classic]:rounded-ctl`.

- [ ] **Step 5: Verify**

Run: `npx vitest run tests/repo`, Gate A, Gate B, Gate C.
Expected: PASS; `12 of 12 unchanged`; smoke in all seven themes at 1440 and 420. A utility Tailwind no longer generates draws nothing and fails no build, which is why `legacyNames.test.ts` must be green before the browser run means anything.

- [ ] **Step 6: Commit**

```bash
git add web/src web/tests/repo
git commit -m "Retire the alias block now the kit draws with the new names"
```

### Task 13: The gallery, every piece in every state

**Model:** Fable. **Files:**
- Create: `tests/repo/gallery.test.ts`, `src/app/sheet/{Work,Charts,Settings,TableStates}.tsx`
- Modify: `src/app/Gallery.tsx`, `src/app/sheet/*.tsx`, `src/app/sheet/gallery.css`, `scripts/smoke.mjs`, `src/features/configure/settings/AppearancePage.tsx`

**Interfaces:**
- Consumes: every wrapper and the Contract's new pieces; `useAppearance`, `setAppearance`, `pickTheme`, `THEMES` (step 1).
- Produces: `/gallery` as the reference page steps 4 to 6 compose from.

- [ ] **Step 1: Write `tests/repo/gallery.test.ts`**

`pieces` is every PascalCase export (`/^[A-Z][a-z]/`) of `src/shared/ui/*.tsx` and `src/shared/ui/clock/*.tsx` that a screen composes: one used as `<Name` somewhere under `src/features`, `src/shared/editors` or `src/app` outside `src/app/sheet`, plus the new pieces of the Contract by name. `shown` is every `<Name` in `src/app/Gallery.tsx` and `src/app/sheet/*.tsx`.

```ts
const NOT_SHOWN = new Set(['UiProvider', 'ErrorBoundary', 'RequireCap', 'ServerScreen', 'NotFoundRecord', 'PunchCard', 'PunchStrip', 'WorkButton', 'WorkDesk', 'Palette'])
it('shows every shared piece a screen composes', () => expect(pieces.filter((n) => !NOT_SHOWN.has(n) && !shown.has(n))).toEqual([]))
it('lists nothing that is shown or gone', () => expect([...NOT_SHOWN].filter((n) => shown.has(n) || !pieces.includes(n))).toEqual([]))
```

`NOT_SHOWN` holds only what cannot render without a session, a server book or the app shell, and each has a presentational twin that is shown (`WorkControl`, `PunchClock`, `StageTiles`). A name the first run adds to it must meet that rule. Run: FAIL with the list.

- [ ] **Step 2: Let smoke audit the gallery**

`scripts/smoke.mjs`: `SMOKE_ROUTES` (comma list) replaces the route list, and while it is set the CSP header is not applied (the dev server's own scripts are inline) and the 420 px sideways check runs a second time with `data-text="large"` and `data-density="compact"` on `<html>`.

Run: `npm run dev &`, then `SMOKE_URL=http://localhost:5173 SMOKE_DEMO=true SMOKE_ROUTES=/gallery npm run smoke`
Expected today: it runs and reports the gallery's current failures, or passes.

- [ ] **Step 3: Rebuild the gallery in the order of the foundations mockup**

The head keeps the theme `Select` and gains two `Seg`s, Text (`Normal`, `Large`) and Density (`Comfortable`, `Compact`), each `setAppearance`. Sections and the states each must show:

| Section (file) | States |
| --- | --- |
| Colour, Type, Shape (`Foundations`) | every carrier with its name; the six hue trios; the ten type steps; six radii; two shadows |
| Page head (`Status`) | title only; with sub, one primary and `more`; with `parent`, `copy`, `aside`, `figures`, `tabs` |
| Buttons (`Foundations`) | every `variant` × `sm`/`md`/`lg`; with icon; `busy`; disabled with its `why`; `IconButton` with tooltip; `LinkButton`; `Press` |
| Pills and chips (`Status`) | `Chip` in its five kinds and `plain`; `Status` for a code of each hue and one grey; `LateChip`; `Zone`; `Due` on time, late, `both`, `pausedAt`, `note`; `Pill` off, on, `urgent`, `tone="waiting"`, with count, disabled |
| Tabs and segments (`Status`) | `Tabs` with counts and overflow; `Seg` with counts, tones, `caption` |
| Fields (`Fields`) | empty, filled, focused, invalid with its message, disabled, read-only (`ReadOnly`), optional, with prefix and unit; `Textarea`; `Select`; `Combobox` single, `multi`, `facet`; `PersonPicker` with someone on leave and someone at target; `DatePicker` with zone; `Checkbox` off, on, indeterminate; `Radio` and `Radio card`; `Switch` |
| Forms (`Fields`) | `Fields`, `FormActions`, `FormAlert`, `ActionBar` with `SaveState`, `DraftBar` with two changes and with a refusal |
| Cards and facts (`Showcase`) | `Card` padded, `outline`, `collapsible`; `CardHead` with `eyebrow` and actions; `Kpis` with a clickable, a `pressed` and a toned `Kpi`; `KeyValues`; `DetailList`; `List` with clickable `ListItem`s |
| Messages (`Status`) | `Banner` × four tones, with `below`; `Refusal`; `Assumption`; `Empty` plain, with action, `good`; `Skeleton` pieces in `Loading` |
| Overlays (`Overlays`, `Toasts`) | `RowActions` with a disabled action, `hint` and `group`; `Confirm` × `check`, `override` with reason, `loss` with `typeToConfirm`, `blocked`; a form dialog; `Peek`; a toast of each tone, with Undo, `link` and `progress`; `Tip` |
| People (`Showcase`) | `Avatar` small, default, `big`, each `state`, `conflict`; `Owners` with nobody, with "Unassigned" |
| Work (`OrderParts`, `Work`) | `Track` with every step state, `who`, `meta`, `onPick`, `end`; `Kanban` with lanes, a refused move and an `ask`; `Timeline`; `WorkControl` as a button and as a timer, not started, working, paused, refused; `WorkingCard` working and clock stopped; `PunchClock` out, in, on break, with a refusal; `Steps` with done, now with a body and an action, to do, and a kept body; `RequestCard` waiting and decided; `ApprovalCard` with facts and a note, with `own`, and with `DecideButtons inline` asking for the reason; `DecidedRow` both ways; `ActivityFeed` with a quote, a system entry and a charge, and empty; `Composer`; `Paper` with and without a mark |
| Charts (`Charts`) | `Meter` and `BarRow` in each tone, `budget`, `split`; `BarList` with two segments and a mark; `ColumnChart` with one and two series, with twelve groups, and all zero; `StackBar`; `Legend`; `LineChart` |
| Settings (`Settings`) | `SettingsLayout` with three groups and two `SettingsSection`s; `Sections` |
| Tables (`Lists`, `TableStates`) | `DataTable`: with bar, quick views past four, facets tucked and set, `mode="chips"`; `select` with the bulk bar; `num`, `footer`, `below`; `groupBy`; `pin: 'end'` with `RowActions`; `loading`; empty; empty with a filter on; `frame={false}` in a card; `mobile="cards"`; a wide one that shows the More columns cue. `MatrixTable` with a footer |
| Shell | not shown here: it is the page around the gallery, drawn in step 3 |

Each new piece also has one long-text specimen: a 60-character name, a 140-character fact and a 40-character button label, in a 20rem-wide box. `gallery.css` draws with the new names only.

- [ ] **Step 4: Finish the Appearance page (step 1's Ledger 10)**

In `AppearancePage.tsx`, add a fourth `Card`, "Sample": a `SectionHead`, a line of body text, a `Chip` of each state, a `Status`, and one primary and one outline `Btn`, so a theme is seen on real pieces. The Text size options read `Normal` (`16 px. Fits the most on a screen.`) and `Large` (`18 px. Everything grows together.`).

- [ ] **Step 5: Verify**

Run: `npx vitest run tests/repo/gallery.test.ts`, then `SMOKE_URL=http://localhost:5173 SMOKE_DEMO=true SMOKE_ROUTES=/gallery npm run smoke`, then Gate A and Gate B.
Expected: PASS in seven themes at 1440 and 420, no sideways scroll with Large and Compact on. Then `SHOTS_GALLERY=1 SMOKE_URL=http://localhost:5173 npm run shots` and read the four pictures against `mockups/foundations.html`; what differs from the mockup on purpose is in the Ledger.

- [ ] **Step 6: Commit**

```bash
git add web/src/app web/src/features/configure/settings/AppearancePage.tsx web/scripts/smoke.mjs web/tests/repo/gallery.test.ts
git commit -m "Show every shared piece in every state in the gallery"
```

### Task 14: Rewrite the rules, record the state

**Model:** Opus. **Files:**
- Modify: `web/CLAUDE.md`, `docs/STATUS.md`, this plan's Ledger

**Interfaces:**
- Produces: the written contract steps 3 to 7 read.

- [ ] **Step 1: `web/CLAUDE.md`, invariant 2**

- The stylesheets are four: `tokens.css`, `kit.css`, `classic.css` (frozen; a copy of the old kit rules for the report, each scoped by `C`; edited only when the report is meant to change), `index.css`.
- The guard is `G`, on every part of every kit rule, layout rules included; `tests/repo/kitGuard.test.ts` holds it, and the reason `@scope` is not used (Ledger 1).
- Delete "The navy refresh" and every `--hero-*`, `--band*`, `--field-h`, `data-lifted` and `is-late` fill sentence; the button primitive's classic utilities are gone.
- Radii are six and shadows two, with no legacy names; `legacyNames.test.ts` and what it reads; the two `@theme` lines kept for the report; the classic block's reverse map and why.
- "One fact per cell": rows are `--row-h` (60 px, 46 compact) from the person's density; a status is its palette hue (`hueOf`); a late row has no fill.
- The parts paragraph gains the new pieces, one line each, with the file and what it is for, and the changed props of the Contract table.

- [ ] **Step 2: Invariants 5 and 7, and the other paragraphs**

- 5: body is `--text-base`; meta lines are `--ink2` (`.tf-muted`, a table's sub-line, a hint); there is still no third ink.
- 7: the `DataTable` paragraph loses `density` and the View menu's density; the More columns cue sits over the header only; `MatrixTable` has no `density`.
- "Toasts, dialogs": the toast is the inverse surface and its tone is a shape; `Btn variant="danger"` for a confirmed loss.
- "Security headers and the gallery": `SMOKE_ROUTES`, the gallery audit command, `tests/repo/gallery.test.ts` and its `NOT_SHOWN` rule.

- [ ] **Step 3: `docs/STATUS.md`**

Step 2 done; what every screen looks like now (new kit, old layouts); the Ledger rulings the owner should see (4, 6, 7, 9); what is next (step 3, shell and navigation).

- [ ] **Step 4: Final verification**

Run: Gate A, Gate B, Gate C, and the gallery audit of Task 13 Step 5.
Expected: all pass, `12 of 12 unchanged`. Record the final CSS and initial-JS figures in Ledger 12.

- [ ] **Step 5: Commit**

```bash
git add web/CLAUDE.md docs/STATUS.md plans/ui-redesign-2-kit.md
git commit -m "Record the new kit and its rules"
```

---

## Ledger (rulings, spec section 11)

1. The kit is kept out of the report by a guard on every rule, not by `@scope (:root) to ([data-look="classic"])`. `@scope` needs Firefox 146; today's floor is Firefox 128 (Tailwind 4), and a browser floor is the owner's to set. The guard also names the element that carries `data-look` itself, which the old short guard did not, so a popup opened from the report is classic throughout.
2. The report's old rules live in a fourth sheet, `classic.css`, built once from the kit as it stood and never restyled. `web/CLAUDE.md`'s "three stylesheets" becomes four.
3. Wrappers keep their class names; the new look arrives as CSS under them. A new block name is used only for a new piece.
4. The shell's look and geometry (sidebar width, top bar, the sheet's frame) are step 3's, in its Task 3 and Ledger 10: the sheet scrolls with the page, not inside itself as the mockup's frame does, so `fill`, sticky heads, `scroll-padding` and the action bar keep working. This step only moves the shell rules to the new names. `--content-max-width` is not narrowed to the mockup's 1100 px in this step: the screens that would need it are rebuilt in steps 4 to 6, which set their own width.
5. The More columns cue stays over the header band, inside a box that takes no pointer events; the mockup's cue over the last rows is not adopted. That is the fix spec section 8 asks for.
6. `density` is removed from `DataTable` and `MatrixTable`, with its three screen callers and one shared caller, because spec section 6 gives row height to the person. This is the one prop taken away.
7. `Btn variant="destructive"` (17 callers) is the quiet red outline, so no screen grows a loud button; the filled red is the new `danger`, used by a confirmed loss. `inverse` and `hero` keep compiling and draw as `ghost` and `primary` until their screens are rebuilt.
8. A status colour is drawn as the palette hue nearest by hue angle; a colour with under 40 of 255 between its channels has no hue and draws the neutral pill. Distance in RGB was rejected: it sends navy to teal.
9. Meta lines (`.tf-muted`, sub-lines, hints) move from full ink to `--ink2`, as spec section 6's two inks intend. Screens that used `text-muted-foreground` keep full ink (it is renamed to `text-foreground`), since they are rebuilt later.
10. The toaster, the bulk bar, the draft bar and the tooltip are the theme turned inside out (`--foreground` fill, `--card` text, a pair already audited), so the fixed `--ink-*` family is retired. A toast's tone is its icon's shape.
11. `Timeline` stays beside the new `ActivityFeed` until step 4 moves the order page; `Sections` stays beside `SettingsLayout` until step 6. Each is deleted with its last caller.
12. Figures. Start (Task 1): CSS 32.2 KB, initial JS 249.3 KB; with `classic.css` in, CSS 39.0 KB (the whole report set fits, so it was not narrowed). After Task 2 39.1 KB, 3 38.5 KB, 4 37.8 KB, 5 38.2 KB, 6 38.1 KB, 7 38.3 KB, 8 39.2 KB, 9 not recorded (within budget), 10 39.5 KB, 11 40.5 KB (over until Task 12, as ruled), 12 39.6 KB, 13 39.7 KB. Final (Task 14): CSS 39.7 KB (40,656 of 40,960 B by `gzip -c`; `npm run budget` prints 39.8), initial JS 249.3 KB.
