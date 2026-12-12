# Mobile: premium redesign

Owner's ask (2026-12-12): the screens and themes still don't look premium; research first, then rebuild.

## Decisions on top of the spec below

- Themes become Ink (default light, neutral, near-black primary), Clay, Forest and Night (dark, neutral, light primary). "Match my phone" pairs Ink with Night. Graphite is renamed Ink.
- Night uses a neutral near-black page (#0F0F11), surface #19191B, primary #EDEDEF on #111113.
- Radius stays 12 everywhere; only avatars and dots are round.
- Inter replaces the system font, weights 400, 500 and 600.

## Spec

Applies to `mobile/src/theme/tokens.ts`, `palettes.ts`, `ui/kit.tsx` and the screens. The single radius (12) stays. Contrast ratios below were computed.

### 1. Diagnosis

1. **Every block is the same box**: white card, 1px `#E7E2D8` border, ivory page. Nothing leads, so Overview reads as a form.
2. **Three pastel banners (red, yellow, blue) stacked on Overview.** Three colours shouting at once, one of them the blue the owner rejected.
3. **Numbers are small and coloured without cause.** "82" is red, "0 / 12" brown, "8 in now" green at 17px; the key figure (13 open orders) sits at 34px in a half-empty card.
4. **Flat type.** 12-13px labels, 15-17px values, one weight; uppercase section labels on every block feel like a settings page.
5. **Bordered key-value tables** (Employee code, Joined, Daily target) fill the profile before any insight.
6. **Rainbow avatars, stage dots and pills**: six hues per screen, none meaningful.
7. **A pill on every row.** "In since 9:54 AM" in green eight times is noise.
8. **By stage uses six full-width rows** (300px) to show six numbers.
9. **Dead space and a slab tab bar.** Overview and My work end in hundreds of pixels of empty ivory.
10. **Default-looking chart**: dashed target, labels on every bar, three-colour legend, red "?" stub.
11. **Inconsistent headers**: bold large titles on tabs, then a small regular "Kiran Rao" beside an orange arrow, repeated below as the name.
12. **Primary is overspent** on icons, meters, links, chips, bars and banners, so orange no longer means "act".

### 2. Typography

**Inter** (`@expo-google-fonts/inter`, not yet installed): `Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold` only. It has the best tabular figures of the candidates, stays legible at 13px, and is what Linear and Attio ship. No 700: hierarchy comes from size and tight tracking. Give each weight its own family name (Android ignores `fontWeight` on custom fonts).

| Style | Size / line | Weight | Tracking |
| --- | --- | --- | --- |
| display | 44 / 48 | 600 | -1.2 |
| largeTitle | 30 / 36 | 600 | -0.8 |
| title | 22 / 28 | 600 | -0.4 |
| figure (tiles) | 26 / 30 | 600 | -0.6 |
| headline | 17 / 22 | 600 | -0.2 |
| body | 16 / 22 | 400 | -0.1 |
| subhead | 15 / 20 | 400 | -0.1 |
| footnote | 13 / 18 | 400 | 0 |
| caption | 12 / 16 | 500 | 0.1 |
| sectionLabel | 13 / 18 | 600 | 0 |
| tabLabel | 10 / 12 | 500 | 0.1 |

Section labels are sentence case in `textSecondary`; uppercase is removed everywhere. `fontVariant: ['tabular-nums']` on every number, time, count and order number. Numbers are `text` colour unless a threshold is breached.

### 3. Colour and themes

**Clay (default)**, Forest, Graphite, Night. "Match my phone" pairs Clay with Night. `info` blue is deleted; informational items use `surfaceMuted` + `textSecondary`.

| Token | Clay | Forest | Graphite | Night |
| --- | --- | --- | --- | --- |
| background | #F3F0EA | #F0F3EE | #F2F2F0 | #141311 |
| surface | #FFFFFF | #FFFFFF | #FFFFFF | #1E1D1A |
| surfaceMuted | #ECE8E0 | #E7ECE6 | #E9E9E6 | #282622 |
| border | #E6E1D8 | #DDE3DC | #E2E2DE | #33312C |
| text | #1C1A17 | #141C17 | #17171A | #F1EEE8 |
| textSecondary | #55504A | #4A564F | #505056 | #BDB8AE |
| textMuted | #6E6860 | #657069 | #6A6A71 | #9A958B |
| primary | #A8481F | #1B6249 | #17171A | #E8956F |
| textOnPrimary | #FFFFFF | #FFFFFF | #FFFFFF | #1A120D |
| primarySoft | #F6E6DD | #DFEEE6 | #E9E9E6 | #3A261C |
| primarySoftText | #7E3413 | #0F4A36 | #17171A | #F4B99C |

| Status (solid / soft / text) | Light themes | Night |
| --- | --- | --- |
| success | #1F7A4D / #E3F1E9 / #14593A | #5CC489 / #17301F / #9BE0B6 |
| warning | #B56A00 / #FBEFD9 / #7A4B00 | #E5AC4D / #3A2B12 / #F3CD8A |
| danger | #C0321F / #FBE9E6 / #96231A | #F0806B / #40201A / #F8B5A7 |

Contrast: text on surface 14.5-17.9; textSecondary 7.7-8.5; textMuted 5.2-5.7 on surface, 4.6-6.2 on background; textOnPrimary 5.8 / 7.3 / 17.9 / 7.9; soft/text pairs all above 6.5. Two rules: on `surfaceMuted` use `textSecondary`, not `textMuted` (4.3 in Forest); light warning solid (4.2) is for fills and dots, never text.

Stage hues stay, but only as an 8px dot or chart segment. Change `search` from blue #4A6FA5 to slate #5B6472 (Night #A3ABB8).

### 4. Surfaces, elevation, spacing

- **Light: tonal contrast plus one soft shadow, no card borders.** `boxShadow: '0 1px 2px rgba(28,26,23,0.06), 0 0 0 0.5px rgba(28,26,23,0.06)'` (supported on RN 0.88).
- **Night: no shadow**, 1px `border` on cards.
- Raised (sheet, tab bar, sticky action bar): `0 8px 24px rgba(28,26,23,0.12)`; Night `rgba(0,0,0,0.5)`.
- Dividers: hairline `border`, inset to the text edge (16, or 68 with avatar).
- **Radius 12 everywhere**: cards, buttons, inputs, chips, sheets, bar tops. Pills are 24 high, so 12 is a full pill within the rule. Round: avatars and dots only.
- Spacing: 4, 8, 12, 16, 20, 24, 32, 40. Gutter 20. Card padding 16 (hero 20). Section gap 28; label to card 10; card to card 12.
- Rows: 60 (avatar, two lines), 52 (single), 44 (key-value). Minimum touch 44.

### 5. Components

- **Header.** Tab roots: largeTitle left, 32px avatar top right opening More. Past 44px of scroll it cross-fades to a centred 17/600 title with a hairline. Subtitle is the date in `textMuted`; the greeting goes (staff home excepted). Pushed screens: back chevron in `text`, title appears only once the hero name scrolls away.
- **Tab bar.** Floating, 64 high, inset 12, `surface`, raised shadow. Icons 24: outline `textMuted` inactive, filled `text` active, plus a 4px primary dot. Badge: 16px danger circle.
- **Hero metric card.** One per home, padding 20: caption, display number, one supporting line, then a meter or 48px chart. Pressable, chevron top right.
- **Stat tiles.** Two per row, height 92: caption, figure, optional delta ("+4 vs yesterday") in success/danger text.
- **Grouped list.** One card, inset hairlines; label outside above with count and a "See all" link in `textSecondary`.
- **Attention card** (replaces banners). One white card, "Needs attention", up to three 52px rows: 8px dot (danger, warning, neutral), sentence, right-aligned count in headline, chevron. No tints. Hidden when empty.
- **Chips.** Height 36, 14 padding, subhead 500. Unselected: `surface` with card shadow. Selected: `text` fill, `surface` label. One row only; team filter moves to a filter button in the search field that opens a sheet.
- **Segmented control.** Height 36, `surfaceMuted` track, `surface` thumb inset 2 with shadow, sliding on a spring.
- **Status.** Default is dot plus footnote text ("In since 9:54"). Pills (24 high, soft fill, caption 600) only for exceptions: Late, Missing punch, On hold, Overdue. One per row at most.
- **Avatars.** 32 / 40 / 64, all `surfaceMuted` with `textSecondary` initials. No per-person colours. Presence: 10px dot bottom right (success in, warning late).
- **Meters.** 6px, `surfaceMuted` track, `text` fill; warning or danger when breached. Attendance uses four segments with 2px gaps.
- **Charts.** Bars 20 wide, top radius 12; `text` at 85%, warning for late, `surfaceMuted` for missing, today in primary. No bar labels or legend: tapping a bar updates the figure above. Target is a solid 1px `border` line with a caption. Sparklines: 1.5px `textSecondary`, 4px primary end dot.
- **Empty states.** 40px outline icon, headline, one footnote line, optional secondary button.
- **Buttons.** 52 / 44 / 36. Primary: `primary`. Secondary: `surfaceMuted` with `text` label (replaces outline). Destructive: `dangerSoft` with danger text. One primary per screen; disabled is `surfaceMuted`, never washed-out primary.
- **Bottom sheets.** `surface`, 36x4 grabber, padding 20, title style heading, overlay black 40% (Night 60%), primary above a ghost Cancel.

### 6. Screens

- **Sign-in.** Stack from 30% height: 48px primary app mark, largeTitle "Title CRM", subhead "Sign in to your workspace". Inputs 52 high with 13/600 labels. Demo hint in a neutral card at the bottom; "Borassus Infotech" caption footer.
- **Overview (admin/manager).** (1) Hero "Open orders 13", "3 due in the next 4 hours", one 12px stacked stage bar with a two-column dot legend; this replaces the By stage list. (2) Needs attention. (3) 2x2 tiles: Received, Sent, Late, On time with target delta. (4) Team today: segmented meter and four figures. (5) Departments, three rows with mini meters. (6) Recent sign-ins, admin only, five rows. Managers get 1-5 scoped to their team.
- **HR Today.** Hero is attendance: display "9", "of 11 expected in", segmented meter. Then Needs attention (approvals, missing punches, late). Then one "Exceptions" list merging Late, Not in yet and Away, replacing four cards. Then Leaving soon, and two sparkline tiles: on-time rate, average hours.
- **Staff My work.** Current-order hero on `surface` (not pink): "Working now · 42m", order number in title, address, five-step meter, due time in headline, 52 primary button. Then "0 of 12 finished" with a 56px ring. Next up rows: stage dot, order number, county and client, due time right; overdue in danger text.
- **Orders list.** Search with filter button, stage chips, sticky groups (Overdue, Due today, Later). Row 68: order number, one-line address, due time and stage on the right. Swipe: Assign, Hold.
- **Order detail.** Order number as largeTitle, address, five-dot stage stepper. Tiles: Due, Assignee, Client, Time spent. Activity timeline. Sticky bar with the one action for the current stage.
- **People.** Summary under the title ("8 in · 2 late · 2 not in"). Rows 60: avatar with presence dot, name, role; plain time on the right, pill only for Late or On leave.
- **Person profile.** Hero: 64 avatar, name, role, status, then Call / Email as 44 secondary buttons. The key-value table becomes a collapsed "Details" row at the bottom. **Performance**: three tiles with sparklines and target deltas, hours chart, time-by-stage stacked bar. **Attendance**: 7 or 30 day dot grid, then the day list with pills for exceptions only. **Sign-ins**: day-grouped timeline, device and IP on one footnote line; the yellow explainer becomes a caption. **Activity**: the same timeline with order links.
- **Approvals.** Per card: avatar, name, age; type as a caption (not a blue pill); headline request; dates; reason as plain `textSecondary` text. Decline secondary and Approve primary, 44 high, equal width. Swipe to approve or decline. Punch mismatch is a warning pill.
- **Sign-in log.** Segmented All / In / Out; sticky day headers; rows 60 with time in tabular body and "In"/"Out" as dot plus caption. IP moves to a detail sheet.
- **Time.** Hero: running timer in display, "Clocked in at 10:38", seven-day bars, one 52 button (Clock in primary, Clock out destructive). Below: week list, leave balance tiles, Request leave.
- **More.** Profile card first; grouped lists with bare 22px `textSecondary` icons; "On the web for now" items merge into one muted row; Sign out as a danger-text row in its own card.
- **Appearance.** "Match my phone" as a switch. Four 96x128 previews drawn from real tokens in one row; selected gets a 2px `text` outline and check; applies with a 200ms cross-fade.

### 7. Motion and touch

- **Press.** Rows fill `surfaceMuted` in 80ms. Cards and tiles scale to 0.98 (spring, damping 20, stiffness 300). Buttons 0.97.
- **Haptics.** Selection: tabs, chips, segmented control, chart bars. Light impact: primary buttons. Success: approve, clock in/out. Warning: decline, destructive confirm.
- **Transitions.** Native stack push. Sheets on a spring (damping 28, stiffness 320) with drag to dismiss. Title collapse driven by `useAnimatedScrollHandler` over 0-44px.
- **Data.** Hero numbers count up over 400ms on first mount. Meters and bars grow over 350ms, staggered 30ms. Approved cards leave with `FadeOut` and `LinearTransition`.
- **Loading.** Layout-shaped skeletons pulsing at 900ms; spinners only inside buttons. Honour Reduce Motion: fades only.

## Update: the Claude app look (2026-12-12)

The owner asked for the look of the Claude phone app. Changes on top of the plan above:

- Duet becomes the default theme: background #0D0D0D, panels #212121, text #F2F2F2, coral accent #EB8A5E used only for status lines, unread dots and menu icons. Night is replaced by Duet; a saved Night choice opens as Duet.
- Every palette gains `accent` and `accentSoft`.
- Cards keep one radius (22). Controls, header and tab bar become pills.
- A floating pill header replaces the large title; stack screens get a round back button beside it.
- A floating pill tab bar with icons only replaces the system tab bar.
- Body text is 17pt, gutter 16.
