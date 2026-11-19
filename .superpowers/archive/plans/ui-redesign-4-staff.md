# UI redesign step 4: Staff and QC screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the seven screens a processor or a QC uses all shift (My work with How I’m doing, Orders, the order page, New order, Counties, My time, My pay) from the shared components of step 2, on both data paths, to the Staff and QC mockup.

**Architecture:** Every screen keeps today's rules and writes and changes only what it is composed of. Logic sits in a `.ts` beside its page; each page has a seed component and a `Server*` twin that reads only the server books. Two new feature folders, `hrms/my-time` and `hrms/my-pay`, replace four personal screens; the request forms two features need move down to `src/shared/editors/requests/`, and the order page's next-step reader moves down to `src/shared/hooks` so My work finishes a stage through the same rule the order page uses.

**Tech Stack:** React 19, TypeScript, TanStack Router, TanStack Query, Tailwind 4 over `tokens.css` / `kit.css`.

**Spec:** `docs/superpowers/specs/2026-11-18-ui-redesign-design.md` (section 3; section 4 calls 3, 6, 8, 9, 11, 12, 13; sections 5, 7.1, 8, 9). Task map: `docs/redesign/ui-2026-11/task-map.md` (3.1, 3.2, 5.2–5.6). Mockup: `docs/redesign/ui-2026-11/mockups/staff-qc.html` (open it in a browser; its role, width and theme switches draw every state). House rules: `web/CLAUDE.md`. Consumes `plans/ui-redesign-3-shell.md` ("The menu rule", "Addresses", `HOSTS` in `src/app/parts.ts`, `movedTo` in `src/app/moved.ts`).

**Order:** after step 3 is merged. All paths below are under `web/` and all commands run from `web/`, unless they start with `docs/`, `plans/` or `.superpowers/`.

## Global Constraints

- **The mockup is superseded in three places (owner, 18 Nov).** QC is one score from 1 to 5 with its word, never three; the QC rates and passes in one move or sends back with a reason, and there is no separate "Save rating". Charges have no approval step. Everyone on the order sees charge amounts; the client fee stays behind `can('pricing')`.
- **No new tests, and no test runs.** The final phase rewrites the tests. Per task: `npm run lint && npm run typecheck && npm run build`, then `npm run preview &` on the fresh build and `npm run look:guard`, which must print `18 of 18 unchanged`. Never `--save`. A `journeys` or `flows-*` script that walks a control or address this plan renames is edited in the same commit and not run.
- **Shared components only.** A screen composes `src/shared/ui` and styles nothing beyond a utility on a token. No raw `<button>`, `<a>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<label>`. No new `tf-*` class in a feature file; a missing piece is a prop on a wrapper or a kit rule carrying the guard `G`, never a one-off.
- **No new rule and no backend change.** Every refusal, limit and check is the one the write makes today. A figure the app does not hold today is left out, not invented (the mockup's "at your pace that is about 3:40 AM", the advance "1 to 3 payslips", the claim's "paid on" and receipt tick).
- **Both data paths.** A `Server*` component never reads a seed store or `src/data`; an unread slice says "could not be read" and disables its controls; a write while connected never falls through to the seed store.
- **Smallest correct code.** Reuse today's forms, writes and helpers; no abstraction a later step might want; no new dependency.
- **Files:** component under 400 lines, `.ts` under 300. Layers as `web/CLAUDE.md` section 7: a feature never imports another feature. No comments in code.
- **One fact per cell.** A table row is 44 px, or at most 56 with one sub-line: no pill over a sub-line, no wrapping primary line. Every target is 44 px on a coarse pointer or under 640 px.
- **No hand padding in an unpadded card.** Content inside a `Card` is in `CardBody` or the card is `padded`; no `p-4` / `px-4` on a child.
- **Times carry their zone**, refusals are inline, a toast only says what happened, a disabled control says why.
- `src/features/production/commitment/` is never edited.
- **Models:** Fable implements Tasks 2 to 11, Opus Tasks 1 and 12; the reviewer is the other model and reviews in a browser.
- Commits: one short imperative line, no body, no AI tag. Stage named paths only. Do not push.

## Browser review (every task)

The reviewer opens the built app and the mockup side by side and walks the task's list at 1440 and at 420 px with touch emulation, in `day` and `night`, once with Large text and Compact together, as each role the task names (seed: the demo identity's Staff, QC, Lead and Company admin). The server twin is walked against the backend when one runs (`web/CLAUDE.md`, "Running"); when none can be started the reviewer reads the `Server*` file against its seed twin and writes "server path read, not run" in the ledger. Zero console errors; no sideways scroll at 420.

## Review Focus

1. **A slow server and a second press.** Finish is pressed, the write takes three seconds, the person presses again: the next order is not finished. `NowCard` is keyed by order id and its Finish is `busy` while the write is pending. Checked in Task 2's review with the network throttled; the final phase adds a journey.
2. **A person with nothing.** An empty queue, no department, an account with no staff record (`noRecord`), no salary on record, no published payslip, a county with no link: each screen says so in a sentence with the way out, and no control is disabled without its reason. Checked in Tasks 2, 8, 9, 10, 11.
3. **A refused or unread request.** A leave over the balance, an overtime claim before check-out, a swap with nobody to swap with, an advance over the limit, a server slice that failed to load: the form stays open with the write's own sentence, nothing is sent, and My requests is unchanged. Checked in Tasks 9 and 10.
4. **Odd data at 420 px with Large text.** An order with no address, nobody on it, a 60-character address, a daily target of 0, a county with five link types: no sideways scroll, no `NaN`, no row over 56 px. Checked in Tasks 2, 4, 8.
5. **An old link.** `/leave?apply=leave`, `/mypay`, `/loans/new`, `/linkcheck`, `/myperf`, `/intake`, `/counties?f=bad`, `/attend` as staff: each lands on the rebuilt screen with the right thing open. Checked in the task that changes each target (3, 5, 8, 9, 11).

## File map

| Path | Change |
| --- | --- |
| `src/domain/orders/stepView.ts`, `src/shared/hooks/{useOrderStep,useStepRun}.ts` | new homes for the next-step reader (T1) |
| `src/features/production/my-work/` | rebuilt (T2); `doing/` holds How I’m doing (T3) |
| `src/features/production/my-performance/` | moved into `my-work/doing/` (T3) |
| `src/features/production/orders/` | list, board, peek (T4); `inbox/` (T5); `detail/` (T6); New order (T7) |
| `src/features/production/intake/` | moved into `orders/inbox/` (T5) |
| `src/features/reference/counties/` | rebuilt, takes over link health (T8) |
| `src/features/reference/link-monitor/` | deleted (T8) |
| `src/shared/editors/requests/` | the request forms two features open (T9, T10) |
| `src/shared/ui/MonthCalendar.tsx` | moved from `hrms/leave` (T9) |
| `src/features/hrms/my-time/` | new: My time on both paths (T9, T10) |
| `src/features/hrms/my-pay/` | new: My pay on both paths (T11) |
| `src/features/hrms/attendance/{MyAttendance,MyWeek}.tsx`, `hrms/payslips/{MyPayslipsPage,MyClaims,LoanCard}.tsx`, `hrms/payslips/server/ServerMyPayslips.tsx`, `hrms/loans/NewLoanPage.tsx` | replaced and deleted (T9, T11) |
| `src/app/{parts,moved,router}.ts(x)` | hosts replaced, redirects repointed, in the task that rebuilds each screen |
| `eslint.config.js` | `FEATURES`: add `hrms/my-time`, `hrms/my-pay`; drop `production/my-performance`, `production/intake`, `reference/link-monitor` |
| `scripts/{journeys,flows-hr,flows-orders,pricing}.mjs` | renamed controls and addresses, in the task that renames them |
| `web/CLAUDE.md`, `docs/STATUS.md` | T12 |

---

### Task 1: One next-step reader for the order page and My work

Mechanical move; the order page must behave exactly as before.

**Files:**
- Create: `src/domain/orders/stepView.ts`, `src/shared/hooks/useOrderStep.ts`
- Move: `src/features/production/orders/detail/useStepRun.ts` → `src/shared/hooks/useStepRun.ts`
- Modify: `src/features/production/orders/detail/{orderView.ts,useOrderView.ts,WorkPanel.tsx,OrderDetailPage.tsx}`

**Interfaces:**
- Produces, in `stepView.ts` (moved unchanged from `detail/orderView.ts`): `stageKeyOf`, `stageNameOf`, `checkedBy`, `hereOf`, `SeedShape`, `seedServer`, `seedStep`, `seedCaps`, `seedRated`, `serverRated`, `WAIT_CODES`.
- Produces, in `useOrderStep.ts`:
  ```ts
  export interface OrderStep {
    o: EditedOrder
    srv: ServerOrder
    step: NextStep
    next: { title: string; who: string | null } | null
    myId: string | null
    name: (id: string) => string
    title: (stageKey: string) => string
    waitName: (code: string) => string
  }
  export function useOrderStep(base: Order): OrderStep
  ```
- Produces, in `useStepRun.ts`, unchanged: `useStepRun(o: EditedOrder, stage: string | null): { run(key: StepKey, i?: StepInput): Promise<string | null>; busy: boolean; waitName }`, `StepKey`, `StepInput`.

- [ ] **Step 1: Move the pure helpers.** Cut the ten names above and the two constants they read out of `detail/orderView.ts` into `src/domain/orders/stepView.ts`; `orderView.ts` imports what `railSteps` and `moveChoices` still need.
- [ ] **Step 2: Cut `useOrderStep` out of `useOrderView`.** It is the part of `useOrderView` from its first line down to `const step = …` plus the value it returns today as `next`. `useOrderView` calls `useOrderStep(base)` and spreads the result; nothing it returns changes name or shape.
- [ ] **Step 3: Move `useStepRun.ts`** with `git mv`; fix its three imports and the import in `WorkPanel.tsx`.
- [ ] **Step 4: Gates.** `npm run lint && npm run typecheck && npm run build`, then `npm run look:guard` → `18 of 18 unchanged`.
- [ ] **Step 5: Browser review.** As Staff, QC and Lead on `/orders/$orderId` (seed), and on a server order when a backend runs: Start, Pause, Finish, Rate and pass, Send back, Move to waiting and Resume each do what they did on the commit before.
- [ ] **Step 6: Commit** `Share the next-step reader between the order page and My work`.

---

### Task 2: My work, on both paths

**Files:**
- Create: `src/features/production/my-work/{NowCard,NextUp,TargetCard,ForYou}.tsx`, `src/features/production/my-work/myWork.ts`
- Modify: `src/features/production/my-work/{MyWorkPage,ServerMyWork,MyWaiting}.tsx`
- Delete: `src/features/production/my-work/{MyHero,MyQueue,FinishedToday,MyWorkDetails,YourUpdatesCard,WhereYouFitCard,WorkingNow}.tsx`, and `queueRows` from `myDay.ts`
- Leave in place, unreferenced, for Tasks 3, 9 and 10 to move: `YourQualityCard.tsx`, `MonthLeave.tsx`, `ServerMyMonth.tsx`, `ServerLeaveLeft.tsx`, `forms/{SwapForm,OvertimeForm}.tsx` and their schemas

**Interfaces:**
- Consumes: `useOrderStep`, `useStepRun` (Task 1); `WorkingCard`, `WorkButton` (`display="timer"`, render prop), `Meter`, `Kpi`, `List`, `ListItem`, `WorkDesk`, `Empty good`.
- Produces:
  ```ts
  export function NowCard({ order, started }: { order: Order; started: boolean }): ReactNode
  export function NextUp({ rows, more, checking }: { rows: readonly NextRow[]; more: number; checking: boolean }): ReactNode
  export function TargetCard({ done, target, checking }: { done: number; target: number | null; checking: boolean }): ReactNode
  export function ForYou({ rows, onPost, dept }: { rows: readonly ForYouRow[]; onPost: () => void; dept: string }): ReactNode
  ```
  and in `myWork.ts`: `NextRow { id: string; address: string; meta: string; due: Date; sentBack?: string }`, `ForYouRow { id: string; title: string; detail: string; to?: { label: string; go: () => void } }`, `nowAndNext<T>(queue: readonly T[], working: (x: T) => boolean): { now: T | undefined; started: boolean; rest: T[] }`, `targetLine(done: number, target: number | null): string`.

**Layout (mockup `drawWork`):** `PageHead` title "My work", sub "Next: {id} is due in {time left}." or "Nothing else is waiting for you today.", and no button in the head. Then two columns at 1080 px and up: main holds `NowCard`, `NextUp`, `MyWaiting`; the side holds `TargetCard`, `ForYou` and, for a person who checks a department, `WorkDesk` under the head "People you check" with a link "Open Team" to `/team`.

- [ ] **Step 1: `myWork.ts`.** `nowAndNext` puts the order being worked first (server: the item whose stage has `workingSince`; seed: the first of `inArrivalOrder(useQueue(me))` that is not finished) and the rest in due order. `targetLine`: target `null` → "No daily target is set."; `done >= target` → "Target reached. Anything more today is extra."; otherwise "{n} more to reach today’s target." The figure is spec call 8: seed `useDayLoad(me)` (`done`, `me.cap`), server `useServerMyWork().data` (`target`, the finished count from `summarise`).
- [ ] **Step 2: `NowCard`.** A `WorkingCard` with label "Working now" (started), "Checking now" (started, a QC stage, `checkedBy(step.stage)`) or "Up next"; `stage` the `Status` pill; body the address (or "No address on file"), then number · county · client · product; `due` = "Due to the client" with the time left, the ET time and the IST time. Actions, in the card's guarded row and nowhere else:
  - the step's primary action when its key is `start`, `finish`, `move-on` or `mark-sent`: a `Btn` labelled `action.label`, `busy` from `useStepRun`, `disabled` with `why` from `action.why`, calling `run(action.key)`; a refusal shows in a `Fault` under the row;
  - when the step holds `rate-pass`: a `Btn` "Open and rate" that opens the order (the score is given on the order page);
  - a server order with a `pause` action: `WorkButton display="timer"` for the timer and Pause;
  - always "Open the order", `variant="outline"`.
  The page renders `<NowCard key={order.id} … />`. With no current order the card is `Empty good` titled "Your queue is clear" with "New orders show up here on their own."
- [ ] **Step 3: `NextUp`, `TargetCard`, `ForYou`, `MyWaiting`.** `NextUp` is a `Card` headed "Next up" ("To check next" for a QC stage) with "in due order" and a link "All my orders" to `/orders`: a bare `List` of at most four `ListItem`s (address, meta, time left and ET time on the right, "Sent back by QC" as a `Chip` when the server order has `srv.sentBack`), then "And {n} more, due later." `TargetCard` is one `Kpi` ("Finished today" or "Checked today", `{done}` "of {target}"), a `Meter value={done} max={target}` when the target is above 0, and `targetLine`. `ForYou` is a `Card` headed "For you" with a bare `List` of rows and a footer `Btn variant="outline"` "Post an update to {dept}" opening today's `UpdateForm`. Its rows, each only when true: the next order is due within 3 hours ("Take it next to stay on time."); the clock ("Not checked in yet" or "{h} worked today", link "My time" to `/me/time`; seed from `useTimeclock().markOf(me.id)`, server from `useAttendanceBook().today`); the two newest department updates (`fromYourDepartment`, seed only); unread chats ("{n} unread messages", opening today's `NeedsYou` dialog, seed only). `MyWaiting` keeps its write and becomes a `Card` headed "Waiting on someone" with "clock stopped" and a bare `List`; the action stays "It is in: resume {stage}" or "Open".
- [ ] **Step 4: The two pages.** `MyWorkPage` (seed) and `ServerMyWork` compose the layout above from their own reads. Seed keeps the "You are not in a department" banner (its button goes to `/people`) and the leave-today sentence as a `Banner`. Server keeps the `noRecord` banner and the `Fault` for an unread queue, and drops `PunchStrip`, `ServerMyMonth` and `ServerLeaveLeft` from this page. The punch, Claim overtime, Swap a shift, the three head figures and their dialogs, the quality card, the month, leave and where-you-fit cards and the team birthdays leave this page; `YourWish` (your own birthday) stays.
- [ ] **Step 5: Scripts.** In `scripts/{journeys,flows-orders,flows-hr}.mjs`, replace each step that finds "Your queue", "Check in", "Claim overtime", "Swap a shift" or "Needs you" on `/mywork` with the control that now does it (the queue is "Next up"; the punch and the two requests are on `/me/time`, rebuilt in Task 9, so point those steps at `/me/time` and its control names from Task 9).
- [ ] **Step 6: Gates.** As Task 1, Step 4.
- [ ] **Step 7: Browser review.** Staff, QC and Lead. Finish from the card moves the order and mounts the next one; with the network throttled to 3 s a second press does nothing (Review Focus 1). A QC stage offers "Open and rate", never Finish. Empty queue, no department, a target of 0 and `noRecord` each read as a sentence (2, 4). The card stacks by its own width at 420.
- [ ] **Step 8: Commit** `Rebuild My work around the order being worked`.

---

### Task 3: How I’m doing, as My work's second tab

**Files:**
- Move: `src/features/production/my-performance/*` → `src/features/production/my-work/doing/` (`MyPerformancePage.tsx` → `Doing.tsx`, `ServerPerformance.tsx` → `ServerDoing.tsx`); `my-work/YourQualityCard.tsx` is deleted
- Modify: `src/features/production/my-work/MyWorkPage.tsx`, `src/app/parts.ts`, `src/app/router.tsx`, `eslint.config.js`

**Interfaces:**
- Consumes: `whoOf(me).queue` (`src/domain/auth/menu.ts`), `Tabs`, `TabPanel`, `Kpis`, `Kpi`, `BarList`, `ColumnChart`, `List`.
- Produces: `export function Doing(): ReactNode`, `export function ServerDoing(): ReactNode` (no `PageHead` of their own); route `/mywork` with search key `part` (`'doing'` or absent).

- [ ] **Step 1: Replace the host.** Delete `'/mywork'` from `HOSTS` and `HostPath`; `/mywork` becomes a plain screen on `MyWorkPage` that keeps `part` in `validateSearch`. Wherever step 3's palette lists a host's parts (`grep -n "partsFor(" src/app`), add "How I’m doing" as a page at `/mywork?part=doing`, shown when `who.queue`. `/myperf` already redirects there.
- [ ] **Step 2: Tabs in the head.** `MyWorkPage` passes `tabs={<Tabs id="mywork" tabs={['Today', 'How I’m doing']} … />}` to `PageHead` when `whoOf(me).queue`, and renders Task 2's body or `Doing` / `ServerDoing` in a `TabPanel`. Changing tab navigates with `replace`.
- [ ] **Step 3: Re-compose, facts unchanged.** Every figure is one today's page already computes; only its container changes. One `Kpis` strip of four: seed "Your score", "Checked", "No issues", "On time" (today's Today and Repeats figures move into the cards below as their first line); server "Your score", "Work checked", "Defects", "Time on orders". "Your scores from QC" is one `BarList` with a row per word of the scale and the number of checks that got it (one score, never three criteria). "Orders finished this week" is a `ColumnChart` from `weekly.ts` with the daily target as its sub-line. `HabitCards`, `DepartmentFaults`, `OneOffs`, `TimingCard` and the server's "Your latest checks" stay as `Card`s with a bare `List`. The "Ratings are not shown to the person rated" notice and the `showScores` rule stay as they are. `ServerDoing`'s loading line moves from a `p-4` div into `CardBody`.
- [ ] **Step 4: Gates.** As Task 1, Step 4.
- [ ] **Step 5: Browser review.** Staff and QC, seed and server: `/myperf` lands on the tab (Review Focus 5); back and forward move between the tabs; a person with no department sees no tabs; with scores hidden the notice shows and no score leaks into a chart name.
- [ ] **Step 6: Commit** `Make How I’m doing a tab of My work`.

---

### Task 4: Orders: the list, the board and the peek

**Files:**
- Modify: `src/features/production/orders/{OrdersPage,OrdersBoard,OrderPeek}.tsx`, `src/features/production/orders/orderRows.ts`, `src/styles/kit.css`

**Interfaces:**
- Produces, in `orderRows.ts`: `yourPart(o: Order, viewerId: string, name: (id: string) => string, stageName: (k: string) => string): { mine: boolean; line: string }` — `mine` when `ownerOf(o) === viewerId` and the order is open; `line` is "Stopped by you" (mine and waiting), the `withOf` state (mine), "Sent to the client" (done) or "With {who} at {stage}".
- `OrderPeek` gains `part?: { mine: boolean; line: string }`.

- [ ] **Step 1: The columns.** For a person without `all` the fourth column is "Your part": primary text "At my stage" or "View only", sub-line `yourPart().line`, no pill. With `all` it stays "With". The Stage cell is the `Status` pill alone: its sub-line (`stageLine`) leaves the list and stays in the peek and on the order page. Property is one line that ends in an ellipsis over the county sub-line. The Order cell keeps number over client · product. Result: every row is 44 or 55 px (56 at most), measured at 1440 and with Compact.
- [ ] **Step 2: Touch reach.** With `useMediaQuery('(pointer: coarse), (max-width: 639px)')` true, the Copy and Quick look tools are not rendered in the row, and a tap on a row or a phone card opens the peek (`setView({ peek: id })`) instead of the order. On a fine pointer nothing changes: the row opens the order and the tools show on hover and focus. The peek's `eyebrow` row gains a `CopyButton` for the order number, so copy is one tap away on touch.
- [ ] **Step 3: The peek.** For a person without `all`, `OrderPeek` shows `part` first: a `Chip` "At my stage" or "View only" and, when not theirs, the sentence "You can read this order. {line}." Its actions stay "Open the order" (primary) and "Assign stages".
- [ ] **Step 4: The board.** Each card shows, for a person without `all`, the same `Chip`; `Late · …` when late; the holder's name or "Nobody yet" beside the due line. The card's open link is 44 px tall on a coarse pointer and under 640 px: remove the caller utilities that pin it to 24 px (`grep -rn "min-h-6" src/shared/ui src/features/production/orders`) and add `.tf-board__card .tf-btn--link` to the kit's touch block, with `G`.
- [ ] **Step 5: The head.** Sub by role: with `all`, "{n} open · {n} late · times in ET"; a QC, "Orders you check, and the ones on their way to you."; otherwise "The orders you are on. You can work the ones at your stage and read the rest." Empty text for a person without `all`: "Nothing here right now. Orders show up here on their own when they reach you."
- [ ] **Step 6: Scripts.** `scripts/journeys.mjs` and `scripts/flows-orders.mjs`: the phone walks that tap an order row now land on the peek and press "Open the order"; any step that reads the Stage cell's sub-line reads the peek.
- [ ] **Step 7: Gates.** As Task 1, Step 4.
- [ ] **Step 8: Browser review.** Staff, QC, Lead, Admin. Row heights measured (≤ 56) at 1440, Compact and 420 touch; an order with no address and one with nobody on it (Review Focus 4); every view of each role has rows or its empty sentence; Staff sees no `$`; drag on the board still moves a card and a waiting move still asks its reason.
- [ ] **Step 9: Commit** `Give Orders a Your part column and rows of one fact`.

---

### Task 5: Orders › Inbox

**Files:**
- Move: `src/features/production/intake/*` → `src/features/production/orders/inbox/` (`IntakePage.tsx` → `InboxPage.tsx`, `ServerIntake.tsx` → `ServerInbox.tsx`)
- Create: `src/features/production/orders/OrdersHead.tsx`
- Modify: `src/features/production/orders/OrdersPage.tsx`, `src/app/router.tsx`, `eslint.config.js`

**Interfaces:**
- Produces:
  ```ts
  export function OrdersHead({ views, active, onPick, sub, inbox, actions, more }: {
    views: readonly { key: string; label: string; count?: number; urgent?: true; tone?: 'waiting' }[]
    active: string
    onPick: (key: string) => void
    sub: ReactNode
    inbox: number | null
    actions?: ReactNode
    more?: RowAction[]
  }): ReactNode
  ```
  It draws the `PageHead` titled "Orders" with `QuickViews`, and puts an "Inbox" view with its count second when `inbox` is not `null`.

- [ ] **Step 1: One head.** `OrdersPage` renders `OrdersHead`; picking "Inbox" navigates to `/orders/inbox`, and "Inbox" leaves the ⋯ menu. `InboxPage` renders the same head with `active="inbox"`; picking any other view navigates to `/orders` with that `pill`. `inbox` is `null` without `all`; on seed it is the number of emails `useMailHandled()` has not handled, on the server `useWaitingCount()` when `useIntakeCaps().view`, else `null`.
- [ ] **Step 2: The inbox list.** Seed and server each keep every action and gate they have today (`RequireCap cap="all"`, `ServerScreen needs={['intake.view']}`) and draw their rows in a `DataTable fill mobile="cards"`: Order (address, "Email from {client} · {county}"), Client, Stage (a `Chip` "To take in", or "Looks like {order}" when it matches an open order), Received (with its zone), Product. A row opens what it opens today.
- [ ] **Step 3: Gates.** As Task 1, Step 4.
- [ ] **Step 4: Browser review.** Lead and Admin: the count on the view matches the rows; `/intake` lands here (Review Focus 5); from an email, New order opens filled and the email leaves the inbox after Create. Staff and QC have no Inbox view and `/orders/inbox` refuses with its sentence.
- [ ] **Step 5: Commit** `Make the order inbox a view of Orders`.

---

### Task 6: The order page

Behaviour is `plans/orders-redesign` as built; this task changes composition only.

**Files:**
- Modify: `src/features/production/orders/detail/{OrderDetailPage,OrderActivity,ServerOrderEdit,StepForms}.tsx`, `src/shared/ui/DetailList.tsx`

**Interfaces:**
- Consumes: `ActivityFeed`, `Composer`, `FeedEntry` (`src/shared/ui/ActivityFeed.tsx`).

- [ ] **Step 1: The head and the order of the page.** `PageHead` title is the address (the order number when there is none), `copy="address"`; the sub is the `Status` pill, the number with its `CopyButton`, then county · client · product. The ⋯ menu gains "Add a charge" and "Open {county} links" (focuses the County links card) above today's Reopen and Cancel. Below the head: `WorkPanel` (or `PassedPanel`) first, then the Stages `Track` card, then the two columns as today.
- [ ] **Step 2: Activity.** `OrderActivity` keeps its filter `Seg` and its `EMPTY` sentences and replaces the hand-made input with `Composer` (`label="Add a note"`, `send="Add note"`, `onSend` returning the refusal or `null`) and `Timeline` with `ActivityFeed` (`who: null` for a system line; `kind` from the feed entry; Remove stays the entry's `action`). When `postOff` is set the sentence shows in place of the composer. Delete `Timeline` and `TimelineEntry` from `DetailList.tsx` once `grep -rn "Timeline" src` finds no other caller.
- [ ] **Step 3: Padding.** `ServerOrderEdit.tsx`'s `p-4` wrapper becomes `CardBody`; the bordered `p-4` box in `StepForms.tsx` becomes `Card outline padded`.
- [ ] **Step 4: Confirm what must not change.** One score input (`ScoreInput`, a single `Seg` with the scale word as caption); "Rate and pass" and "Send back" (with its reason) are the QC's two moves; no "Save rating"; Charges lists amounts for every role with the sentence "Everyone on the order sees charges. Nobody has to approve them." and the fee and total billed only with `pricing`; Report opens `/commitment`.
- [ ] **Step 5: Scripts.** `scripts/journeys.mjs` and `scripts/flows-orders.mjs`: a step that finds the page by a heading of the order number finds the address heading, and a step that types in "Add a note for everyone on this order" uses the composer's label.
- [ ] **Step 6: Gates.** As Task 1, Step 4.
- [ ] **Step 7: Browser review.** Staff, QC, Lead, Admin, seed and server: every move of Task 1's review; a blank note answers "Write a note first."; Staff sees charge amounts and no fee; the phone action bar still covers nothing; `n`, `f`, `r` still work on a seed order.
- [ ] **Step 8: Commit** `Compose the order page from the feed, the composer and padded cards`.

---

### Task 7: New order

**Files:**
- Modify: `src/features/production/orders/{NewOrderPage,NewOrderForm,NewOrderAside}.tsx`

- [ ] **Step 1: The head.** `PageHead` with `parent={{ to: '/orders', label: 'Orders', search: lastOrdersView() }}`, title "New order", sub "Fill what the client sent. The due time and who gets it are worked out as you type.", and one action, Cancel (`variant="outline"`, back to Orders). Create order stays where it submits the form today (the aside at 1080 px and up, the `ActionBar` below).
- [ ] **Step 2: From an email.** When `mail` is in the search, a `Banner tone="info"` titled "Filled from {client}’s email, received {time} ET" says "Check the fields against the email before you create the order." with one action, "Start empty instead", which resets the form to `startingDraft(undefined, …)` and drops `mail` from the address.
- [ ] **Step 3: The sections.** Three `Card padded` with `CardHead` titles "Property", "Order" and "Parties and instructions" (the `Label` eyebrows go). Optional fields read "Parcel ID", "Their file number", "Effective date", "Seller" and "Instructions to the searcher" with the `Field`'s optional mark, not "(optional)" in the label; Effective date's hint is "Leave empty to search through today." Turnaround is `Radio card` options, one per tier, each with a detail line from `tierHours()` for the chosen client ("The client’s promised hours", "Half the promised hours", "A quarter, never under 4 hours", with the hours). The aside keeps every block it has and uses `CardHead` titles in place of `AsideLabel`.
- [ ] **Step 4: Gates.** As Task 1, Step 4.
- [ ] **Step 5: Browser review.** Admin on seed and server: Create with only the required fields; each refusal the server branch makes today still shows in the form alert; the duplicate banner; opened from an inbox email and "Start empty instead"; the price block shows only with `pricing`; at 420 the bar sits above the bottom nav and no field hides under it.
- [ ] **Step 6: Commit** `Lay New order out in three titled sections`.

---

### Task 8: Counties, with link health

**Files:**
- Create: `src/features/reference/counties/{CountyPeek,CheckSchedule}.tsx`, `src/features/reference/counties/counties.ts`
- Modify: `src/features/reference/counties/CountiesPage.tsx`, `src/app/{parts,moved,router}.ts(x)`, `eslint.config.js`
- Delete: `src/features/reference/link-monitor/LinkMonitorPage.tsx`

**Interfaces:**
- Produces, in `counties.ts`: `type CountyView = 'all' | 'mine' | 'bad' | 'gap'`; `viewsOf(counties, openByCounty: ReadonlyMap<string, number>, lead: boolean): { key: CountyView; label: string; count: number }[]` ("All counties", "On my orders" for a person without `all`, "Broken links", "Missing links"); `openByCounty(orders: readonly Order[]): Map<string, number>` keyed by `countyKey`; `checkLine(every: string, last: string, broken: number, missing: number): string`.
- `CountyPeek({ county, orders, onClose }: { county: County | undefined; orders: readonly Order[]; onClose: () => void })`.
- Route `/counties` with search keys `f` (`CountyView`; any other value is "all") and `c` (the peeked county, `{st}-{n}`).

- [ ] **Step 1: One page.** Delete `'/counties'` from `HOSTS` and `HostPath`; the route is a plain screen. `movedTo('/linkcheck')` becomes `/counties?f=bad`. `PageHead` title "Counties"; sub `checkLine(…)`: "Every link is checked every {every}. Last check {age}: {n} broken, {n} missing." (the facts `linkStats()`, `lastCheckAge()` and the check's `every` give today); primary action "Check links now" for a person `linkCheckRefusal(me)` does not refuse, calling `useCoverageWrites().runCheck()`, disabled on seed with today's `DEMO_CHECK` reason; ⋯ holds Add county, Link types, Import CSV, Export and "Check schedule" for the people who have each today.
- [ ] **Step 2: The table.** `DataTable fill mobile="cards" paged={false}` with `pills` from `viewsOf`, `search` "Search counties" and a State facet. Columns: County (state as its sub-line), one per link type (the text "Working", or the `LinkPill` when it is not), "Index good through", and "Open orders" ("My open orders" without `all`; `ordersFor(me, orders)` counted by `openByCounty`). A row opens the peek. On the server the table shows what the coverage store holds and nothing from the seed.
- [ ] **Step 3: The peek.** `Peek` titled "{County}, {state}" with sub "Index good through {date} · checked {age}". A row per link type: name, state (`LinkPill` when not working), the address as a `WebLink` "Open", and the problem with how long it has been so. A person who may edit the county gets "Replace the link" or "Add a link" on a row, opening today's `FixLink`, and "Edit county" among the peek's actions, opening `CountyForm`. Below: "Your open orders here" ("Open orders here" with `all`), up to four, each opening its order.
- [ ] **Step 4: The schedule.** The "How the check runs" section of `LinkMonitorPage` (its fields, writes and refusals unchanged) moves into `CheckSchedule.tsx`, opened as a dialog from the ⋯ menu. `Settings › Reference` takes it over in step 6.
- [ ] **Step 5: Scripts.** `scripts/journeys.mjs`, `scripts/flows-setup.mjs`, `scripts/pricing.mjs`: a step that opens "Link monitor" or presses "Run the check now" uses `/counties` and "Check links now"; a step that fixes a link opens the county's peek first.
- [ ] **Step 6: Gates.** As Task 1, Step 4.
- [ ] **Step 7: Browser review.** Staff, Lead, Admin, seed and server: `/linkcheck` and `/counties?f=bad` land on Broken links (Review Focus 5); a county with no link at all and one with five link types at 420 (2, 4); Staff has no edit control anywhere; a refused check shows its sentence inline.
- [ ] **Step 8: Commit** `Fold link health into Counties`.

---

### Task 9: My time, on the seed path

**Files:**
- Create: `src/features/hrms/my-time/{MyTimePage,AskFor,MyRequests,MonthCard,TimeSide}.tsx`, `src/features/hrms/my-time/{myTime,myRequests,askText}.ts`
- Create: `src/shared/editors/requests/LoanAskForm.tsx`
- Move: `hrms/leave/forms/{LeaveForm.tsx,leaveSchema.ts}`, `hrms/leave/{LeaveSummary.tsx,noteTone.ts,leaveText.ts}` → `src/shared/editors/requests/`; `hrms/leave/MonthCalendar.tsx` → `src/shared/ui/MonthCalendar.tsx`; `hrms/attendance/forms/{CorrectionForm.tsx,correctionSchema.ts}`, `production/my-work/forms/{SwapForm.tsx,swapSchema.ts,OvertimeForm.tsx,overtimeSchema.ts}`, `hrms/attendance/MyWeek.tsx`, `production/my-work/MonthLeave.tsx` → `src/features/hrms/my-time/` (forms under `forms/`)
- Delete: `src/features/hrms/attendance/MyAttendance.tsx`
- Modify: `src/features/hrms/loans/NewLoanPage.tsx`, `src/features/hrms/loans/server/LoanTerms.tsx`, `src/features/hrms/leave/{LeavePage,LeaveCalendarPage,LeaveRow}.tsx` and `server/ServerCalendar.tsx` (imports only), `src/app/{parts,moved}.ts`, `eslint.config.js`

**Interfaces:**
- Produces:
  ```ts
  export type AskKind = 'leave' | 'fix' | 'ot' | 'swap' | 'adv'
  export function useAskFor(): (kind?: AskKind, day?: Date) => void
  export interface MyRequest { id: string; kind: string; fact: string; status: RequestStatus; at: number; withdraw?: () => void }
  export function seedRequests(input: { me: Person; leave: readonly Leave[]; types: readonly LeaveType[]; corrections: readonly Regularisation[]; swaps: readonly Swap[]; overtime: readonly Overtime[]; loans: readonly LoanRecord[]; decider: string | null }): Omit<MyRequest, 'withdraw'>[]
  export function LoanAskForm({ kind, cancelLabel, onDone, onCancel }: { kind?: 'loan' | 'advance'; cancelLabel?: string; onDone: (loanId: string) => void; onCancel: () => void }): ReactNode
  ```
  `LeaveForm` gains `cancelLabel?: string` (default "Cancel"). `MyRequests({ rows }: { rows: readonly MyRequest[] })`.
- Host `/me/time`: parts `mine` "My time" (always), `leave` "Team leave" and `calendar` "Leave calendar" (both only with `leave.view` or `leave.approve`), so a person who decides nothing sees one page with no switch (Ledger 1).

- [ ] **Step 1: Move the forms** with `git mv` and fix imports; `LeavePage` and the calendar pages import from the new homes. Add `hrms/my-time` to `FEATURES`.
- [ ] **Step 2: `LoanAskForm`.** Lift the form of `NewLoanPage` (seed: `loanSchema`, `policyCheck`, `requestLoan`) and of `ServerNewLoan` (server: `termsProblem`, `useLoanPreview`, `useLoanWrites().request`, `loanRefusal`) into one file that picks its branch by `useLoansBook().server`. It keeps today's fields (amount, monthly instalment, what it is for), its limits and its refusals; `kind` given fixes the type and hides the Type select. Until Task 11 both pages render it under their `PageHead` and navigate to the loan in `onDone`.
- [ ] **Step 3: The page (mockup `drawTime`).** `PageHead` title "My time", sub "{shift name}, {from}–{to} IST" and, when `managerOf(me)` answers, "· {name} decides your requests"; the one action is "Ask for…". Two columns at 1080 px and up.
  - **Punch:** `PunchClock` with status "Not checked in", "Checked in", "On a break", "Checked out" or the leave-today sentence; shift "Today, {date}"; figure `hm(worked)` with unit "worked today"; facts In, Breaks, Out and Late; `zone="IST"`. Actions call `useTimeclock()` exactly as My work's hero did: Check in (disabled with its reason on approved leave); Start break and Check out; End break. After check-out there is no action.
  - **My requests:** `seedRequests` newest first, each a `RequestCard`. Status: "Waiting for {decider}" (or "Waiting"), "Approved", "Declined". Only a leave request that `cancelLeave` would accept carries an action, "Withdraw", with today's confirm from `LeavePage` and its toast. Empty: "Nothing asked for yet. Anything you ask for shows here with its decision."
  - **Month (`MonthCard`):** the month pills, the four figures and `monthNote` of `MyAttendance`, `MyWeek`, and the late marks table inside a `Card collapsible defaultOpen={false}` titled "Late marks · {n}", whose row action "Correct" calls `ask('fix', day)`.
  - **Side (`TimeSide`):** "Leave left this year", a bare `List` with a row per kind that has a quota (`useLeaveBalance`, `balanceLine`); and "{Month} in {department}", a `MonthCalendar` whose cells come from `monthCells()` in `myTime.ts`: the person's own leave and public holidays for everyone, and department colleagues who are off only with `leave.view`.
- [ ] **Step 4: Ask for… (`AskFor.tsx`).** `ask()` opens a dialog titled "What do you want to ask for?" with description "Step 1 of 2": a `List` of five `ListItem`s (Leave with the balances line, Punch correction, Overtime, Shift swap, Advance, with the mockup's one-line descriptions). An option the person cannot ask for now has no `onClick` and its description is the reason (overtime before check-out: "Claim overtime after you check out."; a swap with no colleague in the department: "Nobody else is in your department."; an advance `policyCheck` refuses: its sentence). Picking one opens the dialog again titled per kind ("When are you off?", "Which punch is wrong?", "Which extra time?", "Who takes which shift?", "How much, and over how long?") with description "Step 2 of 2 · {kind}" and today's form for that kind; its cancel button reads "Back" and returns to step 1. `ask(kind, day)` opens step 2 directly. The route's `apply` search key (`leave`, `fix`, `ot`, `swap`, `adv`) opens it on arrival and is then dropped.
- [ ] **Step 5: The result line.** `CorrectionForm`, `OvertimeForm` and `SwapForm` each show, above their buttons, "You are asking for" and one sentence from `askText.ts` built from the same values the write receives (`correctionText`, `overtimeText`, `swapText`); `LeaveForm` already shows `LeaveSummary` and its notes. The send button reads "Send to {decider}" when `managerOf(me)` answers, "Send" otherwise. On success the dialog closes and one toast says "Sent. It is at the top of My requests."
- [ ] **Step 6: Redirects and scripts.** `movedTo('/attend')` for a person without `attendance.view` becomes `/me/time`. `scripts/journeys.mjs` (`/leave?apply=leave` now expects the dialog "When are you off?") and `scripts/flows-hr.mjs` (leave, correction, swap and overtime are raised from "Ask for…" on `/me/time`; a lead still decides on `/me/time?part=leave` and `/time`).
- [ ] **Step 7: Gates.** As Task 1, Step 4.
- [ ] **Step 8: Browser review.** Staff, QC, Lead. Each of the five kinds sent and seen at the top of My requests; each refusal of Review Focus 3 keeps its form open; Withdraw on a waiting leave puts the balance back and no other kind shows Withdraw; Staff's calendar names no colleague; a Lead sees the switch to Team leave and can still approve; `/leave?apply=leave` and `/attend` (5); the punch card stacks by its own width at 420.
- [ ] **Step 9: Commit** `Build My time with one Ask for and one list of requests`.

---

### Task 10: My time, on the server path

**Files:**
- Create: `src/features/hrms/my-time/{ServerMyTime,ServerAskFor}.tsx`, `src/features/hrms/my-time/serverRequests.ts`, `src/shared/editors/requests/CompOffClaimForm.tsx`
- Move: `hrms/leave/server/ApplyForm.tsx` → `src/shared/editors/requests/ApplyForm.tsx`; `production/my-work/{ServerMyMonth,ServerLeaveLeft}.tsx` → `src/features/hrms/my-time/`
- Modify: `src/features/hrms/my-time/MyTimePage.tsx`, `src/features/hrms/leave/{ServerLeave.tsx,server/CompOffPanel.tsx,server/ServerCalendar.tsx}`, `src/shared/ui/clock/{PunchStrip,RequestForms}.tsx`, `src/domain/attendance/attendance.map.ts`, `src/domain/leave/leave.map.ts`

**Interfaces:**
- Consumes: `MyRequest`, `MyRequests`, `AskKind` (Task 9); `PunchCard`; `useAttendanceBook`, `useAttendanceWrites`, `useLeaveBook`, `useLeaveWrites`, `useLeaveCalendar`, `useLoansBook`.
- Produces: `serverRequests(input: { mineId: string | undefined; leave: readonly WireRequest[]; compOffs: readonly WireCompOff[]; corrections: readonly WireCorrection[]; overtime: readonly WireOvertime[]; swaps: readonly WireSwap[]; loans: readonly WireLoan[] }): (Omit<MyRequest, 'withdraw'> & { leave?: WireRequest })[]`; `swapsToAnswer(swaps: readonly WireSwap[], mineId: string | undefined): WireSwap[]` in `attendance.map.ts`; `calendarCells(…)` in `leave.map.ts` (the cell builder `ServerCalendar` has inline today, moved unchanged); `CompOffClaimForm({ onDone, onCancel })`.
- `MyTimePage`'s default export renders `ServerMyTime` when `useSession().account` is set, else the seed page.

- [ ] **Step 1: The page.** Same head and layout as the seed page.
  - **Banners first:** `noRecord` ("Your account has no staff record…", as `ServerLeave` words it); a slice in `unread` of either book ("Part of your time could not be read from the server", naming the slices); one `Banner` per swap in `swapsToAnswer` (the predicate the "yours to answer" list of `attendance/server/ApprovalsTab.tsx` uses today, moved into the map and imported back there) with "Decline" and "Agree" calling `answerSwap(id, false | true)`, `busy` while `useAttendanceWritesPending()`.
  - **Punch:** `<PunchCard />` with no `extra`. `PunchStrip` loses its four extra buttons the same way and is deleted if nothing else renders it.
  - **My requests:** `serverRequests`, the person's own rows only, statuses from each map's labels; a leave row with `can_cancel` carries "Withdraw", with the confirm and the write `RequestsPanel` uses today (`mayCancel`, `useLeaveWrites().cancel`); nothing else carries an action.
  - **Month:** `ServerMyMonth`. **Side:** balances from `leaveBook.balances` (`daysText`, `balanceDetail`) and a `MonthCalendar` from `useLeaveCalendar` through `calendarCells`.
- [ ] **Step 2: Ask for… on the server (`ServerAskFor.tsx`).** The same two steps and titles. Step 2 renders `ApplyForm` (leave), and from `src/shared/ui/clock/RequestForms.tsx` `CorrectionForm`, `OvertimeClaimForm` and `SwapAskForm`, and `LoanAskForm kind="advance"`. When `leaveBook.eligible` has a day, the Overtime step starts with a `Seg` "Take it as": "Overtime pay" (the claim form) or "Time off later" (`CompOffClaimForm`, the claim form of `CompOffPanel` lifted out with its write `useLeaveWrites().claim` and imported back there). An option is refused with the book's own sentence (`attendanceRefusal`, `leaveRefusal`, `loanRefusal`). The send button reads "Send": the server names no usual approver (spec call 3).
- [ ] **Step 3: Gates.** As Task 1, Step 4.
- [ ] **Step 4: Browser review.** A staff account and a lead account against the backend: punch in and out; each kind sent and listed; a refusal from the server stays in its form (Review Focus 3); a cover agrees to a swap; Withdraw on a leave the server lets go; with `/api/leave/*` blocked the page says what could not be read and offers no leave option; no request from another person is ever listed.
- [ ] **Step 5: Commit** `Give server accounts the same My time`.

---

### Task 11: My pay, on both paths

**Files:**
- Create: `src/features/hrms/my-pay/{MyPayPage,ServerMyPay,LatestPay,ComingNext,MyLoans}.tsx`, `src/features/hrms/my-pay/myPay.ts`
- Move: `hrms/payslips/forms/ClaimForm.tsx` → `src/features/hrms/my-pay/forms/ClaimForm.tsx`
- Delete: `src/features/hrms/payslips/{MyPayslipsPage,MyClaims,LoanCard}.tsx`, `src/features/hrms/payslips/server/ServerMyPayslips.tsx`, `src/features/hrms/loans/NewLoanPage.tsx`, `src/features/hrms/loans/server/LoanTerms.tsx`
- Modify: `src/app/{parts,moved,router}.ts(x)`, `eslint.config.js`

**Interfaces:**
- Consumes: `LoanAskForm` (Task 9); `usePayslipDownloads`, `savePayslip`; `Paper` is not used here (the payslip stays its own page).
- Produces, in `myPay.ts`: `comingNext(input: { month: string; overtimeMins: number; claims: readonly Claim[]; instalments: readonly { label: string; amount: number }[]; unpaidDays: number }): { id: string; title: string; detail: string; amount?: number; sign?: '+' | '−' }[]`.
- Host `/me/pay`: parts `mine` "My pay" (always) and `loans` "All loans" (seed `pricing`; server `loans.view` or `loans.approve`). Route `/me/pay` gains the search key `ask` (`loan` or `advance`).

- [ ] **Step 1: The seed page (mockup `drawPay`).** `PageHead` title "My pay", sub "Only you, Payroll and the admin see this page.", primary "File a claim" (today's `ClaimForm`, `fileClaim` and toast), ⋯ "Ask for a loan". With no salary on record the page is today's note and nothing else. Two columns at 1080 px and up.
  - **`LatestPay`:** the newest published month: net pay as the figure, "{month}", "Earned {gross}" and "Taken off {deductions}", "{n} unpaid day(s)" when there are any, and "Open the payslip" to `/payslips/$personId`.
  - **`ComingNext`:** "Coming on the {month} payslip" for `claimMonth()`, rows from `comingNext`: approved overtime (hours; an amount only if `payroll.ts` already computes one), waiting and approved claims with their amount, each loan instalment due that month (`scheduleFor`), and unpaid days so far (`attendanceOf`). A row with nothing to say is left out; with none, the card is left out.
  - **Payslips:** today's table, row opens the payslip, Download stays. Below it one line: "This year: {net} received, {deductions} deducted, of which {tax} tax." and the not-yet-published sentence.
  - **Claims:** a `RequestCard` per claim: what, status, "{amount} · {month} payslip"; no action (no write withdraws a claim).
  - **`MyLoans` (side):** per active or paused loan, the amount left as the figure, "of {amount} taken", `KeyValues` (Each payslip, Paid, Next due), "Every instalment" in a `Card collapsible` from `scheduleFor`, and a link to `/me/pay/loans/$loanId`. A requested loan or advance is a `RequestCard` "Waiting". With no advance open: "You can ask for up to {limit}." (the `policyCheck` limit) and "Ask for an advance".
- [ ] **Step 2: Asking.** "Ask for a loan" and "Ask for an advance" open `LoanAskForm` in a dialog (`kind` fixed for the advance); `onDone` closes it and toasts "Request sent". `?ask=loan|advance` opens it on arrival. `movedTo('/loans/new')` becomes `/me/pay?ask=loan`, and the `/loans/new` route renders `Moved`.
- [ ] **Step 3: `ServerMyPay`.** The same layout from `usePayrollBook().mine`, `useMyPayslip` and `useLoansBook()` (the account's own loans, as `ServerLoans` selects them), keeping today's unread and nothing-published states. It has no Claims card and no "File a claim" (the server holds no claims), and `ComingNext` lists loan instalments only. It reads no seed store: the `LoanCard` over `useLoans()` that today's server page renders goes.
- [ ] **Step 4: Scripts.** `scripts/flows-hr.mjs` and `scripts/pricing.mjs`: `/mypay` steps find "My pay" and "File a claim"; the loan request is raised from "Ask for a loan" on `/me/pay`.
- [ ] **Step 5: Gates.** As Task 1, Step 4.
- [ ] **Step 6: Browser review.** Staff and Admin on seed, a staff account on the server: no salary on record and nothing published (Review Focus 2); a claim filed and listed; an advance over the limit refused in the form (3); `/mypay` and `/loans/new` (5); an Admin keeps "All loans" and can still decide a request there; nobody sees another person's pay.
- [ ] **Step 7: Commit** `Build My pay from payslips, claims and loans`.

---

### Task 12: Write the rules down and sweep

**Files:**
- Modify: `web/CLAUDE.md`, `docs/STATUS.md`

- [ ] **Step 1: Sweep.** Run `npm run knip` to list what this plan orphaned and delete each file and export it names that Tasks 1 to 11 replaced (expected: the unreferenced my-work files Task 2 left, `PunchStrip` if unused, `Hero` and `BarRow` if no caller is left). Anything knip names that this plan did not orphan is noted in the ledger and left.
- [ ] **Step 2: `web/CLAUDE.md`.** Rewrite what this step made untrue: section 7's folder list (`hrms/my-time`, `hrms/my-pay`, `orders/inbox`, `my-work/doing`, `src/shared/editors/requests`); the WorkingCard paragraph (My work's `NowCard` is the caller, keyed by order id); "One fact per cell" (Stage is the pill alone, Your part, a tap opens the peek on a coarse pointer); the order page paragraph (`ActivityFeed` and `Composer`; `Timeline` is gone); the Reference paragraph (one Counties page, the check in its head); the hosts paragraph (which hosts are gone, and the transitional parts of `/me/time` and `/me/pay`); the Gates paragraph's journey sentence.
- [ ] **Step 3: `docs/STATUS.md`.** Step 4 done; step 5 next; the Ledger's open points below.
- [ ] **Step 4: Gates.** As Task 1, Step 4.
- [ ] **Step 5: Commit** `Record the staff and QC screens and their rules`.

---

## Ledger (rulings, spec section 11)

1. **Deciders keep their old screens until step 5.** Approvals is a placeholder, so `/me/time` keeps the parts "Team leave" and "Leave calendar", and `/me/pay` keeps "All loans", for the people who decide there today. Everyone else gets one page with no switch, as spec call 12 asks. Step 5 removes the parts. Costs if wrong: a lead sees a three-way switch on My time for one step.
2. **Finish is on My work's card, not in the page head.** The mockup draws the primary in the head; the double-press guard and `busy` live in `WorkingCard`'s action row, so the one primary is there. A QC stage offers "Open and rate", since the score is given on the order page.
3. **My work has no punch.** The clock is on My time; "For you" shows the clock state with a link. One more tap at the start of a shift, for one home of the punch. Owner to check.
4. **"Today", not "Tonight".** Shifts differ by person; the app's word stays.
5. **The Stage cell loses its sub-line** (checkpoint, on track) to hold rows to 56 px; lateness is the Due cell's pill, "sent back" is in Signals, and the peek and the order page say the rest.
6. **On a coarse pointer a row tap opens the peek**, as the mockup draws it, so Copy and Quick look need no inline 44 px targets. On a fine pointer the row still opens the order.
7. **Ask for… reuses today's forms** as step 2; the mockup's richer fields (advance over 1 to 3 payslips, claim kind and paid-on, overtime per shift) would be new rules and are left out. On the server "Time off later" is today's comp-off claim, kept reachable because Team leave is hidden from staff.
8. **A server staff account can no longer read the Leave policy tab** (it was inside the Leave screen). Balances and the apply form's preview carry the rules that touch the person; the policy returns in Settings › Time and leave in step 6. Owner to check.
9. **The link-check schedule is a dialog on Counties** until step 6 gives it a Settings section. Staff "I found the right link" from the mockup is not built: no write exists for it.
10. **The server My pay has no claims**, because the server holds none; the mockup's payslip peek is not built, since the payslip stays a page for printing (task map 5.5).
11. **`knip` runs once, in Task 12,** to find orphans; it is not a per-task gate.
