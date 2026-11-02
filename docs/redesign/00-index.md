# Title CRM — redesign knowledge pack

This pack is the brief for a full UI redesign in Claude Design. It documents what the
product does today: every screen, data element, action, rule, refusal and state. The
visual language changes to the Titleflow design system (`titleflow-design-system/`: teal brand,
Manrope, forest sidebar). The logic and copy do not change unless a file in this pack flags it as
an open question.

## How to use it

1. Read this index, then `70-flows.md`, which follows the work across roles from start to finish.
2. Use the token mapping in `60-design-system.md` §1.12–1.15: old token → new token,
   old wrapper → `tf-*` component, status colours on the new palette, and the decisions
   (D1–D11) the new set forces on today's rules. Every colour, radius and shadow in the app
   comes from a token, so swapping tokens restyles the app without editing every screen.
   Open `titleflow-design-system/index.html` to see every token and component.
3. Redesign one navigation group at a time, using its file. The order matches the
   front end's migration order (`web/CLAUDE.md`, invariant 3).
4. Before calling a screen done, check its "must preserve" list and its states: empty,
   loading, error, refused, phone width, dark mode.

| File | Covers |
| --- | --- |
| `00-index.md` | Product, people, roles, navigation map, cross-cutting rules |
| `10-production-orders.md` | Dashboard, Orders (list, new, detail), My work, How I'm doing |
| `11-production-workflow.md` | Assignment engine, Order intake, Commitment report |
| `20-business.md` | Leads, Invoicing, Clients |
| `30-hrms.md` | Attendance, Leave, Payroll, Payslips, Recruitment, Petty cash, Loans |
| `40-reference-insight.md` | County coverage, Link monitor, Reports |
| `50-shell-auth-configure.md` | App shell, palette, shortcuts, sign-in, Company settings, Integrations, Onboarding, Staff, Platform |
| `60-design-system.md` | Tokens, components, patterns, formatting, accessibility; old → new mapping |
| `70-flows.md` | End-to-end journeys across roles |
| `prototype/` | The redesign as a clickable HTML prototype on mock seed data: open `prototype/index.html` in a browser. Switch between Staff, Lead and Company admin from the account chip; dark mode, Ctrl K search, phone layout |
| `titleflow-design-system/` | The new design system as delivered: `tokens.css`, `tokens.json`, `components.css`, `tailwind-shadcn-theme.css`, `index.html` |

## The product

One application for a US title-abstracting vendor. US clients (title companies, lenders)
send search orders. An offshore team in India works each order through a staged
pipeline. Leads assign the work, admins invoice the clients and run HR and payroll for
the team. Each company is a separate, isolated workspace (multi-tenant, with
row-level security in Postgres).

### Who uses it

| Persona | Role (built-in) | Seat | Lives in |
| --- | --- | --- | --- |
| Production staff (abstractor, typist, QC) | Staff: `own`, `qc` | Full shift working a queue, IST, INR | My work, Order detail, My payslips, How I'm doing, Leave, Attendance |
| Department lead | Lead: `own`, `all`, `assign`, `qc` | Hands out work, clears exceptions | Assignment, Orders, Commitment report, Leave approvals |
| Company admin | Company admin: everything except `override` | Owner/ops manager: clients, money, people | Dashboard, Invoicing, Leads, Payroll, Reports, Company |
| Platform operator | Outside the tenant | Runs the SaaS across companies | Platform, impersonation |
| Client (indirect) | none, no login | Sees invoices and delivered work in ET and USD | output of Invoicing / RTS |

Roles are editable; the capability is what matters, not the role name.

| Capability | Meaning |
| --- | --- |
| `own` | See orders assigned to them |
| `all` | See every order |
| `assign` | Assign work |
| `pricing` | See pricing and invoices; also gates payroll, payslips, petty cash, leads |
| `qc` | Enter QC ratings |
| `config` | Edit SLA, workflow, rules and link types |
| `people` | Manage staff, roles and departments |
| `export` | Export company data |
| `override` | Override a blocking rule. No role can hold it, by design |

Source: `web/src/data/org.ts` (`PERMS`, `ROLELIST`, `NAVPERM`), `web/src/domain/auth/permissions.ts`.

## Navigation map and gating

| Group | Item | Route | Needs |
| --- | --- | --- | --- |
| Production | My work | `/mywork` | shown only to people **without** `all` |
| | My payslips | `/mypay` | shown only to people **without** `pricing` |
| | How I'm doing | `/myperf` | person belongs to at least one department |
| | Dashboard | `/dash` | `all` |
| | Orders | `/orders` (+ `/orders/new`, `/orders/:id`) | none (scoped by `own`/`all`) |
| | Assignment | `/assign` | `assign` |
| | Order intake | `/intake` | `all` |
| | Commitment report | `/commitment` | none |
| Business | Leads | `/leads` (+ new, detail) | `pricing` |
| | Invoicing | `/billing` (+ `/clients/:code`) | `pricing` |
| HRMS | Attendance | `/attend` | `all` |
| | Leave | `/leave` (+ `/leave/calendar`) | none |
| | Payroll | `/payroll` | `pricing` |
| | Payslips | `/payslips` (+ `/payslips/:personId`) | `pricing` |
| | Recruitment | `/hiring` | `people` |
| | Petty cash | `/petty` | `pricing` |
| | Loans & advances | `/loans` (+ new, detail) | none at nav level (screen-level rules in `30-hrms.md`) |
| Reference | County coverage | `/counties` | none |
| | Link monitor | `/linkcheck` | none |
| Insight | Reports | `/reports` | `all` |
| Configure | Integrations | `/integ` | `config` |
| | Company | `/company` | `people` |
| Outside nav | Staff detail `/staff/:id`, Onboarding `/onboard`, Platform `/platform`, Security `/security`, Sign-in `/signin` and link pages (`/invite`, `/reset-password`, `/recover`, `/forgot-password`) | | |

A group with no visible items is hidden. The sidebar carries badges: past-due orders,
lead follow-ups, broken county links. Source: `web/src/shared/lib/navMenu.ts`,
`web/src/app/Sidebar.tsx`, `web/src/app/badges.ts`.

## Rules that hold on every screen

Each of these is a product rule. The redesign keeps all of them.

1. **The production seat comes first.** Staff spend a whole shift in a queue. Admin density must never make the screen harder for them to read.
2. **WCAG 2.2 AA is the minimum. Phone width is a real target.** No page scrolls sideways. Wide tables scroll inside their own container, with a pinned first column.
3. **Explain, don't hide.** Every exception, refusal and "late" says its cause and its fix. A refused action stays visible and says which capability is missing and who can grant it. Refusal copy follows one pattern: *"{Doing X} needs the "{cap}" capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability."*
4. **Rules are structural.** A rule is checked where the write happens, not only in the control. The UI disables or explains, and the server refuses anyway.
5. **One record, many views.** A personal view (My work, My payslips) and the company view read the same record, narrowed to the caller.
6. **Money and time carry their context.** Client side: USD and ET. Staff side: INR and IST. Every time on screen shows its zone. Staff never see a `$` (a CI journey checks this).
7. **Pinned clock.** All seed figures measure against Mon 3 Aug 2026, 5:30 PM. The design's numbers match the seed data, so mockups can use real figures.
8. **Tenant isolation.** Each company is separate. The switcher states that nothing is shared between companies.
9. **Nobody decides their own request.** "That request is yours, so someone else has to decide it."

## Order pipeline at a glance

Stages: **Search → Search QC → Typing → Typing QC → RTS (ready to send / final upload)**,
with **Doc Req** (chasing a missing document) as a side stage. Statuses add Upload,
Sent, Hold, Fee Approval, Eff Date, Clarification and Canceled. Each status has a colour
today (`STATUS` in `web/src/data/org.ts`). The new palette must give every status a
distinct, AA-legible colour (derived text tones in `60-design-system.md` §1.14). Full detail: `10-production-orders.md`, `11-production-workflow.md`.

## What is not in scope

- The backend (`backend/`) and its API contract (`contracts/openapi.yaml`) do not change for a redesign.
- Open business questions live in `docs/open-decisions.md`. Until the owner answers one, today's behaviour stays.
