# Status

Where Title CRM stands, in one page. Read this first; update it at the end of every piece of work.
The detailed lists are `backend/TASKS.md` and `TASKS.md` (front end); questions for the owner are in
`docs/open-decisions.md`.

Last updated: 30 Oct 2026.

## In one line

About three quarters built. The backend has most modules written and tested but none signed off or
deployed; the front end runs on seed data with several screens already reading the backend. Nothing
is live.

## Where things stand

- Backend: most modules built and waiting for owner review; sign-in and orders have small pieces
  left; hosting (BE-11) is blocked on the owner's choice of provider, and documents, email intake
  and backups wait on it. Per-task status: `backend/TASKS.md`.
- Front end: the foundations and component rebuild are done; generated API types and the move of
  the remaining screens onto the backend (D1–D5) are not started. Per-task status: `TASKS.md`.
- Initial JS is at 259 of 260 KB, so the next addition to the app shell needs trimming or a
  bigger budget.

## Recent work (local commits, not pushed)

- 28–29 Oct: production flow fixed. Stage holders move their own stage, the QC holder rates, leads
  move and rate any order, the stage's worker is recorded.
- 29 Oct: orders gained parcel, effective date, instructions, buyers and sellers, edit, notes,
  costs and delivery method (migration 0046).
- 30 Oct: second review round, 27 bugs fixed across billing, payroll, HR, accounts, assignment and
  web (list in `docs/business-logic-review.md`, "Fixed on 30 Oct").

## Next

1. Owner answers `docs/open-decisions.md`, then build to the answers.
2. Owner picks hosting, which unblocks BE-11, then BE-19, BE-24 and BE-35.
3. Front end D1–D4: move the remaining screens onto the backend, then BE-33 deletes `web/server`.
4. Owner reviews the 31 tasks in review.

## How work is done here

- Plans go in `plans/` while running and move to `.superpowers/archive/plans/` when done.
- Commits are local until the owner says push. Messages are one short imperative line.
- Each fix comes with a test that failed first; a fresh reviewer checks each finished piece of work.
