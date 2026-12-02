# Intake Phase C: reading what clients really send — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Forwarded orders are read from the ordering company's own mail, the client is matched through the forward chain, Word order forms are read like PDFs, and Claude reads every mail when its key is set.

**Architecture:** The forward chain is worked out from the stored email text by one pure function, `rules.forwards()`: Gmail, Outlook and Apple inline blocks, and an attached `message/rfc822`, which `parsing` now writes into the text as a Gmail-style block. `rules.email_source()` reads the innermost body first, then the forwarders' own notes, never the block headers, keeping each line's index in the stored text so quotes still point at the right line. `match_client` tries the chain innermost first, then the outer sender; the draft keeps `ordered_by`. Word files are converted to PDF by LibreOffice inside the existing limited reading child, then read as a PDF. A mail with no document gets `reading = 'reading'` when the key is set, so the existing `read_documents` → `conclude()` path sends it to Claude.

**Tech Stack:** Python 3.14, stdlib `email`/`re`, SQLAlchemy async, Procrastinate, pypdfium2, LibreOffice headless (`soffice`) in the image, Alembic; React 19 + zod for one line on the draft sheet.

**Spec:** `docs/superpowers/specs/2026-12-02-automatic-mail-intake-design.md`, section "Phase C" (Phase A is built; Phase B is being built alongside; read `backend/ARCHITECTURE.md` section 8 for what exists).

## Global Constraints

- No tests during development (owner, 20 Nov): Tasks 1–4 build and run the gate and manual checks without writing tests; Task 5 writes and runs this phase's tests. This overrides the TDD steps of the template.
- No comments in code (root `CLAUDE.md`); smallest correct code; match neighbouring style; no new Python dependency.
- Backend rules of `backend/CLAUDE.md`: rules (`intake/rules/`) import only the standard library; outside calls only from `jobs.py` with no transaction open; migrations use `migrations/helpers.py`.
- The contract is additive (CI's oasdiff): two nullable fields on `DraftOut` only; regenerate with `uv run python scripts/contract.py` from `backend/`.
- Word files: `.doc`, `.docx`, `.rtf`, `.odt`, converted with LibreOffice headless (`soffice --convert-to pdf`) inside the reading child, under the same limits as PDFs: `TITLECRM_PDF_READ_SECONDS` (60), `TITLECRM_PDF_READ_MEMORY_MB` (1024), `TITLECRM_PDF_MAX_PAGES` (30). A conversion that fails or times out marks the file `unreadable`. About 200 MB more in the image (owner, 2 Dec).
- Claude reads every mail when `TITLECRM_ANTHROPIC_API_KEY` is set; the rules still go first, and Claude's values are checked against the text as today. Tests never call Anthropic: use `test_claude.py`'s `keyed` fixture and `answering` stub.
- Real sample mail (`backend/var/intake-samples/*.eml`, in the main checkout, never committed) is read only locally, by hand, and never copied into tests, fixtures, plans or commits, nor sent anywhere. Tests use synthetic mail on `.example` domains that imitates the structure only.
- Phase B works in the same files (`parsing.py`, `receiving.py`, `jobs.py`, `service.py`). Touch only the functions named here; when B's commits land first, rebase onto them, and if B's `_refill` sets a draft's `reading` from `has_documents(...)`, make it `to_read(...)` (Task 4). Migration `0088`'s `down_revision` is the head `uv run alembic heads` prints (`0087` once Phase B's `0087_intake_dmarc.py` is in).
- Commit messages: one short imperative line, no AI tag. Branch `rahudr07/reducto-ocr`, worktree `/home/rahul/projects/Title-CRM/.claude/worktrees/reducto-ocr`. Never push.
- Backend gate (from `backend/`): `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports`. Web gate (from `web/`): `npm run lint && npm run typecheck && npm run knip && npm run build && npm run budget`.

## Review Focus

One line per shape of the five real samples, each pinned by a synthetic test in Task 5:

1. A Gmail forward of a forward (outer person → the forwarding company's helpdesk → the ordering company) whose header lines wrap onto a second line and whose Date holds a narrow no-break space, with a clean `Label: value` PDF: the client is the innermost sender's, `ordered_by` is the innermost name and address, the helpdesk's signature is never read as a property detail, and the form's fields are read — `test_a_forward_of_a_forward_reads_the_ordering_company`.
2. The same chain where "RUSH" is only in the ordering company's body, with inline signature images, and the forwarding helpdesk is itself a client: the tier is `rush` and the innermost client wins over the helpdesk — `test_a_rush_in_the_forwarded_body_counts_and_the_innermost_client_wins`.
3. A form whose labels and values sit on separate lines, followed by three blank pages, from a sender with no name (`From: <orders@…>`): with the key set, Claude's values whose quotes span a label line and its value line are accepted from page 1, and the client still matches — `test_values_under_their_labels_are_taken_from_claude`.
4. The order form is a Word file (`.doc`, OLE2) whose sender's address wraps onto the next line (`From: Long Name <` / `addr>`): the file is converted and read as the form; a corrupt Word file, or a converter that hangs, leaves it `unreadable` within the time limit and leaves no process behind — `test_a_word_order_form_is_read_like_a_pdf` (skipped without LibreOffice) and `test_a_word_file_that_fails_or_hangs_is_unreadable` (runs everywhere).
5. No attachment, the order in two lines of the forwarded body: without the key the rules read it and nothing is sent; with the key Claude is called once with the email alone (as `Document 1`), innermost body first, and its values are checked against those lines — `test_a_body_only_order_is_read_by_claude_when_the_key_is_set`.

---

### Task 1: Forwards in the rules and the parser

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/rules/finders.py` (`FORWARD`, `HEADER`, `SENDER`, `Forward`, `forwards`, `senders`, `QUOTED`, `email_source`, `match_client`)
- Modify: `backend/src/titlecrm/modules/intake/rules/__init__.py` (export `Forward`, `forwards`, `senders`)
- Modify: `backend/src/titlecrm/modules/intake/parsing.py` (`FORWARDED`, `_body`)

**Interfaces:**
- Produces:
  - `FORWARD = re.compile(r"^(?:-{2,}\s*(?:Forwarded message|Original Message)\s*-{2,}|_{10,}|Begin forwarded message:)$", re.IGNORECASE)`; `HEADER = re.compile(r"^(From|Date|Sent|Subject|To|Cc):\s*(.*)$", re.IGNORECASE)`; `SENDER`: an e-mail address pattern (`local@domain.tld`).
  - `QUOTED = re.compile(r"^(?:>|On .{0,80} wrote:$)", re.IGNORECASE)` (the `Original Message` branch moves to `FORWARD`).
  - `@dataclass(frozen=True, slots=True) class Forward: start: int; end: int; address: str; name: str | None; subject: str; date: str` — `start` is the marker line's index, `end` the index of the first line after the block's headers and the blank line that ends them.
  - `def forwards(lines: Sequence[str]) -> tuple[Forward, ...]`, outermost first. At each `FORWARD` line, the following non-blank lines are the block's headers: a `HEADER` line starts a field (the first of each name kept), any other line continues the last field (joined with a space; a non-header line before any field means it is not a block). A block counts only when its `From` holds a `SENDER` match: `address` is that match lower-cased (≤ 320); `name` is the text before it with trailing `<`, `[mailto:`, quotes, `*` and spaces removed (≤ 200), `None` when empty; `date` is `Date` or `Sent`; values cut to `MAX_LINE`. Scanning resumes at `end`.
  - `def senders(mail: Mail) -> tuple[tuple[str, str | None], ...]`: `(address, name)` of each forward, innermost first, then the outer sender when it has an address.
  - `email_source(mail)`: the `Subject:` line as today, then the body lines in two runs — the innermost body (`range(forwards[-1].end, len(lines))`, or the whole text when there is no forward), then the lines before it (the forwarders' notes) — skipping every line inside a block (`start` to `end`), dropping blank lines, and ending a run at its first `QUOTED` line. Each kept line keeps `Where("email", None, None, <its index in mail.text>)`, so evidence and the documents view point at the stored text unchanged.
  - `match_client(mail, clients)`: the rule of today (exact `billing_email`, then a unique private domain) applied to each of `senders(mail)` in order; the first hit wins, its quote `From: <name> <address>` (or `From: <address>`).
  - `parsing.FORWARDED = "---------- Forwarded message ---------"`. `_body(message)` reads the text parts of `message` that are not inside an attached `message/rfc822`, as today (plain over HTML), then for each attached message in order appends `FORWARDED`, its `From`, `Date`, `Subject` and `To` lines (through `_header`), a blank line and `_body(inner)`; `MAX_PARTS` counts every part visited, and the result is `clean()`ed to `MAX_TEXT`. `_attachments` is unchanged (it already keeps the files inside an attached message).

- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** Backend gate; `uv run pytest tests/intake/test_rules.py tests/intake/test_parsing.py -q`. Expected: clean, and the existing goldens (`forwarded_gmail` among them) still pass with their quotes unchanged.
- [ ] **Step 3:** Manual, local, read-only check over the real samples (prints counts only):
  `.venv/bin/python -I -c "import sys,pathlib; sys.path.insert(0,'src'); from titlecrm.modules.intake import parsing, rules; [print(len(rules.forwards(p.text.split('\n'))), len(rules.senders(rules.Mail(p.from_address,p.from_name,p.subject,p.text))), len(rules.email_source(rules.Mail(p.from_address,p.from_name,p.subject,p.text)).lines)) for p in (parsing.parse(f.read_bytes()) for f in sorted(pathlib.Path('/home/rahul/projects/Title-CRM/backend/var/intake-samples').glob('*.eml')))]"`
  Expected: 2 forwards and 3 senders for each of the five, and a non-zero line count.
- [ ] **Step 4:** Commit: `git commit -m "Read forwarded intake mail from the ordering company inward"`

### Task 2: The draft keeps who ordered it

**Files:**
- Create: `backend/migrations/versions/0088_intake_ordered_by.py`
- Modify: `backend/src/titlecrm/modules/intake/models.py` (`IntakeDraft.ordered_by_address`, `ordered_by_name`)
- Modify: `backend/src/titlecrm/modules/intake/reading.py` (`reread`)
- Modify: `backend/src/titlecrm/modules/intake/schemas.py` (`DraftOut`), `loading.py` (fill them)
- Modify: `contracts/openapi.yaml` (regenerated)
- Modify: `web/src/domain/intake/intake.api.ts` (`Draft`), `web/src/features/production/orders/inbox/DraftSheet.tsx` (the header line)

**Interfaces:**
- Consumes: `rules.senders` (Task 1).
- Produces:
  - Columns `intake_drafts.ordered_by_address text NULL`, `ordered_by_name text NULL` (migration `0088`, `op.add_column` ×2; downgrade drops them). Model `Mapped[str | None]` each.
  - `reread()` sets both from `rules.senders(mail)[0]` (or both `None` when there is none) on every open draft it reads, whether or not a client matched.
  - `DraftOut.ordered_by_address: str | None`, `DraftOut.ordered_by_name: str | None` (last fields).
  - Web: `ordered_by_address: z.nullish(z.string())`, `ordered_by_name: z.nullish(z.string())` on `Draft` (so the seed twin needs no change); the sheet's first line gains ` · ordered by {draft.ordered_by_name ?? draft.ordered_by_address}` when `draft.ordered_by_address` is set and differs from `m.from_address`.

- [ ] **Step 1:** Migration, model, `reread`, schema, `loading`, contract (`uv run python scripts/contract.py`).
- [ ] **Step 2:** Web zod and the line.
- [ ] **Step 3:** `scripts/dev.sh`, `uv run alembic upgrade head`, backend gate; `uv run python -m scripts.intake_send --company keystone tests/intake/fixtures/forwarded_gmail.eml`; web gate. Expected: migration applies; `SELECT ordered_by_address FROM intake_drafts` shows `desk@northwaylending.example` for it; the contract adds two fields only; web gate clean.
- [ ] **Step 4:** Commit: `git commit -m "Keep who ordered each intake mail"`

### Task 3: Word files are read through LibreOffice

**Files:**
- Modify: `backend/src/titlecrm/infrastructure/pdf_reading.py` (`OFFICE`, `OFFICE_TYPES`, `OFFICE_ENDINGS`, `kind_of`, `read_office`, `main`, `read_file`)
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`DOCUMENT_TYPES`, `DOCUMENT_ENDINGS` gain the Word ones from `pdf_reading`)
- Modify: `backend/Dockerfile` (final stage)

**Interfaces:**
- Produces:
  - `OFFICE = (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", b"PK\x03\x04", b"{\\rtf")`; `OFFICE_ENDINGS = (".doc", ".docx", ".rtf", ".odt")`; `OFFICE_TYPES = ("application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/rtf", "text/rtf", "application/vnd.oasis.opendocument.text")`.
  - `kind_of(...) -> str | None`: after the PDF check, a file whose type is in `OFFICE_TYPES` or whose name ends in `OFFICE_ENDINGS`, and whose bytes start with one of `OFFICE`, is its ending without the dot (`doc`, `docx`, `rtf`, `odt`), taken from the name, else from the bytes (OLE2 → `doc`, `{\rtf` → `rtf`, zip → `docx`); otherwise as today.
  - `def read_office(ending: str, data: bytes, folder: Path, max_pages: int) -> tuple[int, list[dict[str, object]]]` (in the child): writes `folder / f"source.{ending}"`; runs `shutil.which("soffice")` (none → `FileNotFoundError`) with `--headless --norestore --nolockcheck -env:UserInstallation=<(folder / "profile").as_uri()> --convert-to pdf --outdir <folder / "out"> <source>`, `stdin`/`stdout`/`stderr` `DEVNULL`, `check=True`, and `env={"HOME": str(folder), "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"}` (no secrets reach it); then `read_pdf((folder / "out" / "source.pdf").read_bytes(), folder, max_pages)`. Any failure exits the child non-zero, which `read_file` already maps to `UNREADABLE`.
  - `main()`: `reader = read_pdf if kind == "pdf" else read_image if kind == "image" else partial(read_office, kind)`; the limits are set before, so LibreOffice inherits them.
  - `read_file`: the child starts with `start_new_session=True`; its `finally` kills the whole group (`os.killpg(child.pid, signal.SIGKILL)`, `ProcessLookupError` suppressed) before waiting, so a hung `soffice` dies with the timeout.
  - Dockerfile final stage: `apt-get install --yes --no-install-recommends libpq5 libreoffice-writer-nogui fonts-liberation`.

- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** Backend gate; `uv run pytest tests/intake/test_reading.py -q`. Expected: clean (PDF and image reading unchanged).
- [ ] **Step 3:** LibreOffice is not installed on this machine, so verify in the image: `docker build -t titlecrm-backend .`; `docker run --rm titlecrm-backend soffice --version`; then extract the Old Republic sample's `.doc` attachment locally into the scratchpad with the backend's python (`-I`) and run `docker run --rm -i --env-file .env.dev titlecrm-backend python -c "import asyncio,sys; from titlecrm.infrastructure.pdf_reading import read_file; r=asyncio.run(read_file(sys.stdin.buffer.read(),'application/msword','form.doc')); print(r.state, r.page_count, sum(len(p.lines) for p in r.pages))" < <scratchpad>/form.doc`. Expected: a version line; `read 1 <n>` (or `partly_scanned`) with `n > 0`, in under 60 s, under the default 1024 MB limit. If it is `unreadable` only because of the memory limit (it reads with `TITLECRM_PDF_READ_MEMORY_MB=2048` passed by `-e`), raise that setting's default to 2048 in `core/config.py` and in `backend/CLAUDE.md`. Delete the extracted file afterwards.
- [ ] **Step 4:** Commit: `git commit -m "Read Word order forms by converting them to PDF"`

### Task 4: Claude reads every mail when the key is set

**Files:**
- Modify: `backend/src/titlecrm/modules/intake/receiving.py` (`to_read`; `record` uses it)
- Modify: `backend/src/titlecrm/modules/intake/jobs.py` (`_recover` uses `to_read`; `read_with_claude` and `_content` send the email as the rules read it)
- Modify: `backend/src/titlecrm/modules/intake/reading.py` (`conclude`)
- Modify: `backend/src/titlecrm/modules/intake/templates/claude_reading.txt`

**Interfaces:**
- Consumes: `rules.email_source` (Task 1).
- Produces:
  - `def to_read(files: Sequence[IntakeAttachment]) -> bool` in `receiving.py`: `has_documents(files) or settings().anthropic_api_key is not None`. `record()` passes `documents=to_read(attachments)` to `new_draft`; `_recover` sets `documents = not failed and to_read(files)` (it already defers `READ` when true). A draft with nothing to read still reaches Claude through `read_documents` → `conclude()` (no new path).
  - `conclude()`: Claude is queued for an open draft when the key is set, or (as today) when the message has a form or a scanned file; otherwise `reading = 'done'`.
  - `_content(files, images, email: str)`; `read_with_claude` builds `email` inside its read transaction as `"\n".join(rules.email_source(rules.Mail(m.from_address, m.from_name, m.subject, m.text_body)).lines)` and `_content` appends `f"Document {len(files) + 1} (the email)\n{email}"`, so Claude sees exactly the lines its email quotes are checked against.
  - Prompt: "An order arrives as an email, sometimes with no attachment at all, and often forwarded. The email is given innermost message first, then the notes of those who forwarded it." replaces the prompt's second clause about the attached form; nothing else changes.

- [ ] **Step 1:** Implement the above.
- [ ] **Step 2:** Backend gate; `uv run pytest tests/intake -q`. Expected: clean; existing tests pass (none sets the key except `test_claude.py`, whose drafts all have forms).
- [ ] **Step 3:** Manual check in `uv run python` against the dev database with the key set only in that process to a dummy value and `titlecrm.infrastructure.claude.parse` replaced by a stub that records `content` and returns `None`: feed a synthetic body-only forward through `scripts.intake_send`'s path, then run `read_documents` and `read_with_claude` for it. Expected: one stub call whose content is one text block starting `Document 1 (the email)` with the innermost body's lines first; the draft's history has `read_with_claude failed {"error": "no answer"}` and `reading = 'done'`. Without the key, the same mail's draft is `reading = 'done'` at once and no stub call happens.
- [ ] **Step 4:** Commit: `git commit -m "Read every intake mail with Claude when it is switched on"`

### Task 5: Tests, docs and the full gates

**Files:**
- Modify: `backend/tests/intake/forms.py` (`gmail_forward`, `rtf`)
- Create: `backend/tests/intake/test_forwards.py`
- Create: `backend/tests/intake/test_office.py`
- Modify: `backend/tests/intake/test_claude.py`, `test_parsing.py`, `test_rules.py`, `test_api.py`
- Modify: `backend/ARCHITECTURE.md` section 8, `backend/CLAUDE.md` (the key now reads every mail; LibreOffice in the image), `backend/TASKS.md` (BE-24 note), `docs/STATUS.md` (a dated line)

Helpers in `forms.py`:
- `def gmail_forward(senders: Sequence[str], body: str, subject: str = "Order 26-0412") -> str`: `senders` are `"Name <addr>"` (or `"<addr>"`) outermost first; each block is `FORWARDED`, `From: …` (when the sender is longer than 40 characters, wrapped after its `<` onto the next line), `Date: Thu, Nov 5, 2026 at 12:15 PM`, `Subject: …` wrapped onto two lines, `To: …`, a blank line, then, for every block but the innermost, a two-line signature (`Thanks & Regards,` / a name) and a blank line; `body` follows the innermost block. Domains are `.example` only.
- `def rtf(lines: Sequence[str]) -> bytes`: a minimal `{\rtf1\ansi …\par …}` document.
Clients come from `world(http)` (`orders@keystonesettlement.example` is KEY, `desk@libertyabstract.example` LIB).

- [ ] **Step 1:** Write the tests:
  - `test_a_forward_of_a_forward_reads_the_ordering_company` (Review Focus 1) — `mail(gmail_forward(["Helpdesk <helpdesk@forwarder.example>", "Orders <orders@keystonesettlement.example>"], "Please see the attached order."), sender="Pat <pat@outer.example>", files=[form PDF of `Label: value` lines with a file number, product, `Property Address: 12 Elm St, Dover, DE 19901`, borrower])` delivered and read → `client_id == KEY`, `ordered_by_address == "orders@keystonesettlement.example"`, `ordered_by_name == "Orders"`, the form's street, and no field's evidence quotes a signature line.
  - `test_a_rush_in_the_forwarded_body_counts_and_the_innermost_client_wins` (Review Focus 2) — chain `["Liberty <desk@libertyabstract.example>", "Orders <orders@keystonesettlement.example>"]`, innermost body `"Please prioritize and RUSH this order."`, two inline PNG attachments plus the PDF → `tier == "rush"`, `client_id == KEY` (not LIB).
  - `test_values_under_their_labels_are_taken_from_claude` (Review Focus 3) — `keyed`; innermost sender `"<orders@keystonesettlement.example>"`; a PDF whose page 1 has `"Borrower Name :"` then `"Ann Lee"` on the next line, and three empty pages; `answering` returns buyers `["Ann Lee"]` quoted `"Borrower Name : Ann Lee"` on page 1 → the draft's buyers `["Ann Lee"]`, reading `read` with source page 1, `client_id == KEY`; the file is `partly_scanned`.
  - `test_a_word_order_form_is_read_like_a_pdf` (Review Focus 4, `skipif(shutil.which("soffice") is None, reason="LibreOffice is not installed")`) — parametrised over `rtf`, `doc`, `docx`, `odt` (the last three made from `rtf([...])` with `soffice --headless --convert-to <ending>` in `tmp_path`); the innermost sender wraps as `From: Old Republic Order Desk OUTGOING ONLY <` / `orders@keystonesettlement.example>` → `read_state == "read"`, `role == "form"`, the form's file number and street read, `client_id == KEY`.
  - `test_a_word_file_that_fails_or_hangs_is_unreadable` (Review Focus 4, runs everywhere) — `read_file(OLE2 magic + junk, "application/msword", "x.doc")` is `UNREADABLE`; then a fake `soffice` script in `tmp_path` (`echo $$ > pid; exec sleep 100`) first on `PATH` (`monkeypatch.setenv`), `TITLECRM_PDF_READ_SECONDS=2` with `settings.cache_clear()` → `UNREADABLE` within 5 s and `os.kill(<pid>, 0)` raises `ProcessLookupError`.
  - `test_a_body_only_order_is_read_by_claude_when_the_key_is_set` (Review Focus 5) — a forward with no attachment whose innermost body is `"Property address and county: 12 Elm St, Dover, DE 19901, Kent County; Borrower name: Ann Lee"` / `"Product: Two Owner Search"`: without the key, the draft is read by the rules (street, buyers) and `answering`'s list stays empty; with `keyed`, one call, its content a single text block starting `Document 1 (the email)` whose first body line is the innermost body's, and a Claude buyer quoted from that line is `read`.
  - `test_an_attached_forward_is_written_into_the_text` (`test_parsing.py`) — a mail with an attached `message/rfc822` (its own PDF inside) → `text` holds `FORWARDED` and the inner `From:` line before the inner body; the inner PDF is an attachment; the `.eml` part itself is not.
  - `test_forward_blocks_and_their_senders` (`test_rules.py`) — Gmail block with wrapped `Subject` and `From`; Outlook `-----Original Message-----` with `From: Name [mailto:a@b.example]` and `Sent:`; a `____` line with no `From` is not a block; a marker line followed by prose is not a block; `senders()` order innermost first then the outer sender.
  - `test_the_innermost_body_is_read_first_and_a_forward_is_never_cut` (`test_rules.py`) — an Outlook forward whose inner body holds a file number is read (today `QUOTED` cut it); a `>` line still ends its run; every `Where.line` indexes the stored text.
  - `test_a_draft_returns_who_ordered_it` (`test_api.py`) — `forwarded_gmail` → `ordered_by_address == "desk@northwaylending.example"`, `ordered_by_name == "Lender Desk"`; a plain mail → the sender's own address.
- [ ] **Step 2:** Run: `uv run pytest tests/intake -q`. Expected: all pass; without `soffice` on this machine the `test_a_word_order_form_is_read_like_a_pdf` cases report as skipped (not failed), and Task 3's image check stands as their record — say so in the `docs/STATUS.md` line. Then the backend gate.
- [ ] **Step 3:** Docs: `ARCHITECTURE.md` section 8 — the email source's order (innermost body, then the forwarders' notes, never block headers; lines keep their index), `forwards()` and the markers, attached forwards written into the text, the client row of the rules table (each sender of the chain, innermost first, then the outer sender), `ordered_by`, Word files through LibreOffice in the child (its own session, killed as a group; no secrets in its environment), Claude for every mail when the key is set (body-only mails through `read_documents` → `conclude()`); `backend/CLAUDE.md` key sentence; `TASKS.md` BE-24 note; `docs/STATUS.md` dated line.
- [ ] **Step 4:** Commit: `git commit -m "Test and document reading forwarded mail and Word forms"`
