# Order page: one details card

Owner, 3 Dec 2026: "this UI can be better, redesign it". Owner picked direction 1 of three (Fable review).

## Why

The order page shows the same facts twice from two sources. "Search details" (`ServerOrderEdit.tsx`) is the order record and is editable; "Order fields" (`OrderDetails.tsx`) is what the client's form said and never changes. After an edit, Order fields still offers the old parcel or file number with a copy button, so staff can paste a stale value into a county site. Around it: four wordings for an empty value, a copy icon plus a "Form p.1" chip on every row, the due date three times, notes collapsed ~900px down, and bottom cards that reorder themselves when one opens.

## Goals

- One card, "Order details", is the only place the order's facts are shown. Its values are the order record's when the server has it, and the form's otherwise (seed path). An order typed in by hand (no form) still shows the card from the record alone.
- Rows, in three groups plus instructions:
  - Order: Client, Client file no., Product, Received, Effective date
  - Property: Address, County, Parcel no., Legal description
  - People: Buyers, Sellers, Lender
  - Client instructions
  - No "Speed and due" row (the header already shows due).
- "Edit details" sits in this card's head, with the same permission and refusal text as today; the edit dialog is unchanged.
- Provenance: the card head's sub-line says where the values were read ("Read from Order form p.1", from the most common source). A row carries a chip only when it differs: a different page or document, "Only in the email", or "Changed since the form" when the record's value differs from the form's. Pointing at or focusing a row still lights its source in the side panel, as now.
- Copy: one copy button per row with a value, in one right-hand column; none on empty rows.
- Empty values read "Not given" everywhere. The one exception, "Left for the searcher to find", stays because it tells the searcher to act. No instructions reads "None".
- No monospace for file numbers, parcel numbers or the order number (`web/CLAUDE.md` section 5 keeps mono for money and counts).
- Below the card, one column in a fixed order: Notes and activity (open by default), County links, Charges, From the mail. No card moves when another opens.

## Non-goals

- No new tab in the document panel (direction 2) and no page tabs (direction 3).
- No "Open recorder" link on the County row; County links stays its own card.
- No new keyboard shortcut. Backend and API are unchanged.

## Constraints

- Web only, inside the existing `shared/ui` kit; no new dependency; no code comments.
- Both paths keep working: server orders and seed orders.

## Approaches

1. **One details card, everything stacked.** Chosen: it removes the stale-value hazard with the smallest change and touches no shared kit piece.
2. **Same as 1, plus Notes as a tab in the document panel.** Notes would stay visible, but it changes the shared `DocDock`, and notes and the form could not be seen together. Kept for later if staff ask.
3. **Tabs under the title.** The cleanest look, but notes and county links go behind a click, which slows the daily copy-and-paste loop.

## Left to the builder

- The exact chip wording for a different page ("Form p.2", "Email").
- How the record's address parts join into one line.
- The empty sub-line when the order has no form ("Typed in by hand").
