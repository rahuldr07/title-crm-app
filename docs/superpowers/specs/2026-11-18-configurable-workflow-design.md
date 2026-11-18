# A workflow each company can edit: waiting statuses, department access, one QC score

Date: 18 Nov 2026. Status: agreed by the owner on 18 Nov 2026 for phases 1 to 4; not built. The
plan is `plans/configurable-workflow.md`; `plans/orders-redesign.md` is fitted to it.

The owner, 18 Nov 2026: "We will design a system where they can add and edit the stages, which
department can have which stage access, and whether a reason is required or not. Suggest all the
changes required — this is a heavy design and affects all."

It replaces the fixed rules the orders redesign was about to write into code
(`2026-11-17-order-page-redesign-design.md`, the per-stage waiting table of 18 Nov).

## 0. What the owner decided (18 Nov 2026)

Binding, and the starting configuration every company gets:

- Search and Search QC holders may set and lift Hold, Doc Req, Clarification, Eff Date and Fee
  Approval. Typing, Typing QC and RTS holders may set none.
- Fee Approval is an ordinary waiting status. Nobody approves a fee or a charge.
- Nothing is ever deleted: statuses (and, later, stages) are added, edited and retired.
- No follow-up date for now.
- QC is one score, 1 to 5, each with a word. A score at or under the defect line (3) is a defect
  and needs "What was wrong: field and page". Ratings made with three criteria take the least of
  the three; the three stay stored as history.

The questions this proposal asked are answered in section 7.

## 1. Where things stand

| Fact | Where it is fixed today |
| --- | --- |
| The five stages and their order | `Stage` enum in `backend/.../orders/rules.py`; `STAGES` in `assignment/rules.py` and `reports/rules.py`; check constraints on `order_stages`, `assignment_rules`, `order_ratings` |
| Which status belongs to which stage (WIP → Search, Upload → RTS) | `STAGE_OF_STATUS` in `orders/rules.py` |
| Which stage rates which | `CHECKED` / `RATED_STAGES` in `orders/rules.py` |
| Which department works a stage | the department's `code` equals the stage code (`assignment/rules.py`, `stage in p.departments`); the desk follows `departments.qc_of_department_id` |
| Who may set a waiting status | `own_move` in `orders/rules.py`: nobody but `orders.move` |
| Waiting statuses and their flags | `order_statuses` rows, already company data: `name`, `kind`, `position`, `pauses_clock`, `needs_reason` (`company/models.py`), edited at `POST /api/statuses/{id}/change` |
| QC | three criteria, `defect_threshold` 1–4 in `quality_settings`, `rating_required` |
| The web | `STAGES`, `CHECKS`, `WAITING` in `nextStep.ts`; `orderMoves.ts`; the seed uses other status codes than the server (`sq`, `tqc`, `docreq` against `search_qc`, `typing_qc`, `doc_req`), mapped in `clients.map.ts` |

What is already in our favour: statuses are company rows with flags; stage and status names are
already editable; every order carries its own five stage rows (`order_stages`), which is already the
record of the path it started on (answer 2).

## 2. The model (phases 1 to 4)

Three pieces of company configuration, one screen (Company › Workflow), the permissions that exist
(`settings.workflow.view` to read the editor, `settings.workflow.manage` to save).

### 2.1 Stages: fixed for now

The five stages, their order, which stage checks which (Search QC → Search, Typing QC → Typing) and
the last stage that uploads and sends (RTS) stay as the backend's constants. Tables that name a
stage keep the same five-value check constraint `order_stages` has. Names stay editable where they
are today.

### 2.2 Who works a stage, and who sees it

A grid of departments against stages. Each cell is one of:

| Access | Means |
| --- | --- |
| **Works** | Members can be assigned the stage (the assignment engine's pool and the `PersonPicker` list). Each stage needs at least one department that works it |
| **Sees** | Members see orders while they are on this stage, without holding them, and follow its workers on the desk (Team) |
| none | Today's rule: you see an order only once a stage of it is yours |

Seed (answer 4): each of the five departments **works** the stage with its code; Search QC **sees**
Search and Typing QC **sees** Typing (from today's `qc_of_department_id`); nobody else sees more.
The desk's "people I check" reads the grid in place of `qc_of_department_id`, which stays in the
table, unread, until the stages become editable.

Leads (`orders.view.all`, `assign.manage`, `orders.move`) are unchanged by the grid.

### 2.3 Waiting statuses

The exception rows of `order_statuses`, grown into an editor.

| Field | Meaning | Seed |
| --- | --- | --- |
| `name` | Printed name (exists) | Doc Req, Clarification, Eff Date, Hold, Fee Approval |
| `needs_reason` | A reason is required to enter it (exists) | on for all |
| `pauses_clock` | Stops the SLA clock (exists; edited in Company › SLA as today) | on for all |
| `waiting_on` | Default "waits on" in the form: client, county, lead | Doc Req: client; Clarification: client; Eff Date: county; Hold: lead; Fee Approval: client |
| `retired_at` | Nobody can enter it any more; orders on it stay until lifted; history keeps the name | — |

**Who may set and lift it, per stage.** A second grid, waiting statuses against stages. Each cell
is **Holder** (the person holding that stage), **Department** (anyone in a department that works
that stage, holding it or not; assumed — owner may change), or empty (leads only).

| Stage | Hold | Doc Req | Clarification | Eff Date | Fee Approval |
| --- | --- | --- | --- | --- | --- |
| Search | Holder | Holder | Holder | Holder | Holder |
| Search QC | Holder | Holder | Holder | Holder | Holder |
| Typing | — | — | — | — | — |
| Typing QC | — | — | — | — | — |
| RTS | — | — | — | — | — |

Leads may always set and lift any active status at any stage (answer 3). Whoever may set a status
at a stage may also lift it there and switch to another status that stage allows them. Recording a
charge never moves an order.

### 2.4 QC: one score

- **Fixed:** the scale is 1 to 5 and 1 is the worst; one score per rated stage; nobody rates their
  own work; a defect needs "What was wrong: field and page".
- **Configurable:** the five words (seed 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good;
  a company may rename them, assumed — owner may change) and the defect line (1–4, seed 3, already
  a setting).
- **History:** every three-criteria rating gets `score` = the least of the three, so every defect
  flag and count stays as it was; the three values stay stored. A new rating stores its score in
  the three criteria too, so every published figure keeps its meaning.

### 2.5 What an order follows when the workflow changes

The rules are live: names, reason required, who may set which waiting status, clock pause,
department access and QC words change behaviour from the next click, for every order, and every
save is in the audit log. The order's path cannot change in phases 1 to 4 (the stages are fixed),
and its own stage rows keep it when stages become editable (section 8).

### 2.6 Nothing is deleted

A waiting status is retired, never removed. Retired: nobody can enter it; orders on it stay until
someone lifts it as usual; its cells in the grid are kept, so reactivating it brings it back as it
was. The editor says how many open orders are on a status before it is retired.

## 3. Backend

### 3.1 Tables (each `company_table()` with RLS by `tenant_id`)

| Table | Columns | Note |
| --- | --- | --- |
| `waiting_rules` (new) | `status_id` (FK `order_statuses`), `stage` (the five-value check), `who` (`holder` \| `department`) | Unique (status, stage); no row = leads only |
| `stage_access` (new) | `stage`, `department_id` (FK `departments`), `access` (`works` \| `sees`) | Unique (stage, department) |
| `workflow_settings` (new, one row) | `version` (bigint, bumped by every save), `scale_words text[]` (five) | The version is the editor's optimistic lock |
| `order_statuses` (grown) | `waiting_on`, `retired_at` | Rows are never deleted |
| `order_waits` (new, redesign B3 without `follow_up_on` and `detail`) | `order_id`, `status_code`, `from_status_code`, `reason`, `waiting_on`, `started_at`, `set_by_id`, `ended_at`, `ended_by_id`, `end_note` | One open row per order |
| `order_ratings`, `order_rating_revisions` (grown) | `score` | Section 2.4 |

All three new configuration tables live in the `company` module, which owns `order_statuses`;
`orders` and `assignment` read them through `company/__init__.py`.

### 3.2 Migrations (each squawk-clean, `NOT VALID` then `VALIDATE` for checks)

1. The configuration tables; `order_statuses.waiting_on` and `retired_at`; for every company the
   seed of 2.2 and 2.3; `install_workflow_defaults` and `install_staff_defaults` re-created so a
   new company gets the same.
2. Ratings: `score` = `least(accuracy, completeness, format)`, then not null.
3. `order_waits`, with an open row for every order on a waiting status now.

### 3.3 Rules (`rules.py` stays pure: it receives the configuration, it never loads it)

- `Status` gains `retired` and `waiting_on`; `allowed_targets` leaves retired statuses out and
  `move()` refuses one (`orders.status_retired`).
- `own_move(state, statuses, waits, to, mover)`: a holder, or a member of a department that works
  the stage where the cell says Department, may enter, switch or lift a waiting status only where
  the grid allows it at the stage; otherwise one step on. Refusals `orders.wait_not_at_stage`,
  `orders.waiting_on_status`, `orders.not_your_stage`.
- `rate()`: one score; the defect when the score is at or under the line.
- Assignment: the pool is people in a department that **works** the stage.
- `check_workflow(draft, saved)` in `company/rules.py`: no status dropped (`workflow.no_delete`),
  every grid cell names a waiting status, every stage has a department that works it, five distinct
  scale words.

### 3.4 API

| Call | Does | Needs |
| --- | --- | --- |
| `GET /api/workflow` | Waiting statuses, the waiting grid, department access, scale words, `version` | `orders.view` (every screen needs it) |
| `POST /api/workflow/change` | Saves the whole draft with `expected_version`; all-or-nothing; 409 `workflow.version_changed` when someone saved first | `settings.workflow.manage` |

A whole-document save is chosen over one endpoint per row because the rules span rows (every stage
worked, no status dropped). `POST /api/statuses/{id}/change` stays. Every contract change in phases
1 to 4 is additive: the new calls, `score` on ratings and figures, `waiting` on orders,
`waiting_on` on a move.

## 4. Web

### 4.1 Company › Workflow

Today's Workflow tab gains three cards, saved together with `DraftBar` ("N unsaved changes", Save;
a stale version shows the refusal and reloads):

- **Waiting statuses.** A row per status: name, reason required, waits on, open orders on it,
  Retire or Reactivate (no Delete anywhere). Under it the grid: stages across, statuses down, each
  cell a `Seg` of Holder · Department · Leads only.
- **Departments.** Departments down, stages across, each cell a `Seg` of Works · Sees · None.
- **QC.** The five words and the defect line; the sentence rule shown as fixed.

### 4.2 One reader

`useWorkflow()` / `currentWorkflow()` in `src/domain/company/workflow.ts`, over the company store
(seed) or `GET /api/workflow` (server), the same shape on both paths. It is keyed by the server's
status codes. The seed keeps its own codes for now: renaming them would touch the Commitment
report (`commitment.ts` reads `canc`), which stays untouched, so the existing mapping in
`clients.map.ts` is the one place the two meet.

| Place | Reads |
| --- | --- |
| `nextStep.ts` | The waiting grid (what a holder may set or lift) and the scale words |
| The order page's waiting form | Reason required and the default "waits on" |
| The QC panel | One `Seg` with the company's five words; the sentence field under the defect line |
| Orders board waiting lanes | Active waiting statuses only |
| **Commitment report** | **Not changed.** `look:guard` must still print 8 of 8 unchanged |

## 5. What else it touches

| Area | Change |
| --- | --- |
| Orders | Waits per the grid; `order_waits`; retired statuses refused |
| Assignment | Pool by works access |
| Desk and order visibility | Sees access |
| Quality | One score; figures gain the average score |
| Invoices, SLA, payroll | No change; charges are not tied to Fee Approval |
| Audit | Every save is in the audit log through the tables' triggers, with the command `workflow.change` |
| Docs | `ARCHITECTURE.md` (the three tables), `web/CLAUDE.md` (the reader), `backend/decisions/` when built |

## 6. Phasing, so the app works at every step

| Phase | Builds | Visible change |
| --- | --- | --- |
| **1. Configuration underneath** | The tables, seeded; `GET /api/workflow` | None |
| **2. Waits, access and one score** | `order_waits`; holder waits per the grid; works and sees; one QC score with history | Search and Search QC holders set and lift all five waiting statuses; QC gives one score |
| **3. Web reads the workflow** | `useWorkflow()` on seed and server; the screens in 4.2 read it | None beyond phase 2 |
| **4. Editor** | `POST /api/workflow/change`; Company › Workflow cards | Admins change these rules without a release |

How it fits the orders redesign: `plans/configurable-workflow.md` states the execution order of both
plans.

## 7. The questions, resolved

1. **How far should a company be able to change the pipeline?** Owner: rules first. Phases 1 to 4
   ship; the five stages stay fixed; adding, reordering and retiring stages comes later (section 8).
2. **Orders already in work when the workflow changes?** Owner: they keep the stages they started
   with; only the rules follow the live settings.
3. **"Department" may set a waiting status: anyone who works that stage, or only the holder?**
   Anyone in a department that works the stage, holding it or not; Holder is the separate option,
   and the seed uses Holder everywhere. Assumed — owner may change.
4. **Leads and the grid?** Owner: a lead may set any waiting status at any stage; the grid limits
   stage holders only.
5. **"Sees" access?** Owner: a grid of works and sees per stage, seeded so a QC department sees the
   stage it checks and every other department sees only its own.
6. **QC: may a company rename the five words, and must a defect always carry the sentence?** The
   words are renamed per company; the scale, its order and the sentence rule are fixed. Assumed —
   owner may change.
7. **Delivery: is the last stage always the one that uploads and sends?** Yes: exactly one
   delivering stage, always last (RTS today). It matters only once stages are editable. Assumed —
   owner may change.

## 8. Later

Not in phases 1 to 4; designed so nothing built now has to be undone.

- **Editable stages.** Add, rename, reorder, retire and reactivate stages in a `workflow_stages`
  table (code, name, short, position, checks, rating required, share, county cover, delivers);
  `waiting_rules.stage` and `stage_access.stage` become foreign keys to it; the constants in
  `rules.py`, `assignment` and `reports` become lookups on a loaded `Workflow`.
- **Each order's path.** `order_stages` gains the position, `checks` and share copied at creation
  (answer 2); a lead may **Skip this stage** on one order with a reason; a retired stage stays on
  the paths of orders that already have it.
- **Budgets per stage.** The five share columns on `sla_settings` and `product_budget_splits` become
  rows per stage.
- **The one contract break.** Every field typed as the stage enum becomes a string; it needs the
  owner's go-ahead and one release where web and backend move together.
- **Delivery.** Exactly one delivering stage, always last (assumed — owner may change).
- `qc_of_department_id` dropped; a history screen over the audit rows; the seed's status codes
  renamed to the server's (with the Commitment report's agreement); a follow-up date on a wait.
