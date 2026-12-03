# Order details card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the order page's "Search details" and "Order fields" cards with one "Order details" card, and stack the cards below it in a fixed order with notes open.

**Architecture:** `OrderDetails.tsx` becomes the single facts card. It takes the server detail (when there is one) as the value source and the client form (when there is one) for provenance and the fields the record lacks. `ServerOrderEdit.tsx` keeps the edit dialog and exports what the card head needs to open it. `OrderDetailPage.tsx` renders the card once and replaces the dense grid with a one-column stack.

**Tech Stack:** React 19, TypeScript, the `web/src/shared/ui` kit, Tailwind classes as the surrounding code uses them.

**Spec:** `docs/superpowers/specs/2026-12-03-order-details-card-design.md`

## Global Constraints

- Web only. No backend or contract change, no new dependency, no code comments (root `CLAUDE.md`).
- One phrase for an empty value: "Not given". The exception "Left for the searcher to find" stays. No instructions reads "None".
- No `font-mono` and no `mono` on file numbers, parcel numbers or the order number in the meta line (`web/CLAUDE.md` section 5).
- Both paths must work: a server order (`real` set; `page.detail` is a `WireOrderDetail`) and a seed order (no server detail; the form only). A server order typed in by hand has no form and still shows the card.
- Edit details keeps today's permission check (`orders.edit`), its refusal texts and the edit dialog unchanged.
- Commit message: one short imperative line, no AI tag.

## Review Focus

- A server order whose parcel or file number was edited after intake: the card shows the edited value, its copy button copies the edited value, and the row says "Changed since the form".
- A server order typed in by hand (no form): the card renders from the record, with no chips, and Edit details works.
- A seed order (no server detail): the card renders from the form, exactly as Order fields did, minus "Speed and due".
- A row pointed at or focused still lights its source in the document panel; a row with no source does not throw.
- Opening Charges or County links does not move Notes and activity.

---

### Task 1: One Order details card and a fixed stack

**Files:**
- Modify: `web/src/features/production/orders/detail/OrderDetails.tsx`
- Modify: `web/src/features/production/orders/detail/ServerOrderEdit.tsx`
- Modify: `web/src/features/production/orders/detail/OrderDetailPage.tsx` (the meta line about L166-171; the cards about L264-276)
- Modify: `web/src/features/production/orders/detail/OrderActivity.tsx` (`defaultOpen`)
- Modify: `web/scripts/journeys.mjs` and any test that names "Search details" or "Order fields"
- Docs: the order page paragraph in `web/CLAUDE.md`, if it names the two cards

- [ ] **Step 1: Make the card.** Change `OrderDetails` so it takes `{ form: OrderForm | null; detail: WireOrderDetail | null; set; lit; onPoint; edit: ReactNode }` and renders one `Card id="order"` titled "Order details". Its head carries `edit` as the action and a sub-line: "Read from <most common source tag>", or "Typed in by hand" when there is no form.
  - Rows: Order (Client, Client file no., Product, Received, Effective date), Property (Address, County, Parcel no., Legal description), People (Buyers, Sellers, Lender), then Client instructions.
  - Each row's value is the detail's when the detail has the field, and the form's otherwise. The form has client, file, product, address, county, parcel, sellers, buyers, lender, legal_description, received, effective and instructions. The detail has client_name, client_file_number, product_name, property_street/city/state/zip, parcel_number, effective_on, buyers, sellers and instructions.
  - County: take the form's county text, or the page's place (`v.place`) passed in.
  - Drop "Speed and due".
  - A row shows the `Tag` chip only when its source tag differs from the head's, or "Changed since the form" when both have the value and they differ (compare trimmed, case-insensitive).
  - Copy button only when there is a value.
  - Empty text "Not given", or "Left for the searcher to find" under today's rule.
  - Keep the 1/2/3-column container-query layout and the `Row` highlight behaviour.
- [ ] **Step 2: Edit stays.** Turn `ServerOrderEdit` into a hook or a small component that returns the "Edit details" button: same `locked` logic, same `openModal` with `EditForm`. It exposes `detail` for the card. Delete the old "Search details" card body and `dayText`/`names` if unused. Format the effective date with today's `fmtDate` path.
- [ ] **Step 3: Page.**
  - In `OrderDetailPage.tsx`, render `OrderDetails` once with the form (or null), the detail (or null) and the edit button.
  - Keep the hand-typed note only for a seed order with neither form nor detail.
  - Replace the `grid-flow-row-dense` grid with a one-column `grid gap-3` in this order: OrderActivity, CountyLinks, OrderCharges, MailHistory.
  - Drop `font-mono` from the meta line's order number.
- [ ] **Step 4: Notes open.** `OrderActivity` card `defaultOpen` → true. The `#activity` deep link must still scroll to it.
- [ ] **Step 5: Gates.** From `web/`, run `npm run lint && npm run typecheck && npm run knip && npm test && npm run build`. All pass, and any test or journey naming the old cards is updated to "Order details".
- [ ] **Step 6: Commit.** "Show an order's facts once, from the order, with notes open"
