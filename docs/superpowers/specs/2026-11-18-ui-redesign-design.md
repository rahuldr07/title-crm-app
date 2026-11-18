# UI redesign: design

Date: 18 Nov 2026 · Branch: `ui-redesign`, off `navy-redesign` (99467d4) · Status: approved direction and structure, nothing built
Supersedes for look and structure: `2026-11-17-visual-refresh-design.md` (navy band, rejected). Keeps the behaviour decided in `2026-11-17-order-page-redesign-design.md`.

## 1. Intent

The owner, after seeing the navy round: "The main goal is it should be easily accessible for the employees. They should not feel it is complicated anywhere. The flow should be simple and good." The colours and themes of that round were "not good" and "all average", and the HRMS and Business flows must become simple.

Most users are staff in India working the US day, which is night in IST, nine hours at a time. Their shift is punch in, work the next order, finish, repeat, now and then ask for leave or read a payslip. Today every screen is drawn for the admin and everyone else wades through it: Staff see 10 menu items, a person's own time is spread over five screens, a lead decides requests in six places, and rules sit inside daily screens (the task map, `docs/redesign/ui-2026-11/task-map.md`, frictions F1–F22).

Success: a new staff member finds their next order, punches, asks for leave and reads a payslip with no training, on a 1080p monitor at night or on a phone; a lead clears every request from one inbox; an admin bills and runs payroll as two monthly checklists. Feel: as easy as the Google apps the staff already use, with the polish of Linear or Notion.

## 2. Goals, non-goals, anti-goals

Goals
- Direction A · Familiar everywhere, with seven themes and a Settings › Appearance page.
- A menu shaped by the person's job (section 5), every home answering "what do I do next?".
- Every shared component restyled once; screens only compose them. The `DataTable` keeps every behaviour it has today.
- Every screen of every role redesigned on both data paths (seed and server variants such as `ServerLeave`, `ServerInvoicing`).
- WCAG 2.2 AA in every theme, at 1440 and 390 px.

Non-goals
- No backend or contract change, except where a moved screen already has server support but no screen (Loan and advance policy, section 7.4). No new business rules.
- The Commitment report (`src/features/production/commitment/`) is not touched, by look or by code (`look:guard`). It stays reachable from the order's Report button and the palette.
- No change to the order page's behaviour decided in the orders redesign (next step, working line, track, activity, charges), only its look.

Anti-goals (a failure even if it works)
- Any screen where a staff member sees admin settings, money that is not theirs, or a menu item that then refuses them.
- A wall of inputs to read a record; more than one filled (primary) button on a screen.
- Colour used as decoration; grey text; anything under 12 px; a theme that fails AA on any pair it uses.
- A function that existed before and can no longer be reached (every removal is mapped in task map 5.6).

## 3. What the owner decided

| Decision | Source |
| --- | --- |
| Direction A · Familiar (Google Workspace feel, blue accent, light sidebar, Google Sans Flex, 16 px body) | owner, 18 Nov, from the directions mockup |
| The role-shaped structure of task map 5.2–5.6 | owner, 18 Nov |
| Themes include Light, Dark, Paper, Catppuccin Mocha "and more", each passing AA | owner's request |
| Everyone on an order sees its charge amounts (Charges card and Activity); `check:pricing` gets that one named exception | owner, 18 Nov |
| QC and charges work as built on `navy-redesign` today: one QC score (1 to 5 with a word), the QC rates and passes in one move or sends back with a reason; charges have no approval step (`docs/STATUS.md`, 18 Nov). The Staff and QC mockup's three-score panel and separate "Save rating" are superseded by this | owner, 18 Nov |
| Commitment report untouched | owner, standing |
| Fable 5.2 for UI and difficult work, Opus 5.5 for long work; full testing and a 10/10 whole-branch review at the end | owner, 18 Nov |

## 4. Calls made by the designer (owner to check)

The owner asked to work these out from the product rather than be asked.

1. Leads stay their own records and API; the Clients page shows them as a "Prospects" view and a prospect page, and "Make a client" runs today's `convertLead()` / server win. No data-model change.
2. The Commitment report keeps its exact look. Its classic tokens, classic kit rules (`data-look="classic"`) and its two fonts stay, scoped to that subtree; it shows its current light look under the light themes and its current dark look under the dark ones, and is unaffected by text size and density. `look:guard` is changed to drive `data-theme` (`day` / `night`), and its baselines are captured from 99467d4 before the first token change. The CSS this costs is accepted inside the 40 KB budget.
3. Approvals holds only what the app can decide today, with no backend change: leave, punch corrections, overtime, swaps, comp-offs, loans and advances, and reimbursement claims, each through its existing decide write. Decisions have no Undo (they cannot be reversed); Approve acts at once, Decline asks for the reason. "Usually approves" is `managerOf()` on seed and is left out on the server. A lead sees unpaid days and which payslip they land on, never a ₹ figure that is not theirs. Petty cash, intake drafts and the payroll run are not in Approvals (petty cash has no approval flow; intake stays in Orders › Inbox; the run stays in Payroll). In My requests only leave has Withdraw (the one request with a cancel write); the rest show their status.
4. People is its own page (`/people`, admin menu), not a Settings section as the Business mockup drew it. There is one person page, `/people/$personId` (`/staff/$personId` redirects), whose tabs are gated as `personAccess()` gates them today; a lead reaches it from Team. Screens the mockups do not draw (People list, Team time, Petty cash, My profile, Notifications preferences) are composed from the shared components and task map 5.3; each gets a Fable mockup inside its build step before it is built.
5. Stage and status colours stay a hex in company data on both paths. The Workflow editor's picker offers a fixed palette of named hues, each defined in every theme as an AA-safe solid / soft / text trio, and writes that hue's day hex; any stored hex renders as its nearest palette hue. No data change, and the contrast test covers every hue in every theme.
6. The menu shows an item by the capability its screen needs, never one that refuses: Overview with `all`; My work with `own` while the person holds a stage department; Team with `assign` or `qc`; Approvals with `leave.approve`, `attendance.approve` or the loan/claim deciders; Counties to anyone without `all`; Clients and Billing with `pricing` and `leads.view` / `invoices.view` on the server; People, Team time, Payroll, Hiring and Settings as their routes require today. My time and My pay show for anyone with a staff record (on the server: an account linked to one). So QC has six items (Counties too), and custom roles, second roles and templates follow from their capabilities. Phone bar: the personal set (My work, Orders, My time, My pay, More) for anyone without `all`, otherwise Overview, Orders, Approvals, Team, More.
7. Step 0 makes the base green first: the full gates, `smoke`, `journeys`, the four `flows:*`, `check:pricing` and `look:guard` on 99467d4, fixing what the orders redesign left. The 260 KB initial-JS budget stays; each step keeps new screens in their lazy route chunks.
8. The workload figure on Team and Overview is "given out today against target" (`dayLoadOf()`), the figure My work already uses. Open decision 25 stays open for anything else.
9. QC sees the Team desk for the department they check, not colleagues' quality scores.
10. Requests are decided by the capability that decides them today; the mockup's "advances up to ₹10,000 go to the lead" is not adopted, since it would be a new rule. Recorded against open decision 24 as the designer's call for the menu rule in 6.
11. My performance becomes a tab of My work ("How I'm doing").
12. My time is one page with no tabs (punch, my requests, month, leave balances, calendar), as drawn; leave calendar and team time are views, not routes.
13. Old routes redirect to their new home (including `/staff/$id`, `/leads/$id`, `/loans/$id`) so links in toasts, the palette, setup steps and scripts keep working.
14. Google Sans Flex is vendored like Manrope is today, if its licence allows (it is published on Google Fonts under the OFL); otherwise Roboto Flex with the same metrics overrides. Roboto Mono replaces IBM Plex Mono for money columns.

## 5. Structure

Menus (task map 5.2):

| Role | Menu |
| --- | --- |
| Staff | My work · Orders · Counties · My time · My pay |
| QC | My work · Orders · Team · My time · My pay |
| Lead | Overview · My work · Orders · Team · Approvals · Reports — Me: My time · My pay |
| Company admin | Overview · Orders · Team · Approvals — Business: Clients · Billing — People: People · Team time · Payroll · Hiring — Office: Petty cash · Reports — Settings (+ My time · My pay when on the payroll) |
| Sales, Accounts, HR templates | as task map 5.2 |

The rule behind the table is call 6 in section 4; QC also gets Counties by it.

Phone bottom bar: Staff and QC have My work, Orders, My time, My pay and More; Leads and admins have Overview, Orders, Approvals, Team and More. The account menu holds My profile, Security, Notifications, Appearance, Keyboard shortcuts and Sign out.

New routes: `/me/time`, `/me/pay`, `/approvals`, `/team` (exists), `/time`, `/people`, `/settings` (with a section in the path), `/orders/inbox`. Redirects: `/attend`, `/leave`, `/leave/calendar`, `/mypay`, `/myperf`, `/loans`, `/payslips`, `/intake`, `/leads`, `/linkcheck`, `/company`, `/integ`, `/onboard`, `/assign`. Each removal's new home is task map 5.6; Settings' groups are task map 5.4; what becomes a dialog is task map 5.5.

## 6. The look

Reference implementation: `docs/redesign/ui-2026-11/base/` (`tokens.css` generated by `gen-tokens.mjs`, `components.css`, `README.md`, `themes.json`) and the mockups in `docs/redesign/ui-2026-11/mockups/`.

- **Tokens.** `src/styles/tokens.css` takes the base's values. The existing semantic names stay where the shadcn primitives and the kit depend on them (`--background`, `--card`, `--primary`, `--ring`, `--destructive`…); new names come from the base (`--surface2`, `--surface3`, `--control`, `--ink2`, state and stage soft/text trios, `--shadow-float`, `--shadow-modal`, `--scrim`). Unused old tokens are deleted. `classes.test.ts` keeps failing on an undefined `var()`.
- **Themes.** `data-theme` on `<html>` replaces `body.dark`: `day`, `night`, `paper`, `contrast`, `mocha`, `lamplight`, `contrast-night`. Every theme defines every colour token. "Match system" (default) follows `prefers-color-scheme` with a chosen day and night theme. Kept per person (`titlecrm.theme.<personId>`, extended to `{mode, day, night, text, density}`), applied before first paint.
- **Text size and density.** `data-text="large"` scales every type token by 1.125; `data-density="compact"` changes row height and padding only, never targets (44 px). These replace the table's own density choice (`tablePrefs.ts` keeps column widths and visibility).
- **Type.** Body 16 px, UI 15, meta 14, small 13, floor 12; page title 32 (24 on phone); figures 44. Weights 400/500/600. Mono only for money and count columns; order numbers, dates and times use the UI face with tabular figures. `web/CLAUDE.md` invariant 5 is rewritten to this scale.
- **Shape.** Radii from the base (`--r-xs` 6, control 12, card 18, sheet 24, dialog 28, pill/button full) replace today's seven steps; `hygiene.test.ts` is updated to the new list. Two shadows (`--shadow-float` for menus, popovers, peeks; `--shadow-modal` for dialogs and sheets); everything at rest has a line, not a shadow.
- **Colour rules.** Accent only for the one primary action, selection, progress and links. Red, amber and green only in pills, counts and stage bars, always with a word. Two inks; no grey third ink; `--placeholder` stays the one quieter colour. No tinted headers, no coloured edges or stripes (late rows are marked by their pill). Stage colours stay company data edited in Company › Workflow, with the theme's defaults as the starting set.
- **Shell.** Light sidebar (264 px) with groups and counts; top bar with search (Ctrl K), ET and IST clocks, bell and account menu; phone top bar, bottom nav and drawer as drawn.

## 7. Screens

Each screen is drawn in the mockups at desktop and phone, by role. The mockup is the target for layout and content; behaviour comes from today's code and the order-page spec.

### 7.1 Staff and QC (`mockups/staff-qc.html`)
My work (working-now card with timer, Pause and one primary; next up; waiting on someone; progress against target; For you; QC: people you check; How I'm doing tab) · Orders (views per role, Inbox for Lead/Admin, board, peek, "Your part" column) · Order page (orders-redesign behaviour as built: one QC score with its word, rate and pass in one move or send back with a reason, holder waits, charges to everyone, Report → Commitment) · New order · Counties with link health · My time (punch, Ask for… with five two-step forms using today's rules, My requests with Withdraw, month, balances, calendar) · My pay (latest payslip, coming on the next payslip, payslips, claims, loans and advances).

### 7.2 Leads and team (`mockups/lead-team.html`)
Overview (Needs you now, figures, where the work is, department load; money for `pricing` only) · Team (Now desk, Today's load, Nobody on it with the person picker and over-target confirm; rules and levels linked out to Settings) · Approvals (one inbox of the kinds in call 3, cards with cover, notes, balance after, unpaid days and their payslip, usual approver on seed, no own decisions; Approve at once, Decline with a reason; "Approve the N with nothing to check") · Reports (one period control; Day, Work, Quality, Turnaround, Money) · Hiring · a person's page.

### 7.3 Business and settings (`mockups/business-settings.html`)
Clients (views incl. Prospects; client page with facts read-only until Edit and tabs Orders, Invoices, Statement, Rates and turnaround, Contacts and notes; prospect page with activity, Make a client, Mark lost with reason) · Billing (monthly five-step checklist, invoice Draft → Issued → Sent → Paid, payments, credit note, void, unbilled, ageing, CSV) · Payroll (six-step checklist, payslip with DRAFT mark) · Settings (one page, the sections drawn minus People, which is its own page by call 4) · People and the person page · role page · Sign-in · Security.

### 7.4 One addition
Settings › Pay › Loan and advance policy is new: a screen over the existing `useLoansServer().settings` (server only; seed shows today's fixed values read-only).

## 8. Shared components

Every component in the foundations gallery maps to one wrapper in `src/shared/ui` (`Btn`, `Pill`, `Tabs`/`Seg`, `Field`/`Input`/`Select`/`Combobox`/`PersonPicker`/`DatePicker`, `Card`, `DetailList`, `Banner`/`Refusal`, `InkToast`, `Confirm`, `Peek`, `Kanban`, `Track`, `Kpi`, `PageHead`, `DraftBar`, `Skeleton`, shell parts). New shared pieces from the page mockups move into `src/shared/ui` once: monthly checklist (`Steps`), settings layout (`SettingsLayout`), request and approval card, activity feed and composer, simple bar charts, punch clock. Screens never style themselves beyond a utility on a token (`web/CLAUDE.md`, "Screens are built from shared components only").

The `DataTable` keeps every behaviour listed in `web/CLAUDE.md` (search, quick views, + Filter, View menu, header menu, resize, sort, pinned actions, select and bulk bar, pager 25/50/100, keyboard, peek, `num`, footer, `below`, `fill`, More columns cue, empty with Clear filters, loading, phone compact bar and cards) and takes the calmer look of the foundations mockup: plain header, hairlines, one toolbar, a one-sentence summary with removable filter chips. Fix in the port: the mockup's "More columns" cue swallowed row clicks.

## 9. Constraints

- `web/CLAUDE.md` holds: tokens are the contract, the kit draws with tokens, shared components only, one source per fact, rules checked where the write happens, money behind `can('pricing')` (plus the charges exception), every time with its zone, refusals inline, toasts only for what happened, disabled controls say why, file size limits, layers, no comments.
- Both data paths keep working; a server screen never mixes in seed data.
- Budgets: CSS 40 KB gzip, initial JS 260 KB (`scripts/budget.mjs`); fonts vendored, no third-party request at first paint.
- The five gates, `smoke` (axe, now every theme at 1440 and 420), `check:pricing`, `journeys` and the four `flows:*` scripts pass; scripts that walk a renamed control change in the same commit.
- `tests/repo/contrast.test.ts` checks every pair in every theme from `themes.json`'s pair list.
- Commit messages one short imperative line, no AI tag; push only when asked; `docs/STATUS.md` updated before calling it done.

## 10. Build order

0. Make the base green (call 7).
1. Foundations: tokens, seven themes, theme/text/density switching and Appearance, fonts, contrast test, `web/CLAUDE.md` invariants 2 and 5 rewritten.
2. Kit and shared components restyled, gallery (`/gallery`) matching the foundations mockup; `DataTable` ported.
3. Shell and navigation: menus by fine permission, routes and redirects, bottom bar, account menu.
4. Staff and QC screens (My work, Orders, order page, New order, Counties, My time, My pay).
5. Lead screens (Overview, Team, Approvals, Reports, Hiring, person page).
6. Business, People and Settings (Clients and prospects, Billing, Payroll, People and the person page, Team time, Petty cash, Settings sections incl. Loan policy, My profile, Sign-in, Security).
7. Whole-branch review to 10/10, fixes, full gates and browser scripts, STATUS updated.

Each step: Fable implements UI-heavy and difficult tasks, Opus long mechanical ones; a reviewer on the other model checks each task; gates green before the next.

## 11. Left to the builder

Component APIs, file splits, how a theme is stored and applied before paint, the redirect mechanism, the order of tasks inside a step, and anything the mockups leave unclear that no rule decides, recorded as a ruling in the plan's ledger.
