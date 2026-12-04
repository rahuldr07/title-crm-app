# Overview and Inbox redesign

Owner, 4 Dec 2026: "enhance the overview ui similar to this" (reference screenshot: tinted figure tiles with an icon square, Needs and Stages side by side, Today's workload as a table, three Money tiles, Birthdays and anniversaries), "think better, use Fable, even the inbox page in orders". Design by Fable; owner answers below. Paths are relative to the repo root.

## Owner answers (4 Dec)

- Last card: work anniversaries only, from the public `joined_on`. No birthdays on the server path (born_on stays private).
- Open value, Delivered this week and Busiest clients stay, redesigned to fit (owner: "both can be better").
- Sent today detail: "N this week" (no backend change).
- Intake address: one small sans line, always visible, with a copy button.

## A. Overview (server path, `web/src/features/production/dashboard/ServerDashboard.tsx`)

Top to bottom:

1. Head unchanged (`Overview.tsx:13-17`); button "+ New order".
2. Four figure tiles, now above Needs:

| Tile | Icon / tint | Value | Detail | Link |
|---|---|---|---|---|
| Open orders | list / blue | `d.open_orders` | "`throughput.received_today` received today" | `/orders` |
| Due in 4 hours | clock / plain | `d.due_within_4h` | at-risk line as now | `/orders?pill=due-soon` |
| Sent today | check / green | `throughput.delivered_today` | "`delivered_week` this week" | none |
| On time, 30 days | target / amber | `pctText(ot.pct)` | "Target: N%" | Reports › Turnaround |

3. Two cards, 1fr 1fr (stack under 1080px):
   - **Needs your attention**: a Card with CardHead wrapping the `Needs` list; each count in a 36px blue-soft square tile; link on the right. `needsOf` unchanged; empty state inside the card.
   - **Open orders by stage**: `BarList` over `d.department_load`; label a coloured `<Status code>` chip named from `x.name` (today `stageName(x.code)` leaks raw codes like "search_qc", `ServerDashboard.tsx:75`); no "orders across people" sub-line; `valueSub` "N late" from a new backend field `DepartmentLoad.late_orders: int` (count of running orders in that department with `due_at < now`, `backend/src/titlecrm/modules/reports/queries.py` near the department load counter); footer `waitingNote`. Link "Open the board".
4. **Today's workload**: full-width card, link "See each person" → `/team?tab=load`. Plain semantic table: S.No. · Department · Available staff · Assigned work · Can take more. Source `useServerCapacity` → `serverLoad` → `deptLoad` (`web/src/domain/assignment/loadRows.ts`). Rows in `d.department_load` order with its names, joined by department code (so "doc_req" never leaks and empty departments still show). Available "`inn` of `all`"; Assigned `loadText(load, target)`; Can take more "N more tasks" / "Full" / "Nobody available". Loading and failure notes as today. Hidden without `assign`. Under 640px the table becomes ListItem rows.
5. **Money** (only when priced), link "Open billing":
   - Row 1, three tiles from `d.money.billing` with the seed path's wording and links (`MoneyGlance.tsx`): Ready to bill (`unbilled_amount`, "N orders · N clients", blue) → Billing › Unbilled; Outstanding payments (`owed`, "Across all unpaid invoices", plain) → Billing › Who owes what; Past the payment due date (`overdue`, "N invoices", amber when > 0) → same. Hidden when `billing` is null.
   - Row 2, two cards 1fr 1fr: **Order value** (two figures side by side in one card: "Open orders $406.85 · fees on orders still open" and "Sent this week $18.00 · since Monday") and **Busiest clients · 30 days** (top clients as compact rows: name, code · N orders, revenue right-aligned in tabular mono, a thin bar of revenue share under each row; link "Open clients").
6. **Work anniversaries this week**: last; computed in the browser with `celebrationsWithin` (`web/src/domain/people/celebrations.ts`) over staff with `joined_on`; anniversaries only on the server path; hidden when none. The seed path keeps its birthdays card.

Drop: "Room today" list, the nth-child rainbow on this page.

**Tile look without touching other Kpi users:** `Kpis` gets `variant?: 'tile'` (rendered `data-variant="tile"`); `Kpi` gets `tint?: 'blue' | 'plain' | 'green' | 'amber'` (`data-tint`). One DOM change in `Kpi.tsx`: wrap `{title}` in a `<span>` (invisible elsewhere, the label is flex space-between). All new CSS scoped to `.tf-kpis[data-variant="tile"] > .tf-kpi`: a two-column grid (`auto minmax(0,1fr)`), label `display: contents`, `.tf-metric__icon` at `grid-row: 1 / span 3` as a 36px rounded square, `--kt` from `data-tint`, a tinted 1px border. Value text stays ink; colour only via the existing `tone="warn"`. 2×2 under 1080px, one column under 640px.

The seed path (`DashboardPage.tsx`) uses the same pieces and layout where it has the data.

## B. Inbox (`web/src/features/production/orders/inbox/`), by impact

1. **Height**: one row under the tabs: Seg (Waiting / Created / Dismissed) left; right a text-13 line "Today: N automatic · N waiting" and a warning Chip "Automatic orders paused" when paused. Remove the "Done automatically today" ghost button (`InboxToday.tsx`); the Created segment is that list. Intake address: one text-13 sans line with copy button, no `font-mono` (`InboxHead.tsx`).
2. **Action bar on one row**: `[Create order ⏎] [Skip ↓] [Not an order]`, "1 of 11" right. "Order form (O)" moves to the review card head. Sheet gets `padding-bottom: var(--actions-h)` so the last rows never sit under the bar; a top shadow on the bar.
3. **Field rows match the order page**: one Card "Order details" with sub-line "Read from Order form p.1"; 32px rows like `OrderDetails.tsx`; a source chip only when the row's source differs from the head's; "Edit" becomes a pencil icon button shown on row hover/focus and always on touch; problem rows keep the warn tint, "Check" chip and open FieldFix; groups two-up at ≥40rem.
4. **Client name**: show the client's name (`c.n`), not its code (`useInbox.ts` prefers `c.dn`, which the server maps from `code`, `clients.map.ts`); the code is secondary text in the queue.
5. **Queue rows**: two lines (~52px): address truncated with the status chip right-aligned (Rush chip before it); line 2 "CSS · 4:28 AM ET · 1/2". Head one line: "11 waiting · rush first, then oldest".
6. **Review head**: h2 address + status chip; one meta line "client · from … · 4:28 AM ET · 1 of 2 in this mail · 2 attached"; the guidance sentence only when there is something to do.
7. **History**: a closed `<details>` "History · N steps", open by default only when a step failed or the draft has a problem; date printed once per day group, time per row; drop a `checked` line whose text repeats the previous one.
8. **Created / Dismissed**: same three columns, read-only card; bar keeps "Open order N" / "Bring back".

Keyboard unchanged: Enter, ↓/↑, j/k, O; focus lands on the first problem.

## Constraints

- Web only except `DepartmentLoad.late_orders` (additive; regenerate `contracts/openapi.yaml`, default 0 in the web schema).
- No code comments; mono only for money and counts; no new dependency; shared kit only.
- Both server and seed paths keep working.

## Approaches

1. Fable's design above, inside the shared kit with a scoped tile variant. Chosen.
2. Restyle `Kpi` globally. Rejected: 28 other screens move.
3. A new dashboard-only card component. Rejected: duplicates `Kpi`.
