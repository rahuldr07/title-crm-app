# Team chat: direct messages, groups and rooms inside Title CRM (v1)

Date: 23 Nov 2026. Status: built on the `team-chat` branch (24 Nov 2026), not merged, not
tested (the test pass is Task 16 of `plans/team-chat.md`). Sections 3, 6, 8, 10 and 11 describe
what was built, which follows the plan where the plan and this proposal differed. What is
unshipped and the known limits: `docs/STATUS.md`. The owner's answers:
`backend/decisions/team-chat.md`.

Mockup, drawn on the shell as it renders today on the `ui-redesign` branch (direction A,
Familiar: light 264 px sidebar with pill items and plain counts, pill search with the IST and ET
clocks, each page on a rounded white sheet, pill chips and buttons, soft stage pills, the Orders
"With" column) and with the seed roster and orders: https://claude.ai/artifact/4ot8UwQ3hnLe3gWNAsKZnM. It has
switchers for view (side panel, full page, phone), viewer (Ashok S as Typing lead, Uma Sankar as
staff, Harry Whitfield as admin) and theme. Its source is
`/tmp/claude-1000/-home-rahul-projects-Title-CRM/ea91188a-48a1-4966-ae65-906f63a6d627/scratchpad/chat/team-chat.html`.
The scratchpad is temporary; copy the file to `docs/redesign/` if it should be kept.

## 1. Why

The app has no way for people to talk to each other. A question about an order ("the county
portal wants a login, do I park it?") is settled somewhere else, so the answer never reaches the
order, a lead cannot see who is stuck, and a new person cannot find what was agreed. Chat puts that
talk next to the work, among the same people, under the same access rules.

My assumption, not the owner's words: the team uses WhatsApp or phone calls for this today.

## 2. Goals, non-goals, anti-goals

Goals:

- Anyone can message anyone in their company, one to one.
- Only people with the group permission make named groups; every department has a room it did not have to set up.
- Admins post announcements everyone reads.
- An order number in a message is a live link to the order, and an order can have its own thread.
- Chat opens beside any screen without leaving it, and works at phone width.
- New messages arrive within a couple of seconds.

Non-goals for v1: voice or video calls; chat with clients (clients have no accounts); threads
inside threads; files and screenshots (they wait on storage, BE-11); bots or AI replies; Slack or
WhatsApp bridges (the deferred `integrations` module); search across all messages; typing
indicators; push notifications to a phone that has the app closed.

Anti-goals (a failure even if it works):

- Chat that pulls staff off their queue. The production seat comes first, so group chatter does not
  ring, toast or add to the badge. Only direct messages and mentions do.
- A second record of the order. Order notes stay the permanent record; chat is the talk around it,
  and a message is copied into notes on purpose ("Save to notes").
- A presence dot that lies. Online and away come from attendance and the work desk, not from
  whether a browser tab is open.
- Anyone reading a conversation they are not in, admins included, unless the owner decides
  otherwise (section 14).

## 3. Where it lives

| Width | How chat shows |
| --- | --- |
| 1536 px and up, while the page keeps at least 880 px beside the panel | A chat button in the top bar, left of the bell, opens a **docked panel** on the right, 400 px wide, that pushes the page sheet over. It is non-modal: the page stays usable and keeps focus order. |
| 821 px up to that | The same panel floats over the page without a modal or an overlay; the page stays usable. (Docking at 1280 px left about 590 px for the page, and the screens with 1000 px breakpoints would have scrolled sideways.) |
| 820 px and below | Chat is a full screen on the routes `/chat` and `/chat/$id`, so Back works. It gets a **Chat** tab in `BottomNav` (left out below 360 px, where six labels do not fit); the top-bar button stays. |
| Any width | The panel's pop-out button opens **`/chat`**, a full page with three columns: conversations, the open thread, and people with the orders mentioned. A dock button goes back to the panel. |

The exact rule is `useChatMode()` in `web/src/app/chatMode.ts`, described in `web/CLAUDE.md`
(Keyboard, theme and phones).

The panel speaks the language of the bell's Notifications sheet on `ui-redesign`: a white sheet
with the 24 px sheet radius, a 22 px title and close button, and each conversation a soft
`--surface2` row card with the same blue unread dot. Docked, it is a second rounded sheet beside
the page sheet with an 8 px gap on the page background, no shadow; floating it takes
`--shadow-modal` like Notifications.

The panel stays open, on the same conversation, as the person moves between screens. That is the
reason for a panel over a page: you read the order while you talk about it. Open or closed and the
last conversation are remembered per person on that browser.

The shortcut is **c** (open or close chat). It is a single-key shortcut, so it obeys the existing
single-key switch in `ShortcutHelp` and joins j, k, n, f, r and ?. Esc closes the panel and returns
focus to the top-bar button.

Options weighed and dropped: a floating bubble at the bottom right (covers tables, the board and the
phone's bottom bar, and reads as customer support); a sidebar item and page only (you must leave
the order to answer about it). The sidebar gets no Chat item, so the nav stays as it is.

## 4. Conversation kinds

| Kind | Who is in it | Who posts | Made by | Can leave |
| --- | --- | --- | --- | --- |
| Direct | Two people | Both | Either, from "New message" | No (it can be muted or hidden) |
| Department room | Everyone in the department, the department's lead, and the QC department that checks it (`qc_of_department_id`) | Everyone in it | The system, one per department, kept in step with department membership | No |
| Group | Named people | Everyone in it | Holders of `chat.groups.create` | Yes. Owners add and remove people, or everyone can if the owner chose that |
| Announcements | Everyone in the company | Holders of `chat.announce` only | The system, one per company | No |
| Order thread (phase C4) | The order's stage holders, their leads, and anyone who posts in it | Anyone who can work the order (`orders.work` reaching it) | Opened from the order page's Discuss button, the first time someone posts | Yes, until they hold a stage on it again |

Rules:

- One direct conversation per pair of people (a unique key on the pair).
- A group has 1 to 60 characters of name, at least one owner, and at most 200 people.
- A department room is renamed and archived with its department.
- When someone leaves the company (staff off-boarding), they leave every conversation. Their messages
  stay, with their name.
- A person who leaves a group, or is removed, can no longer read it, including the history.

## 5. Who can do what

A new area, **Chat**, in `core/catalogue.py`:

| Permission | Scope | Level | What it allows |
| --- | --- | --- | --- |
| `chat.use` | own | work | Read and write in conversations one is in; start direct messages |
| `chat.groups.create` | company | manage | Make a group |
| `chat.announce` | company | manage | Post in Announcements |
| `chat.moderate` | company | manage | Remove any message in a room, group or Announcements, and archive a group. Gives no access to conversations one is not in |

Defaults per template (my call, the owner can change them in the role editor):

| Template | use | groups.create | announce | moderate |
| --- | --- | --- | --- | --- |
| Owner / admin | yes | yes | yes | yes |
| Ops | yes | yes | yes | no |
| Team lead | yes | yes | no | no |
| HR | yes | yes | yes | no |
| Processor (staff), QC, Sales, Accounts | yes | no | no | no |

Support (impersonation) sessions block every chat permission, like pay. A person without
`chat.groups.create` sees "New group" disabled with the reason: "You need permission to make
groups. Ask <their lead> to make one for you."

Chat needs an account. A staff record without one (decision M7) is not in any conversation until
it is invited.

## 6. Messages

- Plain text up to 4,000 characters, with line breaks, `**bold**` and bullet lines. Links are
  shown as text with a copy button, not opened in the app.
- **Mentions**: typing `@` lists the people in the conversation; `@here` (rooms and groups) means
  everyone in it who is checked in. A mention is stored as a person id, so a rename does not break it.
- **Orders**: typing `#` or `ORD-` lists the orders the writer can see (`orders.view` scope). The
  order is stored as an id and drawn as a chip. The first order in a message also gets a card
  with stage, holder and due time in ET. Someone who cannot see that order sees the number only,
  with no card.
- **Reply**: quotes one earlier message above the new one. There are no threads inside threads.
- **Reactions**: four, 👍 ✅ 👀 🙏, one of each per person.
- **Edit** your own message for 15 minutes; it shows "edited". **Remove** your own message at any
  time; it shows "Message removed". Both keep the earlier text in a revision table.
- **Read state**: each member's read pointer is the `seq` of the last message they read, and it
  only moves forward. A direct message shows "Sent", then "Seen" (with the time on the seed
  path; the server's seen answer carries no times). A room or group shows "Seen by 4 of 6" under
  your last message, asked from the server (`GET /api/chat/conversations/{id}/seen?seq=`) when the
  thread opens and after you send, never pushed: reads in a room or group are not broadcast, or
  one message in a 28-person room would cause thousands of requests. Only the two people in a
  direct message get a `read` wake. Opening the names on click is not built.
- Times carry their zone like everything else: IST for staff, ET for anyone who reads client time
  today (`can('all')` without a department), through `fmtDT()` with `Zone`.

## 7. Presence

Presence is read, not guessed:

| Dot | Comes from |
| --- | --- |
| Green, "Checked in at 6:28 PM IST" | An open punch today (attendance) |
| Blue, "Working on ORD-00020 · Search" | A live work mark (`order_stages.working_since`, the work desk) |
| Amber, "On break since 9:10 PM IST" | A break punch |
| Hollow, "On leave until Wed 25 Nov" | Approved leave covering today |
| Hollow, "Off shift · back at 6:30 PM IST" | No open punch; next shift from the roster |

Writing to someone on leave, on break or off shift shows a line above the box: "Ashok is on leave
until Wed 25 Nov. They will see this when they are back." The message still sends.

Presence is visible to anyone the viewer can chat with. It shows the order number only if the
viewer can see that order (`orders.view`); otherwise it says "Working on an order".

## 8. Badge, sounds and notifications

- The chat button's badge counts unread **direct messages and mentions** only. Rooms and groups with
  something new turn bold in the list and add nothing to the badge. On the server it comes from
  `GET /api/chat/unread` (`{direct, mentions}`) until the first sync, then from the synced
  conversations (unread is `last_seq − last_read_seq`, mentions are counted above the read
  pointer). It is not folded into `/api/badges`, which needs `badges.view`, a permission staff
  lack.
- While the panel is closed, a direct message or a mention raises one `InkToast` with the sender,
  the first line and an Open action. Several within 10 seconds collapse into one toast.
- The bell is not used for chat. It stays the place for system notices.
- Mute per conversation: an hour, until tomorrow, or until turned back on. A muted conversation never
  toasts, and its mentions still count in the badge only if the setting "Mentions break mute" is on
  (default on).
- No sound in v1. A browser notification when the tab is in the background is an opt-in per
  person in phase C3.

## 9. Orders in chat

- Order chips and cards (section 6) open the order page; the panel stays open beside it.
- The order page gets a **Discuss** action, which opens the panel on that order's thread (phase C4).
  The thread's header carries the order card and stays in step with the order's stage.
- **Save to notes** on a message (shown to anyone with `orders.work` reaching the order) copies the
  text, author and time into the order's notes through the existing notes write. The note says it
  came from chat.
- The orders redesign's Activity feed can show "3 messages in the thread" with a link. It never
  shows the messages themselves.

## 10. Privacy, keeping and audit

- Tenant isolation as everywhere: every chat table is a `company_table()`.
- **Membership in the database**: nine chat tables carry a second, restrictive policy,
  `chat_membership`. A row is visible only inside a conversation the signed-in person is a
  current member of (Announcements counts as everyone's). A bug in a query cannot leak a
  conversation, the same way a bug cannot cross companies today. How it is written (a SQL
  definer run once per statement, no `FORCE`, the `chat_fixed()` trigger, no DELETE grant on
  conversations and members): `backend/ARCHITECTURE.md` section 5.
- **Support sessions** read and write no chat: every chat permission is blocked in a support
  session, and the policy passes nothing while `app.impersonator` is set.
- **Chat's own jobs** are the only code that opts out of the policy (`app.chat_system`, set only in
  `modules/chat/jobs.py`): rooms, order threads, off-boarding and data requests. Every other
  company-wide job runs with an empty user and so reads no chat.
- No admin reading (the owner's answer, 23 Nov, "for now"). `chat.moderate` removes messages in
  shared spaces it is a member of, and does not open anything else.
- **Company export**: chat is left out (`SKIPPED_TABLES`), as the owner decided.
- **Keeping**: no time limit for now (the owner's answer, 23 Nov); messages stay until deleted. The
  privacy module's retention run skips chat.
- **Data requests**: an access request adds the person's own messages only (never anyone
  else's), with the conversation's title, through the job `privacy.include_chat`. The bodies go in
  the unaudited `data_request_attachments` table, so they never reach the audit log or the
  request's `result`, which keeps only a count. An erasure, once the person's account is
  anonymised, turns each of their messages into "Message removed" (marked removed) and deletes
  their revisions, mentions, order links and reactions; it also drops the attachments of that
  person's earlier requests.
- **Leaving the company**: disabling an account queues `chat.leave_company`, which ends every
  membership; the messages stay with the name.
- **Audit**: conversations, membership and the chat settings are audited. Messages, their
  removals, reactions, revisions, read pointers and the counters are not, because the volume would
  swamp the audit log; the message table (with `removed_by`) and its revisions are the record.
- The flood limit applies to message writes: 20 a minute per person (refused as `chat.too_fast`,
  429, counted in the service, since the existing flood middleware limits by address before
  sign-in), and a 4,000 character cap.

## 11. Backend

A module `modules/chat` in the existing backend, not a separate service: `router.py`,
`service.py`, `queries.py`, pure `rules.py` (who may post, the edit window, mention and order
parsing, presence wording), `models.py`, `stream.py`, `jobs.py` and `privacy.py`. It reads
attendance, leave and orders only through their `__init__.py`; the edges are declared in
`ARCHITECTURE.md` section 3. Live publishing sits in `core/live.py`, so attendance and orders
publish presence without importing chat.

Migration `0081` (`SCHEMA_REVISION` "0081") creates:

| Table | Key columns | Audited |
| --- | --- | --- |
| `chat_conversations` | `kind` (direct, room, group, announce, order), `title`, `department_id`, `order_id`, `direct_a` < `direct_b` (unique per pair), `who_adds` (owners, anyone), `created_by`, `retired_at` | yes |
| `chat_counters` | `conversation_id`, `last_seq` (the gap-free message number), `last_message_at` | no |
| `chat_members` | `conversation_id`, `account_id`, `role` (owner, member), `joined_at`, `left_at` | yes |
| `chat_member_state` | `conversation_id`, `account_id`, `last_read_seq`, `muted_until` (empty means not muted; `infinity` until turned back on), `pinned`, `hidden` | no |
| `chat_messages` | UUIDv7 `id`, `conversation_id`, `seq` (unique per conversation), `author_id`, `body` (1 to 4,000), `reply_to_seq`, `client_id` (unique per author), `edited_at`, `removed_at`, `removed_by` | no |
| `chat_mentions`, `chat_message_orders` | `conversation_id`, `seq`, and the account or order | no |
| `chat_message_revisions` | `message_id`, `body`, `changed_at`, `changed_by` | no |
| `chat_reactions` | `message_id`, `account_id`, `emoji` (one of four), unique on all three | no |
| `chat_settings` | per company: `retention_days` (empty means keep forever), `mentions_break_mute` (default on) | yes |

The counters and the read pointers live apart from the audited conversation and member rows, so a
message or a mark-read never writes an audit row. Announcements has no member rows: everyone is
in it. The migration also makes one Announcements per company and one room per department, adds
the four permissions to the templates and existing roles (custom roles get `chat.use`), and
installs the nightly room check. Changed rows carry `changed_xid` (the writing transaction's id),
which sync reads.

**Order.** Each send takes the conversation's counter row lock and gets the next `seq`, so
messages are numbered without gaps in commit order, and unread is `last_seq − last_read_seq`.

**Endpoints**, in the contract's style (reads are GET, every write is a POST to a verb path,
errors are problem+json with a code; every route needs `chat.use`). The full list is
`contracts/openapi.yaml` under `/api/chat`:

- `GET /api/chat/sync?since=<cursor>&open=<id>:<seq>` (up to 10 open threads), the one source of
  truth; `GET /api/chat/conversations`, `…/{id}`, `…/{id}/messages?before_seq=&limit=50`,
  `…/{id}/members`, `…/{id}/seen?seq=`; `GET /api/chat/people`, `/unread`, `/presence?ids=`.
- Writes: `POST /api/chat/directs/open`, `/groups/add`, and on a conversation `change`,
  `members/add`, `members/{account_id}/remove`, `leave`, `read`, `mute`, `pin`, `hide` and
  `messages/add` (with a `client_id`, so a retry never posts twice); on a message `change`,
  `remove`, `reactions/add`, `reactions/remove` and `save-to-note`.
- Order threads: `GET /api/chat/orders/{order_id}/thread` (the card and the message count) and
  `POST …/thread/open` (create or join, needs `orders.work` reaching the order).
- `GET /api/chat/stream`, the live stream (below).

Refusal codes: `chat.not_member`, `chat.read_only`, `chat.edit_window`, `chat.too_long`,
`chat.group_full`, `chat.order_hidden`, `chat.no_group_permission`, `chat.too_fast`,
`chat.duplicate_mismatch`, and for the edges the plan did not name `chat.pick_someone`,
`chat.owners_only`, `chat.groups_only`, `chat.holds_stage`, `chat.removed` and
`chat.reply_missing`.

**Sync.** The cursor is opaque: the oldest transaction still running when the last sync read
(`pg_snapshot_xmin`). The next sync returns every conversation of mine whose counter, member row
or my state row changed since, the conversations I left (`gone`), and for each open thread the
messages above the seq the browser holds or changed since. More than 150 messages behind, or no
cursor, returns the latest page instead. It is exact and needs no clock. A long transaction
elsewhere in the database holds the watermark back, which only makes syncs re-send a little more.

**Live updates.** NOTIFY is only a wake-up; sync carries the data:

1. A write commits and `core/live.py` sends `pg_notify('chat', …)` with ids only, never text.
2. Each API process holds one `LISTEN` connection on its own direct database URL
   (`TITLECRM_LISTEN_DATABASE_URL`, since `LISTEN` does not survive transaction pooling) and keeps,
   for every open stream, the conversations and the people that person shares one with.
3. `GET /api/chat/stream` sends `resync` when it opens, `wake` (`k` kind, `c` conversation, `a`
   author: message, change, reaction, read, conversation, member, presence), `ping` after 25 s of
   quiet and `close` with a jittered retry on shutdown.
4. The browser then calls sync, under RLS. A lost wake costs latency, not a message.

The stream holds no transaction. It checks the session again only at its expiry or idle
deadline, without touching it, so a stream never keeps a session alive; a revoked session, a
sign-out or a permission change (`NOTIFY chat_access`) closes it at once. It is left out of
tracing. Reads in rooms and groups are not broadcast (section 6). Presence wakes go only to people
who share a conversation other than Announcements with that person. Hosting needs HTTP/2 and a
proxy idle timeout of 60 s or more. The detail is `ARCHITECTURE.md` section 15.

**Jobs** (`chat/jobs.py`, in chat system mode): `chat.sync_rooms` keeps rooms and Announcements in
step with departments, QC pairings, leads and new accounts (queued by staff, auth and tenants, and
run nightly at 01:30 per company); `chat.leave_company` on a disabled account;
`chat.sync_order_thread` when an order's holders or status change.

## 12. Front end

- `web/src/domain/chat/`: `chat.api.ts` (zod/mini, by hand until the generated client lands),
  `chat.map.ts`, `chatBook.ts`, `useChatServer.ts`, `useChatStream.ts`, pure `chat.ts` (may post,
  edit window, presence sentence, mention and order parsing), and `chatPanel.ts`, a small store
  for open or closed and the current conversation, so the order feature can open the panel without
  importing the chat feature (invariant 7).
- `web/src/features/chat/`: `ChatPanel.tsx`, `ConversationList.tsx`, `Thread.tsx`, `Message.tsx`,
  `Composer.tsx` (mentions and order suggestions on the shared `Combobox` list pattern),
  `NewGroupDialog.tsx` (shared `Form`, `PersonPicker`), `ChatPage.tsx` for `/chat`. Each file stays
  under the 400 and 300 line limits.
- `app/`: a chat button in `TopBar.tsx` beside the bell (`useChatBadge`), a docked column in
  `AppShell.tsx` at 1280 px and up, the `Sheet` below that, `/chat` in `router.tsx`, and `chat` in
  `BAR_ROUTES` for `BottomNav`.
- **Bundle**: initial JS was at 245.8 of 260 KB when this was written (where it stands as built: `docs/STATUS.md`). Only the button and badge hook are in the first load.
  The panel, page and stream are one lazy chunk, loaded on first open or on the first event.
- **Seed path** (invariant 3): `src/data/chat.ts` holds sample conversations and messages for the
  seed roster (it imports only `./types`), behind a `persistedStore()`, so the demo, smoke,
  journeys and flows work with no server. Seed times come from `now()`.
- **Accessibility**: the panel is a `complementary` landmark named "Chat", not a dialog. The open
  thread is `aria-live="polite"`, and only new messages from others are announced. Enter sends and
  Shift+Enter adds a line. Every icon button has a name. Targets are 44 px on touch. The two
  presence states that share a hollow dot are told apart by their sentence, never by colour alone.
- **Phone**: the composer stays above the on-screen keyboard (`dvh` and
  `env(keyboard-inset-height)`). The thread is full screen, and its back button returns to the list.
- `look:guard` and the Commitment report are untouched.

## 13. Phases

| Phase | What ships | Depends on |
| --- | --- | --- |
| C1 | Front end on seed data: panel, `/chat`, phone, direct messages, rooms, groups, Announcements, mentions, order chips and cards, reactions, edit and remove, read state | Nothing |
| C2 | Backend module, migration `0081`, contract, permissions in the role editor, server hooks with polling | C1 |
| C3 | The live stream, presence from attendance and the work desk, toasts and the optional browser notification | C2 |
| C4 | Order threads, Discuss on the order page, Save to notes, the Activity link | C2 and the orders redesign's order page |
| Later | Files and screenshots (after storage, BE-11), search (with `pg_trgm`), typing indicator, a daily email of missed mentions | — |

Testing follows the project's rule for this period: no tests while it is built, then one full
pass at the end. The backend's own gate (`ruff`, `pyrefly`, `lint-imports`, `pytest`, the contract
check) still runs before the backend part is called done.

## 14. Questions for the owner

These four answers, and the two the review raised (company export, history for new members), are
recorded as built in `backend/decisions/team-chat.md`.

1. **Reading other people's conversations.** Answered by the owner, 23 Nov: no, for now. Nobody,
   the owner and admins included, reads a conversation they are not in.
2. **How long messages are kept.** Answered by the owner, 23 Nov: no time limit for now; messages
   are kept.
3. **Who makes groups.** Answered by the owner, 23 Nov: only people whose role has
   `chat.groups.create`. The defaults above are a starting point the owner changes in the role
   editor.
4. **Who staff may message.** Answered by the owner, 23 Nov: anyone may message anyone in the
   company, the owner included.

## 15. Calls I made (check these while reading)

- The panel over a floating bubble or a page-only design, and no sidebar item.
- **c** as the shortcut.
- The badge counts direct messages and mentions only.
- Department rooms include the department's lead and the QC department that checks it.
- Leaving a group removes access to its history.
- A 15-minute edit window, four reactions, a 4,000-character cap, groups of up to 200.
- Presence from attendance and the work desk rather than from browser activity.
- Server-sent events with `LISTEN/NOTIFY` and ids-only payloads, falling back to 15 s polling.
- No sound in v1.
