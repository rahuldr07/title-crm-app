# 50 — App shell, sign-in, Configure and platform

Scope: the global shell (`web/src/app/*`), every auth screen (`/signin`, `/invite`,
`/reset-password`, `/recover`, `/forgot-password`, `/security`), and the Configure group plus
platform (`/integ`, `/company` with every tab and sub-tab, `/onboard`, `/staff/$personId`,
`/platform`). Every rule below was read from the code; paths are relative to `web/src/` unless
they start with `backend/`. "BE" means the Python backend (`backend/src/titlecrm/`), which is
authoritative for rules. "Seed" means bundled demo data; "server" means a live FastAPI account.

Copy in "quotes" is verbatim. `{x}` marks an interpolated value.

---

## 1. Roles and permissions model

### 1.1 Capabilities the screens check (seed catalogue)

`data/org.ts:43-53`. Each one is a `Perm { k, n, sys, never? }`. `sys: true` means built in and
wired to behaviour. `never: true` means no role may hold it.

| Key | Wording (`n`) | Gates (front end) |
| --- | --- | --- |
| `own` | See orders assigned to them | Every account; the server adds it to every account (`domain/auth/serverCaps.ts:16`) |
| `all` | See every order | Dashboard, Intake, Reports, Attendance; hides My work; `all` users never get the phone bottom nav |
| `assign` | Assign work | Assignment; also unlocks a person's performance record |
| `pricing` | See pricing and invoices | Invoicing, Leads, Payroll, Payslips, Petty cash, client money columns, fees in exports; hides My payslips |
| `qc` | Enter QC ratings | Rating forms (out of this file's scope) |
| `config` | Edit SLA, workflow, rules and link types | Integrations, workflow/status edits, SLA edits, levels |
| `people` | Manage staff, roles and departments | Company, Onboarding, Recruitment, staff/role/department writes, personal fields |
| `export` | Export company data | **Not checked anywhere in the front end** (observation: Export everything runs for anyone who reaches Company) |
| `override` | Override a blocking rule | `never: true`: shown on the matrix, cannot be ticked |

Admins can add their own permissions (`sys: false`): labels only, "nothing in the product
checks them" (`features/configure/company/forms/PermsManager.tsx:75-79`).

### 1.2 Built-in roles (seed)

`data/org.ts:57-72`.

| id | Name | Description | Capabilities | Locked |
| --- | --- | --- | --- | --- |
| `staff` | Staff | Works the orders assigned to them | own, qc | yes (cannot be deleted) |
| `lead` | Lead | Runs a department — sees everything, gives the work out | own, all, assign, qc | no |
| `admin` | Company admin | Everything except overriding a blocking rule | own, all, assign, pricing, qc, config, people, export | yes |

- Admin floor: saving the `admin` role always re-adds `all`, `people`, `config`
  (`domain/auth/roles.ts:11-16`). (`data/org.ts:55` holds a second, unused `ADMIN_FLOOR` of
  `people, config`.)
- Removing a role moves its holders to `staff` (`domain/auth/roles.ts:39`).

### 1.3 Server model (authoritative)

- The server holds ~70 dotted capabilities (`orders.view`, `people.manage`,
  `settings.workflow.manage`, `auth.support_access.manage`, `privacy.requests.manage`, …), seeded
  per built-in role key `admin` / `lead` / `staff` in `backend/migrations/versions/*.py`
  (e.g. `0011_permissions.py:22-36`). Grants can be allow/deny on a role, a department or an
  account (`0011_permissions.py:204-229`).
- The front end maps server capabilities onto the seed vocabulary
  (`domain/auth/serverCaps.ts:3-17`):

  | Seed key | Derived when the account holds any of |
  | --- | --- |
  | `all` | `orders.view` |
  | `assign` | `assign.view` |
  | `qc` | `quality.rate`, `quality.rate.own` |
  | `config` | `settings.workflow.manage`, `company.manage` |
  | `people` | `permissions.manage`, `company.view` |
  | `export` | `company.manage` |
  | `own` | always |

  `pricing` is a real server capability ("See fees and price build-ups on orders").
- Role label on a server account is derived, not read: `people` → "Company admin", else `all` →
  "Lead", else "Staff" (`serverCaps.ts:21-29`).
- `can()` answers from the server whenever the signed-in person is the server's account, else from
  the bundled role (`domain/auth/permissions.ts:40-44`).
- Passkey-only capabilities: when a company requires a second factor (or in a support session) and
  the session did not use a passkey, capabilities flagged `needs_passkey` are withheld
  (`backend/.../permissions/queries.py:29-41`); using one gives "This needs a sign-in with a
  passkey or security key; add one in your settings, then sign in with it."
  (`backend/.../core/context.py:35-38`).
- Grant rules on the server: "You can give only what you hold yourself; this would give {list}."
  and "No one would be left able to change permissions; keep at least one person with
  permissions.manage." (`backend/.../permissions/rules.py:27-49`, enforced in
  `permissions/service.py:131`). The web does not call the permission-change endpoints
  (`/permissions/changes`, `/changes/preview`, `/changes/history`,
  `/capabilities/{c}/holders`) at all.

### 1.4 Route gating (`NAVPERM`)

`data/org.ts:91-113`. A route needs this capability to be listed and visited
(`permissions.ts:96-105`). Routes absent from the table are open to everyone.

| Route | Needs | Route | Needs |
| --- | --- | --- | --- |
| `dash` | all | `payroll` | pricing |
| `assign` | assign | `payslips` | pricing |
| `intake` | all | `attend` | all |
| `billing` | pricing | `hiring` | people |
| `leads` | pricing | `petty` | pricing |
| `reports` | all | `integ` | config |
| `company` | people | `loans` | *(not listed: open)* |
| `mywork`, `commitment`, `orders`, `counties`, `linkcheck`, `myperf`, `mypay`, `leave` | none | | |

`visibleNav()` special cases (`permissions.ts:80-94`):

- `mywork` shows only to accounts **without** `all`.
- `myperf` ("How I'm doing") shows only if the person is in at least one department.
- `mypay` ("My payslips") shows only to accounts **without** `pricing`.
- `dash` shows only with `all`.
- A group with no visible items is dropped.

The router itself does not gate. Gating happens in three places: the sidebar/palette/bottom nav
list (`visibleNav`), the sign-in landing (`landingFor`, only to a visitable `next`), and the
screen itself wrapping in `RequireCap` (`shared/ui/RequireCap.tsx`) or `ServerScreen`.

### 1.5 Refusal wording patterns (quote exactly)

| Where | Text |
| --- | --- |
| Seed capability (`permissions.ts:46-50`) | "{Doing} needs the “{cap}” capability, and the {Role} role does not have it. A company admin can make the change, or give your role that capability." |
| Server capability (same function) | "{Doing} needs the “{cap}” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability." |
| Server slice unread (people) (`domain/people/staffBook.ts:111`) | "{Doing} is off. Part of the people records could not be read from the server, so changes here are off. Reload to try again." |
| Server slice unread (clients/workflow) (`domain/clients/clientBook.ts:114-127`) | "{Doing} is off. The server could not be read for {slices}, so changes here are off. Reload to try again." |
| Payroll unread (`domain/payroll/payrollBook.ts:50`) | "{Doing} is off. That part of payroll could not be read from the server, so changes to it are off. Reload to try again." |
| Grant you do not hold (`permissions.ts:68`) | "Granting or taking away “{k}” needs you to hold it yourself, and the {Role} role does not. A company admin can make this change." |
| Never-granted (`permissions.ts:67`) | "“{k}” is not available to any role, by design." |
| Reword you do not hold (`permissions.ts:73-74`) | "Rewording “{k}” needs you to hold it yourself, and the {Role} role does not. A company admin can make this change." / "“{k}” is not available to any role, so its wording stays as built." |
| Screen refusal (`RequireCap.tsx:18-33`) | Title "You do not have access to this", sub "Signed in as {name} — {Role}.", body "This screen needs the “{cap}” capability. Ask a company admin to change your role if you should be able to see it.", button "Back to where you were" (→ `/dash` with `all`, else `/mywork`) |
| Server screen refusal (`shared/ui/ServerScreen.tsx:34-36`) | "{Title} needs “{cap}” [and “{cap2}”] on your account, and the server has not given it/them. Ask a company admin to change your role if you should be" — **the sentence is truncated in code** (copy bug; preserve intent, finish it: "…able to see it.") |
| Own request (`permissions.ts:110`) | "That request is yours, so someone else has to decide it." |
| Support session block (BE `core/context.py:15-17`) | "This is not allowed in a support session; ask the person to do it themselves." |

Refusals from forms and inline edits surface as a toast (`shared/hooks/useRefusal.ts`) or as the
form's alert banner. Server-side, every write re-checks; the web refusal is a courtesy.

### 1.6 Multi-tenant model

- Each company is a separate workspace; Postgres row-level security isolates it
  (`server/db/rls.sql`; BE takes over).
- Seed tenants (`data/org.ts:14-19`): Keystone Abstract (Professional · 12 seats, PA), Peach
  State Abstract (Professional · 8 seats, GA), Bluegrass Title Svc (Starter · 4 seats, KY), and a
  pseudo-row `new` "+ Add a company". Only the first is seeded with data
  (`domain/company/companyStore.ts:37`).
- On a server account the switcher shows **only the current company** (`app/Sidebar.tsx:48-52`);
  choosing another company happens at sign-in (Choose a workspace step). On the prototype API the
  list is `memberships`; otherwise the seed tenants.
- `TenantScope` (`app/TenantScope.tsx:13-33`): in seed mode, any tenant other than the seeded one
  shows an empty page instead of the demo data (see §2.10).

### 1.7 Impersonation (support sessions)

- A company admin with `auth.support_access.manage` opens a window (Security › Support access,
  §4.6). The platform operator then starts a session as a member (`POST /auth/impersonation`,
  BE `auth/router.py:1019`); **the web has no UI to start one** (platform console lacks it).
- While impersonating, a red banner sits above the top bar (§2.7). Capabilities in
  `BLOCKED_IN_SUPPORT` are refused even if held: `permissions.manage`, `people.pay.manage`,
  `payroll.approve`, `payroll.publish`, `loans.approve`, `auth.second_factors.reset`,
  `auth.accounts.invite`, `auth.sign_in_policy.manage`, `auth.support_access.manage`,
  `auth.sessions.revoke`, `company.export`, `privacy.requests.manage`, `reports.export`
  (`backend/.../core/context.py:18-33`). Decision 16, settled by 37 (`backend/decisions/decisions-2026-11-07.md`): a support session no longer reads pay on the backend.

---

## 2. Global shell

`app/AppShell.tsx`. Two shells:

- **Signed-in shell** (`.app`): sidebar + main column (impersonation banner, top bar, `<main>`),
  bottom nav on phones, palette, lock screen overlay. Used when auth state is `authenticated`,
  `demo` or `locked` and the path is not a link page (`AppShell.tsx:97,137`).
- **Auth shell** (`.authshell`): just `<main>` with the page. Used when anonymous, and always for
  `/invite`, `/reset-password`, `/recover`, `/forgot-password`.

Order of providers: Query → Session → UI (modals/toasts) → Assignment rules → Timeclock → Router
(`app/main.tsx`). Queries default to 30 s stale, no refetch on focus, 1 retry.

### 2.1 Regions, desktop (> 820 px)

Top to bottom, left to right:

1. **Skip link** "Skip to content" (focuses `<main>`) (`AppShell.tsx:164-173`).
2. **Sidebar** (`app/Sidebar.tsx`), fixed column:
   - Logo "◧ Title CRM".
   - **Company switcher** row: initials avatar, company name (bold), plan, "⇅". Opens "Switch
     company" (§2.6).
   - **Nav**: group label then items, each `[glyph] Label [badge]`; current item has `.on` and
     `aria-current="page"`. Plain left click navigates in-app; modified clicks open normally.
   - **Me** footer: initials, name, role label, "⏻" button (label "Sign out") → `/signin`
     (which shows the sign-out card; it does not sign out by itself).
3. **Main column**:
   - Impersonation banner (only in a support session).
   - **Top bar** (`app/TopBar.tsx`), left to right:
     - Burger "☰" (hidden on desktop; label "Open navigation"/"Close navigation").
     - **Back button** "← Dashboard" (with `all`) or "← My work", hidden when already there;
       `aria-label` "Back to dashboard"/"Back to my work".
     - **Crumb** "{Company} · {Nav label}" or just the company (truncates, full text in
       `title`).
     - **Clock** "{h:mm} ET · {h:mm} IST" (both zones, always).
     - **Search** button: magnifier, "Search", `kbd` "Ctrl K" (`aria-keyshortcuts`
       "Control+K Meta+K").
     - **Bell** "🔔" with a dot when anything is unread or needs attention; dot is `--bad` if any
       alert is severity bad, else `--warn`. Label from `bellLabel()`: "Notifications — {n}
       unread, {m} need attention" / "Notifications — {n} unread" / "Notifications — {m} need
       attention" / "Notifications — nothing outstanding".
     - **Theme** "◐": `aria-pressed` = dark; label "Switch to light mode" / "Switch to dark
       mode".
     - **Account** avatar + name + role → `/signin` (sign-out card). Label "Account — switch who
       you are signed in as" in demo-identity builds, else "Account".
   - `<main id="main">` with the screen inside `TenantScope`. It replays an entrance animation and
     scrolls to top on every route change; focus moves to `<main>` after navigation unless focus
     is already inside (`AppShell.tsx:116-135`).
4. Toasts (bottom), modals (centred dialog with title bar "×" Close, body, optional tinted footer)
   (`AppShell.tsx:30-95`). Modals restore focus to the opener on close; a modal can stack layers.

Document title: "[{tab} · ]{page} · {Company} · Title CRM" (`shared/lib/docTitle.ts`).

### 2.2 Phone and tablet (≤ 820 px)

- Sidebar becomes an off-canvas **sheet** titled "Navigation", opened by the burger; a "×"
  "Close navigation" button appears in the logo row; the rest of the page is `inert` while open;
  closing returns focus to the burger or the More button (`AppShell.tsx:174-190`). Navigating
  closes it.
- Search button shows only the icon; the `kbd` is hidden (also on coarse pointers).
- Account button hides the name/role text (`styles/design.css:617-640`).
- Page gutters 16 px. `.two` grids collapse to one column below 1080 px; KPI rows go 2-up and page
  headers stack below 560 px.
- **Bottom nav** (`app/BottomNav.tsx`) only for accounts **without `all`**: up to four of My work,
  Orders, Leave, My payslips (each only if visible to that person), then "⋯ More" which opens the
  drawer. Items are 44 px tall, `aria-label="Quick navigation"`, current item in brand colour.
  `<main>` and toasts get bottom padding to clear it.

### 2.3 Nav badges

`app/badges.ts:7-12`, counts from `/badges` on the server or the seed
(`Sidebar.tsx:36-37`).

| Item | Badge | Colour |
| --- | --- | --- |
| Dashboard | past-due order count | default (brand/bad) |
| Leads | follow-ups due | `--warn` |
| Link monitor | broken county links | default |

Zero or absent count = no badge.

### 2.4 Keyboard shortcuts

One table, `shared/lib/shortcuts.ts:1-10`, shown by `?`:

| Key | What it does | Where |
| --- | --- | --- |
| j | Move to the next row | My work — your queue |
| k | Move to the previous row | My work — your queue |
| Enter | Open the row | My work — your queue |
| n | Open the next order in your queue | An order |
| f | Finish your stage, as the Finish button does | An order |
| r | Go to Quality and its first rating | An order |
| ? | List these shortcuts | Anywhere |
| Ctrl K | Search | Anywhere (⌘K on Mac) |

Rules:

- Single keys (j, k, n, f, r, ?) do nothing while focus is in an input, textarea, select,
  contenteditable, textbox, combobox, listbox or menu, while another dialog is open, with a
  modifier held, on key repeat, or while locked (`shared/hooks/useShortcuts.ts:10-17`,
  `shortcuts.ts:36-42`).
- Single keys are a per-person, per-browser switch (`titlecrm.singleKeys.{personId}`, default on)
  in the help dialog (WCAG 2.1.4). Copy under the switch (`app/ShortcutHelp.tsx:46-50`):
  - on: "j, k, n, f, r and ? act only while you are not typing in a field. Turn them off if they
    get in the way of a screen reader or speech input."
  - off: "Off for you on this browser: j, k, n, f, r and ? do nothing. Enter and Ctrl K still work,
    and this list stays in Search under Keyboard shortcuts."
- Ctrl/⌘ K toggles the palette (no Alt/Shift); it will not open over another dialog
  (`app/CommandPalette.tsx:25-35`). Disabled while locked.
- Help dialog title "Keyboard shortcuts": table Key / What it does / Where, then the
  "Single-key shortcuts" switch.

### 2.5 Command palette (search)

`app/CommandPalette.tsx`, `app/palette.ts`, UI `shared/ui/Palette.tsx` (cmdk).

- Dialog title "Search"; input label and placeholder "Search pages, orders, people and clients"
  with `pricing`, else "Search pages, orders and people" (`palette.ts:26-27`).
- Empty query: one group **Pages** = every visible nav item (hint = its group) plus "Keyboard
  shortcuts" (hint "Help").
- With a query: whole-word-prefix match of **every** typed term (`palette.ts:13,36`), up to 8 per
  group; heading shows "{Group} · 8 of {total}" when capped. Groups:
  - **Pages** (label + group).
  - **Orders**: orders this person may see (`ordersFor`), matched on id, client, product,
    property, county → `/orders/{id}`, hint = client.
  - **People**: staff whose performance record this viewer may see (self, or `people`/`assign`),
    matched on name → `/staff/{id}`, hint = role.
  - **Clients**: only with `pricing`, matched on name and code → `/clients/{name}`, hint = email.
- Empty groups are hidden; nothing at all → "Nothing matches “{search}”."
- Picking "Keyboard shortcuts" closes the palette and then opens the help dialog.

### 2.6 Company switcher

Modal "Switch company" (`Sidebar.tsx:54-94`): note "Each company is a separate workspace. Staff,
orders, clients, counties and quality data are private to it — nothing is shared between
companies." Then a row per workspace (initials, name, plan, "Current" chip on the active one).
Picking switches tenant and goes to `/dash`. The `new` row ("＋ Add a company", "Set up a new
workspace") goes to `/onboard`. Server accounts see only their current company.

### 2.7 Impersonation banner

`app/ImpersonationBanner.tsx`. Region "Support session", red banner:

- Title "Support session: {operator name} is acting as {account name}"
- Body "Reason: {reason}. Ends {dd/mm/yyyy hh:mm IST}. Everything done here is logged."
- Button "End session" ("Ending…" while busy) → ends, then hard-navigates to `/signin`.
- Failure: "{server message}" or "The session could not be ended. Try again." (role alert).

### 2.8 Notifications

Bell opens a modal titled "Notifications" (`app/useNotifications.tsx`).

**Seed mode**: list of derived alerts (`domain/alerts/alerts.ts:26-80`), each row icon (⚑ bad,
◷ warn), title, detail, "→", click navigates:

| Alert | Severity | Title | Detail | Goes to |
| --- | --- | --- | --- | --- |
| Broken links | bad | "{n} county link(s) not working" | "{up to 3 counties}[ and others] — found by the check {age \| not yet run}" | Link monitor |
| Check due | warn | "Link check is due" | "Every {n} days · last ran {date \| never}" | Link monitor |
| Past due | bad | "{n} order(s) past due" | "The client is already owed an explanation" | Orders |
| Follow-ups | warn | "{n} lead(s) need following up" | "Flagged, or gone quiet on their own" | Leads |
| Thin departments | bad | "{depts} has nobody available" | "Any order needing that stage has nowhere to go" | Company |

Footer note: "Going to {company admins \| recipients}. Change who under Link monitor." Empty: "✓
Nothing needs your attention."

Observation: seed alerts are not filtered by the viewer's capabilities, so staff can be pointed at
Leads or Company they cannot open.

**Server mode** (`app/NoticePanel.tsx`): segmented control "Messages" / "Preferences".

- Messages: if alerts exist, "Needs attention now" + alert rows, then "Messages". Each message
  row: kind icon (⚑ link check failed, ◷ order breached, ◎ lead follow-up, ⚿ security alert),
  title (greyed when read), detail "{first line} · {when}[ · unread]", "→" when it links. Clicking
  marks read then navigates (only to a first path segment of our own, `routeOfLink`). "Older
  messages" pages back. Footer "{n} unread. " or "Everything is read. " + "Mark all read"
  (disabled when nothing unread). Loading "Loading your messages." Error banner "Your messages
  could not be read" / "Close this and open it again to retry." Empty "✓ No messages yet."
- Preferences: "Choose where each kind of notice reaches you: in the app, by email, or both." One
  row per kind with two checkboxes "In app", "Email" (posted as the whole list). Kinds and BE
  defaults (`backend/.../notifications/rules.py:19-30`): County links found not working (app),
  An order passed its due time (app), Leads that need following up (app + email), Unusual sign-in
  or access activity (app + email). Loading "Loading your preferences."; error "Your preferences
  could not be read".
- Unread count polls `/notifications/unread-count`; polling sends `X-Poll: 1` so it does not keep
  an idle session alive.

### 2.9 Lock screen

`app/LockScreen.tsx`. Shown over the (inert) shell when the server reports the session idle. There
is no timer in the browser. The server marks a session idle once 30 minutes pass with no counted
request (`IDLE`, BE `auth/rules.py:11`; fixed for every company, not configurable). Background polls
send `X-Poll: 1` and never count. The next request after that point gets a 401 `auth.session_idle`
("You have been away; unlock to continue.", BE `auth/dependencies.py:71-72`). The front end
re-reads the account and switches to `locked` (`SessionProvider.tsx:94`, `:238-240`). The 60-second
unread-count poll is usually that request, so the lock shows about 30–31 minutes after the last
real activity, even on a screen left untouched. On bundled sample data (demo) nothing locks.
Opening it closes every modal, the palette and the drawer.

- Avatar (initials or "⚿"), "Welcome back, {first name}" (or "Welcome back"), "You were away for
  a while, so we locked your session. Your work is still here."
- Password field (placeholder "Enter your password", autofocus), "Unlock" ("Unlocking…"), disabled
  until typed.
- "Not {first}? Sign out" (or "Sign out instead").
- Errors: 422 → "That password did not match. Five wrong tries sign you out."; other → "Could not
  unlock. Try again."; 401 → signs out and goes to `/signin`. Sign-out failure → "Could not sign
  out. Check your connection and try again."
- On success all queries refetch.

### 2.10 Tenant scope, boot, pending, error, not found

- **Boot** (`app/RequireAuth.tsx:23-30`): skeleton bar + "Opening your workspace…" (status, polite).
- **Auth guard**: anonymous visitors to any non-public path are redirected to
  `/signin?next={path+search}` (replace). Public: `/platform`, `/signin`, `/invite`,
  `/reset-password`, `/recover`, `/forgot-password` (`RequireAuth.tsx:8-21`). `next` must start
  with a single `/`, no backslash, no control characters (`shared/lib/nextPath.ts`).
- **Route pending** (`app/RoutePending.tsx`): after 300 ms, skeleton page header + card of 8 lines.
- **Route error** (`app/RouteError.tsx`): title part "This screen did not load"; card "⚠ This screen
  could not be loaded — {message}" or "…loaded." + "Try again". Screens wrapped in
  `ErrorBoundary what="Company"` etc. say "{What} could not be loaded…".
- **Not found** (`app/NotFound.tsx`): "← Back to {dashboard | my work}", title "That page is not
  here", sub "It may have been removed, or the link may be out of date.", card "Nothing to show. If
  you reached this from a link, what it pointed at no longer exists." + "Back to {…}".
- **Tenant scope (seed only)**: header "{Company}" / "{plan} · {state}", card "◫ Nothing is seeded
  for {Company}. The demonstration data belongs to {Seeded company}, and showing it here would
  present one company's orders, people and invoices as another's. Connect the database and this
  workspace fills from its own rows." + "Switch to {Seeded company}".
- `/` redirects to `/dash`; `/gallery` exists only in dev builds.

### 2.11 Server vs seed (ServerSync)

`app/ServerSync.tsx` mounts one reader per migrated group (coverage, clients/book, SLA, orders,
staff, invoices, leads, reports, notifications, attendance, leave, loans, petty cash, hiring,
payroll). Each puts server data into the same stores the screens read, marks unread slices, and
restores the seed when the server goes away. The shell itself shows no "server/seed" indicator;
screens add notes where a field is seed-only. Session states (`domain/auth/SessionProvider.tsx:
137-145`): `loading`, `authenticated` (server account), `demo` (seed identity, dev or
`VITE_DEMO_IDENTITY=true`), `locked`, `anonymous`. The account is re-polled every 60 s and on
focus/visibility while authenticated; a 401 anywhere signs out (broadcast to other tabs).

### 2.12 Theme and date format

- Dark mode = `body.dark`, per person in `localStorage` `titlecrm.theme.{personId}`; until chosen,
  follows `prefers-color-scheme` (`SessionProvider.tsx:57-79,285-289`). Toggle in the top bar
  only.
- Date format is a **company** setting (Company tab), `MM/DD/YYYY` (default) or `DD/MM/YYYY`
  (`shared/lib/format.ts:18-32`); every screen and export re-renders on change (each route's
  `Page` subscribes, `app/router.tsx:24-32`). BE supports four formats (`dd MMM yyyy`,
  `dd/MM/yyyy`, `MM/dd/yyyy`, `yyyy-MM-dd`, `backend/.../company/models.py:10-14`); the web offers
  two and does not write the setting to the server.
- Every time on screen carries a zone (ET for clients, IST for staff). Security tables use
  `istInstant()` = "{date} {hh:mm} IST" (`domain/auth/security.ts:14-18`).

---

## 3. Auth screens

All auth pages share the split layout: **Hero** left (logo mark, kicker "Title production, end
to end", h1 "Trusted Title Solutions / for a Smoother Tomorrow", lede "Firstkey Title provides
comprehensive title search and property report services to help you move transactions forward
with confidence.", four feature tiles Title Searches / Property Reports / Electronic Ordering /
Quality Control with one-line details, a street illustration and a floating card "On time, every
order / Every clock runs in ET for clients and IST for staff") and a **card** right
(`features/auth/sign-in/Hero.tsx`, `LinkShell.tsx`). Brand name comes from `data/brand.ts`
("Firstkey Title"). Card foot: sign-in "Encrypted connection · your session ends after 30 minutes
away"; link pages "Encrypted connection · a link works once".

### 3.1 `/signin` (sign in, and sign out when already signed in)

- **Route & params**: `/signin?next=/path` (sanitised). Public.
- **Who**: anyone. If already signed in (authenticated or demo), the page is the **sign-out card**
  (§3.2). Title part "Sign in" or "Sign out".
- **Entry points**: redirect from any guarded page; sidebar ⏻; top-bar account button; "Go to
  sign in" from link pages; after sign-out.
- **Job**: get the person into the right workspace, verifying a new browser.

Stepper "Password → Verify" appears only on steps 2 (`SignInPage.tsx:23-40`). Each step focuses its
h2 on arrival.

**Step 1 — Password** (`SignInSteps.tsx:37-140`)

| Element | Detail |
| --- | --- |
| h2 | "Welcome back" |
| sub | "Sign in to your Firstkey Title workspace" |
| Work Email | type email, autocomplete username, autofocus, placeholder "name@company.com", mail icon. Required: "Enter your work email." |
| Password | lock icon, placeholder "Enter your password", eye toggle "Show password"/"Hide password" (`aria-pressed`). Required: "Enter your password." |
| Keep me signed in on this device | checkbox; server "remember" (session lasts to its expiry instead of browser close) |
| Forgot password? | link → `/forgot-password` |
| Alert | title "Could not sign you in" |
| Submit | "Sign in →"; busy "Signing in…" with spinner |

Outcomes:

- Server says choose a company (`auth.choose_company`) → Step "Choose a workspace".
- Server says `email_code` → Step "Check your email"; `second_factor`/`enrol_second_factor` →
  "One more step"; `signed_in` → refetch account and land.
- Landing (`serverCaps.ts:33-37`): `next` if its route is visitable with the account's
  capabilities, else `/dash` with `all`, else `/mywork`.
- Errors via `sentence()` (`signInFlow.ts:35-44`): rate limits append "Try again in {n
  seconds/minutes}."; expired challenge "That sign-in timed out. Enter your password again.";
  default "That email and password did not match."; signed in but account unreadable "You are
  signed in, but your account could not be read. Try again in a moment."
- **No service** (network failure and the server never answered): demo builds sign in against
  the roster (`domain/auth/credentials.ts`); production builds say "This build signs in against
  the database. The sign-in service is not reachable."
  - Demo rules: blank email "Your email address."; blank password "A password. It is not checked
    yet, but it is not optional either."; `hari@gmail.com` → the first active admin; a roster
    email → that person; disabled person "{Name}’s account is disabled. A company admin can
    re-enable it."; unknown email → the first active staff member; empty roster "There is nobody
    on the roster to sign in as." Success toast "Signed in as {Name} — {Role}".
  - Demo note under the card: "Without the sign-in service, the password is asked for but not
    checked. Sign in with anyone’s address on the roster to arrive as them; **hari@gmail.com** is
    the administrator."

**Step 1b — Choose a workspace** (`SignInSteps.tsx:142-200`): h2 "Choose a workspace", sub
"{email} belongs to more than one company.", one row per company (tile letter, "{Company Label}"
from the slug, slug beneath, arrow or spinner), label "Sign in to {Company}". All rows disabled
while one is signing in. Stale step (409 `auth.wrong_step`) returns to Step 1 with notice "That
step does not belong to this sign-in. Start again with your password." Other error "That company
would not sign you in. Try again." Back: "← Use a different email".

**Step 2 — Check your email** (`SignInSteps.tsx:202-307`)

- Badge mail icon, h2 "Check your email", sub "This browser is new to your account, so we sent a
  6-digit code to **{ma••••@domain}**." (mask keeps the first 2 characters).
- Six single-digit boxes (`CodeBoxes.tsx`): group "Six-digit sign-in code", each "Digit {i} of 6",
  numeric keypad, paste fills all, Backspace clears and steps back, arrows move, auto-submits when
  the sixth digit lands. Boxes turn invalid on error and clear.
- "Verify and sign in" (disabled until 6 digits; busy "Checking…").
- Resend line: "Didn’t get it? Check spam, or send a new code in {n}s." → after 60 s "send a new
  code" link → after server cap "no more codes can be sent for now".
- Hint "The code works once, for 10 minutes. You won’t be asked again on this browser."
- Errors: "That code did not match, or it has expired. Check the latest email and try again." /
  "That code did not match. Try again." / "The code could not be sent again. Try in a minute." /
  stale step → back to password with notice.
- "← Back to sign in".
- BE: code 6 digits, 10 min (`auth/rules.py:34-35`), resend gap 1 min, 10 challenges/hour.

**Step 2b — One more step** (`SignInSteps.tsx:309-325`): "Your account uses an authenticator app
or a passkey. Signing in with those comes to this screen soon; until then, ask your administrator
to reset your second factors." + "Back to sign in". **FE/BE gap**: BE has TOTP, passkey and
recovery-code sign-in and enrolment (`auth/router.py:448-528`); the web has none of it.

### 3.2 Sign-out card (`/signin` while signed in)

`SignOutCard.tsx`. Street art, mark, h2 "Ready to sign out?", identity tile: name, then
"{email} · {company}" (server) or "{Role} · {departments | No department}" (seed). Line: "You
{can|cannot} see every order, and {can|cannot} see pricing and invoices. Your role decides which
screens exist at all." Button "Sign out →" ("Signing out…"). Server accounts also get "Where
you’re signed in" → `/security`. Foot "Secure access to your Firstkey Title workspace." Errors:
"{message} You are still signed in." / "Sign-out did not go through. You are still signed in."
Sign-out tells other tabs.

### 3.3 Link pages: `/invite`, `/reset-password`, `/recover`

- **Route**: token in the URL **hash** (`#token`), removed from the address bar on load
  (`LinkPages.tsx:33-35`). Public, auth shell only.
- **Check first**: "Checking your link…" (spinner). Token under 20 characters, wrong purpose or
  `auth.link_expired` → expired card. Failure → "We could not open this link" + message + "Try
  again" + "← Back to sign in".
- **Expired card**: h1 "This link has expired", "It was already used, or its time ran out. Links
  work once." Invite with a renewable link: "Email me a new invitation" ("Sending…"; failure
  "A new invitation could not be sent. Ask your administrator."), then "Check your email / A new
  invitation is on its way. The link in it works once, for 24 hours." Reset: "Ask for a new reset
  link →" + back. Others: "Back to sign in →".
- **New password form** (`LinkCards.tsx:148-191`): hidden username field for password managers;
  "New password" (placeholder "At least 12 characters", eye toggle); strength meter with three
  bars and text (`linkFlow.ts:27-38`): empty "Use at least 12 characters."; short "{n} more
  character(s) to go."; ≥3 words or ≥20 chars "Long enough to be strong. Avoid your name, email or
  company."; ≥3 character classes and ≥14 "Fair. A few unrelated words make a stronger one.";
  else "Easy to guess. A few unrelated words make a strong password." "Confirm password"
  (placeholder "Type it again"). Validation "A password is at least 12 characters long." / "The
  two passwords do not match." Save failure "That password could not be saved. Try another."
  (BE max 128, `auth/passwords.py:17`; breached passwords refused server-side.)

| Page | Title part | Heading / lead | Action | Done |
| --- | --- | --- | --- | --- |
| `/invite` | Set your password | "Welcome aboard" / "Choose a password to finish setting up your account." | "Set password" | "Password set" / "Your account is ready. Sign in with your work email and the password you just chose." |
| `/reset-password` | Reset your password | "Choose a new password" / "Pick something you have not used here before." | "Reset password" | "Password changed" / "Your other sessions were signed out. Sign in with your new password." |
| `/recover` | Recover your account | "Recover your account" / "Enter your current password and choose a new one. Your lost second factors are removed." Extra field "Current password" ("Enter your current password.") | "Recover account" | "Account recovered" / "Your second factors were removed and every session signed out. Sign in with your new password." |

Done cards have "Go to sign in →". Reset with a second factor shows "One more step / Your account
uses an authenticator app or a passkey. Resetting a password with those comes to this screen
soon. Until then, ask your administrator to reset your second factors." Recovery failure "Your
account could not be recovered. Check your password and try again."

Link lifetimes (BE `auth/rules.py:47-53`): invite 24 h, reset 30 min, recovery 24 h.

### 3.4 `/forgot-password`

Mail badge, h1 "Forgot your password?", "Enter your work email and we will send you a link to
choose a new one." Work Email (must look like `a@b.c`: "Enter your work email."). "Email me a
reset link →" ("Sending…"). Alert title "Could not send the link"; fallback "The request could
not be sent. Try again in a minute." Sent: "Check your email / If an account exists for
**{email}**, a reset link is on its way. It works once, for 30 minutes." (never reveals whether
the account exists). "← Back to sign in". BE caps links at 5/hour, 10/day.

### 3.5 `/security` — Sign-in & security

`features/auth/security/SecurityPage.tsx`.

- **Who**: any signed-in person; content needs a server account. Seed/demo: header "Sign-in &
  security" and card "⚿ Devices and sign-in history come from the sign-in service, which this build
  is not connected to. Sign in through it to see where your account is open."
- **Entry**: sign-out card "Where you’re signed in". Not in the nav or palette (observation).
- **Header**: "Sign-in & security", sub "{name} · {email} · {company}".
- **Tabs** (`SecurityPage.tsx:196-203`): Devices; Sign-in history; Company log (with
  `audit.view` or `people`); Privacy (with `privacy.request` or `privacy.requests.manage`);
  Support access (with `auth.support_access.manage`).

**Devices**: card "Where you’re signed in · {n}". Actions "Sign out other devices" (disabled with
no others; toast "Signed out {n} other device(s).") and danger "Sign out everywhere" → confirm
"Sign out everywhere?" / "Every session ends, this one included, and other browsers are forgotten
so they must verify again. Use this if you think someone else has your password." / Cancel / "Sign
out everywhere" → signs out, goes to `/signin`. Table: Device (+ method: Password, Password +
authenticator, Password + passkey, Password + recovery code), Status ("This device" ok, "Locked,
idle" warn, "Active"), Address (mono, "Unknown"), Signed in, Last active, Stays signed in ("Until
{date}" or "Until the browser closes"), action "You are here" or "Sign out" (toast "Signed out
{device}."). Empty "No sessions are open. Sign in again to see this device here." Note "You can be
signed in on up to 5 devices; a sixth sign-in ends the oldest. A session locks after 30 minutes
away and ends after 12 hours. Times are India time." (BE `auth/rules.py:11-15`.)

**Sign-in history**: "Your sign-in history · last 90 days", Newer/Older cursor paging (25/page).
Columns When (IST), What happened (event name — reason; tone), Device, Address. Event names
(`domain/auth/security.ts:32-56`): Signed in, Session ended, Unlocked after being away, Wrong
password while unlocking, Confirmed identity, Failed identity check, Signed out everywhere, Signed
out other devices, Signed out by an administrator, Password accepted, Wrong password, Sign-in held
back after repeated failures, Sign-in code emailed, Verification accepted, Wrong verification
code, Refused a breached password, Password changed, Password reset, Password disabled after too
many failures, Invited, Invite accepted, Email link sent, Sign-in policy changed. Reasons: signed
out, signed out everywhere, signed out from another device, ended from the device list, ended by
an administrator, password or factors changed, a sixth sign-in replaced it, expired, too many
wrong answers. Tones: failed/throttled/breached/disabled = bad, issued = ok, revoked = warn. Empty
"Nothing in the last 90 days." Note "A sign-in you don’t recognise means someone may have your
password: change it, then sign out everywhere." (There is no change-password screen; BE has
`POST /auth/password`.)

**Company log** (`SecurityLog.tsx`): "Company security log", Newer/Older (50/page). Filters:
"Event type" select (Every event, Sign-in attempts, Sessions, Sign-outs, Passwords, Failed
passwords — server-side) and "Person on this page" search ("Filter by name or email" — filters
only the loaded page). Columns When (IST), Person (name or "Unknown address", email), What
happened, Device, Address, Request ("…{last 8}"). Empty: 403 "The company log needs the audit
permission, held by administrators. Ask one to look for you."; error "The log could not be read.
Try again in a moment."; none "No events match these filters." Note "Kept 13 months. Quote the
request id to support when you report something."

**Privacy** (`PrivacyPanel.tsx`):

- "Ask about your data" (with either capability): "You can ask for a copy of what is held about
  you, ask for a correction, or ask for it to be erased. A company administrator answers." Select
  "What you are asking for": Copy of my data / Correct my data / Erase my data; "File request";
  textarea "Note for the administrator". Toast "Request filed". BE: one open request per kind
  ("There is already an open request of that kind.").
- Table "Your data requests" or, for managers, "Data requests in this company": Filed (IST),
  Request (+ subject), Status (Open warn / Completed ok / Refused / Cancelled), Note, actions. Open:
  managers "Complete", "Refuse" (sends "Refused by an administrator"), everyone "Cancel". Completed
  access request: "Download copy" (JSON `my-data-{id}.json`). Empty "No requests yet."
- Managers only: "How long records are kept" with "Run clean-up now" (toast "Clean-up started").
  One row per kind (Security events, Audit log, Sign-in emails, Sign-in challenges, Invite and reset
  links, Notifications, Inbound email): "Default {n} days, at least {min}. {Cleared automatically.
  | Not cleared automatically yet.}", days input, "Save" (enabled when changed). Validation
  (`domain/privacy/privacy.text.ts`): "Enter a whole number of days." / "The least that can be
  kept is {min} days." / "That is longer than ten years (3650 days)." Toast "{Kind} kept {n}
  days". "Recent clean-ups": Started (IST), Cleared ("{kind} {n}, …" or "Nothing to clear"),
  Result (More remains / Complete). Empty "No clean-up has run yet."

**Support access** (`SupportAccessPanel.tsx`): card "Support access", danger "Withdraw access"
(disabled with nothing open). Note: open → "Platform support can sign in as a member of your
company until {time IST}. Every action they take is logged and a banner shows on screen."; none →
"Platform support cannot sign in to your company. Allow it only when you want them to look into a
problem with you." Controls: "How long" 1/4/24/72 hours (default 4), "What they are helping with",
"Allow support access". Both actions go through step-up (§3.6) with reasons "Allowing platform
support into your company." / "Withdrawing support access." Toasts "Support access allowed" /
"Support access withdrawn". Table Allowed (IST), Until (IST), State (Open warn / Expired /
Revoked), Note. Empty "Support has never been allowed in." BE accepts 1–168 hours, default 24,
note ≤ 500 (`auth/schemas.py:280-282`).

**FE/BE gaps on /security**: BE also has second-factor management (TOTP, passkeys with
rename/remove, recovery codes), second-factor reset approval, sign-in policy, change password,
email change, admin revoke of another account's sessions (`auth/router.py:642-1013`). None have a
screen.

### 3.6 Step-up confirm (shared dialog)

`shared/editors/StepUp.tsx`, `domain/people/stepUp.ts`. Opened when the server answers 401
`auth.step_up_required`; does not sign out. Title "Confirm it is you"; "{why} Confirm it is you
first. This holds for a few minutes, so a second sensitive action does not ask again." (BE: 5 min,
`core/context.py:14`). "Confirm with": Password / Authenticator code / Recovery code; input
matching. Validation "Enter your {method}." / "An authenticator code is six digits." Errors "This
account has a second factor, so confirm with an authenticator or recovery code instead of the
password." / 422 "That did not match. Check it and try again." / "Could not confirm it is you. Try
again." Cancel / "Confirm" ("Confirming…"). Closing by Escape or overlay counts as cancel; the
action then retries once on confirm.

---

## 4. Configure and platform screens

### 4.1 `/integ` — Integrations

- **Who**: `config` (`RequireCap`, `IntegrationsPage.tsx:80-88`). Nav: Configure › Integrations ⚯.
- **Job**: show which outside systems could connect; none can yet except a placeholder mail
  connector.
- **Layout**: header "Integrations" / "Connect what you already run. Everything is optional."; a
  responsive grid (min 250 px) of connector cards; then a blue banner "The Titleflow connection is
  optional, both ways" / "Title CRM works on its own for any abstracting firm. If you also take work
  from the Titleflow marketplace, connecting means an accepted order lands here ready to assign —
  and the finished report goes back without anyone re-typing it." / "Not connecting costs you
  nothing; nothing here depends on it."
- **Card**: icon tile, name, "Connected" chip if connected, description, button (primary when not
  connected, ghost when connected).

| Connector | Description | Button | Needs | Connected |
| --- | --- | --- | --- | --- |
| Gmail / Outlook ✉ | Watch a mailbox and turn incoming orders into drafts. | Configure | credentials and an OAuth round trip | yes |
| Titleflow marketplace ◧ | Take orders from the Titleflow network straight into this workspace, and deliver back without re-keying. | Connect | OAuth | no |
| QuickBooks $ | Push invoices and payments into your ledger. | Connect | OAuth | no |
| Zapier ⚡ | Triggers on order created, delivered and past due. | Connect | OAuth | no |
| Slack 💬 | Past-due and delivery notices into a channel. | Connect | OAuth | no |
| County portal credentials ◈ | Store per-county logins so searchers do not keep their own list. | Set up | a secret store, and somewhere to audit who read from it | no |

- **Every button** opens the not-built dialog (`shared/hooks/useNotBuilt.tsx`): title "{Connecting
  | Configuring | Setting up} {name} is not available yet", "It needs **{needs}**, which is not
  connected yet.", "CSV carries the same fields and is working now — every value on this screen.
  Everything around this action is real; what is missing is the part that has to reach outside the
  workspace.", buttons "Close" and "Export CSV instead" (downloads `integrations` CSV: Connector,
  What it does, Status, What connecting it needs; toast "{file} — {n} rows").
- **States**: static data; no server, no loading. BE has no integrations module.

### 4.2 `/company` — Company

- **Route**: `/company?tab={Tab name}&sub={SLA sub-tab}`. Tab and sub are read **once on load**;
  switching tabs does not update the URL (`CompanyPage.tsx:26-28`). Unknown values fall back to
  the first.
- **Who**: `people` (`RequireCap`). Error boundary "Company".
- **Entry**: nav Configure › Company ⚙; thin-departments alert; person page back link and
  "Company → Roles"; Assignment capacity/exceptions links; SLA links with `sub`.
- **Header**: "Company" / "Everything that defines how {Company} runs."
- **Tabs** (`data/org.ts:279`): Company · Staff · Clients · Departments · Roles · Workflow ·
  Turnaround & SLA · Payroll. The tab bar scrolls on phones.

Assignment rules, levels and coverage live under `/assign` (Rules tab, file 11); link types under
`/counties` (file 40). They are not Company tabs.

#### 4.2.1 Company tab

`tabs/CompanyTab.tsx`. Two cards side by side (stack below 1080 px).

**Card "Company"** — each field saves on blur/change, refusals toast:

| Field | Behaviour |
| --- | --- |
| Name | text; read-only on a server account (shows the server's company name); blank → "That cannot be left blank." |
| Home state | free text (no list); blank refused |
| Operating timezone | select India Standard Time / Eastern / Central; hint "Where your team sits. Client deadlines are set under Turnaround & SLA." |
| Date format | select "MM/DD/YYYY (US)" / "DD/MM/YYYY"; hint "Every screen and export — today reads **{today}**." |
| Plan | read-only text, or "Not on the server yet"; if active people exceed seats: "{n} active people on a {seats}-seat plan — {over} over." (bad) |

Rules: all need `people` ("Changing the company profile" / "Changing the date format",
`domain/company/company.ts:41-68`). **FE/BE gap**: these write only the seed store even when
connected; BE `POST /company/change` takes `home_state`, `staff_tz` (Asia/Kolkata, UTC),
`client_tz` (America/New_York, Chicago, Denver, Phoenix…), `date_format` (4 values) and has no
name change (`backend/.../company/schemas.py:12-35`).

**Card "Your data"**:

- "↓ Export everything" — detail with `pricing` "Orders, clients, invoices, documents and quality
  history." else "Orders, clients, staff and county coverage. Fees and invoices are left out: they
  need the “pricing” capability." Button "Export" downloads CSVs (`exportAll.ts`): orders (Order,
  Client, Product, State, County, Status, Received (ET), Due (ET), [Fee]); clients (Client, Display
  name, Orders all time, [Invoiced, Total, Paid], Terms, Email); staff (Name, Role, Departments,
  Daily target, Availability, Active); invoices (only with pricing and on seed); county coverage
  (County, State, Index from, each link type + status). Toast "{n} files — orders, clients, staff,
  [invoices, ]county coverage" or "…; fees and invoices need the “pricing” capability".
  Observation: detail promises documents and quality history that the export does not contain;
  the `export` capability is not checked. BE has a real async company export
  (`/company/exports`, `tenants/router.py:237-252`, blocked in support sessions) that the web does
  not use.
- "⚠ Close this workspace" / "Export first — this removes access for everyone." danger "Close" →
  modal "Close {Company}?": red banner "Every user in {Company} loses access immediately" / "Export
  first. Once this is done there is nothing to come back to."; field "Type {Company} to confirm"
  (mismatch: "The name does not match. This is deliberately awkward."); Cancel / "Export
  everything" / danger "Close the workspace". Submitting always fails with: "Closing a workspace
  needs the server, which is not connected yet — access cannot be revoked from here, and this
  dialog will not pretend it was." (BE has suspend → mark deletion → confirm on the platform side
  only, with "Type the company's short name exactly to confirm.", `tenants/rules.py:143-201`.)

#### 4.2.2 Staff tab

`tabs/StaffTab.tsx`.

- **Head**: "{n} active in {Company} · {m} disabled." (or "{n} total…"). Actions: checkbox "Show
  disabled" (server: "Show people who left"), "Roles" (switches to Roles tab), "Bulk import",
  "＋ Add staff".
- **Banner** (when anyone active sits in Typing and Typing QC): "⚖ {Name} sits / {n} people sit in
  both Typing and {Typing QC}" / "They can be assigned to type an order and to QC that same typing.
  Assignment blocks it per order, but it is worth deciding whether the pairing should exist at
  all." + "Review rule" (→ `/reports`; observation: odd target).
- **Table** (search "Search name, email or department", min width 1000, rows open
  `/staff/{id}`, label "Open {Name}’s record"):

  | Column | Content |
  | --- | --- |
  | Name | name; sub "disabled" or "in a stage and its own QC" |
  | Email | mono or "—" |
  | Departments | stage display names, comma list, or "—" |
  | Role | chip: admin blue, staff neutral, others amber |
  | Target | "{today's load} / {daily target}" mono, "—" when 0. **Header says Target, column order is Target then Today** |
  | Today | availability chip: Available (green), On leave (red), Off shift (amber), Disabled; server: Active, On notice, Left, Disabled |
  | (action) | "Edit" (stops row click) |

  Empty "Nobody matches that."
- Note "Target is today’s load against the daily maximum. Adding or disabling someone re-runs the
  day, so capacity and assignment follow immediately."
- **Bulk import**: seed → not-built dialog "Bulk import is not available yet" needing "a file
  picker and a column mapper" with "Export CSV instead" (staff CSV: Name, Email, Departments, Role,
  Today, Target, Availability, Active). Server → modal "Import staff" (`shared/editors/
  StaffImport.tsx`): "One person per row, with a header line. Columns: name, email, joined_on
  (required), phone, departments, born_on, employee_code. Dates are YYYY-MM-DD and departments are
  separated by a semicolon. Paste the whole file, header line included. Nothing is added until the
  check is clean."; textarea "Rows"; "Check the file" (dry run; blank "Paste the file’s rows
  first.") → banner "{good} of {n} rows are ready. {e} need fixing before anything is added." or
  "{n} rows are ready to add." or "The file header is wrong: {problems}" plus up to 12 "Line {n}:
  {problem}"; "Add them" only after a clean dry run → toast "{n} added[, {e} skipped]." BE limits:
  unknown/missing/duplicate columns, max rows, "The file has no people in it."
  (`backend/.../staff/rules.py:230-317`).

**Add / edit staff — seed form** (`shared/editors/StaffForm.tsx`, modal "Add staff" / "Edit
{Name}"):

| Section | Field | Validation / meaning |
| --- | --- | --- |
| — | Full name | "A name is required." |
| — | Email | default suggested `first.last@keystoneabstract.com`; "That email does not look right."; duplicate "{email} already belongs to someone here." |
| — | Role | select + "＋ New" (opens "Add a role" without losing typed values, then returns with the new role picked); hint = role description |
| — | Daily target | 0–99, default 16; hint "How many stage tasks they can hold. Assignment never fills anyone past this." |
| — | Today | Available / On leave / Off shift |
| — | Employment | Active / Disabled |
| Departments | one checkbox per stage (Search, Search QC, Typing, Typing QC, RTS, Doc Req) | blue banner "Pairing a stage with its own QC is allowed" / "Someone in both Typing and {Typing QC} will simply be filtered out of QC on any order they typed." Saving sets the conflict flag when both are ticked |
| Contact | Mobile, Address | free text |
| In an emergency | Who to call, Relationship, Their number | note "The one part of a personnel record read in a hurry, by someone who has never opened it before." |
| Pay and statutory | Cost to company (₹, a year; "Basic, HRA, PF and gratuity are all derived from it."), Date of joining (IST date picker; "Write the date of joining as {format}."; "Drives the first month’s pro-rata, leave accrual and gratuity."), Bank account + IFSC (checked together when changed: "{problem}. A salary sent to it would bounce."; IFSC "IFSC is not four letters, a zero and six more" / "IFSC is a placeholder"), PAN ("PAN is five letters, four digits and a letter"; "Without it TDS comes off at the higher rate and Form 16 cannot be issued."), UAN ("UAN is 12 digits"), ESIC number (hint "Only applies below the ₹{limit} gross limit, but keep it on file either way."), Aadhaar ("Aadhaar is 12 digits and does not start with 0 or 1"; "Held because PF and ESIC filings ask for it. Shown masked everywhere else.") | note "Payroll cannot run without these. No joining date makes the first month and gratuity wrong; no account number means the bank file has nowhere to send the money." |

Buttons: Cancel, danger "Remove" (edit only), "Add staff" / "Save changes". Toast "{Name}
added/saved". Rules (`domain/people/roster.ts:25-42`): needs `people` ("Changing staff records,
roles or departments"); changing a role runs the grant rule on both roles' capabilities; IDs only
validated when changed. Remove confirm "Remove {Name}?": "**{Name}** works {departments | no
department}[ with a target of {n} a day]." + amber "Disabling them keeps their payslips, attendance
and the work they did. Removing takes the record away, and the day re-runs without them." Cancel
(back to the form) / danger "Remove {Name}" → toast "{Name} removed".

**Add / edit staff — server form** (`shared/editors/ServerStaffForm.tsx`): refusal banner on top
when not allowed (`people.manage`). Fields: Full name (required), Work email ("Needed to invite
them to sign in."), Employee code, Daily target ("A whole number from 0 to 200.", default 10), Date
of joining (**required**), Date of birth (optional), Departments (checkbox per live department;
if departments unreadable: "Departments are not shown because this account cannot read them.
Saving leaves this person’s departments as they are."), Mobile ("With the country code, like
+919876543210."; "Write the number with its country code, like +919876543210."), Personal email,
Address, Who to call, Relationship, Their number. No role, pay, availability or remove on this
form (role, invite, notice and leaving live on the person page). Departments are sent only when
readable and changed.

#### 4.2.3 Clients tab

`tabs/ClientsTab.tsx`.

- Head: "{n} active · {m} inactive. Each keeps its own formats, turnaround and rates." Actions:
  "Show inactive", "Export" (CSV Client, Code, Email, Phone, Orders, [Invoiced, Outstanding with
  pricing on seed], Status; toast "{file} — {n} clients"), "＋ Add client" (disabled on the server
  without `clients.manage` or with an unread slice).
- Table (search "Search name, code or email"; row → `/clients/{name}`): Client, Code (mono),
  Contact (email + phone sub), Orders, [Invoiced, Outstanding with `pricing`; "—" on the server],
  Status chip Active/Inactive. Empty "No client matches that."
- Notes: unread-slice note; with pricing on server "Orders, invoiced and outstanding are not on the
  server yet, so they show a dash and are left out of the export."; on seed "Outstanding is
  invoiced minus paid, computed — never stored, so the list and the client page can’t disagree.";
  without pricing "What each client has been invoiced and still owes needs the “pricing”
  capability, so those columns are left out here and in the export."
- **Client form** (`shared/editors/ClientForm.tsx`, modal): Client name (required, unique "There is
  already a client called {n}."; fixed after creation: "Fixed once the client exists — invoices,
  turnaround promises and order prefixes are filed under it."), Code on orders (2–6 letters or
  digits, upper-cased, unique "{code} is already used by {client}."; "Short code shown instead of
  the full name on internal screens and order numbers."; fixed on server after creation), Email,
  Phone, Payment terms (seed: Net 15, Net 30, Net 45, Per order, Prepaid; server: Net 30, Per
  order), Status (Active / "Inactive — no new orders"), Deal value (USD, only with pricing).
  Server banner: "The server keeps the name, code, whether invoices are raised per order, and
  active or inactive. Email, phone, other payment terms and deal value stay in this browser’s seed
  data for now." (email/phone/deal disabled). New client: "Set their turnaround next / A new client
  falls back to the 24h default until you give them their own SLA." Existing seed client: "**{n}
  orders** and **${total}** invoiced to date. Changing the code does not rewrite past order
  numbers." Seed rule needs `pricing` ("Changing a client"); server needs `clients.manage`. Remove
  (seed only): "They have **{n} orders** and **{$}** invoiced. Removing them takes that history
  with them." + "Marking them inactive stops new orders without losing anything. Removing is only
  right when the record should never have existed."
- **Products card** (server only, with `clients.view`; `tabs/ProductsCard.tsx`): "Products",
  "＋ Add product"; table Code (mono), Name, Status chip, "Rename" / "Switch off|on". Empty "No
  products yet. Add one so a rate card and a turnaround rule can name it." Form: Code (2–16 capital
  letters, numbers or underscores, "like FS or TITLE_PLUS", fixed after creation, duplicate
  "{code} is already a product."), Name ("A product needs a name.", < 120). Toasts "{code}
  added/saved", "{code} switched off/on".

#### 4.2.4 Departments tab

`tabs/DepartmentsTab.tsx`.

- Head: "The stages an order moves through, and who staffs them." Actions "Export" (CSV
  Department, What it does, In the pipeline, People, Available, Today's work) and "＋ Add
  department".
- **Card "Pipeline order"**: blue chips "1. Search → 2. Search QC → …" for auto stages; "Off to one
  side:" neutral chips for on-demand ones; note "An order passes through the numbered stages in
  order. An exception branch is entered on demand from any stage, and the order returns to where it
  left."
- **Table** (min 940, not sortable): Department (bold, sub "checks {stage}"), What it does, In the
  pipeline ("Step {n}" blue / "On demand"), People (0 red "nobody", 1 amber "single point"),
  Available (0 red), Today's work, row menu (Move up / Move down on seed, Edit). Empty "No
  departments yet, so orders have no stages to move through. Add one with ＋ Add department."
- **Banner** when any department has ≤1 active person: "⚠ Some departments rest on one person" /
  "{list}. If they are away, that stage stops and every order needing it becomes an exception." +
  "Staff".
- **Form** (seed `forms/DeptForm.tsx`, server `forms/ServerDeptForm.tsx`): Name (required, unique
  "There is already a department called {n}."), What it does (server ≤ 300), How work reaches it
  ("Every order, in pipeline order" / "On demand — an exception branch"), Is it a QC of another
  stage? ("No — it does its own work" / "Yes — it checks {stage}"; hint "A QC stage never goes to
  whoever did the stage it checks."). Existing: "**{n} people** belong to {stage}[, carrying {n}
  stage tasks today]." New (seed): amber "A new department starts with nobody in it" / "If you make
  it part of the pipeline, every order will need it and none of them will find an owner until you
  add staff. Those show up as exceptions, not as silent failures." Server built-in stages: auto and
  QC pairing locked, hint "{Name} is a working stage of the pipeline, so its place stays.", no
  Remove. Rules: seed needs `people`; "A department cannot check itself." Server needs
  `departments.manage`; BE also refuses chains: "A department that itself checks another cannot be
  checked." / "Another department checks this one, so it cannot check anything itself."
  (`backend/.../staff/rules.py:128-148`). Renaming a seed department renames the stage name used
  everywhere.
- **Remove**: "{n} person/people would lose {stage} from their departments." or "Nobody belongs to
  it."[ "It is carrying {n} stage tasks today."]; red banner if checked by others "{list} check(s)
  {stage}. That pairing goes with it[, and the self-review rule stops applying to those stages]."
  Server removal may ask step-up ("Removing a department takes it off everyone who belongs to
  it.").

#### 4.2.5 Roles tab (roles and capabilities editor)

`tabs/RolesTab.tsx`. "Server mode" here means connected, roles readable and `permissions.view`.

- Head: "What each role can do, and who holds it. {n} roles in {Company}." Actions: "Permissions"
  (seed only and only with `all` — passed as `isAdmin`), "Export" (CSV matrix then roles; toast
  "{file} — {n} permissions, {m} roles"), "Staff", "＋ Add role".
- Server banners: "The server decides what each role can do" / "The table shows what the server
  grants each role. Roles are named, described and removed here; what a role can do changes through
  a reviewed permission change." — or, roles unreadable (amber): "…The roles could not be read from
  the server, so this table is the bundled seed and edits here do not change what anyone can do.
  Reload to try again."
- **Matrix** "Which roles hold each permission" (scrolls in its own box; first column 40vw below
  561 px): header per role = role name button (edit) + holder count. Rows = permissions; cell ✓
  (ok) or · (grey). `never` row tinted with "No role can hold this. A blocking rule is not
  configurable away."; custom permission "Added here — a label, not yet wired to anything". Last row:
  "Edit" per role, "cannot be deleted" under locked ones.
- **Card "Who holds each role"**: count, role name, description, holder names or "nobody holds this
  role", "Edit".
- Note: "**Staff** and **Company admin** can be renamed and adjusted like any other role, but not
  deleted — every workspace needs a floor and a ceiling. Add as many roles in between as you need,
  and you can create one without leaving the staff form."

**Seed role form** (`shared/editors/RoleForm.tsx`, "Add a role" / "Edit {Role}"):

- Name (required, unique "There is already a role called {n}."; locked hint "Call it whatever suits
  you. It cannot be deleted."), What it is for.
- "What this role can do": one checkbox card per permission. Per-row state:
  - `never`: disabled, unticked, "Not available to any role, by design."
  - admin floor (`all`, `people`, `config` on Company admin): disabled, "The admin role keeps this —
    someone has to be able to administer."
  - not held by the editor and system: disabled, "Your role does not hold this, so you cannot grant
    it or take it away. A company admin can." (`mayGrant`, `permissions.ts:56-57`: custom
    permissions are always grantable)
  - custom: "Your own permission".
- At least one: "A role that can do nothing is not much use — pick at least one permission."
- "Manage permissions" (only `isAdmin`).
- Locked role banner "This role’s name is fixed" / "Staff is the floor and Company admin the ceiling
  — every workspace needs both. You can still adjust what they can do, within reason."
  (Observation: the name is in fact editable; the banner title contradicts the hint.)
- Holders banner "**{n} person holds / people hold this role.** A change applies to all of them at
  once."
- Buttons Cancel, danger "Remove" (not locked), "Add role" / "Save role".
- Rules (`domain/auth/roles.ts:13-42`): needs `people`, then grant rule over every changed **and
  every held** permission (`grantRefusal` checks was ∪ next, so an editor lacking any capability the
  role already holds cannot save it at all). Remove: "Nobody holds this role." or "**{n}** — {names}
  — will drop back to **Staff**."; locked "{Role} is one of the two roles every workspace needs, so
  it cannot be removed."

**Permissions manager** (seed, modal "Permissions"): note "The built-in ones are wired to real
behaviour — turning one off actually stops the thing happening. You can reword a built-in one you
hold yourself, and any of your own, and add your own on top. Your own are descriptive: nothing in
the product checks them." Rows: wording, chip "Built in" / "Yours", "Never granted", "Held by
{roles}" / "Held by nobody", reword refusal line; "Edit" (disabled if refused). "Close", "＋ Add a
permission". Edit: "Wording" (required, unique "There is already a permission worded “{w}”.";
built-in hint "Renaming changes how it reads everywhere. What it controls stays the same."), banner
by kind ("This one can never be granted / It sits on the matrix so its absence is visible rather
than merely missing." · "Built in / Wired to real behaviour, so it can be renamed but not deleted.
Held by …" · "Your own permission / A permission you add is a label you can tick against roles. It
records intent — it will not gate anything until that behaviour is built."), Back / Remove (custom
only) / "Add permission" or "Save". Remove: "It is ticked on **{roles}** and will come off that
role / those roles." or "No role has it ticked." → toast "“{n}” removed". New keys are derived from
the wording and de-duplicated.

**Server role form** (`shared/editors/ServerRoleForm.tsx`): Name (≤ 80), What it is for (≤ 300),
note "{Role} holds {n} permissions and {m} people. What a role can do is changed through a reviewed
permission change, not from this form." Remove hidden for built-in. Remove: "{n} hold {Role}. They
move to the default role." or "Nobody holds it."; may ask step-up "Removing a role moves everyone
who holds it to the default role." Needs `permissions.manage` (blocked in support sessions).

#### 4.2.6 Workflow tab (status map and naming)

`tabs/WorkflowTab.tsx`. Head "The stages an order moves through, and what each is called." +
"Export" (CSV Status, Key, Where, Orders here now). Inner tabs **Stages** · **Naming**.

**Stages**: card "Stages and statuses", "＋ Add status" (disabled on server). Rows: colour swatch,
name, "Main line · position {n}" (first 7) or "Exception branch", "· {n} order(s) here now"; row
menu Move up / Move down / Edit / Delete (server: Edit only). Seed statuses (`data/org.ts:74-89`):
Search, WIP, Search QC, Typing, Typing QC, RTS, Upload | Sent, Hold, Doc Req, Fee Approval, Eff
Date, Clarification, Canceled. Server note: "The server owns these fourteen statuses. A name and
the pause and reason rules can be changed here; adding, deleting, reordering and colours stay
seed-side and are off while connected." Banner "A status in use cannot be deleted" / "Deleting a
status that live orders point at would orphan them, so the delete is refused with a count rather
than allowed."

- Status form: Name (required, "{n} already exists. Two statuses with the same name is how an order
  ends up in neither."), Colour (colour input, disabled on server; "Used on the board and in every
  status chip. Colour is never the only signal — the name is always shown beside it."). Server
  adds checkboxes "Pauses the turnaround clock while an order is here" and "Asks for a reason when
  an order moves here" + "The server keeps the name and these two rules. The colour stays in this
  browser’s seed data." Rules: seed `config` ("Changing the order statuses"); server
  `settings.workflow.manage`; BE `is_locked` statuses.
- Delete: in use → title "That status is in use", "**{n} orders are** sitting in {name} right now."
  / "Deleting it would leave those orders pointing at nothing. Move them first, then delete the
  status." / Close / "See them" (→ `/orders`). Unused → "Delete {name}?" / "Nothing is using it, so
  nothing breaks." / "Keep it" / danger "Delete". Observation: the in-use check is in the dialog
  only; `removeStatus` itself does not check (`domain/company/statuses.ts:57-62`), contrary to
  "rules are structural".

**Naming**: card "Names used across the product", "One name per concept, used on every screen and
every export. Renaming here renames it everywhere." (+ server: "Names of order statuses belong to
the server while it is connected: change them on the Stages tab."). Table Concept / Display name
(input, saves on blur; disabled on server for status-backed rows) / Short code / Used on. Rows
(`data/workflow.ts:11-17`+): Title search (Search, S), Second search check (Search QC, S.Q), Data
entry (Typing, T), Typing check (Typing QC, T.Q), Ready to send (RTS), Document request (Doc Req,
DR), Delivered (Sent, —). Rule `config` ("Renaming a workflow stage"); blank "A stage needs a
name." Amber banner: "“Sent” and “Completed” were two names for one thing" / "Reports counted 8,746
Completed while the board counted 8,747 Sent. There is now one name."

#### 4.2.7 Turnaround & SLA tab

`tabs/SlaTab.tsx`. Segmented control "SLA settings": **Client promise** · **Stage budgets** · **How
the clock runs** (`?sub=` picks the initial one). On the server, the last two are disabled as a
fieldset when settings are unreadable, with "The server could not be read for these settings, so
this tab shows the seed values and cannot be changed. Reload to try again." or "Your account cannot
view workflow settings on the server, so this tab shows the seed values and cannot be changed."

**Client promise (SLA rules)**:

- Head "Where due dates come from. Change a number here and every new order moves with it." +
  "＋ Add rule".
- Server note: "The check for products promised faster than they take is off while the server is
  connected: the server does not hold how long each product takes, so it cannot say which are
  under-promised."
- Under-promise banner (seed): "{n} product(s) is/are promised faster than it takes/they take" /
  "{id} ({name}) needs about {h}h, … — but it has/they have no rule, so it inherits/they inherit
  the {h}h fallback." / "Either add a rule for it/them or accept that the due date will be wrong
  from the moment the order arrives." + "Add a rule".
- Assumption callout "These hours are defaults" / "They are not your client commitments yet.
  **Replace them with what you have promised each client** — every due date is only as right as
  this table."
- Card "Turnaround by client and product" ("most specific rule wins"): Client (fallback greyed),
  Product, Turnaround (number input 1–336 seed / 1–720 server, "hours", saves on blur), Applies to
  ("anything without a specific rule" or "{client} orders for {product}"), "Remove" or "the
  fallback". Empty "No turnaround rules, so no order can be given a due date. Add a rule with ＋ Add
  rule." Note "The last row is the fallback and cannot be removed — every order needs a turnaround,
  even one from a client you have no rule for."
- Add rule: Client, Product ("Any product — covers everything for this client" or "{id} — {name}"),
  Turnaround (hint "A client × product rule beats a client × Any rule, which beats the fallback.";
  "A turnaround between 1 and {max} hours."; duplicate "{client} · {product} already has a rule.
  Edit its hours in the table instead of adding a second one — two rules for the same pair is how a
  due date becomes unpredictable."). Toast "{client} · {product} — {h}h".
- Remove: "Remove this rule?" / "**{client} · {product}** is promised in {h}h. Without it, those
  orders fall back to {fallback}h." / "Keep it" / danger "Remove".
- Rules: seed `config` ("Changing turnaround and SLA settings"); "A promise needs some hours in
  it."; seed caps at 336; "The default promise stays — every order needs one."; server "A promise is
  between 1 and 720 hours.", "That rule is not on the server, so it cannot be changed here.", needs
  `settings.workflow.manage`.

**Stage budgets** (`StageBudgets.tsx`):

- Assumption "The 50/11/25/10/4 split is a default, not a measurement" / "The shares follow how the
  work reads, not how long it takes. **Take a week of finished orders and measure how long each
  department held them** — the median is your split. Until then every checkpoint below is the right
  shape but not yet your numbers."
- Blue banner "A client promise of 24 hours is not a Search department promise of 24 hours" / "If
  Search finishes in the 23rd hour, {Search QC}, Typing, {Typing QC} and {RTS} have one hour between
  them — which is not a schedule, it’s a hope. Splitting the clock gives each department its own
  checkpoint, and lets the system say an order is unrecoverable at hour 11 instead of hour 23."
- Card "Share of the clock": select "Which products this split applies to" ("Default — every
  product without its own split" / "{pr} — its own split"); per stage (Search, Search QC, Typing,
  Typing QC, RTS) a 0–100 slider + number "%" + hours on a 24 h promise. Total row: ok "The split
  accounts for the whole clock" / "Every hour of the working window belongs to a department."; under
  "{d}% unallocated" / "Unallocated time is time nobody owns — the checkpoints will be looser than
  they look."; over "{d}% over" / "The stages promise more time than the clock has. Checkpoints past
  the deadline are meaningless." Server: edits are a draft with "Save split" (disabled unless 100%),
  "Discard", "Unsaved change" / "The server only saves a split that adds up to 100%"; toast "Split
  saved". Seed saves each change.
- "Buffer held back at the end" (0–50 %, blur; "The buffer is a number from 0 to 50."), hint "The
  stages divide the remaining {100−b}%. Without a buffer the last upload lands on the deadline
  itself, and any hiccup is a breach." + "% · on a 24h order that is {h} of slack before the client
  is let down".
- "＋ Give a product its own split" (first product without one; toast "{pr} now has its own split")
  or "Remove this override" + "{pr} orders would fall back to the default split" (toast "{pr} falls
  back to the default split").
- Card "What each department must hit": "Cumulative, measured from when the order arrived. Shown for
  a 24-hour promise[ on a {pr}]." Table Department / Its slice / Done by, Buffer row, "24h". "The
  same split on other promises": rows 4h (rush), 24h, 48h, 72h × stage "done by". Note "Because the
  split is a percentage, a 4-hour rush is governed by the same setting as a 72-hour full search.
  Watch the rush row: {Search QC} gets {h}. If that is unrealistic, a rush needs its own split rather
  than a smaller slice of the same one."
- "What this catches right now" table (numbered, row → order): Order, Client (+ product), Stage, Why
  it is flagged (bad: "The stages still to run need {h} and only {h} remains — short by {h}"; warn:
  "Past its {stage} checkpoint"), Deadline (due chip). Empty "No open order has missed a
  departmental checkpoint. Raise a share above and this list will fill — it is computed, not
  stored." Note "Every one of these was knowable hours ago. Without stage budgets none of them is
  visible until the client deadline itself passes."
- Server notes: "The holidays could not be read from the server, so they are not shown. Reload to try
  again."; "{n} split(s) by tier (priority or rush) exist on the server. They are applied to orders
  but not editable here yet."
- Rules: seed shares 0–100 "A share is a number from 0 to 100."; server `settings.workflow.manage`
  ("Changing stage budgets"); "That product is not on the server."

**How the clock runs** (`ClockRuns.tsx`):

- Card "How the clock runs", three segmented choices with live hints:
  - Clock starts: "When the email arrives" ("Starting at arrival is stricter and matches what the
    client experienced.") / "When the order is created" ("Starting at creation forgives the gap
    between the email landing and someone opening it — and hides it from your own reporting.").
  - Runs: "24/7 including weekends" ("You advertise weekend work, so the clock should not stop on
    Saturday.") / "Business hours only" ("A Friday 4pm order now waits out the weekend: a 4-hour job
    lands Monday at noon. Check that is what you sell.").
  - Deadline stated in: "Eastern (client)" ("Both are shown everywhere; this picks which one is the
    promise.") / "IST (team)" ("The team reads its own clock, but the client’s breach is judged in
    theirs. Stating it in IST invites an argument you will lose.").
  - On the server only "Runs" is live; the other two are disabled with "… The server does not store
    this yet, so it stays as shown."
- Server extras: Business day start/end time ("Times are in {zone}.") and Working days checkboxes
  ("The clock stops outside these days.") in business-hours mode; Buffer (0–50 %); At-risk threshold
  (1–100 %, "An order is flagged at risk once this share of its time has gone."; "The at-risk
  threshold is a number from 1 to 100."). All save on blur/toggle; disabled while a save is pending.
- Note: business hours "In business hours mode deadlines skip nights, weekends and US client
  holidays. India staff holidays never move a deadline." else "In 24/7 mode the clock never stops.
  Switch to business hours and deadlines skip nights, weekends and US client holidays, while India
  staff holidays still never move a deadline."
- Card "Pause the clock while waiting on the client": one checkbox card per status (server:
  non-terminal statuses) — "time here is not counted" / "counts against the SLA". Server note "Each
  status keeps its own setting. A change here applies to the next move into or out of that status."
  Unreadable: "The statuses could not be read from the server, so which of them pause the clock is
  not shown and cannot be changed. Reload to try again." / no view: "Your account cannot view
  workflow settings on the server, so which statuses pause the clock is not shown." Note "A paused
  order still shows on the board — it just stops burning the promise." + warning "Nothing is
  paused, so time spent waiting on the client counts against you."
- **Holidays** (server only with view; `Holidays.tsx`): heading "Holidays", two cards: "US client
  holidays" ("The clock does not run on these days in business hours mode, so deadlines move past
  them.") and "India staff holidays" ("Staff are away. These days affect who is available, never
  when an order is due."). Rows: date (mono), name, "Remove". Empty "No us client holidays are
  set." / "No india staff holidays are set." (observation: lower-cased "us"/"india"). Add: date
  (limited to last year … two years ahead), name, "＋ Add". Validation "A holiday needs a date and a
  name."; "Holidays are kept from {first} to {last}. Pick a date in that range."; BE "That day is
  already a holiday in this calendar." Needs `company.manage` ("Changing holidays"). Toasts "{name}
  added/removed".
- Card "What this produces": ✓ "A due date on every order" / "Computed at creation from client,
  product and arrival time — never typed by hand"; ✓ "Past due and due-within-4h counts" / "On the
  dashboard and in the sidebar badge"; ✓ "Age in stage" / "So an order sitting 11 hours in {Doc Req}
  is visible before it is late"; ✓ "On-time reporting that means something" / "Measured against a
  promise, not a feeling".

#### 4.2.8 Payroll tab (settings)

`tabs/PayrollTab.tsx`, `tabs/ServerPayrollSettings.tsx`. Chosen by `ServerScreen` (needs
`payroll.view` on the server).

**Seed** (needs `pricing`; else "⊘ Payroll settings decide every salary, and show what this month’s
payroll comes to, so they need the “pricing” capability — the same one the payroll register needs.
Ask a company admin to change your role if you should see them."). Intro "One set of rules, applied
to every payslip. Change a number here and the whole register moves — nothing is stored per person
except the CTC." Each number saves on blur ("That needs a number of zero or more." / "That cannot be
left blank."; needs `pricing` "Changing the pay settings"):

- Salary structure: Basic as a share of CTC % ("The labour codes require at least 50%. Below that
  the structure is not compliant, and PF and gratuity are understated."), House rent allowance % of
  basic, Gratuity provision % of basic. Banner below: red "Basic is below the 50% the labour codes
  require" / "Every payslip produced at this setting understates PF and gratuity. Raise it before the
  next run." or green "Basic at {n}% meets the 50% wage rule."
- Statutory: Provident fund % of wage, PF wage ceiling ₹, ESI employee share %, ESI gross limit ₹,
  Professional tax ₹ a month. Checkbox "Contribute PF on the full basic" / "Rather than capping at
  the ₹{ceiling} wage. More generous, and more expensive — ₹{erpf} becomes roughly ₹{full} a month."
- Where the state levy applies: Professional tax state; Salary credited on (1–28).
- What the current settings produce: Gross this month, Employee deductions, Net payable, Employer PF,
  Employer ESI, Gratuity provisioned; "Recomputed as you change the settings above, across all {n}
  people. If a change here looks wrong, it will look wrong on {n} payslips."
- Assumption "Tax slabs are the new regime as notified for FY 2025-26 — it is now FY {…}".

**Server**: loading "Loading payroll settings from the server."; error "Payroll settings could not
be read from the server / Reload to try again." Fields (local draft, one "Save settings"): Basic %,
HRA %, Gratuity %, Salary credited on day, Contribute PF on the full basic; Professional tax state,
Days basis (calendar / fixed), Fixed days (20–31), Overtime is paid on (Gross / Basic), Standard day
(240–720 min), Leave encashment divisor (20–31), Encash unused leave when someone leaves. Validation
(`domain/payroll/payroll.map.ts:258-272`): "Name the state professional tax is paid in.", "Fixed days
is a whole number from 20 to 31.", "A standard day is between 240 and 720 minutes.", "The encashment
divisor is a whole number from 20 to 31.", "{What} is a percentage from 0 to 100, with at most two
decimals.", "The salary credit day is from 1 to 28." Preview card "What these settings would
change — {month}": Net payable now / with these settings / Change in net pay / Change in cost to the
company + "Worked out by the server across {n} people for {month}, using the same rules as a real run.
Saving does not touch a run that is already approved." (needs `payroll.manage`: "Previewing a change
needs the “payroll.manage” capability."). Card "Statutory rates to confirm" lists unconfirmed rates
with "Confirm" ("These rates were set up as defaults. Have your accountant confirm each one before
anyone is paid on it."). Toast "Payroll settings saved".

### 4.3 `/onboard` — Add a company

`OnboardingPage.tsx`. Needs `people`. Entry: switcher "＋ Add a company".

- "← Back" (to `/dash`), header "Add a company" / "A separate workspace. Staff, orders, clients,
  counties and quality data are private to it."
- Card "The company": Company name (placeholder "Cascade Abstract"), Home state (all US states "PA —
  Pennsylvania"), Plan (Starter · 4 seats / Professional · 8 seats / Professional · 12 seats; "Seats
  can change later; the plan sets the ceiling."). Banner "A workspace is created on the server, which
  is not connected yet. Nothing typed here is saved and no company is added." Button "Create the
  workspace" **always disabled**.
- Card "What happens next": steps 1 The company (Name, home state and the plan it starts on.) · 2
  People (Invite the first admin and the department leads.) · 3 Counties (The places it can take work
  in — intake validates against this.) · 4 Products (What it sells, at what fee, against what
  turnaround.). Step 1 is "now".
- It is not a wizard; nothing advances. Real provisioning is platform-only (§4.5).

### 4.4 `/staff/$personId` — Person detail

`features/configure/people/detail/`. No route gate: any signed-in person can open any id; fields are
gated per section (`personDetail.ts:33-41`):

| Access | Who |
| --- | --- |
| personal (address, emergency contact, statutory/pay) | the person themselves, or `people` |
| performance (quality, stage timings) | themselves, `people` or `assign` |
| edit | `people` |

Entry: Staff table row, palette People group, avatars across the app. Unknown id → "That person is
not here" / "It may have been removed, or the link may be out of date." / "Nothing matches that
reference." / "Back to staff".

**Header** (`PersonDetailPage.tsx:121-142`): back link "Staff" (to `/company?tab=Staff` with
`people`), else "Dashboard"/"My work"; title name; sub "{departments | no department} · {Role}".
Actions "In workload" (→ Reports › By staff, only if Reports visitable), "Edit details" (edit).

**Head card** (`PersonHead.tsx`): avatar, name, chips role (colour by role), availability or
"Disabled", standing chip (from quality vs peers), "You". Line "{departments joined ·}" or warning
"in no department — cannot be assigned anything", email, mobile. Right: "Edit details" + "Roles" or
"Changing this record needs the “people” capability." Banners: conflict "In a stage and its own QC"
/ "{Name} is in both Typing and {Typing QC}, so they could be asked to check their own typing.
Assignment blocks it order by order, but the pairing itself is worth a decision."; disabled
"Disabled — takes no new work" / "Their history stays exactly as it is. Everything below still
counts the work they did."

Tabs **Overview · Work · Quality · Access** (local state, not in URL).

**Overview** (`PersonOverview.tsx`):

- KPIs (click jumps tabs): Today (given; "given today, with {c} carried in — {load} of a {cap}
  target" or "of a {cap} target"), Completed ({pct}% of their day), On their desk (still to finish),
  Quality (average, "{n} ratings · {range}", or "—" + "a personal record — why it is not shown").
- Standing card (tinted by standing): chip, verdict, "Quality {x} against a team {y}; inside budget
  on {p}% of {n} stages where peers on the same stages manage {e}%." + "The detail".
- "Contact and emergency": Mobile, Email, [Address]; emergency card (red tint) "{name} — {relation}",
  number, "Called first if something happens here."; none → "**No emergency contact on record.**
  This is the field nobody misses until the day it is needed."; withheld → "Home address and
  emergency contact need the “people” capability. Ask a company admin if you should be able to see
  them."
- Statutory (seed): PAN, UAN — provident fund, ESIC number ("not on record" red), Aadhaar masked
  "XXXX XXXX 1234" + "Show", Bank "{acct} · {ifsc}"; note "Aadhaar shows its last four by default.
  Anything more should be a deliberate act, and in a real deployment a logged one." Server
  "Statutory and pay" (`PersonPay.tsx`): PAN, UAN, ESIC, Aadhaar, Bank account masked ("••••••••",
  "XXXX XXXX ••••") with "Show" (step-up, "Showing a sealed pay detail is logged against your name.")
  / "Hide"; IFSC, Account name, Tax regime (Old/New regime), Annual CTC "₹… · from {date}"; note
  "Sealed numbers stay hidden until you ask. Showing one asks you to confirm it is you and is written
  to the audit log." Needs `people.pay.view`; withheld text "Statutory identifiers and bank details
  need the “people” capability…"; error "The pay details could not be read from the server. Reload to
  try again."
- "Where they work": per department bar of today's stages "{n} today · 1 of {m}"; none → "No
  department, so the assignment engine can never pick them. Fix that." (or "Someone with the
  “people” capability can add one."). Note "A person in one department is a single point of failure
  for that stage on the day they are away."
- "Capacity": "{load} of {cap} today" bar (green with room, amber at target); "{c} carried in from
  earlier days and {g} given today. {r} more before the engine stops offering them work." or "At
  target, so the engine will not give them anything else today. Anything that needed them became an
  exception." + "Their target is set on their record, not by the department."
- "What they can be given" (only for Search/Search QC people, `PersonLevelCard.tsx`): Level select
  ("No level — takes anything" / "{Level} — {coverage}"), hint, coverage summary "Shared with {n}
  other(s) on {Level}. Widen the level and they all move together." + "Open the level" (→ `/assign`
  if visitable). Note "Levels apply to Search and Search QC only — the stages that need local
  knowledge. Typing and RTS work from what the searcher found." Editing needs the level editor
  capability; otherwise the refusal sentence is the hint and the select is disabled.

**Work** (`PersonWorkTab.tsx`): KPIs Stages today (opens day modal), and unless withheld: Inside
budget ({p}% vs "peers {e}%"), Median time used ("of the budget allowed"), Late orders they overran
(opens late modal). Card "Time against budget, by department — {range}" (bar: budget pale, median
solid; "· over on {o} of {n}"), note "Pale bar is the budget, solid is their median. Judged against
people doing the same stages, not against the whole company." Table "Today, stage by stage": #,
Arrived, Order (+product), Client, Stage, Status (Completed / On their desk), row → order. Empty:
unavailable "Nothing assigned today. They are {on leave|off shift}, so the engine passes them over
until they are available again." else "Nothing assigned today. The engine had work but did not need
them — widen their departments with Edit details if they should take more." Withheld: "Quality
scores, defects and stage timings are a personal record, shown to the person themselves and to
whoever holds “people” or “assign” — the ones who manage people or give out the work. Ask a company
admin if you should be able to see them."

**Quality** (`PersonQualityTab.tsx`): KPIs Quality, Defects (3 or below), Clean ("{p}% straight
fives"), Ratings they gave ("averaging {x}" / "not a QC role"); each opens a list modal. "Why marks
came off" (reason, count, "{n} times — a habit, not a slip") or "Every rating in this range was a
straight 5 on all three criteria."; "Every rating — {range}" table; none "No ratings in this range.
Either their work was not checked, or they do not do work that gets checked." "As a checker — {n}
ratings given": average vs team bar and calibration text ("They mark in line with everyone else…" /
"They mark **{d} higher** than the company average…" / "…**{d} lower**…") + "On a scale where almost
everything is a 5, who checks the work can matter more than who did it." Modals: day stages ("Their
target is **{n} a day**…"), late ("Only counted when **their own stage** was the one that overran…"),
checks (sample caveat "About a third of finished work is never rated…").

**Access** (`PersonAccessTab.tsx`): "Role" card (chip, description or "role no longer exists", ✓/·
list of every permission, "nobody holds this" for never) + "These come from the role, not from the
person. Change them under Company → Roles and everyone holding the role moves with it."; "Departments —
what they can be assigned" (✓ "eligible for automatic assignment" / "assigned by hand when needed" /
"not eligible") + "Department decides what work can reach them; the role decides what they can see
and do."

- Seed "Account" card: Daily target ("{n} stages — the engine stops offering work at this number"),
  Availability ("— the engine skips them entirely"), Active/Disabled, each with "Change"/"Re-enable"/
  "Disable" that all open the edit form. Note "Disabling keeps every rating and every hour they
  worked. Deleting a person would silently rewrite the reports they appear in, which is why it is not
  offered." (Observation: the Staff form *does* offer Remove on seed.)
- Server "Employment" card (`PersonLifecycle.tsx`, moves from `domain/people/lifecycle.ts`): status
  row (Active "Counted in capacity and eligible for assignment." / On notice "Still working, and will
  leave. Record the last day when it comes." / Left "Left {date} — {reason}. Their sign-in is off and
  their history is kept.") with "Re-enable"/"Back to active" when not active; sign-in row "Can sign
  in / Account {status}." or "No sign-in yet / An invitation goes to {email}." ("Add a work email,
  then invite them."). Controls: Role select; "Invite to sign in" (not left, no account; needs
  `auth.accounts.invite` and an email; step-up "Inviting someone into a role with more than the basic
  access"; toast "Invitation sent to {email}"); "Change role" (has account; step-up "Changing
  someone’s role"; toast "Role changed"); "Put on notice" (active only; modal with Reason, "A reason is
  required, so the record explains itself later."; toast "{Name} is on notice"); danger "Record
  leaving" (not left; modal with Last working day + Reason; "Choose the last working day.", "They
  cannot leave before they joined."; BE also "The last day cannot be in the future; put the person on
  notice until then.", `staff/rules.py:156-192`; toast "{Name} has left"). Note "Leaving turns the
  sign-in off, takes them out of every department and marks their open stages, future leave and loans
  for clean-up. Their ratings and hours stay in every report."

Server privacy rule: phone, address, birth date, emergency contact and personal email are blanked
unless the viewer holds `people.manage` or is that person (web `CLAUDE.md` invariant 3). On the backend,
decision 15 is settled by 36 (`backend/decisions/decisions-2026-11-07.md`): only `people.personal` holders see a staff member's personal details on the server.

### 4.5 `/platform` — Platform console

`features/platform/PlatformPage.tsx`. Public route (no tenant session needed); uses its own
platform session (`/platform/*` API). Rendered inside the signed-in shell if the visitor also has a
tenant session, else the auth shell (observation). Not in nav.

- Loading "Opening the platform area…".
- **Signed out**: header "Platform console" / "Platform staff only, with a passkey"; "Platform email"
  (autocomplete "username webauthn"); "Sign in with a passkey" ("Waiting for your passkey…"). No
  passkey support: "This browser cannot use passkeys, so it cannot sign in here." and the button is
  disabled. Errors "Enter your platform email." / "{message}" / "The passkey was not accepted. Try
  again." (BE "That passkey sign-in did not work; try again.").
- **Console**: header "Platform console" / "{name} · {email}", "Sign out". Card "Companies · {n}":
  Company (+slug), State (Active ok / Suspended warn), Plan, Seats "{used} / {seats}", Last active
  (IST) or "Never". Empty "No companies yet." or error message.
- Card "Provision a company": Company name, Company address name (slug, mono), First admin's name,
  First admin's email; "Provision company" ("Provisioning…"). Validation (`domain/platform/
  provision.ts`): "Give the company a name.", "The address name is 2 to 41 lowercase letters, digits
  or hyphens, not starting with a hyphen.", "Give the first admin a name.", "Enter the first admin’s
  email address."; BE "Another company already uses that name." Success clears the form and reloads
  the list (no toast).
- **FE/BE gap**: BE platform API also has company detail and change, suspend/reactivate, usage,
  jobs + retry, events, retention change, deletion mark/cancel/confirm, exports and download
  (`backend/.../tenants/router.py:141-228`), and starting a support session. None are on screen.

---

## 5. Redesign notes

### 5.1 Observed friction (observations, not decisions)

- Sign-out is two clicks through a full-page card; both the ⏻ and the account chip go there, and
  the account chip's label promises "switch who you are signed in as" in demo builds.
- `/security` is reachable only from the sign-out card; no nav, palette or top-bar entry.
- Company tabs and the SLA sub-tab are read from the URL only on load and never written back;
  deep links and back/forward do not follow tab changes. Person detail tabs and Security tabs have
  no URL at all.
- Company tab fields save on blur with toast-only refusals and no saved indicator; on a server
  account they still write only the seed (no server wiring), and the name is silently read-only.
- Staff table header order "Target, Today" vs content (load/target, availability) reads oddly;
  "Review rule" on the Typing/Typing QC banner goes to Reports.
- Roles: locked-role banner "This role’s name is fixed" contradicts the editable name field. The
  "Permissions" button depends on `all`, not `people`.
- `ServerScreen` refusal sentence is cut off ("…if you should be").
- Holidays empty text lower-cases "us"/"india".
- Export everything promises documents and quality history it does not export; `export` is never
  checked.
- Onboarding looks like a wizard but has one disabled button; Close workspace always refuses.
- Status delete in-use guard is only in the dialog.
- Seed alerts in the bell are not filtered by what the viewer can open.
- Login hero and brand ("Firstkey Title") differ from the in-app logo ("◧ Title CRM").
- The platform console renders inside the tenant shell when a tenant session exists.

### 5.2 What a redesign MUST preserve

1. **Capability gating** exactly as in §1.4, including the four `visibleNav` special cases, the
   `all`-only bottom-nav rule, and that the screen (not just the nav) refuses with the named
   capability.
2. **Refusal wording** patterns in §1.5: name the action, the capability, why the user lacks it,
   and who can fix it. Never hide a control without saying why when the page explains it today.
3. **Grant rules**: you cannot grant or remove a capability you do not hold; `override` is never
   grantable but stays visible; Company admin keeps `all`, `people`, `config`; Staff and Company
   admin cannot be deleted; deleting a role moves holders to Staff/default; at least one permission
   per role.
4. **Server vs seed honesty**: every field the server does not hold is disabled with its note while
   connected; unread slices disable writes with the "could not be read… Reload to try again." note;
   never mix seed data into a server screen.
5. **Step-up** on sensitive server writes (support access, reveal pay, invite into a role, change
   role, remove department/role), with Escape counting as cancel and one retry.
6. **Sign-in flow**: password → optional company choice → optional 6-digit email code (auto-submit,
   paste, 60 s resend, 10-minute code, "won’t be asked again on this browser"), `next` honoured only
   when visitable, rate-limit waits spelled out, forgot-password never reveals whether an account
   exists, link tokens read from the hash and stripped.
7. **Session safety**: lock when the server reports the session idle (30 min without a counted
   request; no browser timer, demo never locks) with password unlock and "Five wrong tries sign you
   out."; 5-device limit, 12 h absolute; sign-out broadcast across tabs; polling must not keep a
   session alive.
8. **Impersonation banner** always visible during a support session with operator, reason, end time
   and "End session".
9. **Keyboard**: the shortcut table, the per-person single-key switch (WCAG 2.1.4), Ctrl/⌘ K,
   typing/dialog suppression, skip link, focus moved to main on navigation and restored on modal
   close.
10. **Dual time zones** (ET + IST clock in the top bar; IST on security tables) and the company date
    format applied everywhere.
11. **Phone**: no sideways page scroll, 44 px bottom-nav targets, matrices scroll in their own box
    with the first column pinned, drawer with focus return.
12. **Personal-data gating** on the person page (personal vs performance vs edit), masked Aadhaar and
    sealed pay numbers revealed only on request.
13. **SLA semantics**: most specific rule wins (client × product > client × Any > fallback), the
    fallback is undeletable, splits must total 100 % on the server, buffer 0–50 %, US client
    holidays move deadlines, India staff holidays never do.
14. **Destructive confirmations** with their counts and consequences (remove staff/department/role/
    status/rule, close workspace typed-name confirm, sign out everywhere).
15. Explanatory copy (assumption callouts, "what this produces", standing and calibration notes) is
    product logic, not decoration: keep the meaning even if the layout changes.

### 5.3 Unresolved gaps

- No screens for: second-factor enrolment and sign-in (TOTP, passkey, recovery codes), change
  password, email change, sign-in policy, admin revoke of others' sessions, permission change
  preview/history and capability holders, audit entries (`/audit/entries`), company settings on the
  server, company export, platform tenant lifecycle and support-session start.
- Open decisions affecting these screens: 14 (notices to suspended companies), 15 (leads see staff
  personal details), 16 (support can read payroll) in `docs/open-decisions.md`.
