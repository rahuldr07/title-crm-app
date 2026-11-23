# Team chat: direct messages, groups and rooms inside Title CRM (v1)

Date: 23 Nov 2026. Status: proposal, not built. Nothing in `web/src`, `backend/src`, `tests` or
`contracts/` was changed for it.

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
| 1280 px and up | A chat button in the top bar, left of the bell, opens a **docked panel** on the right, 400 px wide, that pushes the page sheet over. It is non-modal: the page stays usable and keeps focus order. |
| 820 to 1279 px | The same panel slides over the page (the existing `Sheet`), with an overlay that closes it. |
| Below 820 px | Chat is a full screen. It gets a **Chat** tab in `BottomNav`; the top-bar button stays for those without the bottom bar. |
| Any width | The panel's pop-out button opens **`/chat`**, a full page with three columns: conversations, the open thread, and people with the orders mentioned. A dock button goes back to the panel. |

The panel speaks the language of the bell's Notifications sheet on `ui-redesign`: a white sheet
with the 24 px sheet radius, a 22 px title and close button, and each conversation a soft
`--surface2` row card with the same blue unread dot. Docked, it is a second rounded sheet beside
the page sheet with an 8 px gap on the page background, no shadow; floating (under 1280 px) it
takes `--shadow-modal` like Notifications.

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
- **Read state**: a direct message shows "Sent", then "Seen 9:14 PM IST". A room or group shows
  "Seen by 4 of 6", and the names open on click. Read state is the last message each member read.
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
  something new turn bold in the list and add nothing to the badge.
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
- **Membership in the database**: `chat_messages`, `chat_reactions` and `chat_members` get a second
  policy. A row is visible only while `current_setting('app.user_id')` is a current member of its
  conversation. A bug in a query cannot leak a conversation, the same way a bug cannot cross
  companies today. `web/server/db/rls.sql` style: USING and WITH CHECK, FORCE on.
- No admin reading (the owner's answer, 23 Nov, "for now"). `chat.moderate` removes messages in
  shared spaces it is a member of, and does not open anything else.
- **Keeping**: no time limit for now (the owner's answer, 23 Nov); messages stay until deleted. The
  privacy module's retention run skips chat. A data request (access or erasure) includes
  chat.
- **Audit**: conversation and membership changes, removals and moderation go through `audit_row()`.
  Message inserts do not, because the volume would swamp the audit log; the message table itself
  and its revisions are the record.
- The flood limit applies to message writes: 20 a minute per person, and a 4,000 character cap.

## 11. Backend

A new module `modules/chat` with the usual layout: `router.py`, `service.py`, `queries.py`, pure
`rules.py` (who may post, edit window, mention parsing, presence wording) and `models.py`. It reads
attendance, leave, the work desk and orders only through their `__init__.py`, and declares those
edges in `ARCHITECTURE.md` and `tests/architecture/dependencies.py`.

Migration `0063` (next free number) creates:

| Table | Key columns |
| --- | --- |
| `chat_conversations` | `kind` (direct, room, group, announce, order), `title`, `department_id`, `order_id`, `pair_key` (unique for direct), `who_adds` (owners, anyone), `created_by`, `archived_at`, `last_message_at` |
| `chat_members` | `conversation_id`, `account_id`, `role` (owner, member), `last_read_message_id`, `muted_until`, `pinned`, `hidden`, `joined_at`, `left_at` |
| `chat_messages` | UUIDv7 `id` (ordered, used as the page cursor), `conversation_id`, `author_id`, `body`, `mentions` (account ids), `order_ids`, `reply_to_id`, `client_id` (idempotency, unique per author), `edited_at`, `removed_at`, `removed_by` |
| `chat_message_revisions` | `message_id`, `body`, `changed_at`, `changed_by` |
| `chat_reactions` | `message_id`, `account_id`, `emoji` (one of four), unique on all three |
| `chat_settings` | per company: `retention_days` (empty means keep forever, the default), `mentions_break_mute` |

Indexes: `chat_messages (conversation_id, id desc)`, `chat_members (account_id) where left_at is null`,
`chat_messages using gin (mentions)`.

Endpoints, in the contract's style (reads are GET, every write is a POST to a verb path, errors are
problem+json with a code):

- `GET /api/chat/conversations`: what the caller is in, with unread count, mention flag and last
  message.
- `GET /api/chat/conversations/{id}` and `GET /api/chat/conversations/{id}/messages?before=&after=&limit=50`.
- `GET /api/chat/unread`: the badge (also folded into `/api/reports/badges` so sign-in adds no request).
- `GET /api/chat/presence?ids=`.
- `POST /api/chat/conversations/add` (a direct message with a person, or a group), `…/{id}/change`,
  `…/{id}/members/add`, `…/{id}/members/{account_id}/remove`, `…/{id}/leave`, `…/{id}/read`,
  `…/{id}/mute`, `…/{id}/pin`.
- `POST /api/chat/conversations/{id}/messages/add` with a `client_id`, so a retry after a timeout
  never posts twice (orders lack this today, so the web looks before retrying; chat should not need
  that).
- `POST /api/chat/messages/{id}/change`, `…/remove`, `…/reactions/add`, `…/reactions/remove`,
  `…/save-to-note`.
- `GET /api/chat/stream`: the live event stream (below).

Refusal codes: `chat.not_member`, `chat.read_only` (Announcements without `chat.announce`),
`chat.edit_window`, `chat.too_long`, `chat.group_full`, `chat.order_hidden`.

**Live updates.** The backend has no push channel today; everything polls, and every request opens
three transactions. Chat would make polling the busiest thing in the app, so it gets one
server-sent event stream per signed-in tab:

1. A message write commits, then calls `pg_notify('chat', '{tenant, conversation, kind, id}')`.
   The payload is ids only, never text.
2. Each API process holds one `LISTEN chat` connection and keeps, for every open stream, the set of
   conversation ids that person is in (loaded when the stream opens, refreshed on membership events).
3. The process forwards matching events: `message`, `read`, `reaction`, `member`, `presence`.
4. The browser then reads the new message through the normal GET, under RLS. The stream itself never
   carries content, so it cannot leak what the policies would hide.

The stream authenticates once when it opens, sends a heartbeat every 25 s, re-checks the session
every 60 s, and closes on sign-out, expiry or idle lock. It does not count as activity, like
`x-poll: 1`. It resumes with `Last-Event-ID`. If it cannot connect, or the hosting proxy cuts it, the
browser polls `GET /api/chat/conversations` every 15 s while the panel is open and every 60 s while
it is closed. Hosting (BE-11) has to allow long-lived HTTP responses with a 60 s or longer idle
timeout; that goes on the provider checklist. SSE over WebSockets because the browser only
receives; writes stay ordinary POSTs with CSRF and `Command`, and SSE passes through most proxies
unchanged.

**Department rooms** are made by the migration for existing departments and kept in step by a job
queued when department membership changes, through the `staff` module's events.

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
- **Bundle**: initial JS is at 245.8 of 260 KB. Only the button and badge hook are in the first load.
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
| C2 | Backend module, migration `0063`, contract, permissions in the role editor, server hooks with polling | C1 |
| C3 | The live stream, presence from attendance and the work desk, toasts and the optional browser notification | C2 |
| C4 | Order threads, Discuss on the order page, Save to notes, the Activity link | C2 and the orders redesign's order page |
| Later | Files and screenshots (after storage, BE-11), search (with `pg_trgm`), typing indicator, a daily email of missed mentions | — |

Testing follows the project's rule for this period: no tests while it is built, then one full
pass at the end. The backend's own gate (`ruff`, `pyrefly`, `lint-imports`, `pytest`, the contract
check) still runs before the backend part is called done.

## 14. Questions for the owner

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
