# Team chat implementation plan (v2, after architecture review)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build in-app chat as a docked panel, a `/chat` page and phone screens, with messages live within 2 s. It covers:
- direct messages
- department rooms
- permission-gated groups
- Announcements
- order threads

**Architecture:** Chat is a business module, `modules/chat`, inside the existing backend. It shares the backend's login, permission resolver and RLS.
- **Order:** every conversation keeps a gap-free `seq`, so ordering, unread counts and catch-up are all simple arithmetic.
- **Live updates:**
  - Postgres `NOTIFY` is only a lossy wake-up with ids-only payloads.
  - One SSE stream per browser carries those wake-ups.
  - The client then calls `GET /api/chat/sync?since=`, which is the single source of truth, Zulip/Matrix style.
  - Losing a notify, a deploy, or a proxy cutting the connection never loses a message. It only delays one until the next sync.
- **Membership:** a second, restrictive RLS policy enforces it. Only chat's own system jobs may opt out of it, and support sessions never pass it.

**Tech Stack:**
- Backend: Python 3.14, FastAPI, SQLAlchemy 2.1 async, psycopg 3, PostgreSQL 16 RLS, Alembic, Procrastinate.
- Front end: React 19, TypeScript, Vite, TanStack Query, zod/mini.

**Spec:** `docs/superpowers/specs/2026-11-23-team-chat-design.md`. Where this plan differs from the spec, this plan wins; Task 15 updates the spec. Mockup: https://claude.ai/artifact/4ot8UwQ3hnLe3gWNAsKZnM

## The architecture decisions, and why

Three independent reviews produced these decisions: backend, front end, and research into how production chat systems are built. Every claim about this codebase below was checked against the code.

| # | Decision | Why |
|---|---|---|
| A1 | **A module, not a microservice. No separate stream process in v1.** | A chat service would need its own copy of `identify`, `capabilities_of`, RLS, presence facts and the order-notes write, and every copy is a network hop RLS cannot follow (`ARCHITECTURE.md` §17). About 8k idle SSE connections fit in the uvicorn processes. A stream-only process is a later, measured split, not a day-one cost. |
| A2 | **A per-conversation `seq` (bigint, gap-free), assigned with `UPDATE chat_conversations SET last_seq = last_seq + 1 … RETURNING` under the conversation's row lock.** | UUIDv7 ids are made per process and committed out of order, so `after=<id>` can skip a row committed late. Synapse documents the same trap. With `seq` there are no gaps, so `unread = last_seq − last_read_seq` costs O(1) per conversation. |
| A3 | **Sync model: `GET /api/chat/sync?since=<cursor>` returns changed conversations (with `last_seq`, unread and mention counts) and new or changed messages for conversations the caller has open. NOTIFY only says "something changed".** | Zulip, Mattermost and Discord all resume from a cursor and fall back to a full refetch when the gap is too old. Ids-only wake-ups cannot leak content, and a lost one costs latency, not data. |
| A4 | **One SSE stream per browser, not per tab: a Web Locks leader shares events through `BroadcastChannel('titlecrm.chat')`. HTTP/2 at the edge.** | HTTP/1.1 allows 6 connections per origin, so six tabs each holding a stream would stall every `fetch` in the app. |
| A5 | **No broadcast of read events in rooms or groups.** "Seen by N of M" is computed when someone opens it. Read events go only to the two people in a direct message. The client folds events within 500 ms (plus 0–2 s jitter for conversations not open) into one sync. | With room reads broadcast, one message in a 28-person room causes about 2,350 requests. The whole badge poll today is 93 req/s (`ARCHITECTURE.md` §1). |
| A6 | **Membership policy:** <ul><li>restrictive</li><li>no `FORCE`</li><li>a SQL `SECURITY DEFINER` function `chat_my_conversations() RETURNS uuid[]`, used as `conversation_id = ANY ((SELECT chat_my_conversations()))`, which Postgres runs once per statement</li><li>passes only when `app.impersonator` is empty</li><li>an explicit opt-in `app.chat_system = 'on'` that only `chat/jobs.py` sets</li></ul> | <ul><li>A support session's `app.user_id` is the person being impersonated (`0035_security.py:113`), so without the impersonator check support would read their direct messages.</li><li>Every tenant-scope job runs with an empty user, `tenants.run_export` among them. An "empty user means allow" rule would put every direct message in the admin's company export.</li><li>`FORCE` breaks the catalog test (`tests/architecture/test_catalog.py:166-190`) and the owner-run seed, and makes the definer recurse.</li><li>A per-row plpgsql check is never inlined.</li></ul> |
| A7 | **The read pointer, mute, pin and hide live in an unaudited `chat_member_state` table. Messages, reactions and revisions are unaudited. Conversations and `chat_members` (membership) are audited, with `last_seq`/`last_message_at` excluded through a separate unaudited `chat_counters` table.** | `company_table()` installs an audit trigger on every write. `exclude` only redacts columns (`migrations/helpers.py:32-43`). Without the split, every message and every mark-read would land in the audit log. |
| A8 | **The flood limit lives in the service:** 20 message writes a minute per account, refusal `chat.too_fast`, counted from `(tenant_id, author_id, created_at)`. | `FloodLimitMiddleware` limits by IP, in memory, before authentication, and has no path rules (`core/middleware.py:109`). |
| A9 | **Live publishing moves to `core/live.py` (`publish(ctx, channel, payload)`)**, so `attendance` and `orders` publish presence directly, with no job hop and no import of chat. | Business modules cannot import chat sideways without a declared edge. A job per punch is a needless delay. |
| A10 | **The stream:** <ul><li>authenticates through the existing `identity` dependency, then holds no transaction</li><li>re-checks with a new `identify(request, touch=False)`, timed from `expires_at` and the idle limit rather than on a fixed 60 s loop</li><li>closes on a `NOTIFY 'chat_access'` sent when a session is revoked or permissions change</li><li>is left out of `FastAPIInstrumentor`</li><li>closes cleanly on shutdown with a jittered `retry:`</li><li>the listener uses its own direct DSN `TITLECRM_LISTEN_DATABASE_URL`</li></ul> | <ul><li>`EventSource` cannot send `x-poll`, and `identify` touches the session without it (`auth/dependencies.py:73`), so a timed re-check would keep idle sessions alive forever.</li><li>`identify` returns no capabilities, so re-calling it cannot see a withdrawn `chat.use`.</li><li>LISTEN breaks under PgBouncer transaction pooling (planned, `TASKS.md:91`).</li></ul> |
| A11 | **The badge comes from `GET /api/chat/unread`, kept current by sync. It is not folded into `/api/badges`.** | `/api/badges` needs `badges.view`, which staff, the main users of direct messages, likely lack. |
| A12 | **Privacy export and erasure run as chat system jobs. Chat tables are left out of the company export** (`tenants/rules.py` `SKIPPED_TABLES`), as the owner decided (80). | The admin handling a request is not a member of most conversations, so under RLS an export would come back incomplete. The owner said nobody reads conversations they are not in. |
| A13 | **Dock the panel only at 1536 px or wider. Below that it floats without a modal (no overlay; the page stays usable). On phones it uses the routes `/chat` and `/chat/$id`, so Back works.** | At 1280 px, sidebar plus panel leaves about 590 px for the page. The 34 viewport breakpoints of 1000 px or more under `features/` would scroll sideways, which the product rules forbid. `Sheet` is modal. |

## Global Constraints

- **No comments in code**, in any folder. Only the directives `web/CLAUDE.md` lists are allowed.
- **Commits:** one short imperative line with no AI tag. Commit only when the owner asks. `git pull` before any push.
- **Tests:** no new tests while building (owner rule). Task 16 is the one full pass. Each task leaves the existing gate green.
- **Backend gate:** `uv run ruff format --check . && uv run ruff check . && uv run pyrefly check && uv run lint-imports && uv run pytest`.
- **Front-end gate,** run from `web/`:
  - `npm run typecheck`, `npm run lint`, `npm run knip`, `npm run test`, `npm run build`, `npm run budget`, `npm run look:guard`
  - Update `scripts/journeys.mjs` in the same commit as any change to the shell's navigation.
- **Owner answers (23 Nov):**
  - Anyone may message anyone in the company.
  - Only holders of `chat.groups.create` make groups.
  - Nobody reads a conversation they are not in, admins and support included.
  - No time limit on messages (`retention_days` NULL).
- **Limits:**
  - Body: 1–4,000 characters.
  - Group name: 1–60 characters; groups: at most 200 people.
  - Edit window: 15 minutes.
  - Reactions: 👍 ✅ 👀 🙏.
  - 20 messages a minute per account.
  - Page size: 50.
  - Catch-up: at most 3 pages before resetting to the latest page.
- **Stream timings:**
  - `ping` every 25 s; client watchdog at 60 s.
  - Fold events within 500 ms.
  - Polling fallback: 15 s while the panel is open, 60 s while it is closed, used only when the stream fails twice.
- **Refusal codes:** `chat.not_member`, `chat.read_only`, `chat.edit_window`, `chat.too_long`, `chat.group_full`, `chat.order_hidden`, `chat.no_group_permission`, `chat.too_fast`, `chat.duplicate_mismatch`.
  - `chat.duplicate_mismatch` refuses a reused `client_id` with a different body or conversation.
- **Disabled New group copy:** "You need permission to make groups. Ask <lead name> to make one for you."
- **Bundle:** initial JS stays under 260 KB (it is at 245.8 KB).
  - First load: the chat button and the tiny `chatBadge` store only.
  - Lazy chunk 1: `ChatSync` (queries, stream, toasts).
  - Lazy chunk 2: the panel and `/chat`.
- **Files:** `.tsx` 400 lines or fewer, `.ts` 300 or fewer.
- **Migration:** `0081`; `SCHEMA_REVISION = "0081"`.
- **Queueing locks** include the tenant: `chat.sync_rooms:<tenant>:<department or all>`.

## Branches

- **Front end:** `chat-web`, from `ui-redesign` (or from `main` once it has merged).
- **Backend:** `chat-backend`, from `main`.
- **Tasks 12 and later:** need both branches merged first.

## Review Focus

Each line gets its test in Task 16.

1. **Support sessions and company exports read no chat.**
   - Under impersonation, `GET …/messages` refuses, and a direct `SELECT` returns no rows.
   - The admin's company export contains no chat rows.
2. **Removed member.** After someone leaves or is removed, sync and messages return nothing for that conversation, even when the client sends an old cursor.
3. **Retry and races.**
   - The same `client_id` twice, including under `asyncio.gather`, gives one message, one `seq` and one wake-up.
   - Concurrent direct-message opens for one pair give one conversation.
   - Concurrent sends to one conversation get consecutive `seq` values with no gaps.
4. **Hidden order.**
   - No card is shown.
   - `#` suggestions leave the order out.
   - Save to notes refuses with `chat.order_hidden`.
5. **Off-boarding.**
   - The person's messages remain.
   - They are in no conversation.
   - Posting to their direct message refuses with `chat.read_only`.
   - A nightly reconciliation repairs any room that drifted.

---

## Phase C1: front end on seed data

### Task 1: Chat source interface, seed and badge store

**Files:**
- Create: `web/src/domain/chat/chat.ts` (pure rules)
- Create: `web/src/domain/chat/source.ts`
- Create: `web/src/domain/chat/chatSeed.ts`
- Create: `web/src/domain/chat/chatBadge.ts`
- Create: `web/src/domain/chat/chatPanel.ts`
- Create: `web/src/data/chat.ts`
- Modify: `web/eslint.config.js` (`SEED_OWNED` entry for `@/data/chat`)
- Modify: `web/CLAUDE.md` (an invariant 6 row for chat)

**Interfaces:**
- **Types** (`chat.ts`):
  - `Conversation { id; kind; title; lastSeq; members; whoAdds }`
  - `Message { id; seq; conversationId; authorId; body; mentions; orderIds; replyToId?; clientId; editedAt?; removedAt?; createdAt; reactions }`
  - `Presence`
- **Rules** (`chat.ts`):
  - `mayPost`, `mayEdit` (15 minutes), `parseMentions`, `parseOrders`
  - `unread(conv, member) = lastSeq − lastReadSeq`
  - `badge(convs)`, counting direct messages plus mentions
  - `presenceSentence(p, zone)`, with the five sentences in spec §7
  - `chatRefusal(code)`
- **Source interface** (`source.ts`): `interface ChatSource { conversations(); messages(id, page); send(id, body, clientId, replyTo?); edit; remove; react; markRead(id, seq); mute; pin; hide; createGroup; addMembers; removeMember; leave; openDirect(accountId) }`, plus `useChatSource(): ChatSource`.
  - The seed implements it now; Task 11 adds the server implementation behind the same hook, as `useOrdersList`/`seedList` do.
  - Names resolve through `whoName()` on the seed and `accountName()` on the server.
  - Order suggestions come from `ordersFor()` on the seed and `useOrdersList` (`q` of at least 2 characters) on the server.
- **Badge** (`chatBadge.ts`): `chatBadge(): { direct; mentions }`, a tiny store that `ChatSync` writes and the first-load button reads.
- **Panel store** (`chatPanel.ts`):
  - `useChatPanel(): { open; conversationId }`
  - `openChat(id?)`, `closeChat()`, `toggleChat()`
  - Each person's last state is saved in `localStorage` with try/catch.

- [ ] **Step 1:** Write `chat.ts` and `source.ts`.
- [ ] **Step 2:** Write `data/chat.ts`, importing only `./types`. Store times as **offsets**, resolved when read. Converting on load would change the seed's fingerprint and wipe `persistedStore` (`shared/lib/persisted.ts` `keepIn`). Use the mockup's roster and orders.
- [ ] **Step 3:** Write `chatSeed.ts`, which implements `ChatSource`, then `chatBadge.ts` and `chatPanel.ts`. Add the eslint and invariant rows.
- [ ] **Step 4:** Run the front-end gate. Expected: green and the budget unchanged. `knip` is satisfied because every export has a caller by the end of Task 2; if a step leaves an export unused, land Tasks 1 and 2 in one commit.
- [ ] **Step 5:** Commit: `Add the chat domain and seed conversations`

### Task 2: Shell: button, floating and docked panel, routes, shortcuts

**Files:**
- Modify: `web/src/app/TopBar.tsx`
- Modify: `web/src/app/AppShell.tsx`
- Modify: `web/src/app/router.tsx`
- Modify: `web/src/domain/auth/menu.ts` (a Chat entry in `TEAM_BAR`/`OWN_BAR` that `barFor()` keeps although `menuFor()` has no chat item)
- Modify: `web/src/shared/lib/shortcuts.ts` (`c` in `SHORTCUTS` and `SingleKey`; the chat panel added to `BLOCKING`)
- Modify: `web/src/app/ShortcutHelp.tsx`
- Modify: `web/scripts/journeys.mjs`
- Create: `web/src/features/chat/ChatPanel.tsx`
- Create: `web/src/features/chat/ChatPage.tsx`
- Create: `web/src/features/chat/index.ts`
- Create: `web/src/app/ChatSync.tsx` (lazy; mounted beside `ServerSync`)

**Interfaces:**
- `<ChatPanel mode="docked" | "floating" />`
- Routes: `/chat` (three columns on desktop, the list on phones) and `/chat/$id` (the thread on phones).

- [ ] **Step 1: Top bar.** A chat button left of the bell.
  - Label: "Chat, N unread".
  - The count comes from `chatBadge()`.
  - Clicking calls `toggleChat()`.
- [ ] **Step 2: Panel layout** (`AppShell`):
  - At 1536 px or wider, **and** when the main column stays at least 880 px: a docked 400 px column with an 8 px gap and `--radius-sheet`.
  - Otherwise, down to 821 px: a floating panel with `--shadow-modal`, **no overlay and no focus trap**.
  - At 820 px and below: navigate to `/chat`.
  - The panel is `<aside role="complementary" aria-label="Chat">`.
  - Esc closes the mention list first, then the panel, and returns focus to the button.
  - Skip `AppShell`'s move of focus to `<main>` (`AppShell.tsx:144-149`) when the navigation started inside the panel.
- [ ] **Step 3: Shortcuts.** Add `c` and block single keys inside the panel, so `f` in a conversation never finishes the stage behind it.
- [ ] **Step 4: Lazy chunks.** `ChatSync` is chunk 1; the panel and page are chunk 2. On the seed path, `ChatSync` writes `chatBadge` from the seed, so `data/chat.ts` stays out of the first load.
- [ ] **Step 5:** Run the gate, including `budget` and `journeys`. Check the bottom bar at 320 px.
- [ ] **Step 6:** Commit: `Add the chat button, panel and chat routes`

### Task 3: List, thread, message, composer

**Files:**
- Create: `web/src/features/chat/ConversationList.tsx`
- Create: `web/src/features/chat/Thread.tsx`
- Create: `web/src/features/chat/Message.tsx`
- Create: `web/src/features/chat/Composer.tsx`
- Create: `web/src/features/chat/OrderCard.tsx`
- Create: `web/src/shared/ui/MentionInput.tsx` (a textarea with `role="combobox"` and `aria-activedescendant`, using `filterOpts`/`step` from `shared/lib/listbox.ts`)

- [ ] **Step 1: List.**
  - Rows are `--surface2` cards with the blue unread dot.
  - Sections: Pinned, Direct, Rooms and groups, Announcements.
  - Rooms and groups turn bold and add nothing to the badge.
  - A search field filters by name.
- [ ] **Step 2: Thread.**
  - A list with `aria-busy` while paging.
  - Day separators; messages grouped per author within 5 minutes.
  - Read state: "Sent" or "Seen 9:14 PM IST" for direct messages. "Seen by N of M" in rooms is fetched when opened.
  - One hidden `role="status"` region announces "Name: first line" for others' new messages, folded together and respecting mute. Older pages, edits and reactions are never announced.
- [ ] **Step 3: Message.**
  - Bold and bullets. Links show as text plus a copy button.
  - Mentions; order chips, with a card for the first visible order.
  - Reply quote, the four reactions, "edited", "Message removed".
  - A ⋯ `RowActions` button gives keyboard access to Edit, Remove, Reply and Save to notes; there are no hover-only menus.
- [ ] **Step 4: Composer.**
  - Built on `MentionInput`; `@` and `@here`; `#` and `ORD-` for orders.
  - Enter sends, except while `isComposing` or on a coarse pointer, where a Send button is the only way to send.
  - A counter appears from 3,800 characters.
  - The away line from spec §7.
  - A read-only bar in Announcements for people without `chat.announce`.
  - Phones: `interactive-widget=resizes-content` plus `dvh`.
- [ ] **Step 5:** Run the gate.
- [ ] **Step 6:** Commit: `Show conversations, threads and the composer`

### Task 4: Dialogs, details, toasts

**Files:**
- Create: `web/src/features/chat/NewMessageDialog.tsx`
- Create: `web/src/features/chat/NewGroupDialog.tsx`
- Create: `web/src/features/chat/Details.tsx`
- Modify: `web/src/app/ChatSync.tsx` (toasts)

- [ ] **Step 1: New message** (anyone with an account) and **New group**, disabled with the Global Constraints copy when the person lacks the permission. Group rules: name 1–60 characters, at most 200 people, and a "who can add people" choice.
- [ ] **Step 2: Details:**
  - members with presence;
  - add and remove;
  - rename;
  - leave;
  - mute (an hour, until tomorrow, until turned back on);
  - pin and hide.
- [ ] **Step 3: Toasts.** Use `toast()` with a `ToastSpec` from `useUi()`.
  - Only in the visible leader tab, only while the panel is closed, only for direct messages and mentions.
  - Fold toasts within 10 s; never for muted conversations.
- [ ] **Step 4:** Run the gate.
- [ ] **Step 5:** Commit: `Add new message, groups, details and chat toasts`

---

## Phase C2: backend

### Task 5: `core/live.py`, the publisher and listener hub

**Files:**
- Create: `backend/src/titlecrm/core/live.py`
- Modify: `backend/src/titlecrm/core/config.py` (`listen_database_url`, defaulting to `database_url`)
- Modify: `backend/src/titlecrm/main.py` (lifespan starts and stops the hub; graceful shutdown)

**Interfaces:**
- `async def publish(ctx: RequestContext, channel: Literal["chat", "chat_access"], payload: dict[str, str]) -> None`
  - Runs `SELECT pg_notify(:channel, :json)`.
  - Payloads are ids only and must stay under 1 KB; anything bigger is refused.
  - The notify is delivered at commit; a rollback sends nothing.
- `class Hub`:
  - `start(dsn)` and `stop()`;
  - `subscribe(tenant, account) -> Subscription` (an async iterator of `Wake`);
  - `Wake(kind, conversation_id | None, author_id | None)`.
  - The hub holds one autocommit psycopg connection on `listen_database_url`.
  - Each subscriber gets a bounded queue of 100; when one overflows, the subscriber gets a single `resync` and its queue is cleared.
  - Reconnect backoff is 1, 2, 5, then 10 s, with `resync` to all.
  - The hub logs `pg_notification_queue_usage()` once a minute and warns above 0.5.
- The hub keeps an account → conversation-ids map per subscriber. A `member` wake for that account reloads the map.

- [ ] **Step 1:** Write `live.py` and the config setting.
- [ ] **Step 2:** Add the hub to the lifespan. On shutdown, close every subscription with `retry:` 1–5 s (jittered) before the engine is disposed.
- [ ] **Step 3:** Run the gate.
- [ ] **Step 4:** Commit: `Add the live publisher and listener hub`

### Task 6: Migration 0081: tables, policy, permissions

**Files:**
- Create: `backend/migrations/versions/0081_team_chat.py`
- Create: `backend/src/titlecrm/modules/chat/models.py`
- Modify: `backend/src/titlecrm/core/catalogue.py` (the `chat` area, four rows in `ROWS`, `LEGACY`, `ADDED`, template defaults)
- Modify: `backend/src/titlecrm/core/context.py` (`BLOCKED_IN_SUPPORT` gains the four chat capabilities)
- Modify: `backend/src/titlecrm/core/database.py` (`SCHEMA_REVISION`)
- Modify: `backend/tests/architecture/test_catalog.py` (allow the named restrictive `chat_membership` policy on chat tables; add the two definers to `DEFINERS`)
- Modify: `backend/tests/architecture/dependencies.py` (`GROUPS["chat"] = "business"`)
- Modify: `backend/src/titlecrm/modules/tenants/rules.py` (chat tables in `SKIPPED_TABLES`)

**Tables** (every one carries `tenant_id` and has `tenant_isolation`; audit only where marked):

| Table | Columns | Audit |
|---|---|---|
| `chat_conversations` | `kind` (direct, room, group, announce, order), `title`, `department_id`, `order_id`, `direct_a`, `direct_b` (uuid, `CHECK direct_a < direct_b`, account FKs), `who_adds`, `created_by`, `retired_at` | yes |
| `chat_counters` | `conversation_id` PK, `last_seq bigint`, `last_message_at` | no |
| `chat_members` | `conversation_id`, `account_id`, `role` (owner, member), `joined_at`, `left_at` | yes |
| `chat_member_state` | `conversation_id`, `account_id`, `last_read_seq`, `muted_until`, `pinned`, `hidden` | no |
| `chat_messages` | `id` (uuid7), `conversation_id`, `seq`, `author_id`, `body`, `reply_to_seq`, `client_id`, `edited_at`, `removed_at`, `removed_by` | no |
| `chat_mentions` | `conversation_id`, `seq`, `account_id` | no |
| `chat_message_orders` | `conversation_id`, `seq`, `order_id` | no |
| `chat_message_revisions` | `conversation_id`, `message_id`, `body`, `changed_at`, `changed_by` | no |
| `chat_reactions` | `conversation_id`, `message_id`, `account_id`, `emoji` | no |
| `chat_settings` | `retention_days` (NULL means keep), `mentions_break_mute` (default true) | yes |

Unique keys and indexes:
- unique `(tenant_id, direct_a, direct_b)` where direct;
- `(tenant_id, department_id)` where room;
- `(tenant_id)` where announce;
- `(tenant_id, order_id)` where order;
- `(tenant_id, conversation_id, seq)` on messages;
- `(tenant_id, author_id, client_id)` on messages;
- `(tenant_id, message_id, account_id, emoji)` on reactions;
- `(tenant_id, conversation_id, account_id)` on members and state.

Further indexes: `chat_members (tenant_id, account_id) WHERE left_at IS NULL`, `chat_mentions (tenant_id, account_id, conversation_id, seq)`, `chat_messages (tenant_id, author_id, created_at)` for the flood count.

Body checks: `char_length(body) BETWEEN 1 AND 4000`, the group title 1–60, and the emoji set.

**Membership policy:**
- **Definer 1:** `chat_my_conversations() RETURNS uuid[]`, written in `LANGUAGE sql STABLE SECURITY DEFINER`. Add `create_sql_definer()` to `migrations/helpers.py` beside the plpgsql `create_definer`. It returns the conversation ids where `account_id = app.user_id` and `left_at IS NULL`, plus the tenant's announce conversation. It returns an empty array when `app.impersonator` is set.
- **Definer 2:** `chat_system() RETURNS boolean`, true only when `current_setting('app.chat_system', true) = 'on'`.
- **The policy:** `CREATE POLICY chat_membership ON <table> AS RESTRICTIVE FOR ALL USING (chat_system() OR conversation_id = ANY ((SELECT chat_my_conversations()))) WITH CHECK (<the same>)`. It goes on:
  - `chat_messages`, `chat_mentions`, `chat_message_orders`, `chat_message_revisions`, `chat_reactions`
  - `chat_counters`
  - `chat_member_state`: also passes on `account_id = app.user_id`, and only when the impersonator is empty.
  - `chat_members`
  - `chat_conversations`: on `id` instead of `conversation_id`.
- **Insert branches:**
  - `chat_conversations` also passes `WITH CHECK` when `created_by = app.user_id` and there is no impersonator.
  - `chat_members` passes `WITH CHECK` when the inserting user is a member, or when `chat_system()`. The service adds the creator's member row first, inside the same command.
- No `FORCE`.

- [ ] **Step 1: Tables, keys and grants.** Use `company_keys`, `stamps`, `enable_tenant_rls` and `grant_app`. Call `audit()` only on the audited tables.
- [ ] **Step 2: Policy.** Write the definers, the policy and `create_sql_definer`.
- [ ] **Step 3: Seed rows.** Set `app.chat_system` for the seed statements. Create:
  - one Announcements conversation per tenant, with its counter;
  - one room per non-retired department, with members as in spec §4.

  "Lead" means accounts holding the `lead` role whose department membership includes that department.
- [ ] **Step 4: Permissions.** Copy `0059_email_intake.py` `permissions()`:
  - `chat.use` to every template;
  - `chat.groups.create` to admin, ops, lead and hr;
  - `chat.announce` to admin, ops and hr;
  - `chat.moderate` to admin.

  Existing roles get the same grants. The downgrade reverses everything.
- [ ] **Step 5: Migrate.** Run `uv run alembic upgrade head && uv run alembic downgrade -1 && uv run alembic upgrade head`, then the gate. Expected: green, including `test_catalog.py`.
- [ ] **Step 6:** Commit: `Add the chat tables, membership policy and permissions`

### Task 7: Rules

**Files:**
- Create: `backend/src/titlecrm/modules/chat/rules.py`

**Interfaces:**
- Constants: `BODY_MAX = 4000`, `TITLE_MAX = 60`, `GROUP_MAX = 200`, `EDIT_WINDOW = timedelta(minutes=15)`, `RATE = 20` per minute, `REACTIONS`, `PAGE = 50`, `CATCH_UP_PAGES = 3`.
- Functions:
  - `may_post(Post) -> Refusal | None`
  - `may_edit(Edit, now) -> Refusal | None`
  - `may_remove(...) -> Refusal | None`
  - `pair(a, b) -> tuple[UUID, UUID]`, sorted
  - `mentions(body, members, names) -> tuple[UUID, ...]`
  - `order_numbers(body) -> tuple[str, ...]`
  - `too_fast(count_last_minute) -> bool`
  - `presence(PresenceFacts, zone) -> PresenceView`
  - `same_retry(existing, incoming) -> bool`, for `chat.duplicate_mismatch`

- [ ] **Step 1:** Write `rules.py`, importing only the standard library, `core.refusal` and `core.dates`.
- [ ] **Step 2:** Run `uv run lint-imports && uv run pyrefly check`.
- [ ] **Step 3:** Commit: `Add the chat rules`

### Task 8: Service, queries, sync and router

**Files:**
- Create: `backend/src/titlecrm/modules/chat/schemas.py`
- Create: `backend/src/titlecrm/modules/chat/queries.py`
- Create: `backend/src/titlecrm/modules/chat/service.py`
- Create: `backend/src/titlecrm/modules/chat/router.py`
- Create: `backend/src/titlecrm/modules/chat/__init__.py`
- Modify: `backend/src/titlecrm/main.py`
- Modify: `backend/tests/architecture/dependencies.py` (`USES["chat"] = {"attendance", "leave", "orders"}`)
- Modify: `backend/src/titlecrm/modules/orders/__init__.py`, `orders/desk.py` and `orders/queries.py`, to export:
  - `working_now(ctx, account_ids) -> dict[UUID, WorkMark]`
  - `order_cards(ctx, ids) -> dict[UUID, OrderCard]`
  - `note_from_chat(ctx, order_id, body, author_id, at) -> None`
  - `stage_holders(ctx, order_id) -> list[UUID]`
- Modify: `backend/ARCHITECTURE.md` (§1 picture, §3 module list, declaration table and cross-module flows, §5 the chat policy as the second named exception, §15 the listener DSN, HTTP/2 and the proxy idle timeout of 60 s or more)

**Endpoints** (reads are GET with `Query`; writes are POST with `Command`):
- `GET /api/chat/sync?since=<cursor>&open=<conversation ids>` returns `SyncOut { cursor; conversations: [ConversationOut]; messages: {conversation_id: [MessageOut]}; reset: bool }`.
  - The cursor is opaque: base64 of `{conversation_id: seq}` for conversations that changed, plus a membership version.
  - `reset` is true when more than `CATCH_UP_PAGES × PAGE` messages are missing for an open conversation.
- `GET /api/chat/conversations` and `GET /api/chat/conversations/{id}`.
- `GET /api/chat/conversations/{id}/messages?before_seq=&limit=50`.
- `GET /api/chat/conversations/{id}/seen?seq=`, which returns who has seen it.
- `GET /api/chat/unread`, which returns `{direct, mentions}`.
- `GET /api/chat/presence?ids=`.
- Writes:
  - `POST /api/chat/directs/open` (`{account_id}`)
  - `POST /api/chat/groups/add`
  - `POST /api/chat/conversations/{id}/change`
  - `POST /api/chat/conversations/{id}/members/add`
  - `POST /api/chat/conversations/{id}/members/{account_id}/remove`
  - `POST /api/chat/conversations/{id}/leave`
  - `POST /api/chat/conversations/{id}/read` (`{seq}`)
  - `POST /api/chat/conversations/{id}/mute`
  - `POST /api/chat/conversations/{id}/pin`
  - `POST /api/chat/conversations/{id}/hide`
  - `POST /api/chat/conversations/{id}/messages/add` (`{body, client_id, reply_to_seq?}`)
  - `POST /api/chat/messages/{id}/change`
  - `POST /api/chat/messages/{id}/remove`
  - `POST /api/chat/messages/{id}/reactions/add`
  - `POST /api/chat/messages/{id}/reactions/remove`
  - `POST /api/chat/messages/{id}/save-to-note`

- [ ] **Step 1:** Write `schemas.py` (`Text` for bodies, `Instant` for times).
- [ ] **Step 2: Sending.** Each step depends on the one before it:
  - Check the flood count; refuse with `chat.too_fast`.
  - Look up an existing message for `(author, client_id)`. If one exists, return it, or refuse with `chat.duplicate_mismatch` when its body or conversation differs.
  - `UPDATE chat_counters SET last_seq = last_seq + 1, last_message_at = now RETURNING last_seq`. This takes the conversation's row lock.
  - Insert the message, its mentions and its order rows.
  - Set the sender's `last_read_seq`.
  - `live.publish(ctx, "chat", {t, c, k: "message", a: author})`.

  Concurrent sends to one conversation wait on the counter row, so `seq` stays gap-free and ordered.
- [ ] **Step 3: Direct messages.** `directs/open` inserts with `ON CONFLICT (tenant_id, direct_a, direct_b) DO NOTHING`, then selects. It adds both member rows and both state rows. Posting to someone who left the company refuses with `chat.read_only`.
- [ ] **Step 4: Groups.** Require `chat.groups.create`, else `chat.no_group_permission`. Check `group_full`. The creator's member row goes in first, then the rest, then `live.publish(..., k: "member")` for each person added or removed.
- [ ] **Step 5: Reads.** `read` raises `last_read_seq` (never lowers it) and publishes `k: "read"` **only for direct messages**. `seen` computes "N of M" when asked.
- [ ] **Step 6: Unread and sync queries.** Unread is `last_seq − last_read_seq` per member; mentions are counted from `chat_mentions` above `last_read_seq`. Each concern is one query, with no N+1. Order cards are filtered through `orders.visible_order_ids`. Presence hides the order number unless the viewer can see the order.
- [ ] **Step 7: Router.** Write `router.py` and register it. Run `uv run python scripts/contract.py`. Expected: additions only.
- [ ] **Step 8:** Run the gate.
- [ ] **Step 9:** Commit: `Add the chat API with sync`

### Task 9: The stream endpoint

**Files:**
- Create: `backend/src/titlecrm/modules/chat/stream.py`
- Modify: `backend/src/titlecrm/modules/auth/dependencies.py` (`identify(request, *, touch: bool = True)`)
- Modify: `backend/src/titlecrm/modules/auth/service.py` and `permissions/service.py`, to call `live.publish(ctx, "chat_access", {t, a})` on session revocation, sign-out and role or grant changes
- Modify: `backend/src/titlecrm/main.py`, so `FastAPIInstrumentor` leaves out `/api/chat/stream`

**Interfaces:**
- `GET /api/chat/stream` returns `text/event-stream`.
  - Events: `wake` (`{c, k, a}`), `resync`, `ping`.
  - `id:` is a counter per stream. `Last-Event-ID` is ignored; the client resumes with its sync cursor.

- [ ] **Step 1: Open.** Depend on `identity` (one short read-only transaction). Require `chat.use`, refusing when the session is a support session. Subscribe to the hub.
- [ ] **Step 2: Loop.**
  - `ping` every 25 s.
  - Close at the earlier of the session's `expires_at` and its idle deadline. Re-check with `identify(request, touch=False)` only at that moment.
  - Close at once on a `chat_access` wake for this account, then let the client reconnect. Its next `identity` call settles access.
- [ ] **Step 3:** Run the gate. Then the manual check: run `curl -N` on the stream with a session cookie and post from a second session. Expected: a `wake` within 2 s, with ids only.
- [ ] **Step 4:** Commit: `Stream chat wake-ups over server-sent events`

### Task 10: Rooms, off-boarding, privacy and reconciliation

**Files:**
- Create: `backend/src/titlecrm/modules/chat/jobs.py`
- Create: `backend/src/titlecrm/modules/chat/privacy.py`
- Modify: `backend/src/titlecrm/modules/staff/service.py`, to queue `chat.sync_rooms` on department create, rename, retire, QC pairing, membership change and deactivation, and `chat.leave_company` on off-boarding
- Modify: `backend/src/titlecrm/modules/auth/service.py`, to queue `chat.sync_rooms` on account activation (invites, M7)
- Modify: `backend/src/titlecrm/modules/privacy/loading.py` and `tests/architecture/dependencies.py` (`USES["privacy"]` gains `"chat"`)

**Interfaces** (every job sets `app.chat_system = 'on'` for its transaction, and nothing else in the codebase sets it):
- `chat.sync_rooms(department_id: UUID | None)`. It is idempotent:
  - room membership becomes the department's members, plus its leads, plus the members of its QC department;
  - it sets `left_at`;
  - it renames or retires the room;
  - it adds new accounts to Announcements.

  The queueing lock includes the tenant.
- `chat.leave_company(account_id)`: sets `left_at` on every membership. Messages stay.
- `chat.export_person(request_id, account_id)` and `chat.erase_person(request_id, account_id)`: privacy calls these as jobs, and the results attach to the request. Erasure blanks `body` to "Message removed" and also deletes the revisions.
- A nightly schedule runs `chat.sync_rooms(None)` per tenant.

- [ ] **Step 1:** Write the jobs and the schedule row (the `install_*_defaults` pattern from `0031_notifications.py`, added in `0081`).
- [ ] **Step 2:** Queue the jobs from `staff` and `auth`, by name.
- [ ] **Step 3:** Wire privacy.
- [ ] **Step 4:** Run the gate.
- [ ] **Step 5:** Commit: `Keep chat rooms in step and include chat in data requests`

---

## Phase C2 front end: the server path

### Task 11: Server source, sync and the shared stream

**Files:**
- Create: `web/src/domain/chat/chat.api.ts`
- Create: `web/src/domain/chat/chat.map.ts`
- Create: `web/src/domain/chat/chatServer.ts` (the `ChatSource` server implementation)
- Create: `web/src/domain/chat/chatStream.ts`
- Modify: `web/src/domain/chat/source.ts`
- Modify: `web/src/app/ChatSync.tsx`

**Interfaces:**
- Cache keys:
  - `['chat', acct, tenant, 'convs']`
  - `['chat', acct, tenant, 'msgs', id]`, an infinite query whose pages run newest to oldest.
- `chatStream`:
  - Leader election: `navigator.locks.request('titlecrm.chat.leader')`.
  - Other tabs receive through `BroadcastChannel('titlecrm.chat')`. `shared/lib/crossTab.ts` is the precedent.

- [ ] **Step 1:** Write `chat.api.ts` (zod/mini, against the contract) and `chat.map.ts`.
- [ ] **Step 2: Server source.** Implement `chatServer.ts`.
  - Sends are optimistic. A pending row, keyed by `client_id`, sits in the messages cache; the server row replaces it, matched by `client_id`. On failure the row shows Retry, and retrying reuses the same `client_id`. This makes chat sends the one documented exception to "`http` never retries a write".
  - Sends use their own write queue, separate from mark-read, so a slow read never blocks the composer.
- [ ] **Step 3: Stream and sync.** Write `chatStream.ts`.
  - The leader opens `EventSource('/api/chat/stream', { withCredentials: true })`.
  - Wake-ups are folded for 500 ms, then one `sync(since, open)` call runs; conversations not open add 0–2 s of jitter.
  - A wake-up whose `a` is your own account skips the refetch when the optimistic row already holds it.
  - Sync results merge into the cache and dedupe by `id` and `client_id`. `reset` replaces the thread with its latest page.
  - A 60 s watchdog fed by `ping` reconnects, and so do `online` and `visibilitychange`.
  - On `CLOSED`, send one probe through `http`, so a 401 or an idle lock reaches `onUnauthorized` (`SessionProvider.tsx:207`).
  - Stop while `authState !== 'authenticated'`, and restart after unlock.
  - After two failed connects, poll `sync` every 15 s while the panel is open and every 60 s while it is closed.
- [ ] **Step 4: Badge.** `ChatSync` reads `/api/chat/unread` once, then keeps `chatBadge` current from sync results.
- [ ] **Step 5:** Run the gate. Then a manual check with two browsers and three tabs on the 5174 front end and the 8001 API. Expected:
  - one stream per browser, delivery in under 2 s;
  - a removed member loses the group;
  - a network blip catches up with no full refetch.
- [ ] **Step 6:** Commit: `Run chat on the server with one shared stream`

---

## Phase C3: presence and notifications

### Task 12: Presence and browser notifications

**Files:**
- Modify: `backend/src/titlecrm/modules/attendance/service.py` (punch in, out and break call `live.publish(ctx, "chat", {t, k: "presence", a})`)
- Modify: `backend/src/titlecrm/modules/orders/service.py` (work start and stop: the same call)
- Modify: `backend/src/titlecrm/modules/chat/queries.py`
- Modify: `web/src/features/chat/*`
- Create: `web/src/features/chat/browserNotice.ts`

- [ ] **Step 1: Server.** The hub forwards a `presence` wake only to subscribers who share a conversation with that account, using the hub's membership map.
- [ ] **Step 2: Dots.** Draw the five states of spec §7. The two hollow states are told apart by their sentence.
- [ ] **Step 3: Browser notification.** Opt-in, from the leader tab only, only while the tab is hidden, only for direct messages and mentions, with `tag` set to the message id.
- [ ] **Step 4:** Run both gates.
- [ ] **Step 5:** Commit: `Show presence from attendance and the work desk`

## Phase C4: order threads

### Task 13: Order threads, Discuss, Save to notes

**Files:**
- Modify: `backend/src/titlecrm/modules/chat/service.py` and `router.py` (`POST /api/chat/orders/{order_id}/thread`)
- Modify: `backend/src/titlecrm/modules/chat/jobs.py` (`chat.sync_order_thread(order_id)`, queued by `orders` when the stage holder changes)
- Modify: the order page in `web/src/features/orders/`, to add Discuss through `openChat` (invariant 7) and the Activity line "N messages in the thread"

- [ ] **Step 1: Backend.**
  - The thread is created on first post. Its members are the stage holders and their leads.
  - Posting needs `orders.work` reaching the order, else `chat.order_hidden`.
  - Anyone who posts becomes a member.
  - Save to notes calls `orders.note_from_chat`.
- [ ] **Step 2: Front end.** A thread header with a live order card, and Save to notes in `RowActions`, shown only to people with `orders.work`.
- [ ] **Step 3:** Run both gates.
- [ ] **Step 4:** Commit: `Add order threads, Discuss and Save to notes`

## Finish

### Task 14: Owner decisions raised by the review

Answered by the owner, 23 Nov (`docs/open-decisions.md` 80 and 81): the company export leaves chat out (`SKIPPED_TABLES`, Task 6), and someone added to a group sees its earlier messages (membership grants the whole history; nothing extra to build). Task 15 moves both answers to `backend/decisions/team-chat.md`.

### Task 15: Docs

- [ ] **Step 1:** Update the spec to match this plan:
  - §3: the dock widths;
  - §6: read state;
  - §8: the badge source;
  - §10: support, export and privacy;
  - §11: the data model, sync and the stream.
- [ ] **Step 2:** Update `docs/STATUS.md`.
- [ ] **Step 3:** Move the answers to 76–79 into `backend/decisions/team-chat.md` and delete them from `docs/open-decisions.md`.
- [ ] **Step 4:** Update `backend/TASKS.md` and the `web/CLAUDE.md` §7 map.
- [ ] **Step 5:** Commit: `Record team chat as built`

### Task 16: The full test pass

**Files:**
- Create: `backend/tests/chat/test_rules.py`
- Create: `backend/tests/chat/test_policy.py`
- Create: `backend/tests/chat/test_chat.py`
- Create: `backend/tests/chat/test_sync.py`
- Create: `backend/tests/chat/test_stream.py`
- Create: `web/src/domain/chat/chat.test.ts`
- Create: `web/src/domain/chat/chatStream.test.ts`
- Modify: the journeys suite

- [ ] **Step 1: `test_policy.py`.**
  - A non-member reads zero rows by id.
  - An admin who is not a member reads zero.
  - An impersonated session reads zero.
  - `tenants.run_export` contains no chat rows.
  - Removal hides history (Review Focus 1, 2).
  - A grep test asserts that `app.chat_system` is set only in `modules/chat/jobs.py`.
- [ ] **Step 2: `test_chat.py`.**
  - `client_id` replay, sequential and under `gather`.
  - `duplicate_mismatch`.
  - Concurrent direct-message opens.
  - Gap-free `seq` under concurrent sends.
  - Group permission, group full, read-only Announcements.
  - `too_fast` on the 21st message in a minute.
  - Hidden orders.
  - Off-boarding (Review Focus 3–5).
- [ ] **Step 2b: `test_rules.py`.** Every refusal code, the edit window at exactly 15 minutes against just past it, mention and order parsing, `pair()` ordering, and the five presence sentences.
- [ ] **Step 3: `test_sync.py`.**
  - An old cursor after removal returns nothing for that conversation.
  - More than 3 pages behind sets `reset`.
  - Unread equals `last_seq − last_read_seq`.
  - Mentions above the read pointer.
- [ ] **Step 4: `test_stream.py`.**
  - A committed send wakes members only.
  - A rollback wakes no one.
  - A `chat_access` wake closes the stream.
  - Re-checks do not touch the session.
- [ ] **Step 5: Web.**
  - The rules.
  - Stream folding and the watchdog, with fake timers.
  - Leader handover between two `BroadcastChannel` mocks.
  - A journey: open the panel, send, mention, and be refused a group.
- [ ] **Step 6:** Run both gates in full.
- [ ] **Step 7:** Commit: `Test team chat`
