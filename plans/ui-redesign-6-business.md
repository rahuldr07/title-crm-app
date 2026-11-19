# UI redesign step 6: Business, People and Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the admin's screens on the new kit so billing and payroll are two monthly checklists, clients and prospects are one list, and every rule the company runs on sits on one Settings page.

**Architecture:** Each screen is one page composed from `src/shared/ui`, with its decisions in a `.ts` file beside it that takes plain facts and returns what to draw, so the seed screen and the server screen share one layout and differ only in the facts and writes they pass in. Settings is an app-level page (`src/app/SettingsPage.tsx`) over one table of sections, each lazy-loaded from the feature that owns the rule, because a feature may not import another feature. Addresses that change keep their old path as a redirect in `src/app/moved.ts`.

**Tech Stack:** React 19, TypeScript, TanStack Router, Tailwind 4 over `tokens.css` / `kit.css`, react-hook-form with zod/mini, TanStack Query on the server path.

**Spec:** `docs/superpowers/specs/2026-11-18-ui-redesign-design.md` (section 4 calls 1, 4, 5; sections 5, 7.3, 7.4, 8, 9). Task map: `docs/redesign/ui-2026-11/task-map.md` (5.2 to 5.6). Mockup: `docs/redesign/ui-2026-11/mockups/business-settings.html` (open it in a browser; its role, width and theme switches are in the bar at the top). House rules: `web/CLAUDE.md`. Addresses and redirects as built: `plans/ui-redesign-3-shell.md`.

All paths below are under `web/` and all commands run from `web/`, unless they start with `docs/` or `plans/`.

## Global Constraints

- Order: after steps 3, 4 and 5 are merged (`plans/ui-redesign-5-lead.md`). This step assumes step 4 built My time and My pay, and step 5 built Approvals, Team, the person page's Work, Quality and Time tabs (`tabsFor(personAccess(…))`) and left `AssignmentPage` at `/settings/assignment` with the tabs Placed today, Rules and Levels. Where a task names a file a previous step may have moved, read `git log --oneline -- <path>` first and follow the file.
- Owner's ruling for this branch: no new test files and no test runs during development. Per task: `npm run lint && npm run typecheck && npm run build`, then `npm run preview &` and `npm run look:guard`, which must print `18 of 18 unchanged`. Never `--save`. The test files and the browser scripts are written and run in step 7.
- A script that walks a renamed address or control (`scripts/{smoke,journeys,pricing,shots,flows-orders,flows-billing,flows-hr,flows-setup}.mjs`) is edited in the same commit as the rename, and not run. Find them with `grep -n "<old name>" scripts/*.mjs`.
- Shared components only: no raw `<button>`, `<a>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<label>` outside `src/shared/ui`; no kit class written by a screen; no literal colour, radius, shadow or px font size. A one-off is a Tailwind utility on a token.
- Logic lives in a `.ts` beside the page; the `.tsx` composes. Component file under 400 lines, `.ts` under 300. Smallest correct code: no abstraction for a later step, no new dependency, no new store.
- No backend or contract change, and no new business rule. A step, button or field whose write does not exist on a data path is left out on that path, never faked. Every gate a screen has today (`RequireCap`, `ServerScreen needs`) stays as it is.
- Every `navigate`, `to:` and `from:` in a file a task touches uses the new address, not one that redirects. The router's types are loose, so `typecheck` does not prove a route id: after each task, `grep -rn "'/company'\|'/leads\|'/assign'\|'/attend'\|'/integ'\|'/onboard'\|'/staff/" src` shows no caller in the files it touched.
- Both data paths: every task rebuilds the seed screen and its server variant. A server screen never reads seed data.
- Money shows only behind `can('pricing')`. Every time prints its zone (client money and dates ET, staff pay and times IST). A refusal is shown inline, a toast only says what happened, a disabled control says why.
- A page head has one primary button and at most three in all; the rest go in `PageHead`'s `more`. One filled button per view.
- Simple for employees: a value that is only read is text (`KeyValues`, `ReadOnly`), never a disabled input. A record opens read-only and becomes a form under **Edit**.
- The Commitment report (`src/features/production/commitment/`) is not edited.
- No comments in code. Commits: one short imperative line, no body, no AI tag. Stage named paths only. Do not push.
- Opus implements; Fable draws the in-task mockups and reviews each task in a browser (owner, 18 Nov). A task is done when its review has no open finding.

## Review Focus

Step 7 writes the tests; until then each line is a check in the named task's browser review.

1. A double click or a slow server on a money action (Issue, Record payment, Approve payroll, Publish, Make a client): the write runs once, the button is `busy` until it settles, and a refusal shows beside the button with the screen unchanged. Tasks 6, 7, 8, 9.
2. A month with nothing in it (no order to bill, no run started, a month before the first invoice) and a month that is closed: the checklist says so in one sentence, offers no dead button, and the month picker still moves. Tasks 7, 9.
3. An old link with a tab in it (`/company?tab=Turnaround%20%26%20SLA&sub=Stage%20budgets`, `/assign?tab=Rules`, `/attend?tab=Rules%20and%20sites`, `/billing?tab=Ageing`, `/clients/MGR?tab=Prices`, `/leads/new`): it lands on the new home with the sub-view chosen, and a section the person may not open shows today's refusal, not a blank page. Tasks 1, 2, 3, 5, 6, 7.
4. A stored status colour that is not on the palette, is grey, or is not a hex (`#6366F1`, `#888888`, an empty string): the picker shows the nearest hue ticked, or none with the sentence, and saving without touching the picker leaves the stored value alone. Task 2.
5. Unsaved settings and a way out (another section, the browser's back, a reload, the phone's section strip): the person is asked once, Discard restores every field, and a refused field stays in the draft with its sentence while the others save. Tasks 1, 3, 4.

## Decisions this plan makes (spec section 11)

**Settings sections.** `/settings/$section` renders `SettingsPage`; `id` is the address. `Shown when` is the check the section's own screen makes today, lifted into the table so the list never offers a section that refuses.

| Group | `id` | Label | Built from | Shown when |
| --- | --- | --- | --- | --- |
| Company | `company` | Company profile | `features/configure/company/tabs/CompanyTab.tsx` | `people` |
| | `holidays` | Holidays | `features/configure/company/Holidays.tsx` | `people` |
| | `setup` | Setup checklist | `features/configure/onboarding/OnboardingPage.tsx` | `people` |
| People and access | `departments` | Departments | `tabs/DepartmentsTab.tsx` | `people` |
| | `roles` | Roles and access | `tabs/RolesTab.tsx` | `people` |
| Production | `workflow` | Workflow | `tabs/WorkflowTab.tsx` | `people` |
| | `turnaround` | SLA and turnaround | `tabs/SlaTab.tsx`, `StageBudgets.tsx`, `ClockRuns.tsx` | `people` |
| | `assignment` | Assignment rules | `features/production/assignment/AssignmentPage.tsx` as step 5 left it (Placed today, Rules, Levels) | `assign`, seed only: the server has no rules screen |
| | `qc` | QC scoring | `features/insight/reports/quality/QcScoringConfig.tsx`, `tabs/QcWords.tsx` | the gate `QcScoringConfig` has today |
| Time and leave | `attendance` | Attendance rules and sites | `features/hrms/attendance/tabs/RulesTab.tsx`, `server/SetupPanel.tsx` | `all` |
| | `leave` | Leave policy and kinds | `features/hrms/leave/LeavePolicy.tsx`, `server/PolicyPanel.tsx`, the rules half of `server/CompOffPanel.tsx` | the gate the Policy view has today |
| Pay | `pay` | Pay settings | `tabs/PayrollTab.tsx`, `tabs/ServerPayrollSettings.tsx` | the gate `PayrollTab` has today |
| | `loans` | Loan and advance policy | new (Task 4) | seed: `people`. Server: `loans.request` |
| | `petty` | Petty cash | `features/hrms/petty-cash/PettySettings.tsx` | the gate Petty cash has today |
| Business | `products` | Products and prices | `tabs/ProductsCard.tsx` (and the default order prefix, if `ClientsTab` holds one today) | `people` |
| Reference | `counties` | Counties and links | `features/reference/counties/LinkTypes.tsx`, the link-check schedule and county import from `CountiesPage.tsx` | the gate those controls have today |
| Connections | `integrations` | Integrations | `features/configure/integrations/IntegrationsPage.tsx` | `config` |
| Security | `security` | Security and company log | `features/auth/security/{SecurityLog,PrivacyPanel,SupportAccessPanel}.tsx` | the gate each of those tabs has today; shown when any is |
| You | `appearance` | Appearance | `features/configure/settings/AppearancePage.tsx` | always |
| | `notifications` | Notifications | new (Task 16) | always |

Each section's one-line `sub` is the mockup's (`business-settings.html`, the `s:` strings beside each `id`). A person shown one section gets the section with no list beside it. The menu's Settings item keeps its rule (`people` or `config`); everyone else reaches the You group from the account menu.

**Old addresses.** Added to `movedTo` (every other key of the query string is kept):

| Old | New |
| --- | --- |
| `/company` `tab=Company` or none | `/settings/company` |
| `/company?tab=Clients` | `/settings/products` |
| `/company?tab=Departments` · `Roles` · `Workflow` · `Payroll` | `/settings/departments` · `roles` · `workflow` · `pay` |
| `/company?tab=Turnaround & SLA` (+ `sub`) | `/settings/turnaround` (+ `sub`) |
| `/attend?tab=Rules and sites` · `Rules` · `Setup` · `How it works` | `/settings/attendance` |
| `/leave?tab=Policy` (or the key the Policy view uses today) | `/settings/leave` |
| `/leads/new` | `/clients?add=prospect` |
| `/leads` | `/clients?view=prospects` (+ search) |
| `/payslips` | `/payroll?part=payslips` (unchanged) |
| `/security` | stays: the person's own devices and history |

**Decisions are made in Approvals only.** Step 5 left the old decide controls in place (its ledger 3). This step removes them, each replaced by a count that opens `/approvals`: Team time's Today and Approvals tab (Task 13), the Payroll claims queue (Task 9, which keeps showing what lands on this month's payslips), the Leave screen's waiting filter and the Loans screen's requested pill (Task 3 and Task 4, in whichever file step 4 left them: `grep -rn "DecideButtons" src/features`). After Task 13 the only callers of `DecideButtons` are in `features/hrms/approvals`. The swap cover's own Agree / Decline is not an approval: if step 4 did not put it on My time, Task 13 moves it there as a `RequestCard` action rather than dropping it.

**Rulings.**

1. Billing on seed has no stored draft and no void or credit note (`issueInvoice(actor, draft)` issues what `draftFor()` works out); the server has no "send" write and no statement. So the five steps are `bill`, `issue`, `send`, `pay`, `overdue`, and a path leaves out the one it cannot do: seed has no `issue` step (Draft opens the unsaved draft on the invoice page, whose primary is Issue invoice), the server has no `send` step. Costs if wrong: the owner wanted five on both; a backend "send" and a seed draft store would be new work outside this step.
2. Only one step is `now`: the first that has rows. A later step with rows is `todo` and its rows are worked from **All invoices** or the invoice page.
3. Payroll has six steps: `attendance`, `figures`, `review`, `approve`, `publish`, `bank`. Neither path has a write for "review finished", so **Finish the review** is page state (it is asked again after a reload) and decides nothing; approval is still refused or allowed by today's write. `bank` is done with `publish` and keeps its body open, because publishing is what makes the files available and nothing records a download.
4. `/payroll` stays a host with the `payslips` part. Payslips live in another feature (`hrms/payslips`), which My pay also uses; the Publish step links to the part.
5. The leads feature moves into the clients feature (`git mv src/features/business/leads/* src/features/business/clients/`, `detail/` into `detail/`), so one page can hold both lists, the board and the Add prospect dialog without a cross-feature import. Leads stay their own records, stores and API (`src/domain/leads` is not touched). `'business/leads'` leaves `FEATURES` in `eslint.config.js`.
6. A client record holds one contact (`e`, `p`) and no notes. Contacts and notes shows that contact and, when a lead carries `client === c.n`, that lead's contacts and activity through today's lead writes. Facts the mockup draws that the record does not hold (client since, reports go to, their time zone) are left out.
7. The status colour picker writes on seed only. On the server the status keeps no colour ("names, pause and reason rules change here; adding, order and colours do not"), so the picker shows there read-only with that reason, as the colour input does today.
8. The Loan and advance policy screen draws only what `WireLoanSettings` holds (`advance_bps_of_monthly`, `loan_bps_of_monthly`, `max_months`, `benchmark_bps`, `perquisite_exempt_below`, `benchmark_note`). The mockup's interest, eligibility, "at the same time" and "decided by" fields have no home and are not drawn. The spec's `useLoansServer().settings` is, in the code, `useLoansBook().settings` to read and `useLoanWrites().settings(body)` to write; `useLoansServer()` is already mounted in `src/app/ServerSync.tsx`.
9. Team time keeps `RequireCap cap="all"`. An HR role without `all` still gets no Team time (ledger 3 of `plans/ui-redesign-3-shell.md`); opening it is a new rule and is the owner's (open decision 24).
10. The role page leaves out the mockup's "What the menu shows": the menu depends on the person (holds a queue, checks a department), not on the role alone.
11. Account menu › Notifications opens `/settings/notifications` instead of the bell's panel; the bell keeps its Preferences view. On seed there are no preferences to keep, so the section says so in one sentence and offers nothing.
12. My profile is `/me/profile`, read-only: no write lets a person change their own record today. It names who to ask.
13. A mockup made inside a task is one self-contained file, `docs/redesign/ui-2026-11/mockups/<name>.html`, that links `../base/tokens.css` and `../base/components.css`, draws the screen at 1440 and 390 px for each role that opens it, and is committed with the task. It decides layout and copy only.

## File map

| File | Change |
| --- | --- |
| `src/app/settings.ts`, `src/app/SettingsPage.tsx` | new: the section table and the page (T1) |
| `src/app/{parts,moved,router,trail,palette,TopBar}.ts(x)` | settings host retired, redirects, crumbs, account menu (T1, T5, T15, T16) |
| `src/features/**/**Section.tsx` | new: one default-exported section per row of the table (T1 to T4, T16) |
| `src/shared/ui/HuePicker.tsx`, `src/styles/kit.css`, `src/app/Gallery.tsx` | new piece (T2) |
| `src/features/hrms/loans/{LoanPolicySection.tsx,loanPolicy.ts}` | new (T4) |
| `src/features/business/clients/**` | leads moved in; `ClientsPage`, `clientRows.ts`, client page, prospect page (T5, T6) |
| `src/features/business/invoicing/{BillingPage.tsx,billingSteps.ts,InvoicePage.tsx,invoiceView.ts}` | new and rebuilt (T7, T8) |
| `src/features/hrms/payroll/{PayrollPage.tsx,payrollSteps.ts}`, `server/*` | rebuilt (T9) |
| `src/features/hrms/payslips/**` | payslips part and the payslip on `Paper` (T10) |
| `src/features/configure/people/{PeoplePage.tsx,peopleRows.ts,MyProfilePage.tsx}`, `detail/*` | People list, person page, My profile (T11, T12, T15) |
| `src/features/hrms/attendance/**` | Team time (T13) |
| `src/features/hrms/petty-cash/**` | Petty cash (T14) |
| `src/shared/editors/NoticePreferences.tsx`, `src/features/configure/settings/NotificationsSection.tsx` | preferences shared by the bell and Settings (T16) |
| `src/features/auth/**`, `src/features/configure/company/detail/RoleDetailPage.tsx` | restyle check (T17) |
| `eslint.config.js` | `'business/leads'` out of `FEATURES` (T5) |
| `web/CLAUDE.md`, `docs/STATUS.md` | rewritten sections (T18) |

Deleted when their last caller goes: `CompanyPage.tsx`, `tabs/ClientsTab.tsx`, `tabs/StaffTab.tsx`, `configure/company/PeoplePage.tsx`, `COTABS` in `src/data/org.ts`, `shared/ui/Sections.tsx`, `InvoicingPage.tsx`, `ServerInvoicing.tsx`, `NewLeadPage.tsx`, `hrms/payroll/runSteps.ts`, `AssignmentPage`'s page shell, the Rules tabs of Attendance, the Policy view of Leave, the settings card of Petty cash, the scoring block of the Quality report.

## Every task ends the same way

The last three steps of each task are these; a task lists only what is particular to it.

- **Gates.** `npm run lint && npm run typecheck && npm run build`, then `npm run preview &` and `npm run look:guard`. Expected: no error, and `18 of 18 unchanged`.
- **Browser review (Fable).** Seed: the preview on :4173 through the demo identity, as each role the task names. Server: the backend up as `backend/CLAUDE.md` says and `npm run dev`, signed in as an admin; if the backend cannot be started, the reviewer reads the server variant in code and writes "server path unseen" in the ledger. At 1440 and 390 px, in `day` and `night`, once with Large text. Always checked: no sideways scroll; one filled button; every target 44 px on a touch pointer; nothing under 12 px; no `$` or `₹` for a role without `pricing`; the mockup's layout and copy; the task's own list. Findings are fixed and re-reviewed before the commit.
- **Commit.** `git add` the paths the task names, then the one-line message given.

---

### Task 1: Settings on one page

Re-homes today's rule screens as sections with no change to what they do; Tasks 2 to 4 rebuild the sections that need it.

**Files:**
- Create: `src/app/settings.ts`, `src/app/SettingsPage.tsx`, and one `*Section.tsx` in its owning feature for `company`, `holidays`, `setup`, `departments`, `roles`, `products`, `integrations`, `security`, `appearance` (`CompanySection.tsx` … in `features/configure/company/`, `SetupSection.tsx` in `configure/onboarding/`, `IntegrationsSection.tsx`, `SecuritySection.tsx` in `auth/security/`, `AppearanceSection.tsx` in `configure/settings/`)
- Modify: `src/app/{parts.ts,Hosted.tsx,moved.ts,router.tsx,trail.ts,palette.ts}`, `src/domain/company/setup.ts` (each setup step's link), `src/features/auth/security/SecurityPage.tsx`, the callers `grep -rn "to: '/company'\|to: '/integ'\|to: '/onboard'" src` finds
- Delete: `src/features/configure/company/CompanyPage.tsx`, `tabs/ClientsTab.tsx`, `COTABS`

**Interfaces:**
- Produces, `@/app/settings`:
  ```ts
  export interface Section { id: string; group: string; label: string; sub: string; load: Load; show: (who: MenuWho) => boolean }
  export const SECTIONS: readonly Section[]
  export function sectionsFor(who: MenuWho): Section[]
  export function sectionOf(who: MenuWho, asked: string | undefined): Section | undefined
  export function groupsOf(shown: readonly Section[]): SettingsGroup[]
  ```
  `sectionOf` answers the asked section when the person is shown it, else the first they are shown, else `undefined`. `groupsOf` keeps the table's order and drops empty groups. `SettingsGroup` is `@/shared/ui/SettingsLayout`'s.
- Produces: a section module default-exports a component with no props that renders its content inside one or more `SettingsSection title sub actions` (titles are `h3`), keeps its own `RequireCap` / `ServerScreen`, and reads `tab` / `sub` with `useSearch({ strict: false })` where it has sub-views.
- Consumes: `SettingsLayout`, `SettingsSection`, `PageHead`, `DraftBar`, `useDraft`.

- [ ] **Step 1: Write `src/app/settings.ts`** with the rows of the table above that this task builds, plus rows for the sections of Tasks 2 to 4 pointing at a section file that wraps today's component unchanged (so nothing is unreachable between tasks). `HostPath` in `parts.ts` loses `'/settings/$section'` and `Hosted.tsx` its two branches for it.

- [ ] **Step 2: Write `SettingsPage.tsx`.** `PageHead title="Settings"` with the mockup's sub line; `SettingsLayout groups={groupsOf(shown)} current onPick` where `onPick` navigates to `/settings/$section`; inside it an `h2` with the section's label and `sub`, then the lazy section (`lazyRouteComponent(section.load)`, cached per section as `Hosted.tsx` caches parts). With one section shown, render it without `SettingsLayout`. With none, `NotFound`. After `onPick` the `h2` takes focus (`tabIndex={-1}`), as the mockup does.

- [ ] **Step 3: Router and redirects.** `/settings/$section` renders `SettingsPage` with `validateSearch: texts('tab', 'sub')`; the static `/settings/appearance` route goes (it is a section now, same address). In `moved.ts` add the rows of "Old addresses" for `/company`, `/integ`, `/onboard`, and `/settings` uses `sectionsFor(who)[0]`. `trail.ts`: `SECTIONS` there is replaced by the table's labels, crumb `Settings › <label>`; the Roles and Staff crumbs point at `/settings/roles` and `/people`. `palette.ts`: one page per shown section, replacing the Company tabs.

- [ ] **Step 4: Move each section's content.** Wrap the component named in the table; replace its `SecHead` / tab chrome with `SettingsSection`; swap `Sections` for `SettingsSection` where a tab used it. `company` keeps Export everything and Close this workspace as its last `SettingsSection`. `security` holds the Company log, Privacy and Support access panels, each under its own title and each behind its own gate; `SecurityPage` keeps Devices and Sign-in history only. Change every in-app `to: '/company'` with a `tab` to its section address.

- [ ] **Step 5: Gates, review, commit.** Review as admin, lead and staff. Check: every row of the table opens for the admin and its controls still save; the list is beside the body at 1440 and a pill strip that starts on the current section at 390; the strip appears by the layout's own width (narrow the window with the sidebar open); staff at `/settings/appearance` see the You group only; Review Focus 3 and 5; `/company?tab=Staff` still lands on `/people`.

```bash
git add web/src web/scripts web/eslint.config.js
git commit -m "Put the company's settings on one page"
```

### Task 2: Settings › Production, with the colour palette

**Files:**
- Create: `src/shared/ui/HuePicker.tsx`; `WorkflowSection.tsx`, `TurnaroundSection.tsx` in `features/configure/company/`; `AssignmentRulesSection.tsx` in `features/production/assignment/`; `QcScoringSection.tsx` in `features/insight/reports/quality/`
- Modify: `src/styles/kit.css`, `src/app/Gallery.tsx`, `features/configure/company/forms/{StatusForm.tsx,statusSchema.ts}`, `tabs/WorkflowTab.tsx`, `features/production/assignment/AssignmentPage.tsx`, `features/insight/reports/quality/Quality.tsx`, `src/app/settings.ts`

**Interfaces:**
- Produces, `@/shared/ui/HuePicker`:
  ```ts
  export function HuePicker(props: { value: string; onChange: (hex: string) => void; disabled?: boolean; why?: string } & ({ field: true } | { label: string })): ReactNode
  ```
  A radio group of the six `HUES` (`@/shared/lib/hue`), each a 44 px target showing a swatch in that hue's `-solid` token and its name in words (Blue, Violet, Teal, Pink, Amber, Green). The ticked one is `hueOf(value)`; picking one calls `onChange(HUE_HEX[hue])`. When `hueOf(value)` is `null` nothing is ticked and one line reads "No colour chosen. It shows as a plain pill." It binds to a `Field` the way `Seg` and `Input` do (`shared/ui/binding.ts`).

- [ ] **Step 1: Build `HuePicker`.** New kit block `.tf-hue` (a new block name, each selector carrying the guard `G`), arrow keys move as a radio group, the chosen swatch has a `--foreground` ring and a tick so it is not colour alone. Show it on `/gallery` in every state: each hue chosen, none, disabled with its reason, in a narrow box.

- [ ] **Step 2: Use it in `StatusForm`.** The `type="color"` input becomes `HuePicker field`; the schema's `colour` still holds a hex. Opening a status and saving without touching the picker writes the stored hex back unchanged. On the server it is `disabled` with `why` set to today's sentence about colours. Remove `'color'` from `TextType` in `Controls.tsx` if no caller is left.

- [ ] **Step 3: Build the four sections** from the mockup's Workflow, SLA and turnaround, Assignment rules and QC scoring screens (`{id:'workflow'` … `{id:'qc'` in the mockup's script). Workflow: stages in order and the waits, read-only rows with an Edit that opens today's forms; fix the carry "hand-padded `px-4` inside an unpadded card sits 8 px left" by using `Card padded` / `CardBody`. Turnaround: Client promise, Stage budgets, How the clock runs as three `SettingsSection`s; `sub` picks which is scrolled to and focused. Assignment rules: `AssignmentPage` becomes the section: its `PageHead` and `RequireCap` shell go, its three tabs stay as the section's sub-views in `?tab=` (Rules first, then Levels, then Placed today), each drawn with `SettingsSection`s (`EngineSettings`, `RuleEditor`, `RuleHistory`, `LevelCoverage`, `LevelPeople`). QC scoring: `QcScoringConfig` and `QcWords`; the Quality report keeps a quiet "Scoring rules" link. Settings panels that are not a `Form` save through `useDraft` and one `DraftBar`.

- [ ] **Step 4: Gates, review, commit.** Review as admin and as a seed lead (who holds `assign` and not `people`: `/settings/assignment` opens from Team's link and shows that section beside the You group). Check: Review Focus 4 with a status given each of the three colours in the store; a status pill on Orders redraws in the picked hue in `day`, `night` and `mocha`; `/assign?tab=Rules` still lands on the section (step 5's redirect); the rule editor still keeps every keystroke; both paths of Workflow.

```bash
git add web/src web/scripts
git commit -m "Move the production rules into Settings and pick status colours from the palette"
```

### Task 3: Settings › Time and leave, Pay and Reference

**Files:**
- Create: `AttendanceRulesSection.tsx` (`features/hrms/attendance/`), `LeavePolicySection.tsx` (`features/hrms/leave/`), `PaySettingsSection.tsx` (`features/configure/company/`), `PettySettingsSection.tsx` (`features/hrms/petty-cash/`), `CountyReferenceSection.tsx` (`features/reference/counties/`)
- Modify: `features/hrms/attendance/{AttendancePage.tsx,ServerAttendance.tsx,attendanceTabs.ts}`, `features/hrms/leave/{LeavePage.tsx,ServerLeave.tsx}`, `features/hrms/petty-cash/{PettyCashPage.tsx,server/ServerPetty.tsx}`, `features/reference/counties/CountiesPage.tsx`, `src/app/{moved.ts,settings.ts}`

**Interfaces:**
- Consumes: Task 1's section contract. Produces nothing new.

- [ ] **Step 1: Build the five sections** from the mockup (`{id:'attend'`, `'leave'`, `'pay'`, `'petty'`, `'counties'`). Each has a seed body and a server body behind the `ServerScreen` its source screen uses today, drawn with the same `SettingsSection`s: Attendance (Shifts; Late, breaks and overtime; Sites), Leave (kinds; policy; comp-off rules on the server), Pay (salary structure; statutory; pay day and bank; today's preview on the server), Petty cash (the box, its keeper, the count), Counties and links (link types; the nightly check; import). Every unit is printed beside its field ("minutes", "× the hourly rate", "% of basic"). Leave policy and Pay settings keep `useDraft` and one `DraftBar`.

- [ ] **Step 2: Take the rules out of the daily screens.** Attendance loses `Rules and sites` (seed) and `Setup` (server), Leave its Policy view, Petty cash its settings card, Counties its link-type and schedule controls. Each daily screen gets one quiet link in `PageHead`'s `more`: "Rules" to its section, only for a person shown that section (`sectionsFor`'s check is in `app/`, so the screen makes the section's own check). Add the `/attend` and `/leave` rows of "Old addresses" to `movedTo`.

- [ ] **Step 3: Gates, review, commit.** Review as admin, on both paths. Check: a leave policy change refused by its write stays in the draft with its sentence while the other fields save (Review Focus 5); `/attend?tab=Rules%20and%20sites` lands on the section; a lead sees no Rules link; pay figures show only with `pricing`.

```bash
git add web/src web/scripts
git commit -m "Move the time, leave, pay and county rules into Settings"
```

### Task 4: Settings › Pay › Loan and advance policy

**Files:**
- Create: `src/features/hrms/loans/LoanPolicySection.tsx`, `src/features/hrms/loans/loanPolicy.ts`
- Modify: `src/app/settings.ts`, `src/features/hrms/loans/server/ServerLoans.tsx` (its "Longest term" figure links here), `src/domain/company/setup.ts` only if a setup step already names loans

**Interfaces:**
- Consumes: `useLoansBook(): LoansBook` (`settings: WireLoanSettings | null`, `caps.manage`, `unread`), `useLoanWrites().settings(body: Omit<WireLoanSettings, 'saved'>)`, `LOAN_POLICY` (`@/domain/loans/loans`), `useDraft`, `DraftBar`.
- Produces, `./loanPolicy`:
  ```ts
  export interface PolicyDraft { advancePct: string; loanPct: string; maxMonths: string; benchmarkPct: string; exemptBelow: string; benchmarkNote: string }
  export function draftOf(s: WireLoanSettings): PolicyDraft
  export function bodyOf(d: PolicyDraft): Omit<WireLoanSettings, 'saved'> | string
  export function seedRows(): [string, string][]
  ```
  A basis-point field is shown as a percentage (`bps / 100`); `bodyOf` returns the sentence for the first field that is not a number in range ("Enter a percentage, for example 50."), otherwise the body with percentages back in basis points and `max_months` a whole number of 1 or more.

- [ ] **Step 1: Write `loanPolicy.ts`.** Labels and units follow the words `server/LoanTerms.tsx` already uses for the same limits, so the request form and the policy say one thing.

- [ ] **Step 2: Write `LoanPolicySection.tsx`.** Three `SettingsSection`s: Advance (most a person can ask for), Loan (most a person can ask for; longest repayment in months), Tax on low-interest loans (benchmark rate, the amount below which it is exempt, the note). Seed: `KeyValues rows={seedRows()}` (50% of monthly net pay; 2 × monthly gross pay) under a `Banner`: "These limits are fixed on demo data. They can be changed once the company is on the server." Server with `caps.manage`: fields over `useDraft`, one `DraftBar`, a refusal shown in the bar. Server without `manage`: the same values as `KeyValues` and the line "Only someone who manages loans can change these." `settings === null` with `'settings'` in `unread`: `Banner tone="danger"` "The loan policy could not be read. Reload to try again." `saved === false`: a note that these are the starting values and nothing has been saved yet.

- [ ] **Step 3: Gates, review, commit.** Review as admin on both paths and as HR-without-manage on the server. Check: 50 typed as the advance limit is sent as 5000; a letter in a number field shows its sentence and nothing is sent; a saved change shows on the request form in My pay (`LoanTerms`) without a reload; Discard restores every field.

```bash
git add web/src
git commit -m "Add the loan and advance policy screen"
```

### Task 5: Clients, with prospects in the same list

**Files:**
- Move: `src/features/business/leads/**` into `src/features/business/clients/**` (ruling 5)
- Create: `src/features/business/clients/clientRows.ts`
- Modify: `src/features/business/clients/ClientsPage.tsx`, the moved `LeadsPage.tsx`, `ServerLeads.tsx`, `LeadsView.tsx`, `NewLeadPage.tsx` → `ProspectForm.tsx`, `ServerNewLead.tsx`, `src/app/{parts.ts,router.tsx,moved.ts,trail.ts,palette.ts}`, `eslint.config.js`
- Delete: `NewLeadPage.tsx` as a page, the `/clients` host, `shared/editors/ClientList.tsx` if `ClientsPage` was its last caller

**Interfaces:**
- Produces, `./clientRows`:
  ```ts
  export type ClientView = 'all' | 'clients' | 'prospects' | 'follow' | 'inactive'
  export interface ClientRow { key: string; kind: 'client' | 'prospect'; name: string; sub: string; stage: string; tone: 'ok' | 'warn' | 'bad' | undefined; owner: string | null; value: number | null; last: Date | null; to: { to: string; params: Record<string, string> } }
  export function clientRows(clients: readonly Client[], leads: readonly Lead[], today: Date): ClientRow[]
  export function inView(row: ClientRow, view: ClientView): boolean
  ```
  A lead with `st` `won` and a `client` is not a row (its client is); a lost lead is a row only in `prospects` under the stage "Lost". `follow` is today's "needs follow-up" (`flag` or `isStale`). `stage` for a client is "Client" or "Inactive". The server screen builds the same `ClientRow`s from its books in its own mapper, so the table is one component.
- Consumes: `useLeadWrites()`, `addLead`, `convertLead`, `loseLead` unchanged.

- [ ] **Step 1: Move the feature.** `git mv`, rewrite `@/features/business/leads/…` imports, drop `'business/leads'` from `FEATURES`. Gates must pass before anything else changes; commit as "Move the lead screens into the clients feature".

- [ ] **Step 2: Write `clientRows.ts`,** then the page: `PageHead title="Clients"` with the mockup's sub, primary **Add prospect**, `more`: Add a client directly, Import prospects from a CSV file (server, today's import), Export what is shown, Products and standard prices (`/settings/products`). One `DataTable fill mobile="cards"` with `QuickViews` All, Clients, Prospects, Needs follow-up, Inactive (replacing the "Show inactive" checkbox, which was under 44 px on touch), search "Search name, code or contact", columns Name (with `sub`), Stage (pill with its word), Looked after by, Worth a year (`num`, only with `pricing`), Last contact. A row opens the client or the prospect. `emptyText`: "No client or prospect matches. Clear the filters, or add a prospect." The view is `?view=`. In the Prospects view a `Seg` (size `md`, 44 px on touch) switches List and Board; Board is today's `LeadsView` `Kanban` with its moves, refusals and Undo unchanged.

- [ ] **Step 3: Add prospect is a dialog.** `ProspectForm` (today's new-lead form and schema, both paths) opens through `openModal` from the button and from `/clients?add=prospect`, which clears itself from the address as `/people?add=staff` does. On save the dialog closes and a toast names the prospect with an Open action. `/leads/new` and `/leads` become rows of `movedTo`; the palette's "Add lead" action becomes "Add prospect".

- [ ] **Step 4: Gates, review, commit.** Review as admin, as Sales (prospects, no money beyond their grant) and as staff (the route's refusal, as today). Check: a board move still refuses and undoes as before; a prospect made a client leaves Prospects and appears under Clients; the table keeps search, sort, column resize and the phone cards; Review Focus 3 for `/leads/new`; the board card's open link is a 44 px target on touch (carry from step 2).

```bash
git add web/src web/scripts web/eslint.config.js
git commit -m "Show clients and prospects in one list"
```

### Task 6: The client page and the prospect page

**Files:**
- Modify: `src/features/business/clients/detail/{ClientDetailPage.tsx,ClientStatement.tsx,ClientInvoices.tsx,ClientPrices.tsx,ClientRates.tsx,ClientPrefixes.tsx,LeadDetailPage.tsx,ServerLeadDetail.tsx,leadDetail.ts}`
- Create: `detail/clientTabs.ts`, `detail/ClientOrders.tsx`, `detail/ClientContacts.tsx`, `detail/ProspectBody.tsx`

**Interfaces:**
- Produces, `./clientTabs`:
  ```ts
  export const CLIENT_TABS = ['Overview', 'Orders', 'Invoices', 'Statement', 'Rates and turnaround', 'Contacts and notes'] as const
  export type ClientTab = (typeof CLIENT_TABS)[number]
  export function clientTab(asked: string | undefined, shown: readonly ClientTab[]): ClientTab
  ```
  `clientTab` reads the old names too: `Turnaround`, `Prices`, `Order prefixes` and the server's rates tab all answer `Rates and turnaround`; anything not in `shown` answers `Overview`.
- Produces, `detail/ProspectBody.tsx`: one presentational component both lead screens render, taking the lead's facts and its writes as props:
  ```ts
  export interface ProspectWrites { note: (kind: string, text: string) => Promise<string | null>; stage: (to: string) => Promise<string | null>; win: () => void; lose: () => void; flag: (on: boolean) => Promise<string | null> }
  ```

- [ ] **Step 1: Client page.** `PageHead` with the client's name, a sub line of code, order count and terms, primary **Draft <month> invoice** (only with `pricing` and something to bill; it opens Task 8's page), `more`: Email the statement, New order for this client, Export, Mark inactive, Remove (today's refusal sentence when it has orders). Overview: `Kpis` for this month, then **About this client** as `KeyValues` with an **Edit** button that turns that one card into today's client form (`useClientEditor`) and back; Main contact; Money so far (only with `pricing`). Orders: `ClientOrders`, a `DataTable` of this client's orders from the hook the Orders page reads (`useOrders()` / `useOrderBook()`), scoped by `ordersFor(me, …)`, columns order number, property, product, stage, due (ET); a row opens the order. Invoices and Statement: today's components on the new kit, seed only as today (the server tab list leaves them out). Rates and turnaround: prices (seed) or rates (server), the promised turnaround, order prefixes, as three cards using `Card padded` (carry: `ClientPrefixes.tsx:55` and the Prices tab sit 8 px left). Contacts and notes: `ClientContacts` (ruling 6) with `ActivityFeed` and, when a lead is linked, `Composer`.

- [ ] **Step 2: Prospect page.** `ProspectBody`: `PageHead` with the company, a sub line "Prospect · <stage>" with place, owner and worth (worth only with `pricing`), actions **Mark lost** and primary **Make a client**. Left: Activity, a `Composer` with a kind choice (Note, Call, Email, Meeting where the path keeps a kind; seed keeps notes only, so no choice there) and the line "Adding one restarts the 14-day follow-up clock.", then `ActivityFeed`. Right: **Where it stands** (a `Seg` of New, Contacted, Interested, Not now, with "Won and lost are the two buttons at the top."; last contact and when it counts as gone quiet; deal value; flag for follow-up) and **Contacts**. Make a client on seed: set the stage to `won` with `updateLead`, then today's `editClient(undefined, clientDraft(lead), (next) => convertLead(me, leadId, next))`; if the dialog is cancelled the stage goes back. On the server: today's `WinModal` and `writes.win`. Afterwards a toast "<name> is a client now" with **Open the client page**. Mark lost: `useConfirm` with `loseSpec`'s reason field (a reason is required: "Write the reason to continue."), then `loseLead` / `writes.lose`; a lost prospect shows a `Banner` with the reason and **Reopen as a prospect**. A lead that is already a client shows a `Banner` linking to the client and no Make a client button.

- [ ] **Step 3: Gates, review, commit.** Review as admin and Sales, both paths. Check: Review Focus 1 on Make a client (double click; a refused client code keeps the dialog open with its sentence); `/clients/MGR?tab=Prices` opens Rates and turnaround; Edit then Cancel leaves the facts as they were; a staff member's route refusal; no `$` for a role without `pricing`.

```bash
git add web/src web/scripts
git commit -m "Rebuild the client page and the prospect page"
```

### Task 7: Billing as a monthly checklist

**Files:**
- Create: `src/features/business/invoicing/{BillingPage.tsx,billingSteps.ts,BillingSteps.tsx,ServerBilling.tsx}`
- Modify: `ToBill.tsx`, `Ageing.tsx`, `InvoiceMatrix.tsx`, `invoiceView.ts`, `ServerInvoiceForms.tsx`, `src/app/router.tsx` (`/billing` search keys `m`, `view`), `src/features/insight/reports` only to link Client × month if it is already a report there
- Delete: `InvoicingPage.tsx`, `ServerInvoicing.tsx`

**Interfaces:**
- Produces, `./billingSteps`:
  ```ts
  export type BillStep = 'bill' | 'issue' | 'send' | 'pay' | 'overdue'
  export interface BillingFacts { bill: number; issue: number | null; send: number | null; pay: number; overdue: number }
  export function billingSteps(f: BillingFacts): { id: BillStep; state: StepState; count: number }[]
  export type BillingView = 'month' | 'invoices' | 'unbilled' | 'owed'
  export function billingView(asked: string | undefined): BillingView
  ```
  A `null` count leaves that step out (ruling 1). A step with count 0 is `done` when no earlier step has rows, else `todo`; the first step with rows is `now`; later steps with rows are `todo` (ruling 2). `billingView` reads the old tab names: `To bill` and `Unbilled` answer `unbilled`, `Ageing` answers `owed`, `Invoices` answers `invoices`.
- Consumes: `Steps`, `billableOrders`, `draftFor`, `issueInvoice`, `sendInvoice`, `recordPayment`, `ageing`, `statementOf` (seed); `useInvoiceData`, `useInvoiceWrites()` (`draft`, `issue`, `void`, `pay`, `credit`, `csv`) (server).

- [ ] **Step 1: Write `billingSteps.ts`.**

- [ ] **Step 2: Write the page.** `PageHead title="Billing"`, sub "<Month> · work your way down. Each line has one thing to do.", a month `Select` (ET) kept in `?m=`, the primary is the `now` step's bulk action ("Draft all N invoices", "Issue all drafts", "Send all issued") or none, `more`: Export invoices as CSV, New invoice for one client, Client by month (Reports). `Tabs`: This month, All invoices, Unbilled orders, Who owes what, kept in `?view=`. This month: a figure strip (orders sent in the month, invoiced, paid, past due from earlier) and `Steps label="Billing for <month>"` from `billingSteps`, each step's `text` and `body` from the mockup's copy (`To bill`: clients ready to bill, each row with its order count, amount and **Draft**, and under "Cannot be billed yet" the clients with an order that has no price and a **Set the price** link to the client's Rates tab; `issue`: drafts with **Open**; `send`: issued and not sent, with **Send**; `pay`: out for payment with **Record payment**; `overdue`: past due with **Email the statement** on seed). Rows inside a step are a `List` of `ListItem`s, not a table. All invoices: today's invoice `DataTable` with its filters. Unbilled orders and Who owes what: today's `ToBill` and `Ageing` on the new kit (the server shows Who owes what from its invoices with status `overdue` and the outstanding of each; if the server data cannot give the age buckets, the tab is left out there). A month with nothing to do shows `Empty good` "October is fully drafted" with the mockup's sentence.

- [ ] **Step 3: Server screen.** `ServerBilling.tsx` passes the server's facts and writes into the same step and tab components (`BillingSteps.tsx` holds the shared drawing). Record payment and Credit note stay today's dialogs (`ServerInvoiceForms.tsx`).

- [ ] **Step 4: Gates, review, commit.** Update `scripts/flows-billing.mjs` and `scripts/smoke.mjs` for the renamed tabs and buttons. Review as admin and Accounts on both paths, and as staff (the refusal). Check: Review Focus 1 on Record payment and on a bulk action; Review Focus 2 with an empty month and the latest month; `/billing?tab=Ageing` opens Who owes what; a part payment keeps the invoice under `pay` with what is still owed; the step's `<li>` takes focus after its action.

```bash
git add web/src web/scripts
git commit -m "Turn billing into a monthly checklist"
```

### Task 8: The invoice, on paper

**Files:**
- Create: `src/features/business/invoicing/{InvoicePage.tsx,InvoiceSheet.tsx}`
- Modify: `invoiceView.ts`, `ServerInvoiceDetail.tsx`, `src/app/router.tsx` (new route `/billing/$invoiceId`, search `client`, `m`), `src/app/trail.ts`, `shared/editors/invoices/{InvoicePeek.tsx,useInvoiceActions.tsx}` (their Open goes to the page)

**Interfaces:**
- Produces, `./invoiceView`:
  ```ts
  export type InvoiceState = 'draft' | 'issued' | 'sent' | 'part' | 'paid' | 'credited' | 'void'
  export interface InvoiceWays { issue: boolean; send: boolean; pay: boolean; credit: boolean; void: boolean }
  export function invoiceTrack(state: InvoiceState, ways: InvoiceWays): { label: string; state: TrackState }[]
  export function invoiceActions(state: InvoiceState, ways: InvoiceWays): { primary: 'issue' | 'send' | 'pay' | null; more: ('credit' | 'void' | 'csv' | 'client')[] }
  export function invoiceMark(state: InvoiceState): 'DRAFT' | 'VOID' | undefined
  ```
  `ways` is what the path can do: seed `{ issue, send, pay }`, server `{ issue, pay, credit, void }`, each also needing the person's capability. The track is Draft → Issued → Sent → Paid with Sent left out when `ways.send` is false. `primary`: draft → `issue`; issued → `send` if the path sends, else `pay`; sent and part → `pay`; paid, credited, void → `null`.
- Consumes: `Paper`, `PaperHead`, `Track`, `ActivityFeed`, `InvoiceLines`, Task 7's dialogs.

- [ ] **Step 1: Write the page.** `/billing/$invoiceId`; on seed `invoiceId` `draft` with `client` and `m` is the unsaved draft from `draftFor()`. `PageHead` with parent Billing, the title ("Draft invoice for MGR", "Invoice INV-2026-0901"), a sub line of client, month, order count and amount, the one primary from `invoiceActions`, the rest in `more`. Then `Track`, a `Banner` for the state from the mockup's copy ("This is a draft. MGR cannot see it and nothing is owed yet…", "This draft was voided…", "Nothing more can be done to this invoice"), `Paper mark={invoiceMark(state)}` holding `InvoiceSheet` (company, "Invoice" and its number or "no number until it is issued", Bill to, For, Issued · due (ET), the lines, the total, the terms line), and beside it **Money on this invoice** (`KeyValues`: amount, paid, credited, owed) and **What happened** (`ActivityFeed`). An unknown id shows `NotFoundRecord`.

- [ ] **Step 2: Server screen.** `ServerInvoiceDetail.tsx` stops being a modal and renders the same page from `useInvoiceDetail(id)`; Void asks for a reason (`useConfirm` with `loss`), Credit note opens its dialog.

- [ ] **Step 3: Gates, review, commit.** Review as admin on both paths. Check: the DRAFT and VOID marks sit under the text and the sheet is read as "This is a draft."; Review Focus 1 on Issue; after Issue on seed the address becomes the issued invoice's and Back does not re-issue; print preview shows the sheet dark on white with no mark over the figures; the sheet at 390 px scrolls inside itself, not the page.

```bash
git add web/src web/scripts
git commit -m "Give the invoice its own page"
```

### Task 9: Payroll as a monthly checklist

**Files:**
- Create: `src/features/hrms/payroll/payrollSteps.ts`, `src/features/hrms/payroll/PayrollSteps.tsx`
- Modify: `PayrollPage.tsx`, `payrollView.ts`, `tabs/{RunTab,RegisterTab,CostTab}.tsx`, `Leaver.tsx`, `ClaimsQueue.tsx`, `server/{ServerPayroll,RunPanel,RegisterPanel,CostPanel,LeaversPanel}.tsx`, `src/app/parts.ts` (the `run` part's label)
- Delete: `runSteps.ts`

**Interfaces:**
- Produces, `./payrollSteps`:
  ```ts
  export type PayStep = 'attendance' | 'figures' | 'review' | 'approve' | 'publish' | 'bank'
  export type PayStage = 'open' | 'figured' | 'approved' | 'published'
  export function stageOfSeed(state: RunState): PayStage
  export function stageOfServer(status: string | undefined): PayStage
  export function payrollSteps(stage: PayStage, reviewed: boolean): { id: PayStep; state: StepState; keep: boolean }[]
  ```
  Seed: `draft` → `open`, `locked` → `figured`, `approved` → `approved`, `paid` → `published`. Server: no run → `open`, `draft` → `figured`, `approved` → `approved`, `published` → `published`. Steps: `open` → `attendance` now. `figured`, not reviewed → `attendance`, `figures` done, `review` now. `figured`, reviewed → `review` done with `keep`, `approve` now. `approved` → `publish` now. `published` → all done, `bank` with `keep`.
- Consumes: `Steps`, `setRunState`, `recoverForRun` (seed); `usePayrollWrites()` `createRun`, `deleteRun`, `adjust`, `approve`, `publish`, `bank`, `ecr`, `esi` (server).

- [ ] **Step 1: Write `payrollSteps.ts`** and move the tab names in `payrollView.ts` to This month, Register, Cost and filings, People leaving, with the old names (`The run`, `Cost and statutory`, `Leavers`) still read from `?tab=`.

- [ ] **Step 2: Write the page.** `PageHead title="Payroll"`, sub "<Month> · N people · pay day <date>", the month picker, the primary is the `now` step's action, `more`: Add an adjustment (refused with its sentence once approved), Export the register as CSV, Pay settings (`/settings/pay`), Start over (seed: back to `draft` while not approved; server: `deleteRun` on a draft; after approval the item is disabled with "An approved month cannot be reopened. Correct it with an adjustment next month."). This month: the figure strip (on the payroll, gross, deductions, net) and `Steps` with the mockup's titles and texts. Step actions: `attendance` **Lock attendance** (seed: today's `lockRun` confirm; server: **Start the run**, `createRun`); `figures` none, its text says for how many people and when; `review` body lists today's checks (no bank account, unpaid days, a leaver's loan balance, claims) as `List` rows each with its one fix link, and **Finish the review** sets the page's `reviewed` state (ruling 3); `approve` **Approve payroll**, today's confirm with the typed name; `publish` **Publish payslips**, today's confirm, and a link "See the payslips" to `/payroll?part=payslips`; `bank` body: **Get the bank file** and the statutory files, each behind today's step-up on the server. Register, Cost and filings and People leaving are today's tabs on the new kit; Register rows open the payslip. A line under the figures: "The rules behind these figures are in Settings › Pay settings."

- [ ] **Step 3: Server screen** through the same `PayrollSteps.tsx` with the server's stage and writes.

- [ ] **Step 4: Gates, review, commit.** Update `scripts/flows-hr.mjs` and `scripts/smoke.mjs` for the renamed tabs and buttons. Review as admin and HR on both paths, and as staff (the refusal that points to My pay). Check: Review Focus 1 on Approve and Publish; Review Focus 2 with a month that has no run and one that is paid; reload during review returns to Review and loses nothing that was written; a person with no bank account is named under Review and left out of the bank file; `/payroll?tab=Leavers` opens People leaving.

```bash
git add web/src web/scripts
git commit -m "Turn payroll into a monthly checklist"
```

### Task 10: Payslips and the payslip, with its DRAFT mark

**Files:**
- Modify: `src/features/hrms/payslips/{PayslipsPage.tsx,tabs/ThisMonthTab.tsx,tabs/OnePersonTab.tsx,detail/PayslipDetailPage.tsx,detail/PayslipParts.tsx,server/ServerPayslips.tsx,server/ServerPayslipDetail.tsx,payslips.ts}`

**Interfaces:**
- Produces, `./payslips`:
  ```ts
  export function payslipMark(run: 'none' | 'draft' | 'approved' | 'published', own: boolean): 'DRAFT' | undefined
  export function payslipNote(run: 'none' | 'draft' | 'approved' | 'published'): string | null
  ```
  `DRAFT` until the run is published. `payslipNote` is the banner's sentence: "still being reviewed: figures can change, nothing is paid, and <name> cannot see this yet" / "approved but not published" / `null`. A person never sees their own unpublished payslip: `own` with an unpublished run keeps today's refusal, so the mark is only ever seen by the people who run payroll.
- Consumes: `Paper`, `PaperHead`, `amountInWords`, today's downloads (`usePayslipDownloads`, `server/downloads.ts`).

- [ ] **Step 1: The payslip.** `PageHead` with parent Payroll (or My pay for one's own), title "Payslip" or "Payslip (draft)", sub "<name> · <month>", actions CSV and **Print or save as PDF**. The banner from `payslipNote` with **Back to the run**. `Paper mark={payslipMark(…)}`: `PaperHead` with the company and "Payslip for <month>" and Net pay at the side; who (name, department, role); days (in the month, working, paid leave · unpaid); Earnings and Deductions side by side, stacked under the paper's own narrow width; Net pay with its words; reimbursed on top; paid to the account ending ••••; paid by the company on top; year to date; and "How these figures were arrived at" as a `Card collapsible`. Amounts are `₹` in the mono face, right-aligned. Both paths render the same parts from `PayslipParts.tsx`.

- [ ] **Step 2: The payslips part.** This month and One person on the new kit: one `PageHead` (the host draws the Payroll / Payslips switch above it), the month picker, the `DataTable` of people with net pay, a row opens the payslip.

- [ ] **Step 3: Gates, review, commit.** Review as admin on both paths and as staff for their own payslip. Check: the mark shows on a locked month's payslip and is gone after Publish; staff opening `/payslips/<their id>?m=<unpublished month>` get today's refusal; print preview is dark on white with the mark behind the figures; the figures on the payslip equal the Register row; at 390 px Earnings stack over Deductions.

```bash
git add web/src web/scripts
git commit -m "Print the payslip on paper with a draft mark"
```

### Task 11: People

**Files:**
- Create: `docs/redesign/ui-2026-11/mockups/people.html`, `src/features/configure/people/{PeoplePage.tsx,peopleRows.ts}`
- Modify: `src/app/router.tsx` (the `/people` import; search `add`, `view`)
- Delete: `src/features/configure/company/PeoplePage.tsx`, `src/features/configure/company/tabs/StaffTab.tsx`

**Interfaces:**
- Produces, `./peopleRows`:
  ```ts
  export type PeopleView = 'active' | 'in' | 'away' | 'disabled' | 'all'
  export interface PeopleRow { id: string; name: string; sub: string; dept: string; role: string; shift: string; state: 'in' | 'break' | 'off' | undefined; stateWord: string; load: string | null; disabled: boolean }
  export function peopleRows(staff: readonly Person[], at: Date, loads: DayLoads): PeopleRow[]
  export function inPeopleView(row: PeopleRow, view: PeopleView): boolean
  ```
  Built from what `StaffTab` works out per row today (`availOn`, `loadOf`, `roleName`), once for the list. The server screen maps its staff book to the same row.

- [ ] **Step 1: Mockup (Fable).** `people.html` (ruling 13): the list at 1440 and as cards at 390, for the admin and HR; views Active, In now, Away today, Disabled, All; a Department facet; primary **Add a person**; `more`: Import people from a CSV file, Export the list, Departments (`/settings/departments`). The reviewer of this task approves the mockup before Step 2.

- [ ] **Step 2: Build the page** to the mockup: `PageHead title="People"` with the sub "Everyone who signs in. Open a person for their record, pay details and access.", a `DataTable fill mobile="cards"` with `QuickViews`, the Department `Combobox facet`, columns Name (`Avatar state`, the id line under it), Department, Role, Shift (IST), Today (the state as a word, and the load only where it is shown today), and a pinned `RowActions` (Edit, Disable or Enable, each with its refusal). A row opens `/people/$personId`. `?add=staff` opens the add form as today. `emptyText`: "Nobody matches. Clear the filters, or add a person."

- [ ] **Step 3: Gates, review, commit.** Review as admin and HR on both paths, and as a lead (the route's refusal). Check: no pay figure anywhere on the list; import and export still work; a disabled person shows only under Disabled and All; the phone cards carry the name, department, state and the actions.

```bash
git add docs/redesign/ui-2026-11/mockups/people.html web/src web/scripts
git commit -m "Give People its own page"
```

### Task 12: The person page, as an admin sees it

**Files:**
- Modify: `src/features/configure/people/detail/{PersonDetailPage.tsx,PersonHead.tsx,PersonOverview.tsx,PersonPay.tsx,PersonStatutory.tsx,PersonAccessTab.tsx,PersonLifecycle.tsx,PersonOnboarding.tsx,PersonModals.tsx,personDetail.ts}`

**Interfaces:**
- Consumes: `personAccess(viewerId, personId, can)` unchanged; `StepUp` (`shared/editors/StepUp.tsx`) for a reveal; step 5's tabs for Work and Quality, which this task does not redraw.
- Produces, `./personDetail`:
  ```ts
  export function recordGaps(person: Person): { have: number; of: number; missing: string[] }
  ```
  From the fields `PersonOnboarding` counts today.

- [ ] **Step 1: Rebuild the admin's cards** to the mockup's Person screen: the head (`Avatar big state`, name, "Checked in" in words, department · role · employee id, primary **Edit**, `more`: Record leaving, Disable, Reset password, Sign out everywhere, each with its refusal and only where it exists on the path); **Work** as `KeyValues` (department, role with "see what it allows" to `/roles/$roleId`, shift in IST, daily target, joined, employment, work email, reports to); **Pay and identity** hidden until **Show**, which runs today's step-up and reveal rules unchanged, with the line saying it is logged; **Contact** behind `personAccess().personal`; **Record** ("8 of 9 details are in. Missing: ESIC number.") from `recordGaps`; **Access** (role, second role, last signed in with its zone); **Elsewhere**: links to this person in Team time, Reports and Payroll. Edit opens today's staff form. Tabs stay gated exactly as `personAccess` gates them.

- [ ] **Step 2: Gates, review, commit.** Review as admin, as a lead and as the person themselves, on both paths. Check: a lead sees no pay, identity, address or Access; the person sees their own record and no Edit; Show asks once and hides again as today; `/staff/<id>` still lands here; an unknown id shows `NotFoundRecord`.

```bash
git add web/src web/scripts
git commit -m "Rebuild the person page for admins"
```

### Task 13: Team time

**Files:**
- Create: `docs/redesign/ui-2026-11/mockups/team-time.html`
- Modify: `src/features/hrms/attendance/{AttendancePage.tsx,ServerAttendance.tsx,attendanceTabs.ts,tabs/TodayTab.tsx,tabs/RosterTab.tsx,tabs/MonthTab.tsx,tabs/LateTab.tsx,server/TeamToday.tsx,server/RosterPanel.tsx,server/MonthPanel.tsx,server/LatePanel.tsx}`
- Delete: `server/ApprovalsTab.tsx` and `tabs/Conversations.tsx` if step 5 left them with no caller

**Interfaces:**
- Produces, `./attendanceTabs`: `TEAM_TABS = ['Today', 'Roster', 'Month', 'Late marks']`, and `attendanceTab(t)` still answers for the old names (`By month`, `This month`, `Patterns` → `Month`; `Late logins` → `Late marks`; `Approvals` → `Today`).

- [ ] **Step 1: Mockup (Fable).** `team-time.html` (ruling 13): Today (who is in, on a break, away, not in yet, each a word and an `Avatar state`, with the flags that need a look and a link "N waiting in Approvals"), Roster (the week by person, shifts in IST), Month (days worked, paid leave, unpaid, export; absence patterns below), Late marks. The reviewer approves it before Step 2.

- [ ] **Step 2: Build both paths** to the mockup: `PageHead title="Team time"`, sub with the date and "All times IST", `Tabs`, `more`: Export the month, Who is off (the address `movedTo` gives `/leave/calendar`), Rules (Task 3's link). Decisions are not made here: a waiting correction or overtime shows as a count that opens `/approvals`. The server screen keeps `needs={['attendance.punch']}` and the route keeps `RequireCap cap="all"` (ruling 9).

- [ ] **Step 3: Gates, review, commit.** Update `scripts/flows-hr.mjs` for the renamed tabs. Review as admin and a lead on both paths. Check: no ₹ anywhere; every time has `IST`; `/time?tab=Late%20logins` opens Late marks; the month export still downloads; nothing on the page approves or declines.

```bash
git add docs/redesign/ui-2026-11/mockups/team-time.html web/src web/scripts
git commit -m "Rebuild Team time"
```

### Task 14: Petty cash

**Files:**
- Create: `docs/redesign/ui-2026-11/mockups/petty-cash.html`
- Modify: `src/features/hrms/petty-cash/{PettyCashPage.tsx,PettyLedger.tsx,PettyCounts.tsx,petty.ts,forms/EntryForm.tsx,forms/CountForm.tsx,server/ServerPetty.tsx}`

**Interfaces:**
- Produces, `./petty`: `pettyGlance(entries, counts, box): { inBox: number; spentThisMonth: number; lastCount: Date | null; short: number | null }`, the figures the head shows, from what the page works out inline today.

- [ ] **Step 1: Mockup (Fable).** `petty-cash.html` (ruling 13): a figure strip (in the box now, spent this month, last counted with its date in IST, short or over at the last count), the ledger, the counts, primary **Add an entry**, second **Count the box**, `more`: Export, Rules (`/settings/petty`). The reviewer approves it before Step 2.

- [ ] **Step 2: Build both paths** to the mockup: the ledger a `DataTable` (date IST, what for, who, in, out, balance; `num` columns; a totals `footer`), the counts a second table or a `Tabs` view as the mockup decides, entry and count as today's dialogs with their refusals in `FormAlert`. Amounts are `₹`.

- [ ] **Step 3: Gates, review, commit.** Review as admin and Accounts on both paths, and as staff (the refusal). Check: an entry that would take the box below zero is refused with today's sentence inside the dialog; a count that is short shows the shortfall as a word and a figure, not colour alone; the settings card is gone and Rules opens the section.

```bash
git add docs/redesign/ui-2026-11/mockups/petty-cash.html web/src web/scripts
git commit -m "Rebuild Petty cash"
```

### Task 15: My profile

**Files:**
- Create: `docs/redesign/ui-2026-11/mockups/my-profile.html`, `src/features/configure/people/MyProfilePage.tsx`
- Modify: `src/app/{router.tsx,TopBar.tsx,trail.ts,palette.ts}`, `src/features/configure/people/detail/personDetail.ts` (export what the page reuses)

**Interfaces:**
- Consumes: `useSession()` (`me`, `account`), `contactRows(person, true)`, `shiftOf`, `roleName`.
- Produces: the route `/me/profile` (no search keys).

- [ ] **Step 1: Mockup (Fable).** `my-profile.html` (ruling 13), for staff at 1440 and 390: the person's name and `Avatar big`; **About me** (department, role, shift in IST, joined, work email); **Contact** (mobile, address, emergency contact); **Documents**, only if the record holds any today; **Elsewhere**: My time, My pay, Security, Appearance; and one line: "To change a detail, ask <the admin's name>." The reviewer approves it before Step 2.

- [ ] **Step 2: Build it,** read-only (ruling 12), as `KeyValues` cards. On the server, an account with no staff record shows the account's name and email and the sentence "Your account is not linked to a staff record yet." The account menu's **My profile** goes to `/me/profile`; an admin still reaches their own record through People. The trail shows `My profile`; the palette lists it for everyone.

- [ ] **Step 3: Gates, review, commit.** Update `scripts/journeys.mjs` (it walks the account menu). Review as staff, lead and admin on seed, and as an account without a staff record on the server. Check: no pay, bank or statutory number on the page; nothing is an input; every link opens for the role.

```bash
git add docs/redesign/ui-2026-11/mockups/my-profile.html web/src web/scripts
git commit -m "Add a personal My profile page"
```

### Task 16: Notification preferences

**Files:**
- Create: `docs/redesign/ui-2026-11/mockups/notifications.html`, `src/shared/editors/NoticePreferences.tsx`, `src/features/configure/settings/NotificationsSection.tsx`
- Modify: `src/app/{NoticePanel.tsx,TopBar.tsx,settings.ts}`

**Interfaces:**
- Produces, `@/shared/editors/NoticePreferences`: `export function NoticePreferences(): ReactNode`, today's `Preferences` from `NoticePanel.tsx` moved as it is (`usePreferences`, `useNoticeWrites().prefer`, `preferenceChange`), so the bell and the section draw one thing.

- [ ] **Step 1: Mockup (Fable).** `notifications.html` (ruling 13): one row per kind of notice with its plain name, an In the app switch and an Email switch, the line "Choose where each kind of notice reaches you." and, on seed, the one sentence of ruling 11. The reviewer approves it before Step 2.

- [ ] **Step 2: Build it.** Move `Preferences` to `NoticePreferences.tsx` and restyle it to the mockup (each switch named "<kind>, in the app" / "<kind>, by email"; a failed change shows its sentence above the list and puts the switch back). `NotificationsSection` renders it on the server and, on seed, the sentence: "On demo data every notice shows in the bell. Your choices are kept once the company is on the server." Add the `notifications` row to `SECTIONS`. The account menu's **Notifications** goes to `/settings/notifications`.

- [ ] **Step 3: Gates, review, commit.** Update `scripts/journeys.mjs` (Notifications no longer opens a dialog). Review as staff on both paths. Check: staff see the You group only, with Appearance and Notifications; a switch flips once per press while the write is pending; the bell's Preferences view is the same list.

```bash
git add docs/redesign/ui-2026-11/mockups/notifications.html web/src web/scripts
git commit -m "Put notification preferences in Settings"
```

### Task 17: Role page, Sign-in and Security: restyle check

A check against the mockup's Role, Sign-in and Security screens; change only what differs.

**Files:**
- Modify (only where the check finds a difference): `src/features/configure/company/detail/RoleDetailPage.tsx`, `src/shared/editors/{RoleGrid,RoleSwitches}.tsx`, `src/features/auth/sign-in/*.tsx`, `src/features/auth/security/SecurityPage.tsx`, `src/styles/index.css` (`.si-*`, `.so-*`)

- [ ] **Step 1: Role page.** Crumb `Settings › Roles and access › <role>`; the role's one-sentence description under the title; the switches grouped as today; **Who holds it** as a `List` of people with **Add**; changes held in `useDraft` with a `DraftBar` reading "You have unsaved changes on the <role> role." No "What the menu shows" (ruling 10).

- [ ] **Step 2: Sign-in.** Walk the four states the mockup draws (Welcome back, Choose a company, Check your email with its six boxes and its error line, signed in). Fix the carry: "Keep me signed in" is a 44 px row on touch and no neighbour's target overlaps it. The code boxes paste a whole code, and a wrong code says "That code did not match, or it has expired. Check the newest email, or send a new code."

- [ ] **Step 3: Security.** The page is the person's own: sub "Where <name> is signed in, and every sign-in for the last 90 days. Only you see this page.", actions **Change password** and **Sign out everywhere** (`destructive`, confirmed), **My devices**, **My sign-in history** (a `DataTable`, times with their zone), and for a person shown the `security` section the `Banner` "Looking for the whole company?" with **Open it** to `/settings/security`.

- [ ] **Step 4: Gates, review, commit.** Review signed out at 1440 and 390 in `day`, `night` and `contrast`; Security as staff and admin on the server (seed has no Security item). Check: the sign-in form has one filled button per state and its errors are read out; Escape and Back behave as before; a role with unsaved switches asks before leaving.

```bash
git add web/src web/scripts
git commit -m "Bring the role page, sign-in and Security to the new look"
```

### Task 18: Write the rules down

**Files:**
- Modify: `web/CLAUDE.md`, `docs/STATUS.md`, `TASKS.md`

- [ ] **Step 1: Rewrite what this step made untrue in `web/CLAUDE.md`.** Invariant 2: `HuePicker` joins the pieces; `Sections` is gone and `SettingsLayout` is the one Settings page; the list of callers of `Steps`, `Paper`, `ActivityFeed`. Invariant 3: the table of server screens with their new file names (`ServerBilling`, the invoice page, the section files). Section 7: a new paragraph "Settings is a table": `SECTIONS` in `src/app/settings.ts`, why it lives in `app/` (a feature may not import a feature), the section contract, how a daily screen links to its rules, and that `Shown when` copies the section screen's own gate; the leads screens now live in `business/clients`; the palette sentence (sections, Add prospect). "Keyboard, theme and phones": the account menu's My profile and Notifications targets. The `useDraft` sentence lists every panel that now uses `DraftBar`.

- [ ] **Step 2: Update `docs/STATUS.md` and `TASKS.md`:** step 6 done, step 7 next, and the open points for the owner: rulings 1, 3, 4, 9 and 11 above, each in one line with what it costs if the owner wants otherwise. Add ruling 9 to `docs/open-decisions.md` under decision 24 if it is not there.

- [ ] **Step 3: Gates and commit.** `npm run lint && npm run typecheck && npm run build`.

```bash
git add web/CLAUDE.md docs/STATUS.md docs/open-decisions.md TASKS.md
git commit -m "Record the business, people and settings screens"
```

---

## Carried in from earlier ledgers

| Carry | Where it is closed |
| --- | --- |
| Hand-padded `px-4` inside unpadded cards sits 8 px left (`ClientPrefixes.tsx:55`, client Prices tab, Workflow stages) | Tasks 2, 6 |
| Board card open link is 286×24 on touch | Task 5 (the prospects board) |
| List/Board `Seg` 36 px at 420 on `/leads`; `/clients` "Show inactive" under 44 px | Task 5 |
| "Keep me signed in" 22 px on touch | Task 17 |
| A new container collapses in a shrink-to-fit parent (`.tf-set` is one) | Task 1: `SettingsLayout` sits in a stack, never in a flex row without `flex: 1` |
| Company tab switches still navigate to old paths, so the redirect remounts | Task 1: every `to: '/company'` is rewritten |
| `trail.ts` names for `/settings/*` | Task 1 |
| Team time and an HR role without `all` | not closed: ruling 9, owner's |

## Carry → step 7 (tests and scripts, not written here)

- `tests/domain`: `billingSteps`, `payrollSteps` (every stage, reviewed or not), `invoiceTrack` / `invoiceActions` for each state and path, `clientRows` / `inView`, `clientTab` and `billingView` and `attendanceTab` on the old names, `sectionsFor` / `sectionOf` per role on both paths, the new `movedTo` rows, `loanPolicy` (`bodyOf` on a letter, a negative, 50 → 5000), `payslipMark`.
- `tests/repo`: `gallery.test` knows `HuePicker`; `kitGuard` covers `.tf-hue`; `contrast.test` holds each hue's swatch and tick in every theme.
- Scripts to run for the first time since their edits: `smoke`, `journeys`, `check:pricing`, `flows:billing`, `flows:hr`, `flows:setup`, `budget` (every section is its own lazy chunk; initial JS stays under 260 KB).
- The five Review Focus lines, each as a journey.
