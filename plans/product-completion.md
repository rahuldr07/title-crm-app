# Finishing the product

Audit of 12 Nov 2026 (backend, mail and integrations, front end). Facts with file references are
in the three audit reports summarised in `docs/STATUS.md`; this file is the order of work.

## Where it stands

- Backend: 30 modules built and in review, 399 contract operations, gate green on the parts run
  (lint, types, import contracts, 4,249 tests; the full run with the contract fuzz was not
  completed). Missing: email intake (BE-24), documents and PDFs (BE-19), integrations (BE-31
  second half), deployment (BE-11, blocked on hosting), backups (BE-35).
- Front end: 15 groups read the server when a session exists. Seed-only: Order intake,
  Integrations, Company profile, the role editor, Assignment Live, Rules and Levels.
- Mail: nothing is received anywhere. Intake shows three seed messages; the backend only sends.

## Order of work

1. Assignment on the backend to the 12 Nov rules (one department, product list for Search,
   two custom rule kinds), then Assignment Rules and product lists on the server screens.
2. Order page on the server: notes, costs, edits, stage owners and Assign all.
3. Email intake end to end (backend module, webhook, drafts API, Intake screen), with file
   storage behind one interface so the provider can be chosen later.
4. Documents, commitment report PDF and payslip PDF on the same storage interface.
5. Sign-in completeness: authenticator, passkey and recovery codes; password and email change.
6. Permission editor on the server; enforce the export and override permissions.
7. Remaining unwired endpoints: company profile and exports, invoice ageing, statement and
   mark-sent with server-sent invoices, payroll claims and declarations, staff history.
8. Integrations the owner wants for launch.
9. Deployment (needs the hosting decision), backups, the demo flag out of the production build,
   then delete `web/server`.

## Decided by the owner on 12 Nov 2026

- Mail arrives by a forwarding address per company first; connecting Gmail and Outlook mailboxes
  comes after as a second way in.
- Hosting and file storage are chosen later. Storage is built behind one interface with local
  disk in development.
- Work follows the order above.

## Still needs the owner

- Hosting and file storage provider before going live (decision 17).
- Which integrations matter for launch.
- The open money and HR decisions (3, 5, 8, 9, 10, 11, 12, 52–55, 61).
