# UI redesign step 3: Shell and navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every person a menu shaped by what they hold, move the app onto the new addresses with every old address redirecting, and restyle the shell to direction A.

**Architecture:** One pure rule, `menuFor(who)` in `src/domain/auth/menu.ts`, decides the sidebar, the phone bar, the palette's pages and the landing page from a `MenuWho` (capabilities plus three facts about the person). New addresses that merge several of today's screens are *hosts*: a route in `src/app` that lazy-loads today's screen for the chosen part (`?part=`) and shows a `Seg` when the person has more than one; later steps replace each host with the rebuilt page. Every old path stays registered and renders `Moved`, which redirects through one tested table, so the ~130 existing `to: '/old'` call sites, toasts, setup steps and scripts keep working untouched.

**Tech Stack:** React 19, TypeScript, TanStack Router, Tailwind 4 over `tokens.css` / `kit.css`, vitest (node), Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-18-ui-redesign-design.md` (section 4 calls 3, 4, 6, 9, 11, 12, 13; sections 5, 6 "Shell", 9, 10). Task map: `docs/redesign/ui-2026-11/task-map.md` (2, 5.1–5.7). Mockup: `docs/redesign/ui-2026-11/mockups/foundations.html` (Shell view), `docs/redesign/ui-2026-11/base/{base.js,components.css}` (section 2, shell). Consumes `plans/ui-redesign-1-foundations.md` ("Contract for steps 2 and 3"). House rules: `web/CLAUDE.md`.

All paths below are under `web/` and all commands run from `web/`, unless they start with `docs/` or `plans/`.

## Global Constraints

- Order: after steps 1 and 2 are merged (1 → 2 → 3, never side by side). From step 1 this step uses the tokens, `data-theme`, the appearance store and `/settings/appearance`. From step 2 it uses the guard `G` (`:not([data-look="classic"], [data-look="classic"] *)`) on every kit rule, a kit and a `src/` with no legacy name (`tests/repo/{kitGuard,legacyNames}.test.ts` stay green after every task here) and the eleven shell families already moved to the new names (its Task 8). It composes only wrappers that exist today (`Btn`, `IconButton`, `Press`, `Anchor`, `RowActions`, `Seg`, `PageHead`, `Card`, `List`, `ListItem`, `Empty`, the `Sheet` primitive in `AppShell`) and none of step 2's new pieces. Who owns what where the plans met: "Cross-plan rulings" in `plans/ui-redesign-1-foundations.md`.
- No comments in code. Tokens only: no literal colour, radius, shadow or px font size in a rule or component. Component file under 400 lines, `.ts` module under 300. Layers as `web/CLAUDE.md` section 7: `domain/` holds no UI, a feature never imports another feature, nothing imports `app/`.
- No raw `<button>`, `<a>`, `<input>` outside `src/shared/ui`. A new feature folder is added to `FEATURES` in `eslint.config.js`, and nothing else in that file changes.
- The menu never shows an item whose screen refuses the person. No backend or contract change, no new business rule: every gate a screen has today (`RequireCap`, `ServerScreen needs`) stays as it is.
- Both data paths: a rule that reads a capability works on seed grants and on server capabilities. Server keys used are catalogue or `LEGACY` keys (`tests/repo/registry.test.ts`).
- The Commitment report is not edited; `npm run look:guard` prints `12 of 12 unchanged` after every task. Never `--save`.
- Budgets: CSS 40 KB gzip, initial JS 260 KB (`npm run budget`). Every screen stays in its lazy chunk.
- Five gates after every task: `npm run lint && npm run typecheck && npm test && npm run build && npm run knip`. Browser scripts after every task: `npm run preview &` then `npm run smoke && npm run journeys && npm run check:pricing && npm run flows:orders && npm run flows:billing && npm run flows:hr && npm run flows:setup && npm run look:guard && npm run budget`.
- A script that walks a renamed control or address changes in the same commit as the rename.
- Commits: one short imperative line, no body, no AI tag. Stage named paths only. Do not push.
- Smallest correct code: no abstraction a later step might want, no new dependency.

## Review Focus

1. An old link with a query string, or to a record that does not exist (`/company?tab=Turnaround%20%26%20SLA&sub=Stage%20budgets`, `/leave?apply=leave`, `/staff/nobody`, `/leads/nope`): it lands on the new address with every key kept, and the unknown record shows today's "not found" screen, not a blank page. Tests: Task 1 `shell-moved.test.ts`; smoke keeps the unknown-record routes.
2. A person whose access changes while signed in (a second role added or expired, the server's capabilities refetched): menu, bar and parts follow without a reload, and an address whose part they lost shows the first part they still have. Tests: Task 1 `partOf` fallback; Task 2 second-role menu test.
3. A person with no usual home (no `all`, no department: a new joiner, an HR-only role): the menu still opens, the phone bar holds only items the menu has, and `/` lands on a screen that opens for them. Tests: Task 2 `homeOf` and `barFor`.
4. A page below a menu item or beside none (`/orders/4192254-2`, `/people/pd`, `/clients/prospects/l1`, `/payslips/pd`, `/settings/appearance` as staff): one item is current or none is, never two, and the trail's parent link opens. Tests: Task 2 `itemAt` and `shell-trail.test.ts`.
5. The longest menu (admin, 15 items) at 390 px with Large text: the drawer scrolls inside itself, bar labels do not wrap or push the page sideways, Escape closes the drawer and focus returns to the control that opened it. Test: Task 3 journey.

## The menu rule (spec call 6, as built)

`has` is `can(person, k)`: on seed it answers the role's capabilities and grants, on the server the account's capabilities. A key from the other path's vocabulary answers false.

| Group | Item | Address | Shown when |
| --- | --- | --- | --- |
| (none) | Overview | `/dash` | `all` |
| | My work | `/mywork` | `own` and `queue` |
| | Orders | `/orders` | always |
| | Team | `/team` | `assign`, or `qc` and `checks` |
| | Approvals | `/approvals` | any of `leave.approve`, `attendance.approve`, `loans.approve`, `payroll.prepare`, `payroll.manage` |
| | Counties | `/counties` | not `all` |
| Business | Clients | `/clients` | `pricing` and `clients.view` |
| | Billing | `/billing` | `pricing` and `invoices.view` |
| People | People | `/people` | `people` |
| | Team time | `/time` | `all` and `people` |
| | Payroll | `/payroll` | `pricing` and (`pay.view` or `payroll.view`) |
| | Hiring | `/hiring` | `people` and (`hiring.view` or `recruitment.view`) |
| Office | Petty cash | `/petty` | `pricing` and (`petty.view` or `petty_cash.view`) |
| | Reports | `/reports` | `all` |
| (none) | Settings | `/settings` | `people` or `config` |
| Me | My time | `/me/time` | seed: always. Server: `leave.request` |
| | My pay | `/me/pay` | seed: always. Server: `payslips.own` |

`MenuWho`: `queue` is "holds a stage department" (seed: `person.dep.length > 0`; server: `assign.own`). `checks` is "checks another department's work" (seed: holds a department whose `qc` is true in `companyStore.get().depts`; server: `quality.rate`). `server` is `authorityFor(person) === 'server'`.

Folding, after the filter: (1) a named group other than Me left with one item joins the first group, at its end; (2) Me joins the first group for anyone without `all`; (3) empty groups go.

Phone bar: with `all`, `/dash`, `/orders`, `/approvals`, `/team`; otherwise `/mywork`, `/orders`, `/me/time`, `/me/pay`; each only when the person's menu has it; then More.

## Addresses

New and hosted routes (search keys are strings, read by `texts(...)`):

| Address | Renders | Search keys |
| --- | --- | --- |
| `/mywork` | host: `work` My work (`MyWorkPage`, always) · `doing` How I’m doing (`MyPerformancePage`, `queue`) | `part` |
| `/team` | host: `desk` Team (`TeamPage`, `server` or not `assign`) · `assign` Assignment (`AssignmentPage`, `assign`) | `part`, `view`, `tab` |
| `/counties` | host: `list` Counties (`CountiesPage`, always) · `links` Link health (`LinkMonitorPage`, always) | `part`, `f` |
| `/clients` | host: `list` Clients (`ClientsPage`, always) · `prospects` Prospects (`LeadsPage`, `leads.view`) | `part`, `view` |
| `/payroll` | host: `run` Payroll (`PayrollPage`, always) · `payslips` Payslips (`PayslipsPage`, always) | `part`, `tab`, `m`, `p` |
| `/me/time` | host: `time` Attendance (`MyAttendance`, not `server`) · `leave` Leave (`LeavePage`, not `server` or `leave.request`) · `calendar` Leave calendar (`LeaveCalendarPage`, same) | `part`, `tab`, `pill`, `apply`, `d` |
| `/me/pay` | host: `payslips` Payslips (`MyPayslipsPage`, not `server` or `payslips.own`) · `loans` Loans and advances (`LoansPage`, not `server` or `loans.request`) | `part`, `pill` |
| `/settings/$section` | host by `section`: `company` Company (`CompanyPage`, `people`) · `integrations` Integrations (`IntegrationsPage`, `config`) · `setup` Setup checklist (`OnboardingPage`, `people`) | `tab`, `sub` |
| `/settings/appearance` | step 1's page, unchanged (a static path wins over `$section`) | — |
| `/approvals` | `ApprovalsPage` (new placeholder, Task 1) | — |
| `/time` | `AttendancePage` (the team branch only) | `tab`, `m`, `late` |
| `/people` | `PeoplePage` (new: today's `StaffTab` under a page head) | `add` |
| `/people/$personId` | `PersonDetailPage` | `tab` |
| `/orders/inbox` | `IntakePage` | — |
| `/clients/prospects/$leadId` | `LeadDetailPage` | — |
| `/me/pay/loans/$loanId` | `LoanDetailPage` | `tab` |

Unchanged: `/dash`, `/orders`, `/orders/new`, `/orders/$orderId`, `/billing`, `/clients/$clientCode`, `/hiring`, `/petty`, `/reports`, `/commitment`, `/payslips/$personId`, `/roles/$roleId`, `/security`, `/platform`, `/leads/new`, `/loans/new`, the sign-in pages, `/gallery`.

Redirects (`movedTo`; "+ search" keeps every key of the old query string):

| Old | New |
| --- | --- |
| `/` | `homeOf(who)`: the first item of the person's menu |
| `/attend` | with `attendance.view`: `/time` + search. Otherwise `/me/time?part=time` |
| `/leave` | `/me/time?part=leave` + search |
| `/leave/calendar` | `/me/time?part=calendar` + search |
| `/mypay` | `/me/pay` |
| `/myperf` | `/mywork?part=doing` |
| `/loans` | `/me/pay?part=loans` + search |
| `/loans/$loanId` | `/me/pay/loans/$loanId` + search |
| `/payslips` | `/payroll?part=payslips` + search |
| `/intake` | `/orders/inbox` |
| `/leads` | `/clients?part=prospects` + search |
| `/leads/$leadId` | `/clients/prospects/$leadId` |
| `/linkcheck` | `/counties?part=links` |
| `/company` | `tab=Staff` or `add=staff`: `/people` (+ `add`). Otherwise `/settings/company` + search |
| `/integ` | `/settings/integrations` |
| `/onboard` | `/settings/setup` |
| `/assign` | `tab=Desk`: `/team`. Otherwise `/team?part=assign` + search |
| `/staff/$personId` | `/people/$personId` + search |
| `/settings` | `/settings/<first section the person is shown>`; with none, `/settings/appearance` |

## File map

| File | Change |
| --- | --- |
| `src/domain/auth/menu.ts` | new: `MenuWho`, `whoOf` (T1); `menuFor`, `barFor`, `homeOf` (T2) |
| `src/app/parts.ts`, `src/app/Hosted.tsx` | new: the hosts, their parts and the host page (T1) |
| `src/app/moved.ts`, `src/app/Moved.tsx` | new: the redirect table and its component (T1) |
| `src/features/hrms/approvals/ApprovalsPage.tsx`, `src/features/configure/company/PeoplePage.tsx` | new placeholders (T1) |
| `src/app/router.tsx` | new routes, hosts, moved routes (T1); `/` (T2) |
| the moved screens (list in T1 step 6) | `from:` and self-navigation ids |
| `src/shared/lib/navMenu.ts`, `src/data/org.ts` (`NAVPERM`), `src/domain/auth/permissions.ts` | `MENU`, `itemAt`; new keys; `visibleNav` deleted (T2) |
| `src/app/{Sidebar,BottomNav,AppShell,TopBar,RoutePending,SearchPalette}.tsx`, `src/app/{drawer,badges,trail,palette}.ts`, `src/app/navIcons.tsx` | read the menu (T2); direction A (T3) |
| `src/styles/kit.css`, `src/styles/tokens.css` | shell rules and three sizes (T3) |
| `tests/domain/shell-{menu,parts,moved}.test.ts` | new (T1, T2) |
| `tests/domain/{shell-nav,shell-more,shell-trail,shell-palette,permissions}.test.ts`, `tests/lib/serverCaps.test.ts` | rewritten or updated (T2) |
| `scripts/{smoke,journeys,pricing,shots,look-guard,flows-orders,flows-hr,flows-setup}.mjs` | new addresses and menu walks, in the task that changes them |
| `eslint.config.js` | `'hrms/approvals'` in `FEATURES` (T1) |
| `web/CLAUDE.md`, `docs/STATUS.md` | rewritten sections (T4) |

---

### Task 1: The new addresses, with today's screens behind them

After this task the old sidebar still shows (its links redirect), and every screen is reachable at its new address.

**Files:**
- Create: `src/domain/auth/menu.ts`, `src/app/parts.ts`, `src/app/Hosted.tsx`, `src/app/moved.ts`, `src/app/Moved.tsx`, `src/features/hrms/approvals/ApprovalsPage.tsx`, `src/features/configure/company/PeoplePage.tsx`
- Modify: `src/app/router.tsx`, `eslint.config.js`, the moved screens (step 6), `src/features/production/orders/OrdersPage.tsx`, `scripts/{smoke,journeys,pricing,flows-orders,flows-hr,flows-setup}.mjs`
- Test: `tests/domain/shell-parts.test.ts`, `tests/domain/shell-moved.test.ts`

**Interfaces:**
- Produces, `@/domain/auth/menu`:
  ```ts
  export interface MenuWho { has: (capability: string) => boolean; server: boolean; queue: boolean; checks: boolean }
  export function whoOf(person: Person | undefined): MenuWho
  ```
- Produces, `@/app/parts`:
  ```ts
  export interface Part { key: string; label: string; load: Load; show: (who: MenuWho) => boolean }
  export const HOSTS: Readonly<Record<HostPath, { label: string; parts: readonly Part[] }>>
  export type HostPath = '/mywork' | '/team' | '/counties' | '/clients' | '/payroll' | '/me/time' | '/me/pay' | '/settings/$section'
  export function partsFor(host: HostPath, who: MenuWho): Part[]
  export function partOf(host: HostPath, who: MenuWho, asked: string | undefined): Part | undefined
  ```
  `Load` is `Parameters<typeof lazyRouteComponent>[0]`, exported from `parts.ts` and imported by `router.tsx` in place of its own.
- Produces, `@/app/moved`:
  ```ts
  export interface Target { to: string; params?: Record<string, string>; search?: Record<string, unknown> }
  export const MOVED_PATHS: readonly string[]
  export function movedTo(path: string, at: { search: Record<string, unknown>; params: Record<string, string> }, who: MenuWho): Target
  ```

- [ ] **Step 1: Write `tests/domain/shell-parts.test.ts`**

```ts
const who = (id: string) => whoOf(person(id))
const keys = (host: HostPath, id: string) => partsFor(host, who(id)).map((p) => p.key)

describe('whoOf on seed', () => {
  it('knows who works a queue and who checks one', () => {
    expect(who('us')).toMatchObject({ server: false, queue: true, checks: false })
    expect(who('jr')).toMatchObject({ queue: true, checks: true })
    expect(who('hw')).toMatchObject({ queue: false, checks: false })
  })
})

describe('whoOf on the server', () => {
  afterEach(() => setServerAuthority(null, null))
  it('reads the same facts from the account', () => {
    setServerAuthority('acct', capabilitiesFor(['orders.view', 'quality.rate.own', 'assign.own', 'leave.request']))
    const w = whoOf({ ...newPerson(), id: 'acct' })
    expect(w).toMatchObject({ server: true, queue: true, checks: false })
    expect(w.has('pay.view')).toBe(false)
  })
})

describe('the parts of a host', () => {
  it('gives staff their time, leave and calendar', () => expect(keys('/me/time', 'us')).toEqual(['time', 'leave', 'calendar']))
  it('gives a seed lead Assignment and a seed QC the desk', () => {
    expect(keys('/team', 'sk')).toEqual(['assign'])
    expect(keys('/team', 'jr')).toEqual(['desk'])
  })
  it('keeps prospects and the settings sections behind what their screens need', () => {
    expect(keys('/clients', 'hw')).toEqual(['list', 'prospects'])
    expect(keys('/settings/$section', 'hw')).toEqual(['company', 'integrations', 'setup'])
    expect(keys('/settings/$section', 'us')).toEqual([])
  })
  it('opens the part asked for, or the first one the person has', () => {
    expect(partOf('/me/time', who('us'), 'leave')?.key).toBe('leave')
    expect(partOf('/me/time', who('us'), 'nonsense')?.key).toBe('time')
    expect(partOf('/team', who('jr'), 'assign')?.key).toBe('desk')
    expect(partOf('/settings/$section', who('us'), 'company')).toBeUndefined()
  })
  it('names every part once in its host', () => {
    for (const h of Object.values(HOSTS)) expect(new Set(h.parts.map((p) => p.key)).size).toBe(h.parts.length)
  })
})
```

`person(id)` is the helper `tests/domain/shell-nav.test.ts` has today; `newPerson` is from `@/domain/people/people`, `capabilitiesFor` from `@/domain/auth/serverCaps`, `setServerAuthority` from `@/domain/auth/permissions`.

- [ ] **Step 2: Write `tests/domain/shell-moved.test.ts`**

```ts
const at = (search: Record<string, unknown> = {}, params: Record<string, string> = {}) => ({ search, params })
const STAFF = whoOf(person('us')); const LEAD = whoOf(person('sk')); const ADMIN = whoOf(person('hw'))

it('sends a person to their own time and a lead to the team’s', () => {
  expect(movedTo('/attend', at(), STAFF)).toEqual({ to: '/me/time', search: { part: 'time' } })
  expect(movedTo('/attend', at({ tab: 'Roster' }), LEAD)).toEqual({ to: '/time', search: { tab: 'Roster' } })
})
it('keeps the query string', () => {
  expect(movedTo('/leave', at({ apply: 'leave' }), STAFF)).toEqual({ to: '/me/time', search: { part: 'leave', apply: 'leave' } })
  expect(movedTo('/leave/calendar', at({ d: '2026-08-04' }), STAFF)).toEqual({ to: '/me/time', search: { part: 'calendar', d: '2026-08-04' } })
  expect(movedTo('/loans', at({ pill: 'requested' }), ADMIN)).toEqual({ to: '/me/pay', search: { part: 'loans', pill: 'requested' } })
  expect(movedTo('/payslips', at({ tab: 'One person', p: 'pd' }), ADMIN)).toEqual({ to: '/payroll', search: { part: 'payslips', tab: 'One person', p: 'pd' } })
  expect(movedTo('/leads', at({ view: 'board' }), ADMIN)).toEqual({ to: '/clients', search: { part: 'prospects', view: 'board' } })
  expect(movedTo('/assign', at({ tab: 'Capacity' }), LEAD)).toEqual({ to: '/team', search: { part: 'assign', tab: 'Capacity' } })
  expect(movedTo('/company', at({ tab: 'Turnaround & SLA', sub: 'Stage budgets' }), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'company' }, search: { tab: 'Turnaround & SLA', sub: 'Stage budgets' } })
})
it('keeps the record', () => {
  expect(movedTo('/staff/$personId', at({ tab: 'Work' }, { personId: 'pd' }), ADMIN)).toEqual({ to: '/people/$personId', params: { personId: 'pd' }, search: { tab: 'Work' } })
  expect(movedTo('/leads/$leadId', at({}, { leadId: 'nope' }), ADMIN)).toEqual({ to: '/clients/prospects/$leadId', params: { leadId: 'nope' } })
  expect(movedTo('/loans/$loanId', at({}, { loanId: 'L1' }), STAFF)).toEqual({ to: '/me/pay/loans/$loanId', params: { loanId: 'L1' }, search: {} })
})
it('splits Company between People and Settings', () => {
  expect(movedTo('/company', at({ tab: 'Staff', add: 'staff' }), ADMIN)).toEqual({ to: '/people', search: { add: 'staff' } })
  expect(movedTo('/company', at({ tab: 'Staff' }), ADMIN)).toEqual({ to: '/people', search: {} })
  expect(movedTo('/assign', at({ tab: 'Desk' }), LEAD)).toEqual({ to: '/team' })
})
it('moves the rest one for one', () => {
  for (const [old, to, search] of [['/mypay', '/me/pay'], ['/myperf', '/mywork', { part: 'doing' }], ['/intake', '/orders/inbox'], ['/linkcheck', '/counties', { part: 'links' }]] as const)
    expect(movedTo(old, at(), ADMIN)).toEqual(search ? { to, search } : { to })
  expect(movedTo('/integ', at(), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'integrations' } })
  expect(movedTo('/onboard', at(), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'setup' } })
})
it('opens Settings on the first section the person has', () => {
  expect(movedTo('/settings', at(), ADMIN)).toEqual({ to: '/settings/$section', params: { section: 'company' } })
  expect(movedTo('/settings', at(), STAFF)).toEqual({ to: '/settings/appearance' })
})
it('has a new home for every setup step and every alert', () => {
  for (const s of setupSteps(PRODUCTS)) if (MOVED_PATHS.includes(`/${s.route}`)) expect(movedTo(`/${s.route}`, at(s.tab ? { tab: s.tab } : {}), ADMIN).to).not.toBe(`/${s.route}`)
  expect(MOVED_PATHS).toEqual(expect.arrayContaining(['/attend', '/leave', '/leave/calendar', '/mypay', '/myperf', '/loans', '/loans/$loanId', '/payslips', '/intake', '/leads', '/leads/$leadId', '/linkcheck', '/company', '/integ', '/onboard', '/assign', '/staff/$personId', '/settings']))
})
```

- [ ] **Step 3: Run both to see them fail**

Run: `npx vitest run tests/domain/shell-parts.test.ts tests/domain/shell-moved.test.ts`
Expected: FAIL, the three modules do not exist.

- [ ] **Step 4: Write `menu.ts` (`MenuWho`, `whoOf`), `parts.ts` and `moved.ts`**

`whoOf` as "The menu rule" defines `queue`, `checks` and `server`; `has` is `(k) => can(person, k)`. `HOSTS` is the hosted rows of "Addresses", in that order, each part's `load` a dynamic `import()` of today's page module (`MyAttendance` is a named export: `import(...).then((m) => ({ default: m.MyAttendance }))`). `partOf` returns the shown part whose key is `asked`, else the first shown part. `movedTo` is the "Redirects" table except `/`, which Task 2 adds; a path it does not know returns `{ to: path }`.

- [ ] **Step 5: Run them to see them pass**

Run: `npx vitest run tests/domain/shell-parts.test.ts tests/domain/shell-moved.test.ts`
Expected: PASS

- [ ] **Step 6: Wire the router and move the screens**

`Hosted.tsx`: `export function hosted(host: HostPath): () => ReactNode`. The page reads `part` with `useSearch({ strict: false })` (or `section` with `useParams({ strict: false })` for `/settings/$section`), takes `partOf(host, whoOf(me), asked)`, and renders: with no part, `NotFound`; with more than one shown part, a `Seg` (`label="Section"`, one option per shown part, `onChange` navigates to the host with only `{ part }`, or to the section, `replace: true`) above the part; then the part's screen, a `lazyRouteComponent(part.load)` made once per part in a module-level `Map`.

`Moved.tsx`: `export function moved(path: string): () => ReactNode`. Renders `<Navigate {...movedTo(path, { search, params }, whoOf(me))} replace />` from `useSearch({ strict: false })` and `useParams({ strict: false })`. This is the one place a target is cast to the router's types.

`router.tsx`: add `const texts = <K extends string>(...keys: K[]) => (s: Record<string, unknown>): Partial<Record<K, string>>` (keeps each key whose value is a string). Register every row of "Addresses" (hosts through `page(hosted(path))`-style components, the rest through `page(load)` as today) and replace each old route with `MOVED_PATHS.filter((p) => p !== '/')` mapped to `createRoute({ getParentRoute, path, validateSearch: texts('tab', 'sub', 'add', 'm', 'late', 'pill', 'apply', 'd', 'p', 'view'), component: moved(path) })`, so every existing `to: '/old'` call still type-checks. `/assign`'s `beforeLoad` goes.

Moved screens: change every `useSearch` / `useParams` `from:` to the new route id, and a screen's navigation to its own old address where the redirect would be ambiguous:

| Screen files | `from:` becomes | Self-navigation |
| --- | --- | --- |
| `hrms/attendance/AttendancePage.tsx`, `ServerAttendance.tsx` | `/time` | `to: '/attend'` → `to: '/time'` (4 sites). `AttendanceRoute` loses the `MyAttendance` branch |
| `hrms/leave/{LeavePage,ServerLeave,LeaveCalendarPage}.tsx`, `hrms/leave/server/{RequestsPanel,ServerCalendar}.tsx` | `/me/time` | unchanged (redirect adds the part) |
| `hrms/loans/LoansPage.tsx` | `/me/pay` | unchanged |
| `hrms/loans/detail/LoanDetailPage.tsx` (2 readers), `hrms/loans/server/ServerLoanDetail.tsx` | `/me/pay/loans/$loanId` | unchanged |
| `hrms/payslips/PayslipsPage.tsx`, `hrms/payslips/server/ServerPayslips.tsx` | `/payroll` | unchanged |
| `business/leads/{LeadsPage,ServerLeads}.tsx` | `/clients` | unchanged |
| `business/leads/detail/LeadDetailPage.tsx`, `business/leads/ServerLeadDetail.tsx` | `/clients/prospects/$leadId` | unchanged |
| `configure/company/CompanyPage.tsx` | `/settings/$section` | unchanged; its `add=staff` effect is deleted (moves to `PeoplePage`) |
| `production/assignment/AssignmentPage.tsx`, `production/assignment/server/ServerAssignment.tsx` | `/team` | unchanged |
| `configure/people/detail/PersonDetailPage.tsx` (2 readers) | `/people/$personId` | unchanged |

Find them with `grep -rn "from: '/\(attend\|leave\|loans\|payslips\|leads\|company\|assign\|staff\)" src`; when the step is done it prints only the four `/payslips/$personId` readers (`PayslipDetailPage.tsx`, `ServerPayslipDetail.tsx`), whose route does not move.

`PeoplePage.tsx` (default export): `RequireCap cap="people"` around `PageHead title="People"` and `<StaffTab />`; when the route's `add` is `staff` it clears the key (`replace: true`) and calls `editStaff()` once, as `CompanyPage` does today.

`ApprovalsPage.tsx` (default export, folder added to `FEATURES`): `PageHead title="Approvals"` with `sub="Requests waiting on your decision."`, then a `Card` with a `List` of the rows the person holds, each a `ListItem` with `onClick`:

| Title | Detail | Shown with | Opens |
| --- | --- | --- | --- |
| Leave | Requests from the people who report to you | `leave.approve` | `/me/time?part=leave` |
| Corrections, overtime and swaps | Changes to a day that need a yes | `attendance.approve` | `/time` (on the server `?tab=Approvals`) |
| Loans and advances | Requests waiting for approval | `loans.approve` | `/me/pay?part=loans&pill=requested` |
| Reimbursement claims | Claims waiting before the next pay run | `payroll.prepare` or `payroll.manage` | `/payroll` |

With no row: `Empty` saying `Nothing here is yours to decide. Your own requests are on My time and My pay.`

`OrdersPage.tsx`: for `can('all')`, the page head's `more` list gains `{ label: 'Inbox', onSelect: () => navigate({ to: '/orders/inbox' }) }` (the list is created if the head has none), so emailed orders stay one click from Orders.

- [ ] **Step 7: Update the scripts**

- `smoke.mjs` `routes`: keep every old path (they now prove the redirects) and add `/me/time`, `/me/time?part=leave`, `/me/time?part=calendar`, `/me/pay`, `/me/pay?part=loans`, `/me/pay/loans/L1`, `/approvals`, `/time`, `/people`, `/people/pd`, `/people/nobody`, `/settings/company`, `/settings/integrations`, `/settings/setup`, `/orders/inbox`, `/clients?part=prospects`, `/clients/prospects/l1`, `/clients/prospects/nope`, `/payroll?part=payslips`, `/counties?part=links`, `/team?part=assign`, `/mywork?part=doing`.
- `pricing.mjs` route list: add `/me/time`, `/me/pay`, `/me/pay?part=loans`, `/approvals`, `/time`, `/people`, `/people/us`, `/people/hw`, `/orders/inbox`, `/team?part=assign`.
- `journeys.mjs`: `/\/staff\//` → `/\/people\//`; `/^\/staff\/[^/]+$/` → `/^\/people\/[^/]+$/`; `/\/leads\/l\d+$/` → `/\/clients\/prospects\/l\d+$/`. Add, as the admin: `open('/company?tab=Roles')` ends on pathname `/settings/company` with `tab=Roles` in the query and the Roles tab selected; `open('/leave?apply=leave')` ends on `/me/time` with the Apply for leave dialog open; `open('/staff/pd?tab=Work')` ends on `/people/pd` with the Work tab selected. As staff: `open('/attend')` ends on `/me/time` and shows `Correct a day`; the `Section` group's `Leave` radio shows the Leave page.
- `flows-setup.mjs:57`: the check stays (`tab=Turnaround` is kept by the redirect). `flows-orders.mjs`, `flows-hr.mjs`: no change in this task; they walk old addresses and must pass through the redirects.

- [ ] **Step 8: Gates and browser scripts**

Run: the five gates, then the browser scripts of "Global Constraints".
Expected: all pass; smoke lists every old route with the heading of its new screen and no route bounced or empty.

- [ ] **Step 9: Commit**

```bash
git add web/src/domain/auth/menu.ts web/src/app web/src/features web/eslint.config.js web/tests/domain/shell-parts.test.ts web/tests/domain/shell-moved.test.ts web/scripts
git commit -m "Move the screens to their new addresses and redirect the old ones"
```

### Task 2: The menu by capability

**Files:**
- Modify: `src/domain/auth/menu.ts`, `src/shared/lib/navMenu.ts`, `src/data/org.ts`, `src/domain/auth/permissions.ts`, `src/app/{Sidebar,BottomNav,AppShell,TopBar,RoutePending,SearchPalette}.tsx`, `src/app/{drawer,badges,trail,palette,moved}.ts`, `src/app/navIcons.tsx`, `src/app/router.tsx`, `scripts/{journeys,flows-setup}.mjs`
- Test: `tests/domain/shell-menu.test.ts` (new); `tests/domain/{shell-nav,shell-more,shell-trail,shell-palette,permissions}.test.ts`, `tests/lib/serverCaps.test.ts`

**Interfaces:**
- Consumes: `MenuWho`, `whoOf`, `HOSTS`, `partsFor`, `movedTo` (Task 1).
- Produces, `@/shared/lib/navMenu`:
  ```ts
  export interface NavItem { label: string; to: string }
  export interface NavGroup { l: string; t: NavItem[] }
  export const MENU: readonly NavGroup[]
  export function itemAt(pathname: string): NavItem | undefined
  ```
  `itemAt` is the `MENU` item whose `to` equals the pathname or is its longest prefix ending at a `/`. `NAV` and `ROUTE_LABEL` are deleted.
- Produces, `@/domain/auth/menu`:
  ```ts
  export function menuFor(who: MenuWho): NavGroup[]
  export function barFor(who: MenuWho): string[]
  export function homeOf(who: MenuWho): string
  ```
- `visibleNav` is deleted. `mayVisit`, `visitable`, `routeNeeds` and `landingFor` stay, answering by first path segment from `NAVPERM`, which keeps its old keys (callers and alerts still ask by them) and gains `time: 'all'` and `people: 'people'`.

- [ ] **Step 1: Write `tests/domain/shell-menu.test.ts`**

```ts
const menu = (w: MenuWho) => menuFor(w).map((g) => [g.l, g.t.map((t) => t.label)])
const labels = (w: MenuWho) => menuFor(w).flatMap((g) => g.t.map((t) => t.label))
const seed = (id: string) => whoOf(person(id))
const template = (key: string): MenuWho => {
  const g = TEMPLATES.find((t) => t.key === key)?.g ?? {}
  const caps = seedCaps(g)
  return { has: (k) => (isPermission(k) ? !!g[k] : caps.includes(k)), server: false, queue: false, checks: false }
}
const server = (held: string[]): MenuWho => {
  setServerAuthority('acct', capabilitiesFor(held))
  return whoOf({ ...newPerson(), id: 'acct' })
}

describe('the menu on seed', () => {
  it('gives staff five items and no groups', () => expect(menu(seed('us'))).toEqual([['', ['My work', 'Orders', 'Counties', 'My time', 'My pay']]]))
  it('adds Team for someone who checks a stage', () => expect(menu(seed('jr'))).toEqual([['', ['My work', 'Orders', 'Team', 'Counties', 'My time', 'My pay']]]))
  it('gives a lead the team’s six and their own two', () =>
    expect(menu(seed('sk'))).toEqual([['', ['Overview', 'My work', 'Orders', 'Team', 'Approvals', 'Reports']], ['Me', ['My time', 'My pay']]]))
  it('groups the admin’s fifteen', () =>
    expect(menu(seed('hw'))).toEqual([
      ['', ['Overview', 'Orders', 'Team', 'Approvals']], ['Business', ['Clients', 'Billing']], ['People', ['People', 'Team time', 'Payroll', 'Hiring']],
      ['Office', ['Petty cash', 'Reports']], ['', ['Settings']], ['Me', ['My time', 'My pay']],
    ]))
  it('follows a second role at once', () => {
    expect(setSecondRole(person('hw'), 'us', 'lead', null)).toBeNull()
    expect(labels(seed('us'))).toEqual(expect.arrayContaining(['Overview', 'Team', 'Approvals', 'Reports']))
    expect(labels(seed('us'))).not.toContain('Counties')
  })
})

describe('the menu for the role templates', () => {
  it('shows money pages only with their own permission', () => {
    expect(labels(template('sales'))).toContain('Clients')
    for (const l of ['Billing', 'Payroll', 'Petty cash', 'People']) expect(labels(template('sales'))).not.toContain(l)
    expect(labels(template('accounts'))).toEqual(expect.arrayContaining(['Billing', 'Clients', 'Petty cash']))
    for (const l of ['Payroll', 'People', 'Hiring']) expect(labels(template('accounts'))).not.toContain(l)
    expect(labels(template('hr'))).toEqual(expect.arrayContaining(['People', 'Payroll', 'Hiring', 'Approvals']))
    for (const l of ['Billing', 'Clients', 'Overview']) expect(labels(template('hr'))).not.toContain(l)
  })
})

describe('the menu on the server', () => {
  afterEach(() => setServerAuthority(null, null))
  it('gives a staff account the same five', () => expect(labels(server(STAFF))).toEqual(['My work', 'Orders', 'Counties', 'My time', 'My pay']))
  it('gives a lead account the lead’s menu', () => expect(menu(server(LEAD))).toEqual([['', ['Overview', 'My work', 'Orders', 'Team', 'Approvals', 'Reports']], ['Me', ['My time', 'My pay']]]))
  it('leaves out what the account would be refused', () => {
    const l = labels(server(OWNER))
    expect(l).toEqual(expect.arrayContaining(['Overview', 'Orders', 'Team', 'Clients', 'People', 'Settings']))
    for (const x of ['Billing', 'Payroll', 'Hiring', 'Petty cash', 'My time', 'My pay']) expect(l).not.toContain(x)
  })
})

describe('the phone bar and the landing page', () => {
  it('is the personal set without every order, the team set with it', () => {
    expect(barFor(seed('us'))).toEqual(['/mywork', '/orders', '/me/time', '/me/pay'])
    expect(barFor(seed('sk'))).toEqual(['/dash', '/orders', '/approvals', '/team'])
  })
  it('holds only what the menu has', () => expect(barFor(template('hr'))).toEqual(['/orders', '/me/time', '/me/pay']))
  it('lands on the first thing in the menu', () => {
    expect(homeOf(seed('us'))).toBe('/mywork')
    expect(homeOf(seed('hw'))).toBe('/dash')
    expect(homeOf(template('hr'))).toBe('/orders')
  })
})

describe('the menu and the hosts agree', () => {
  it('never lists a host the person has no part of', () => {
    for (const id of ['us', 'jr', 'sk', 'hw']) for (const t of menuFor(seed(id)).flatMap((g) => g.t)) {
      const host = (t.to === '/settings' ? '/settings/$section' : t.to) as HostPath
      if (host in HOSTS) expect(partsFor(host, seed(id)).length, `${id} ${t.to}`).toBeGreaterThan(0)
    }
  })
})

describe('itemAt', () => {
  it('finds the item a page sits under, or none', () => {
    for (const [path, to] of [['/orders/4192254-2', '/orders'], ['/orders/inbox', '/orders'], ['/people/pd', '/people'], ['/clients/prospects/l1', '/clients'], ['/me/pay/loans/L1', '/me/pay'], ['/settings/appearance', '/settings'], ['/time', '/time']] as const)
      expect(itemAt(path)?.to).toBe(to)
    for (const path of ['/payslips/pd', '/security', '/timeline', '/me']) expect(itemAt(path)).toBeUndefined()
  })
})
```

`STAFF`, `LEAD` and `OWNER` are the capability lists at the top of `tests/lib/serverCaps.test.ts`; export them from a new `tests/domain/serverAccounts.ts` (no `.test` in the name) and import them in both tests.

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run tests/domain/shell-menu.test.ts`
Expected: FAIL, `menuFor` is not exported.

- [ ] **Step 3: Write `MENU`, `itemAt`, `menuFor`, `barFor`, `homeOf`**

`MENU` is the first three columns of "The menu rule", in that order, as six groups. In `menu.ts` the fourth column is one table, `const SHOW: Record<string, (w: MenuWho) => boolean>` keyed by `to`; `menuFor` filters `MENU` by it and folds. `homeOf` is the first item of `menuFor(who)`, or `/orders`. Add `'/': (_, who) => ({ to: homeOf(who) })` to `movedTo` and make the `/` route `moved('/')`.

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run tests/domain/shell-menu.test.ts`
Expected: PASS

- [ ] **Step 5: Rewrite the tests of what the menu feeds**

- `shell-nav.test.ts`: delete (its two cases are `shell-menu` and `shell-moved` now).
- `permissions.test.ts`: `routesIn(p)` becomes `menuFor(whoOf(p)).flatMap((g) => g.t.map((t) => t.to))`; each assertion on an old route key takes the new address, and "staff never see a money page" stays as written over the new list.
- `shell-more.test.ts`: the `withoutBar` cases go with the function. `navBadge` takes the address: `navBadge('/counties', counts, false)` is quiet, `navBadge('/team', { ...counts, exceptions: 3 })` is `{ n: 3, warn: true }`, `navBadge('/team', { ...counts, team: 2, exceptions: 3 })` is `{ n: 2, warn: true }`, `navBadge('/clients', { ...counts, followUps: 4 })` is `{ n: 4, warn: true }`, `navBadge('/dash', { ...counts, overdue: 5 })` is `{ n: 5, warn: false }`, `navBadge('/approvals', counts)` is null.
- `shell-trail.test.ts`, the cases that change:
  ```ts
  expect(trailOf('/people/pd', ctx())).toEqual([{ label: 'People', to: '/people' }, { label: 'Uma Sankar' }])
  expect(trailOf('/people/pd', ctx({ staffParent: false }))).toEqual([{ label: 'Uma Sankar' }])
  expect(trailOf('/clients/prospects/L-01', ctx())).toEqual([{ label: 'Clients', to: '/clients', search: { part: 'prospects' } }, { label: 'Vanderbilt Mortgage' }])
  expect(trailOf('/me/pay/loans/L1', ctx())).toEqual([{ label: 'My pay', to: '/me/pay', search: { part: 'loans' } }, { label: 'L1' }])
  expect(trailOf('/payslips/pd', ctx({ mine: (id) => id === 'pd' }))[0]).toEqual({ label: 'My pay', to: '/me/pay' })
  expect(trailOf('/payslips/pd', ctx())[0]).toEqual({ label: 'Payroll', to: '/payroll', search: { part: 'payslips' } })
  expect(trailOf('/orders/inbox', ctx())).toEqual([{ label: 'Orders', to: '/orders' }, { label: 'Inbox' }])
  expect(trailOf('/leads/new', ctx())).toEqual([{ label: 'Clients', to: '/clients', search: { part: 'prospects' } }, { label: 'New lead' }])
  expect(trailOf('/loans/new', ctx())).toEqual([{ label: 'My pay', to: '/me/pay', search: { part: 'loans' } }, { label: 'New request' }])
  expect(trailOf('/roles/lead', ctx({ role: () => 'Lead' }))).toEqual([{ label: 'Roles', to: '/settings/company', search: { tab: 'Roles' } }, { label: 'Lead' }])
  expect(trailOf('/settings/setup', ctx())).toEqual([{ label: 'Settings' }])
  expect(trailOf('/settings/appearance', ctx())).toEqual([{ label: 'Appearance' }])
  expect(trailOf('/me/time', ctx())).toEqual([{ label: 'My time' }])
  ```
  `TrailContext.may` now receives the menu address of the page (`itemAt(pathname)?.to`, or the first segment when no item holds it).
- `shell-palette.test.ts`: step 1's `Appearance` action and its case stay as they are. `Add lead` stays behind `pricing` and goes to `{ to: '/leads/new' }`; `Add staff` goes to `{ to: '/people', search: { add: 'staff' } }`; `Apply for leave` goes to `{ to: '/me/time', search: { part: 'leave', apply: 'leave' } }`. New cases: `labels(STAFF_SEARCH, 'leave', 'Pages')` is `['Leave', 'Leave calendar']`; `labels(ADMIN, 'counties', 'Pages')` contains `Counties` (an admin's menu has no Counties); `labels(LEAD, 'team time', 'Pages')` is `['Team time']`; `labels(STAFF_SEARCH, 'payroll', 'Pages')` is `[]`; `labels(ADMIN, 'roles', 'Pages')` contains `Roles`, and `actionOf` of its key is `{ to: '/settings/$section', params: { section: 'company' }, search: { tab: 'Roles' } }`; a found person's key is `/people/<id>`.

Run: `npx vitest run tests/domain` — expected FAIL in the four rewritten files.

- [ ] **Step 6: Point the shell at the menu**

- `Sidebar.tsx`, `BottomNav.tsx`: `menuFor(whoOf(me))` and `barFor(whoOf(me))`; a link's `href` and target are `item.to`; current is `itemAt(pathname)?.to === item.to`. `useTeamOthers` no longer decides whether Team shows (the rule does); its count still feeds the badge.
- `AppShell.tsx`: `current` is `itemAt(pathname)?.to ?? ''`. The bar shows for everyone below 820 px (`bottomNav = drawer.offCanvas`). More opens the whole drawer, so `moreOnly`, `withoutBar` and `BAR_ROUTES` are deleted; More carries `aria-current="page"` when the current item is not in the bar.
- `badges.ts`: `navBadge(to, counts, mayFix)` as tested: `/dash` overdue, `/clients` follow-ups, `/team` the look count or else the exceptions, `/counties` broken links. Approvals and My work get their counts with their screens (steps 4 and 5).
- `navIcons.tsx`: `OF_ROUTE` keyed by `to`; `/approvals` `check`, `/people` `users`, `/time` `clock`, `/me/time` `calendar`, `/me/pay` `rupee`, `/settings` `settings`, `/team` `users`, `/clients` `target`; entries for addresses no longer in the menu go.
- `trail.ts`: labels from `MENU`; the cases of step 5.
- `RoutePending.tsx`: the title part is `itemAt(pathname)?.label`.
- `palette.ts`: Pages are the menu's items (key `to`, hint the group's name or `Menu`), then every shown part of every host under a key `actionOf` turns into `{ to: host, search: { part } }` (a settings section into `{ to: '/settings/$section', params }`), hint the host's label, then what the person may open that their menu leaves out: Counties, Team time (`all`), Order inbox (`all`, `/orders/inbox`), Commitment report. The Company tabs keep their `co:` keys and go to `/settings/company`. A page listed twice by label is listed once. `Go` gains `params`. `paletteGroups` loses its `team` argument and `SearchPalette.tsx` its `useTeamOthers`.
- `TopBar.tsx`: `routeNeeds('company')` becomes `routeNeeds('people')`; My profile goes to `/people/$personId`.

- [ ] **Step 7: Update the scripts**

- `journeys.mjs`: the palette walk types `counties` instead of `county cov`. Add a menu walk: for staff, QC (`jr`'s email), the lead and the admin, the `Main navigation` landmark's link names equal the lists of step 1, and clicking each link in turn leaves `main` without the text `can’t open this screen` and without the `Not open to` heading.
- `flows-setup.mjs:110-111`: Uma's menu has `People` and no `Payroll`; the check's words become `Uma gets People in her menu and no Payroll`.

- [ ] **Step 8: Gates and browser scripts**

Run: the five gates (knip must report no unused export: `NAV`, `ROUTE_LABEL`, `visibleNav`, `withoutBar`, `BAR_ROUTES` are gone), then the browser scripts.
Expected: all pass.

- [ ] **Step 9: Commit**

```bash
git add web/src web/tests web/scripts
git commit -m "Shape the menu, the phone bar and the palette by what a person holds"
```

### Task 3: The shell in direction A

**Files:**
- Modify: `src/app/{AppShell,Sidebar,TopBar,BottomNav}.tsx`, `src/styles/kit.css` (the eleven shell families step 2's Task 8 moved to the new names, plus the four rules that clear the phone bar), `src/styles/tokens.css`, `scripts/{look-guard,journeys,flows-orders,flows-hr}.mjs`
- Test: `tests/repo/{classes,contrast,kitGuard,legacyNames}.test.ts` as they stand; the journey of step 4

**Interfaces:**
- Consumes: step 1's carriers (`--background`, `--card`, `--surface2`, `--edge`, `--bw`, `--border`, `--foreground`, `--ink2`, `--primary`, `--primary-foreground`, `--accent-soft`, `--state`, `--radius-ctl`, `--radius-sheet`, `--radius-full`, `--shadow-modal`, `--text-xs`, `--text-13`, `--text-sm`, `--text-15`, `--text-lg`, `--weight-medium`, `--weight-semibold`, `--nav-h`, `--ctl-h`, `--touch-target`); `menuFor`, `barFor`, `itemAt` (Task 2).
- Produces: no new export. Class names stay (`tf-sidebar*`, `tf-nav-item*`, `tf-topbar*`, `tf-clock`, `tf-who*`, `tf-crumb`, `tf-column`, `tf-bottomnav`), plus `tf-sidebar__foot`. `tf-sidebar__me` and its rules are deleted.

- [ ] **Step 1: Hold the report's box in `look-guard.mjs`**

The sidebar grows 8 px and the page gains a frame, so `<main>` would change size around an unchanged report. Append to the script's `still` style: `@media (min-width:820.02px){.tf-app{grid-template-columns:16rem minmax(0,1fr)!important}}.tf-column{margin:0!important;border:0!important;border-radius:0!important}` (below 820 px the app is one column and must stay one, or the two 390 px shots move). This is the third and last edit to `look-guard.mjs`, after step 1's print pass and `data-theme`; step 2 makes none.

Run: `npm run look:guard` — expected `12 of 12 unchanged` (the rule changes nothing yet).

- [ ] **Step 2: Restyle the rules in `kit.css` and the sizes in `tokens.css`**

Tokens: `--sidebar-width: 16.5rem`; `--topbar-height: 72px`; `--topbar-height-narrow: 60px`; `--page-gutter: 2.5rem`; `--page-gutter-narrow: 1rem`. The classic copy of the tokens keeps the old values, so the report's own gutters do not move. The `--sidebar-*` aliases are already gone (step 2, Task 12).

This is the one restyle of the shell: step 2 changed only the names in these rules. Rules, edited in place (values from `base/components.css` section 2); every part keeps `G` on its subject and names no legacy token, and a new block (`tf-sidebar__foot`) is written the same way:

| Rule | Becomes |
| --- | --- |
| `.tf-app` | background `--background` |
| `.tf-sidebar` | padding `1rem 0.75rem`; gap 2px; background `--background`; colour `--foreground`; no border, no shadow |
| `.tf-sidebar--drawer` | width `min(19rem, 86vw)`; background `--card`; radius `0 var(--radius-sheet) var(--radius-sheet) 0`; `--shadow-modal` |
| `.tf-sidebar__brand` | `--text-lg`, `--weight-semibold`; `.tf-sidebar__logo` 30 px square, `--radius-ctl`, `--primary` under `--primary-foreground` |
| `.tf-sidebar__ws` | as a nav item (same height, radius and hover), name in `--foreground`, plan in `--ink2` |
| `.tf-sidebar__group` | padding `18px 16px 8px`; `--text-13`, `--weight-semibold`, `--ink2`; no capitals, no letter-spacing. A group with no name draws a 12 px gap instead |
| `.tf-nav-item` | min-height `var(--nav-h)`; padding `0 1rem`; gap 14px; radius `--radius-full`; `--ink2`; `--weight-medium`; `--text-15`; icon 20 px |
| `.tf-nav-item:hover` | background `--state` |
| `.tf-nav-item[aria-current="page"]` | background `--accent-soft`; colour `--foreground`; `--weight-semibold` |
| `.tf-nav-item__badge` | `margin-left: auto`; `--text-13`; `--weight-semibold`; tabular figures; no fill, no tone rules |
| `.tf-sidebar__foot` | `margin-top: auto`; padding `16px 16px 4px`; `--text-13`; `--ink2` |
| `.tf-topbar` | background `--background`; no border, no shadow; padding `12px 24px 12px 8px`; gap 12px. Narrow: padding `8px 8px 8px 4px`; gap 2px |
| `.tf-topbar__search` | `flex: 1`; max-width 40rem; min-height `var(--ctl-h)`; padding `0 8px 0 18px`; radius `--radius-full`; border `var(--bw) solid var(--edge)`; background `--card`; `--ink2`; `--text-15`; hover `--surface2` |
| `.tf-clock` | `margin-left: auto`; flex, gap 20px; `--text-13`; `--ink2`; `b` a block in `--text-15`, `--weight-semibold`, `--foreground`, tabular. Narrow: margin `0 auto 0 4px`; gap 12px |
| `.tf-who` | no border; radius `--radius-full`; min-height `var(--touch-target)`; padding `2px 12px 2px 2px` (narrow: `2px`); hover `--state`; name `--text-sm` `--weight-semibold`, role `--text-13` `--ink2` |
| `.tf-column` | background `--card`; border `var(--bw) solid var(--edge)`; radius `--radius-sheet`; margin `0 1rem 1rem 0`. Narrow: margin 0; radius `var(--radius-sheet) var(--radius-sheet) 0 0`; border-width `var(--bw) 0 0` |
| `.tf-crumb` | `--text-sm`; `--ink2`; links `--ink2`, underlined on hover; margin-bottom 12px |
| `.tf-bottomnav` | background `--card`; border-top `1px solid var(--border)`; padding `6px 4px calc(10px + env(safe-area-inset-bottom))` |
| `.tf-bottomnav > *` | min-height 56px; gap 3px; `--text-xs`; `--weight-medium`; `--ink2`; icon 22 px inside a 60 × 30 px `span` with `--radius-full` |
| `.tf-bottomnav > [aria-current="page"]` | colour `--foreground`; `--weight-semibold`; the icon's `span` on `--accent-soft` |

The page still scrolls with the window, and the top bar stays sticky on `--background`. The phone bar is now 72 px tall (6 + 56 + 10) plus the safe area, where it was 56: the four places that clear it grow by 1rem, `:has(.tf-bottomnav) .tf-savebar` (both rules), `:has(.tf-bottomnav) .tf-bulk`, `html:has(.tf-bottomnav):has(.tf-savebar)`'s `scroll-padding-bottom`, and the `pb-[…]` utilities on `<main>` in `AppShell.tsx`.

- [ ] **Step 3: Rebuild the shell parts**

- `Sidebar.tsx`: brand; the workspace button (unchanged behaviour); the groups, a group's name only when it has one; each item an icon, its label and, with a count, `<span className="tf-nav-item__badge" aria-label="{n} waiting">`; then `tf-sidebar__foot` with the person's shift, `{shift.n} · {shift.from} – {shift.to} IST` from `shiftOf(me)`, left out when `me.shift` is empty. The drawer's own account block and its Sign out button go (the account menu has it).
- `TopBar.tsx`, left to right: the burger (off-canvas only); the search box, a `Btn` named `Search` showing `Search {searchScope(me)}` and the `kbd` (wide only); the clocks, IST first: `<span><b>{fmtTime(toIst(now()))}</b> <Zone z={TZ2} /> · your time</span><span><b>{fmtTime(now())}</b> <Zone z={TZ} /> · client time</span>`; a search `IconButton` named `Search` (off-canvas only, in place of the box); the bell; the account button. The trail leaves the bar.
- Account menu (`RowActions`, the trigger's name stays `Account menu for {name}`), in order: `My profile` (`/people/$personId`, the person's own id); `Security` (`/security`, only with `account`; today's label is `Security and devices`); `Notifications` (new; opens the bell's panel, `onNotices(true)`); `Appearance` (step 1's item, unchanged: `/settings/appearance`); `Keyboard shortcuts`; `Reset demo data…` (only with `PERSISTS`); `Sign out…` or `Sign out or switch person…` as today, `danger`.
- `AppShell.tsx`: renders the trail (`Trail`, moved out of `TopBar.tsx` into its own `src/app/Trail.tsx` with the `trailOf` wiring) as the first child of `<main>`, on every width, when it has more than one crumb. The sheet's title is always `Navigation`.
- `BottomNav.tsx`: each item's icon sits in a `span`; a count from `navBadge` shows as a `tf-dot` on it.

- [ ] **Step 4: Walk it in `journeys.mjs`, and update the flows**

- Staff at 1440: the banner shows a time followed by `IST` and one followed by `ET`; the account menu lists exactly `My profile`, `Notifications`, `Appearance`, `Keyboard shortcuts`, `Reset demo data…`, `Sign out or switch person…` (no `Security` on seed); `Notifications` opens the notifications dialog; `My profile` lands on `/people/<id>`.
- Staff at 390: `Quick navigation` holds `My work`, `Orders`, `My time`, `My pay`, `More`; `My time` lands on `/me/time` and is the current item; `More` opens the `Navigation` dialog listing the same five links as the sidebar; Escape closes it and focus is back on `More`.
- Admin at 390 with `data-text="large"` set on `html`: `Quick navigation` holds `Overview`, `Orders`, `Approvals`, `Team`, `More`; the page does not scroll sideways; in the drawer, the last link (`My pay`) can be scrolled into view and clicked; on `/people` More is the current item.
- A detail page at 1440 and at 390 (`/people/pd`): the `Breadcrumb` landmark is inside `main` and its `People` link lands on `/people`.
- `flows-orders.mjs:46`, `flows-hr.mjs:43`: unchanged names (`Account menu for`, `Sign out`); run them to confirm. `flows-hr.mjs`: `/attend` → `/me/time` for Uma and `/time` for the lead, `/leave` → `/me/time?part=leave`, `/leave/calendar` → `/me/time?part=calendar`, `/mypay` → `/me/pay`, `/loans` → `/me/pay?part=loans`, `/assign?tab=Capacity` → `/team?part=assign&tab=Capacity`. `flows-orders.mjs`: `/assign?tab=Exceptions` → `/team?part=assign&tab=Exceptions`, `/intake` → `/orders/inbox`, `/myperf` → `/mywork?part=doing`. `flows-setup.mjs`: `/company?tab=X` → `/settings/company?tab=X`, `/onboard` → `/settings/setup`. `shots.mjs`: the same replacements across its route table. `smoke.mjs` keeps the old paths, which is where the redirects stay tested.

- [ ] **Step 5: Gates and browser scripts**

Run: the five gates, then the browser scripts.
Expected: all pass; smoke's axe pass is clean in every theme at 1440 and 420 on every route; `look:guard` prints `12 of 12 unchanged`; `budget` is under 40 KB CSS and 260 KB initial JS.

- [ ] **Step 6: Commit**

```bash
git add web/src/app web/src/styles web/scripts
git commit -m "Restyle the sidebar, top bar, phone bar and drawer"
```

### Task 4: Write the rules down

**Files:**
- Modify: `web/CLAUDE.md`, `docs/STATUS.md`

- [ ] **Step 1: Rewrite the sections of `web/CLAUDE.md` this step made untrue**

- "Gates": the journeys sentence gains the menu walk per role and the redirect walk; smoke keeps the old addresses on purpose.
- Invariant 3, "A signed-in server user…": the nav reads `menuFor(whoOf(me))`; the table of screen needs stays.
- Section 7, the `Palette` sentence: pages are the menu, the parts of each host and the pages a menu leaves out, each behind the check its screen makes (`menuFor`, `partsFor`).
- "Keyboard, theme and phones": the account menu's six entries; the top bar (search, IST and ET clocks, bell, account) and the trail's new place at the top of the page; the phone paragraph (everyone gets `BottomNav`, the two bar sets, More opens the whole drawer).
- A new paragraph under section 7, "Addresses and the menu": the rule table's home (`SHOW` in `src/domain/auth/menu.ts`, `MENU` in `src/shared/lib/navMenu.ts`), `MenuWho` and its three facts on each path, the folding, `HOSTS` in `src/app/parts.ts` and that a host is a placeholder a later step replaces, `movedTo` in `src/app/moved.ts` and why old paths stay registered (existing `to:` call sites, toasts, setup steps and scripts), and that `NAVPERM` answers "may this person open the screen" by first segment while the menu answers "is it in their menu".

- [ ] **Step 2: Update `docs/STATUS.md`**

Step 3 done; what is next (step 4); the placeholders and what replaces each; the ledger's open points (below, 3, 6 and 9).

- [ ] **Step 3: Gates**

Run: `npm test` (`tests/repo/hygiene.test.ts` checks the documents rule)
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add web/CLAUDE.md docs/STATUS.md
git commit -m "Record the menu rule, the new addresses and the redirects"
```

---

## Ledger (rulings, spec section 11)

1. Team needs `assign`, or `qc` together with "checks a stage", because both the seed Staff role and a server staff account hold `qc` (everyone rates the stage they check); without the second fact every processor would get Team.
2. Clients is shown with `pricing` and `clients.view` (what its screen reads); `leads.view` gates the Prospects part.
3. Team time is in the menu with `all` and `people` (the table's admin item). The route still opens with `all`, as today, so a lead reaches it from Approvals and the palette. An HR role without `all` is refused by today's `RequireCap`, so it gets no Team time until step 6 rebuilds the screen.
4. On the server My time needs `leave.request` and My pay `payslips.own`: the account has no "linked to a staff record" field, and these are what the hosted screens need.
5. The template rows of spec section 5 are not all reproduced: Sales and Accounts hold every order (`orders.view` at company scope), so the rule gives them Overview and Reports.
6. On the server `/me/time` has no Attendance part: the server's own-attendance view lives inside the team screen behind `all` (task map F13). The clock stays on My work. Step 4 builds My time for both paths.
7. Three addresses beyond the spec's list exist so a record's redirect has a target: `/clients/prospects/$leadId`, `/me/pay/loans/$loanId`, and `/settings` (bare). `/leads/new` and `/loans/new` stay where they are until steps 4 and 6 turn them into dialogs.
8. `/attend` and `/settings` redirect by who is asking, so redirects run in a component (`Moved`) that can read the session, not in `beforeLoad`.
9. Counts in the menu are today's facts on their new items. Approvals and My work get theirs with their screens.
10. The mockup's top bar has no trail; it moves to the top of the page. The page keeps scrolling with the window (fill tables, sticky bars and focus handling depend on it), so the sheet's frame scrolls under the sticky bar.
11. More opens the whole menu, as drawn, not only what the bar lacks.
12. `look:guard` restores the old frame geometry around `<main>` for its shots; the report inside is compared byte for byte as before.
13. Order inbox is reached from Orders' page-head menu until step 4 makes it a view of Orders.
14. Task 3 is the shell's one restyle. Step 2 (its Task 8) only moved the shell rules to the new names and the guard; the sidebar width, the top bar, the sheet's frame and the plain nav count are decided here ("Cross-plan rulings" in `plans/ui-redesign-1-foundations.md`).
