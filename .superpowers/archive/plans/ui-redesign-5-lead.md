# UI redesign step 5: Lead screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the six screens a lead runs a shift from (Approvals, Team, Overview, Reports, Hiring, and a person's page reached from Team) on the new kit, on both data paths, so a lead clears every request from one inbox and reads the floor from one page.

**Architecture:** Every screen composes `src/shared/ui` only and keeps its logic in a `.ts` beside the page. One new domain folder, `src/domain/approvals`, turns the seven kinds of request into one row type on each data path, each row carrying its own existing decide write; Approvals, the menu count, Overview and the person page read it, so no feature imports another. Team replaces the `/team` host from step 3 with one page of three tabs built from today's desk, capacity and exceptions code; the rules and levels move behind a Settings address.

**Tech Stack:** React 19, TypeScript, TanStack Router and Query, Tailwind 4 over `tokens.css` / `kit.css`, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-11-18-ui-redesign-design.md` (section 4 calls 3, 8, 9, 10; sections 5, 7.2, 8, 9). Task map: `docs/redesign/ui-2026-11/task-map.md` (3.3, 5.2–5.6). Mockup: `docs/redesign/ui-2026-11/mockups/lead-team.html` (layout and content; behaviour comes from today's code). House rules: `web/CLAUDE.md`. Menu, routes and hosts: `plans/ui-redesign-3-shell.md`.

All paths below are under `web/` and all commands run from `web/`, unless they start with `docs/`, `plans/` or `.superpowers/`.

## Global Constraints

- Order: after steps 3 and 4 are merged. Before Task 1, confirm `menuFor`, `barFor`, `itemAt` exist (`src/domain/auth/menu.ts`, `src/shared/lib/navMenu.ts`), `navBadge` takes an address, and `/me/time` and `/me/pay` are step 4's built pages. If any is missing, stop and report; do not build it here.
- Owner's ruling (18 Nov): no new tests and no test runs during development. Per task: `npm run lint && npm run typecheck && npm run build`, then `npm run preview &` and `npm run look:guard`, which must print `18 of 18 unchanged`. Never `--save`. If `typecheck` fails inside a test file because a type this plan changes moved, make the smallest type-only edit there and note it in the ledger. Stale assertions are listed as `Carry → final test phase` lines, not fixed.
- A script in `scripts/` that walks a control or address a task renames changes in the same commit, without being run.
- One screen per task. Each task ends with a browser review by a reviewer on the other model, at 1440 and 390 px, in `day` and `night`, as each role the task names, on seed; and on the server path where a local server is up (`npm run server`), otherwise the server variant is read in code and that is said in the report.
- Shared components only: no raw `<button>`, `<a>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<label>` outside `src/shared/ui`; no literal colour, radius, shadow or px font size; nothing a screen styles beyond a utility on a token. A missing prop is added to the shared component once, shown on `/gallery` where that component already is, and named in the task.
- Smallest correct code: reuse today's readers and writers; no abstraction for a later step; no new dependency. Logic lives in a `.ts` beside the page. Component file under 400 lines, `.ts` under 300. `domain/` holds no UI, a feature never imports another feature, nothing imports `app/`.
- No comments in code. No backend or contract change, no new business rule: every gate a write or a route has today stays where it is, and the screen shows the write's own refusal sentence.
- Both data paths: with `useSession().authority === 'server'` a screen reads server books and hooks only and never mixes in seed data; a kind or card the server does not carry is left out there, not filled from seed.
- Money only with `can('pricing')`. A lead never sees a ₹ or $ figure that is not theirs. `scripts/pricing.mjs` already walks `/approvals`, `/team?part=assign`, `/people/us`; a task that changes one of those addresses updates the list.
- Every time on screen carries its zone (staff times IST, order times ET).
- The Commitment report (`src/features/production/commitment/`) is not opened, edited or restyled.
- Every `navigate`, `to:` and `from:` in a file a task touches uses the new address (`/people/$personId`, `/team`, `/settings/$section`, `/me/time`…), not one that redirects: the router's types are loose, so `typecheck` does not prove a route id. After each task: `grep -n "to: '/\(staff\|assign\|company\|attend\|leave\|loans\|leads\)" <touched files>` prints nothing.
- `PageHead band` is dropped wherever a touched page passes it. A page head has one primary button and at most three; the rest go in `more`.
- Commits: one short imperative line, no body, no AI tag. Stage named paths only. Do not push.

## Review Focus

Tests are deferred, so each line is a check the owning task's browser review makes and reports.

1. A decision on a slow server, with the next card already under the pointer: one click decides one request. The card that takes its place does not receive the click, and focus lands on that card's `article`, not on its Approve. (Task 1)
2. A request someone else decided, or the person withdrew, while the inbox was open: Approve shows the write's refusal on the page, the card leaves on the next read, and "Approve the N" reports how many went through and the first refusal. (Task 1)
3. A lead with nothing to decide, a department with nobody in, a day with no orders: every list shows its `Empty`, every bar draws at zero, no figure prints `NaN` or `of 0`. (Tasks 1, 2, 3)
4. A person opened by someone who may not see them (`/people/<id>` as staff for a colleague, as QC, an unknown id): the tabs they lack are absent, the page says why, and no pay or contact detail renders. (Task 6)
5. An old link into a rebuilt screen (`/assign?tab=Exceptions`, `/assign?tab=Rules`, `/reports?tab=By%20staff&sw=us`, `/staff/pd?tab=Overview`): it opens the new tab that holds that content. (Tasks 2, 4, 6)

## What moves, and where it lives after this step

| Today | After |
| --- | --- |
| `/team` host parts `desk` and `assign` | one `TeamPage` with `tab` = `now` (default), `load`, `place` |
| Assignment › Exceptions, Capacity | Team › Nobody on it, Today's load |
| Assignment › Live, Rules, Levels | `/settings/assignment` (the `AssignmentPage`, seed only, shown with `assign`), tabs `Placed today`, `Rules`, `Levels`; step 6 restyles it into Settings › Production |
| Re-run today's placement | Team's `more`: "Give out today's work again" |
| Dashboard board of orders under the tiles | each "Needs you now" row opens Orders on that view |
| Dashboard "Late by day", "Where the time went" | Reports › Turnaround, where both already are |
| Reports' seven seed tabs and seven server tabs | five tabs on both paths (table in Task 4) |
| The Approvals placeholder's four links | the inbox |
| Deciding on Leave, Attendance, Loans, Payroll claims | stays where it is until step 6 rebuilds those screens (ledger 3) |

## File map

| File | Change |
| --- | --- |
| `src/domain/approvals/{approvals,seedRows,serverRows,useApprovals}.ts` | new (T1) |
| `src/features/hrms/approvals/{ApprovalsPage,ApprovalList}.tsx`, `approvalsView.ts` | page rewritten, two new files (T1) |
| `src/shared/ui/DecideButtons.tsx` | one prop, `ask` (T1) |
| `src/app/{badges.ts,Sidebar.tsx,router.tsx}` | Approvals count; `kind` search key (T1) |
| `src/features/production/assignment/{TeamPage.tsx,team.ts}` | rewritten (T2) |
| `src/features/production/assignment/{TeamNow,TeamLoad,TeamPlace}.tsx`, `teamLoad.ts` | new (T2) |
| `src/features/production/assignment/{AssignmentPage.tsx,tabs/ExceptionsTab.tsx,server/ServerExceptions.tsx}` | trimmed and re-pointed (T2) |
| `src/features/production/assignment/{tabs/CapacityTab.tsx,server/ServerAssignment.tsx,server/ServerCapacity.tsx}` | deleted (T2) |
| `src/domain/orders/desk.ts` | `TeamViewKey` `idle` becomes `away` (T2) |
| `src/app/{parts.ts,moved.ts,router.tsx}` | `/team` leaves `HOSTS`; `assignment` section; `/assign` targets (T2) |
| `src/features/production/dashboard/{DashboardPage,ServerDashboard,MoneyGlance}.tsx`, `dashboard.ts` | rewritten (T3) |
| `src/features/production/dashboard/DashboardBoard.tsx` | deleted (T3) |
| `src/features/insight/reports/{ReportsPage,ReportPeriod}.tsx`, `reportView.ts`, `server/{ServerReports.tsx,reportTabs.ts}` | five tabs, one period row (T4) |
| `src/features/insight/reports/{day,work,quality,turnaround,money}/*.tsx` | layout order only (T4) |
| `src/features/hrms/recruitment/{RecruitmentPage,HiringBoard,CandidatePanel}.tsx`, `server/ServerHiring.tsx` | restyled (T5) |
| `src/features/configure/people/detail/{PersonDetailPage,PersonWorkTab,PersonQualityTab}.tsx`, `personDetail.ts` | tabs by access (T6) |
| `src/features/configure/people/detail/PersonTimeTab.tsx`, `personTime.ts` | new (T6) |
| `scripts/{journeys,flows-orders,flows-hr,smoke,pricing,shots}.mjs` | in the task that renames what they walk |
| `web/CLAUDE.md`, `docs/STATUS.md` | T7 |

---

### Task 1: Approvals

**Files:**
- Create: `src/domain/approvals/approvals.ts`, `seedRows.ts`, `serverRows.ts`, `useApprovals.ts`; `src/features/hrms/approvals/ApprovalList.tsx`, `approvalsView.ts`
- Modify: `src/features/hrms/approvals/ApprovalsPage.tsx`, `src/shared/ui/DecideButtons.tsx`, `src/app/badges.ts`, `src/app/Sidebar.tsx`, `src/app/router.tsx`

**Interfaces:**
- Produces, `@/domain/approvals/approvals`:
  ```ts
  export type ApprovalKind = 'leave' | 'correction' | 'overtime' | 'swap' | 'compoff' | 'loan' | 'claim'
  export const KIND_LABEL: Record<ApprovalKind, string>
  export interface ApprovalRow {
    id: string
    kind: ApprovalKind
    whoId: string
    who: string
    label: string
    fact: string
    facts: [string, string][]
    note?: string
    flags: string[]
    clean: boolean
    mine: boolean
    decider?: string
    decide: (decision: 'approved' | 'declined', note?: string) => Promise<string | null>
  }
  ```
  `KIND_LABEL`: Leave, Punch corrections, Overtime, Shift swaps, Comp-offs, Loans and advances, Claims. `id` is `` `${kind}:${record id}` ``. `decide` resolves to the write's refusal sentence, or `null` once written.
- Produces, `@/domain/approvals/useApprovals`:
  ```ts
  export function useApprovals(): { waiting: ApprovalRow[]; mine: ApprovalRow[]; loading: boolean; fault: string | null }
  export const useApprovalCount = (): number
  ```
  `waiting` is what this person may decide now; `mine` is their own pending requests of the same kinds. `useApprovalCount` is `waiting.length`.
- Produces, `DecideButtons`: optional `ask?: string`, the label over the reason box; default today's `Reason (optional, the person sees it)`.

- [ ] **Step 1: Write the seed rows (`seedRows.ts`)**

`seedRows(me: Person, can: (cap: string) => boolean): { waiting: ApprovalRow[]; mine: ApprovalRow[] }`, a pure function over the stores, called from `useApprovals` after it subscribes to them (`useLeave`, `useLedger`, `useOvertime`, `useLoans`, `useClaims`).

| Kind | Pending records | Decidable with | Write |
| --- | --- | --- | --- |
| leave | `currentLeave()` with `st === 'pending'` | `leave.approve` | `decideLeave(me, id, st)` |
| correction | ledger `corrections` still waiting, as `TodayTab` filters them | `attendance.approve` | `decideCorrection(me, id, st)` |
| swap | ledger `swaps` still waiting | `attendance.approve` | `decideSwap(me, id, st)` |
| overtime | `useOvertime()` with `st === 'pending'` | `attendance.approve` | `decideOvertime(me, id, st)` |
| loan | loans in the requested state, as `LoansPage`'s `requested` pill filters them | `pricing` | `decideLoan(me, id, 'approve' \| 'reject')`, refusal is `reason` when `ok` is false |
| claim | `useClaims()` with `st === 'pending'` | `pricing` | `decideClaim(me, id, st)` |

`'declined'` maps to each write's `'rejected'` / `'reject'`. A record whose party is `me` (`decidesOwn`) goes to `mine`, never `waiting`. Seed has no comp-off requests, so none are made. The note is not stored on seed (no field for it); it is passed back to the page for the decided line only.

Facts, in this order, each left out when it has nothing to say:

- leave, from `leaveCheck(l.who, l.type, l.days, l.from, l.to)`: `Cover` ("{dept} would be at {cover.left} of {cover.team}", plus " · with {names}" from `clash`, plus " The minimum is {policy.minCover}." when `short > 0`); `Balance` ("{left} {type} days now · {left − days} left after", floor 0); `Unpaid` when `l.overBalance` or the check's excess is above 0: "{n} days unpaid, on the {month of the last unpaid day from `leaveDays()`} payslip"; `Notice` ("Asked {notice} days ahead"); `Usually approves` ("{managerOf(person).n}", with " (you)" when that is `me`).
- correction: `Asks for` (the ask), `Day` (the date, IST).
- swap: `Cover` ("{to} takes {date}").
- overtime: `Worked` ("{h} on {date}"), no pay figure.
- loan and claim: the amount is the `fact` (these rows exist only for `pricing`); loan `Recovery` as `LoansPage` words it; claim `Payslip` ("Paid with {mn}").

`fact` is the one large line: dates and day count for leave (`leaveSpan`), "{date} · {ask}" for a correction, "{date} · {hours}" for overtime, the amount and instalments for a loan, the amount and what it was for on a claim. `note` is the person's own reason. `flags` for leave: `Cover below minimum` when `short > 0`, `Short notice` when the check's notes say so, `{n} days unpaid`. `clean`: leave with no flag; overtime and swap `true`; correction, loan and claim `false`. `mine` rows carry `decider`: `managerOf(me)?.n`.

- [ ] **Step 2: Write the server rows (`serverRows.ts`)**

`serverRows(books, writes, mineId): { waiting; mine }` over `useLeaveBook()`, `useAttendanceBook()`, `useLoansBook()` and `useLeaveWrites()`, `useAttendanceWrites()`, `useLoanWrites()`. `mineId` is `attendance.today?.day.staff_member_id`.

| Kind | Pending records | Write (resolves `.error`) |
| --- | --- | --- |
| leave | `leave.requests` with `status === 'waiting'` | `decide(id, 'approved' \| 'declined', note)` |
| compoff | `leave.compOffs` still waiting, as `CompOffPanel` filters them | `decideComp(id, …, note)` |
| correction | `attendance.corrections` with `decision === null` | `decideCorrection(id, 'approved' \| 'refused', note)` |
| overtime | `attendance.overtime` with `decision === null` | `decideOvertime(id, …, note)` |
| swap | `attendance.swaps` with `decision === null` and `cover_response === 'agreed'` | `decideSwap(id, …, note)` |
| loan | `loans.loans` in the requested state, as `ServerLoans` filters them | `move(id, 'approve' \| 'reject', note)` |

A record with `can_decide` goes to `waiting`. One without it goes to `mine` when its staff member is `mineId`, and is left out otherwise (another department's lead decides it). The server has no reimbursement claims and no "usually approves", so neither appears. Facts come from the wire as `RequestsPanel`, `ApprovalsTab`, `CompOffPanel` and `ServerLoans` word them today: leave `Unpaid` from `unpaid_days` with the month of `ends_on`, `Cover` from `cover_reason`; overtime `Counted` ("The clock counted {computed_minutes} beyond the shift"). Flags: leave `Short notice` (`short_notice`), `{n} days unpaid`; overtime `More than the clock counted` when `minutes > computed_minutes`. `clean` as on seed, with overtime `false` when flagged. The loan amount is in `fact` only with `can('pricing')`; without it the fact is the kind and the instalment count.

- [ ] **Step 3: Write `useApprovals.ts`**

Picks `serverRows` when `authority === 'server'`, else `seedRows`. `loading` and `fault` are the server books' unread or failed state (the sentence `leaveRefusal` / `attendanceRefusal` / `loanRefusal` give for the slice); on seed `false` and `null`. Rows are ordered by kind in `KIND_LABEL`'s order, then as each store lists them. A kind whose capability the person lacks contributes no rows and no fault.

- [ ] **Step 4: Build the page**

`approvalsView.ts`: `kindsIn(rows): [ApprovalKind, number][]` (kinds present with their counts), `cleanOf(rows): ApprovalRow[]`, `nextFocus(index: number, count: number): number | null` (the same index when a card took the place, else the one before, else `null`).

`ApprovalsPage.tsx` (default export), route `/approvals` with `validateSearch: texts('kind')`:

- `PageHead title="Approvals"`, `sub`: "{n} requests are waiting for you." / "1 request is waiting for you." / "Nothing is waiting for you."
- The one primary button, only when `cleanOf(waiting).length >= 2`: "Approve the {N} with nothing to check". It opens `useConfirm` (`intent: 'check'`, title "Approve {N} requests?", body the names and kinds, confirm "Approve {N}") and then runs each row's `decide('approved')` in turn. Toast "{k} approved"; if any refused, the page's `Fault` shows "{N − k} were not approved. {first refusal}".
- `Seg label="Kind"` with `All` and each kind present, counts as the third element, value from `?kind=`; hidden when one kind or none.
- `Fault` for the hook's `fault` and the last refusal (`useRefusal`). `Loading` with three `Skeleton` cards while `loading`.
- `ApprovalList` for `waiting` filtered by kind. With none: `Empty good` "All caught up" / "Nothing is waiting for you. New requests show up here and on your Overview." (a kind filter: "No requests of this kind are waiting.").
- Under it, when `mine.length`: `SectionHead` "Your own requests", an `ApprovalCard` per row with `own`: seed "You cannot decide your own request. It is with {decider}."; server "You cannot decide your own request. Someone else decides it."
- Under it, this session's decisions: a `DecidedRow` per decision ("{who} · {label} · {fact}", plus " · “{note}”"), newest first, held in the page's state. There is no Undo.

`ApprovalList.tsx`: a `div` with `ref`, `tabIndex={-1}` and `aria-label="Requests waiting"`, holding one `ApprovalCard` per row, keyed by `row.id`: `who`, `kind={row.label}`, `status` (`{ kind: 'r', label: flags.join(' · ') }` when flagged), `fact`, `facts`, `note` (`{ from: first name, text }`), and `actions`:

```tsx
<DecideButtons
  inline
  can
  why=""
  busy={busy}
  noun={KIND_NOUN[row.kind]}
  rec={row.who}
  ask={server ? undefined : 'Reason (optional)'}
  onSettled={(fault) => onSettled(index, fault)}
  onDecide={(d, note) => row.decide(d === 'approved' ? 'approved' : 'declined', note)}
/>
```

`busy` is true while any decide is pending (server: the three `use…WritesPending`; seed: false). Approve acts at once; Decline opens the reason in place and sends with or without one. `onSettled(index, null)` records the decided line and sets the index to refocus; an effect then focuses `articles[nextFocus(index, articles.length)]`, or the list container when that is `null`. Focus never goes to a button.

- [ ] **Step 5: The count in the menu**

`badges.ts`: `NavCounts` gains `approvals?: number`; `navBadge('/approvals', counts)` is `{ n: counts.approvals, warn: false }` when above 0. `Sidebar.tsx` (and `BottomNav` if it draws badges) passes `approvals: useApprovalCount()`.

- [ ] **Step 6: Gates**

Run: `npm run lint && npm run typecheck && npm run build`, then `npm run preview &` and `npm run look:guard`.
Expected: all pass; `18 of 18 unchanged`.

- [ ] **Step 7: Browser review**

As the seed lead (`sk`): the inbox lists leave, corrections, overtime and swaps and no loan or claim; no `₹` anywhere on the page; a leave card with unpaid days names the payslip month; Approve removes the card at once and focus is on the next card (check `document.activeElement.tagName === 'ARTICLE'`); Decline with an empty reason and with a reason both work; a double click on Approve decides one; the bulk button appears with two clean rows and its count matches; the lead's own leave sits under "Your own requests" with the decider's name. As the admin (`hw`): loans and claims appear with amounts. As staff (`us`): the menu has no Approvals and `/approvals` shows the empty state. Review Focus 1, 2, 3. Keyboard only: Tab reaches every action, the reason box takes focus when it opens, Escape closes it back to Decline.

- [ ] **Step 8: Commit**

```bash
git add web/src/domain/approvals web/src/features/hrms/approvals web/src/shared/ui/DecideButtons.tsx web/src/app/badges.ts web/src/app/Sidebar.tsx web/src/app/router.tsx
git commit -m "Decide every request from one Approvals inbox"
```

### Task 2: Team

**Files:**
- Create: `src/features/production/assignment/TeamNow.tsx`, `TeamLoad.tsx`, `TeamPlace.tsx`, `teamLoad.ts`
- Modify: `TeamPage.tsx`, `team.ts`, `AssignmentPage.tsx`, `tabs/ExceptionsTab.tsx`, `server/ServerExceptions.tsx`, `src/domain/orders/desk.ts`, `src/app/parts.ts`, `src/app/moved.ts`, `src/app/router.tsx`, `scripts/{journeys,flows-orders,flows-hr,smoke,pricing,shots}.mjs`
- Delete: `tabs/CapacityTab.tsx`, `server/ServerAssignment.tsx`, `server/ServerCapacity.tsx`

**Interfaces:**
- Consumes: `PersonPicker`, `useConfirm`, `setAssignee`, `targetBreach`, `undoAssignment`, `useAssignmentWrites` as `ExceptionsTab` and `ServerExceptions` use them today.
- Produces, `./team`:
  ```ts
  export type TeamTab = 'now' | 'load' | 'place'
  export interface DeskRow {
    id: string
    personId?: string
    name: string
    dept: string
    state: [label: string, kind: ChipKind]
    look: boolean
    working: boolean
    away: boolean
    on?: { number: string; line: string; sub: string }
    idle?: string
    checkpoint?: { at: string; rel: string; late: boolean }
    today?: { todo: number; done: number; behind: number }
  }
  export function serverDesk(people: readonly DeskPerson[], names: ReadonlyMap<string, string>, now: Date): DeskRow[]
  export function seedDesk(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, now: Date): DeskRow[]
  export function deskFor(me: Person, staff: readonly Person[], depts: readonly Dept[]): Person[]
  ```
- Produces, `./teamLoad`:
  ```ts
  export interface LoadRow { id: string; name: string; dept: string; carried: number; given: number; done: number; load: number; target: number; away?: string }
  export function seedLoad(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, now: Date): LoadRow[]
  export function serverLoad(data: WireCapacity): LoadRow[]
  export function deptLoad(rows: readonly LoadRow[]): { dept: string; load: number; target: number; inn: number; all: number }[]
  ```
  `load` is `dayLoadOf().load` against `cap` on seed (spec call 8) and the server's own load and target fields on the server. `deptLoad` sums people who are in. Task 3 imports nothing from here (a feature never imports another); it calls `useDayLoads` / `useServerCapacity` itself through the same two domain readers.
- `TeamViewKey` in `src/domain/orders/desk.ts` becomes `'look' | 'all' | 'working' | 'away'`; `away` is `state` `off` or `leave`. `teamCounts` gains `away` and loses `idle`.
- Produces, `@/domain/orders/desk` (so Overview can count it without importing this feature):
  ```ts
  export function seedLook(people: readonly Person[], loads: Readonly<Record<string, DayLoad>>, at: Date): Set<string>
  ```
  The ids of people who are in and need a look on seed (rule in step 4). `seedDesk` reads it.

- [ ] **Step 1: The addresses**

`parts.ts`: `/team` leaves `HostPath` and `HOSTS`; `/settings/$section` gains, last, `part('assignment', 'Work rules', () => import('@/features/production/assignment/AssignmentPage'), (w) => w.has('assign') && !w.server)`. `router.tsx`: `/team` becomes `screen('/team', () => import('@/features/production/assignment/TeamPage'))` with `validateSearch: texts('tab', 'view')`. `moved.ts`, `/assign` by its `tab`: `Exceptions` → `/team?tab=place`; `Capacity` → `/team?tab=load`; `Rules`, `Levels` → `/settings/$section` `assignment` with that `tab`; `Live`, `Desk` or none → `/team`. An old `/team?part=assign&tab=X` reaches the same targets: `TeamPage` reads a leftover `part` once and navigates with `replace`.

- [ ] **Step 2: `AssignmentPage` keeps what is not a daily screen**

Tabs become `Placed today` (today's `LiveTab`), `Rules`, `Levels`. The Exceptions and Capacity tabs, the server switch (`useAssignmentOnServer`, `ServerAssignment`) and the Re-run button leave. `LiveTab`'s `onTab('Exceptions')` and `RulesTab`'s links to Exceptions navigate to `/team?tab=place`; `setTab` navigates to `/settings/$section`. `PageHead title="Work rules"`. No restyle beyond what the kit already gives; step 6 owns this screen.

- [ ] **Step 3: `TeamPage.tsx`**

Gate as today: `mayVisit(me, 'team')`, else the `RequireCap` it renders now. `lead` is `can('assign')`.

- `PageHead`: title "Team", or "{department} desk" when `!lead` and the desk covers one department; `sub` "Who is working on what right now. It refreshes every minute." (seed: "Who has what today, from the orders as they stand."). No primary button. `more`, for `lead` only: "How work is given out" (seed: `/settings/assignment?tab=Rules`; left out on the server), "Give out today's work again" (seed: today's confirm and `book.rerun()` with its toast; server: `writes.replace()` with its toast and `Fault`), then "Hiring" with `mayVisit(me, 'hiring')` and "Team time" with `can('all')`.
- `Tabs` for `lead` only: `Now`, `Today’s load`, `['Nobody on it', count || null]`, in `?tab=`. The count is `useExceptionCount()` on seed and `useServerExceptions().data?.total` on the server. Without `assign` there are no tabs and only Now renders (spec call 9).

- [ ] **Step 4: `TeamNow.tsx` (the desk)**

Rows: server `serverDesk(useDesk().data.people minus me, …)`; seed `seedDesk(deskFor(me, staff, depts), useDayLoads(…), now())`.

`deskFor` on seed: with `assign` or `all`, every active person with a department except `me`; otherwise the active people of the departments named by `pair` on the QC departments `me` holds (Search QC checks Search), except `me`. The server's desk feed is already narrowed to whom the caller follows.

`seedDesk`, from facts the seed holds: `away` from `availOn(p, now)` (label from `AVAIL`); `today` from the person's `DayLoad` (`onDesk`, `done`); `on` is the head of their unfinished items in `inArrivalOrder`, worded "Next: {order id}" with the stage and address, since seed records no live session; `checkpoint` from `orderPlan(order).rows` for that stage (`at`, `behind`); `look` from `seedLook`: in and that checkpoint is behind, or in with nothing on the desk and room left (label "Nothing on the desk"); `working` when in with something on the desk. `serverDesk` is today's `row()` logic moved out of the component (`teamState`, `overCheckpoint`, `needsALook`).

Render: `Kpis` strip "Team now": Working · Between orders (server `waiting`; seed left out) · Need a look · Not in today. Then one `DataTable` (`noun="people"`, `mobile="cards"`, `min={880}`, quick views Everyone / Needs a look / Working / Not in with counts in `?view=`, default Everyone, search "Search people or orders", and a Department filter for `lead`). Columns, one fact first in each: Person (name, sub department) · State (one pill) · On order (line, sub) · `Checkpoint (ET)` (time, sub "in 1h 20m" or "25m past", `tone: 'bad'` when late) · Today ("{todo} to do", sub "{done} done" and "{behind} behind"). Sort: needs a look, working, in, away. A row opens the person's page (`/people/$personId`) when `personAccess(me.id, id, can).performance`; otherwise it opens the order it shows, as today; with neither it is not clickable. `seedDesk` rows carry `personId`; the server's carry it only where the desk feed gives a staff id, else the row opens its order. Empty: "Nobody matches this view right now."; server read failed: today's sentence.

- [ ] **Step 5: `TeamLoad.tsx`**

Rows: seed `seedLoad(staff with a department, useDayLoads(…), now())`; server `serverLoad(useServerCapacity().data)`. Loading and failed states as `ServerAssignment` words them today.

`Kpis` strip "Department load": one figure per department, "{load} of {target}", detail "Room for {n} · {inn} of {all} in" or "Full · …". `Legend`: Carried in from yesterday (`carry`), Given out today (`accent`), and the sentence "The full bar is the person’s daily target." Then one `BarList` per department under a `SectionHead`, `max={100}`, a row per person who is in: `label` the name as an `Anchor` to their page where `performance` allows, `segs` `[{ tone: 'carry', value: carried / target × 100 }, { tone: 'accent', value: given / target × 100 }]`, `value` "{load} of {target}", `valueSub` "room for {n}" or "At target". People who are away follow as one `Note` line per department ("Not in: {names}"). `target` 0 draws an empty bar and "no target set".

- [ ] **Step 6: `TeamPlace.tsx`**

Seed renders today's `ExceptionsTab` body, server today's `ServerExceptions` (with `useServerExceptions` and `useServerCapacity`, loading and failed states as now). Both keep the cause groups, earliest due first, the `PersonPicker` per stage, the self-review refusal and the over-target confirm with its reason; nothing about placing changes. Changes: the lead line over the groups is "These stages found nobody inside the rules. Each group says why and what fixes it. Earliest due first."; `onTab('Rules')` becomes a link to `/settings/assignment?tab=Rules`, shown on seed only; with nothing to place, `Empty good` "Every stage has a person" / "New orders are given out as they arrive. Anything the rules cannot place shows up here."; hand-padded `px-4` content inside an unpadded card goes (kit ledger carry: it sits 8 px off the card head) in favour of `Card padded` / `CardBody`.

- [ ] **Step 7: Scripts**

`flows-orders.mjs`: `/team?part=assign&tab=Exceptions` → `/team?tab=place`; `flows-hr.mjs`: `/team?part=assign&tab=Capacity` → `/team?tab=load`; `journeys.mjs`: the lead's reassign journey opens `/team?tab=place`, picks through the same `PersonPicker` names, and reads the count from the `Nobody on it` tab; `smoke.mjs` and `shots.mjs`: add `/team?tab=load`, `/team?tab=place`, `/settings/assignment`, keep `/assign` and `/team?part=assign` (they prove the redirects); `pricing.mjs`: `/team?part=assign` → `/team?tab=load` and `/team?tab=place`.

- [ ] **Step 8: Gates**

Run: `npm run lint && npm run typecheck && npm run build`, `npm run preview &`, `npm run look:guard`.
Expected: all pass; `18 of 18 unchanged`. `grep -rn "CapacityTab\|ServerAssignment\|ServerCapacity" src` prints nothing.

- [ ] **Step 9: Browser review**

As the lead: three tabs, the Nobody on it count falls by one after a placement and the toast's Undo puts it back; picking someone at target opens the reason dialog and refuses an empty reason; picking the person who did the paired stage is refused with its sentence; Today's load bars never exceed their track and the department figures add up to the rows. As QC (`jr`): the title names the department they check, no tabs, no `more`, only that department's people, no quality score anywhere, and a row does not open a colleague's page. As staff: `/team` shows today's refusal. `/assign?tab=Exceptions`, `/assign?tab=Rules`, `/team?part=assign&tab=Capacity` land on the right tab (Review Focus 5). At 390 px the desk is cards and nothing scrolls sideways. Review Focus 3.

- [ ] **Step 10: Commit**

```bash
git add web/src/features/production/assignment web/src/domain/orders/desk.ts web/src/app/parts.ts web/src/app/moved.ts web/src/app/router.tsx web/scripts
git commit -m "Put the desk, today's load and the unplaced stages on one Team page"
```

### Task 3: Overview

**Files:**
- Modify: `src/features/production/dashboard/DashboardPage.tsx`, `ServerDashboard.tsx`, `MoneyGlance.tsx`, `dashboard.ts`, `scripts/{journeys,flows-orders}.mjs`
- Delete: `src/features/production/dashboard/DashboardBoard.tsx`

**Interfaces:**
- Consumes: `useApprovalCount()` (Task 1); `/team?tab=place`, `/team?tab=load`, `/team?view=look` and `seedLook` (Task 2); `useDayLoads`, `teamLoad`, `useServerCapacity`, `useTeamOthers` from domain.
- Produces, `./dashboard`:
  ```ts
  export interface Need { key: 'late' | 'nobody' | 'waiting' | 'look'; n: number; title: string; detail: string; go: string; to: { to: string; search?: Record<string, string> } }
  export function needsOf(input: { late: number; oldestLate?: string; nobody: number; approvals: number; look: number; mayPlace: boolean; mayDecide: boolean }): Need[]
  ```
  Rows with `n === 0`, `nobody` without `mayPlace` and `waiting` without `mayDecide` are left out. Order: late, nobody, waiting, look.

- [ ] **Step 1: The page, both paths**

`RequireCap cap="all"` and the server switch stay as they are. Top to bottom, the same order on both paths:

1. `PageHead title="Overview"`, `sub` "{weekday date} · {n} of {m} people are in" (seed: from `availOn`; server: from the desk feed when the person follows anyone, else the date alone). One primary: "New order", to `/orders/new`, where Orders' own page head offers it.
2. `SectionHead` "Needs you now", then a `List` of `ListItem`s from `needsOf(…)`, each with the count as its leading figure, `title`, `detail`, and `onClick` to its `to`:

   | Row | Title | Opens |
   | --- | --- | --- |
   | late | "{n} orders are past due" (detail: the oldest, how late, its stage and holder) | Orders on its late view |
   | nobody | "{n} stages have nobody on them" (detail: the first checkpoint, ET) | `/team?tab=place` |
   | waiting | "{n} requests are waiting for your answer" | `/approvals` |
   | look | "{n} people need a look" | `/team?view=look` |

   Singular forms when `n === 1`. With no row: `Empty good` "Nothing needs you right now" / "No late orders, every stage has a person, and your inbox is empty." `mayDecide` is "Approvals is in this person's menu" (`menuFor(whoOf(me))` holds `/approvals`); `mayPlace` is `can('assign')`. `look` is `seedLook(…).size` on seed and `teamCounts(useTeamOthers(), now).look` on the server.
3. `Kpis` strip "Today": Open orders (detail "{n} came in today") · Due in 4 hours · Sent today (detail "{n} inside the promise") · On time, last 30 days (detail "The target is {ONTIMETARGET}%"). Each is the reader the dashboard uses now (`openCount`, `atRiskCount`, the day's received and delivered, `onTime30`; server: `d.throughput` and the tiles' fields). A figure opens Orders on its view, as the tiles do today.
4. Two cards side by side from 1080 px, stacked below:
   - `Card` "Where the work is", action link "Open the board" (Orders, board view): a `BarList` with a row per stage (`label` the stage's `Status` pill, one seg in that stage's hue, `value` the count, `valueSub` "{n} late"), `max` the largest count; then one `Note`: "{n} are waiting on someone else. {waitingSummary}". Server: the same from "Open orders by department".
   - `Card` "Department load today", action link "See each person" (`/team?tab=load`), shown with `can('assign')`: a `BarList` with a row per department (`sub` "{inn} of {all} in", `value` "{load} of {target}", `valueSub` "room for {n}" or "full"), `max={100}`, value `load / target × 100`; then `Note` "The bar is work given out against what the people who are in can take today."
5. With `can('pricing')` only, `SectionHead` "Money" with a link "Open Billing": seed `MoneyGlance`'s three figures as one `Kpis` strip (Ready to bill · Billed, not yet paid · Past the client’s terms); server the two figures it has today (Open value · Delivered this week). The server's "Busiest clients · 30 days" card stays under it, also behind `pricing` as today.
6. Birthdays and anniversaries: `TeamWishes` as today, last.

`DashboardBoard`, the "Late by day" columns and "Where the time went" leave this page (table at the top). `boardOrders` and `boardTitle` leave `dashboard.ts` with them; `nobodyCount` and `waitingSummary` stay.

- [ ] **Step 2: Scripts**

`journeys.mjs`: the lead's "sees the exception count fall" step reads the `Nobody on it` count on Team (Task 2), not a dashboard tile; any step that finds the heading `Dashboard` finds `Overview`. `flows-orders.mjs`: the same heading.

- [ ] **Step 3: Gates**

Run: `npm run lint && npm run typecheck && npm run build`, `npm run preview &`, `npm run look:guard`.
Expected: all pass; `18 of 18 unchanged`.

- [ ] **Step 4: Browser review**

As the lead: no `$` and no `₹` on the page; the four Needs-you rows open where they say and their counts equal the Approvals sub, the Team tab count and the Orders late view. As the admin: the Money strip shows and opens Billing. One primary button. Every bar has its number beside it, so nothing is read from colour alone. Review Focus 3 (use `Reset demo data`, then a role with an empty day). At 390 px the two cards stack and no figure wraps under its label.

- [ ] **Step 5: Commit**

```bash
git add web/src/features/production/dashboard web/scripts
git commit -m "Make Overview answer what needs the lead now"
```

### Task 4: Reports

**Files:**
- Modify: `src/features/insight/reports/ReportsPage.tsx`, `ReportPeriod.tsx`, `reportView.ts`, `server/ServerReports.tsx`, `server/reportTabs.ts`, the tab components under `day/`, `work/`, `quality/`, `turnaround/`, `money/` (layout order only), `src/app/router.tsx` (search keys), `scripts/{journeys,smoke,shots}.mjs`

**Interfaces:**
- Produces, `./reportView`:
  ```ts
  export const REPORT_TABS = ['Day', 'Work', 'Quality', 'Turnaround', 'Money'] as const
  export type ReportTab = (typeof REPORT_TABS)[number]
  export function tabOf(param: string | undefined, sub: string | undefined, priced: boolean): { tab: ReportTab; sub?: string }
  ```
  `tabOf` also accepts every old name, so existing links keep working: `Received` → Day; `Assigned` → Day, sub `Given out`; `By staff` → Work, sub `By person`; `By department` → Work, sub `By department`; `Aging` → Turnaround, sub `Open by age`; `SLA breaches` → Turnaround, sub `Past the promise`. `Money` without `pricing` falls to Day. `SEED_TABS`, `SeedTab` and `seedTab` go.

- [ ] **Step 1: Five tabs on both paths**

| Tab | Seed | Server (`kind`) | `sub` (a `Seg label="View"` inside the panel, in `?sub=`) |
| --- | --- | --- | --- |
| Day | `Received`, `Assigned` | `received_delivered` | seed: Received · Given out |
| Work | `ByStaff`, `ByDepartment` | `productivity` | seed: By person · By department |
| Quality | `Quality` | `quality` (with `quality.view`) | — |
| Turnaround | `Turnaround` | `turnaround`, `aging`, `sla_breaches` | server: Turnaround · Open by age · Past the promise |
| Money | `MoneyTab` (with `pricing`) | `revenue` (with `pricing`) | — |

`reportTabs.ts` maps each server kind to its tab and sub; a tab with no kind the person may read is not shown. `PageHead title="Reports"`, `sub` the period in words and "order times in ET"; one button, Export (`outline`), with today's permission sentence when blocked; on the server the format `Select` moves into `more` as two items, "Export as CSV" and "Export as XLSX". Callers that pass `sw` / `dw` (the person page, Overview) keep working through `tabOf`.

- [ ] **Step 2: One period row**

`ReportPeriod` renders once, directly under the tabs, on every tab and both paths, and its choice stays in the URL when the tab changes (`range`, and `day` for the Day tab):

- Seed: the `RangeBar` for Quality and Turnaround; on Day the `DayPicker` in the same row; on Work and Money the row keeps today's one sentence ("Live: work in hand right now." / "By calendar month, every month on file.").
- Server: the `Seg label="Date range"` over `REPORT_DAYS`, its value moved from `useState` to `?range=` so it survives a tab change; on Open by age the row says "Orders open now. The date range does not apply."

No department picker is added across tabs (ledger 7).

- [ ] **Step 3: Each panel reads in one order**

Top to bottom in every seed tab: one `Kpis` strip, one chart `Card` with its `Legend`, then the `DataTable`. Only the order and the chart component change; each tab keeps its readers, columns, drill-ins (`WorkFocus`, `QcFocus`, `QcTeamFocus`, `TurnaroundFocus`, `QcStaffDetail`) and CSV.

| Tab | Chart card | Component |
| --- | --- | --- |
| Day | "Orders in and out" (received and sent, by hour of the day) | `ColumnChart`, two series |
| Work | "Stage tasks finished, by department" (finished and still in hand) | `BarList`, two segs |
| Quality | "Average rating by what QC checks" | `BarList`, `max={5}` |
| Turnaround | "Where the time went, on an average order" | `StackBar` |
| Money | "Billed and paid" by month | `ColumnChart`, two series, `format` the money formatter |

A chart replaces the `Bar` / `BarRow` / `DeliveryColumns` drawing of the same numbers where a tab has one today; where a tab has no such numbers on file (check the reader before drawing), the card is left out rather than filled. `QcScoringConfig` stays where it is (step 6 moves it to Settings). The server's `ServerReport` keeps its generic table and gets no chart: the wire carries no series.

- [ ] **Step 4: Scripts**

`journeys.mjs`, `smoke.mjs`, `shots.mjs`: tab names `Received` → `Day`, `By staff` / `By department` → `Work` (plus the `View` radio), `Aging` / `SLA breaches` → `Turnaround` on the server walks. Old `?tab=` links stay in `smoke.mjs` (they prove `tabOf`).

- [ ] **Step 5: Gates**

Run: `npm run lint && npm run typecheck && npm run build`, `npm run preview &`, `npm run look:guard`.
Expected: all pass; `18 of 18 unchanged`. `npm run build` still puts Recharts in the reports chunk only.

- [ ] **Step 6: Browser review**

As the lead: four tabs, no Money, no `$`; `/reports?tab=Money` lands on Day. As the admin: five. The period chosen on Quality is still chosen on Turnaround and after a reload. `/reports?tab=By%20staff&sw=us` opens Work › By person on that person (Review Focus 5). Each chart's accessible name lists its values and every bar prints its number. Export downloads what the tab shows. At 390 px the tabs scroll inside themselves and the tables become cards.

- [ ] **Step 7: Commit**

```bash
git add web/src/features/insight/reports web/src/app/router.tsx web/scripts
git commit -m "Group Reports into five tabs under one period row"
```

### Task 5: Hiring

**Files:**
- Modify: `src/features/hrms/recruitment/RecruitmentPage.tsx`, `HiringBoard.tsx`, `CandidatePanel.tsx`, `server/ServerHiring.tsx`, `scripts/{journeys,flows-hr,flows-setup}.mjs`

**Interfaces:**
- Consumes: `hiring.ts`'s writers and the server hiring hooks as they are. Nothing new is produced.

- [ ] **Step 1: The page, both paths**

Gates stay: `RequireCap cap="people"` on seed, `ServerScreen needs={['recruitment.view']}` on the server; a lead does not get a look-only Hiring (ledger 8).

- `PageHead title="Hiring"`, `sub` "{n} openings · {n} seats to fill · {n} candidates" (`freeSeats` summed). One primary: "Add a candidate" (today's `CandidateForm` dialog). `more`: "New opening" (today's `OpeningForm`).
- `Tabs`: `Candidates` (the board), `Openings`, `Joined and out`, with today's counts and the same `?tab=` values mapped from the old names (`Pipeline`, `Open positions`).
- Candidates: a `Seg label="Opening"` of `All` and each open opening with its candidate count (`?job=`, as today), then the `Kanban` with today's columns, `onMove` and refusals. A card: the name, one sub-line (experience · source), one line "{n} days in {stage}" (`inStage`); it opens `CandidatePanel` in a `Peek`.
- `CandidatePanel`: facts as `KeyValues`; the next move is the one primary; Move back, Reject and Withdraw sit in the panel's `RowActions`; each refusal shows inline. "Mark joined" opens `StaffForm` from `joinDraft()` as today and, once saved, navigates to `/people/$personId` for the new person. "Open staff record" navigates to `/people/$personId`.
- Openings and Joined and out: a `DataTable` each, with today's columns and `Empty` texts.
- Server: the same head, tabs and components over `ServerHiring`'s data and writes; its "Part of recruitment could not be read" `Banner` stays.

- [ ] **Step 2: Scripts**

Wherever a script finds the heading or the tab: `Recruitment` → `Hiring`, `Pipeline` → `Candidates`, `Open positions` → `Openings`; `/staff/` after Mark joined → `/people/`.

- [ ] **Step 3: Gates**

Run: `npm run lint && npm run typecheck && npm run build`, `npm run preview &`, `npm run look:guard`.
Expected: all pass; `18 of 18 unchanged`.

- [ ] **Step 4: Browser review**

As the admin: add a candidate, move one on by dragging and by the panel's button, try a refused move (its sentence shows on the card or in the panel), mark one joined on an opening with a free seat and land on the new person's page; on a full opening the refusal names the seats. As the lead: no Hiring in the menu, and Team's `more` has no Hiring item. One primary button on the page and one in the panel. At 390 px the board's columns scroll inside the board, not the page.

- [ ] **Step 5: Commit**

```bash
git add web/src/features/hrms/recruitment web/scripts
git commit -m "Rebuild Hiring on the new board and peek"
```

### Task 6: A person's page, as their lead sees it

**Files:**
- Create: `src/features/configure/people/detail/PersonTimeTab.tsx`, `personTime.ts`
- Modify: `PersonDetailPage.tsx`, `PersonWorkTab.tsx`, `PersonQualityTab.tsx`, `personDetail.ts`, `src/app/palette.ts` only if `personAccess`'s signature changes for it (it does not), `scripts/{journeys,pricing}.mjs`

**Interfaces:**
- Consumes: `useApprovals()` (Task 1) for the waiting-request banner.
- Produces, `./personDetail`:
  ```ts
  export interface PersonAccess { personal: boolean; performance: boolean; time: boolean; edit: boolean }
  export const PERSON_TABS = ['Work', 'Quality', 'Time', 'Overview', 'Access'] as const
  export type PersonTab = (typeof PERSON_TABS)[number]
  export function tabsFor(access: PersonAccess): PersonTab[]
  ```
  `time` is `viewerId === personId || can(STAFF_CAPABILITY) || can('all')`: the capability Team time's route asks for today (ledger 9). `tabsFor`: Work and Quality with `performance`; Time with `time`; Overview with `personal`; Access with `edit`.
- Produces, `./personTime`:
  ```ts
  export interface PersonTime {
    figures: { title: string; value: string; detail?: string }[]
    week: { day: string; line: string; flag?: string }[]
    leaveLeft: [type: string, left: string][] | null
  }
  export function seedPersonTime(person: Person, at: Date): PersonTime
  ```

- [ ] **Step 1: Tabs by access**

`PersonDetailPage`: `tabs = tabsFor(personAccess(me.id, person.id, can))`; the asked `?tab=` when it is among them, else the first. With no tab at all (someone with none of the four), the page shows the head and `Refusal` with `PERFORMANCE_WITHHELD`; nothing else renders. `setTab` navigates to `/people/$personId`. `PageHead`: `parent` is People for someone with People in their menu, else Team with Team in their menu, else none; the trail in `src/app/trail.ts` follows the same rule. Actions: "Edit details" (the one primary, with `edit`); `more`: "In Reports" (`/reports`, `tab=Work`, `sw`), "Roles" (`/settings/company?tab=Roles`, with `edit`). The mockup's "Give an order" and "Send a message" are not built (ledger 10). `PersonHead` keeps the avatar with its presence `state`, the department, level and tenure line.

- [ ] **Step 2: Work and Quality read in the mockup's order**

No reader changes. `PersonWorkTab`: an `outline` card "On the desk now" (the head of their queue: address, order id, stage, due in ET, a link "Look at the order"), a `Kpis` strip (Finished today "{done} of {cap}" · Still to do · In hand this month · Inside the stage time), then the queue as a `List` with "Due times in ET" beside its head. `PersonQualityTab`: a `Kpis` strip (Average rating "of 5", with the team average as detail · Rated in the period · Defects · Sent back by QC), a `BarList` "Against the team average" (`max={5}`, the person and the team as two rows, where the tab compares them today), then "Latest ratings" as a `List`, each with its score `Chip` and the reviewer's note as the quote. One score with its word, as built (spec section 3); the mockup's three criteria are not drawn. When `withheld`, each tab shows the sentence and nothing else, as today.

- [ ] **Step 3: The Time tab**

`PersonTimeTab`, top to bottom:

1. `Kpis` strip: Days worked this month ("{n} of {working}", detail "{u} unpaid" or "No unpaid days") · Late marks this month (detail: what the next one costs, from the time rules, where the rules say) · Overtime approved this month · Leave taken this year.
2. A `Banner` (info) when `useApprovals().waiting` holds a row with `whoId === person.id`: "{first name} has a {label} request waiting for you", `below` the row's `fact` and flags, and a `Btn` "Open in Approvals" (`/approvals`, `kind` = that row's kind).
3. Two cards: "This week" with "Times in IST" beside its head, a `KeyValues` line per day so far (in to out, or "{in}, still in", with a `Chip` for a late mark); "Leave left this year", a `KeyValues` line per leave type.

Seed (`seedPersonTime`): the month through `liveRow()` / `payableDays()` in `src/domain/attendance/month.ts`, late marks from `useLedger().late`, overtime from `useOvertime()` approved in the month, leave from `leaveBalance(person.id)`. Server: `useDays(first, last, true, person.id)` and `useLate(first, last, true)` narrowed to the person, as `MonthPanel` and `LatePanel` read them; `leaveLeft` is `null` unless the page is the caller's own (the leave book holds the caller's balances only), and a `null` leaves the card out. No pay figure appears on this tab.

- [ ] **Step 4: Scripts**

`journeys.mjs`: a person page opened from Team as the lead lands on the `Work` tab and the tab list is `Work`, `Quality`, `Time`. `pricing.mjs`: `/people/us` and `/people/hw` as the lead stay in the list; add `/people/us?tab=Time`.

- [ ] **Step 5: Gates**

Run: `npm run lint && npm run typecheck && npm run build`, `npm run preview &`, `npm run look:guard`.
Expected: all pass; `18 of 18 unchanged`.

- [ ] **Step 6: Browser review**

As the lead from a Team row: three tabs, the trail says Team, no salary, bank, PAN, address or `₹` on any tab, and `?tab=Access` falls to Work. As the admin: five tabs, the trail says People, Edit details opens the editor. As staff on their own page: their tabs without Access; on a colleague's page: the refusal and nothing else. As QC on a colleague: the refusal. `/people/nobody`: today's not-found screen with a back link that opens. `/staff/pd?tab=Overview` as the lead lands on `/people/pd` on Work (Review Focus 4, 5). With a leave request from that person waiting, the banner shows and its button opens Approvals on Leave.

- [ ] **Step 7: Commit**

```bash
git add web/src/features/configure/people/detail web/src/app/trail.ts web/scripts
git commit -m "Open a person from Team on their work, quality and time"
```

### Task 7: Write the rules down

**Files:**
- Modify: `web/CLAUDE.md`, `docs/STATUS.md`, `docs/open-decisions.md` (only to note the designer's calls recorded against decisions 24 and 25)

- [ ] **Step 1: `web/CLAUDE.md`**

- Invariant 6's table of facts gains "The requests waiting on a person: `useApprovals()` / `useApprovalCount()` in `src/domain/approvals`: one row type over seven kinds on each path, each row carrying its own decide write; never a second filter of a pending list in a screen."
- "Addresses and the menu": `/team` is a page, not a host; `/settings/assignment`; the `/assign` targets by tab; Reports' five tabs and `tabOf`'s old names.
- The paragraph on `personAccess()`: the `time` flag and `tabsFor`.
- "Toasts, dialogs…": a decision has no Undo; after one, focus moves to the next card's `article`; `DecideButtons ask`.
- Every sentence that names `DashboardBoard`, `CapacityTab`, `ServerAssignment`, `ServerCapacity`, `SEED_TABS` or the Approvals placeholder is corrected.

- [ ] **Step 2: `docs/STATUS.md`**

Step 5 done; step 6 next; this plan's ledger points the owner should see (1, 3, 4, 7, 8, 10); the `Carry →` lines.

- [ ] **Step 3: Gates**

Run: `npm run lint && npm run typecheck && npm run build`.
Expected: pass.

- [ ] **Step 4: Commit**

```bash
git add web/CLAUDE.md docs/STATUS.md docs/open-decisions.md
git commit -m "Record the lead screens and the approvals rule"
```

Then move this plan to `.superpowers/archive/plans/` when the step is accepted, as the root `CLAUDE.md` says.

---

## Ledger (rulings, spec section 11)

1. "Nothing to check" is: leave with no flag (cover at or above the minimum, inside the balance, inside the notice), overtime not above what the clock counted, an agreed swap, a comp-off. A punch correction, a loan or advance and a claim are always read one at a time. The bulk button asks once before it decides N requests, because none can be undone; a single Approve does not ask. Costs if wrong: the owner widens or narrows `clean` in two files.
2. On seed the decline reason is asked the same way but labelled "Reason (optional)", since the seed writes store no note and the person would not see it; it shows in this session's decided line. No data-model change.
3. The old places a request can be decided (Leave's waiting filter, Attendance › Today and Approvals, Loans' requested pill, the Payroll claims queue) stay until step 6 rebuilds those screens; step 6 removes their decide controls and points to Approvals. Until then a request can be decided in two places through the same write.
4. Kinds by path: seed has no comp-off requests; the server has no reimbursement claims. Each is left out on the path that lacks it. On seed loans and claims are decided with `pricing` (their writes' own gate), so a seed lead's inbox holds leave, corrections, overtime and swaps.
5. The swap cover's own Agree / Decline (the colleague asked to cover) is not an approval and is not in the inbox; it belongs on My time. If step 4 did not place it, it stays on Team time's Approvals tab and is carried to step 6.
6. The seed desk has no live sessions for other people, so its "On order" is the head of the person's queue, worded "Next:", and "needs a look" is a checkpoint behind or an empty desk with room. The server desk is unchanged. Title is "Overview", not a greeting, so scripts and the trail keep one name.
7. Reports keeps one period row, not one period for all data: the seed's Day tab is by received day, Work is live and Money is by calendar month, and re-cutting them by range would be new logic over sample history. The mockup's department picker across tabs is not adopted for the same reason; Work keeps its own.
8. Hiring keeps its gate (`people`, `recruitment.view`), so the mockup's look-only lead view is not built: it would be a new rule. Its two secondary lists stay tabs rather than menu items, since each is a list a person returns to.
9. `personAccess().time` reuses Team time's gate (`all`) and adds no rule. The leave-left card on the server is shown on one's own page only, because the leave book carries the caller's balances.
10. Not built from the person-page mockup: "Give an order" (a new way to place work), "Send a message" (chat is step 4's), "Change target or level" (stays in Edit details and Work rules), the eight-week charts and "where today's time went" on seed (no history on file for them). Each is a new function or new data, not a restyle.
11. Team's rules and levels sit at `/settings/assignment` as today's screen, seed only, opened with `assign`; the server has no rules screen, so its link is left out there.

## Carry → (from the ledgers of steps 2 and 3, owned here)

- Hand-padded `px-4` content inside unpadded cards sits 8 px off the head: fixed in every card this step touches (Task 2 step 6 names the known one).
- One primary fact per cell: Team's desk and every report table keep a 15 px first line and one 13 px sub-line; no pill over a sub-line.
- Screens that navigate to an old address remount through the redirect: every touched file uses new addresses (Global Constraints).
- Router types are loose: the per-task grep stands in for the typecheck on route ids.
- `Carry → final test phase` (written into the ledger as each task lands): tests for `seedRows` / `serverRows` (kinds, own requests, `clean`, unpaid month), `nextFocus`, `needsOf`, `tabOf`'s old names, `tabsFor`, `deskFor`, `movedTo('/assign')` by tab, `navBadge('/approvals')`; a journey for decide-then-focus and for the bulk approve; `flows-hr` deciding through `/approvals`; stale assertions in `tests/domain/shell-{parts,moved,menu}.test.ts` on `/team` parts and `/assign`.
