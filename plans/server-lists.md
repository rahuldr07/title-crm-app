# Server-side lists for orders and invoices: plan

Owner, 20 Nov 2026: "that is not optimal… it will increase the network traffic and should load based on that, and also currently we don't have all the orders that are done; fix this also."

## Problem today

**Orders.** The web loads up to 5 × 200 of the newest orders, using keyset `before_received_at`/`before_id` on `GET /api/orders`. Everything else happens in the browser: filters, sort, counts, paging, totals. That brings two problems:
- every visit downloads up to 1,000 orders;
- Delivered and search silently miss anything older (the "counted on the newest orders loaded" note).

**Invoices.** Same pattern, through `GET /api/invoices`.

## Target

The server answers one page at a time, with everything the screen needs:

- **The page:** the rows for the requested page or window.
- **The total:** the matched total, so the footer reads "1–25 of 4,812", "38 of 76 open orders", and the page count.
- **Facet counts:** for the tabs and the Needs-you line (Open, Inbox, Delivered, Late, Due soon, Waiting, Nobody on it, and the counts shown in the Filters panel options), computed under the same filters minus the facet itself, as the browser does now.
- **Money totals (invoices):** billed, paid and due over the whole filtered set, issued and non-void only.

Two list kinds:
- **Queues** (Open orders, Inbox, My work feeds): "load 25 more" asks for the next window, using keyset on the active sort.
- **Records** (Delivered, All, invoices): page n of N, using offset + limit with a total.

Search, every filter and the sort run on the server. Search uses the existing order search (order no., property, client, file no.); keep its minimum length rules.

## Behaviour that must not change

These stay exactly as they are now:
- the footer, pager, typed page, `[` and `]`;
- Show more on phone;
- selection;
- coming back (sort, page, loaded window, focus);
- the ‹ › stepper, which needs neighbours across page boundaries, so it asks the server for previous and next within the current filter and sort;
- the Needs-you line.

The seed (demo) path implements the same query contract in the browser over seed data, so both paths behave identically. Live updates: a write or a poll refreshes the current page and the counts, without reloading everything.

## Task 1: backend (orders and invoices list APIs)

**Endpoint and response.** In `modules/orders`, extend or replace `GET /api/orders` with a list query. The response shape is:

```
{ rows: OrderOut[], total: int, counts: { view: {...}, stage: {...}, due: {...}, with: {...}, client: {...}, signal: {...}, ... }, next?: cursor }
```

**Parameters:**
- `view` (open | inbox | delivered | all | late | due_soon | waiting | nobody);
- the facet lists (stage, due window, with/holder incl. `me` and `nobody`, client, product, tier, county, state, signals);
- `q`;
- `sort` and `dir` (due, received, property, client, stage, holder, delivered_at);
- `limit` (≤ 100);
- either `offset` or a keyset `after` cursor for the active sort.

**Rules:**
- Due-window and late/due-soon rules must match the web's `domain/orders/ordersFilter.ts` exactly. Port them per ARCHITECTURE.md §12–13, and test both sides against the same cases.
- Counts are one grouped query per facet. Respect RLS and the viewer's capabilities exactly as today: who may see which orders, and staff seeing only their own.
- Add the indexes the queries need, in a migration.
- Keep the old keyset parameters working until the web stops sending them, or remove them in this change if the web task lands together. Don't make a breaking change to a published response enum (ARCHITECTURE §11). A new endpoint `GET /api/orders/list` is acceptable if extending the old one would break the contract.

**Neighbours.** `GET /api/orders/{id}/neighbours?<same filters and sort>` returns `{ prev, next, position, total }` for the stepper.

**Invoices.** `GET /api/invoices/list` takes `status`, `client`, `month range`, `q`, `sort`, `dir`, `offset`, `limit` and returns `{ rows, total, totals: { billed, paid, due } }`. Totals count issued, non-void invoices only.

**Finishing up.**
- Tests: filters, sort, paging, counts, totals, RLS, capability scoping, and neighbours at page edges.
- Regenerate `contracts/openapi.yaml` right before committing; another agent may also change the contract.

## Task 2: web (both paths)

**Shared contract.** Write `domain/orders/ordersQuery.ts`: one query shape (view, facets, q, sort, dir, page/window) and one result shape (rows, total, counts, next).

- **Server path:** calls Task 1.
- **Seed path:** runs the same query over seed data, reusing the existing filter and count functions.

**Server mode in `DataTable`.**
- `DataTable` takes rows, total, counts and paging callbacks from the caller, instead of filtering locally.
- Keep client mode for small lists (people, clients, etc.).
- Footer, pager, queue and record kinds, coming back, the stepper and selection all keep working.
- Selection spans only loaded rows. Say so in the bulk bar if not all are loaded: "3 selected on this page".

**Orders and Invoices on server mode.**
- Search is debounced to 250 ms.
- The URL keeps the filters, sort and page, so links and Back work.
- Remove the 1,000-order read-all and the truncated note.
- Loading shows the existing skeleton rows. Errors keep the last page and show a retry line.

**Stepper.** Uses neighbours on the server path, and the same function over seed on the seed path.

**Gates.** All web gates, plus a journeys check that Delivered reaches an order older than the newest 1,000. On seed, generate enough delivered orders in a test fixture, or assert server paging with a mocked API. Network check: a visit to `/orders` transfers one page (≤ 100 rows), not the whole book.

## Done

Opus review per task, with fixes; docs updated (`web/CLAUDE.md` tables paragraph, `ARCHITECTURE.md`, `docs/STATUS.md`); then push.
