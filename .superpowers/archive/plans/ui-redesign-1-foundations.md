# UI redesign step 1: Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the app on the new tokens, seven themes, text size, density, new fonts and a per-person Appearance setting, with the old kit still rendering and the Commitment report pixel-identical.

**Architecture:** `tokens.css` gets one colour block per theme keyed by `data-theme` on `<html>`, a theme-free alias block that points every kit-era name at the new carriers (so the unrestyled kit draws in all seven themes until step 2), and today's values copied verbatim under `data-look="classic"`. The preference is a small store in `shared/lib/appearance.ts`; a blocking same-origin script (`public/theme.js`, the CSP allows no inline script) sets the three attributes before first paint.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind 4 (`@theme inline`), vitest (node), Playwright scripts, fonttools (one-off, via `uvx`).

**Spec:** `docs/superpowers/specs/2026-11-18-ui-redesign-design.md` (sections 4, 6, 9, 10). Reference base: `docs/redesign/ui-2026-11/base/` (`themes.json`, `tokens.css`, `audit.js`, `gen-tokens.mjs`), mockup `docs/redesign/ui-2026-11/mockups/foundations.html` (Appearance). House rules: `web/CLAUDE.md`.

**Order:** the three steps run one after another, 1 → 2 → 3 (this plan, `plans/ui-redesign-2-kit.md`, `plans/ui-redesign-3-shell.md`), never side by side: all three edit `kit.css`, `tokens.css`, `scripts/{smoke,journeys}.mjs` and `web/CLAUDE.md`, and step 3 draws with step 2's guard and names. What each plan owns where they met is in "Cross-plan rulings" at the end of this file.

All paths below are under `web/` and all commands run from `web/`, unless they start with `docs/` or `plans/`.

## Global Constraints

- No comments in code. Tokens only: no literal colour, radius, shadow or px font size in a rule or component. Layers and file limits as `web/CLAUDE.md` section 7 (component 400 lines, `.ts` module 300).
- Budgets: CSS 40 KB gzip, initial JS 260 KB (`npm run budget`). Fonts vendored, no third-party request.
- Five gates green after every task: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`.
- `npm run look:guard` prints `12 of 12 unchanged` after every task from Task 2 on. Never `--save` after Task 1.
- The Commitment report (`src/features/production/commitment/`) is not edited. A kit rule that sets a colour, fill or border ends in `:not([data-look="classic"] *)`.
- CSP is `script-src 'self'`: no inline `<script>`.
- WCAG 2.2 AA in every theme at 1440 and 420 px (`npm run smoke`).
- Theme ids, exactly: `day`, `paper`, `contrast` (light); `night`, `mocha`, `lamplight`, `contrast-night` (dark).
- Commits: one short imperative line, no body, no AI tag. Stage named paths only (`web/.look-guard/` stays untracked). Do not push.
- Smallest correct code: no generator script, no new dependency, nothing a later step might want.

## Review Focus

1. A stored preference that is malformed or old (`dark`, an unknown theme id, broken JSON): each bad field falls back to its default, nothing throws. Test in Task 5 (`readAppearance`) and Task 5's boot parity test.
2. `localStorage` blocked or throwing: the app renders the default and a choice still applies for the session. Test in Task 5 (store without storage; boot script with a throwing storage).
3. The device flips light/dark while the app is open on Match system: the theme follows without a reload. Test in Task 7 (journey, `emulateMedia`).
4. A second person signs in on the same browser: they get their own choice, the signed-out screens keep the device's last look. Test in Task 5 (owner switch).
5. Printing from a dark theme, and the Commitment report under a theme that is neither Day nor Night: print is dark ink on white; the report shows its light look under every light theme and its dark look under every dark one. Tests in Task 2 (print block, classic-dark selector list) and Task 1 (print baselines).

## Contract for steps 2 and 3

This is what the later plans consume. Tasks 2, 3 and 5 produce it.

**Attributes on `<html>`:** `data-theme="<id>"` always; `data-text="large"` or absent; `data-density="compact"` or absent.

**Colour carriers, defined in every theme block** (base name in brackets):

| Token | Meaning |
| --- | --- |
| `--background` [bg], `--card` [surface], `--surface2`, `--surface3` | page, sheet, tonal card, pressed/disabled |
| `--border` [line], `--control`, `--edge`, `--bw`, `--link-deco` | hairline, control border (3:1), card edge, border width, link underline |
| `--foreground` [ink], `--ink2`, `--placeholder` | the two inks and the placeholder |
| `--primary` [accent], `--primary-foreground` [on-accent], `--accent-soft`, `--accent-text`, `--ring` [focus] | the one action, selection, links, focus |
| `--danger-solid`, `--danger-soft`, `--danger-text`; same for `warning`, `success`, `info` | dot (3:1), pill fill, pill text (4.5:1) |
| `--hue-<name>-solid`, `-soft`, `-text` for `blue`, `violet`, `teal`, `pink`, `amber`, `green` | stage palette (base `st1`…`st6`, in that order: Search, Search QC, Typing, Typing QC, Ready to send, Sent) |
| `--scrim`, `--shadow-float`, `--shadow-modal`, `--logo-filter` | overlays |

Theme-free: `--state`, `--state-strong` (hover and pressed layers). Day solids of the six hues, for step 2's nearest-hue match: blue `#387BCC`, violet `#8864C1`, teal `#038C8C`, pink `#B65286`, amber `#9F7106`, green `#2E9046`.

Every carrier is also a Tailwind colour (`bg-surface2`, `text-ink2`, `bg-danger-soft`, `text-hue-teal-text`, `border-control`).

**Scales:** radius `--radius-xs` 6, `--radius-ctl` 12, `--radius-card` 18, `--radius-sheet` 24, `--radius-dialog` 28, `--radius-full` (`rounded-xs|ctl|card|sheet|dialog|full|none`). Shadow `shadow-float`, `shadow-modal`, `shadow-ring`, `shadow-none`. Type `--text-xs` 12, `--text-13`, `--text-sm` 14, `--text-15`, `--text-base` 16, `--text-lg` 18, `--text-xl` 20, `--text-page` 24, `--text-title` 32, `--text-fig` 44, each `calc(<rem> * var(--ts))`. Weights `--weight-regular` 400, `--weight-medium` 500, `--weight-semibold` 600. Density `--ctl-h`, `--row-h`, `--cell-py`, `--card-pad`, `--gap`, `--stack`, `--nav-h`; `--touch-target` stays 44 px. Faces `--font-sans`, `--font-mono`.

**Legacy aliases** (the alias block in `tokens.css`): every other name the kit uses today. Step 2 deletes the whole block in one task (its Task 12), once its kit names no alias, and moves `body` to `--text-base` (its Task 2).

**Preference** (`@/shared/lib/appearance`):

```ts
export type ThemeId = 'day' | 'paper' | 'contrast' | 'night' | 'mocha' | 'lamplight' | 'contrast-night'
export const THEMES: readonly { id: ThemeId; name: string; mode: 'day' | 'night'; why: string }[]
export interface Appearance { mode: 'system' | 'day' | 'night'; day: ThemeId; night: ThemeId; text: 'normal' | 'large'; density: 'comfortable' | 'compact' }
export const DEFAULT_APPEARANCE: Appearance
export function readAppearance(raw: string | null): Appearance
export function resolveTheme(a: Appearance, systemDark: boolean): ThemeId
export function pickTheme(a: Appearance, id: ThemeId): Appearance
export function currentAppearance(): Appearance
export function useAppearance(): Appearance
export function useThemeId(): ThemeId
export function setAppearance(patch: Partial<Appearance>): void
export function setAppearanceOwner(personId: string | null): void
```

Storage: `titlecrm.theme.<personId>` (JSON of `Appearance`) and `titlecrm.theme` (the last one applied on this device, read by `public/theme.js`). `useSession()` no longer has `theme` or `toggleTheme`. Route `/settings/appearance`, feature folder `src/features/configure/settings/`.

## File map

| File | Change |
| --- | --- |
| `scripts/look-guard.mjs` | print pass (T1), drive `data-theme` (T2) |
| `src/styles/tokens.css` | themes, aliases, classic copy (T2); scales (T3); faces (T4) |
| `src/styles/index.css` | `@theme` map, dark variant, print (T2); reference block (T3); `@font-face` (T4) |
| `src/styles/kit.css` | toast `--edge` rename (T2); compact rule (T3); contrast repoints (T7) |
| `tests/repo/contrast.test.ts`, `foundation-kit.test.ts`, `hygiene.test.ts` | rewritten or updated (T2, T3, T4) |
| `src/shared/lib/cn.ts` | radius, shadow, text lists (T3) |
| `src/styles/fonts/*` | two new faces, licence lines (T4) |
| `src/shared/lib/appearance.ts`, `public/theme.js`, `index.html` | new store, boot script (T5) |
| `tests/lib/appearance.test.ts`, `tests/repo/themeBoot.test.ts` | new (T5) |
| `src/domain/auth/SessionProvider.tsx`, `src/app/{TopBar.tsx,palette.ts,SearchPalette.tsx,Gallery.tsx}`, `src/shared/ui/{tablePrefs.ts,FilterBar.tsx,DataTable.tsx}` | theme state and toggle out, table density out (T2, T5) |
| `src/features/configure/settings/AppearancePage.tsx`, `src/app/{router.tsx,TopBar.tsx,palette.ts}`, `eslint.config.js` (FEATURES only) | screen and entries (T6) |
| `scripts/{smoke,journeys,shots}.mjs` | every theme (T2, T7) |
| `web/CLAUDE.md`, `docs/STATUS.md` | rewritten sections (T8) |

---

### Task 1: Baselines from the old look

**Files:**
- Modify: `scripts/look-guard.mjs`
- Output, untracked: `.look-guard/*.png`

**Interfaces:**
- Produces: 12 baselines named `<view>-<width>-<light|dark>[-print].png`. Later tasks keep these file names.

- [ ] **Step 1: Confirm nothing under `web/` has moved since the base**

Run (repo root): `git diff --stat 99467d4 HEAD -- web`
Expected: no output.

- [ ] **Step 2: Run the five gates and record the budget**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip && npm run budget`
Expected: all pass. Write the `CSS` and `initial JS` gzip figures into this plan's Ledger. If a gate fails, stop: step 0 of the spec is not done.

- [ ] **Step 3: Add a print pass to `look-guard.mjs`, still toggling `body.dark`**

After the screen shot of each view at 1440 px, call `page.emulateMedia({ media: 'print' })`, take the same `<main>` screenshot as `<view>-1440-<theme>-print.png`, then `page.emulateMedia({ media: 'screen' })`. No print pass at 390.

- [ ] **Step 4: Save and prove the baselines**

Run: `npm run preview &` then `npm run look:guard -- --save`, then `npm run look:guard`
Expected: `12 saved`, then `12 of 12 unchanged`.

Then, on the same preview: `npm run smoke && npm run journeys && npm run check:pricing && npm run flows:orders && npm run flows:billing && npm run flows:hr && npm run flows:setup`. Expected: all pass. A failure is step 0 of the spec (call 7), which has no plan of its own: stop and make the base green before Task 2.

- [ ] **Step 5: Commit the script only**

```bash
git add web/scripts/look-guard.mjs
git commit -m "Guard the Commitment report's print sheet"
```

### Task 2: Tokens and seven themes

**Files:**
- Modify: `src/styles/tokens.css`, `src/styles/index.css`, `src/styles/kit.css` (`.tf-toast` only), `src/domain/auth/SessionProvider.tsx:181`, `scripts/look-guard.mjs`, `scripts/smoke.mjs:128-130`, `scripts/shots.mjs:375`
- Test: `tests/repo/contrast.test.ts` (rewrite), `tests/repo/foundation-kit.test.ts`

**Interfaces:**
- Produces: the colour carriers, the alias block and the classic copy of the Contract. Radius, shadow, type and weight tokens keep today's values in this task.

- [ ] **Step 1: Rewrite `tests/repo/contrast.test.ts`**

Parse `tokens.css`: the seven ids are every `[data-theme="<id>"]` that opens a block; a theme's variables are its own block over the alias block, with `var(--x)` followed until a hex. Keep the existing `ratio()`.

```ts
const SURFACES = ['--background', '--card', '--surface2']
const STATES = ['danger', 'warning', 'success', 'info']
const HUES = ['blue', 'violet', 'teal', 'pink', 'amber', 'green']
const PAIRS: [string, string, number][] = [
  ...SURFACES.flatMap((s): [string, string, number][] => [
    ['--foreground', s, 4.5], ['--ink2', s, 4.5], ['--accent-text', s, 4.5], ['--primary', s, 4.5],
    ['--control', s, 3], ['--ring', s, 3],
  ]),
  ['--foreground', '--surface3', 4.5], ['--ink2', '--surface3', 4.5],
  ['--primary-foreground', '--primary', 4.5], ['--foreground', '--accent-soft', 4.5], ['--ink2', '--accent-soft', 4.5],
  ['--primary', '--accent-soft', 3], ['--card', '--foreground', 4.5], ['--placeholder', '--card', 4.5],
  ...STATES.flatMap((k): [string, string, number][] => [
    [`--${k}-text`, `--${k}-soft`, 4.5], [`--${k}-text`, '--background', 4.5], [`--${k}-text`, '--card', 4.5], [`--${k}-text`, '--surface2', 4.5],
    ['--foreground', `--${k}-soft`, 4.5], [`--${k}-solid`, `--${k}-soft`, 3], [`--${k}-solid`, '--card', 3], [`--${k}-solid`, '--surface2', 3],
  ]),
  ...HUES.flatMap((h): [string, string, number][] => [
    [`--hue-${h}-text`, `--hue-${h}-soft`, 4.5], [`--hue-${h}-solid`, `--hue-${h}-soft`, 3], [`--hue-${h}-solid`, '--card', 3], [`--hue-${h}-solid`, '--surface2', 3],
  ]),
  ['--destructive-foreground', '--destructive', 4.5], ['--secondary-foreground', '--secondary', 4.5],
  ['--sidebar-foreground', '--sidebar', 4.5], ['--hero-foreground', '--hero-to', 4.5], ['--hero-soft', '--hero-to', 4.5],
  ['--ink-text', '--ink', 4.5], ['--ink-meta', '--ink', 4.5],
]
```

Assertions: the ids are exactly the seven of Global Constraints; `describe.each(ids)` × `it.each(PAIRS)` expects both sides to resolve to a 6-digit hex and `ratio >= min`; every theme block defines the same set of names as `day`; in every theme the placeholder is quieter than a value (`ratio(placeholder, card) < ratio(foreground, card) - 4`). Print: inside `@media print` the `:root[data-theme]` rule sets `--background`, `--card`, `--surface2`, `--surface3` to `#fff` and every other hex carrier to the `day` block's value.

In `foundation-kit.test.ts`: drop the per-theme placeholder block (now here); replace `light`/`dark` with the `day` block; replace "keeps the old radii inside the classic block" with:

```ts
it('pins the old look inside the classic block', () => {
  const c = vars('[data-look="classic"],\nmain:has([data-look="classic"])')
  expect(c['--primary']).toBe('#1f4e8c')
  expect(c['--font-sans']).toContain('Manrope')
  expect(c['--text-sm']).toBe('0.875rem')
  expect(c['--radius-xs']).toBe('4px')
})
it('gives the classic block its dark values under exactly the dark themes', () => {
  const sel = tokens.match(/\n(:root:is\([^)]*\)) :is\(\[data-look="classic"\]/)?.[1] ?? ''
  expect([...sel.matchAll(/data-theme="([a-z-]+)"/g)].map((m) => m[1])).toEqual(['night', 'mocha', 'lamplight', 'contrast-night'])
})
```

- [ ] **Step 2: Run both tests, see them fail**

Run: `npx vitest run tests/repo/contrast.test.ts tests/repo/foundation-kit.test.ts`
Expected: FAIL (no `[data-theme]` block).

- [ ] **Step 3: Write the seven theme blocks in `tokens.css`**

Save today's file first: `git show 99467d4:web/src/styles/tokens.css > <scratch>/old-tokens.css`.

Selectors: `:root,\n[data-theme="day"] {`, then `[data-theme="<id>"] {` for the other six. Values: `docs/redesign/ui-2026-11/base/themes.json`, renamed by the Contract table (`bg`→`--background`, `surface`→`--card`, `line`→`--border`, `ink`→`--foreground`, `accent`→`--primary`, `on-accent`→`--primary-foreground`, `focus`→`--ring`, `<state>`→`--<state>-solid`, `st1..6`→`--hue-blue|violet|teal|pink|amber|green-solid`, `-soft` and `-text` kept; the rest keep their base name). Print the blocks from the JSON with a throwaway `node -e` rather than typing 300 hexes; do not commit a generator.

Per theme also: `--edge`, `--bw`, `--link-deco`, `--scrim`, `--shadow-float`, `--shadow-modal` and `color-scheme` copied from that theme's block in `docs/redesign/ui-2026-11/base/tokens.css`; `--logo-filter: none` in light themes and `brightness(1.7) saturate(0.65)` in dark ones; `-webkit-font-smoothing: antialiased` in dark ones; and `--placeholder`:

| day | paper | contrast | night | mocha | lamplight | contrast-night |
| --- | --- | --- | --- | --- | --- | --- |
| `#72757C` | `#756D60` | `#565656` | `#8C9095` | `#82879F` | `#918878` | `#999999` |

- [ ] **Step 4: Write the alias block, selector `:root,\n[data-theme] {`**

It replaces every colour declaration of today's `:root, body` block. The non-colour tokens of that block stay on `:root` unchanged.

```css
--card-foreground: var(--foreground); --popover: var(--card); --popover-foreground: var(--foreground);
--muted: var(--surface2); --muted-foreground: var(--foreground); --input: var(--control); --overlay: var(--scrim);
--primary-hover: color-mix(in oklab, var(--primary), var(--foreground) 12%);
--primary-active: color-mix(in oklab, var(--primary), var(--foreground) 20%);
--secondary: var(--accent-soft); --secondary-foreground: var(--foreground);
--accent: var(--accent-soft); --accent-foreground: var(--foreground);
--destructive: var(--danger-text); --warning: var(--warning-text); --success: var(--success-text); --info: var(--info-text);
--destructive-strong: var(--danger-text); --warning-strong: var(--warning-text); --success-strong: var(--success-text); --info-strong: var(--info-text);
--destructive-foreground: var(--card); --warning-foreground: var(--card); --success-foreground: var(--card); --info-foreground: var(--card);
--tone-brand-soft: var(--accent-soft); --tone-brand-fill: var(--accent-soft);
--tone-danger-soft: var(--danger-soft); --tone-danger-fill: var(--danger-soft);
--tone-warning-soft: var(--warning-soft); --tone-warning-fill: var(--warning-soft);
--tone-success-soft: var(--success-soft); --tone-success-fill: var(--success-soft);
--tone-info-soft: var(--info-soft); --tone-info-fill: var(--info-soft);
--sidebar: var(--background); --sidebar-foreground: var(--foreground); --sidebar-primary: var(--primary);
--sidebar-primary-foreground: var(--primary-foreground); --sidebar-accent: var(--accent-soft);
--sidebar-accent-foreground: var(--foreground); --sidebar-border: var(--border); --sidebar-ring: var(--ring);
--sidebar-hover: var(--state); --sidebar-wash: var(--state);
--hero-from: var(--surface2); --hero-to: var(--surface2); --hero: var(--surface2);
--hero-foreground: var(--foreground); --hero-soft: var(--ink2); --hero-mark: var(--primary);
--hero-glass: var(--state); --hero-glass-hover: var(--state-strong); --hero-glass-line: var(--control); --hero-ring: var(--ring);
--band: var(--surface2); --band-line: var(--border); --late-surface: var(--card);
--alert-surface: var(--warning-soft); --alert-surface-border: var(--warning-solid);
--chart-1: var(--hue-blue-solid); --chart-2: var(--hue-teal-solid); --chart-3: var(--hue-amber-solid);
--chart-4: var(--hue-violet-solid); --chart-5: var(--hue-pink-solid);
--state: color-mix(in srgb, var(--foreground) 8%, transparent);
--state-strong: color-mix(in srgb, var(--foreground) 14%, transparent);
--shadow-xs: none; --shadow-sm: none; --shadow-md: var(--shadow-float); --shadow-lg: var(--shadow-float); --shadow-xl: var(--shadow-modal);
```

Kept in this block as they are today: `--hairline`, `--focus-*`, `--scrollbar-thumb`, `--selection`, and the whole `--ink*` toaster family (a fixed dark surface in every theme). Delete `--control-w-sm` (no user). In `kit.css`, rename the toast's local `--edge` to `--toast-edge` (its declaration and its `var()` uses), since `--edge` is now a theme token.

- [ ] **Step 5: Copy the old look under classic**

Two blocks at the end of `tokens.css`:

- `[data-look="classic"],\nmain:has([data-look="classic"]) {`: every declaration of the saved `:root, body` block verbatim, then the five radius lines of the saved `[data-look="classic"]` block, then `font-family: var(--font-sans); font-weight: var(--weight-regular); color: var(--foreground);`.
- `:root:is([data-theme="night"], [data-theme="mocha"], [data-theme="lamplight"], [data-theme="contrast-night"]) :is([data-look="classic"], main:has([data-look="classic"])) {`: every declaration of the saved `body.dark` block verbatim.

In `index.css` (design layer): `main:has([data-look="classic"]) { background: var(--background); }`. The wrapper is `display: contents` and `<main>` shows the body's background, which is why `<main>` takes the classic tokens too.

- [ ] **Step 6: Update `index.css`**

- `@custom-variant dark`: `(&:where(:root:is([data-theme="night"], [data-theme="mocha"], [data-theme="lamplight"], [data-theme="contrast-night"]) *))`.
- `@theme inline`: add a `--color-<name>: var(--<name>)` line for every new carrier (`surface2`, `surface3`, `control`, `ink2`, `accent-soft`, `accent-text`, the twelve state names, the eighteen hue names).
- `body.dark { -webkit-font-smoothing }`: delete (now in the dark theme blocks). `body.dark .si-logo`: delete, and give `.si-logo` `filter: var(--logo-filter)`.
- `@media print`: `:root[data-theme] { … }` sets `--background`, `--card`, `--surface2`, `--surface3` to `#fff`, every other hex carrier to its `day` value, `--shadow-float` and `--shadow-modal` to `none`, `background: #fff`. A second rule, `:root[data-theme] :is([data-look="classic"], main:has([data-look="classic"])) { … }`, carries the old print declarations verbatim.

- [ ] **Step 7: Point the code and the scripts at `data-theme`**

- `SessionProvider.tsx:181`: `document.documentElement.dataset.theme = theme === 'dark' ? 'night' : 'day'` (Task 5 replaces this).
- `look-guard.mjs`: `themes = [['light', 'day'], ['dark', 'night']]`; set `document.documentElement.dataset.theme`; file names unchanged.
- `smoke.mjs`, `shots.mjs`: the same attribute in place of the `dark` class (`day`/`night`).

- [ ] **Step 8: Run the tests and the gates**

Run: `npx vitest run tests/repo && npm run lint && npm run typecheck && npm test && npm run build && npm run knip`
Expected: PASS. `classes.test.ts` names any `var()` left without a definition: add its alias, do not delete the test.

- [ ] **Step 9: Run the browser checks**

Run: `npm run preview &`, `npm run look:guard`, `npm run smoke`, `npm run budget`
Expected: `12 of 12 unchanged`; smoke passes in `day`, `night` and 420 px; CSS under 40 KB. A contrast failure in smoke is fixed by the rule in Task 7 Step 3.

- [ ] **Step 10: Commit**

```bash
git add web/src/styles web/src/domain/auth/SessionProvider.tsx web/scripts web/tests/repo
git commit -m "Put the tokens on seven themes keyed by data-theme"
```

### Task 3: Radius, shadow, type, text size and density scales

**Files:**
- Modify: `src/styles/tokens.css`, `src/styles/index.css` (`@theme` blocks), `src/styles/kit.css`, `src/shared/lib/cn.ts`, `src/app/sheet/Foundations.tsx`, and the files that name `text-3xl` or `text-display`
- Test: `tests/repo/foundation-kit.test.ts`, `tests/repo/hygiene.test.ts`

**Interfaces:**
- Consumes: Task 2's blocks.
- Produces: the Scales line of the Contract; `data-text` and `data-density` take effect.

- [ ] **Step 1: Change the tests**

`foundation-kit.test.ts`, with `root` the `:root` block and `day` the day block:

```ts
it('has the six radii', () => expect(['xs', 'ctl', 'card', 'sheet', 'dialog', 'full'].map((k) => root[`--radius-${k}`])).toEqual(['6px', '12px', '18px', '24px', '28px', '9999px']))
it('has two shadows in every theme', () => { expect(day['--shadow-float']).toBeDefined(); expect(day['--shadow-modal']).toBeDefined() })
it('scales every type step by --ts', () => {
  const steps = { xs: '0.75rem', '13': '0.8125rem', sm: '0.875rem', '15': '0.9375rem', base: '1rem', lg: '1.125rem', xl: '1.25rem', page: '1.5rem', title: '2rem', fig: '2.75rem' }
  for (const [k, v] of Object.entries(steps)) expect(root[`--text-${k}`]).toBe(`calc(${v} * var(--ts))`)
  expect(root['--text-3xl']).toBeUndefined()
  expect(root['--text-display']).toBeUndefined()
  expect(vars(':root[data-text="large"]')).toEqual({ '--ts': '1.125' })
})
it('weighs text at 400, 500 and 600', () => expect(['regular', 'medium', 'semibold'].map((k) => root[`--weight-${k}`])).toEqual(['400', '500', '600']))
it('keeps the 44 px target when compact', () => expect(vars(':root[data-density="compact"]')['--touch-target']).toBeUndefined())
```

Delete the old "resolves the radius tokens to 6, 12 and full" case. `hygiene.test.ts`: the radius alternation becomes `xs|ctl|card|sheet|dialog|full|none|sm|md|lg|xl|2xl`, the shadow one `float|modal|ring|none|xs|sm|md|lg|xl` (the second half of each is the legacy set step 2 removes).

- [ ] **Step 2: Run, see them fail**

Run: `npx vitest run tests/repo/foundation-kit.test.ts`
Expected: FAIL on the radii, the type steps and the weights.

- [ ] **Step 3: Write the scales on `:root` in `tokens.css`**

- Radius: the six of the Contract. Legacy, same sizes as today: `--radius-sm: var(--radius-xs)`; `--radius-md`, `--radius-lg`, `--radius-xl`, `--radius-2xl`: `var(--radius-ctl)`. Delete `--radius`.
- Type: `--ts: 1`; the ten steps of the test; `:root[data-text="large"] { --ts: 1.125; }`. Delete `--text-3xl` and `--text-display`.
- Weights: regular 400, medium 500, semibold 600; legacy `--weight-bold` and `--weight-extrabold`: `var(--weight-semibold)`.
- Density on `:root`: `--ctl-h: 3rem; --row-h: 3.75rem; --cell-py: 0.75rem; --card-pad: 1.5rem; --gap: 1rem; --stack: 2rem; --nav-h: 3rem;` and `:root[data-density="compact"] { --ctl-h: 2.75rem; --row-h: 2.875rem; --cell-py: 0.375rem; --card-pad: 1rem; --gap: 0.75rem; --stack: 1.5rem; --nav-h: 2.75rem; }`.

The classic block already pins every old value, so none of this reaches the report.

- [ ] **Step 4: Update the utilities**

- `index.css` reference block: add `--radius-ctl|card|sheet|dialog`, `--shadow-float`, `--shadow-modal`, `--text-15`, `--text-title`, `--text-fig`; remove `--text-3xl`, `--text-display`. `@theme inline`: add `--font-weight-bold: var(--weight-bold); --font-weight-extrabold: var(--weight-extrabold);`.
- `cn.ts`: `shadow: ['xs', 'sm', 'md', 'lg', 'xl', 'ring', 'float', 'modal']`, `radius: ['ctl', 'card', 'sheet', 'dialog']`, `text: ['xs', '13', 'sm', '15', 'base', 'lg', 'xl', 'page', 'title', 'fig']`.
- Every `text-3xl`, `text-display`, `var(--text-3xl)` and `var(--text-display)` in `src/` becomes `title` (`grep -rnE "text-(3xl|display)" src`; 3 kit rules, 1 `index.css` rule, 6 screens, 2 gallery rows).
- `kit.css`: the compact table rule's selector becomes `.tf-table--compact td, [data-density="compact"] .tf-table:not([data-look="classic"] *) td`.

- [ ] **Step 5: Run the tests, the gates and the guard**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`, then `npm run preview &` and `npm run look:guard`
Expected: PASS; `12 of 12 unchanged`.

- [ ] **Step 6: Commit**

```bash
git add web/src web/tests/repo
git commit -m "Rewrite the radius, shadow and type scales"
```

### Task 4: Fonts

**Files:**
- Create: `src/styles/fonts/GoogleSansFlex-Variable.woff2`, `src/styles/fonts/RobotoMono-Variable.woff2`
- Modify: `src/styles/fonts/LICENSE.txt`, `src/styles/index.css` (`@font-face`), `src/styles/tokens.css` (`--font-sans`, `--font-mono`)
- Test: `tests/repo/foundation-kit.test.ts`

**Interfaces:**
- Produces: `--font-sans: "Google Sans Flex", "Google Sans Flex Fallback", ui-sans-serif, system-ui, sans-serif`; `--font-mono: "Roboto Mono", "Roboto Mono Fallback", ui-monospace, monospace`.

Licence, checked 18 Nov 2026 on `github.com/google/fonts`: `ofl/googlesansflex/OFL.txt` and `ofl/robotomono/OFL.txt` are SIL OFL 1.1; Google Sans Flex declares no Reserved Font Name (`TRADEMARKS.md`), so a subset may keep the name. Roboto Flex is not needed.

- [ ] **Step 1: Add the failing test**

```ts
describe('the faces', () => {
  const index = read('src/styles/index.css')
  it('are Google Sans Flex and Roboto Mono, vendored', () => {
    expect(root['--font-sans']).toMatch(/^"Google Sans Flex", "Google Sans Flex Fallback"/)
    expect(root['--font-mono']).toMatch(/^"Roboto Mono", "Roboto Mono Fallback"/)
    for (const f of ['GoogleSansFlex-Variable.woff2', 'RobotoMono-Variable.woff2']) expect(index).toContain(`./fonts/${f}`)
    expect(read('src/styles/fonts/LICENSE.txt')).toMatch(/Google Sans Flex[\s\S]*Roboto Mono/)
  })
  it('measure their fallbacks', () => {
    for (const name of ['Google Sans Flex Fallback', 'Roboto Mono Fallback']) {
      const face = index.slice(index.indexOf(`font-family: '${name}'`))
      for (const p of ['ascent-override', 'descent-override', 'line-gap-override', 'size-adjust']) expect(face.slice(0, face.indexOf('}'))).toContain(p)
    }
  })
  it('keep Manrope and IBM Plex Mono for the classic report', () => expect(index).toMatch(/font-family: 'Manrope'[\s\S]*font-family: 'IBM Plex Mono'/))
})
```

Run: `npx vitest run tests/repo/foundation-kit.test.ts` — expected FAIL.

- [ ] **Step 2: Build the two files (one-off, in the scratch folder)**

Download `GoogleSansFlex[ROND,opsz,slnt,wdth,wght].ttf` and `RobotoMono[wght].ttf` from the two folders above. The glyph set is the code points of today's `Manrope-Variable.woff2` plus `U+20B9`.

```bash
uvx --from 'fonttools[woff]' fonttools varLib.instancer 'GoogleSansFlex[ROND,opsz,slnt,wdth,wght].ttf' ROND=0 slnt=0 wdth=100 wght=400:700 -o gsf.ttf
uvx --from 'fonttools[woff]' pyftsubset gsf.ttf --unicodes-file=keep.txt --flavor=woff2 --layout-features='kern,liga,calt,ccmp,locl,mark,mkmk,tnum,lnum' --output-file=GoogleSansFlex-Variable.woff2
uvx --from 'fonttools[woff]' fonttools varLib.instancer 'RobotoMono[wght].ttf' wght=400:600 -o mono.ttf
uvx --from 'fonttools[woff]' pyftsubset mono.ttf --unicodes-file=keep.txt --flavor=woff2 --output-file=RobotoMono-Variable.woff2
```

If the Google Sans Flex file is over 60 KB, add `opsz=18` to its instancer line. If a face lacks `U+20B9` (check its `cmap`), keep that face's rupee on the existing `-Rupee` subset by adding a `unicode-range: U+20B9` `@font-face` under the new family name, as Manrope has today.

- [ ] **Step 3: Measure the fallbacks**

With fontTools, for each new file and its local fallback (`LiberationSans-Regular.ttf` for Arial, `LiberationMono-Regular.ttf` for Courier New; both are metric-compatible): `w` = mean advance of the characters of `The quick brown fox jumps over the lazy dog 0123456789` divided by `unitsPerEm`. Then `size-adjust = w(new) / w(fallback)`, `ascent-override = hhea.ascent / (unitsPerEm × size-adjust)`, `descent-override = |hhea.descent| / (unitsPerEm × size-adjust)`, `line-gap-override = hhea.lineGap / (unitsPerEm × size-adjust)`, as percentages to two decimals. Write the eight numbers into the Ledger.

- [ ] **Step 4: Wire them**

`index.css`: `@font-face` for `'Google Sans Flex'` (`font-weight: 400 700`) and `'Roboto Mono'` (`font-weight: 400 600`), `font-display: swap`; fallback faces `'Google Sans Flex Fallback'` (`local('Arial'), local('Helvetica')`) and `'Roboto Mono Fallback'` (`local('Courier New'), local('Courier')`) with the measured numbers. The Manrope and IBM Plex Mono faces and their fallbacks stay. `tokens.css` `:root`: the two stacks above (the classic block keeps the old ones). `LICENSE.txt`: add the two copyright lines from the two `OFL.txt` files.

- [ ] **Step 5: Verify**

Run: the five gates, then `npm run preview &`, `npm run look:guard`, `npm run budget`
Expected: PASS; `12 of 12 unchanged`; CLS ≤ 0.05 on every route.

- [ ] **Step 6: Commit**

```bash
git add web/src/styles web/tests/repo/foundation-kit.test.ts
git commit -m "Vendor Google Sans Flex and Roboto Mono"
```

### Task 5: The appearance preference, applied before first paint

**Files:**
- Create: `src/shared/lib/appearance.ts`, `public/theme.js`, `tests/lib/appearance.test.ts`, `tests/repo/themeBoot.test.ts`
- Modify: `index.html`, `src/domain/auth/SessionProvider.tsx`, `src/shared/ui/tablePrefs.ts`, `src/shared/ui/FilterBar.tsx` (`ViewMenu`), `src/shared/ui/DataTable.tsx:185,322`, `tests/lib/tableGrid.test.ts:91`, `src/app/{TopBar.tsx,SearchPalette.tsx,palette.ts,Gallery.tsx}`, `tests/domain/shell-palette.test.ts`

**Interfaces:**
- Produces: the Preference block of the Contract, exactly.

- [ ] **Step 1: Write `tests/lib/appearance.test.ts`**

```ts
describe('readAppearance', () => {
  it('starts on Match system', () => expect(readAppearance(null)).toEqual({ mode: 'system', day: 'day', night: 'night', text: 'normal', density: 'comfortable' }))
  it('reads the old light or dark choice', () => {
    expect(readAppearance('dark')).toEqual({ ...DEFAULT_APPEARANCE, mode: 'night' })
    expect(readAppearance('light')).toEqual({ ...DEFAULT_APPEARANCE, mode: 'day' })
  })
  it('keeps each good field and drops each bad one', () =>
    expect(readAppearance('{"mode":"night","day":"mocha","night":"lamplight","text":"huge","density":"compact"}')).toEqual({ mode: 'night', day: 'day', night: 'lamplight', text: 'normal', density: 'compact' }))
  it('survives rubbish', () => { for (const raw of ['{', '[]', '42', '"paper"', '{"mode":{}}']) expect(readAppearance(raw)).toEqual(DEFAULT_APPEARANCE) })
})
describe('resolveTheme', () => {
  const a = { ...DEFAULT_APPEARANCE, day: 'paper', night: 'mocha' } as const
  it('follows the device on Match system', () => { expect(resolveTheme(a, false)).toBe('paper'); expect(resolveTheme(a, true)).toBe('mocha') })
  it('ignores the device otherwise', () => { expect(resolveTheme({ ...a, mode: 'day' }, true)).toBe('paper'); expect(resolveTheme({ ...a, mode: 'night' }, false)).toBe('mocha') })
})
describe('pickTheme', () => {
  it('fills the slot and stays on Match system', () => expect(pickTheme(DEFAULT_APPEARANCE, 'lamplight')).toEqual({ ...DEFAULT_APPEARANCE, night: 'lamplight' }))
  it('switches side when a fixed theme is picked', () => expect(pickTheme({ ...DEFAULT_APPEARANCE, mode: 'day' }, 'mocha')).toEqual({ ...DEFAULT_APPEARANCE, mode: 'night', night: 'mocha' }))
})
describe('the store', () => {
  it('keeps a choice with no storage at all', () => { setAppearanceOwner('a'); setAppearance({ text: 'large' }); expect(currentAppearance().text).toBe('large') })
  it('keeps each person their own and the device its last', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    setAppearanceOwner('a'); setAppearance({ mode: 'night' })
    setAppearanceOwner('b'); expect(currentAppearance()).toEqual(DEFAULT_APPEARANCE)
    setAppearanceOwner('a'); expect(currentAppearance().mode).toBe('night')
    setAppearanceOwner(null); expect(currentAppearance().mode).toBe('night')
    expect(localStorage.getItem('titlecrm.theme.a')).toBe(localStorage.getItem('titlecrm.theme'))
  })
  it('writes the three attributes', () => {
    const dataset: Record<string, string> = {}
    vi.stubGlobal('document', { documentElement: { dataset } })
    setAppearanceOwner('a'); setAppearance({ mode: 'night', night: 'mocha', text: 'large', density: 'compact' })
    expect(dataset).toEqual({ theme: 'mocha', text: 'large', density: 'compact' })
    setAppearance({ text: 'normal', density: 'comfortable' })
    expect(dataset).toEqual({ theme: 'mocha' })
  })
})
```

`memoryStorage()` is a `Map`-backed `getItem`/`setItem` in the test file. Unstub globals after each test.

- [ ] **Step 2: Write `tests/repo/themeBoot.test.ts`**

Run the text of `public/theme.js` with `vm.runInNewContext` in a sandbox holding `localStorage`, `matchMedia` and `document.documentElement.dataset`. For each raw value in `[null, 'dark', 'light', '{', '{"mode":"system","day":"paper","night":"mocha","text":"large","density":"compact"}', '{"mode":"night","night":"nope"}']` and each of system light and dark, the dataset equals `{ theme: resolveTheme(readAppearance(raw), dark) }` plus `text: 'large'` and `density: 'compact'` when `readAppearance(raw)` says so. One more case: `localStorage.getItem` throws, and the dataset is `{ theme: 'day' }` on a light device.

- [ ] **Step 3: Run both, see them fail**

Run: `npx vitest run tests/lib/appearance.test.ts tests/repo/themeBoot.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 4: Write `src/shared/lib/appearance.ts`**

Signatures from the Contract. `THEMES` in the order of Global Constraints with these names and lines (the `why` is the card's one line):

| id | name | why |
| --- | --- | --- |
| day | Day | The default |
| paper | Paper | Long reading, low glare |
| contrast | High contrast | Maximum legibility |
| night | Night | For the dark hours |
| mocha | Catppuccin Mocha | The palette many already love |
| lamplight | Lamplight | Dim and warm, for tired eyes |
| contrast-night | High contrast night | Maximum legibility in the dark |

One `createStore` (`@/shared/lib/store`) holding the owner, the value and the device's dark flag. `readAppearance` accepts `day` only from light themes and `night` only from dark ones. `setAppearanceOwner(id)` loads `titlecrm.theme.<id>` (default when absent) or, for `null`, `titlecrm.theme`. Every change writes the owner's key (when there is one) and `titlecrm.theme`, then sets `dataset.theme`, and sets or deletes `dataset.text` and `dataset.density`. Storage and `document` access are wrapped so a missing or throwing one is ignored. When `window.matchMedia` exists, a `change` listener on `(prefers-color-scheme: dark)` updates the dark flag and re-applies. The store starts from `titlecrm.theme`, so the first render agrees with the boot script.

- [ ] **Step 5: Write `public/theme.js` and load it**

A classic script that reaches everything through `globalThis` (the lint config gives plain `.js` no browser globals), with the same reading rules as `readAppearance` and `resolveTheme`, inside one `try` whose `catch` sets `data-theme="day"`. In `index.html`, as the first child of `<head>` after the charset meta: `<script src="/theme.js"></script>`.

- [ ] **Step 6: Run both tests, see them pass**

Run: `npx vitest run tests/lib/appearance.test.ts tests/repo/themeBoot.test.ts`
Expected: PASS.

- [ ] **Step 7: Take the theme out of `SessionProvider`**

Delete `Theme`, `themeKey`, `storedTheme`, `keepTheme`, `themeFor`, the `picked` state, `theme` and `toggleTheme` (type and value). Keep `themeOwner` and replace the body-class effect with `useEffect(() => setAppearanceOwner(themeOwner), [themeOwner])`.

Callers: `TopBar.tsx:163`: delete the light/dark item (Task 6 adds Appearance). `palette.ts`: delete `THEME` and its item; `SearchPalette.tsx` loses the `THEME` branch; `shell-palette.test.ts` loses the two theme assertions and the `THEME` import. `Gallery.tsx`: the Seg becomes a `Select` over `THEMES` with `value={useThemeId()}` and `onChange={(id) => setAppearance(pickTheme(currentAppearance(), id))}`.

- [ ] **Step 8: Take density out of the table's own preferences**

`tablePrefs.ts`: delete `density` from `TablePrefs` and `readPrefs`, delete `setDensity`; keep the `Density` type (the `density` prop of `DataTable` and `MatrixTable` stays a table's designed default until step 2). `FilterBar.tsx` `ViewMenu`: delete the radio group and the `density` prop; the trigger's label becomes `View: columns`. `DataTable.tsx:185`: `const compact = density === 'compact'`. `tableGrid.test.ts:91`: drop `density` from the expected object. Update any script that names `View: density and columns` (`grep -rn "density and columns" scripts`).

- [ ] **Step 9: Gates**

Run: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add web/src web/public/theme.js web/index.html web/tests
git commit -m "Keep each person's theme, text size and density"
```

### Task 6: Settings › Appearance

**Files:**
- Create: `src/features/configure/settings/AppearancePage.tsx`
- Modify: `src/app/router.tsx`, `src/app/TopBar.tsx`, `src/app/palette.ts`, `eslint.config.js` (add `'configure/settings'` to `FEATURES`, nothing else), `src/app/trail.ts` (`OWN_PAGES` gains `settings: 'Appearance'`; step 3 keeps that name when `/settings/$section` arrives), `scripts/smoke.mjs` (route list)
- Test: `tests/domain/shell-palette.test.ts`

**Interfaces:**
- Consumes: `THEMES`, `useAppearance`, `useThemeId`, `setAppearance`, `pickTheme` from Task 5.
- Produces: route `/settings/appearance`, open to anyone signed in. Step 6 of the spec moves it into the Settings layout.

- [ ] **Step 1: Write the failing checks**

`shell-palette.test.ts`: `expect(labels(STAFF_SEARCH, 'appearance', 'Actions')).toEqual(['Appearance'])`. Add `'/settings/appearance'` to `routes` in `scripts/smoke.mjs`.

Run: `npx vitest run tests/domain/shell-palette.test.ts` — expected FAIL (no such action).

- [ ] **Step 2: Build the page from shared components**

`screen('/settings/appearance', () => import('@/features/configure/settings/AppearancePage'))` beside `/security`. The page is `PageHead` (title `Appearance`, sub `How Title CRM looks on this device. Only you see these choices, and they are saved as you make them.`) and three `Card`s with a `SectionHead` each:

- **Theme.** `Switch` `Match system`, described by `Follow this device’s light and dark setting: one theme in the light, another in the dark.` On: `setAppearance({ mode: 'system' })`. Off: `setAppearance({ mode: <mode of the theme in use> })`. Then two radio groups of `Radio card={{ title: name, detail }}`, one per mode, legends `When the device is in light mode, use` / `When the device is in dark mode, use` on Match system and `Light themes` / `Dark themes` otherwise. `detail` is the theme's `why` over a swatch: a `span` with `data-theme={id}` and `aria-hidden`, holding three small blocks `bg-background`, `bg-card` and `bg-primary` with a `border-control` edge. On Match system each group has its own `name` and its checked card is that slot; otherwise both groups share one `name` and the checked card is `useThemeId()`. Every change is `setAppearance(pickTheme(appearance, id))`.
- **Text size.** `Normal` (`Fits the most on a screen.`) and `Large` (`Everything grows together.`): `setAppearance({ text })`.
- **Density.** `Comfortable` (`Taller rows and more air. Easier late in the shift.`) and `Compact` (`More rows on a screen. Buttons stay just as easy to hit.`): `setAppearance({ density })`.

Entries: in `TopBar.tsx`'s account menu, after Security, `{ label: 'Appearance', onSelect: () => navigate({ to: '/settings/appearance' }) }`; in `palette.ts`, where the theme item was, `{ key: '/settings/appearance', label: 'Appearance', hint: 'Theme, text size and density' }`. This task owns both entries: step 3 (its Task 3) reorders the account menu around the `Appearance` item and keeps its label and target, and its palette rewrite keeps the action.

No Save button: each choice applies and is kept at once, with no toast. The mockup's Sample card and the "16 px / 18 px" wording wait for step 2, when the kit and the body size are new.

- [ ] **Step 3: Verify**

Run: the five gates, then `npm run preview &` and `npm run smoke`
Expected: PASS, `/settings/appearance` renders and passes axe in `day`, `night` and 420 px.

- [ ] **Step 4: Commit**

```bash
git add web/src web/eslint.config.js web/scripts/smoke.mjs
git commit -m "Add the Appearance settings page"
```

### Task 7: Smoke in every theme, and the journey

**Files:**
- Modify: `scripts/smoke.mjs`, `scripts/journeys.mjs`, `scripts/shots.mjs` (only if it names a theme), `src/styles/kit.css` (contrast repoints)

**Interfaces:**
- Consumes: the seven ids, read from `tokens.css` by `/\[data-theme="([a-z-]+)"\] \{/g`, so the scripts hold no second list.

- [ ] **Step 1: Make smoke audit every theme at both widths**

Per route: at 1440, for each theme set `document.documentElement.dataset.theme` and `audit(page, route, id)`; set the viewport to 420 and do the same as `audit(page, route, id + ' 420px')`; the sideways-scroll and Stage-list checks run once at 420 as now. `SMOKE_THEMES=day,mocha` narrows the list for a fix loop; unset means all seven.

- [ ] **Step 2: Run it**

Run: `npm run build && npm run preview &`, `npm run smoke`
Expected: a list of `color-contrast` failures, or a pass.

- [ ] **Step 3: Fix each failure by repointing, never by restyling**

- Text in a state colour: `var(--<state>-text)`. A label on a state fill: `background: var(--<state>-text); color: var(--card)`. A dot, bar or border: `var(--<state>-solid)`. Second ink: `var(--ink2)`, never an opacity or a mix.
- Use only a pair in `PAIRS` (`tests/repo/contrast.test.ts`). If the rule needs a pair that is not there, add the pair to the test first and see it pass in all seven themes.
- A changed rule that the classic report also reads gets `:not([data-look="classic"] *)` on the new declaration and keeps its old one for classic. `npm run look:guard` after every batch.

Repeat Steps 2 and 3 until smoke passes.

- [ ] **Step 4: Add the appearance journey to `journeys.mjs` (staff)**

Account menu → `Appearance`. Turn `Match system` off, choose `Night`: `html` has `data-theme="night"`. Choose `Large` and `Compact`: `data-text="large"`, `data-density="compact"`. Block `**/assets/*.js`, reload: the three attributes are already set (only `/theme.js` ran); unblock and reload. Turn `Match system` on, choose `Catppuccin Mocha` in the dark group, `page.emulateMedia({ colorScheme: 'dark' })`: `data-theme` becomes `mocha` with no reload; back to `light`: `day`. Put Normal and Comfortable back so later journeys start clean.

- [ ] **Step 5: Run everything in the browser**

Run: `npm run smoke && npm run journeys && npm run check:pricing && npm run flows:orders && npm run flows:billing && npm run flows:hr && npm run flows:setup && npm run look:guard && npm run budget`
Expected: all pass; `12 of 12 unchanged`. A flow that walked the table's density radio or the theme toggle changes in this commit.

- [ ] **Step 6: Commit**

```bash
git add web/scripts web/src/styles/kit.css web/tests/repo/contrast.test.ts
git commit -m "Run axe in every theme and walk the appearance settings"
```

### Task 8: Rewrite the rules, record the state

**Files:**
- Modify: `web/CLAUDE.md` (invariant 2, invariant 5, "Keyboard, theme and phones", the Gates paragraph, "Security headers"), `docs/STATUS.md`, this plan's Ledger

**Interfaces:**
- Produces: the written contract steps 2 to 7 read.

- [ ] **Step 1: Invariant 2**

Rewrite the first bullet (tokens on `:root`, one block per theme by `data-theme` on `<html>`, the alias block and why it exists, the classic copy on `[data-look="classic"]` and `main:has(...)`), the radius and shadow paragraph (six radii, two shadows, the legacy names and that step 2 removes them), the Ink paragraph's contrast sentence (every pair in `PAIRS`, in every theme), the `look:guard` sentence (`data-theme` `day`/`night`, screen and print, `12 of 12 unchanged`; baselines are local and are regenerated from Task 1's commit), and add the rule "a new dark theme is added in four places: `THEMES`, `public/theme.js`, the `dark` variant and the classic-dark selector". Replace "The navy refresh" lead with one sentence saying its tokens are aliases until step 2; leave the component paragraphs alone.

- [ ] **Step 2: Invariant 5**

The ten steps and `--ts`; body stays `--text-sm` until step 2 moves it to `--text-base`; weights 400/500/600; two inks (`--foreground`, `--ink2`) and `--placeholder`, no third; faces Google Sans Flex and Roboto Mono with the eight measured fallback numbers from the Ledger, Manrope and IBM Plex Mono only inside the classic report; mono only for money and count columns.

- [ ] **Step 3: Theme, gates and CSP paragraphs**

Theme: the `Appearance` shape, the two storage keys, `shared/lib/appearance.ts`, `public/theme.js` and why it is a file (CSP `script-src 'self'`), Settings › Appearance and the account menu entry, table density now the person's. Smoke: every theme at 1440 and 420, `SMOKE_THEMES`. Phones: `BottomNav` text unchanged.

- [ ] **Step 4: `docs/STATUS.md`**

Step 1 done, what the app looks like until step 2 (new colours, fonts and themes on the old kit shapes), the Ledger's rulings that the owner should see, what is next (step 2).

- [ ] **Step 5: Final verification**

Run: the five gates, `npm run budget`, `npm run smoke`, `npm run look:guard`
Expected: all pass. Record the final CSS and initial-JS figures in the Ledger.

- [ ] **Step 6: Commit**

```bash
git add web/CLAUDE.md docs/STATUS.md plans/ui-redesign-1-foundations.md
git commit -m "Record the foundations of the UI redesign"
```

---

## How the old kit keeps rendering until step 2

The kit and the screens are not restyled here. They keep reading their old names (`--muted`, `--input`, `--destructive-strong`, `--hero-*`, `--sidebar-*`, `--shadow-lg`, `--radius-md`, `--weight-bold` …), and the alias block resolves each to a new carrier chosen from an audited pair, so every screen draws in all seven themes at AA. What changes on screen in step 1: colours, faces, weights, a flat page head and sidebar in the sheet's colours, no shadow at rest. What does not: layout, radii (still 6 and 12), sizes (body still 14 px), component shapes. The old state names keep their old meaning (text-safe: `--warning` is `--warning-text`), because 218 utilities such as `text-warning` print text in them.

## Ledger (rulings, spec section 11)

1. Existing names win where the base reuses a word: base `accent` is `--primary`; `--accent` stays the soft fill; base `card` is `--surface2`; `--card` stays the sheet; base `ink` is `--foreground`, and `--ink*` stays the toaster.
2. State and stage trios are `-solid` / `-soft` / `-text`; the bare state names are legacy aliases of `-text`.
3. Sizes stay in `rem` (the browser's own font size still counts); Large multiplies by `--ts`.
4. The type steps keep their Tailwind-style names and gain `15`, `title` and `fig`; `3xl` (30) and `display` (33) are gone. `--text-page` stays 24 (the phone title and the KPI value).
5. No token generator in the product: the values are ported once and `contrast.test.ts` is the audit.
6. `--placeholder` is not in the base; it is `--ink2` mixed toward `--card` to 4.6:1 (7.2:1 in the two contrast themes).
7. The classic report takes a verbatim copy of today's tokens rather than a hand-picked subset; `look:guard` gains a print pass.
8. Before first paint is a same-origin blocking script reading `titlecrm.theme`, a device copy of the last applied preference, because the person is not known that early. Signed-out screens use the same copy.
9. A person's old table density (`titlecrm.tables`) is not migrated.
10. The Appearance page ships without the mockup's Sample card until step 2.
11. Baseline figures (Task 1, measured in Task 8 from a build of 4c2ca03): CSS 28.4 KB, initial JS 248.8 KB. Final (Task 8, 954400a): CSS 32.2 KB, initial JS 249.3 KB (gzip, as `scripts/budget.mjs` counts them; the budget's browser half was not run).
12. Fallback metrics (Task 4): Google Sans Flex Fallback ascent 96.35%, descent 28.53%, line gap 0%, size-adjust 100.26%; Roboto Mono Fallback ascent 104.79%, descent 27.1%, line gap 0%, size-adjust 100%. Google Sans Flex is fixed at `opsz=18` (82 KB without it, 31 KB with). Roboto Mono has no `U+20B9`; its rupee is the IBM Plex Mono `-Rupee` subsets under the `Roboto Mono` name.

## Cross-plan rulings

Made when the three plans were read together (18 Nov 2026). Each line: what, where, why.

1. Order is 1 → 2 → 3, one after another. Head of each plan. All three edit `kit.css`, `tokens.css`, `smoke.mjs`, `journeys.mjs` and `web/CLAUDE.md`, and step 3 needs step 2's guard `G` and a kit with no legacy name.
2. The shell's look belongs to plan 3 Task 3; plan 2 Task 8 only moves the eleven shell families to the new names and the guard (it keeps the lock, sign-in, `tf-dot`, `tf-skip`, `tf-bare` and the app's own rules). Both tasks restyled the same rules with different values, and plan 2's would have resized `<main>` with no hold in `look:guard`.
3. The sheet is `.tf-column`, not `.tf-main`. Plan 3 Task 3; plan 2 Task 8 and Ledger 4 changed. In `AppShell` `.tf-main` holds the top bar and `.tf-column` holds `<main>`. Four round corners on a desktop, the top two on a phone, as `base/components.css` `.sheet`.
4. `--sidebar-width: 16.5rem` is set once, in plan 3 Task 3. Removed from plan 2's contract, file map and Task 8.
5. A nav count is plain text with no toned fill. Plan 3 Task 3; plan 2's toned count dropped. It is what the base draws (`.nav .count`).
6. The account menu's `Appearance` item and the palette's `Appearance` action are made in plan 1 Task 6; plan 3 Task 3 reorders the menu around the item and Task 2 keeps the action. Plan 1's own journey (Task 7) needs them before step 3.
7. `/settings/appearance` is named `Appearance` in the trail. Plan 1 Task 6 (`OWN_PAGES`), plan 3 Task 2 (a test case added). Plan 1 said only "as security is named" and plan 3's trail rewrite had no case for it.
8. `LEGACY` in plan 2 Task 1 no longer matches `var(--sidebar-width)`. The token stays and plan 3 reads it; the old pattern would have failed `kitGuard` and `legacyNames` on it.
9. The alias block goes in one task, plan 2 Task 12. Plan 1's contract said "as each alias loses its last user"; reworded.
10. Table density needs no change: plan 1 Task 5 takes it out of `tablePrefs` and the View menu (label `View: columns`), plan 2 Tasks 6 and 7 remove the `density` prop, the `Density` type and the three screen callers. Checked against `DataTable.tsx`, `tableModel.ts`, `MatrixTable.tsx`.
11. `look-guard.mjs` is edited three times and no more: plan 1 Task 1 (print pass), plan 1 Task 2 (`data-theme`), plan 3 Task 3 (hold the old frame). Plan 3's hold now applies its column rule above 820 px only; as written it would have moved the two 390 px shots.
12. Plan 3 Task 3 moves the four offsets that clear the phone bar (`tf-savebar`, `tf-bulk`, the scroll padding, `<main>`'s bottom padding). The bar grows from 56 to 72 px there and those rules hold the old height as a literal.
13. Plan 1 Task 1 now runs smoke, journeys, pricing and the four flows before the first token change. Spec call 7 (step 0) has no plan, and the five gates alone do not prove it.
14. Plan 3 Task 1 names every moved reader (`ServerLeave`, `ServerPayslips`, `ServerLeads`, `ServerLeadDetail`, `ServerAssignment`, `ServerLoanDetail`) and its closing grep expects the `/payslips/$personId` readers to remain. It said "the second reader" and "prints nothing", which the unmoved payslip page makes untrue.
15. Plan 3 Task 3 no longer cites `kit.css` lines 292–374 or deletes the `--sidebar-*` aliases. Step 2 rewrites the file and Task 12 already removed them.
16. Contrast pairs: the spec names `themes.json`'s pair list; the list is `pairs()` in `base/audit.js`. `PAIRS` in Task 2 holds all of it, with the accent held to 4.5:1 instead of 3:1, and passes in the seven themes as written (computed from `themes.json`).
17. Spec call 5's hue picker in the Workflow editor is step 6's; plan 2 Task 2 gives it `HUES` and `HUE_HEX`. No task in steps 1 to 3 builds it, on purpose.
18. The test listings stay in full. They hold the decided values (pairs, menus per person, redirect targets), not an implementation; no step was left as a transcript of code to type.
