# Decisions taken on the owner's "just go through" (29 Sep 2026)

The owner asked to proceed on the recommended answers. Each can still be changed; changing one
later is noted as a change, not a rework, where the design allows.

## Strategic

| # | Decision |
|---|---|
| S1 | Own operation first, built SaaS-ready. Company isolation stays (already built). The platform-owner console, plan billing and self-serve sign-up wait. Companies are created by the vendor with a provisioning command. |
| S2 | Payroll stays a later phase (Phase 3); build-or-buy is decided before Phase 3 starts. Deduction slabs are recorded in `payroll-deductions.md`. |
| S3 | TitlePipe (automated commitment extraction) is a later phase; commitment capture is manual in Phase 1. |

## PRD gaps (P15 to P20): accepted as proposed

P15 Qualia goes in Integrations, built when Qualia API access exists (like Titleflow). P16 RTS
owns Upload; Sent by email, Qualia later. P17 Doc Req / Clarification sent to the client by email
from the order. P18 Lead reassigns open stages; leave and disabling re-place automatically. P19 QC
rating 1 to 5 on accuracy, completeness, format; 3 or below is a defect. P20 commercial terms go
in the contract.

## API questions

| # | Decision |
|---|---|
| A1 | Order number: our own, company prefix + running number (`KA-10231`). The client's file number is stored and searchable. |
| A2 | Staff see orders with a stage assigned to them; Lead and Admin see all (PRD §5.3.4). |
| A3 | Fees and prices: Admin only by default; grantable to anyone through permissions (`pricing.view`). |
| A4 | A Sent order is locked; an Admin may reopen it with a recorded reason. |
| A5 | Orders are never deleted, only Canceled with a reason. |
| A6 | Phase 0 (basic company, staff, departments, clients, products) is built first. |

## Company setup

| # | Decision |
|---|---|
| C1 | Company status: active or suspended (trial arrives with the console). |
| C2 | Plan and seats are set by the vendor at provisioning; a seat is an account that can sign in (active or invited, P9). Inviting past the limit is refused, checked under a per-company lock so two invites at once cannot both pass. Provisioning creates the first admin and emails their invite. |
| C3 | Settings the company admin changes: home state (the India office state, used for professional tax), staff time zone (IST), client time zone (ET), date format. |
| C4 | Two holiday lists: `staff` (India) and `client` (US). The admin enters them; no pre-fill. |
| C5 | The per-company idle timeout (15 to 60 min) waits until sessions can read it; sign-out stays at 15 min. |

## Data-model review (7 Oct 2026)

Applied to `docs/database-plan.md` and `data-model.md`. M7 is the recommended answer, still open for the owner.

| # | Decision |
|---|---|
| M1 | Doc Req is a status only, not a sixth department (P1). Every order has exactly five stage rows. |
| M2 | Statuses carry `kind`, `pauses_clock`, `needs_reason` and `is_locked`. Sent and Canceled are locked; an admin reopens Sent with a reason (A4); Canceled needs a reason and orders are never deleted (A5). |
| M3 | A move sends both the status it moves from and the order's `lock_version`; either one stale is 409. |
| M4 | Rate cards and promise rules: client and product are nullable, unique keys treat nulls as equal, most specific wins. |
| M5 | An order freezes its price build-up (`fee_breakdown`) and the rate card it came from. |
| M6 | Stages record their status, who overrode a soft block and why, and who finished them; self-review checks who worked the paired stage. |
| M7 | Proposed: a staff record may exist without an account; inviting creates the account, so imports use no seats. |
