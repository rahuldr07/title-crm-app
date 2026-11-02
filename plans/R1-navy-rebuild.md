# R1 · Navy rebuild of the web UI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild every screen of `web/` on the approved navy design system. Start from a new token layer and a new component kit, then rebuild the screens one navigation group at a time, and finish by deleting `design.css`.

**Architecture:** Keep the parts that are not UI: `src/data`, `src/domain`, `src/shared/lib`, the routes, the stores and the tests. Rebuild the UI layer.

- **Styles:** `src/styles/tokens.css` and `src/styles/kit.css` replace `design.css`.
- **Kit:** `src/shared/ui` is rewritten on Radix, cmdk and Sonner. Screens import these wrappers and never the primitives.
- **Kit API:** the wrappers screens use most keep their export names and props, so every untouched screen still compiles and runs while the kit changes under it.
- **Screens:** each nav group is then rebuilt on the kit, with the patterns the element sheet decided: stage pipeline, facets, glyph statuses, due chips with zone, refusals, the right-hand peek sheet and the Ink toaster.

**Tech Stack:** React 19, TypeScript, Vite 8, TanStack Router and Table, Tailwind 4, Radix (`radix-ui`), `cmdk`, `sonner` 2, `react-hook-form`, `zod`, vitest (node), Playwright scripts. No new runtime dependency.

**Spec:**
- `docs/redesign/design-system/index.html` (the element sheet), `tokens.css` and `components.css` in the same folder.
- `docs/redesign/60-design-system.md` §1.15 (D1–D11).
- The N1–N8 decisions on the sheet.
- `docs/redesign/00-index.md` (nav map, product rules).
- `docs/redesign/10-…50-*.md` (per-screen logic) and `70-flows.md` (cross-cutting findings).
- `docs/redesign/prototype/` (screen layouts).

## Real counts (measured on `main`, 2 Nov 2026)

| | |
| --- | --- |
| Screens | 326 `.tsx` files. Features: production 63, hrms 67, configure 33, business 26, insight 24, auth 14, reference 4, platform 1. About 36k lines. |
| Kit use | `Button` 181 imports, `Layout` 180, `Card` 139, `Banner` 103, `Controls` 98, `PageHead` 96, `UiProvider` 93, `Form` 86, `DetailList` 81, `Chip` 75, `DataTable` 65, `Kpi` 39, `Tabs` 28. |
| Legacy classes | 65 class selectors in `design.css`. About 1,950 `className` sites in `features/` and `app/`, led by `gr` 296, `mono` 185, `sd` 128 and `rw` 88. |
| Toasts | 213 `toast(` calls in 90 files, all `toast(message: string)`. At least one passes a refusal (`if (refused) toast(refused)`). |
| CSS budget | `scripts/budget.mjs`: CSS ≤ 22 KB gzip, initial JS ≤ 260 KB, chunk ≤ 115 KB, LCP ≤ 2500 ms, CLS ≤ 0.05. |

## Global Constraints

- **Branch.** Work on `redesign-navy`, cut from `main`. Never push.
- **Commits.** Commit only once the owner has said to commit. Each message is one short imperative line with no AI tag.
- **Gate after every task** (from `web/`):
  - `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`
  - then `npm run budget`, then `npm run preview` with `npm run smoke && npm run check:pricing && npm run journeys` against it.
  - `smoke` runs axe on every route in light, dark and at 420 px, and fails below AA.
- **No comments in code; no new docs in `web/`.** The rules learnt go in `web/CLAUDE.md` (Task 20).
- **Time** is read through `now()` (`@/shared/lib/clock`), and never `new Date()` or `Date.now()`.
- **Layers** run `data → shared/lib → domain → shared/{hooks,ui,editors} → features → app`. A feature never imports another feature, and screens never import `shared/ui/primitives/*`.
- **Replace, don't add.** A new component lands with the callers that replace the old code, because knip fails on anything unused.
- **File size.** `.tsx` stays under 400 lines and `.ts` under 300.
- **Tokens are the contract.** No literal colour, radius or shadow in a component. Dark values sit under `body.dark`, which already matches `.dark` in the new token file (D11).
- **Type.** No text under 12 px, and the page title is 24 px (D3). There is no grey text: `--muted-foreground` aliases `--foreground` (D2).
- **Sizes.** Sidebar 256 px, top bar 64 px, content max 1510 px (D7). Spinner on busy buttons only (D8). Keep the left drawer on phones and add the right sheet for peeks (D9).
- **Copy.**
  - Every time shows its zone (ET for clients, IST for staff), with a `.tf-zone` abbr.
  - Money is USD on the client side and INR on the staff side, and never shows without `can('pricing')`.
  - A refusal names the capability and who can grant it, and is never a toast.
- **Phones.** No page scrolls sideways at 420 px. Queue actions and bottom-nav items are 44 px; everything else meets the 24 px target.

## Review Focus

1. **Phone width.** The stage pipeline, the facets, tables, dialogs and the toaster at 420 px. The page never scrolls sideways; the pipeline scrolls in its own box. Covered in Task 8 (smoke route) and in every screen task.
2. **Money leaking.** The new toast `rec`/`text`, KPI tiles, the peek sheet and facet counts must not print `$` or `₹` for a person without `pricing`. Task 7 adds a test; `check:pricing` covers the screens.
3. **Refusal as toast.** Any `toast(refused…)` must become an inline `Refusal`. Task 7 adds a repo test that fails on a toast call whose argument names `refus`.
4. **Single-key shortcuts.** `j`, `k`, `n`, `f` and `r` must not fire while focus is inside a listbox, menu, sheet or dialog. Task 5 adds a test on `shortcutAllowed()`.
5. **Company colours on the glyph pill.** A company can recolour a status (for example yellow `#EAB308`). The pill draws the colour as a ring with ink text, so contrast never depends on that colour. Task 4 adds a test that the pill's text colour is a token and not `--c`.

---

## Phase A · Foundation

### Task 1: Navy tokens, fonts and the scale tests

**Files:**
- Create: `web/src/styles/tokens.css`: the navy tokens from `docs/redesign/design-system/tokens.css`, with `.dark` changed to `body.dark` (keep the `prefers-color-scheme` block guarded by `body:not(.light)`), plus the `--ink-*` toast tokens.
- Create: `web/src/styles/fonts/Manrope-Variable.woff2` and `IBMPlexMono-{400,500,600}.woff2` (OFL, latin subset, from the Google Fonts API; keep the `LICENSE.txt` entries). DM Sans is not vendored: nothing in the kit uses `--font-secondary`, which aliases `--font-sans`.
- Modify: `web/src/styles/index.css`:
  - `@import './tokens.css'` before `design.css`.
  - `@font-face` for the new faces, with fallback `ascent-override`, `descent-override`, `line-gap-override` and `size-adjust` computed from each file's head, hhea and OS/2 tables (`fontTools`).
  - The `@theme inline` map renamed to the new tokens (`--color-primary`, `--radius-xs…2xl`, `--shadow-xs…xl`, `--text-2xs…display`).
  - Compatibility aliases (`--ink`, `--gr`, `--brand`, `--hair`, `--sh1`, `--sh2`, `--r-*`, `--t-*`) pointing at the new tokens, kept until Task 20.
- Modify: `web/src/shared/lib/cn.ts`, so the `text` list names the new steps.
- Modify: `web/tests/repo/hygiene.test.ts`: the radius scale becomes `xs sm md lg xl 2xl full` and the shadow scale `xs sm md lg xl` (D5). Drop the button-glow exception (D1).
- Create: `web/tests/repo/contrast.test.ts`.
- Create: `web/tests/repo/legacy.test.ts`.
- Delete: `web/src/styles/fonts/Geist*.woff2` once nothing names them.

**Interfaces:**
- Produces:
  - CSS custom properties `--background --foreground --card --popover --muted --muted-foreground --primary(-hover/-active/-foreground) --secondary(-foreground) --accent(-foreground) --border --input --ring --success(-strong) --warning(-strong) --destructive(-strong) --info(-strong) --tone-{brand,info,success,warning,danger}-{fill,soft} --sidebar* --chart-1..5 --ink --ink-surface --ink-foreground --ink-text --ink-meta --ink-line --ink-shadow --ink-{ok,warn,err,info,brand} --radius-{xs,sm,md,lg,xl,2xl,full} --shadow-{xs,sm,md,lg,xl} --hairline --text-{2xs,xs,13,sm,base,lg,xl,2xl,3xl,display,page} --control-h(-sm,-lg) --touch-target --sidebar-width --topbar-height --content-max-width --z-{sticky,sidebar,overlay,modal,popover,toast}`.
  - `tests/repo/legacy.test.ts` exports nothing. It holds `const CEILING = <measured>` and the 65 legacy selectors read from `design.css`.

- [ ] **Step 1: Write `contrast.test.ts`.** Parse `src/styles/tokens.css` for the `:root` and `body.dark` blocks and assert each WCAG ratio, in both themes:

```ts
it.each([
  ['--foreground', '--background', 4.5], ['--foreground', '--card', 4.5],
  ['--primary-foreground', '--primary', 4.5], ['--secondary-foreground', '--secondary', 4.5],
  ['--destructive-strong', '--card', 4.5], ['--warning-strong', '--card', 4.5],
  ['--success-strong', '--card', 4.5], ['--info-strong', '--card', 4.5],
  ['--input', '--card', 3], ['--ring', '--card', 3],
  ['--sidebar-foreground', '--sidebar', 4.5], ['--ink-text', '--ink', 4.5], ['--ink-meta', '--ink', 4.5],
])('%s on %s meets %s:1 in light and dark', (fg, bg, min) => { … })
```

- [ ] **Step 2: Run it.** `npx vitest run tests/repo/contrast.test.ts` should FAIL with "cannot read src/styles/tokens.css".
- [ ] **Step 3: Write `legacy.test.ts`.**
  - Collect the class selectors of `src/styles/design.css`.
  - Count every whole-word use inside a `className` string in `src/features` and `src/app`.
  - Assert `count <= CEILING`, with `CEILING` set to today's count.
  - Each screen task lowers `CEILING` to its new count. Task 20 sets it to 0 and then deletes the test with `design.css`.
- [ ] **Step 4: Land the tokens, fonts, theme map, aliases, `cn` list and hygiene scales.** The aliases are what keep every legacy screen rendering, now in navy.
- [ ] **Step 5: Run the gate.** All of it passes. In `npm run shots`, every screen is navy and readable in both themes.
- [ ] **Step 6: Commit** `Land the navy tokens and fonts` (if allowed).

### Task 2: The kit stylesheet

**Files:**
- Create: `web/src/styles/kit.css` in the `design` layer. Port from `docs/redesign/design-system/components.css` only the `tf-*` rules the kit uses:
  - btn (with `aria-busy` spinner), field, input, input-group, textarea, check, radio, switch, why
  - status (glyph), due, zone, avatar, owners, kpi, hero, alert, refusal, assume
  - table (sticky, pin, compact, sort, click, tfoot), pager
  - tabs (underline, segmented, pill), pipe/stage, facet, filterbar
  - pop/listbox/option/trigger, menu, tooltip, popover
  - dialog (head, icon, fact, footer, phone bottom sheet), sheet
  - toast (Ink, mini, ring, progress), toaster more-pill
  - meter, progress, timeline, track, empty, skeleton, savebar, sidebar, nav-item, kbd
- Modify: `web/src/styles/index.css`: `@import './kit.css'` after `tokens.css`.

**Interfaces:**
- Produces: the `tf-*` class names listed above, which are the only class names kit components emit for visuals (layout uses Tailwind utilities).

- [ ] **Step 1:** Port the rules, and replace every literal colour with its token. Remaining literals must be from the `--ink-*` set or `rgb(255 255 255 / x)` on ink.
- [ ] **Step 2:** `npm run build && npm run budget`. CSS must be ≤ 22 KB gzip. If it is over, drop the rules no component uses yet; each later task adds back the rules it needs.
- [ ] **Step 3: Commit** `Add the navy kit stylesheet` (if allowed).

## Phase B · The kit

Each kit task rewrites the named files in `web/src/shared/ui/` and keeps the listed exports. Old props that no screen passes after the task are removed, which knip enforces. Pure logic goes in `web/src/shared/lib/` with a vitest test.

### Task 3: Buttons and fields

**Files:**
- Modify: `web/src/shared/ui/primitives/button.tsx`. `buttonVariants` takes `variant: 'primary'|'secondary'|'outline'|'ghost'|'destructive'|'link'` and `size: 'sm'|'md'|'lg'|'icon'`, and emits `tf-btn tf-btn--<variant> tf-btn--<size>`.
- Modify: `web/src/shared/ui/Button.tsx`:
  - Keep `Btn`, `Press`, `IconButton`, `LinkButton`, `Pill` and `Parent`.
  - Add the props `busy?: boolean` (sets `aria-busy`, keeps the label, blocks clicks) and `why?: string` (N5).
- Modify: `web/src/shared/ui/Controls.tsx`:
  - Keep `Input`, `Textarea`, `Checkbox`, `Switch` and `Radio` with their `label`/`field` contract.
  - Add `zone?: 'ET'|'IST'` and `prefix`/`suffix` on `Input`, rendered as a `tf-input-group`.
  - Placeholders are italic and in full ink.
- Create: `web/src/shared/ui/Why.tsx`: `export function Why({ id, children }: { id: string; children: ReactNode })` renders `.tf-why` with the lock icon.
- Test: `web/tests/lib/buttonProps.test.ts`.
- Create: `web/src/shared/lib/buttonProps.ts`: `export function disabledWithWhy(disabled: boolean | undefined, why: string | undefined, id: string): { disabled?: true; 'aria-describedby'?: string }`.

**Interfaces:**
- Produces: `Btn` props `{ variant?, size?, busy?, why?, ... }`, `Why`, and `disabledWithWhy`.

- [ ] **Step 1: Write the failing test.**
  - `disabledWithWhy(true, 'Needs the server', 'b1')` equals `{ disabled: true, 'aria-describedby': 'b1-why' }`.
  - `disabledWithWhy(false, 'x', 'b1')` equals `{}`.
  - `disabledWithWhy(true, undefined, 'b1')` throws `"A disabled control says why"`.
- [ ] **Step 2:** Run `npx vitest run tests/lib/buttonProps.test.ts`. It should FAIL.
- [ ] **Step 3:** Implement it, then rewrite `button.tsx`, `Button.tsx`, `Controls.tsx` and `Why.tsx`. A `disabled` `Btn` without `why` is a type error: `why` is required when `disabled` is `true`, using a discriminated prop type.
- [ ] **Step 4:** Fix every call site the type error names. Each gets the real reason, taken from the screen's rule in `docs/redesign/1x-…50-*.md`.
- [ ] **Step 5:** Run the gate. Then **commit** `Rebuild buttons and fields on the navy kit` (if allowed).

### Task 4: Status, time, people and figures

**Files:**
- Create: `web/src/domain/orders/statusGlyph.ts`: `export function statusGlyph(code: string, map: StatusMap): { kind: 'step'; n: number } | { kind: 'pause' } | { kind: 'done' } | { kind: 'canceled' }`.
  - Main stages are numbered in workflow order: Search 1, WIP 1, Search QC 2, Typing 3, Typing QC 4, RTS 5, Upload 6.
  - Doc Req, Hold, Fee Approval, Eff Date and Clarification get `pause`.
  - Sent gets `done`, and Canceled gets `canceled`.
- Create: `web/src/shared/lib/due.ts`: `export function dueTone(at: Date, sent: Date | null | undefined, paused: boolean, ref: Date): 'late'|'soon'|'ok'|'paused'|'done'|'canceled'`. "Soon" means under 4 h.
- Modify: `web/src/shared/ui/Chip.tsx`:
  - `Chip` keeps `kind` and becomes `tf-badge`.
  - Add `Status({ code }: { code: string })`, which renders a `tf-status` with `--c` and the glyph.
  - `Due({ at, sent, standing, zone })` renders `tf-due tf-due--<tone>`, with the time, a `<abbr title>` zone and the relative text.
- Create: `web/src/shared/ui/Zone.tsx`: `Zone({ z }: { z: 'ET'|'IST' })`.
- Modify: `web/src/shared/ui/Avatar.tsx`: adds `Owners({ stages }: { stages: (Person | null)[] })`, with an empty slot for nobody yet and a conflict slot.
- Modify: `web/src/shared/ui/Kpi.tsx`: `Kpi` gains `tone?: 'warn'|'bad'|'ok'` and `pressed?: boolean`; adds `Hero({ eyebrow, title, text })`.
- Modify: `web/src/shared/ui/Bar.tsx`: `Bar` becomes `Meter({ value, max, tone? })` (`tf-meter`). `BarRow` and `BarGrid` keep their names.
- Test: `web/tests/domain/statusGlyph.test.ts`, `web/tests/lib/due.test.ts`, `web/tests/repo/statusPill.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `statusGlyph('search', STATUS)` gives `{kind:'step',n:1}`; `'docreq'` gives `{kind:'pause'}`; `'sent'` gives `{kind:'done'}`; `'canceled'` gives `{kind:'canceled'}`; an unknown code throws.
  - With `ref = SEED_NOW`: `dueTone(SEED_NOW - 6h, null, false, ref)` is `'late'`, `+2h` is `'soon'`, `+5h` is `'ok'`, `paused` is `'paused'`, and `sent` set is `'done'`.
  - `statusPill.test.ts` reads `kit.css` and asserts that `.tf-status` sets `color: var(--foreground)` and that `--c` appears only in `border-color`/`background` of `.tf-status__glyph`.
- [ ] **Step 2:** Run them. They should FAIL.
- [ ] **Step 3:** Implement the two functions and the components. Replace every hand-made status chip and `Due` across `features/`, which the type checker finds via the `kind` → `code` change for status chips.
- [ ] **Step 4:** Run the gate. Then **commit** `Draw statuses with their glyph and times with their zone` (if allowed).

### Task 5: Listbox family (select, combobox, multi, person picker, menu)

**Files:**
- Create: `web/src/shared/lib/listbox.ts`:

```ts
export interface Opt<T extends string> { v: T; label: string; group?: string; desc?: string; meta?: string; disabled?: string; short?: string }
export function filterOpts<T extends string>(opts: Opt<T>[], q: string): Opt<T>[]
export function step<T extends string>(opts: Opt<T>[], from: number, by: 1 | -1): number
export function summarise<T extends string>(opts: Opt<T>[], chosen: T[]): string
export function needsSearch(count: number): boolean
```

- Modify: `web/src/shared/lib/shortcuts.ts`: `export function shortcutAllowed(target: EventTarget | null): boolean` is false inside `input, textarea, select, [contenteditable], [role=listbox], [role=menu], [role=dialog]`.
- Modify: `web/src/shared/ui/Combobox.tsx`:
  - `Combobox<T>({ label, options, value, onChange, multi?, placeholder?, search?, invalid?, why?, facet? })` on Radix Popover and `cmdk`.
  - The listbox has groups, the check mark, an option `desc` line, a `meta` slot (person load meter), and disabled options that show their reason.
  - Multi-select has a footer with Clear and Done. On phones it becomes a bottom sheet below 640 px.
- Modify: `web/src/shared/ui/Controls.tsx`: `Select<T>` becomes Radix Select for 7 options or fewer; with more it delegates to `Combobox`.
- Create: `web/src/shared/ui/PersonPicker.tsx`: `PersonPicker({ label, people, value, onChange, stage })`. Options carry `meta` = done/target, `disabled` = the leave reason, and a warn tone at target. Picking someone at target calls `onOverTarget(person)` instead of `onChange`.
- Modify: `web/src/shared/ui/RowActions.tsx`: on Radix DropdownMenu. A destructive item comes last, in red, and opens a dialog.
- Test: `web/tests/lib/listbox.test.ts`, `web/tests/domain/shortcuts.test.ts` (extend).

- [ ] **Step 1: Write the failing tests.**
  - `filterOpts` matches on label, group or desc, case-insensitive.
  - `step` skips options that are disabled and wraps around.
  - `summarise` over `[MGR, CSS, TCI]` gives `'MGR +2'`, over `[]` gives `''`, and uses `short` when it is present.
  - `needsSearch(8)` is false and `needsSearch(9)` is true.
  - `shortcutAllowed` is false for an element inside `[role=listbox]` (use a minimal fake with `closest`).
- [ ] **Step 2:** Run them. They should FAIL.
- [ ] **Step 3:** Implement the functions, then the components. Replace the six pickers listed in M3 (client, county, person ×4) with `Combobox` or `PersonPicker`. Native `<datalist>` and `<select>` go.
- [ ] **Step 4:** Run the gate. Then **commit** `Rebuild dropdowns as one listbox` (if allowed).

### Task 6: Dialogs, confirmations and the peek sheet

**Files:**
- Modify: `web/src/shared/ui/primitives/dialog.tsx` and `sheet.tsx`: the new look, three widths (`sm` 26 rem, `md` 32 rem, `lg` 44 rem), and a bottom sheet with a handle below 640 px. The scrim is `rgb(6 14 28 / 0.5)` with a 3 px blur.
- Create: `web/src/shared/ui/Confirm.tsx`:

```ts
export interface ConfirmSpec {
  intent: 'check' | 'override' | 'loss'
  title: string; body: ReactNode; facts?: [string, string][]
  confirm: string; cancel: string
  reason?: { label: string; placeholder: string }
  typeToConfirm?: string
  onConfirm: (reason?: string) => void | Promise<void>
}
export function useConfirm(): (spec: ConfirmSpec) => void
```

  The confirm button stays disabled, with a `Why`, until the reason has 3 or more characters or the typed text equals `typeToConfirm`. Clicking outside closes the dialog only while nothing has been typed. Focus returns to the opener.
- Create: `web/src/shared/ui/Peek.tsx`: `Peek({ title, eyebrow, sub, children, actions, open, onOpenChange })` is the right-hand sheet (N8). It is a full page below 640 px.
- Modify: `web/src/shared/ui/UiProvider.tsx`: the modal stack keeps `openModal`, `closeModal` and `confirmLeave`. `confirmLeave` uses `useConfirm` with intent `loss`.
- Modify: the step-up dialog (search `StepUp` under `src/features/auth/security`) to the `check` intent, with the action named in its body.
- Test: `web/tests/lib/confirmGate.test.ts` against `export function canConfirm(spec: Pick<ConfirmSpec,'reason'|'typeToConfirm'>, typed: string): boolean` in `web/src/shared/lib/confirmGate.ts`.

- [ ] **Step 1: Write the failing test.**
  - With `reason`: `'ab'` is false and `'abc'` is true.
  - With `typeToConfirm '4192254-2'`: `' 4192254-2 '` is true and `'4192254'` is false.
  - With neither, it is always true.
- [ ] **Step 2:** Run it. It should FAIL. Then implement it.
- [ ] **Step 3:** Rebuild the primitives, `Confirm`, `Peek` and `UiProvider`. Move every `window`-style confirmation and hand-built confirm dialog in `features/` onto `useConfirm`.
- [ ] **Step 4:** Run the gate. Then **commit** `Rebuild dialogs with intent and a peek sheet` (if allowed).

### Task 7: The Ink toaster

**Files:**
- Modify: `web/src/shared/ui/primitives/sonner.tsx`:
  - `Toaster({ lift })` renders Sonner with `position="bottom-right"`, `visibleToasts={3}`, `expand={false}`, `gap={12}`, `offset` raised by `lift` above the bottom nav, `hotkey={['altKey','KeyT']}` and `toastOptions={{ unstyled: true }}`.
  - It also renders a `+N more · Clear all` pill read from `useSonner()` when `toasts.length > 3`.
- Create: `web/src/shared/ui/InkToast.tsx`: `InkToast({ id, spec }: { id: string | number; spec: ToastSpec })` renders the `tf-toast` markup from the sheet: icon tile, title, `rec` chip plus "just now", text, action (with the countdown ring when `undo`), link, progress bar, and the close button.
- Create: `web/src/shared/lib/toastSpec.ts`:

```ts
export type ToastTone = 'ok' | 'info' | 'warn' | 'err' | 'loading' | 'mini'
export interface ToastSpec { tone?: ToastTone; title: string; rec?: string; text?: string; action?: { label: string; on: () => void; undo?: boolean; quiet?: boolean }; link?: { label: string; on: () => void }; progress?: number }
export function normalise(input: string | ToastSpec): Required<Pick<ToastSpec, 'tone' | 'title'>> & ToastSpec
export function durationOf(spec: ToastSpec): number
```

  `durationOf` gives ok 4000, info 5000, warn 8000, undo 10000, mini 2000, and `Infinity` for err and loading.
- Modify: `web/src/shared/ui/UiProvider.tsx`: `toast(input: string | ToastSpec)` stays backward-compatible, and gains `toast.promise(p, { loading, success, error })` and `toast.progress(id, value, rec?)`.
- Test: `web/tests/lib/toastSpec.test.ts`, `web/tests/repo/toastRules.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `normalise('Saved')` equals `{ tone: 'ok', title: 'Saved' }`.
  - `durationOf({ title: 'x', action: { label: 'Undo', on, undo: true } })` is `10000`, and `durationOf({ tone: 'err', title: 'x' })` is `Infinity`.
  - `toastRules.test.ts` (a) fails on any `toast(` whose first argument's identifier or string contains `refus`, and (b) fails on any `toast(` in a file that has no `can('pricing')`/`canSeePricing` guard when its argument contains `$` or `₹`.
- [ ] **Step 2:** Run them. They should FAIL: rule (a) hits the existing `toast(refused)` sites.
- [ ] **Step 3:** Implement the code. Fix each `toast(refused)` site by rendering an inline `Refusal` (Task 8) in the place the action was taken. Until Task 8 lands, use `Banner tone="danger"`; Task 8 switches it.
- [ ] **Step 4:** Upgrade the toasts the journeys exercise to `ToastSpec` with a `rec` chip:
  - assignment: Undo with the ring
  - payment: View
  - payroll approve
  - order move: Undo
  - export: progress
  - copy order number: mini

  The other string toasts keep working as `ok` and are upgraded in their screen task.
- [ ] **Step 5:** Run the gate. Then **commit** `Replace toasts with the Ink toaster` (if allowed).

### Task 8: Messages, tables and the filter bar

**Files:**
- Modify: `web/src/shared/ui/Banner.tsx`:
  - `Banner({ tone: 'danger'|'warning'|'info'|'success', title, children, action? })` becomes `tf-alert`.
  - Add `Refusal({ cap, what, who, back? })` (`tf-refusal`).
  - `Assumption` keeps its signature and becomes `tf-assume`; `Empty` becomes `tf-empty`.
- Modify: `web/src/shared/ui/DataTable.tsx` and `MatrixTable.tsx`:
  - Sticky header; a pinned first column below 640 px.
  - `density: 'compact' | 'comfortable'` (default comfortable; My work and Orders pass compact).
  - Sortable headers via `aria-sort`; a clickable row opens with Enter and shows a navy edge.
  - `footer?: ReactNode[]`; `TableBar` is merged into `FilterBar`.
- Create: `web/src/domain/orders/stageCounts.ts`: `export function stageCounts(orders: Order[], hit: (o: Order) => boolean): { code: string; n: number; late: number }[]`, in workflow order, followed by the waiting stages.
- Create: `web/src/shared/lib/filterSummary.ts`: `export function filterSummary(shown: number, total: number, noun: string, parts: string[]): string`, giving `"Showing 5 of 17 open orders in Search, for MGR."`. With `shown === 0` it gives `"No open orders in Search, for MGR. Take a filter off to see more."`.
- Create: `web/src/shared/ui/FilterBar.tsx`:
  - `FilterBar({ pipeline?, search?, facets, summary, onClear, onSave? })`
  - `StagePipeline({ counts, chosen, onToggle })`: an empty stage is dashed with `aria-disabled` and a title; empty waiting stages fold into one line.
  - `Facet` is `Combobox` with `facet` set.
  - State lives in the route's search params through TanStack Router `validateSearch`.
- Test: `web/tests/domain/stageCounts.test.ts`, `web/tests/lib/filterSummary.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  - Seed orders on `SEED_NOW` give Search 9 with 2 late, WIP 0, Search QC 1, Typing 3, Typing QC 1, RTS 1, Upload 1, Doc Req 1. Use the seed's real figures; if they differ from these, assert the seed's.
  - Check the `filterSummary` outputs given above.
- [ ] **Step 2:** Run them. They should FAIL. Then implement.
- [ ] **Step 3:** Rebuild `Banner`, `DataTable`, `MatrixTable` and `FilterBar`. Switch Task 7's temporary refusals to `Refusal`. Every `.fbar` and `TableBar` caller moves to `FilterBar`.
- [ ] **Step 4:** Run the gate (smoke at 420 px is the check for the pipeline). Then **commit** `Rebuild tables and the filter bar` (if allowed).

### Task 9: Page frame, cards, details, tabs and forms

**Files:**
- Modify: `web/src/shared/ui/PageHead.tsx`: `PageHead({ eyebrow?, title, sub?, actions? })` has a 24 px title, and its actions wrap under it on phones. `SectionHead`, `SecHead` and `EmbedHead` keep their names.
- Modify: `web/src/shared/ui/Card.tsx` (`tf-panel`), `DetailList.tsx` (`KeyValues` → `tf-kv`, `Timeline` → `tf-timeline`), `Tabs.tsx` (`Tabs` underline, URL-bound; `Seg` segmented, with a count slot and a `danger` count tone), `Form.tsx` (`Fields` grid, `FormActions`, and `SaveState` becomes the sticky `tf-savebar`), `Layout.tsx` (`Inline` and `Note` stay, on the space scale), `Skeleton.tsx` (`tf-skeleton`) and `Avatar.tsx`.
- Create: `web/src/shared/ui/Track.tsx`: `Track({ steps }: { steps: { label: string; state: 'done'|'now'|'blocked'|'todo'; meta?: string }[] })` for order progress.

- [ ] **Step 1:** Rebuild the files. The type checker drives the call-site fixes.
- [ ] **Step 2:** Run the gate. Then **commit** `Rebuild the page frame, cards, tabs and forms` (if allowed).

### Task 10: The in-app element sheet

**Files:**
- Modify: `web/src/app/Gallery.tsx` (dev-only `/gallery`). Rebuild it as the element sheet: each kit component in each state, both themes, with data from the seed.
- Modify: `web/scripts/shots.mjs`: add `/gallery` at 1440 px and 420 px, light and dark.

- [ ] **Step 1:** Build the page. Compare `npm run shots` of `/gallery` against `docs/redesign/design-system/index.html` side by side. Differences are bugs in the kit and get fixed here.
- [ ] **Step 2:** Run the gate. Then **commit** `Show the navy kit at /gallery` (if allowed).

## Phase C · Shell

### Task 11: App shell and the signed-out pages

**Files:**
- Modify: `web/src/app/`:
  - `AppShell.tsx`: 256 px sidebar, 64 px top bar, content max 1510 px.
  - `Sidebar.tsx`: `--sidebar` navy, group labels, badges, and the active item from `--sidebar-primary`.
  - `TopBar.tsx`: crumb, ⌘K search, notifications, theme, person.
  - `BottomNav.tsx`, `CommandPalette.tsx` (cmdk on the kit's listbox look), `NoticePanel.tsx` (a `Peek`), `LockScreen.tsx`, `ImpersonationBanner.tsx`, `RouteError.tsx`, `NotFound.tsx` and `RoutePending.tsx` (skeleton).
- Modify: `web/src/features/auth/**` (sign-in, invite, reset, recover, forgot, security). The `--si-*` sub-theme folds into the core tokens (D4).
- Modify: `web/scripts/journeys.mjs` if a role or name it finds changes.

- [ ] **Step 1:** Rebuild them. The `--si-*` tokens are deleted.
- [ ] **Step 2:** Run the gate. In journeys, every role signs in and reaches its home. Lower `CEILING` in `legacy.test.ts`.
- [ ] **Step 3: Commit** `Rebuild the app shell and sign-in in navy` (if allowed).

## Phase D · Screens, one nav group at a time

Every screen task has the same shape:
- Rebuild each page in its folders on the kit, following the layout in `docs/redesign/prototype/js/screens-*.js` and the logic in the named `docs/redesign/*.md`.
- Remove every legacy class from those folders and lower `CEILING` to the new count.
- Upgrade that group's string toasts to `ToastSpec` with `rec`.
- Fix the UI-level findings from `docs/redesign/70-flows.md` that land in the group: raw codes on screen, copy errors such as "rejectd" and "2th", refusals.
- Add the group's tab and dialog URLs to `shots.mjs`.
- Update `journeys.mjs` names in the same task.
- End with the gate and a commit.

Pure logic a page needs goes in a `.ts` beside it with a test. Business rules stay where they are.

### Task 12: Production A: My work, How I'm doing, Dashboard
Folders: `features/production/{my-work,my-performance,dashboard}`. Spec: `docs/redesign/10-production-orders.md`, `11-production-workflow.md`.
- My work:
  - `DataTable density="compact"` with the stage pipeline over the queue.
  - The `j`/`k`/`n`/`f`/`r` shortcuts are kept, gated by `shortcutAllowed`.
  - The finish and rate flows use `useConfirm`.
  - The "Moved to …" toast has Undo and the ring.
- Dashboard: the hero band ("2 orders are past due…"), KPI tiles that filter, and the late-by-day columns chart on `--chart-1`/`--chart-5`.
- Commit: `Rebuild My work, How I'm doing and the dashboard`.

### Task 13: Production B: Orders, order detail, new order, intake, commitment
Folders: `features/production/{orders,intake,commitment}`. Spec: `10-production-orders.md`.
- Orders list:
  - `FilterBar` with the stage pipeline and facets for Client, Product, County, Due and Stage owner, URL-bound.
  - The stage owners strip.
  - A row's peek opens `Peek`; Enter opens the page.
- Order detail: underline tabs (Details, Assignment, Quality, Documents, History) with `Track` and `Timeline`.
- New order: county via `Combobox` (grouped by state); the due preview carries ET.
- Commit: `Rebuild orders, order detail and intake`.

### Task 14: Production C: Assignment
Folder: `features/production/assignment`. Spec: `11-production-workflow.md`.
- `PersonPicker` with load meters.
- Over target goes through `useConfirm({ intent: 'override', reason })`.
- Swap and reassign toasts carry Undo.
- The exception count is a `Kpi` with `tone="bad"`. The journey for a lead checks it falls.
- Commit: `Rebuild assignment on the person picker`.

### Task 15: Business: Leads, Invoicing, Clients
Folders: `features/business/*`. Spec: `20-business.md`.
- Leads pipeline uses `tf-board`.
- Invoicing: USD amounts in mono with tabular figures, `Due` for aging, and the payment toast with View.
- Every money figure stays behind `pricing` (`check:pricing`).
- Commit: `Rebuild leads, invoicing and clients`.

### Task 16: HRMS A: Attendance, Leave, Recruitment
Folders: `features/hrms/{attendance,leave,recruitment}`. Spec: `30-hrms.md`.
- The leave calendar uses `tf-cal`.
- Every time is IST with its tag.
- The recruitment board stacks below 561 px.
- Commit: `Rebuild attendance, leave and recruitment`.

### Task 17: HRMS B: Payroll, Payslips, My payslips, Petty cash, Loans
Folders: `features/hrms/{payroll,payslips,petty-cash,loans}`. Spec: `30-hrms.md`.
- The pay run steps are a `Track`.
- Approve and Mark paid go through step-up `useConfirm({ intent: 'check' })`. This fixes the missing step-up noted in `70-flows.md`.
- Payslips get the "Download PDF" toast with progress.
- INR is formatted Indian style (`₹18,42,600`).
- Commit: `Rebuild payroll, payslips, petty cash and loans`.

### Task 18: Reference and Insight: Counties, Link monitor, Reports
Folders: `features/reference/*`, `features/insight/reports`. Spec: `40-reference-insight.md`.
- County coverage uses `Combobox` grouped by state.
- Link monitor statuses use `Status`-like glyph pills (ok, broken).
- Reports charts read the window that is chosen, which fixes "reports ignore the window" from `70-flows.md`.
- Export shows a progress toast.
- Commit: `Rebuild counties, link monitor and reports`.

### Task 19: Configure, Platform, Onboarding, Staff detail
Folders: `features/configure/*`, `features/platform`, `shared/editors/*`. Spec: `50-shell-auth-configure.md`.
- Roles matrix in `MatrixTable` with the pinned first column (40vw cap below 561 px).
- Capability toggles are `Switch` controls, each with a `Why` when locked.
- Changing a role steps up.
- `StaffForm`, `ClientForm` and `RoleForm` move to the new `Form`/`Fields`.
- Commit: `Rebuild configure, platform and the editors`.

## Phase E · Retire the old look

### Task 20: Delete `design.css` and rewrite the rules

**Files:**
- Delete: `web/src/styles/design.css`, the compatibility aliases in `index.css`, `web/tests/repo/legacy.test.ts`, and any `shared/ui` export knip now reports unused.
- Modify: `web/CLAUDE.md`. Rewrite invariant 2 (tokens and kit: `tokens.css` and `kit.css`, the seven radii and five shadows, the Ink tokens) and invariant 5 (the new type scale, no text under 12 px, the vendored Manrope and IBM Plex Mono and their fallback numbers). Add the toast, dialog, listbox and refusal rules. The keyboard section gains `shortcutAllowed`.
- Modify: `docs/STATUS.md`: the rebuild is done; next is the owner's walk-through.
- Modify: `docs/redesign/60-design-system.md` §1.12 to map old to navy, replacing the teal table.

- [ ] **Step 1:** `grep -rn "design.css" web/` returns nothing.
- [ ] **Step 2:** Run the full gate, plus `npm run shots` for every route at 1440 and 420, light and dark. Review the shots against the prototype.
- [ ] **Step 3: Commit** `Retire the old stylesheet` (if allowed).
