# Status

Where Title CRM stands, in one page. Read this first; update it at the end of every piece of work.
The detailed lists are `backend/TASKS.md` and `TASKS.md` (front end); questions for the owner are in
`docs/open-decisions.md`.

Last updated: 12 Dec 2026.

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
- Front end, UI redesign (branch `ui-redesign`): steps 1 (the foundations), 2 (the kit and
  shared components), 3 (the shell and navigation), 4 (the staff and QC screens), 5 (the lead
  screens), 6 (business, people and settings) and 7 (the final phase) are done. The branch waits for
  the owner's review and merge; nothing is pushed. Spec
  `docs/superpowers/specs/2026-11-18-ui-redesign-design.md`; the step plans are in
  `.superpowers/archive/plans/ui-redesign-*.md` and the rulings made along the way in
  `.superpowers/sdd/ui-redesign-{4-staff,5-lead,6-business}/progress.md`.
- Initial JS is at 258.3 of 260 KB and CSS at 44.7 of 48 KB on 25 Nov, after the search box (258.7 and 44.0 on 23 Nov, after the client form work and its tests;
  250.8 on 19 Nov, from 260.1: the select, the tab strip, the order
  mapping and the security helpers left the first load). CSS was 47 B under 40 KB after redesign step 3 (39.7 KB after
  step 2, 32.2 after step 1, 28.4 before it). The CSS cap was raised from 40 to 48 KB on 19 Nov
  (`web/scripts/budget.mjs`), because the kit left 47 B spare before the screen steps, for the
  owner's 11 Nov reason (24 → 40, "so readability work is not traded against size"); open decision
  82 asks the owner to confirm it. A restyle still replaces rules and never adds beside them; the
  first lever if it must shrink is `classic.css`, the report's frozen copy of the kit (about 7 KB).

## Recent work (local commits, not pushed)

- 15 Dec: Best performer of the month on My work, My time and My pay (`shared/ui/BestPerformer.tsx`): one winner for everyone, the top monthly score of the last closed month, a tie going to more completed orders (`winnerOf()` in `domain/performance/best.ts`, the same rule as Performance's Employee of the Month); a score ring and a bar per measure against its target. The scoring rules moved to `domain/performance/`. On `ui-switch` it shows in both layouts.
- 15 Dec: People › Performance (`/performance`, for `people` or `assign`), rebuilt on seed deliveries and QC ratings after the owner's Complete Insights reference: Employee performance (period results, best badge, metric cards, next step, trends, annual review with a hike draft kept in this browser, improvement plan, profile with reports to mark read) and Team performance (rankings, coaching priority, company awards, full results, how scoring works). Search errors are QC defects on Search ratings; Search QC, Typing QC and RTS are scored on time only. On `ui-switch` it is in both layouts and the initial-JS budget stays 280 KB.
- 13 Dec (branch `ui-switch`): Security has a Two-step sign-in section in both layouts. You set up
  an authenticator app (scan the QR code, type the key or open it on the same device, then enter a
  six-digit code), move it to a new phone, turn it off, and make ten recovery codes to copy or
  download. It uses the server's second-factor endpoints behind the usual step-up check; a demo
  session walks through it with a fixed demo key that a real app can scan, and saves nothing.
  It is optional for each person: without it they sign in with just their password, and the
  card says so. Only the company-wide `second_factor_required` setting (off by default) makes it
  compulsory.
- 12 Dec (branch `ui-switch`): the leave form's Who else is on leave panel shows only approved
  leave in the person's own departments unless the viewer holds `leave.view`, covers every month
  the request runs into, and is hidden while leave comes from the server. Order documents keep
  their dates editable after a type is picked; the Orders list uses the saved page size in both
  layouts; a table's `below` row also shows on phone cards. Initial JS budget 261 KB (owner,
  12 Dec). Later the same day: the order inbox no longer goes blank after a draft is collapsed
  and the view changed; the Work monitor's jump links move focus, its queue counts stages and its
  footnote says departments are counted by the holder's first department; the Exceptions stage
  column shows the stage; required draft fields are announced, and county is no longer starred;
  opening a screen early loads the layout the person uses. Team's Given out (Assigned) tab now
  shows on seed data too, built from today's placements, and Reference draws its flow chart as
  a captioned clients → teams → people card with client colours, a tooltip and a phone layout.
  Given out's chart has an Enlarge button in both layouts (a large dialog that pans and zooms,
  0.25x–4x, and shows everyone), and each stage row has Reassign for `assign` on an open order.
- 12 Dec (branch `ui-switch`, main brought in): main's 107 new commits of 12 Dec are merged in.
  Original shows the new main (Team's To give out and Given out, the four-tile Overview with
  Today's workload, the Order details card, the inbox Today line, list fold and mail history);
  Reference keeps its look and gains the same features (Team's Ready to assign and Assigned tabs,
  give-out counts, per-stage late counts, mail history, Try again, dismiss reasons). The layout
  migration is now 0095, after main's 0094. Initial JS is 261.4 KB; its budget is now 280 KB (owner, 12 Dec).
- 12 Dec (branch `ui-switch`, owner's rule): the two layouts are fully separate in look and share
  every feature. Original now renders main's look on every screen, not only Orders, with
  newchanges' features drawn in main's style (board cap, order details and documents cards, inbox
  counts, staff and load filters, late sort, schedule tables, quick requests, hiring figures).
  Reference keeps newchanges' look and gains main's column menus, the Unassigned checkpoint and
  department load totals. Reference stays the default layout (owner, 12 Dec).
- 11 Dec (branch `ui-switch`): `main` and `newchanges` merged, with both looks kept behind a
  per-person Layout choice in Settings › Appearance (Reference, the default, or Original). The
  choice is stored per person in the browser and on the server (`appearance` module, migration
  0095, `GET /api/appearance`, `POST /api/appearance/change`), so it follows a person to every
  device. Reference styling is `public/reference.css`, loaded only for that layout. The migration is
  not applied anywhere yet. The CSS budget is now 51 KB (owner, 19 Dec; it was 50 KB from 11 Dec). Open decision 115.
- 11 Dec: Team › Work monitor rebuilt on the owner's Complete Insights reference (workload by department,
  delivery health, why stages are late, insight cards, deadline pressure and capacity added). First built on the
  earlier Work Monitor reference: figures for assigned, completion,
  at risk and delayed that filter the queue, a warning naming the department that needs attention, department
  performance, a department's staff workload and its order queue by checkpoint with the reason each stage waits.
  Notify drafts a message to copy (nothing can send one: open decision 113). Staff have no Work monitor (114).
  On the server the queue is each person's working order only, until the desk returns every held stage.
- 4 Dec (give out mail orders, branch `rahudr07/reducto-ocr`, not pushed): mail orders now wait; a lead gives them out from Team › To give out (rush first, never over a target, checkpoints restart at give-out); Team › Given out shows who got what as a tree, each person linking to their page, with a flow summary; a rush mail order notifies the leads. Decisions `backend/decisions/give-out-mail-orders.md`, open decision 112. Spec `docs/superpowers/specs/2026-12-04-give-out-mail-orders-design.md`.
- 4 Dec (overview, branch `rahudr07/reducto-ocr`, not pushed): Overview is four tiles, Needs your attention beside the open orders by stage (each with its late count), a Today's workload table with every department, and Money; "Room today" is gone.
- 4 Dec (order inbox, branch `rahudr07/reducto-ocr`, not pushed): the inbox gets its height back: the mail list is a column that folds away on narrow screens, the actions sit on one row, the details match the order page, and the Today line reads "Today: N new waiting · N automatic".
- 3 Dec (order page details card, branch `rahudr07/reducto-ocr`, not pushed): the order page shows its facts once, in "Order details", from the order record (the client form only says where each was read); a field edited by hand reads "Changed since the form" and copies the current value; notes open by default and the cards below sit in one fixed column. Spec `docs/superpowers/specs/2026-12-03-order-details-card-design.md`.
- 3 Dec (automatic orders from mail, branch `rahudr07/reducto-ocr`, not pushed): a clean draft of a client an
  admin switched on becomes an order by itself when Resend vouched for the sender and Claude agreed;
  per-client figures, a company pause and the inbox line "Done automatically today" (migration 0093).
  Tests in `backend/tests/intake/test_automatic.py`; decision `backend/decisions/intake-automatic.md`;
  open decisions 110 and 111. Review fixes: the job rechecks the draft, the switch and the pause under its locks;
  only Resend's DMARC counts when learning an address; Claude must read and agree on product, county and street.
- 3 Dec (intake learns from corrections, branch `rahudr07/reducto-ocr`, not pushed): when a person changes
  a draft's client, product or county, the text that was read is kept as a learned name (migration 0092)
  and tried first on the next mail; an admin sees and removes them on the client page. Tests in
  `backend/tests/intake/test_learning.py`; design in `backend/ARCHITECTURE.md` section 8.
- 3 Dec (sorting and splitting intake mail, branch `rahudr07/reducto-ocr`, not pushed): a mail is sorted
  by kind (`new_order`, `change`, `cancel`, `question`, `not_order`) and a mail with several orders
  becomes one draft each (`position`, up to 20, migration 0091); a change or cancel is linked to the
  open order and waits for a person; the web inbox shows the kind and "N of M in this mail". Tests in
  `backend/tests/intake/test_sorting.py`; design in `backend/ARCHITECTURE.md` section 8. Review fixes: orders
  of one mail are not duplicates of each other, a re-reading brings back an order it dismissed and leaves
  extras open when a lower draft is closed, and a reading locks the mail before its drafts.
- 2 Dec (intake review fixes, branch `rahudr07/reducto-ocr`, not pushed): a draft records how its
  client was matched (`client_via`, `forwarded_by_client`, migration 0090; the rule Phase F follows is
  in `backend/ARCHITECTURE.md` section 8), forward parsing is bounded and Outlook forwards without a
  marker unwrap, a reply's quote is not a forward, Word files are read with macros and link updates off
  and a secret-free child environment, and Claude is skipped for an empty mail or a failed DMARC. Egress
  must be blocked for the `pdf` worker at deploy. Open decision 109 asks about a per-company switch and
  a daily cap.
- 2 Dec (forwarded mail and Word forms, branch `rahudr07/reducto-ocr`, not pushed): intake reads the
  innermost body of a forwarded mail and the ordering company from the chain of senders, shows who
  ordered, reads Word order forms through LibreOffice, and reads every mail with Claude when the key
  is set. Tested (`backend/tests/intake/test_forwards.py`, `test_office.py`); the four Word cases are
  skipped where `soffice` is not installed (this machine), so the image check of Task 3 stands as their
  record. Tests never call Anthropic. Design: `backend/ARCHITECTURE.md` section 8.
- 2 Dec (mail in through Resend, branch `rahudr07/reducto-ocr`, not pushed): `POST /hooks/v1/inbound/resend` fetches each received mail through `intake.fetch_resend`; one that cannot be fetched is a row Try again fills. Design and settings: `backend/ARCHITECTURE.md` section 8. Tests never call Resend.
- 2 Dec (intake history, branch `rahudr07/reducto-ocr`, not pushed): mail intake no longer loses a
  mail. Every accepted mail is a row on the inbox at once (a mail too large or unreadable too, with
  its problem), every step is written to a history shown on the row and the order, a job's last
  failure lands on the row, a 5-minute sweep repairs a row or a reading that stopped, and a person
  can Try again. Tested (`backend/tests/intake/test_history.py`, `web/tests/domain/intakeHistory.test.ts`);
  accuracy of the reading itself is untouched. Design: `backend/ARCHITECTURE.md` section 8.
- 2 Dec (CI, branch `rahudr07/ci`, not pushed): main's CI had failed on every push since 18 Nov on
  lab vitals alone (a different route just over 2.5 s each run, the header search box being the
  largest paint), which also hid every browser check after it. On the owner's ruling, vitals now
  warn and only the bundle budget fails. `ci.yml` runs lint, typecheck, test and knip in parallel,
  builds once for `budget` and `browser`, checks the permission registry against the contract,
  runs every browser check even after one fails and uploads the server logs, and pins its actions
  and the Vercel CLI. The weekly Security scan was red: certifi, mako, pyasn1, werkzeug and the
  OpenTelemetry family are upgraded in `backend/uv.lock` (sentry-sdk stays on 2.x), drizzle-kit's
  dev-only esbuild is ignored until 1 Mar 2027 in `backend/osv-scanner.toml`, and dependabot now
  watches `backend/uv.lock`.
- 1 Dec (payslip and its PDF, owner): the payslip is a framed sheet: company and the amount paid, an
  employee block (ID, department, role, joining date, work state, PAN, UAN, ESIC, bank, days), Earnings
  beside Deductions in one ruled box, then the paid line with the amount in words. PAN, UAN and ESIC
  show in full only on one's own slip or with `people`. Download PDF prints one A4 page named
  "Payslip <name> <month>", without the app's frame.
- 30 Nov (more light themes, owner): the other four backgrounds from the comparison are themes of
  their own, Blue-grey, Cool grey, Lavender and Mint (`sky`, `slate`, `lavender`, `mint`), beside the
  default, now named Warm stone (still `day`). Each is the Day block with five surfaces changed.
- 30 Nov (theme choice, owner): each theme on Settings › Appearance shows a small preview of the app
  in its colours, and the top bar has a light/dark switch (hidden under 640 px), which leaves Match
  system.
- 30 Nov (background, owner's pick of five): the Day theme is warm stone, a beige-grey shell and
  cards around the white page, in place of the near-white grey.
- 30 Nov (toasts, owner's pick of four styles): a toast is a soft colour fill, tinted green, red,
  amber or blue by its kind, bottom right, in place of the dark slab.
- 30 Nov (what staff can ask for, owner): Settings › What staff can ask for has an on/off switch for
  leave, punch correction, overtime, shift swap, salary advance, loan and expense claim. A request
  that is off stays in the Ask-for list with the reason, and its write refuses it. Seed path only; a
  server account's requests are not gated yet.
- 30 Nov (Orders, stage owners, owner): the Orders table has a Stage owners column, one avatar per
  stage (Search, Search QC, Typing, Typing QC, RTS) and a dashed circle where nobody holds it. Everyone
  sees it; with `assign` an avatar opens the person picker and the write is `setAssignee()`. A refusal
  (self-review, over the daily target) is shown and confirmed on the order page. A server order opens
  its page instead. Order numbers are blue in every table.
- 30 Nov (Orders bar, owner): the Needs you chips sit on the same line as the search, Filters, sort
  and View; the line wraps only when the window is too narrow for both.
- 30 Nov (tooltips everywhere, owner): one app-wide tooltip names every icon-only control, shows the
  whole of any text cut short by an ellipsis, and names the collapsed sidebar's items beside them;
  hover or keyboard focus, never on touch.
- 30 Nov (appearance default, owner): a person who has not chosen starts on Compact density and
  Normal text, the smaller size; Comfortable and Large stay on Settings › Appearance.
- 30 Nov (professional tax by work state; dialogs): each person has a "State they work in", and
  professional tax uses that state's bands, as the main payroll products do by work location. Only
  Andhra Pradesh has bands (the owner's); a state with none takes no tax and the form says so. Pay
  settings has a "Professional tax by state" list where HR adds, edits and removes a state's bands. Dialogs are wider (48 rem, 32 small, 64 large), so
  forms sit in two columns.
- 30 Nov (payroll from the monthly salary, owner's sample payslip and bands): HR types one figure,
  the monthly salary, and Basic, HRA, VDA, Other allowance, PF (12% of basic and VDA), ESI (0.75% up
  to a gross of 21,000) and professional tax (0 under 10,000, 150 under 20,000, 200 above, Andhra
  Pradesh) follow; the staff form shows the worked payslip as the figure is typed. The sample's own
  total, 1,494, is what these rules give, though its printed PF line (1,600) is not. Seed path only;
  the backend's payroll is unchanged. Open for the owner: the 20,000 to 22,000 gap in the bands (ESI
  is kept to the statutory 21,000) and whether PF should ignore the 15,000 wage ceiling. The payslip
  page's layout is still to be redone to match the sample.
- 29 Nov (fields and order page, second round): every field is a pill (inputs, selects, input
  groups; a textarea keeps the card corner), and the order page has Charges, Notes and activity and
  County links back as three folded cards under the fields, after the owner asked where they went.
  The table footer no longer sticks to the window, so it cannot float over rows.
- 29 Nov (order page, owner's ask): inside an order every role now sees only the action bar (the
  work panel), a folded Stages line, the order's fields in compact columns and the client's form
  docked beside them. Activity and notes, the Charges card, County links, Read this first, the
  stage board and Discuss were removed from the page and their files deleted; Add a charge and
  Commitment report moved into the ⋯ menu. Charges are still recorded but no longer listed on the
  page, and a hold's reason shows only in the action bar. `journeys.mjs` and `flows-orders.mjs` walk
  the new page. Day is the owner's pick of four palettes, clean white: a `#FAFAFA` shell, neutral `#F4F4F5`
  cards, a `#E4E4E7` hairline and the same blue.
- 29 Nov (Gemini look, HeroUI components, paged tables, `plans/gemini-heroui.md`, branch
  `rahuldr07/stoic-bardeen-t5drwy` from `main`): every list table pages at 10, 25 or 50 rows with a
  numbered pager under it (`TableFoot`, `pageList()`), and a screen's main table fills the page and
  scrolls inside itself, so the page does not; the "Show more" and load-on-scroll lists are gone,
  and a server list that loads windows pages over them and fetches the next as a page needs it.
  Day and Night take Gemini's surfaces, greys and dark colours; colour is solid everywhere (the
  owner turned gradients down), Overview greets by name, and every `Kpis` strip is a row of solid
  pastel tiles, one palette hue each. Fields, buttons, chips, segments and the table header are
  drawn after HeroUI (a tinted `--field` fill, no outline, a bottom line kept for 3:1); buttons stay
  pills. The page has no maximum width, paired cards stretch to one height, the person page moves
  Contact beside Record, and the chat panes reach the bottom. Only a screen's main table fills the page (`fill`); every other table scrolls inside a
  capped box (`tf-table-wrap--cap`). Settings pages use the full width, a client's Overview sets
  its two cards side by side, and Who owes what fits its Statement button. The sidebar collapses to an icon rail from a menu button and remembers it,
  and every icon, in the navigation and inside the screens, is Hugeicons (the owner's pick of
  eleven sets) from a sprite (`public/icons.svg`) through one `Icon`. Smoke: 99 of 99 routes render. At 390 px 55 routes were walked: none scrolls sideways, the table footer is one line (the noun
  drops), an odd last figure tile spans the row, a card's labels do not wrap and the chat order card
  stays inside its bubble. Not yet done: MatrixTable (grids such as roles and
  month attendance) is not paged.
- 1 Dec (second polish pass against the CTA reference, one commit a page): shared look first (outline buttons and
  view toggles on `--field` edges with 8 px corners, a blue-edged search that takes the room the view chips leave,
  table body in full ink with the header tint on pinned cells, filled neutral tags, banner buttons on the right,
  24 px page top). Overview: New order is the head's button, the two cards share a row height, birthdays and work
  anniversaries with a Today tag. Orders: an order summary card at the top of the order page, five cards a board
  column with View all (the list filtered to that stage), the inbox's emails as a row above the details. Team:
  Export CSV of the Now rows on screen, an All departments select, Orders to assign; the workload graph kept.
  Billing: This month is one step picker with that step's rows; All invoices gains a search. Team time: Today's
  department cards, a department summary and shift starts on Schedule. Payroll: the Lock attendance dialog says what
  is frozen and what is not counted. Hiring: Openings figures and Review candidates. Reports: the day picker in the
  head, the day tables folded, a searchable staff workload with a department filter. Settings, My time: the
  reference's tinted panels. Approvals already had no Export CSV; Clients and People took the wider search from the
  shared change.
- 28 Nov (Settings against the CTA reference, Company profile and the section list): sections Attendance rules and
  locations, Leave rules and types, Delivery time targets and Quality check scoring (addresses unchanged; "sla",
  "turnaround", "qc", "policy" and "kinds" still find them), the setup notice "N setup steps need attention ·
  Review your workspace setup · Open setup checklist", the date format's "Example: …" and Close workspace. Kept:
  the app's sub-line (the reference's is demo text), saving as each field changes (no Cancel and Save changes
  pair) and the sections' own content; only Company profile is designed in the reference. `flows-setup.mjs` finds
  the renamed button.
- 28 Nov (My pay against the CTA reference, checked as Uma Sankar): sub-line "View salary payments, payslips and
  expense claims.", Latest salary with View payslip, the card's and table's Gross earnings and Deductions (were
  Earned and Taken off), Upcoming payroll ("Expected on the … payslip"), Overtime approved, Payslip history with an
  Actions column, "Total · 3 months" and "… paid to account · ₹0 tax deducted". Kept: "Paid to account" for net
  pay (the shared pay word, `PAY_WORDS.paid`; the reference says Net pay), Download only per row (no separate
  View), Claims and Advance below; the reference's Payslips and Claims tabs are demo-only.
- 28 Nov (My time against the CTA reference, checked as Uma Sankar): sub-line "Check in, request leave and track your
  attendance.", "＋ New request" (was Ask for…), "Request reviewer: …" beside My requests, Attendance this month
  with "August 2026: …" and See attendance, and Attendance correction in the request flow and list (as Approvals
  says it). Kept: the shift tiles in the check-in card (the shift left the sub-line), the next 7 days, leave left
  and the month calendar; the reference's Requests, Attendance and Schedule tabs are demo-only. `journeys.mjs` and
  `flows-hr.mjs` find the renamed button, lines and request.
- 28 Nov (My work against the CTA reference, `/mywork`, checked as JP Ramesh): sub-line "See what needs attention
  and what to work on next.", the next order's label Priority order and its due block Client due (ET), the notes
  Daily QC target and Checks to reach target, To check next without "in due order", and Team updates with Read
  update and Post update. Kept: sentence-case "My work" (the nav and every other title), the check-in card, the
  queue as a list (the reference draws it as a table with Quick view), and the header's name line on the server is
  now the same sub-line.
- 28 Nov (Petty cash against the CTA reference, `/petty`): "＋ Add an entry", Count cash (button and dialog), tiles
  Cash available, Spent since last count, Last counted ("13 days ago") and Last cash check with the reference's
  notes, the due card "Cash count is due" on an accent fill, the receipts line, Cash transactions with Purpose and
  Person and the voucher as a tag (Missing receipt in red), Cash count history with Cash difference, and the ledger
  fits 1203 px. Kept: the balance and counts tiles still open their detail; the reference's per-row Add voucher is
  left out (no write attaches a voucher to an entry). `flows-hr.mjs` and `shots.mjs` find the renamed buttons.
- 28 Nov (Hiring against the CTA reference): sub-line "N positions to fill", "＋ Add a candidate", the tab Joined and
  exited (`?tab=Joined and out` still lands on it), and Reset filters beside the opening picker while one is picked.
  Kept: the board's drag and move (the reference's "Edit / move" button per card), the stage scroll hints and New
  opening in ⋯; the reference's Export CSV is left out (Hiring has no export). `flows-hr.mjs` finds the new tab and
  button.
- 28 Nov (Reports against the CTA reference): Export CSV, a one-line intro on each tab (`TAB_INTRO`), Day's view
  Assigned (was Given out; `?sub=Given out` still lands on it), the reference's tile names and notes on Day, Work,
  Quality, Turnaround and Money (the tiles still filter, with "Show these" as their tooltip), the sections Orders by
  client and stage and Orders by client and product, and every table fits 1203 px (narrower columns, no header
  menus on the Quality and Money tables, the month table's Paid). Kept: the day picker in the bar, the tables open
  (the reference folds them behind View details), and the app's explanatory notes.
- 28 Nov (Billing against the CTA reference): the tab Outstanding payments (was Who owes what; `?view=owed`
  unchanged), the tile Earlier overdue invoices, the steps Payments to record and Overdue invoices from earlier
  months, and the ageing table fits 1203 px (narrower figures, no header menus). Kept: the late banner with its
  link, the step checklist and the rows' Details and Amount (the reference's Billed, Paid and Balance columns would
  need figures the step rows do not carry).
- 28 Nov (Clients against the CTA reference): sub-line "Everyone you work for and everyone you are talking to.",
  "＋ Add prospect", tiles All records, Clients, Prospects, Needs follow-up and Lost with the reference's notes, Reset
  filters while a view or search is set, the column Current status, narrower columns so every view fits 1203 px,
  and the page scrolls (no `fill`). Kept: row click opens the record (the reference's per-row ⋯ "Edit" would be a
  new action), the ⋯ menu and the prospects board.
- 28 Nov (Payroll against the CTA reference): tabs Payroll costs and filings and Leaving employees (the old
  addresses still land on them), the tile Employees on payroll, the figures first and the step banner under them on
  an accent fill, the steps in one "Payroll run — Jul 2026" panel with every step's line shown and a status pill
  (`Steps status`: Current step, Pending, Done; Billing's checklist is unchanged), step names Calculate salaries and
  Review payroll, and the Pay settings line last. Kept: the Payroll, Payslips, Loans strip above the title (a shared
  host pattern), the ⋯ menu, the app's pay-day line and step sentences (the reference has demo text there).
  `shots.mjs` opens the renamed costs tab.
- 28 Nov (Team time against the CTA reference): tabs Schedule and Late arrivals (old Roster, Late marks and Late
  logins addresses still land on them), "N available time requests in Approvals" and "Today's staff attendance".
  Kept: the editable seven-day roster (the reference's Schedule is a read-only summary), the late-mark list and the
  presence note (the reference has demo text there). `flows-hr.mjs` finds the new tab and line.
- 28 Nov (People against the CTA reference, owner approved 1–10): sub-line "Manage everyone in your organization.
  …", "＋ Add person", tiles Active employees, Checked in now, Away today and Disabled with the reference's notes,
  All as a chip in the filter row (`DataTable` pill `chip`; Active stays the default view), an always-shown "All
  departments" dropdown, Reset filters while a view, search or department is set, columns Person and Actions, the
  department as a blue tag, and narrower columns with the email cut short, so the table fits 1203 px and the page
  scrolls (no `fill`). The ⋯ menu (import, export, departments), the 20 px title and the footer count stay.
  `shots.mjs` finds the renamed Add person button.
- 28 Nov (Approvals against the CTA reference, owner approved): sub-line "Review and respond to staff requests.",
  the bulk button "Review N eligible requests" (same confirm), the chip and row label Attendance corrections, and
  each request as a line in one bordered panel (`ApprovalCard line`, `.tf-reqs`): name and a blue kind tag, the date
  line ending with the reason, and one quiet line of facts. Export CSV is left out: Approvals has no export.
  `flows-hr.mjs` finds the Attendance correction card. My time still words its own request "Punch correction".
- 28 Nov (Team against the CTA reference, owner approved): sub-line "See each staff member's work and availability
  today.", tabs Today's workload and Unassigned, tiles Team members, Needs attention, Checked in now and Away today
  with the reference's notes (`DataTable` pill `detail`), columns Work status, Current or next order, Due (ET) and
  Today's tasks ("N pending / N completed · N from earlier days"), and a Reset filters button while a view, search
  or department is set (`DataTable reset`). Export CSV is left out: Team has no export. `journeys.mjs` and
  `flows-orders.mjs` find the Unassigned tab.
- 28 Nov (Overview against the CTA reference, owner approved): tile notes "received today", "sent on time",
  "Target: 98%"; Sent today opens Orders › Delivered; Needs your attention reads Orders are past due, Orders ready to
  be assigned, Requests awaiting approval and Staff member needs attention, the late line "Oldest: … · 6h late ·
  Search · unassigned", and the links end in →; Room today is Today's workload ("117 of 122", "5 more tasks");
  money tiles Outstanding payments and Past the payment due date. New order in the tile row, compact tiles and
  Birthdays only stay, by the owner's earlier choices.
- 28 Nov (Orders against the CTA reference, owner approved seven changes): the lead's sub-line "Manage, track and
  update title search orders.", tiles Overdue orders, Unassigned orders, Due in 4 hours, Waiting orders, each with a note,
  an All pill in the filter bar in place of Clear, a Reset all filters button shown while a filter or search is set (a disabled button must say why, so it is not shown greyed), Assigned to
  with Unassigned, and the order copy and quick-look icons always shown. Paging stays at 6 (the reference shows its
  12 samples on one page). `journeys.mjs` finds the Overdue orders tile.
- 28 Nov (Overview): the celebrations card is "Birthdays this week" and lists birthdays only (owner); work
  anniversaries are no longer shown there. My work's own greeting still counts both.
- 28 Nov (reference colours and Orders paging, branch `newchanges`, local only): owner: "all like how it is in
  the reference file". `--heading` `#253247` on titles and headings, `--field` `#D6DFED` on field edges, group labels
  in `--placeholder`, and stage pills and bars in one blue (violet, teal and pink map to blue; amber and green stay),
  which overrides the per-status hue from Settings › Workflow for those three. Field edges are now about 1.3:1 on
  white, under WCAG 1.4.11's 3:1, by the owner's choice. Orders on a desktop shows 6 orders a page in every view
  (`DataTable pageSize`, the page in `?p=`); the phone cards still grow.
- 28 Nov (type and Overview, branch `newchanges`, local only): the face is the system font, the reference file's
  stack (`system-ui`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`) after the Inter it names but never
  loads; the two Inter files and their `@font-face` rules are gone. Page titles are 20 px (18 on phones) with a
  13 px sub-line on every page, and card and section headings 15 px (owner: small, the same everywhere). Overview's
  tiles are a compact row (`Kpis compact`) ending in a large New order button, which left the page head.
- 28 Nov (page-by-page pass on the CTA reference, branch `newchanges`, local only): `DataTable` numbers its rows in a
  pinned S.No. lead column (display order, page offset; not on phone cards; `serial={false}` opts out; with a
  tick the name pins third, `tf-table--num3`). `PageHead` shows a page's first unrefused "Export…" menu item as
  an Export CSV button (Orders, Clients, Billing, Payroll, People, Petty cash, Team time; none is added where the
  app has no export). My time: the check-in card takes `figures` and shows Today's shift, Starts in and Late
  after as tiles in place of its line. My pay: the latest payslip as Earned, Taken off and Paid to account
  tiles. My work: the day's target as three tiles above the work. Overview's Room today and every billing
  step are `MatrixTable`s. The order inbox queue is a wrapping grid of cards. Not done from the reference:
  its row ⋯ and Export CSV where the app has no such action, its inbox "Show details" toggle (picking a card
  already opens it), and New order as a dialog (owner: keep the page).
- 28 Nov (CTA reference, `Title CRM - CTA Updated.html`, branch `newchanges`): the CTA buttons already matched
  (primary `#2164BD`, 8 px, 14 px at 500); what they open now follows it. Every dialog: a ruled header with
  a 22 px semibold title and a boxed 36 px close, 18 x 22 px body and footer, help at 12 px, corners 14 px,
  the reference's shadow and a 40% navy backdrop. Add prospect opens wide (two columns). Approvals' Decline
  opens "Decline request" (name and kind under the title, the reason in a tinted box, pill Cancel and Send)
  instead of the inline box. New order stays a page (owner, 28 Nov) with tinted sections. Not done: the
  reference's Order inbox workspace (owner: its own step).
- 26 Nov (second reference, fonts, motion and colours, branch `newchanges`): motion is off as in the
  reference (duration tokens 0 ms; `--duration-turn` 150 ms for chevrons; sign-in, tabs, drawer and
  row-flash effects made still; spinners, skeletons, the toast countdown and drag-and-drop keep
  theirs). Colours: tags as the reference (blue `#E7EEF8`/`#385E8D`, green `#E6F3EB`, red
  `#FAEAE8`/`#983734`, amber `#F9EFDC`/`#80571E`), tiles a lighter mix of them, untoned tiles
  alternate blue and grey, table heads `#EEF2F8`-like with darker meta, cells in `--ink2` with the
  first column in ink, ids in the link blue, blue-tinted avatars, a navy `--inverse` for toasts, the
  draft bar and tooltips (each other theme keeps its `--foreground`), a softer float shadow. Fonts:
  sidebar items and buttons at 500/400 as the reference, tags 12 px 500, table 13 px with the first
  column 14, the title tracked -0.02em. Kept against the reference: field borders at 3:1, group
  labels at 12 px, two inks (no third heading colour), stage colours from the workflow settings.
- 26 Nov (second reference, `Title_CRM_Final_Development.html`, branch `newchanges`, local only): the
  calmer Day palette (primary `#2164BD`, ink `#344054`, meta `#5D697B`, page `#F1F4F9`, pastel states and
  hues), cards 10 px and the sheet 12 px, the title 26 px. Figure tiles are pastel with a tinted
  edge and a 36 px icon square; the second untoned tile is neutral; a pressed tile is outlined in
  the primary with a tick; on phones tiles drop the icon. As the reference says, the filters are
  the tiles: `DataTable` takes `tiles` and draws its pills as tile buttons (Clients, People, Team),
  and the Orders "Needs you" chips are tiles; the duplicate tile rows of 25 Nov are gone. Reports
  tiles are tinted without icons. Not built: the reference's S.No. column (it would move the
  pinned column, group spans, skeletons and footers of every table) and its per-row ⋯ outside
  People.
- 25 Nov (reference theme, branch `newchanges`, local only, `plans/reference-theme.md`): the owner's
  reference (`Title_CRM_Reports_Simplified.html`) applied to the whole front end through the
  tokens, the kit and the shell; no screen, option, route, write or data changed, and nothing in
  `domain/`, `data/`, `web/server`, `backend/` or `contracts/`. Day takes the reference's colours
  (shell `#F0F4FA`, white sheet with a hairline, primary `#0861E7`); the other six themes keep their
  colours and take the shared shapes (every non-contrast theme now draws `--edge` in its own
  `--border`). Inter replaces Google Sans Flex (vendored, OFL); body, cells, buttons, tabs and fields
  are 14 px, the page title 27 px semibold; corners 8 (buttons, fields, sidebar items), 12 (cards,
  tiles, panels), 16 (sheet, dialog), round for chips and tags. Sidebar 222 px with "Title CRM" in
  blue, the company in a card, uppercase group labels and the current item filled blue; the top
  bar has a rule under it; figures are bordered white tiles; panels, requests and card items are
  white cards, nested panels and board lanes stay tinted; segmented switches are chips; table heads
  are grey. Where the reference falls below AA, the AA value wins: `--ink2` `#55627A` (the
  reference's `#647187`), field borders `#7A88A0`; headings stay within the three weights; typed
  fields keep 16 px on phones. The Commitment report is unchanged (`classic.css` and its block
  untouched; `look:guard` not run here, see below). `foundation-kit.test.ts` holds the new radii and
  title. Walked at 1440 and 420 px in Day and Night: Overview, Orders, the order page, My work, Team,
  Approvals, Clients, Billing, People, Payroll, Hiring, Settings › Workflow, My time, New order,
  Chat, Counties, Reports, the palette, the account menu, a confirm and sign-out. Not run here: the
  Playwright scripts (smoke, journeys, flows, check:pricing, look:guard and the budget's LCP half),
  because this machine lacks the Chromium build Playwright 1.65 wants; and the four repo tests
  `dates`, `gallery`, `hygiene` and `legacyNames` fail on Windows paths on `main` too, with the same
  offences before and after. The owner chose a local preview; nothing is pushed.
- 25 Nov (search everything, `plans/search-everything.md`, spec
  `docs/superpowers/specs/2026-11-23-search-everything-design.md`; 99df10dd to b4096279): Ctrl K opens
  one search box that finds orders (by number, buyer, seller, address, parcel, county, client,
  product, instructions), people, clients, prospects, counties, invoices, pages, settings and actions,
  shows why each result matched, reads plain words such as "rush", "late" or "@name" as removable
  chips, previews the highlighted row with what to do next, and is a full screen with a bottom sheet
  on phones. It is a lazy chunk, so the first load stays under its budget. The server answers from
  `GET /api/search` (BE-39: migrations 0081, 0082 and 0083), each module under its own permissions;
  with no server the seed answers with the same rules, so the demo behaves alike. Lender words find
  orders in the box but not on the Orders list until orders carry the lender (`backend/TASKS.md`,
  BE-39). Open: decisions 102 and 103, and 104 (whether HR finds orders view-only).
- 24 Nov (team chat, branch `team-chat` from `ui-redesign` 25eab1c8, `plans/team-chat.md`, rulings
  and parked items in `.superpowers/sdd/team-chat/progress.md`; 71e506b6 to 6a127791): built, merged into
  `main` locally with `ui-redesign`, not pushed or shipped. Direct messages, department rooms, groups, Announcements and order
  threads, in a panel beside any screen, a `/chat` page and phone screens, on the seed and on the
  backend (`modules/chat`, `core/live.py`, one SSE stream per browser waking `GET /api/chat/sync`),
  with presence from attendance and the work desk, toasts and opt-in browser notifications, and
  Discuss and Save to notes on the order page. What was built is the spec,
  `docs/superpowers/specs/2026-11-23-team-chat-design.md`; the owner's answers are
  `backend/decisions/team-chat.md`; four new questions are open decisions 105 to 108. Migration
  0084 has run only on throwaway databases, never on a shared one. Tested (the plan's Task 16,
  `backend/tests/chat` and `web/tests/domain/chat*`); the tests found the company export leaking
  chat through the audit log and the client ignoring a sync reset, and the final review found an
  admin or HR data request about someone else exporting their chat, a re-enabled account locked
  out of its direct messages, an open thread marking messages read while the tab was away, hidden
  conversations with unread messages never coming back, a refetch showing a sent message twice and
  a retry refused by the send limit; all are fixed. Known limits:
  - Presence dots go stale after an attendance correction, a leave decision or an auto-closed
    punch until the next resync, since only punches and work start and stop publish presence.
  - The order thread's message count includes removed messages, and for someone not in the thread
    it can be up to 30 s stale.
  - The seed path has no order threads.
  - Browser notifications come one per message; they are not folded like the toasts.
  - A message still sending is lost if the page is reloaded.
  - The first delivery after a page load can take more than 2 s (cause not found).
  - Every status move of an order wakes that thread's members, to keep its header card in step.
  - The six LCP budget checks fail on this machine, on the base commit too (machine load), and
    initial JS is 259.9 of 260 KB, so the next first-load byte breaks the budget.
  - Only your own owner flag in a group is known (the members API returns no roles).
  - When the first send in a new order thread fails, the empty thread stays in its members' lists.
  - The Browser notifications switch shows a change only on the next render.
  - Details has no Unhide, and focus is lost after Hide or Leave.
  - `#` order suggestions on `/chat` opened directly can be empty, since only orders already
    fetched are offered.
  - A window that is visible but not focused gets neither a toast nor a browser notification.
  - Save to notes stamps the time in UTC.

  The list is partial: minor UI gaps are tracked in `backend/TASKS.md` BE-40.
- 23 Nov (client order forms, `.superpowers/archive/plans/pdf-orders-and-order-form.md`, rulings and parked items in
  `.superpowers/sdd/pdf-orders-and-order-form/progress.md`; 90a31000 to c59fbf2e): an order can now
  be taken in from the client's PDF or image form. Each attached file is read in a limited child
  process (locked, unreadable and not-a-document files are marked; at most 30 pages kept), the rules
  read typed forms and keep the page and box of every value, and Claude reads scanned pages when it
  is configured (backend part: BE-24 in `backend/TASKS.md`). The Order inbox is rebuilt around the
  form: rush first then oldest, each detail beside the place it was read, a fix for each conflict,
  unsure, missing or unreadable detail, and Create waits until each is checked and the reading is
  done; a revision is applied to the order it revises (decision 99). The order page gains Read this
  first, the stage's values to search, type or check (names as `LAST, FIRST`, decision 100; QC ticks
  that block nothing, decision 98), All order details, and the form panel, which pops out and opens
  over the page on phones (web part: D4 in `TASKS.md`). Off until hosting (BE-11): no real mail
  arrives, so nothing is live; Claude stays off until `TITLECRM_ANTHROPIC_API_KEY` is set (decision
  101), and scanned pages are left "could not be read" for a person. Task 13 (6f7d7437, 709b469a)
  tested it: backend `tests/intake` (reading with built PDFs, bad files, Claude with a fake client,
  revisions, the documents API's 404s, the rules over the four mockup samples) and web vitest for
  `takeIn`, `searchForms` and `docView`; report in
  `.superpowers/sdd/pdf-orders-and-order-form/task-13-report.md`. It fixed a letterhead "CO." being
  read as the product, the reading job importing an infrastructure type, a hand-written
  capability check, the form panel's page area not taking focus (axe), and two repo-rule misses.
  Every web gate and browser check passed on a clean copy of 709b469a (LCP misses only where the
  base e5739d5c misses the same way); the backend gate passes but for two teardown warnings
  outside intake. The final review's fixes (`final-review.md`, `final-fix-report.md` in that
  folder): an unverified Claude value no longer replaces a different value the rules read, a rules
  instruction Claude left out is kept, a duplicate of an order the person cannot see says to ask a
  lead instead of "Nothing changed.", and the test admin holds `orders.read_all`.
- 21 Nov (phone bottom bar): the hidden screen-reader count on badged tabs took a row in the icon box, so badged tabs clipped their pill and badge and sat their labels higher; the icon rules now match only the icon box (1db6e8d2).
- 21 Nov (owner answers): casual leave is not encashable (decision 95,
  `backend/decisions/decisions-2026-11-21.md`): Install defaults adds Casual leave not encashable,
  migration 0079 turns it off for existing companies, and a settlement pays out no casual days; the
  web seed's settlement reads "Leave encashment: no kind of leave is paid out". Open decisions 5, 89
  (due today stays the IST day) and 96 (the QC rating's purpose, renumbered from the second 90) stay
  open with today's behaviour.
- 20 Nov (ui-redesign, web review fixes `.superpowers/sdd/final-batch/web-review.md`): "Nobody on it"
  is one count on both paths, an open order whose current stage has nobody and can start now: Overview,
  Team's tab and badge and Orders' chip agree (`tests/domain/oneCount.test.ts`); orders with only later
  stages unplaced sit under Later on Team. On the server it is `view=nobody` (the first 100 decide which
  exception stages are current and which cannot wait; past 100 the rest show under Later). Rate & pass
  keeps one rule (above). The leave kind form locks the yearly days of the kind flagged to earn the
  monthly figure (`monthly` on the seed, `earns_monthly_days` on the server), not of `pl`. Every pay
  screen says Paid to account, and My pay adds Claims repaid so its figures add up. Settings sections
  are `h2` under the page `h1`; Overview counts the team with you, Team's "Everyone else" without;
  Departments' Available uses the same rule; one shift-window helper; the order page's checkpoint
  reads hours and minutes; the palette and the report read `isMineNow`. Server gap: `/payroll/mine`
  rows carry no `reimbursed`, so My pay's server table shows Paid to account without a claims column.

- 20 Nov (leave, owner decisions 93 and 94 in `backend/decisions/decisions-2026-11-20.md`): leave
  counts working days only, the person's rostered days less staff holidays, on the backend
  (`attendance.working_days`; preview, filing, approval, balance and payroll's unpaid days) and on
  the seed (`leaveUse()`; My time and Approvals say "3 days · 2 working days, Sun 23 is your day
  off"); a span with no working day is refused. New companies start with Casual leave only, earning
  the Leave days per month (the type flagged `earns_monthly_days`, migration 0079); the demo company
  has Casual leave only at 1 a month, and the seed settlement figures were reworked. Review fixes:
  roster or weekly-off fallback is chosen per person, so every range counts a leave alike; Install
  defaults adds Casual unflagged when another kind already earns the monthly figure; the flagged
  kind cannot be retired; 0079 sets the flagged kind's yearly quota. Open question 92 asked whether
  Casual leave stays encashable (answered 21 Nov: no, decision 95).
- 20 Nov (ui-redesign, staff and lead audits, order page, My work and Orders): "my orders" is one
  rule, `isMineNow()` in `web/src/domain/orders/mine.ts` (the stage I hold now, or a Doc Req wait I
  hold), behind Orders › Mine now, My work's queue (both paths; late first), the order page's next
  order and the Counties column and peek; `tests/domain/myOrders.test.ts` holds them to one count on
  the seed. The Doc Req holder gets a work card ("Documents in: send back to …") and may add notes.
  The order page offers Move on only once a stage's work is done (Skip to … sits under Move to with a
  confirm), assigns each stage from one place, dates the rail's stage times and marks passed ones
  late, shows no actions while the server viewer block loads, names QC scores and holds Rate & pass
  until one is picked. The backend's `mine_now` view has no Doc Req holder yet (it has no Doc Req
  stage), so on the server the wait stays with the stage it came from.
- 20 Nov (ui-redesign, lead audit `.superpowers/sdd/audit/lead.md`, outside the order page): one
  presence rule (`web/src/domain/attendance/presence.ts`: Available, Checked in now, On leave, Off
  shift) drives Overview, Team, Team time and People; Overview's stage bars use the board's columns
  (`boardCounts`); "nobody on it" counts orders, and the ones that can start now
  (`web/src/domain/orders/unplaced.ts`) lead Team's Nobody on it with one picker and Assign all per
  order; the Team badge counts only people needing a look and orders whose checkpoint is past or
  within 4 hours; `tests/domain/oneCount.test.ts` holds the seed figures equal across them. Leads
  have Team time and Counties in the menu. Person page, Reports, Counties, Team time tabs, Approvals,
  the Orders board and Needs you chips trimmed. The Team badge is worked out in a chunk loaded after the
  shell (`web/src/domain/orders/teamBadge.ts`); initial JS 258.5 of 260 KB. Deferred: the order-page
  findings (7, 8, 9, 15, the Report button of 4) and New order (25).
- 20 Nov (ui-redesign, staff audit fixes outside the order page, My work and Orders): the bell tells
  staff only of late orders at their own stage, by number, linking to it. My profile is the person
  (role, shift, tenure, manager, About me without placeholder values) with links to How I'm doing,
  My time and My pay. My time's month is one line that agrees with Stats ("August 2026 so far …
  See Stats"); late marks and their Correct buttons moved to Stats, whose Work output counts today's
  finished stages; Next 7 days is one row of seven cells. A waiting correction, swap or overtime
  claim can be cancelled; a leave span names the days off inside it. Ask for… starts from the last
  day worked (with its recorded in and out, and Correct in and out fields), the next free working day
  for leave (warning of a waiting swap), and no default person for a swap; the leave summary is one
  line in the footer. My pay totals the payslips in a table footer and names the financial year,
  lists claims once, and asks for an advance in one row; a claim takes a date, an order number and a
  receipt number; every money field is the same input and every form names its approver. The palette
  shows an order as number · place · stage · due, mine first, ends with "See all N in Orders", and
  offers check in, correction, claim, advance and payslips. Sign-out is a small confirm naming the
  company; the sign-out card shows the company's name, not the vendor's. On the demo, Notifications
  leaves the account menu and Settings, and Security shows its sections with a one-line demo note.
  A leave's days count working days on the balance and in attendance alike (answered, see the
  leave entry above).

- 20 Nov (ui-redesign, check-in card): one `CheckinCard` (`web/src/shared/ui/clock/`) is the first
  thing on My work and My time, replacing My time's big punch card and My work's lower line: before
  the shift (greeting, "starts in", "late after" from the grace rule), late (warned only when it will
  be a late mark), working (live worked time, breaks, the shift bar, the same-day Office/Home switch),
  on a break, and done (with "Ask for a correction"). Worked, break and late minutes now hold across
  midnight on the seed (`elapsed()`; the 15:30–00:30 shift is tested). The server path has no break
  state: a break there is an out and an in, so it offers "Check in again" after an out.

- 20 Nov (ui-redesign, QC stage card and returned work): the QC card's "Rate & pass" is disabled
  until a score is picked, and while a defect score has no note, with the reason beside it ("Choose a
  score from 1 to 5 first.") in the solid muted disabled style; Send back's reason form still checks
  its reason on submit. Score (a compact 1–5 at the control height) leads the row, then the
  note and the actions; when they do not fit (1280 and 1440) the note and actions share the second
  row, as on the Search card; a phone stacks them at 44 px. Work QC sends back is in its holder's
  My work on both paths whatever day it was planned, with "Returned by <checker>: <note>" on the
  Now card and in Next up (seed: `domain/orders/returned.ts` over the order's log; server: the
  `mine_now` rows marked `sent_back`, the note read from the order's history). Backend gap: the list
  and `/my-work` rows carry no note, so each returned order costs one detail read; and `/my-work`
  lists a reopened stage only when its `planned_on` is today. Shots `.superpowers/sdd/stage-card/`.

- 20 Nov (ui-redesign, My profile): `/me/profile` is a personal hub (owner-approved mock): a hero
  (role and department, shift, tenure, who they report to, today's check-in, orders in progress),
  "How you're doing" for this week, this month or the last six months (stages finished against the
  period before, quality score and on time against the team average, hours against expected, days
  present with home and late), output by day, week or month against the daily target times the days
  present, quality per month, Coming up (leave left, next holiday, requests waiting, latest payslip,
  each a link), Recently finished and a read-only About me. The figures come from the Stats functions
  (`domain/stats`, `monthStats` over the day facts), `stageWorkOf`, `heldStages`, `qcAverage`, the leave
  balances and the payroll book; the period helpers are `domain/stats/profile.ts`. A person's Work tab
  shows the same section for whoever may read their performance. On the server stages finished, on
  time, output and the team quality average (for an account without `quality.view`) have no source
  and are left out, and Recently finished lists the rated stages. Shots `.superpowers/sdd/profile/`.

- 20 Nov (ui-redesign, settings): owner feedback that Settings had no difference between heading and
  text, and that Workflow could not be used without training. Settings now has one type ladder in
  `kit.css` (`.tf-set__title` 22 px semibold over a rule, card titles 18, card notes 14 in `--ink2`,
  field labels medium, help 13), so every section gets it. Workflow opens on "How the workflow
  works": the five stages as a row (department, which stage a QC checks, hours allowed, the waits
  that return to it), a worked example, a stage editor with plain fields, and an "If you save" /
  "Before you save" line per change before the draft bar saves it. Still fixed, because the
  backend has no write for them: which stage checks which, and the stage list itself (phase 5);
  time allowed stays edited in SLA and turnaround. Shots `.superpowers/sdd/settings/`.

- 20 Nov (ui-redesign, server lists): Orders and All invoices ask the server for one page at a time
  (`GET /api/orders/list`, `/orders/{id}/neighbours`, `/invoices/list`) with the filters, search (250 ms),
  sort and page in the address, and the tabs, Needs-you line, option counts and invoice totals come from
  the response. The seed path runs the same query over the seed (`domain/orders/ordersQuery.ts`) with the
  server's rules for due windows (the staff-zone day) and Upload (belongs to RTS). `DataTable` has a server
  mode. The 1,000-order read-all and its "truncated" note are gone, and so is the working set that replaced
  it: every screen that totals orders (counties, workflow tab, dashboard, My work, client page, palette,
  commitment report, people load) now asks the server, and the seed runs the same query. Delivered opens on
  the most recently delivered order. Billing's month view and Who owes what use `/invoices/list` and
  `/invoices/ageing`. Stage budgets' risk list reads `/orders/budget-risks`; company export leaves orders out on the server.
  The seed All invoices screen is unchanged (small seed set). Initial JS is within 260 KB. `web/scripts/lists.mjs` proves, with a
  mocked API, that `/orders` asks for one page and that Delivered reaches an order past the first 1,000.

- 20 Nov (backend, staff see every order read-only): owner decision 92. New switch `orders.read_all`
  (migration 0078) on the Staff and QC templates in place of `orders.view` at company scope; staff keep
  every write on their own stages only, see an order's charges with their amounts (owner, 20 Nov) but
  never its fee, rates, price or invoices, and `/orders/list` counts the lead views plus the personal feeds for them. One refusal test per
  order write route and an architecture rule enforce it
  (`.superpowers/sdd/staff-orders/task-1-report.md`).

- 24 Nov (backend, leads see every order read-only): the Team lead template lists `orders.read_all`
  (template version 2, migration 0082, owner 24 Nov). Leads already saw every order through the
  company-wide `orders.view.all`; this puts the right on the template itself, so anyone can search for
  any order and one that is not theirs opens view-only.

- 20 Nov (web, staff see every order read-only): Orders has Mine (default) and All orders for anyone
  holding "See all orders" (Settings › Roles › Sensitive data; on for the seed Staff role). An order the
  viewer cannot act on (`canAct` in `web/src/domain/orders/orders.ts`: the server's viewer flags, or on the
  seed a lead or someone on a stage) opens with a view-only banner, no step actions, no note box and a
  read-only charges list; the palette and ‹ › reach every order. Mine's Waiting is `view=waiting&with=me`.
  Journeys cover the seed and a mocked server refusal.

- 20 Nov (backend sign-in): sessions last up to 24 hours (owner, 20 Nov; idle lock stays 30 minutes). The
  security review's fixes are built (`.superpowers/sdd/auth/security-fix-report.md`): a breached right
  password answers like a wrong one and mails the person, the per-IP limits, proof-of-work rate and spent
  proofs are in PostgreSQL (migration 0075) and a deployed API needs ALTCHA, an unknown browser needs the
  email code before enrolling a second factor, a disabled password alerts and emails, and the low findings.
  The sign-in and lock screens need the copy listed in that report; the old prototype API no longer serves
  `/api/auth/*`. Open decisions 89 and 90 are new.

- 19 Nov (ui-redesign): personal stats. My time has a Stats part, and People › person › Time is the same page for the
  chosen month (tiles with Home days, hours against the schedule, weekly bars, a day-by-day table, work output).
  Leads see their departments, admins everyone; Team time's Month names link to it. Both data paths. Seed in and
  out times for past days are derived, not recorded. Open: the server holiday names depend on the SLA holidays read.
- 19 Nov (ui-redesign): redesign step 7, the final phase.
  - `knip` is clean (f4ad69b).
  - The tests were rewritten to what the product needs: 177 files and 1,365 tests (75 failing) became
    148 files and 1,284 tests, all passing. Repo guards were added: the Commitment report kept out,
    old names, every shared piece on the gallery, contrast in all seven themes, and class names
    that have a rule.
  - Every browser gate was run in all seven themes at 1440 and 420 px: smoke (axe), journeys (now
    with the appearance walk), check:pricing, flows orders, billing, hr and setup, look:guard 18 of
    18, and budget.
  - The whole-branch review was split three ways, into the shared kit and data, HR and auth, and
    production and business. It found 41 issues: none Critical and 5 Important. Among the Important
    ones were a list link that left the app, People never showing "On a break", Sent today
    counting by arrival, the week chart keyed off UTC, and the server's My pay leaving out overtime
    and unpaid days.
  - One fix round and a scoped re-review followed (9/10). Its three minor regressions were fixed.
    The two items queued by step 7 also landed: a closed Settings section names the permission it
    needs, and the loan approval card names its first payslip.
  - Reports and rulings are in `.superpowers/sdd/final-*.md` and `final-carry.md`.
  - Not run here: the server data path walks in `final-carry.md`, because they need a database
    this checkout must not use.

- 19 Nov (ui-redesign): redesign step 6, business, people and settings (plan
  `ui-redesign-6-business.md`, commits dbef4a0 to 4e3d597). Built on both data paths unless noted.
  Settings is one page: `SECTIONS` in `src/app/settings.ts` lists 20 sections in ten groups, each a
  lazy chunk, and the time, leave, pay, loan, petty cash, county, production, security,
  appearance and notification rules all moved into it; typed values save through the draft bar,
  switches act at once. Billing and Payroll are monthly checklists (`Steps`); the invoice has
  its own page and the payslip prints on paper, marked DRAFT or VOID. Clients and prospects
  are one list with a prospects board, and the client and prospect pages are rebuilt. People has
  its own page and the person page is rebuilt for admins; Team time, Petty cash, My profile,
  Notifications, the role page, Security, and the split sign-in and lock screens (owner-approved
  mock v3; the lock lists the open screen and unsaved changes, and knows no lock time but the one the
  tab saw) are on the new kit. Leave, comp-off, Loans
  and Team time no longer decide anything: they say "N to decide in Approvals". Two bugs the
  reviews found are fixed for good: a payslip counted claims twice (Net pay is now net less
  claims, paid is net), and a double press opened two confirms (`UiProvider.ask` ignores a title
  already open, the confirm ignores its scrim for 700 ms, and `Held` is the one in-place guard).
  `web/CLAUDE.md` has the rules ("Settings is a table", invariants 2, 3, 6 and 7). Not run, by
  the owner's rule (18 Nov): the scripts and every server path of these screens; the carries for
  the final test phase are at the end of the plan and in the progress file.
  Open points the owner should see (the plan's rulings have all of them; each is also a question
  in `docs/open-decisions.md` where the owner decides):
  - Billing steps differ by path: the seed has no stored draft, void or credit note, and the server
    has no "send" write and no statement. A path leaves out the step it cannot do. The other way
    is new work in the backend and a seed draft store.
  - Payroll's "Finish the review" is page state and decides nothing (neither path has a write for
    it), so it asks again after a reload. Approval is still refused or allowed by today's write.
  - Team time keeps its gate, `all`; an HR role without `all` still gets no Team time. Opening it
    is a new rule (decision 24 asks).
  - The role page keeps its confirm-with-reason in place of a draft bar, because a permission
    change is consequential (decision 85); "Who holds it" has no Add (a role is given on the
    person's Access tab). My profile is read-only, as the brief says (86). Account menu ›
    Notifications opens Settings; the bell keeps its own panel. Each costs one button or form to
    change.
  - Someone holding `people` lands on a person's Overview; a lead lands on Work (87). One default.
  - Holidays and Products show one sentence on demo data ("fixed on demo data"). The server path
    of every Settings section was read, not walked.
  - Team time, Petty cash, My profile, Notifications and People were drawn by the implementer
    without approval (`docs/redesign/ui-2026-11/mockups/`); the reviews accepted them (88).

- 19 Nov (ui-redesign): redesign step 5, the lead screens (plan `ui-redesign-5-lead.md`, commits
  c1c125c to 4e3d597, the person page shared with step 6). Approvals is one inbox over seven kinds
  of request on both paths (leave, correction, overtime, swap, comp-off, loan, claim): each card
  carries its own decide write, a decision has no Undo, focus moves to the next card, and one
  button approves the requests with nothing to check after asking once. Team is one page (Now,
  Today's load, Nobody on it) and the assignment rules are Settings › Assignment rules;
  Overview answers what needs the lead now; Reports are five tabs under one period row; Hiring is
  a board with a peek; the person page opens from Team on Work, Quality and Time. Not run, by the
  owner's rule: the scripts and the server path of Approvals (focus after a refetch, stale refusal,
  comp-offs, loans without `pricing`) and of Reports.
  Open points the owner should see:
  - What counts as "nothing to check": leave with no flag (cover at or above the minimum, inside
    the balance and the notice), overtime not above the clock, an agreed swap, a comp-off. A
    punch correction, a loan or advance and a claim are always read one at a time. Costs if
    wrong: `clean` is widened or narrowed in two files.
  - Kinds by path: the seed has no comp-off requests, the server no claims; on the seed, loans and
    claims are decided with `pricing`, so a seed lead's inbox holds leave, corrections, overtime and
    swaps.
  - Reports keeps one period row, not one period for all data, and no department picker across
    tabs: the seed's Day tab is by received day, Work is live and Money by calendar month, and
    re-cutting them would be new logic over sample history.
  - Hiring keeps its gate (`people`, `recruitment.view`), so the mockup's look-only lead view is not
    built.
  - Not built from the person-page mockup, each a new function or new data: "Give an order",
    "Send a message", "Change target or level", the eight-week charts and "where today's time
    went" on the seed.

- 19 Nov (ui-redesign): redesign step 4, the staff and QC screens (plan
  `plans/ui-redesign-4-staff.md`, commits from aaa5ace on). Built on both data paths unless noted: the shared next-step reader (Task 1);
  My work with its card, "For you" and a one-line punch (2), and How I'm doing as a tab inside it
  (3); Orders with 54 px rows and one fact per cell (4); the order inbox as a view of Orders (5);
  the order page on `ActivityFeed` and `Composer` (6); New order in three sections (7); Counties
  as one page with the link check in its head (8); My time with one Ask for… and one list of
  requests (9, 10 for the server); My pay from payslips, claims and loans (11). Presses are held
  off what a closed dialog or peek uncovered (400 ms, `pressHold.ts`) and off a card's second
  press (700 ms); `web/CLAUDE.md` has the rules (Gates, "One fact per cell", the kit's Press
  holds, "Addresses and the menu", section 7). Rulings made along the way are in
  `.superpowers/sdd/ui-redesign-4-staff/progress.md`. Not run, by the owner's rule (18 Nov): the
  scripts and every server path of these screens (My work, My time, My pay, the inbox, New order);
  the carries for the final test phase are in the same file.
  Open points the owner should see (the plan's Ledger has all of them):
  - Ledger 3: My work has no full punch clock, only a one-line punch after the card; the clock's
    home is My time. One more tap at the start of a shift for one home of the punch.
  - Ledger 7: Ask for… reuses today's forms. The mockup's richer fields (an advance over 1 to 3
    payslips, claim kind and paid-on, overtime per shift) would be new rules and are left out.
  - Ledger 8: a server staff account can no longer read the Leave policy; balances and the apply
    form's preview carry the rules that touch the person, and the policy is in Settings › Time
    and leave.
  - Ledger 9: staff "I found the right link" is not built, because no write exists for it.
  - A "nice to have" link type still counts as missing on Counties, as before; say if it should
    not (this inflates the missing counts).
  - The seed has no overtime month cap. This and the link-type question above are now in
    `docs/open-decisions.md` (83, 84).
  Placeholders left, since replaced: step 5 rebuilt Approvals and step 6 took the decide controls
  out of Leave and Loans (their parts stay as lists) and rebuilt Clients.

- 19 Nov (ui-redesign): redesign step 3, the shell and navigation (plan
  `plans/ui-redesign-3-shell.md`, commits 27b4bbb..05d8c80 plus this record). One rule,
  `menuFor(whoOf(me))` over the `SHOW` table in `src/domain/auth/menu.ts`, gives each person a
  menu shaped by what they hold, on both data paths; the sidebar, the phone bar, the drawer, the
  palette's pages and the landing page all read it, and sign-in lands on `homeOf()`, the menu's
  first item. The screens moved to their new addresses (`/me/time`, `/me/pay`, `/people`,
  `/approvals`, `/time`, `/orders/inbox`, `/clients/prospects/…`, `/settings/$section` …); an
  address that merges several of today's screens is a host (`HOSTS` in `src/app/parts.ts`,
  `?part=` picks the part, a Section switch shows when a person sees more than one), and every old
  address still opens and redirects through one table (`src/app/redirects.ts`), with its query kept.
  The shell is restyled: the top bar holds Search, the IST and ET clocks, the bell and a 44 px
  account button, its height one token (`--topbar-height`, 72 px, 60 at 820 px and below); the
  trail moved to the top of the page; the account menu has six entries; at 820 px and below
  everyone has the phone bar (`--bar-h`), whose More opens only what the bar lacks while the
  burger opens the whole menu. A navigation that changes only the search keeps the scroll
  (`useGo`). The loans store left the first load (`loanOwners` carries only who owns each loan),
  which brought initial JS back from 257.7 to 254.1 KB. The Commitment report is unchanged:
  `look:guard` holds the old frame around it and `.tf-column` takes its background, so the sheet
  draws no seam. `web/CLAUDE.md` describes it (Gates, invariant 3, section 7 "Addresses and the
  menu" and the palette, "Keyboard, theme and phones").
  Placeholders, and what replaces each:
  - The hosts: `/mywork` (My work, How I'm doing) and `/counties` (Counties, Link health), My time
    and My pay, by step 4 (tasks 2, 3, 8, 9 to 11); `/team` (Team, Assignment) by step 5 task 2;
    `/clients` (Clients, Prospects), `/payroll` (Payroll, Payslips) and `/settings/$section`
    (Company, Integrations, Setup checklist) by step 6 (tasks 1 to 5, 9 and 10).
  - `/approvals` is a list of links to where each kind of request is decided, until step 5 task 1;
    `/people` is Company's Staff tab on its own page, until step 6 task 11.
  - Order inbox is reached from Orders' page-head menu until step 4 task 5 makes it a view of
    Orders; `/leads/new` and `/loans/new` stay pages until steps 4 and 6 make them dialogs.
  Open points the owner should see (the plan's Ledger has all of them):
  - Team time is in the menu with `all` and `people`; the route still opens with `all`, so a lead
    reaches it from Approvals and the palette. An HR role without `all` is refused by today's gate
    and gets no Team time until step 6 rebuilds the screen (Ledger 3).
  - On the server My time has no Attendance part: a person's own attendance there lives inside the
    team screen behind `all`. The clock stays on My work; step 4 builds My time for both paths
    (Ledger 6).
  - Menu counts are today's facts on their new items; Approvals and My work get theirs with their
    screens (Ledger 9). Admins no longer see the broken-link count, because Counties is in the menu
    only without `all`; they reach link health from Counties and the palette.
  - More opens only what the bar lacks, not the whole menu as drawn (supersedes Ledger 11).
  - A server loan keeps My pay in the trail even when it is someone else's, because the shell does
    not know a server loan's owner.
  Not tested, by the owner's rule (18 Nov): every task ran lint, typecheck and build (look:guard and
  budget were also run). `journeys.mjs` has the menu walk per role and the redirect walk, and the
  flows and `shots.mjs` were moved to the new addresses, but none of them has been run; the walk of
  the phone bar, More and the drawer is not written. All wait for the final test phase.
- 19 Nov (ui-redesign): redesign step 2, the kit and shared components (plan
  `plans/ui-redesign-2-kit.md`, commits f3ccf5c..c645202 plus this record). `kit.css` was redrawn a
  family at a time under the class names the wrappers already emit, so every screen picks up the
  new look with its behaviour and props unchanged: buttons (pills, 44 px), chips and pills,
  status drawn as the nearest of six palette hues, tabs and segments, fields (48 px), pickers,
  forms and the draft bar, cards (tonal, no border, no shadow, 18 px corners), figures, facts,
  lists, banners, empty states, avatars with a presence dot, menus, dialogs, the peek panel,
  toasts on the inverse surface, the board, the stage rail, meters, the DataTable and its filter
  bar, the shell's class names and the sign-in pages. New shared pieces for steps 3 to 6: `Steps`,
  `SettingsLayout`, `Paper`, `RequestCard` / `ApprovalCard` / `DecidedRow`, `ActivityFeed` /
  `Composer`, `BarList` / `ColumnChart` / `StackBar` / `Legend`, `PunchClock` (the punch card now
  renders through it) and `WorkingCard`. The alias block is gone: 115 files moved to the new token
  names, and the Commitment report is held by a guard on every kit rule, a frozen copy of its old
  rules (`classic.css`, the fourth stylesheet) and a reverse map in its token block; `look:guard`
  printed 18 of 18 unchanged after every task. `/gallery` shows every shared piece in every state,
  with theme, text size and density switches and long-text specimens, and `SMOKE_ROUTES` lets smoke
  audit it. `web/CLAUDE.md` invariants 2, 5 and 7, "Toasts, dialogs", "Keyboard, theme and phones"
  and "Security headers and the gallery" describe it.
  What every screen looks like now: the new kit on the old layouts. Pages keep today's structure,
  widths and sections; the page head draws no band; tables read the person's density; the shell
  (sidebar, top bar, the sheet's frame) keeps its geometry until step 3.
  Rulings the owner should see (the plan's Ledger has all of them):
  - The shell's look and geometry are step 3's; the page scrolls as a whole, not inside a framed
    sheet as in the mockup, so filling tables, sticky heads and the action bar keep working; the
    content width is not narrowed to the mockup's 1100 px until steps 4 to 6 rebuild the screens
    (Ledger 4).
  - `density` is gone from `DataTable` and `MatrixTable`: row height is each person's (Settings ›
    Appearance), so Orders and My work lost their compact default. Rows are 44 px with one line and
    about 55 with two; a pill or avatar over a sub-line makes 57 to 61, trimmed when the screens are
    rebuilt (Ledger 6).
  - `destructive` (17 buttons) is a quiet red outline, so no screen gained a loud button; the filled
    red is the new `danger`, used only by a confirmed loss (Ledger 7).
  - Meta lines (`.tf-muted`, table sub-lines, hints) are now the second ink, `--ink2`; screens that
    used `text-muted-foreground` keep full ink until they are rebuilt (Ledger 9).
  - Also: the guard is a selector, not `@scope`, because `@scope` needs Firefox 146 and the floor is
    128 (Ledger 1); the More columns cue sits over the header and takes no clicks, so it no longer
    scrolls the table (Ledger 5); a status colour with no clear hue, or pure red, draws the neutral
    or the pink pill (Ledger 8); `DecideButtons` stays Approve then Decline with the reason optional;
    small row tools are 28 px on a mouse and 44 on touch.
  Not tested, by the owner's rule (18 Nov): every task ran only lint, typecheck and build (all pass;
  look:guard and budget were also run); tests and browser checks wait for one final test phase,
  which rewrites the suite. Known stale or missing there:
  - `contrast.test.ts` (PAIRS name deleted tokens; add `--ink2` on `--accent-soft` and
    `--warning-soft`), `foundation-kit.test.ts` (its `rule()` helper expects unguarded selectors;
    DataTable, grip, heading and placeholder cases), `hygiene.test.ts` (still allows the retired
    radius and shadow steps), `statusPill.test.ts` (not updated for `hueOf`).
  - Not written: `kitGuard.test.ts` (it would have caught the mangled `@media` found in review),
    `legacyNames.test.ts` (must catch the bare `(--x)` form and allow the tooltip's classic branch),
    `gallery.test.ts` (`NOT_SHOWN` also needs `ConfirmDialog`, `ModalGuard`, `DialogTop`),
    `tests/lib/hue.test.ts`, `tests/lib/share.test.ts`, and the journey that clicks a row under the
    More columns cue.
  - `smoke` and `shots` still toggle `body.dark` (only `look:guard` was moved to `data-theme`), so
    the seven-theme axe sweep has not run; Gate C (journeys, check:pricing, the four flows) has not
    run on step 2; knip flags `DEFAULT_APPEARANCE`, `readAppearance`, `resolveTheme`, `HUE_HEX` and
    `BarSeg` until their tests or screens use them.
  - For the axe pass: a header ⋯ partly under the More columns cue on touch; a new container
    (`.tf-req`, `.tf-nowcard`, `.tf-punch`, `.tf-hbars`) collapses in a shrink-to-fit parent.
  Carried to the screen steps: My work keys `WorkingCard` by order id and sets `busy` on Finish
  (step 4); trim the Orders Stage and Property cells to one primary fact (step 4); the board card's
  open link is 24 px on touch; `Timeline` and `Sections` are deleted with their last callers.
- 18 Nov (ui-redesign): redesign step 1, the foundations (plan `plans/ui-redesign-1-foundations.md`,
  commits 4c2ca03..954400a). Seven themes keyed by `data-theme` on `<html>` (Day, Paper, High
  contrast; Night, Catppuccin Mocha, Lamplight, High contrast night), new radius, shadow and type
  scales with a Large text size (`--ts`), the faces Google Sans Flex and Roboto Mono, and each
  person's theme, text size and density kept in `src/shared/lib/appearance.ts` and applied before
  first paint by `web/public/theme.js`, chosen on Settings › Appearance (`/settings/appearance`,
  from the account menu and the palette). Density left the tables' View menu. `web/CLAUDE.md`
  invariants 2 and 5 and "Keyboard, theme and phones" describe it.
  Until step 2 the app shows the new colours, faces, weights and themes on the old kit's shapes:
  an alias block maps the old token names onto the new ones, so layout, radii (6 and 12 px) and
  sizes (body 14 px) are unchanged, the page head and sidebar are flat in the sheet's colours, and
  nothing has a shadow at rest. The Commitment report keeps its old look through its own copy of
  the old tokens and fonts. Rulings the owner should see (the plan's Ledger has all of them):
  a person's old table density (`titlecrm.tables`) is not carried over; the Appearance page has no
  Sample card until step 2; the theme is read before sign-in from a device copy of the last one
  applied (`titlecrm.theme`), so signed-out screens show that; ↑, ↓ and ∕ are not in the new faces
  and fall back to Arial or Courier.
  Not tested, by the owner's rule (18 Nov): tests and browser checks are deferred to one final test
  phase, and only lint, typecheck and build ran (all pass). Known and waiting for that phase:
  `contrast.test.ts`, `foundation-kit.test.ts` and `hygiene.test.ts` still describe the old tokens;
  `smoke`, `look:guard` and `shots` still toggle `body.dark`, which no longer themes anything;
  plan Task 7 (smoke in every theme, the appearance journey) and its contrast fixes; knip flags
  `DEFAULT_APPEARANCE`, `readAppearance` and `resolveTheme` until those tests use them. The tooltip
  (`bg-sidebar text-white`) fails contrast in the light themes and is restyled in step 2.
- 18 Nov (ui-redesign): `look:guard` against baselines saved from `main` gives 0 of 8 unchanged: the
  report was rebuilt before the navy work (372be7f and others: no Which order head, new Preview with
  Schedule A and B, print button); at 2183509, before the navy work, it matches today's branch in 7 of 8
  and the eighth differs by 41 pixels of 2 levels in the phone top bar, so the navy work did not change it.
- 18 Nov (ui-redesign): step 0 backend fixes landed: cancel and reopen on a waiting order, the
  nobody-available alert by department members, and the 0066-0070 constraint validation split into 0071.
- 18 Nov (committed on navy-redesign, not pushed): the orders redesign and the configurable
  workflow, plans `.superpowers/archive/plans/orders-redesign.md` and
  `configurable-workflow.md`; decisions in `backend/decisions/orders-redesign.md` and
  `configurable-workflow.md`; migrations 0063 to 0070; contract regenerated.
  Shipped:
  - Navy polish: one pill style, no per-row zone chips, calm cells and cards; three corner sizes
    (6 px, 12 px, round; every card 12 px on all corners; the Commitment report keeps its own);
    the `Late · 3h` pill in the Due cell and a header that lifts only over scrolled rows.
  - The order page without tabs: head, stage rail, a work panel worked out by `nextStep()` (from
    the server's `viewer` block on a server order), one Activity feed, Charges, details
    (`web/CLAUDE.md` invariant 3). QC rates and passes in one move, or sends back with a reason.
  - Orders list and filters: role views (Mine now, To check, Open first), chips for Stage, Due,
    With, Client and More, saved views, With column (holder and desk state), "sent back",
    waiting lane on the board, Waiting tile on the dashboard.
  - Team page (`/team`) for QC and leads: who is working, idle or needs a look.
  - Configurable workflow phases 1 to 4: waiting statuses, the waiting grid (who may set them
    per stage), works and sees per department and stage, QC words, edited in Company › Workflow
    with one versioned save; statuses retire, never delete; one reader (`useWorkflow()`) on both
    paths.
  - One QC score (1 to 5 with a word; older ratings took the least of three).
  - Charges everyone on the order sees (kind, payee, paid how, receipt), billed at cost once as
    their own invoice line; no approval.
  - Holder waits by the grid: Search and Search QC holders set and lift all five with a reason
    (`order_waits`).
  - QC send back to the stage it checks, with a reason; the row says "sent back".
  Not yet run (the owner deferred testing, then stopped it): the full web gates (lint,
  typecheck, tests, knip, build, budget), the full backend pytest, the browser checks (smoke,
  journeys, the four flows, check:pricing), `look:guard`, and the real-backend walk. Shown
  locally from a vite build on :4182. The per-task and whole-branch re-reviews were folded into a
  merge-time review that has not been done.
  Known leftovers and parked:
  - Commit 9437841 does not build on its own (it swept in the order page's deletions); fine under
    a squash merge.
  - Contract 61d7ced removes 65 lines that look like schema moves; oasdiff judges at merge.
    Refusal codes are not in the contract.
  - Migration 0064 makes `score` NOT NULL (a deploy note); 0065 was edited in place, so a dev
    database already past it keeps the old backfill; invoice lines drafted under e2350b6 have no
    `cost_id`.
  - Test gaps carried to merge time: waits (WF3 2–5, 11), workflow save (WF5 3, 6, 8, 9), screens
    (WF7 5, 7, 8), the Reports score column; `workflow.test.ts` does not restore its seed.
  - `company` reads department ids by a raw RLS-scoped select; import-linter to confirm at merge.
    Privacy export and erasure for `order_waits` not checked.
  - Web: the server list filters `waiting` and `mine` are unused (the list filters in the
    browser); with a viewer block, Cancel is only in the head's ⋯ when the server offers no
    cancel target; two fallback refusal sentences are the web's own; `src/data/types.ts` is over
    the line limit.
  - Parked: paused timer minutes (no worked-minutes data); desk idle by department key; the
    phone `/orders/new` landscape bar.
  - Non-fees viewers see whether a charge is billable (a yes/no, not money). A late charge needs
    a lead to reopen the order.
  Open for the owner: 78 (a lead sends back without a reason), 79 (order alerts share the breach
  mute), 80 (token and colour direction, pending), 81 (phase 5, editable stages, later).
  Merged with main's backend review fixes: the order's published `events` keep main's seven kinds
  (`rules.EventKind`), every stored kind (`rules.Logged`, with work marks, notes, charges and waits)
  shows in `activity`, whose `kind` is plain text.
- 18 Nov (committed on navy-redesign, not pushed): shared UI polish against the owner's bar
  (`web/CLAUDE.md`, "One fact per cell"). The Due cell says one thing with one quiet line, the
  zone moved to the column header, order numbers, dates and times left the mono face, the stage
  pill lost its numbered circle, owners show held avatars or the word "Unassigned", table rows
  are 44 or 56 px, read-only values are text (`Facts`), the order's Details tab reads as text
  until Edit details, page heads keep at most three buttons, and the table header's scroll
  shadow shows only over scrolled rows with no column seams. Gates, smoke, journeys, the four
  flows, the pricing check and look:guard pass. Leftovers: editable forms elsewhere still show
  values in inputs, and many report and HR screens still set money and counts in mono by hand.
- 18 Nov (committed on navy-redesign, not pushed): visual refresh. Every page head is now a navy
  band (colours in `web/src/styles/tokens.css`, white text) holding the title,
  parent link, figures and actions; the DataTable's header colour is the one other colour family
  and no new hue was added. Fields are 42 px tall with units and zones inside the box and a clear
  error line; tabs, pills, figure strips (`Kpis`), panel heads, choice cards and in-page section
  pills (`Sections`) share one look; the sidebar marks the selected item; board columns take their
  stage colour; late rows and cards carry a red edge (`is-late`). All pages in Production,
  Business, HR, Reports and Company settings moved onto the band. The tokens and the rules for
  keeping the Commitment report unchanged are in `web/CLAUDE.md` (invariant 2); the report is
  checked by `npm run look:guard` (8 of 8 unchanged). Gates, budget, smoke, journeys, the four
  flows and the pricing check pass.
  Known leftovers:
  - No band yet: the order, client, lead, loan and payslip detail pages, Orders, New order and
    the Platform console. The Commitment report keeps its old look on purpose.
  - The sticky main-action bar above the bottom nav on phones moved to the orders redesign (the
    order page's next-step bar, which defines each page's main action). Forms end in an action
    band and full-width buttons on phones.
  - Inside the band a CopyButton turns glass like the other secondary buttons.
  - The stacked stage bar on the dashboard was not built; the existing stage pipeline stays.
  - A manager's own leave balance sits below the team table as plain figures, not in the band.
  - On the demo data My work shows the band and the check-in card, two navy blocks; My performance
    shows its date-range bar below the band it drives; on phones the figure strip now comes
    before the board.
  - On phones a figure strip scrolls sideways with tiles 52% wide (the earlier 42% made labels
    wrap), so the next tile is only half hidden.
  - A warn-toned tile loses its tint inside a strip; an urgent pill turns plain navy when
    selected; the working-now card has no Finish (finishing stays on the order page).
  - The date picker's zone pill looks different from an input's zone add-on; "Optional" turns red
    with the label on an invalid field; a choice-card group has no invalid style.
  - The "Sent" ring is 2.97:1 against its fill in dark mode (the stage colours are company data,
    so it is the owner's call); the lighter navy mark on the band's right end is 3.9:1, so
    eyebrows and parent links stay at the left.
  - The section pills do not follow the scroll, and tab views switched by a segmented control
    have no section pills.
  - The journeys do not check the phone trail, and no feature tests exist for the new pieces
    (the repo allows tests only for repository, domain and library rules).
- 17 Nov: backend review fixes, no API change (contract unchanged, 6472 tests pass). Bugs: a day
  taken as an approved comp-off is no longer also paid as overtime (claims share one lock, a pay
  run skips such days); cancelling leave locks the person before re-sequencing unpaid days; a
  first pay save without a CTC writes no false CTC history; a late "too large" retry no longer
  overwrites a finished report export; settlement approval locks its month's run; double drafts,
  double exports and passkey options are guarded. Shared core helpers (`advisory_lock`,
  `get_or_404`, `conflicts`, `contains`, `periodic`, `platform_context`, `ZERO`) replace the
  module copies; the one-query-per-row reads in petty cash, loans, leave, ratings, reports and
  invoices are batched. Owner questions 76 and 77 in `docs/open-decisions.md`.
  CI's oasdiff refused the work-tracking push because `work_started` / `work_stopped` grew the
  published order event `kind`: the order history now leaves work marks out (the desk and time
  worked still read them), so the published enum is back to its seven values.
- 17 Nov (committed on redesign-navy, not pushed): work tracking, plan `plans/work-tracking.md`.
  A stage's holder presses Start / Pause on My work or the order page (migration `0062`,
  `order_stages.working_since`, one per person, events `work_started` / `work_stopped`); every
  write that takes the stage away ends it, and check-out (or the next check-in) ends it too.
  `GET /orders/desk` shows who is working on what: everyone sees themselves, QC sees the
  department theirs checks, a lead their department, admins everyone; it is on My work for QC and
  on its own Team page (`/team`, sidebar item with a Needs a look badge; Assignment links to it). Stages carry the holder's name (the Owners column works for staff).
  My performance shows time on orders (`GET /orders/time-worked`). Checked as JP, Sathya, Ashok and
  Harry on `keystone-test`. Not built: alerts to QC and leads when someone is idle (needs the
  owner's choice, see the plan ledger).
- 13 Nov (not committed): staff follow every order, on the owner's word. Backend migration `0061`
  gives the Staff (`processor`) and QC templates `orders.view` at company scope (roles still
  matching the old template follow; customised ones are left alone); a note needs `orders.work`
  reaching the order (403 `orders.not_your_order`), so Sales and Accounts, who hold none, can no
  longer add notes; the full late-order alert goes to `orders.move` holders beyond own scope, so
  Sales and Accounts no longer get it; the past-due badge counts only one's own orders at own
  scope. Every order now carries `client_code`, `client_name`, `product_code` and
  `product_name`, because staff cannot read `/clients`. Front end: Orders lists every order for
  staff with an "At my stage" pill; someone else's order says "View only", offers no Cancel or
  Move and refuses notes. My work for a server account is a new screen (`ServerMyWork`): real
  date, the server's queue with checkpoint and due, load against target, punch clock, month and
  leave; no seed figures. Copy buttons on order numbers, addresses, file and parcel numbers,
  emails, phones, invoice numbers and county links. Checked as JP Ramesh on `keystone-test`.
  Still open: owner avatars say "not on the server yet" though stages carry assignees (staff
  cannot read `/staff` for names).
- 13 Nov: the whole product flow walked once on the backend (`keystone-test`), each step as the
  person who does it: an order email became a draft (file number, product, address, county and
  borrowers read; client chosen by hand, since no client has that sender on file), the admin
  created ORD-00020, the engine gave all five stages to one person each, Uma, JP (rating the
  search), Ashok, Damodaran (rating the typing) and Gowthami moved it to Sent, the admin drafted,
  issued and was paid INV-2026-0005, and the order history holds every step. Fixed: My work told
  a server staff member "No department · target 0" (now the server's target), and the history
  tab still said assignments, notes and ratings were not on the server. Seen, not fixed: My work
  mixes the seed's day (08/03/2026) with the real one; MGR, invoiced once a month, now has two
  invoices for 2026-11 (the second for an order delivered after the first was issued).
- 12 Nov: full audit (code review of the day's changes, backend performance on the dev database,
  TanStack and render cost) and fixes, not committed. Full backend suite before the fixes: 6,416
  passed, 1 failed (an expected-permissions list without the intake permissions, fixed).
  Backend: an email nested too deep to parse is recorded as failed with its headers instead of
  crashing the webhook (`parsing.parse`, `unreadable`); the first intake address is issued under
  a per-company transaction lock (two first reads gave a 500); unbilled orders use `NOT EXISTS`
  instead of `NOT IN`, which turns quadratic once invoice lines outgrow `work_mem`; migration
  `0060` adds `ix_orders_open` and `ix_order_stages_finished_by` (a staff member's orders read
  every stage in the company before). Web: the order Assignment tab locks without
  `assign.manage`; intake Create needs `intake.manage`; intake reads drafts per status and the
  server's waiting count (it stopped at the newest 200); order edits send the status and version
  of one read; note and cost writes refresh only that order, order, assignment and intake writes
  refresh the badges; report and security query keys carry the account and company;
  `allOrders()` and `openExceptions()` are cached on their inputs, and the Orders page memoises
  its rows and defers the search (first keystroke 305 → 198 ms, then about 60 ms, dev mode).
  Found and left for the owner: every request opens three transactions (identify, resolve, work)
  with a pre-ping each; the dashboard poll loads all-time billing every minute; order search is a
  sequential scan (needs `pg_trgm`); about 53 GETs at an admin's sign-in, about 12 only one screen
  needs; a failed group read never retries without a reload; `/products` is fetched twice.
- 12 Nov: custom roles checked on the backend (`keystone-test`; test roles Billing clerk and
  Role manager left there, held by Vikki Sankar and Gowthami K). Creating or changing a role
  and changing someone's access all need a step-up confirmation and a reason; an unknown
  permission or scope is a 422; a built-in role cannot be removed; nobody changes their own
  roles; a holder of only `roles.manage` was refused every attempt to grant what they do not
  hold (new role, admin template, copy of the owner role, widening a role, giving admin to
  another). Faults found, not fixed: a role with `invoices.view` but no pricing cannot read
  invoices (it gets less than defined); the web shows screens by eight old capabilities, so a
  custom role's screens may not appear in the menu (Clients for the billing clerk); the role
  editor with permissions is seed-only, so on the server a role's permissions cannot be set
  from the screen.
- 12 Nov: role access checked on the backend as admin, lead and staff of `keystone-test`
  (88 read endpoints each; not committed). The server refused everything outside each role's
  permissions (lead 38 refusals, staff 52) and staff got only their own orders, with no fee.
  Two web faults fixed: `people` was derived from `company.view`, which every role holds, so
  every server account was labelled Company admin and could open Company (now
  `permissions.manage` or `people.manage`); Order intake showed the seed screen to a server
  account without `intake.view` (now a refusal). Still open: export permissions and
  `orders.override` are in the catalogue but no endpoint checks them; department scope is not
  enforced (decision 61); a server staff account can open a colleague's `/staff/:id` page, which
  shows seed data; the lead template has no `intake.view` though the nav shows Order intake.
- 12 Nov: email intake, first cut, both sides (not committed). Backend: migration `0059`,
  `modules/intake` (a forwarding address per company, receive and dedupe, stdlib MIME parsing,
  rule-based extraction with the line each field was read from, drafts, create order through
  `orders.create_order`, dismiss and reopen, attachment download), storage behind one interface
  with a local-disk driver (`infrastructure/storage.py`), a signed generic webhook at
  `/hooks/v1/inbound/generic`, permissions `intake.view` and `intake.manage` (73 in the
  catalogue), `scripts/intake_send.py` to feed a `.eml` in development. Web: `domain/intake`,
  `ServerIntake`, `DraftForm`; Order intake shows the server's drafts when the account holds
  `intake.view`, and the seed screen otherwise. Tried on `keystone-test`: eight sample emails
  became drafts, one was fixed (client and county), created as ORD-00019, one dismissed and
  brought back. Left out: a provider's own webhook verifier (Resend), Gmail and Outlook
  mailboxes, client confirmation mail, LLM extraction, a cloud storage driver, retention of
  inbound mail. Seen while testing and not fixed: a page reload on an idle-locked server
  session shows the seed shell ("Nothing is seeded") instead of the lock screen.
- 12 Nov: backend assignment rebuilt to the simple rules (not committed). Migration `0058`
  (applied to the local dev database): one department per person (422 `staff.one_department`,
  unique on tenant and staff member; anyone in several keeps the earliest pipeline step), place
  coverage and level states and counties removed, product list for Search only, rule kinds
  `block` and `cover` only (prefer gone, which answers the prefer half of decision 7), rule
  conditions stage, client and product, the reorder endpoint removed, contract regenerated.
  Verified here: ruff, pyrefly, import contracts, 2,991 assignment, staff and golden tests;
  the agent's full run without the contract fuzz was 6,257 passed before four small last edits.
  Not run: the contract fuzz and oasdiff (it will flag the breaking change). The web's server
  order tabs were then tried against it on a second seeded company (`keystone-test`, the seed
  default password; the seed refuses to overwrite `keystone`): a note added and removed, a cost
  added and removed, RTS given to a person, and Assign all with its preview on an order with
  three stages free all worked, with no failed order or assignment request.
- 12 Nov: order page on the server, first part (not committed). A server order's Notes, Costs and Assignment tabs now call the backend
  (`ServerNotesTab`, `ServerCostsTab`, `ServerAssignmentTab`; `useOrderPage.ts`; assign-all and
  its preview in `assignment.api.ts`; reassign sends `expected_assignee_id`). A Search details
  card on the Details tab edits file number, address, parcel, effective date, buyers, sellers
  and instructions through `/orders/{id}/change` (`ServerOrderEdit`), and a stage owner can be
  taken off. All tried against the backend on `keystone-test`. Left: Documents (needs storage).
- 12 Nov: full audit and the order of work to finish the product are in
  `plans/product-completion.md`. The owner chose a forwarding address first for mail intake
  (Gmail and Outlook after), storage behind one interface with the provider picked later, and
  the plan's order. `scripts/pricing.mjs` follows the role editor page again and passes.
- 12 Nov: assignment made simple, on the owner's word (not committed; seed engine only). One
  department per person (`saveStaff()` refuses a second; Ashok S is Typing only). The only skill
  limit is a product list for Search (the old levels, now Learner, Standard and All products):
  no state or county limit, and Search QC is not limited. Custom rules are two kinds, "Only these
  people" and "These people never take it", both applied, with a client condition in place of
  state. The rule list is in the order the engine checks, with plain names, and can no longer be
  reordered. `flows-orders.mjs` assigns Search by hand because a Fulton order is now placed.
  Open: the backend engine still has place coverage and its own rule kinds, so the two differ
  until it is changed; tab names (Live, Exceptions, Capacity, Levels) wait on the owner's yes to
  Today, Unassigned, Workload, Search products; `docs/redesign/11-production-workflow.md` §1.4
  describes the old rules. `npm run check:pricing` fails at its role step: the script still
  expects the role dialog that the 11 Nov role editor replaced.
- 11 Nov: order page readability (not committed). The header is now the number, stage and address
  with the actions beside it; due (ET and IST), client, product, fee and time in stage sit as
  labelled facts in one card with the progress track. The Details tab is three cards (Order,
  Property and parties, Search findings) and stage checkpoints are a table (checkpoint, share,
  budget, status; cards on phones). The history time column no longer collides with its rail, the
  tab focus ring is no longer clipped, placeholders are all in the body font, and board columns
  are 16rem wide so a card's due time fits one line. The owner lifted the CSS cap: `budget.mjs`
  now allows 40 KB (CSS is at 24.0 KB).
- 12 Nov: readability pass over Business, HRMS, Reference, Reports and Configure at 1440 and
  390 px (not committed). Fixed: the Payslips tiles touched the search bar and the One person
  table; the loan progress line and the staff workload label were sentences in the monospace
  font (the label also wrapped). `npm run smoke` no longer reports a bounce to sign-in as
  rendered: the check looked for a heading the sign-in page no longer has, and now reads the
  URL. Smoke needs `SMOKE_DEMO=true` (as CI runs it) unless the API can sign the demo owner in.
  Left alone: leave calendar chips cut long names at 1440 px (the day panel shows them in full).
- 12 Nov: darker, heavier text (not committed). Light-mode ink is `#0b1524` (was `#142236`), the
  weight steps are 500 / 600 / 650 for regular / medium / semibold (were 400 / 500 / 600) and
  Tailwind's `font-normal`, `font-medium` and `font-semibold` follow them; thin `antialiased`
  smoothing now applies in dark mode only. Table sub-lines and the due-status line ("6h overdue")
  are 13 px (were 12); chips, zone tags and avatar initials stay 12 px. The Invoicing period
  picker no longer collapses to an empty box on phones (`inBar` in `shared/ui/style.ts`).
- 12 Nov: table headers (not committed). Every table header is a light blue band (13% of
  `--primary` on the card colour) with semibold labels and a blue rule under it. In tables that
  scroll inside their box (Orders) the band continues across the scrollbar gutter. On page-scrolling tables the stuck header sits 8 px below the top bar
  with rounded top corners and a soft shadow instead of merging into the bar.
- 11 Nov: UI audit across 46 screens at 1440 and 390 px. Fixed: petty cash, loans, clients, payslips
  and departments show cards on phones; a card's action drops below its facts when space is tight;
  the phone top bar hides the breadcrumb where the page has a back link, and names a new loan and a
  role; a tab strip scrolls its active tab into view; order checkpoint rows wrap; month strips centre
  the chosen month; section headings line up with cards; the role editor puts whose records under
  the sub-module name and shows cards on phones; zero counts on the person page are not green.
  Second pass: Exceptions shows one row per order with a picker per stage; every KPI figure is
  `--text-page` and the dashboard puts Billing after Today; Payroll and Payslips share one month
  strip (`shared/editors/PayMonthStrip.tsx`); filter chips on phones are one scrolling row with a
  fade; counties open on broken links on phones; report phone cards show totals first and fold the
  rest under "Show N more", with product codes named; the person page shows contact details and
  the standing chip once; Clients lists the display name first (the seed clients have only codes,
  so they still read MGR until a name is set); My performance with nothing checked shows one empty
  state and no green zeros; link monitor addresses truncate instead of breaking mid-word. CSS is at
  24.0 of 24 KB.

- 11 Nov: roles by module and action (`docs/superpowers/specs/2026-11-11-role-editor-design.md`).
  The role editor is a page (`/roles/$roleId`, `new` for a new one): five modules of sub-modules
  against six fixed actions (View, Create, Edit, Approve, Export, Configure), one "Whose records"
  picker per row that splits into Sees / Acts on only when they differ, one-off actions under
  "N more", and Sensitive data and Admin powers tabs. The Roles overview groups by module and reads
  "View, Edit · Their own". Seed path only, no backend change; the map lives in
  `src/domain/auth/modules.ts` and a test holds every permission to one place in it.

- 7 Nov: the dashboard's order table names who holds each order's current stage ("Working on it",
  "Nobody yet" when unheld) in place of the property, and its Stage filter tucks every empty stage
  behind "Show empty".
- 7 Nov: UI density pass across every area. Repeated facts, explainer banners and footnotes cut to
  one line or removed (causes, refusals, zones and "not on the server yet" kept). The order page has
  no side panel: due (ET and IST), fee and time in stage sit under the title, actions (Report, Move,
  Assign all or Finish) in the header, and tabs use the full width; a new order keeps Create order
  in a bar at the foot of a phone. KPI tiles and the hero are shorter, segmented controls are 44 px
  on phones, and phone tables became cards on Live, Client promise and Late logins. Left for later:
  the shared `FilterBar` "Showing N of N" line, the invoice dialogs' helper text, the Roles matrix
  on a phone and the person page's repeated contact details.

- 28–29 Oct: production flow fixed. Stage holders move their own stage, the QC holder rates, leads
  move and rate any order, the stage's worker is recorded.
- 29 Oct: orders gained parcel, effective date, instructions, buyers and sellers, edit, notes,
  costs and delivery method (migration 0046).
- 30 Oct: second review round, 27 bugs fixed across billing, payroll, HR, accounts, assignment and
  web (list in `docs/business-logic-review.md`, "Fixed on 30 Oct").
- 30 Oct: redesign knowledge pack in `docs/redesign/` (every screen, rule, state and token, plus
  end-to-end flows) as the brief for the full UI redesign in Claude Design. Its findings table
  (`70-flows.md`) lists gaps found along the way, such as `export` never being checked.
- 30 Oct: the new design system (Titleflow, teal) is in `docs/redesign/titleflow-design-system/`, and
  `60-design-system.md` §1.12–1.15 maps every old token and component to it, with status colours
  re-derived for AA and decisions D1–D11 for the owner (grey text and type sizes are the big two).
- 30 Oct: owner decided D1–D11 (no grey text kept, the rest as recommended). Clickable HTML
  prototype of the whole product in `docs/redesign/prototype/` (every nav group, three roles, mock
  seed data, dark mode, phone). Applying the tokens in `web/` waits until the design is approved.

- 2 Nov: brand changed to navy at the owner's request. `docs/redesign/design-system/` holds the navy
- 2 Nov: element sheet now has live filters (stage pipeline + facets + summary line), one listbox for dropdowns (search, groups, person load, multi-select, phone sheet), native-`<dialog>` dialogs (intent icon, type-to-confirm, reason gate, phone bottom sheet) and a Sonner-model toaster in the owner-picked Ink style (navy in both themes, glowing icon tile, record chip, Undo countdown ring, progress toasts, "+N more" pill, mini pill). In `web/` these map to Radix, `cmdk` and Sonner, already installed.
  tokens, components and an element sheet (every element with its rule, decisions N1–N8) for
  approval before the prototype screens are redone in navy.
- 2 Nov: `web/` app shell and signed-out pages rebuilt in navy on `redesign-navy` (sidebar, top bar, bottom nav, notices as a right sheet, lock screen, sign-in; the `--si-*` sub-theme is gone). Screens follow one nav group at a time.
- 2 Nov: Production A rebuilt on the navy kit (`web/`): My work, How I'm doing and the Dashboard. My work leads with the queue (stage pipeline over a compact table, `j`/`k`), the Dashboard's KPI tiles filter the board in place and a late-by-day column chart sits beside it, and a server account's queue now holds every unfinished stage it is assigned, not only today's arrivals.

- 2 Nov: Production B rebuilt on the navy kit (`web/`): Orders (County, Due and Stage owner facets, row peek), order detail (URL tabs, side summary, confirm-first finish and rate), New order (county grouped by state), Intake and Commitment (tab and order in the URL).
- 2 Nov: Production C rebuilt on the navy kit (`web/`): Assignment's five tabs. Hand placement uses the person picker with load meters (an at-target pick asks for a reason, saved on the order history, and the picker follows the target rule's switch), Capacity splits carried from added work in each meter, Rules and Levels use list rows, and a server account's tab is now in the URL. A placement toast carries Undo.
- 2 Nov: Business rebuilt on the navy kit (`web/`): Leads (list, with a board at `?view=board`), Add a lead, lead detail, Invoicing (Invoices and Client x month tabs in the URL, Due column in ET), and Client detail (tab in the URL). Toasts carry a record, a removed order prefix can be undone, and a failed flag change shows inline. Whether the leads and invoice exports should need `export` is open (decisions 19 and 20).
- 3 Nov: Attendance, Leave and Recruitment rebuilt on the navy kit (`web/`): tabs and the request filter are in the URL (`/attend?tab`, `/leave?tab&pill`, `/hiring?job`), the leave calendar uses `tf-cal` with a selected day, and the hiring board stacks below 561 px. Every refused write shows inline instead of as a toast, decisions read Decline and Declined throughout, and the unread-part banners name the parts. The date picker now holds its zone inside the box.
- 3 Nov: Payroll, Payslips, My payslips, Petty cash and Loans rebuilt on the navy kit (`web/`): the pay run steps are a `Track`, payroll month and tab are in the URL (`/payroll?tab&m`), publishing a run and marking a settlement paid now ask for the step-up the server requires (the buttons name the month), payslip warnings and loan activity read as sentences with IST times, the seed pay day no longer reads "2th", and refused writes show inline. There is still no PDF endpoint, so the payslip document keeps "Print or save as PDF".
- 3 Nov: County coverage, Link monitor and Reports rebuilt on the navy kit (`web/`): the county facet is a searchable list grouped by state, link states are glyph pills (working, not working, never checked) so colour is never the only cue, Reports tabs are in the URL (`/reports?tab`), and a delivered-by-day column chart on Turnaround and the server Received report follows the chosen window. A server account can now pick 7, 30 or 90 days (it was always 90), the server export shows an indeterminate preparing toast (the server reports no progress), and age buckets, stage codes and dates read as words. Whether Reports export should need `export` is open (decision 21).
- 3 Nov: Configure, Platform and the editors rebuilt on the navy kit (`web/`): Company's tabs and the SLA sub-tab are in the URL (`/company?tab&sub`), so are the person page's (`/staff/$id?tab`). The role form's permissions are switches that say why one is locked, and a staff, role, client, department or status save returns a toast with its record. A refused pay reveal, role change or invite shows inline. "Export everything" no longer promises documents or quality history, the locked-role banner no longer says the name is fixed, and the staff table's second column reads Load / target. Legacy `design.css` classes are gone from every feature folder (five tokens remain in the shell and sign-in).
- 3 Nov: the stage tiles on Orders, My work and the dashboard became one **Stage** button with a
  ticking list (option B of the stage samples), and page headings went compact: about 40 page and
  tab subtitles and 28 explanatory notes removed or cut to one line, a smaller page title and
  tighter spacing. Warnings on money, payroll, data loss and permissions stay. Smoke in demo mode
  now reports 0 problems (the table's resize handles and `<table>` attributes were fixed). About
  150 small notes in the Production, Reference and Insight folders are not yet reviewed.
- 3 Nov: one filter pattern for every screen (`.superpowers/archive/plans/R3-filter-bar.md`, from
  the approved "Balanced" preview `docs/redesign/filters-preview.html`). Dropdown filters that are
  not set sit behind **+ Filter**, set ones stay as chips, status buttons are four with the rest
  under **More** (Leads, Loans), date boxes show only for a custom range (Billing, My performance,
  reports), and empty waiting stages fold into "+N empty". Orders now shows search, + Filter and
  All / Late / Due soon / Delivered; Department and Stage owner are gone and Staff is "Assigned
  to" (old links with those filters still work).
- 3 Nov: one shared table for every screen (`.superpowers/archive/plans/R2-data-table.md`, from the approved preview
  `docs/redesign/data-table-preview.html`). Rounded rows, resizable columns kept per person, a ⋯
  menu per header, numbered pages with 25/50/100 rows, keyboard rows, and, where a screen turns it
  on (Orders, My work), ticked rows with a bar that copies them for Excel. Rulings: CSS budget
  22 → 24 KB; Copy and Clear are the only bulk actions; 25 rows stays the default. Not built yet,
  candidates next: group-by, a side peek panel, saved-view tabs, totals that follow the selection,
  and per-screen bulk actions (Assign, Move stage, Export), which wait on the owner.
- 20 Nov: tables get one slim footer (count, filtered count with Clear, typed-page pager, bulk bar in place, "Show 25 more" on phone cards), Rows per page in the View menu, and `[` `]` `x` keys. Task B (totals rows, list kinds, coming back, ‹ › in a record) is next.
- 3 Nov: the navy rebuild is done on `redesign-navy` (not merged, not pushed). The old `design.css`, its compatibility aliases (`--brand`, `--gr`, `--t-small` and the rest) and the legacy class test are gone; every screen draws with `tokens.css`, the `tf-*` kit in `kit.css` and Tailwind utilities on the tokens. A new repo test fails on a kit or state class with no rule and on a `var()` naming an undefined property. CSS is back under the 22 KB budget (21.9 KB) and initial JS is 252 KB of 260. `web/CLAUDE.md` invariants 2 and 5 describe the navy kit and type scale, and it now has rules for toasts, dialogs, listboxes and disabled controls.
- 3 Nov: whole-branch review fixed on `redesign-navy`. A refused report export, payslip download or punch shows inline instead of in a toast; the server Exceptions tab places with the person picker (anyone, with away and at-target described); the confirm dialog's Cancel waits while it is busy; the class test also reads `*Class=` props, `bg-(--x)`, nested `cn({…})`, every legacy class name and the gallery sheet; locked rate, product and level fields say why. Decision 23 asks whether approving a settlement should confirm.
- 3 Nov: the table footer is rebuilt for phones. Page buttons are even squares with chevron Prev/Next, and below 561 px of table width the count and rows-per-page sit on one row with the pager under them, showing five page slots with 44 px targets.
- 4 Nov: UI review Phase 1 (shared fixes) on `redesign-navy`: dialogs keep title, × and footer in view with only the body scrolling (form footers share the band, phones stack full-width with safe-area padding, a busy submit blocks closing), one account menu in the top bar (profile, security, theme, sign out) and no sideways page scroll at 320–1440, refusals in plain words with a way back, `DataTable` pinned actions, `hideBelow`, phone cards, a "More columns" cue and a compact phone toolbar (on Orders), a draft-and-save bar for Leave policy and Payroll settings, and a shared drag-and-drop `Kanban` (dnd-kit, on the Leads board). Decisions 24–26 added.
- 4 Nov: UI review Phase 2, by area. Production: an Orders board view on the shared `Kanban` (a move finishes the stage the way the Finish button does, refusals shown on the card), soonest-due first, the order page's main button follows who is assigned, and the assign-the-rest refusal stays in its dialog. Business: invoice peek and due cell, rate standing on a client's Rates tab, the "already a client" match fixed, money tiles that keep their digits on phones. HR: the hiring boards on the shared `Kanban`, approval queues before the roster cards, a DRAFT mark on a draft month's payslip, the loans preview month matching the Next column, PAN, UAN, ESIC and bank numbers masked like Aadhaar. Reports, setup and shell: one period control per report, Company › Workflow names the exception branch from the data, and demo sign-in now refuses an address that is not on the roster.
- 4 Nov: UI review integration. `/orders` keeps `view` and `p`, `/reports` keeps `range` and `day`, `/attend` keeps `m` and `late` in the address; `DataTable` takes `num` (right-aligned money and count columns, used app-wide) and a controlled `page`, hides the pager when every row fits on one page, shows the header ⋯ only on hover or focus, and no longer scrolls inside the page unless it is `fill`. The invoice table, peek, send, payment and new-invoice forms moved to `src/shared/editors/invoices/`, so a client's Invoices tab sends, records payments and raises invoices; Business has a Clients page (`pricing`). Tab strips and boards fade at the edge that scrolls, page actions are hidden in print, selects and search fields are 44 px on touch, Platform opens outside the app shell, the top bar shows the page name, Ctrl K lists recent picks, the toast × always shows and the lock screen has an `h1`. Review fixes: `p` is a positive whole number clamped to the last page, a bad `range`, `day` or `m` is ignored, and a table that fits its width keeps its header stuck under the top bar while the page scrolls. Loans' Approve all approves the requests it may, says “Approved N” and names the ones refused, with the reason, on the page. Boards keep each pending move on its own and offer Undo only for a move they can undo (not after an order's stage is finished); the server Leads board moves through the server, and Won or Lost opens the same win or lose dialog as the lead page. Leads' column totals follow the filter. The loan preview month moves on once the month's pay run is approved or paid. Decisions 24–26 are still open; 27 added.

- 4 Nov: RBAC phase 1 (`plans/rbac.md`): the backend publishes the 71-permission catalogue (`GET /api/permissions/catalogue`, `x-catalogue` in the contract) with the old-key map, `/auth/me` adds `grants` with scope beside `capabilities`, the web generates `registry.ts` from the contract, and a server Staff account is no longer shown as a Lead (`all` comes from `orders.view.all`). Decisions 29 and 31–40 decided, not yet built.

- 5 Nov: UI fix pass for the 5 Nov audit (0 P0, 10 P1, 124 P2, 167 P3; findings were in the
  session's audit folder, not in the repo). All ten P1s fixed: Assign all applies the daily-target
  rule with a reason (decision U1), New invoice starts on a client with unbilled work, phone tables
  scroll as a page (fill off below 640 px), Stage budgets fits at 390 px, Recruitment has Reject,
  Withdraw, move-back and a candidate panel (U3), staff Leave shows the full date range and one
  status, the person page speaks to you on your own record, `/reports?range=7` no longer crashes
  and a route error keeps the shell, Platform has its layout back, the page title is 24 px again.
  Shared: section and card heads are sentence-case 16 px headings (one eyebrow per view), a
  placeholder token, Confirm dialogs scroll only their body, 44 px touch floor on phones, count-aware
  `Kpis`, boards with a phone stage switcher, the top bar shows a real trail (the record's name on
  detail pages) and Ctrl K offers actions (New order, Add lead, Add staff, Apply for leave). Staff now see "My
  attendance" in the nav (U4); the demo hides a colleague's phone (U2). Decisions U1–U4 are in
  `backend/decisions/decisions-2026-11-05.md`; 41–46 added to `docs/open-decisions.md`. Gates: lint,
  typecheck, tests, knip, build, budget, journeys, smoke (demo) and the pricing check all pass.
  Left: FixLink "Check again" needs a re-check write path; Seg has no disabled-with-reason yet (Rules
  › "If a rule changes" stays read-only text); a pinned last matrix column on phones.

- 6 Nov: every process flow works end to end on the demo (seed) build, the one Vercel serves.
  Demo data now survives a reload: each seed store keeps its state in `localStorage`
  (`titlecrm.demo.*`, `src/shared/lib/persisted.ts`), shared across tabs, never while a real server
  is connected, and the account menu has **Reset demo data**. Flows walked as the real role-holder
  at 1440 and 390 px, each now a script run in CI after the journeys: orders (`npm run
  flows:orders`: lead → client → intake → placement → the five stages by their owners, with Hold,
  Doc Req and cancel → ratings → commitment → Sent → billing), billing (`flows:billing`: delivered
  → To bill → an invoice with a line per product and price → send → part and full payment →
  Statement and ageing; per-client prices on a client's Prices tab), HR (`flows:hr`: hiring →
  join → onboarding, attendance corrections, leave, claims, payslips, loans, petty cash) and setup
  (`flows:setup`: the area-first role editor with scopes, a second role with an end date, the
  setup checklist at `/onboard`). Integration fixes: leave and attendance decisions read the new
  permissions (`leave.approve`, `leave.view`, `attendance.approve`, `attendance.view`), so a custom
  HR approver role can decide them while today's people keep today's access; signing out or
  switching person clears every toast and dialog, so no Undo outlives the person who made it;
  Assignment has a sidebar badge for stages waiting on a person; an order keeps the due date it
  was promised when it arrived (a turnaround change re-dates only new orders and a product
  change); a product change prices from the client's rate card; the staff form's "＋ New" role
  opens the area-first editor; "Code on orders" is now "Client code" (it starts the order-number
  prefixes and is on invoices); a demo build takes a 503 from the API as "no server", so sign-in
  falls back to the demo when the Vercel function has no database. Gates: lint, typecheck, 1,104
  tests, knip, build, budget (JS 259.4 / 260 KB, CSS 23.8 / 24 KB), journeys, smoke (demo, 42/42),
  the pricing check and the four flows scripts pass. Left: department scope on leave and
  attendance decisions (a Team lead still decides anyone's, as today), the rest of RBAC phase 2
  (every other check still reads the old capabilities, compiled from the role's areas), and the
  owner calls 47 and 48 in `docs/open-decisions.md`.
- 6 Nov: the order-to-cash flows run on the backend (migrations 0054, 0055): client billing email,
  phone and deal value, client removal when nothing refers to it, a win that starts the client
  from the lead, lead export, duplicate warning, pipeline totals and wider search, and invoice
  to-bill, glance, ageing, money summary, statement and mark-sent. Lines by product wait on the
  orders export (`backend/TASKS.md`, BE-14, BE-22, BE-23). Open decisions 3, 8, 9, 20/32, 24, 52,
  53, 54 and 55 are unchanged.
- 7 Nov: the backend supports every flow journey on branch `backend-flows` (migrations 0048 to
  0055), each one a test in `backend/tests/flows/` driven through the API as the real role, with an
  adversarial file per area (another company, the wrong role, races, both zones, cents, a step run
  twice). Roles by area and scope (RBAC phases 2 and 4: templates, the Owner, a second role until a
  date, scoped grants, the access version, the setup checklist); HR: move a candidate back or mark
  them withdrawn, the joiner's checklist, the leaver's future leave cancelled, leave by day,
  reimbursement claims on the payslip, and nobody approves a pay run they prepared (decision 33);
  orders: one waiting rule for Exceptions, Assign all with the target rule (U1), a dry run before a
  rule change, why someone is away on Capacity, reopened work back in today's queue, the
  `orderState` golden. Left: the `reports` call sites for the Assignment badge, the dashboard's
  unassigned and billing figures and the nobody-available alert (the exports exist), invoice lines
  by product; per task in `backend/TASKS.md`.

- 6 Nov: fix pass for the 6 Nov audit (1 P0, 16 P1, 70 P2, 72 P3; findings in the session's audit
  folder, not in the repo), in five areas. P0: approved leave, recorded absences and approved
  corrections now reach attendance and payroll (`attendanceOf()`, live for an open month, frozen at
  Lock attendance), and the payslip's earnings add up to Gross. Production: one "waiting on a
  person" rule (`waitingOn()`) feeds Exceptions (now with Due and Checkpoint, earlier days
  included), the rows, the badges and the dashboard (50 on the seed); a Doc Req nobody holds keeps
  its clock running and the dialog says who is away; delivered seed orders have every stage held;
  cancelled orders leave every open count (`isOpen()`); Orders opens on Open and its table fits
  from 1280 px; the Stage select no longer moves an order on (Finish does); My work shows to anyone
  in a department; Commitment readiness follows finished stages. Business: a price change applies
  only to orders that arrive after it (dated price history); the seed invoices were rebuilt from
  catalogue fees; a lead cannot be Lost without a reason; Invoicing has an Ageing tab and lists
  owed invoices first; statements fold old paid invoices into one line. HR: Attendance has five
  tabs, Today and the Roster agree, dates are India dates, the petty cash box can be counted, My
  attendance shows the next 7 days, hiring cards show days in stage. Shell: the Roles matrix says
  department scope is not enforced yet, the nine-permission manager is gone (39 in part), the setup
  checklist checks all 11 steps, Ctrl K finds roles, SLA, setup, security, reset and sign out.
  Reports: Turnaround and Quality are labelled sample history (47), Quality standing no longer
  calls a fast person slow, "All 5 days" works, the demo's "Run the check now" and "Mark working"
  no longer mark unchecked links as working. Reports export for leads (21) is built. Gates: lint,
  typecheck, 1,190 tests, knip, build, budget (JS 244.0 / 260 KB, CSS 23.8 / 24 KB), smoke (demo,
  42/42, 0 problems), journeys, the pricing check and the four flows scripts pass. The Keyboard
  shortcuts dialog now loads lazily, taking `react-hook-form` out of the first load, so the
  dependency bump held back in 7cdf732 (260.4 KB) now fits: every gate also passes with it, at
  245.3 KB. Left: owner
  questions 49–69 in `docs/open-decisions.md`; Company › Staff still calls the fixed availability
  flag "On leave" (60); no August pay month in the seed; department scope is still unenforced.

- 6 Nov: fix pass for the 6 Nov verification. A cancelled order keeps the stage it left and comes
  back only on that stage or an earlier one (the Stage select offered RTS and moved it there; the
  write now refuses it too). The Orders board's line counts the cards of the chosen pill. "On your
  desk" means today's stages still to finish on every screen (the person page, My performance, My
  work and Reports agree; carried-in work counts toward the target only). Leave notice and
  backdating count from the India date; the leave calendar leaves rest days out; a leave row says
  when its unpaid days reach no payslip (Aug 2026 has no pay run yet, June is already approved);
  approving a swap whose party is on leave asks first; Away today counts the off-shift flag and the
  Roster explains it; same-day hiring cards read "In Offer since today"; the Quality outliers
  sentence is a list and keeps someone within budget apart; the wide Money tile at 390 matches its
  row; a tab strip that scrolls shows a chevron; the role editor folds each area's sensitive and
  advanced switches and the summary list (Lead 2998 → 2135 px); the pending title drops the old
  tab; the client Orders tile says how many are in the register and opens All; the statement says
  an early payment's day was not kept; the Turnaround step in `flows:orders` waits for the history.
  Gates: lint, typecheck, 1,194 tests, knip, build, budget (JS 244.2 / 260 KB, CSS 24.0 / 24 KB,
  23.97 KB, no room left), journeys, smoke (demo, 42/42, 0 problems), the pricing check, the four
  flows scripts and the design detector (0) pass. Owner questions 70–72 added.

- 7 Nov: backend business follow-ups (migration 0057). Invoice lines keep their product and the
  invoice detail groups them by product and price; the client glance gives lifetime orders; the
  dashboard's money adds the billing glance (to bill, owed, overdue) with `invoices.view` and
  `pricing`; the sent columns of an issued invoice are written once in the database; a role from
  the Sales template now works the leads it owns (leads cut by scope); the contract fuzz accepts the
  matrix and summary window refusal. Open decisions 8, 9, 20/32, 24, 52–55 and 61 are unchanged.

- 7 Nov: backend orders and reports follow-ups. The Assignment badge (`/api/badges` `exceptions`)
  and the dashboard's `unassigned` count the stages nobody holds, for viewers with `assign.view`;
  the departments alert also flags a department whose people are all away today. A canceled order
  reopens on the stage it left or an earlier one, as on the demo. Reassigning a stage can carry the
  holder the lead saw (`expected_assignee_id`), and a changed holder is refused with 409 (the web
  does not send it yet). Taking someone out of a department re-places their stages there through the
  replacement job. Checkpoints belong to the order, so re-placing a stage leaves them, as recorded
  in `backend/ARCHITECTURE.md`. No migration.

- 7 Nov: backend access follow-ups. When a second role ends, the person and whoever gave it get a
  notice (in app and by email, as a security alert); changing someone's job role keeps their second
  role with its end date and giver; renaming a role refreshes the sessions that show it (the access
  version changes); another company's or an unknown account answers 404 on its access page.
  Decisions 28, 29, 33, 36, 37 and 38 (with 15 and 16) moved to
  `backend/decisions/decisions-2026-11-07.md`. No migration.

- 7 Nov: backend HR follow-ups (migration 0056). A withdrawn candidate is stored as rejected with
  `withdrawn_at` and `withdrawn_by_id`, so the published stage list is back to its seven values
  (the reason, the stage left and reopening work as before); once a leaver's settlement is
  approved, approving their claim for that month or later is refused with 409 (declining still
  works); a loan paused across an approved pay month names the next open month; a date outside
  1900 to 2200 gets 422 in leave, attendance and recruitment (a far-past date was a 500); staff read
  their own attendance without naming themselves, and an admin with no staff record may name a
  person on attendance and leave reads. The web should show "Withdrew" when `withdrawn_at` is set.

- 7 Nov: backend follow-ups integrated (migrations 0056 for HR and 0057 for billing). The calls
  the flows pass left are wired (the Assignment badge, the dashboard's unassigned and billing
  figures, the nobody-available alert, invoice lines by product), so every flow journey runs end to
  end on the backend. The follow-up notice for unowned leads no longer reaches someone who works
  only their own leads. Gate: ruff, Pyrefly, import-linter and 6,226 tests with the contract fuzz
  (399 operations) pass; oasdiff against `main` finds nothing breaking (3 warnings: the email
  pattern on the leads routes). Left for the web: send `expected_assignee_id` on reassign, offer
  reopening a canceled order, show "Withdrew", and regenerate its client from the contract. Left
  on the backend: department scope (decision 61), `leads.value` per lead and `leads.export`, the
  hour before the job removes an ended second role, and hosting (BE-11, BE-19, BE-24, BE-35).
- 7 Nov: second verification of the backend follow-ups, fixed. Someone brought back after their
  full and final has claims approved again for the months whose run they are in (only the settled
  month stays refused), and approving a claim and approving a settlement take one lock per person,
  so a claim approved just before the first settlement is drafted makes that settlement stale
  instead of being paid nowhere; the claims list adds `can_approve`. A leave balance date outside
  1900 to 2200 is a 422, not a 500. An order canceled while paused comes back with the paused time
  credited (the time spent canceled stays with decision 5); `unassign` takes
  `expected_assignee_id`; the nobody-available alert covers a custom pipeline department; a test
  pins that re-placing a stage leaves its checkpoint. A role rename no longer refuses its holders'
  permission changes, and a demoted caller gets 409 `permissions.access_changed` before the reach
  check. Invoice lines by product stay in code order (decision 73 asks). Gate: ruff, Pyrefly,
  import-linter and 6,263 tests with the contract fuzz (399 operations) pass; oasdiff against
  `7caea3a` finds nothing breaking (3 warnings: the email pattern on the leads routes). Left for the
  web: send `expected_assignee_id` on reassign and unassign, offer Approve only when
  `can_approve`, and label the rule dry run as what the rules would do, beside "Applies to new
  orders only".

## Next

0. Redesign step 7: rewrite the tests to what the product needs (the lists in each plan's "Carry"
   section), run every gate and script once (lint, typecheck, test, build, knip, budget, look:guard,
   smoke, journeys, check:pricing, the four `flows:*`), walk the server path of each rebuilt
   screen, then the whole-branch review. After it, the owner walks the branch.
1. Run what was not run on navy-redesign (web gates, budget, smoke, journeys, flows,
   check:pricing, `look:guard` 8 of 8, full pytest, oasdiff, the real-backend walk), the
   whole-branch review, then one PR. Owner answers 76–81.
2. Owner walks through the navy rebuild on `redesign-navy` (every screen, light and dark, desktop and
   phone, every flow on the Vercel demo), then says whether to merge. Things to notice on the walk-through: "Refuse" is now
   "Decline" on attendance, comp-off and the decide buttons; the sheet and the tooltip close without
   an exit animation; table sub-lines are 12 px; Safari loses the thin scrollbar.
3. Owner answers 41–73 in `docs/open-decisions.md` (secondary text colour D2, a colleague's day
   load and target, one brand name across Firstkey Title / Title CRM / Keystone Abstract, the admin
   bottom nav, per-screen bulk actions, em-dashes in copy) and the still-open 24–27.
4. RBAC phase 2 (`plans/rbac.md` section 11), then build the remaining answers in
   `docs/open-decisions.md`.
5. Owner picks hosting, which unblocks BE-11, then BE-19, BE-24 and BE-35.
6. Front end D1–D4: move the remaining screens onto the backend, then BE-33 deletes `web/server`.
7. Owner reviews the 32 tasks in review.
8. Team chat: merged into `main` locally with `ui-redesign`, not pushed; the owner answers open
   decisions 105 to 108.

## How work is done here

- Plans go in `plans/` while running and move to `.superpowers/archive/plans/` when done.
- Commits are local until the owner says push. Messages are one short imperative line.
- Each fix comes with a test that failed first; a fresh reviewer checks each finished piece of work.
