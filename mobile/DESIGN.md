# Title CRM mobile: design spec

React Native, Expo SDK 58, Expo Router. Tokens are in `tokens.ts` (`light`, `dark`, `space`, `layout`, `radius`, `type`, `shadow`). Token names below are written as `palette.text`, `space[4]`, `type.body`.

The palettes follow the web Reference layout: navy primary `#1F4E8C`, page `#F7F9FC`, white cards with 18pt corners, and its own dark set (`#0A111D` page, `#111A2B` card, `#86ACEB` primary).

## Roles

The tab bar and home screen follow the role, from `roleKind` in `src/auth/access.ts`:

- **Staff**: My work, Orders, My time, More.
- **Manager** (runs orders): Overview, Orders, Team, Approvals, More.
- **HR** (people and attendance): Today, People, Approvals, My time, More. Today is the attendance board: who is in, late, not in yet, away, missing punches and who is leaving.
- **Admin** (manager plus roles or audit): as Manager, plus recent sign-ins on Overview and Sign-in activity under More.

A person's profile has Performance, Attendance, Sign-ins and Activity. App sign-in and sign-out times come from the audit log, so only people with `audit.view` see them; everyone else sees attendance punches there.

## Shape and colour

Shapes follow the Claude app: cards and panels share one radius, 22 (`radius.card`); buttons, chips, search, fields, segmented controls, the header and the tab bar are pills (`radius.pill`); avatars and dots are round. Cards have no border; on light themes they carry a soft `shadow.card`. The header is a floating pill with the screen icon in an `accentSoft` circle, the title, and a status line in `accent` for what needs the user; the tab bar is a floating pill with icons only and the active tab in its own pill. Themes are Duet (default: near-black with grey panels and a coral `accent`), Ink, Clay and Forest; "Match my phone" uses Ink and Duet. The reasoning and the per-screen plan are in `plans/mobile-premium.md` at the repository root.

## 1. Principles

1. **One column, one job per screen.** Gutter is `layout.gutter` (16). Sections are separated by `layout.sectionGap` (32), cards inside a section by `layout.cardGap` (12). No side-by-side panels on phones.
2. **Today first.** Every home screen answers "what do I do now" in the first 300pt: the Now card for staff, the late and unassigned counts for leads.
3. **One primary action per screen.** A single filled `primary` button. Everything else is `secondary`, `ghost`, or lives in a bottom sheet.
4. **Sheets, not pages, for actions.** Anything that asks a question (hold reason, QC score, leave request, filter) opens a BottomSheet over the current screen. Navigation pushes are for reading.
5. **Colour carries meaning only.** Surfaces are neutral. Colour appears in three places: the primary button, stage chips, and status tones (late, waiting, done). No gradients, no decorative fills, no emoji.
6. **Figures read like figures.** Money and counts use `type.figure` or `type.figureSmall` with tabular numerals (`fontVariant: ['tabular-nums']`), right-aligned in rows.
7. **44pt minimum touch target** (`layout.touch`). Small visuals (chips, dots) get `hitSlop` to reach it.
8. **Light and dark are equal.** Never hard-code a hex in a component. In dark mode, depth comes from `surface` vs `surfaceRaised` and a 1px `border`, not from shadows.
9. **Inter, Dynamic Type respected.** Inter at 400, 500 and 600 (`fonts`, `familyFor` in `tokens.ts`); the kit's `fontStyle` picks the family from the weight. `allowFontScaling` stays on; cap at 1.3x for chips and tab labels only.
10. **Quiet motion.** `motion.fast` (120ms) for press states, `motion.base` (200ms) for content changes, the spring for sheets. Honour Reduce Motion by replacing slides with fades.

## 2. Navigation shell

- **Tab bar**: height `layout.tabBarHeight` (56) plus bottom safe area, background `palette.tabBar`, top hairline `palette.border`. Icon 24pt, label `type.caption`. Inactive `palette.tabIcon`, active `palette.tabIconActive`. Unread count is a 18pt `danger` badge on the icon.
- **Tabs follow the web `barFor` rule**, capped at four plus More:
  - Staff: My work, Orders, Chat, My time, More (My pay moves into More).
  - Leads: Overview, Orders, Chat, Approvals, More (Team moves into More).
  - A tab the role cannot see is dropped; More always stays.
- **Headers**: large title (`type.largeTitle`, left, 16pt gutter, 8pt below the safe area) that collapses on scroll to an inline `type.headline` centred in a 44pt bar with a `palette.background` fill and hairline. Detail screens start collapsed with a back chevron.
- **Pull to refresh** on every list and home screen.

## 3. Components

### Button
Height 52 (`lg`, default for primary actions), 44 (`md`), 36 (`sm`, inline only, with hitSlop to 44). Radius `radius.control` (12). Label `type.button`. Primary is `primary` fill; secondary is `surfaceMuted` with `text`; ghost is `text` with no fill. Pressed scale 0.97. Optional 20pt leading icon with `space[2]` gap.

| Variant | Fill | Label | Border |
|---|---|---|---|
| primary | `primary` | `textOnPrimary` | none |
| secondary | `primarySoft` | `primarySoftText` | none |
| outline | `surface` | `text` | 1px `borderStrong` |
| ghost | transparent | `primary` | none |
| danger | `danger` | `textOnDanger` | none |
| dangerQuiet | `dangerSoft` | `dangerText` | none |

States: pressed uses `primaryPressed` / `dangerPressed` or `opacity.pressed` plus scale 0.98; disabled uses `opacity.disabled` and shows the reason as `type.footnote` `textMuted` under the button; busy swaps the label for a spinner and keeps the width. Full width inside cards and sheets. Light haptic on primary press.

### ListRow
Min height `layout.rowHeight` (52), with an avatar `layout.rowHeightAvatar` (60), compact `layout.rowHeightCompact` (44). Leading slot is a bare 21pt icon in `textSecondary` or an Avatar; title `type.body` weight 500 over subtitle `type.footnote` `textMuted`; trailing value in `textSecondary`, plain status text, or a chevron in `borderStrong`. Separator is a hairline inset to the title's left edge, absent on the last row. Rows sit grouped inside a Card with zero padding.

### Card
Background `surface`, radius `radius.card` (12), padding `layout.cardPad` (16), no border, `shadow.card` (Night: 1px `border`, no shadow). One **hero** card per screen (padding `layout.heroPad`, a `type.display` figure). A **tinted** card uses `surfaceMuted`. Section labels sit above cards in sentence case, `textSecondary`, with an optional text-link action.

### Pill / StatusChip
Height 24, radius `radius.chip` (12), horizontal padding `space[2]`, label `type.caption` at weight 600. Fill is the tone's `soft`, label its `text`. Optional 6pt leading dot in `solid`.

| Stage | Tone key | Short label |
|---|---|---|
| Search | `stage.search` (blue) | S |
| Search QC | `stage.searchQc` (violet) | SQC |
| Typing | `stage.typing` (teal) | T |
| Typing QC | `stage.typingQc` (pink) | TQC |
| Ready to send | `stage.rts` (amber) | RTS |
| Sent | `stage.sent` (green) | Sent |
| On hold / waiting | `stage.hold` | Hold |
| Cancelled | `stage.cancelled` | Cancelled |

Status tones outside stages: `success` (approved, on time), `warning` (due soon, pending), `danger` (late, declined), `info`, neutral (`neutralSoft` / `neutralText`). Each uses its `Soft` fill and `Text` label. Never put white text on a `solid` chip; solids are for dots and meters.

**Due label** is text, not a chip: `type.footnote` weight 600 in `dangerText` (late), `warningText` (under 2h), `textMuted` (later). Wording follows the web: "Late by 2h", "Due in 45m", "Due Fri 6:00 PM IST".

### Segmented control
Height 36, track `surfaceMuted`, radius `radius.control`, 2pt inner padding. Selected segment: `surface` fill, radius 12, `shadow.card`, label `type.subhead` weight 600 `text`. Unselected: `textMuted`. Two to four segments, equal width. Thumb slides in `motion.base`. Past four options, use a filter chip row instead.

### BottomSheet
Background `surfaceRaised`, top radius `radius.sheet` (12), `shadow.sheet`, scrim `overlay`. Grabber 36x4, `borderStrong` at 40% opacity, 8pt from top. Content padding `space[4]` sides, `space[5]` top, bottom safe area plus `space[4]`. Title `type.title`, optional one-line `type.subhead` `textMuted` under it. Snap points: content height (default) and 92% for forms with a keyboard. Actions pinned at the bottom: primary full width `lg`, then a ghost "Cancel". Drag down or scrim tap dismisses unless the form is dirty, in which case a confirm appears.

An **action sheet** is the same sheet holding compact ListRows (44pt) with a leading icon; destructive rows use `dangerText` and sit last after an 8pt gap.

### EmptyState
Centred in the free space, max width 280. 48pt line icon in `textMuted` inside a 72pt `surfaceMuted` circle; `space[4]`; title `type.headline`; `space[1]`; one sentence `type.subhead` `textMuted`; optional secondary `md` button `space[5]` below. Say what is true and what to do: "Nothing waiting on you" / "New work appears here when a lead assigns it."

### Avatar
Sizes 24, 36, 44, 64. Circle. Initials in `type.caption` (24), `type.subhead` weight 600 (36, 44), `type.title` (64). Fill is a stage-hue `soft` picked by a hash of the name, text is the matching `text`. Presence dot 10pt, `success` fill, 2pt `surface` ring, bottom right. A stack overlaps by 8pt, shows three at most, then "+2".

### KPI tile
Card with padding `space[4]`, min height 96. Label `type.footnote` `textMuted` on top; value `type.figure`; optional detail `type.footnote` below (tone colour when it carries a state). Tiles sit in a two-column grid, gap `space[3]`. One hero tile may span both columns and add a 6pt Meter. A tile is tappable when it filters a list; then it shows a 16pt chevron top right.

**Meter**: 6pt high, radius 12, track `meter.track`, fill `meter.done`; fill turns `success` at 100%.

### Section header
`type.footnote` at weight 600, `textMuted`, sentence case (not uppercase), left aligned at the gutter. Optional count after the label in `textMuted` weight 400, optional ghost `sm` action on the right ("See all"). `space[8]` above, `space[2]` below.

### Search bar
Height 44, radius `radius.control`, fill `surfaceMuted`, no border. 18pt magnifier in `textMuted` at `space[3]`, input `type.body`, placeholder `textMuted`, clear button when filled. On focus: 2px `ring` border, and a ghost "Cancel" slides in on the right. Debounce 250ms. Lists put it directly under the large title and it scrolls away with content.

### Swipe actions
Full-row swipe, action panel revealed under the row, each action 76pt wide with a 22pt icon over a `type.caption` label. Trailing (swipe left) holds the constructive or primary move; leading (swipe right) holds the secondary one. A full swipe past 60% of the width fires the first action with a medium haptic. Fills: approve / done `success`, decline `danger`, assign / move `primary`, hold `warning`; labels use the matching on-colour (`textOnPrimary`, `textOnDanger`, or `surface`). Every swipe action is also reachable by long-press menu and on the detail screen. Destructive swipes never fire on full swipe; they open a confirm sheet.

### Smaller pieces
- **Filter chip**: height 36, radius 12, padding `space[3]`, `type.subhead`. Off: `surface` with `shadow.card`, `text`. On: `text` fill with `background` label. Optional count after the label. Haptic tick on press.
- **Attention card**: one card titled "Needs attention" with a row per item, a red, amber or grey dot, a count and a chevron. It replaces stacked banners. Pills are kept for exceptions only (late, rush, returned).
- **Note** (returned / hold reason): `surfaceMuted` fill, info icon, `textSecondary`, radius 12.
- **Text field**: height 52, radius `radius.control`, `surface` fill, 1px `borderStrong`; focus border in `text`; error 2px `danger` with `type.footnote` `dangerText` below. Label above in `type.label`.
- **Toast**: floats 12pt above the tab bar, `text` fill with `background`-coloured label (inverted), radius 12, `shadow.float`, 3s, one optional "Undo" action.
- **Skeleton**: `skeleton` blocks matching the final layout; no spinners on first load.

## 4. Screens

### 4.1 Sign in
Background `background`, no card. Content column max `layout.maxContentWidth`, vertically top-weighted (starts 64pt under the safe area) so the keyboard never covers fields.

**Step 1, credentials**
1. Logo mark 40pt, then `space[6]`.
2. "Sign in" in `type.largeTitle`; under it the company name in `type.subhead` `textMuted`. `space[8]`.
3. Email field (keyboard `email-address`, `textContentType="username"`), `space[4]`, Password field (`textContentType="password"`, show/hide eye 44pt in the field).
4. `space[6]`, primary `lg` "Continue", full width. Disabled until both fields have content.
5. `space[4]`, ghost `md` "Forgot password" centred.
6. Errors appear as a danger Banner above the fields ("Email or password is not right"); fields keep their values.

**Step 2, code**
Pushes in from the right; back chevron returns to step 1 with the email kept.
1. "Enter your code" in `type.title`; one line `type.subhead` `textMuted`: "From your authenticator app" (TOTP) or "Sent to m•••@borassus…" (email code).
2. `space[6]`, six cells, each 48 wide by 56 high, gap `space[2]`, radius `radius.control`, 1px `borderStrong`, digits in `type.title` tabular. Active cell has the 2px `ring`. One hidden input with `textContentType="oneTimeCode"` and `keyboardType="number-pad"`; paste fills all cells; the sixth digit submits.
3. `space[6]`, primary `lg` "Verify" (shows busy on auto-submit).
4. `space[4]`, ghost row: "Use a recovery code" and, for email codes, "Send again in 0:30" (disabled with a countdown, then active).
5. Wrong code: cells shake once (skip under Reduce Motion), clear, and `type.footnote` `dangerText` appears under them.
6. After success, offer Face ID / fingerprint unlock in a sheet, once.

### 4.2 Home for staff: My work
Large title "My work"; trailing header item is the Avatar 36 (opens More). Scroll content, top to bottom:

1. **Punch strip** (only when not punched in): warning Banner "You have not punched in" with a ghost `sm` "Punch in" that deep-links to My time.
2. **Now card** (tinted Card, fill `band`):
   - Row 1: StatusChip for the stage, due label right-aligned.
   - `space[2]`; order number in `type.code` `textMuted`.
   - Borrower / file name in `type.title`, two lines max.
   - Address and county, state in `type.subhead` `textSecondary`; then client and product code in `type.footnote` `textMuted`.
   - If returned from QC: a Note with the reviewer's reason, `space[3]` above.
   - If started: a running timer in `type.figureSmall` tabular with "Working since 10:42" in `type.footnote`.
   - `space[4]`; primary `lg` with the step's own label ("Start search", "Finish typing", "Mark sent"); under it a row of two equal `md` buttons: outline "Open order" and ghost "More" (sheet: Pause, Put on hold, Ask lead in chat). QC steps show "Open and rate" as the primary.
   - Empty: EmptyState inside the card, "Nothing in hand", with a secondary "Take next" when the queue has work.
3. **Today's target** (Section header "Today"): one hero KPI tile spanning both columns: label "Finished today" (or "Checked today" for QC), value "7 / 12" in `type.figure`, Meter, detail "5 to reach target" in `warningText`, or "Target reached" in `successText`. Without a target, show the count alone.
4. **Next up** (Section header with count): Card of ListRows, up to five, then "See all". Row: stage chip leading (short label, 40pt wide), title = file name, subtitle = county, state · client, trailing = due label. Swipe left: "Start" (`primary`), only when nothing is in hand. Tap opens the order.
5. **Waiting** (Section header with count): same row; subtitle is the wait reason ("Waiting on client: missing legal description"), trailing "3d" age in `textMuted`. Swipe left: "Resume". Collapsed to three rows.
6. Bottom padding `space[8]`.

### 4.3 Home for leads: Overview
Large title "Overview"; under it a Segmented control: Today / This week.

1. **Needs you** Banner stack (only when non-zero), each tappable: "6 orders unassigned" (`warning`), "3 late" (`danger`). They open Orders with that filter applied.
2. **KPI grid**, two columns:
   - Hero (spans two): "Due today" value, with a stacked segment Meter (done `meter.done`, on track `meter.safe`, at risk `meter.risk`, late `meter.late`) and a four-item legend in `type.caption`.
   - Tiles: In progress, Late (`dangerText` when over zero), Unassigned, Sent today, On hold, QC returned.
3. **By stage** (Section header): Card of five compact rows, one per stage: 8pt stage dot, name, count right-aligned in `type.headline` tabular, then a thin proportional bar (4pt, stage `solid`) under the row. Tap filters Orders by stage.
4. **Team now** (Section header, "See all" goes to Team): horizontal scroller of 120pt-wide mini cards: Avatar 44 with presence, first name `type.subhead` weight 600, "3 in hand" `type.footnote`, "5 / 12" target with a Meter. People absent today are dimmed and show "On leave".
5. **Approvals** preview: one ListRow "4 requests waiting", chevron, opens the Approvals tab.

### 4.4 Orders list
Large title "Orders"; header trailing "+" (leads only, opens New order sheet).

1. **Search bar**: placeholder "Order number, name, address, county".
2. **Filter chip row**, horizontal scroll, `space[2]` gap, `space[3]` under the search bar; sticks under the collapsed header. Order: a leading "Filters" chip with a sliders icon and active count (opens the full filter sheet: client, state/county, product, assignee, due range, sort), then quick chips: Mine, Late, Due today, Unassigned (leads), then one chip per stage with its count. Stage chips, when on, use that stage's `soft` / `text` instead of `primarySoft`.
3. **Result line**: "128 orders" `type.footnote` `textMuted` left; sort label right as a ghost `sm` ("Due soonest").
4. **Order card** (Card, `layout.cardGap` between cards, FlashList):
   - Row 1: order number `type.code` `textMuted` left; due label right.
   - Row 2: file / borrower name `type.headline`, one line.
   - Row 3: address, county, state in `type.subhead` `textSecondary`, one line.
   - Row 4 (`space[3]` above): **Stage dots** on the left; on the right, the assignee Avatar 24 plus first name `type.footnote`, or an outline "Unassigned" pill in `warningText`.
   - A 3pt left edge bar in `danger` marks a late order; `stage.hold.solid` marks on hold. No other decoration.
   - Client and product code go at the end of row 1's left group when width allows: "FKT-2026-243 · Dixon · FS".
5. **Stage dots**: five 10pt circles, 6pt apart, joined by a 1pt `border` line. Done = filled `stage.sent.solid`; current = filled with that stage's `solid` and a 3pt `soft` halo; upcoming = `surface` with 1.5pt `borderStrong`; skipped = dash. The current stage's short label follows in `type.caption` using the stage `text`.
6. **Swipe**: left reveals "Assign" (leads, `primary`, opens the person picker sheet) or "Start" (staff, own order); right reveals "Hold" (`warning`, opens the reason sheet). Long-press opens the same actions plus "Copy order number".
7. **Empty**: with filters, "No orders match" and a secondary "Clear filters"; without, "No orders yet".

### 4.5 Order page
Collapsed header: back chevron, order number centred in `type.headline`, trailing "..." (sheet: Copy number, Edit details, Reassign, Put on hold, Cancel order, each shown only when permitted).

**Sticky head** (stays pinned, `background` fill, hairline when content scrolls under):
- File / borrower name `type.title`, two lines max, with a 44pt copy button.
- Address `type.subhead` `textSecondary`; then "Client · product · county, state" `type.footnote` `textMuted`.
- `space[3]`; **stage track**, full width: five 24pt circles on a 2pt line, short labels under each in `type.caption`, the worker's Avatar 24 overlapping the current circle; same done / current / upcoming rules as the dots. Tapping a circle opens a sheet with who did it, when, time taken, and QC score.
- Due label on the right of the name row.
- On scroll the head compresses to one line: name (`type.headline`) plus the current StatusChip and due label, 52pt tall.

**Waiting band** (when on hold): Note directly under the head with reason, who is being waited on, and age; ghost `sm` "Resume".

**Segmented control** under the head, `space[4]` margins, sticky with it: Work / Details / Activity / Chat. Swiping horizontally moves between segments.

- **Work**: eyebrow ("Your step", or "Where it is" when view-only) in `type.footnote` `textMuted`; step title `type.headline`; one explanatory line `type.subhead`. If returned, a Note with the QC reason and defects. Then inputs for the step when needed (delivery details, file upload row, QC score picker with five 44pt score buttons, defect list). "Next: Typing, Ravi K." in `type.footnote` shows what the move leads to.
- **Details**: grouped Cards of compact rows, label left in `textMuted`, value right in `text`: Order, Property, Client, Charges (leads / billing only; amounts right-aligned tabular, total in `type.headline`).
- **Activity**: timeline. 8pt dot on a 1pt `border` rail, actor and verb in `type.subhead`, time in `type.footnote` `textMuted`; stage moves show a small StatusChip.
- **Chat**: the order's thread, same layout as 4.7 with the composer.

**Primary next-move button**: a bottom action bar pinned above the safe area on the Work segment. `surface` fill, top hairline, padding `space[3]` vertical and `space[4]` horizontal. One primary `lg` with the step's label ("Start search", "Finish and send to QC", "Pass", "Mark sent"). When the step has a second real choice, a 50pt square outline button sits to its left and opens an action sheet (Pause, Return to typing, Fail with reason, Put on hold). If the move is blocked, the button is disabled and the reason shows above it in `type.footnote`. Leads with nothing to work see "Assign" as the primary. Moves that need a reason or a score open a BottomSheet form; success shows a toast with "Undo" where the server allows, and a success haptic.

### 4.6 Chat list
Large title "Chat"; header trailing compose icon (person picker sheet). Search bar, then a Segmented control: All / Direct / Orders.

Row (72pt): Avatar 44 (people) or a 44pt `surfaceMuted` rounded square with a document icon (order threads); title `type.headline` weight 600 when unread, 400 when read; last message one line in `type.subhead` `textMuted`, prefixed "You: " for own; trailing column has time in `type.footnote` and, when unread, a 20pt `primary` count badge. Order threads show the order number as title and the file name before the snippet. Swipe left: "Mute"; swipe right: "Mark read". Empty: "No conversations yet".

### 4.7 Chat thread
Header: Avatar 24 plus name (people), or order number plus a StatusChip (orders); tapping it opens the person or the order.

- Inverted FlashList, gutter `space[4]`.
- **Bubbles**: max width 78%, radius 12, padding `space[3]` horizontal and `space[2]` vertical, `type.body`. Mine: `primary` fill, `textOnPrimary`, right. Theirs: `surfaceMuted` fill, `text`, left; in group and order threads, sender name in `type.caption` `textMuted` above the first bubble of a run and Avatar 24 beside the last.
- 2pt between bubbles in a run, `space[3]` between runs. Day separators centred in `type.caption` `textMuted`.
- Time shows under the last bubble of a run (`type.caption` `textMuted`); own messages add "Sent" / "Read". Failed sends show `dangerText` "Not sent. Tap to retry".
- **System lines** (stage moves, assignments) are centred `type.footnote` `textMuted`, no bubble.
- **Order references** in text render as a tappable inline pill (`primarySoft`).
- **Composer**: pinned above the keyboard, `surface` fill, top hairline. 44pt attach button, multiline field (min 40, max 120, radius 12, `surfaceMuted` fill, `type.body`), 44pt circular send button in `primary` that appears when there is text. Long-press a bubble: sheet with Copy, Reply, and (own, recent) Delete.

### 4.8 My time
Large title "My time"; subtitle line under it with today's date in IST, `type.subhead` `textMuted`.

1. **Punch card** (tinted Card, `band`):
   - Top row: state label in `type.footnote` weight 600 ("Not punched in", "Working", "On break", "Day closed"), shift hours on the right in `type.footnote` `textMuted`.
   - Elapsed time or current time in `type.figure` tabular, centred; under it "Punched in at 9:32 AM" in `type.subhead`.
   - **Location row** (44pt, 20pt pin icon, text `type.subhead`), one of:
     - Checking: spinner, "Checking your location" (`textMuted`).
     - Inside: "At office, Greamspet" (`successText`).
     - Outside: "420 m from office" (`warningText`), ghost `sm` "Refresh". Punch stays possible only if policy allows, labelled "Punch in remotely" and it asks for a reason in a sheet.
     - Permission off: "Location is off" (`dangerText`), ghost `sm` "Open settings".
     - Weak signal: "Accuracy is low (about 150 m)" (`warningText`), "Try again".
   - Primary `lg`: "Punch in" / "Punch out" (punch out is `outline`, to make ending the day deliberate; it confirms in a sheet showing hours worked). Secondary `md` "Start break" / "End break" appears while working. Disabled while location is checking, with the reason beneath.
   - Late mark: a `warning` chip "Late by 12 min" beside the state label.
2. **This month** (Section header): three KPI tiles in one row (three columns here, value in `type.figureSmall`): Present, Leave, Late marks. Under them a month strip: seven-column grid of 32pt day cells with a 6pt dot (present `success`, leave `info`, late `warning`, absent `danger`, holiday `textMuted`); today has a 1.5pt `primary` ring.
3. **Leave balances** (Section header, action "Ask for leave"): horizontal scroller of 132pt cards, one per leave type: name `type.footnote` `textMuted`, days left in `type.figureSmall`, "of 12" in `type.footnote`, Meter.
4. **Requests** (Section header with count): Card of ListRows. Title = kind and span ("Casual leave, 14 to 15 Dec"), subtitle = days and reason, trailing = status chip (Pending `warning`, Approved `success`, Declined `danger`, Cancelled neutral). Swipe left on Pending: "Cancel" (confirm sheet). Tap opens a detail sheet with the approver's note.
5. **Ask for** sheet (from "Ask for leave" or a floating "+" above the tab bar): action sheet of Leave, Correct a punch, Swap a shift, Loan; each opens a form sheet at 92% with date range picker, half-day toggle, reason field, live "2 days, 6 left after this" line, and primary "Send request".

### 4.9 My pay
Large title "My pay". Month switcher directly under it: chevrons either side of "November 2026" in `type.headline`, 44pt targets; swiping the summary card also changes month.

1. **Payslip summary** Card:
   - Label "Net pay" `type.footnote` `textMuted`; amount in `type.figure` tabular with the rupee sign in `type.figureSmall` `textMuted`. An eye button (44pt) masks all amounts as dots; masked is the default on open.
   - Status chip: Paid on 1 Dec (`success`), Processing (`warning`), Draft (neutral).
   - `space[4]`; a single 8pt split bar: earnings share in `meter.done`, deductions in `meter.risk`, with a two-item legend showing both totals.
   - `space[4]`; outline `md` "Download payslip" (PDF via share sheet).
2. **Earnings** (Section header): Card of compact rows, label left, amount right in `type.callout` tabular; last row "Gross" in `type.headline` over a hairline.
3. **Deductions**: same pattern (PF, ESI, professional tax, loan instalment, late deductions); total row.
4. **Attendance this period**: one row of facts in `type.footnote`: "Paid days 26 · Leave 1 · Loss of pay 0".
5. **Loans** (when any): Card with outstanding amount in `type.figureSmall`, "4 of 10 instalments paid", Meter, next deduction date. Ghost "Ask for a loan" opens the request sheet.
6. **Past payslips**: ListRows by month with net amount trailing; tap loads that month above.

### 4.10 Approvals
Large title "Approvals"; tab badge shows the pending count. Segmented control: Leave / Attendance / Loans / Payroll (only kinds the role may approve; a single kind shows no control). A filter chip row beneath: Pending (default), Decided.

**Approval card** (Card, one per request):
- Row 1: Avatar 36, name `type.headline`, role and team `type.footnote` `textMuted`; request age right-aligned.
- Row 2: what is asked, `type.body`: "Casual leave, 14 to 15 Dec (2 days)" / "Punch correction, 9 Dec, in at 9:30" / "Loan, ₹20,000 over 10 months".
- Row 3: their reason in `type.subhead` `textSecondary`, three lines max.
- Row 4 (context, `type.footnote` `textMuted`): "6 days left after this" / "2 others off that day" / "No open loans". This is the line that makes a decision possible without opening anything.
- Row 5: two equal `md` buttons: dangerQuiet "Decline" and secondary "Approve".

**Swipe**: right to approve (`success` panel, check icon), left to decline (`danger` panel). Approve fires on full swipe with a medium haptic and a 5s toast "Approved. Undo". Decline never fires directly; it opens a sheet asking for a reason (required), then "Decline request". The card slides out in `motion.base` and the list closes the gap. Buttons and swipe do the same thing; VoiceOver exposes both as custom actions.

Long-press enters multi-select: checkboxes appear, a bottom bar offers "Approve 3". Bulk decline is not offered.

Empty: "All caught up", "New requests appear here."

### 4.11 More
Large title "More". Top: profile Card, tappable: Avatar 64, name `type.title`, role and employee ID `type.subhead` `textMuted`, chevron.

Grouped Cards of ListRows (leading 24pt icon in a 36pt `surfaceMuted` square, chevron trailing), with Section headers matching the web menu groups. A group with no permitted items is omitted; a group left with one item joins the first group, as on the web.

1. (no header) the role's items that did not fit the tab bar: My pay (staff) or Team (leads), Counties.
2. **Business**: Clients, Billing.
3. **People**: People, Team time, Payroll, Hiring.
4. **Office**: Petty cash, Reports.
5. **Me** (leads only, since staff have these in tabs): My time, My pay.
6. **App**: Appearance (sheet: System / Light / Dark), Notifications, Face ID unlock (switch), Settings (admins).
7. Last, alone: "Sign out" row in `dangerText`, no icon tile, confirm sheet.

Footer: version and build in `type.caption` `textMuted`, centred, `space[6]` above the safe area.

## 5. States, accessibility, platform notes

- **Offline**: a neutral Banner under the header, "Offline. Showing saved data." Actions that write are disabled with that reason; punch in/out queues and shows "Will send when back online" only if the server accepts late punches.
- **Errors**: inline danger Banner at the top of the affected card with "Try again"; never a blocking alert for a failed load.
- **Contrast**: body text on surfaces is at least 7:1 in both themes; `textMuted` at least 4.5:1; chip `text` on `soft` at least 4.5:1. Do not use `textMuted` under 12pt.
- **Screen readers**: every row reads as one element ("Order FKT-2026-243, Smith, Typing, late by 2 hours, assigned to Ravi"). Stage dots have one label, not five. Swipe actions are also `accessibilityActions`.
- **Android**: same layout; ripple replaces the pressed fill, system back closes sheets first, tab bar and header heights unchanged, `elevation` from `shadow` applies in light mode only.
- **Tablets and large phones**: content column capped at `layout.maxContentWidth` (560) and centred; KPI grid goes to three columns above 600pt width.
- **Haptics**: light on primary press and segment change, medium on a full swipe, success / error notification on a completed or refused move. None on scroll or navigation.
