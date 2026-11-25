# PDF orders and the client's order form: design

Approved by the owner on 23 Nov 2026. Mockup: [`2026-11-23-order-form-view-mockup.html`](2026-11-23-order-form-view-mockup.html)
(open it in a browser; three screens: Order inbox, Order page as Searcher, Typist and QC, and the
order page on a phone). Plan: [`.superpowers/archive/plans/pdf-orders-and-order-form.md`](../../../.superpowers/archive/plans/pdf-orders-and-order-form.md).

## Why

The team that takes in and works orders (India-based staff on US title searches; stages Received →
Search → Typing → QC → Sent) said two things:

1. Order details are not clear enough, on the Order inbox and on the order page.
2. They need the client's own order form: side by side while checking a new order, and kept on the
   order page afterwards, so the searcher, the typist and QC can look at what the client actually
   wrote.

Most orders arrive as **PDF attachments**: typed PDFs, sometimes scanned faxes. Today the intake
(`backend/src/titlecrm/modules/intake/`, `backend/ARCHITECTURE.md` section 8) stores the attachments
but reads fields only from the email body, with rules (`rules.py`) that keep one evidence line per
field. No PDF library is installed, and the order page cannot show any file.

## Goals

- **Read the form.** Typed PDFs are read from their text layer by the same kind of rules the email
  body uses. Scanned pages (faxes, phone photos) are read by Claude when the company has it turned
  on, and are marked "could not be read" for a person when it is off.
- **Say where every value came from.** Each detail keeps its source: which document, which page,
  the box on the page when there is one, and the exact words. Pointing at a detail lights up that
  spot on the form.
- **Only problems are loud.** A clean order is quiet rows and one green line. A detail is coloured
  only when the form and the email disagree, when it is hard to read, or when it is missing.
- **One fixed order of details everywhere**: Order, Property, People, then Client instructions, on
  the inbox and on the order page.
- **The form follows the order** for its whole life, on the order page, for every stage.
- **The order page fits the stage**: a searcher gets values ready to paste into county websites, a
  typist gets exact spellings, QC gets a tick list against the form.
- **Revised orders are caught** before they become a second order, with what changed, and can be
  applied to the existing order by the person taking it in.
- **Phones work**: no side by side; the form opens over the page.

## Non-goals

- Creating an order without a person confirming it. "Create all ready orders" in one click is left
  out on purpose; one Enter per clean order keeps the rule that a person always confirms.
- Uploading files to an order by hand, the delivery checklist and the commitment report (BE-19).
- Drawing or commenting on the form, rotating pages, searching inside a PDF.
- OCR of scanned pages on our own servers (OCRmyPDF stays the runner-up in `backend/TASKS.md`), and
  so exact line highlights on scanned pages.
- Confidence as numbers. The words are "Ready", "2 to check", "Hard to read".
- Per-county name formats for searching (open decision 100).
- A mailbox connection, the confirmation mail to the client, matching a reply to an order, retention
  of inbound files, sealing files: all stay deferred as in BE-24.
- Changing the Work panel, Stages, Activity or Charges on the order page beyond one new activity
  line for an applied revision.

## Constraints

- **Tenant isolation stays in Postgres row-level security.** Every new table is a company table
  (`company_table()` in `backend/migrations/helpers.py`, `company_table_args()` on the model; the
  append-only, unaudited `intake_pages` through `enable_tenant_rls()` and `grant_app()`); page
  images live in file storage under the company's id (`infrastructure/storage.py`, `key_for()`).
- **The contract** is `contracts/openapi.yaml`, written by the backend
  (`uv run python scripts/contract.py`). Every change here is additive, because CI's oasdiff fails a
  breaking change: no field changes type, no enum gains a value.
- **The front end migrates per navigation group** (`web/CLAUDE.md` invariant 3). The Order inbox and
  the order page are in Production › Orders, already on the server path; both keep a seed twin so
  `npm run dev`, smoke, journeys and the preview build show the new screens without a database.
- **Initial JS ≤ 260 KB** (about 258.3 KB now). The document viewer is loaded only when a screen
  shows it (`lazy(() => import(...))`), and no PDF library is added to the web: the server renders
  page images. The cap is not raised. CSS stays under its 48 KB cap; new rules use tokens.
- **The Commitment report and `classic.css` are not touched.**
- **No comments in code**; smallest correct code; no speculative abstraction.
- **No tests during development** (owner, 20 Nov): one final task writes and runs the product's
  tests for this feature (backend through testcontainers only, never the dev database on
  localhost:5433; web through vitest), then the full gates.
- **Hosting is undecided** (BE-11). Claude extraction sits behind configuration: no API key, no call.
- The production seat comes first, WCAG 2.2 AA is a floor, and phone width is real
  (`web/CLAUDE.md`, product rules).

## Decisions the owner has not made yet (built with these defaults)

Each one is in `docs/open-decisions.md` with today's behaviour:

| # | Question | Built as |
| --- | --- | --- |
| 98 | QC tick list: required or a helper? | A guide. It never blocks Rate & pass. |
| 99 | A revised order for one already in work | The person taking it in may apply it to the existing order. A person still confirms, and the change is recorded in the order's activity. |
| 100 | Name format for searching | Every name is offered as `LAST, FIRST M` (and the former name the same way) everywhere. No per-county format is stored. |
| 101 | May client order forms be sent to Claude? | Off until an API key is configured for the deployment. With no key, typed PDFs are still read by rules; scanned pages say "could not be read" and a person types the values. |

## How it works

### 1. Documents on an order

An order's documents are the files that came with the email it was created from (or revised by).
Nothing is copied: intake keeps owning them.

- `intake_attachments` stays the record of each file. The email itself is a document too (its text
  body, already stored on `intake_messages`).
- A draft that becomes an order already keeps `order_id`. A draft applied to an existing order sets
  `order_id` to that order as well (and `applied = true`), so the order's documents are the files of
  every message whose draft points at it, newest first. The first tab is the newest order form.
- `orders` cannot import `intake` (the declared edge is `intake → orders`), so the order page's
  documents are served by `intake`, which checks the order is visible to the caller through
  `orders.visible_order_ids()`. Staff who work an order see its form without `intake.view`.

### 2. Reading a file in an isolated process

A new `intake.read_documents` job on the `pdf` queue (the worker already runs it with
concurrency 1) reads every attachment of a message once the draft exists:

- **PDF** (`application/pdf`, or a name ending `.pdf`): pypdfium2 5.13.0 opens it in a child
  process (`python -I -m titlecrm.infrastructure.pdf_reading`), with an address-space limit
  (1 GiB), a CPU limit and a wall-clock timeout (60 s) set by the parent; on any limit, crash or
  bad file the attachment is marked `unreadable` and nothing else fails. A password-protected file
  is `locked`.
- **Image** (PNG, JPEG, TIFF, including multi-page fax TIFFs): read by Pillow in the same child,
  each frame a page with no text.
- **Other files** (Word, zip, text): `not_a_document`. They stay downloadable as today and are not
  shown in the viewer.

For each page (at most 30 per file; the rest are counted and the viewer says so) the child returns:
the page size, a PNG at 1600 px wide and a thumbnail at 160 px wide, and the text lines with their
boxes. Lines come from pdfium's text rectangles merged into one line when their vertical centres
are within half a line height, ordered top to bottom then left to right. A box is
`[x0, y0, x1, y1]` as fractions of the page (top-left origin), so it survives any zoom. A page with
fewer than 20 non-space characters is **scanned**.

The parent stores the images under `<tenant>/intake/<message id>/pages/<attachment n>-<page n>.png`
(and `-thumb.png`), writes one `intake_pages` row per page, and records on the attachment
`read_state` (`read`, `scanned`, `partly_scanned`, `unreadable`, `locked`, `not_a_document`),
`page_count` and `pages_kept`. pypdf is not needed in this cut (pdfium opens files with an empty
user password); its pin stays in `backend/TASKS.md` for split and merge later.

### 3. What extraction stores per field

The draft's value columns stay the single source of each value (`client_id`, `product_id`,
`property_street` …), plus four new ones: `parcel_number`, `legal_description`, `lender`, and the
list `former_names`. Instructions are a list. Beside them, one JSONB column `readings` says where
each value came from and how sure we are:

```json
{
  "parcel_number": {
    "state": "conflict",
    "source": {"document": "3f1c…", "page": 1, "box": [0.12, 0.41, 0.58, 0.44], "line": null,
               "quote": "Parcel / Tax ID 07-032.20-118"},
    "options": [
      {"value": "07-032.20-118", "from": "form", "source": {"document": "3f1c…", "page": 1, "box": [], "line": null, "quote": "…"}},
      {"value": "07-032.20-119", "from": "email", "source": {"document": "email", "page": null, "box": null, "line": 4, "quote": "…"}}
    ],
    "by": "rules"
  }
}
```

- `document` is an attachment id or `"email"`. `page` is 1-based. `box` is present only when the
  text was found on a page with a text layer; otherwise the source is the page alone. `line` is the
  email body's line number (for the email tab). `quote` is the exact words read.
- `state` is one of: `read` (quiet), `unsure` (hard to read: shown with the enlarged piece of the
  page), `conflict` (form and email disagree: two buttons), `missing` (an expected detail nobody
  found: the five required for an order, plus the parcel number, which the searcher needs), `unreadable` (it sits on a scanned page nobody could read), and after a person acts,
  `confirmed`, `chosen`, `typed` or `left_for_searcher`.
- `options` hold the two answers of a conflict, or one suggestion found in another attachment
  (the prior deed) for a missing detail. A suggestion is never applied by itself.
- `by` is `rules` or `claude`.

Instructions are a list of `{text, source, only_in_email, stages}`; `stages` names the stages it is
for (`search`, `typing`, `qc`), and an empty list means every stage. Rules never guess stages;
Claude suggests them.

The draft also gets `reading`: `reading` while the job runs (the inbox says "Still reading the
form…" and Create waits), `done` after. A message with no readable attachment is `done` at once.
`evidence` keeps its current shape (the quote per field) so the contract does not break.

### 4. Rules over the form's text

The rules that read the email body today read every page's lines too. The finders return the index
of the line they used instead of its text, and each line carries where it came from, so every value
gets a source with a box. `rules.py` is over 400 lines and becomes the `rules/` folder the
architecture asks for. New finders, each a labelled value:

| Field | Rule |
| --- | --- |
| parcel | `Parcel`, `Tax ID`, `Tax parcel`, `APN`, `PIN`, `Parcel / Tax ID` followed by a value holding a digit |
| lender | a `Lender` or `Mortgagee` line |
| legal description | the text after a `Legal description` label up to the next label or section heading, at most 2,000 characters |
| instructions | the numbered or bulleted lines under `Special instructions`, `Instructions` or `Notes`; in the email, only an `Instructions:` line |
| former names | `formerly known as`, `f/k/a`, `a/k/a`, `aka`, `formerly` between two names |

"(left blank)" and empty values count as not given. Each source is read separately (the email body,
each attachment), then merged:

1. **The order form** is the PDF or image attachment that yields the most fields; other attachments
   are **other documents**.
2. A detail found in both the form and the email with the same text (`same_text()`) is `read`, with
   the form as its source. Different text is a `conflict` holding both, and the draft value is left
   empty until a person chooses.
3. A detail found only in the form or only in the email is `read`.
4. An expected detail found in neither, but in another document, is `missing` with that suggestion.
5. An expected detail found nowhere is `missing`; on a draft whose form has scanned pages it is
   `unreadable` instead.
6. An instruction found only in the email is marked `only_in_email`.
7. A field a person already changed (`corrected`) is never overwritten by a later reading.

A draft is `ready` when no field is `conflict`, `unsure`, `missing` or `unreadable`, no reading is still running, and it matches no open order; `needs_review` otherwise.

### 5. Claude, behind configuration

When `TITLECRM_ANTHROPIC_API_KEY` is set, a second job `intake.read_with_claude` (default queue)
runs after `read_documents` for any message with a PDF or image form. It sends one request:
anthropic `>=1.8,<2`, model `claude-sonnet-5-5` (`TITLECRM_INTAKE_MODEL`), `client.messages.parse(...,
output_format=ClaudeReading, inference_geo="us")`, the static instructions as a system block with
`cache_control: {"type": "ephemeral"}`, each PDF inline as a base64 `document` block (images as
`image` blocks from the stored page PNGs), then the email text. No agent framework, no tools.
Before using the result it checks `stop_reason` (a refusal or truncation leaves the rules' reading
in place and logs the reason).

`ClaudeReading` asks, per field, for the value as written, the document number, the page, the exact
quote, and whether it was clear (`sure`); plus buyers, sellers, former names and instructions with
suggested stages. The server checks every quote:

- On a page with a text layer, the quote must appear in that page's lines (case and spacing
  ignored). Found: the box comes from that line and the state is `read`. Not found: the state is
  `unsure`, page-level source.
- On a scanned page there is nothing to check against, so the source is page-level; `sure` gives
  `read`, otherwise `unsure`.
- Client, product and county are matched to the company's records by the same rules as today
  (client from the sender through `match_client`; `find_product`, `find_county` over Claude's
  text), never trusted as ids.
- Claude's reading is merged over the rules' by the same steps as section 4, and a value where rules
  and Claude agree keeps the rules' box.

Without the key, nothing is sent: typed PDFs are read by rules, and scanned pages leave their fields
`unreadable` ("This page is a scan and could not be read here. Type what you see.").

### 6. Duplicates and revisions

Today's duplicate check (an open order of the same client with the same file number, or the same
street, city and state) stays. When a draft matches an open order, the draft also returns
`changes`: each field where the draft and the order differ (`field`, `order`, `draft`), compared
over the file number, product, speed, address, county, parcel, buyers, sellers and instructions.

- No changes: "Looks like order TS-4398, created 21 Nov. Nothing changed." The actions are
  Dismiss as a duplicate (first) and Create as a new order.
- Changes: "Looks like order TS-4398, created 21 Nov. One thing changed: the buyer is now
  “Anita R. Desai-Kapoor”. Order TS-4398 says “Anita Desai”." The actions are **Update order
  TS-4398** (first, Enter) and Create as a new order.

Updating (`POST /api/intake/drafts/{id}/apply-to-order`, needs `intake.manage` and `orders.edit`,
sends the order's `expected_status` and `lock_version`) writes the changed fields through a new
`orders.revise_order()` (the same path as `change_order`, recording a `changed` event whose data
names the fields and `from_intake: <draft id>`), sets the draft's `order_id` and `applied`, and so
puts the revised form first on the order. The activity line reads "Updated from the client's
revised order: buyers." Product, speed and county are not order edits today (a product change re-prices),
so a change to them is listed but not applied: "Product changed from Current Owner to Two Owner. Ask
a lead to change it on the order." A 409 because the order moved meanwhile is the usual "someone
else changed it" toast and a refetch.

### 7. The Order inbox

One screen for both data paths (it replaces today's seed list and `ServerInbox`), in three parts:

- **Queue** (left, 248 px): every open draft, rush first, then oldest. Each row: the address, the
  client and the time, a Rush pill, and one chip: "Ready", "2 to check", "Hard to read · 1 to
  check", "Looks like TS-4398", "Still reading", "Done · TS-4431". The head says "41 waiting · Rush
  first, then oldest". Created and Dismissed stay as views, as today.
- **Details** (middle): "3 of 41 · from orders@… · 6:12 am ET · 2 attached", the address as the
  title, one status line ("Everything was read clearly. Glance at the form, then press Enter.", or
  "2 things to check before this becomes an order."), the duplicate banner, then four groups in a
  fixed order:
  - **Order**: Client, Client file no., Product, Speed and due.
  - **Property**: Address, County, Parcel no.
  - **People**: Sellers / owners, Buyers / borrowers, Lender.
  - **Client instructions**: each with its source tag and "Only in the email" when so; or "None on
    the form or in the email". The group head says "these stay at the top of the order page".
  Values are large, labels small. A blank optional detail (lender, buyers) says "Not given" in quiet
  text and is not flagged. Each row ends in a source tag ("Form p.1", "Email", "Deed") and, once
  fixed, "✓ Checked". Every row also has Edit (the mockup leaves it out; the real screen needs it).
- **Form** (right, 45% by default): the document panel (section 9).

Fixes sit on the row, with the evidence beside them:

- **Conflict**: "The form and the email say different things. Pick the right one." and two buttons,
  "The form says … / The email says …". Pointing at one shows that document.
- **Unsure** (hard to read): the piece of the page enlarged above a box holding the value read, and
  Confirm. On a page with a box the piece is that box with a margin; on a scanned page with no box it
  is the page itself, zoomed to its width.
- **Missing**: type it and Save; or "Found in the prior deed. Use this?" when another document has
  it; or "Leave for the searcher", which is recorded (`left_for_searcher`) and shows on the order as
  "Left for the searcher to find".
- **Unreadable**: "This page is a scan and could not be read here. Type what you see." with the
  page beside it.

Actions at the bottom: **Create order** (disabled with "2 to check first" while problems remain),
Skip, Not an order (asks a reason; the draft is dismissed, as today), and Order form. After Create,
the toast says "Order TS-4431 created. The form and email are saved on it." and the next waiting
draft opens.

**Keyboard**: ↑ ↓ (and `j` `k`) move through the queue; after each fix focus moves to the next thing
to check, and on arriving at a draft focus starts on the first problem or on Create; Enter creates
(or updates, for a revision) when focus is not in a field or a button; `o` shows or hides the form.
The mockup's `F` is `o` here because `f` already finishes a stage app-wide (`SHORTCUTS` in
`src/shared/lib/shortcuts.ts`); the buttons say "Order form <kbd>O</kbd>". All single keys obey the
per-person switch and the existing focus rules.

### 8. The order page

New parts sit above today's, in this order:

1. **Read this first** (amber box): Rush with the due in both zones ("24 hours. Due today 6:30 pm
   IST, which is 8:00 am for the client."), each client instruction for this stage with its source
   tag and "Client asked" (other stages' behind "2 more for other stages"), anything only in the
   email, an applied revision ("Updated from the client's revised order on 23 Nov: buyers"), and the
   closing line "Everything else is routine for this client." With none of these it is one quiet
   line: "Nothing unusual. Everything is routine for this client."
2. **The stage board**, following the order's current stage; a "See as" switch (Searcher, Typist,
   QC) lets anyone look at another:
   - **Search with**: Names in `LAST, FIRST M` form (each seller, buyer and former name, "former
     name" noted), Parcel with and without dashes, Street alone and the full address, the County
     with its links (the order's county links, opening in a new tab as today), and How far back
     (the product). One click copies; a green "✓ Used" stays on that value for this person on this
     order across sessions (browser storage per person).
   - **Type from**: Client file no., Sellers, Also known as, Buyers, Lender, Property, Parcel, Legal
     description, spelled exactly as the client wrote them; one click copies.
   - **Check against the form**: a tick list of every detail and every instruction, each line
     lighting up on the form, with "3 of 12 ticked." It is a guide (decision 98) and is kept per
     person per order like Used.
3. The Work panel, Stages, Activity, Charges and County links, unchanged.
4. **All order details**: the same four groups as the inbox, with Copy on each value, replacing
   today's Details fact card. Order fields win where the order has them (a value edited on the
   order is shown, not the form's); legal description, lender, former names and the instruction
   list come from the order's latest draft.

The **form panel** stays docked on the right for the order's whole life. It opens by default on
screens 1280 px and wider when the order has a document, and remembers being closed per person.
An order typed in by hand has no form: the Order form button is disabled with "This order was typed
in by hand, so there is no client form."

`Name format`: `HALE, ROBERT T` from "Robert T. Hale"; suffixes kept after the first name
(`SMITH, JOHN A JR`); "Estate of Walter P. Nunn" gives `NUNN, WALTER P` noted "estate"; a company,
trust or bank name (LLC, Inc, Trust, Bank, Corporation, Company, Association) is kept as written,
upper case. Parcel without dashes removes `-`, `.` and spaces.

### 9. The document panel (one component, both screens)

- Tabs for each document: the order form(s) first, then "Email", then other attachments
  ("Prior deed · 3 pages"). Not-a-document files are listed as downloads under the tabs.
- Page thumbnails down the left for a document with more than one page; the page in view is
  outlined.
- Zoom out and in (70% to 200%, steps of 15%); **Sharpen** on scanned pages (a grey, high-contrast
  filter); **Pop out** opens the panel in its own window for a second monitor
  (`/orders/$orderId/form`, `/orders/inbox/$draftId/form`), which follows what the main window
  points at; a grey bar to drag the panel wider (280 px to 70% of the width), remembered per person.
- A yellow line under the tabs says what is lit: "Parcel no. was read from the order form, page 1."
  or "This instruction is not on the form or in the email."
- **Highlights**: hovering or focusing a detail, a board row or a source tag switches to its
  document and page, scrolls it into view and draws a box over the source. With no box (a scanned
  page, or Claude's quote not found) the whole page is outlined and the line says "…page 2 (the
  exact line cannot be marked on a scanned page)." On the email tab the source line is lit.
  Pointing at a highlighted spot on the page lights the detail back.
- Page images come from `GET /api/intake/pages/{id}/image?size=full|thumb`. On the seed path pages
  are drawn from text lines with boxes (no images), so the demo needs no files.
- A page or file that could not be read says so in its place: "This file could not be opened. Download
  it to look at it." with the download link.

### 10. Phones (820 px and below)

No split. A fixed "Order form" button sits above the bottom bar; it opens the panel over the page
with a close button. Tapping a source tag such as "Form p.1" opens it at that spot. On the inbox the
queue becomes a horizontal strip above the details below 1040 px, and the form an overlay below
820 px. No screen scrolls sideways.

## API at a glance (all additive)

| Endpoint | Who | Returns |
| --- | --- | --- |
| `GET /api/intake/drafts`, `/drafts/{id}` (changed) | `intake.view` | plus `parcel_number`, `legal_description`, `lender`, `former_names`, `instructions`, `readings`, `reading`, `changes`, `applied`, `duplicate_of_order_status`, `duplicate_of_order_version`, `duplicate_of_order_created_at` |
| `POST /api/intake/drafts/{id}/change` (changed) | `intake.manage` | accepts `parcel_number`, `legal_description`, `lender`, `confirm: [field]` and `leave_for_searcher: [field]`; former names and instructions stay as read |
| `GET /api/intake/drafts/{id}/documents` | `intake.view` | `DocumentsOut`: the email (from, subject, lines) and each attachment (`id`, `filename`, `content_type`, `size`, `role` form/other/file, `read_state`, `page_count`, `pages_kept`, `pages: [{id, number, ratio, scanned}]`) |
| `GET /api/intake/orders/{order_id}/documents` | `orders.view`, order visible | `OrderDocumentsOut`: one `DocumentsOut` per message, newest first, plus the latest draft's `readings`, `instructions`, `legal_description`, `lender`, `former_names`, `applied_at` |
| `GET /api/intake/pages/{page_id}/image?size=full\|thumb` | `intake.view`, or the page belongs to a visible order | `image/png`, inline, `nosniff`, `private, max-age=86400, immutable` |
| `GET /api/intake/attachments/{id}` (widened) | `intake.view`, or the file belongs to a visible order | as today |
| `POST /api/intake/drafts/{id}/apply-to-order` | `intake.manage` and `orders.edit` | `OrderDetail`; body `expected_status`, `lock_version` |

## Left to the builder

- Exact pixel spacing, wording of tooltips not quoted here, and which kit pieces to compose (the
  mockup's colours are illustrative; the screens use `tokens.css` carriers and the `tf-*` kit).
- The child process's exact protocol (stdin bytes in, a temp directory of PNGs and one JSON file
  out is the suggested shape), and the line-merging tolerance if half a line height proves wrong
  on real forms.
- The Claude prompt's wording, as long as it is static (cacheable) and asks for the fields above.
- How the seed fixtures are drawn: the four mockup emails (clean, conflict, fax, revision) as
  seed drafts with text-line pages, plus one seed order carrying the clean form.
- Whether the viewer splits into more than two files.

## Risks

- Real forms vary: rules will miss labels nobody listed. The accuracy figures from `corrected`
  (deferred in BE-24) are how we will see it.
- Line-level boxes come from pdfium's text rectangles; on forms with tables a "line" can span two
  columns. The highlight is still on the right line.
- Page images cost storage (about 0.2–0.6 MB a page); retention of inbound files is still deferred.
