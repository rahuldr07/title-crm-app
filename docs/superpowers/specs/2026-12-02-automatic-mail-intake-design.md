# Automatic mail intake: design

Asked for by the owner on 2 Dec 2026: mail that carries an order should become an order by itself,
every step should leave a history, and a person should step in only when something is wrong. No
confirmation mail to the client (owner, 2 Dec). Builds on BE-24 and the client order form work
([`2026-11-23-pdf-orders-and-order-form-design.md`](2026-11-23-pdf-orders-and-order-form-design.md),
`backend/ARCHITECTURE.md` section 8).

This **replaces the 12 Nov decision "a person always confirms a draft"** for clients an admin has
switched on (section 7). The decision record moves to `backend/decisions/intake-automatic.md`.

## Why

Five real orders the owner shared (kept locally in `backend/var/intake-samples/`, never committed)
show what the intake must survive:

| Ordering company | What arrives | What breaks today |
| --- | --- | --- |
| First Title & Escrow | Clean PDF, `Label: value` lines | Nothing |
| Aglobal Title | Clean PDF; "RUSH" only in the email | Nothing, if the email is read too |
| Mortgage Connect | PDF whose labels and values sit on separate lines; 3 blank call-back pages | Rules miss fields |
| Old Republic | The order is a Word `.doc` | Read as nothing: `.doc` is a download only |
| Title Rescue | No attachment; two lines in the email | Rules miss fields |

All five reach us as forwards from FirstKey Title (`helpdesk@firstkeytitle.com`) with the ordering
company's mail inside. The intake matches the client only by the outer sender's `billing_email`.

And when a step fails, mail can vanish: a too-large or broken message is stored `failed` with no
draft; if `intake.extract` fails three times the message stays `new` with no draft; a job's final
failure leaves only a `job_failures` row and a log line. Nobody in the company sees any of it.

## Goals

1. **Nothing is lost.** Every mail that reaches a company's address is a row in the Order inbox from
   the moment it is stored, whatever fails afterwards.
2. **History.** Every step writes what it did, or why it failed, to the row; the order made from it
   keeps that history.
3. **Automatic.** A clean new order becomes an order with no person, for clients switched on.
4. **A person only for a reason.** The inbox shows only rows that need someone, each with its reason
   and a way forward (Try again, fix a field, create by hand, dismiss).
5. **It gets better.** A person's correction of a client, product or county is remembered for the
   next mail.

## Non-goals

- The confirmation mail, mailbox connections (IMAP, Gmail, Microsoft Graph), OCR (Reducto stays a
  later option: the samples' image pages are blank templates), ZIP-to-county lookup, retention and
  sealing of inbound files.
- Applying a change or cancellation mail to an order by itself: it is linked to the order and waits
  for a person (open decision 99 stands).

## Anti-goals

- An order made twice from one mail, by a retry, the sweep and a person at once.
- An order made automatically from mail whose sender failed DMARC.
- A failure that shows only in a log.

## Constraints

As in the 23 Nov spec: tenant isolation in RLS, additive contract (CI's oasdiff), outside calls only
from `jobs.py` with no transaction open, no comments in code, smallest correct code, the production
seat first, WCAG 2.2 AA, phone width. No tests during development (owner, 20 Nov): the last task of
each phase writes and runs that phase's tests, then the gates.

## Approaches

For failures: **(chosen) every mail is an inbox row from the start, steps write their outcome, a
sweep catches what is stuck**; rejected: a separate Problems list (splits a person's work), alerts to
admins only (staff cannot act). For automatic creation: **(chosen) shadow mode first, switched on per
client by an admin once its agreement is shown**; rejected: on for every client at once (no evidence
before trust). For scanned pages: **(chosen) none needed now**; Reducto noted for later.

## How it works

The phases are built and shipped in this order; each leaves the product working.

### Phase A · Nothing lost, and a history

- **The row exists at once.** `receiving.record()` creates the `IntakeDraft` in the same transaction
  as the message, for an accepted message and for a `failed` one (too large, unreadable). A failed
  message's draft carries `problem` (`too_large`, `unreadable`, later `not_fetched`) and the sender,
  subject and size it could read; the person sees "Too large to read (31 MB). Ask the client to send it
  again." and can dismiss it or create the order by hand. `intake.extract` keeps reading the email into
  the draft but no longer creates it.
- **History.** A new append-only company table `intake_events` (`message_id`, `draft_id`, `at`,
  `step`, `outcome` `done`/`failed`/`skipped`, `detail` jsonb, `actor_id` null for the system), with
  `enable_tenant_rls()` and `grant_app()` like `intake_pages`. Steps: `received`, `read_email`,
  `read_files`, `read_with_claude`, `matched`, `checked` (the verdict and its reasons), `order_created`,
  `retried`, `dismissed`, `recovered`. Person actions on a draft (change, confirm, dismiss, reopen)
  write one too.
- **A job's final failure is recorded.** `core.jobs.task` gains an optional `on_give_up` callable run
  in its own transaction when the last attempt fails. The intake jobs use it to write a `failed` event
  with the error class, set `reading = 'done'`, and leave the draft open for a person.
- **The sweep.** A periodic `intake.sweep` (every 5 minutes): a `new` message with no draft after 10
  minutes gets one (`recovered`); a draft `reading` with no job in flight is set `done` with a `failed`
  event; an unhandled inbound event older than 10 minutes is re-deferred once, then left to the
  existing alarm.
- **Try again.** `POST /api/intake/drafts/{id}/retry` (`intake.manage`) re-queues the reading jobs of
  an open draft and writes `retried`.
- **API and screens.** `DraftDetail` gains `history` (the events, newest last) and `DraftOut` gains
  `problem` (additive). The draft sheet shows the history as a timeline; the order page shows the
  history of the mail it came from under its documents. The seed twin gets the same.

### Phase B · Real mail in through Resend

As designed earlier on 2 Dec: `POST /hooks/v1/inbound/resend` verifies the Svix signature with
`TITLECRM_RESEND_WEBHOOK_SECRET` (404 without it), finds the company from `data.received_for` then
`data.to` through `intake_tenant_by_address()` (one event per company reached; none found is an
`intake.rejected` security event and a 200), records the event through `core.inbound.receive`, and
answers. Job `intake.fetch_resend` fetches `GET /emails/receiving/{email_id}` with
`TITLECRM_RESEND_API_KEY`, downloads `raw.download_url`, and calls `receive_message`. Its
`on_give_up` stores a `failed` message (`not_fetched`) from the webhook's metadata (from, subject), so
the row exists; Try again re-runs the fetch. The message keeps Resend's `authentication` (SPF, DKIM,
DMARC); the generic hook reads the same from `Authentication-Results`. Stored on the message as
`dmarc` (`pass`, `fail`, `unknown`).

### Phase C · Reading what clients really send

- **Forwards.** `parsing.parse` unwraps forwards: an attached `message/rfc822`, and inline
  "---------- Forwarded message ---------" / "-----Original Message-----" blocks. It returns the
  chain of senders, innermost first (`origin`: address, name, subject, date), and the innermost body
  becomes the email text the rules and Claude read, with the outer text kept. `QUOTED` no longer cuts
  a forwarded block.
- **Client.** `match_client` tries each sender in the chain, innermost first, then the outer sender,
  against each client's `billing_email` and the new learned addresses (phase E). The draft stores
  `ordered_by` (the innermost company name and address) whether or not it is a client.
- **Word files.** `.doc`, `.docx`, `.rtf` and `.odt` are converted to PDF inside the reading child
  (LibreOffice headless, `soffice --convert-to pdf`, in the image), then read as a PDF: pages, lines,
  boxes, highlights. A conversion that fails or times out marks the file `unreadable`.
- **Claude reads every mail** when the key is set (no longer only mails with a form), so a body-only
  order like Title Rescue's is read. The rules still go first, and Claude's values are checked against
  the text as today.

### Phase D · Sorting and splitting

- **Kind.** Claude's reading gains `kind`: `new_order`, `change`, `cancel`, `question`, `not_order`.
  Without Claude, a mail is `new_order` when it has a form or a property address, else `question`.
  Only `new_order` can be created automatically. `change` and `cancel` are linked to the open order
  with the same client file number or address and wait for a person; `question` and `not_order` wait
  for a person with their kind as the reason, and can be dismissed in one step.
- **Several orders in one mail.** Claude's reading becomes a list of orders. One draft per order:
  `intake_drafts` is unique on `(message_id, position)` instead of `message_id`. Each draft is judged
  and created on its own; they share the message, its files and its history.

### Phase E · Learning

A company table `intake_aliases` (`kind` `client_address`/`product`/`county`, `client_id` null for
all clients, `text` normalised, `target_id`, `learned_from_draft_id`, `by_id`). When a person changes a
draft's client, product or county from what was read, the text that was read is stored as an alias of
the value chosen (a client's address for the client). `match_client`, `find_product` and
`find_county` try the aliases first (the client's own, then everyone's), exactly, after
normalising case and spacing. An admin can see and remove aliases on the client page.

### Phase F · Shadow mode, then automatic

- **Verdict.** After reading, every draft gets a `checked` event with `would_create` and the reasons it
  would not. It would create when all hold: kind `new_order`; the client matched; product, county and
  the property address read; no reading `unsure`, `conflict`, `missing` or `unreadable`; no open order
  alike; not a revision; Claude ran and agreed with the rules; `dmarc = pass` on the message.
- **Shadow.** When a person confirms a draft, its confirmed values are compared with what was read,
  and the draft records whether the system would have been right (`agreed`). Each client shows, over
  its last 50 drafts: how many the system would have created, and how many of those it got exactly
  right.
- **Switching on.** `clients.intake_automatic` (boolean, default false) is set by an admin
  (`clients.manage`) on the client page beside those figures, and a company-wide
  `intake_automatic_paused` stops every automatic creation at once.
- **Creating.** For a switched-on client, a verdict of `would_create` defers
  `intake.create_automatically`, which calls the same path as `confirm_draft` as the system actor and
  writes `order_created` (by the system). Exactly once: the draft is locked and must still be open and
  `ready` (the existing lock order holds: assignment lock first, then the draft; a second attempt finds
  it `created` and rolls back). The order's activity says "Created automatically from mail", and it can
  be canceled like any other order.
- **The inbox** defaults to rows that need a person, with a "Done automatically today: N" line that
  opens the rest; a daily count by reason sits at its head.

## Settings

| Setting | Phase | Turns on |
| --- | --- | --- |
| `TITLECRM_RESEND_WEBHOOK_SECRET` (secret) | B | `POST /hooks/v1/inbound/resend` |
| `TITLECRM_RESEND_API_KEY` (exists) | B | fetching received mail |
| `TITLECRM_ANTHROPIC_API_KEY` (exists) | C, D, F | reading with Claude; automatic creation needs it |

## Calls made for the owner (2 Dec, the owner said "plan well and proceed")

- The client is the innermost sender that is a client, else the forwarder; `ordered_by` is always kept.
- Automatic creation starts in shadow mode and is switched on per client.
- Word files are read through LibreOffice in the image (about 380 MB more in the image).
- Mail before Resend is connected keeps arriving by the generic hook.

## Left to the builder

The exact event `detail` keys, the timeline's wording, the sweep's thresholds within the numbers
above, whether `ordered_by` is two columns or one jsonb, and the LibreOffice package choice.

## Risks

- **LibreOffice in the reading child.** It is a large program parsing untrusted files. It runs in the
  same time-, memory- and file-size-limited child as the PDF reader, with an environment of
  `PATH`, `LANG` and `HOME` only, and a profile that turns macros and active content off, blocks untrusted referer links and never updates links (Writer 2, Calc 1). It is
  contained, not sandboxed: network egress must be blocked, and processes capped (the container's pids limit), at deploy for the `pdf`-queue worker. The
  image grows by about 380 MB.
- **Claude's kind and splitting.** A wrong kind or split only ever sends a mail to a person, or
  creates an order the shadow figures said it would get right; the per-client switch and the pause stop
  it at once.
- **Spoofing through the forwarder.** DMARC is the forwarder's (FirstKey's) result, since FirstKey
  sends the mail we receive; a forged inner sender inside a genuine FirstKey forward is FirstKey's
  mail, as it is today.
