# Mobile haptics

How the phone app should feel under the thumb. Built on 2026-12-12; still to be felt on a real iPhone and Android phone.

## Where it stands

- `expo-haptics` ~58.0.8 is installed and called directly in about 20 places (buttons, the drawer, Team, assign, petty cash, time, chat, orders, approvals, theme picker).
- There is no shared helper, no way to turn it off, no feedback when an action fails, and nothing on the sign-in lock, pull to refresh, the tab bar or the chart.

## Rules

1. One feeling per meaning, used the same way on every screen.
2. At most one haptic per action. A press that starts work does not buzz again on the way; the result does.
3. Only for something the person did. Background refreshes, new data and incoming messages stay silent.
4. Never on scrolling, typing, or opening a plain screen or sheet.
5. Off on web, off when the person turns it off, and quiet when iOS has system haptics turned off (the OS does this for us).

## The seven feelings

| Name | What it means | iOS | Android |
| --- | --- | --- | --- |
| `pick` | Changed a choice: tab, filter, checkbox, segment, day | selection | `Segment_Tick` |
| `press` | Pressed a main button that starts something | light impact | `Virtual_Key` |
| `firm` | A bigger commit: give out all, approve many, long press menu | medium impact | `Gesture_Start` |
| `done` | It worked: saved, assigned, sent for approval, clocked in | success | `Confirm` |
| `careful` | Something to look at: rejected, put on hold, a danger sheet opened | warning | `Long_Press` |
| `failed` | It did not work: wrong code, save failed, offline | error | `Reject` |
| `edge` | Hit a limit: chart zoom at fit or max, list pulled to refresh | rigid impact, soft | `Clock_Tick` |

## Where each one goes

- **Sign-in and lock:** wrong code or failed Face ID / fingerprint `failed`; unlocked `done`.
- **Tab bar:** switching tabs `pick`. Tapping the open tab to scroll up: nothing.
- **Pull to refresh (Home, Orders, Inbox, Time, Chat, Team):** `edge` when the refresh starts.
- **Orders:** filter chips `pick`; Reassign pill opens the sheet with no haptic; assigned `done`; assign failed `failed`.
- **Order detail:** stage moved on or finished `done`; put on hold `careful`; note saved `done`.
- **New order draft:** saved `done`; missing fields on save `failed`.
- **Mailbox intake:** turned into an order `done`; dismissed `careful`.
- **Team:**
  - Tabs and day arrows `pick`; tiles that filter `pick`.
  - To give out: each checkbox `pick`; "Give out N" `firm`; finished `done`.
  - Given out: swap to someone else `done`.
  - Full chart: zoom reaching fit or the 400% limit `edge`; double tap zoom `pick`.
- **Approvals:** approve `done`; reject `careful`; approve all `firm` then `done`.
- **Petty cash:** sent `done`; Face ID or fingerprint confirm failed `failed`.
- **Time:** clock in or out `done`. Going past the daily hours `careful` once is not built yet.
- **Chat:** send `press`; long press a message `firm`; pick a reaction `pick`.
- **Settings:** theme, toggles `pick`; sign out sheet opening `careful`.
- **Any action that fails** (the server says no, or the phone is offline): `failed`, once, from one place.

## How it is built

1. `src/ui/haptics.ts` exports `feel(name)`. It maps the seven names to the calls above, skips web, skips when the setting is off, and ignores a second call within 80 ms.
2. Replace the 20 direct `expo-haptics` calls with `feel(...)`, then add the missing places in the list.
3. A "Vibration" switch in More, under App, on by default, saved on the phone.
4. Failed actions: the `QueryClient`'s `MutationCache` calls `feel('failed')` on every failed mutation, because every mutation is started by a press. A mutation that runs by itself sets `meta.quiet`.
5. Lint: forbid importing `expo-haptics` outside `src/ui/haptics.ts`.

## Testing

Haptics only work on a real phone, so the web screenshots cannot show them. Check on one iPhone and one mid-range Android phone in a development build, using the list above as the checklist. Android motors vary, so if `Segment_Tick` is too faint on the test phone, fall back to the selection call for `pick`.
