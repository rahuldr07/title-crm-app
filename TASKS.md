# Title CRM — frontend tasks

Copied from `Title-CRM-Frontend-Tasks.xlsx` (Tasks sheet) on 25 Sep 2026. The spreadsheet is where the team tracks status; this file is the same list for an agent.

## How to use this list

- Work is `web/` only. The backend is Python FastAPI, built separately; its `/openapi.json` is the API contract.
- Start a task only when asked. Do the tasks a task depends on first.
- Suggested order: 1 Foundations → 2 First visible pass → 3 Components & UX → 4 Polish & features → 5 Backend integration.
- Status is one of: Not started, In progress, Blocked, In review, Done. When a task changes status, update it here and in the spreadsheet.

## Decisions

- **Components:** rebuild `web/src/shared/ui` on shadcn/ui (Radix), themed to the design's tokens (brand, ink, radius, shadows, Geist, dark mode) in Tailwind v4 `@theme`, so screens keep the Title CRM look but gain real behaviour. Keep the current component APIs (`Btn`, `Card`, `Tabs`, `openModal()`, `toast()`) as wrappers so the screens migrate gradually. `design.css` stops being the untouchable visual contract once B9 lands; update invariant 2 in `web/CLAUDE.md` then.
- **Toasts:** Sonner behind `notify.success/error/warning/info/loading` and `notify.promise()`, with actions (Undo, View order), stacking and pause on hover. `toast(msg)` maps to `notify.info` during the migration. Form errors stay inline, not in toasts.
- **Forms, tables, charts:** react-hook-form + zod, TanStack Table, Recharts through shadcn charts.
- **Data:** API types are generated from FastAPI's OpenAPI and never hand-written. DTOs are mapped to the domain model at the edge (`<concept>.mapper.ts`), responses are Zod-parsed, and server state lives in TanStack Query. Keep `createStore` (or Zustand behind the same API) only for client state.
- **Not doing:** Redux, a second component library, hand-written copies of API types.

## Summary

46 tasks: 30 done, 2 in progress, 14 not started.

| Area | Tasks |
|---|---|
| Foundations | 10 |
| Component rewrite (shadcn) | 9 |
| UI enhancement | 12 |
| Backend integration | 5 |
| Missing features | 5 |
| Quality, performance & security | 5 |

## Phase 1 · Foundations (no backend needed)

- **A1 · API contract & generated types** · Foundations · High priority · depends on — · **Not started**
  Generate TypeScript DTO types from FastAPI /openapi.json into web/src/shared/api/generated/ (openapi-typescript); CI check that generated types are current.
- **A2 · DTOs & mappers** · Foundations · High priority · depends on A1 · **Not started**
  domain/<concept>/<concept>.mapper.ts: toOrder(dto) / toOrderDto(order). Screens never touch wire shapes (clientId → cl).
- **A3 · Zod validation** · Foundations · High priority · depends on A1 · **In progress**
  One schema per DTO (<concept>.schema.ts); parse every API response at the edge; reuse schemas for forms; validate env at startup (env.ts); remove hand-written validators.
- **A4 · HTTP client** · Foundations · High priority · depends on — · **Done**
  shared/lib/http/: base URL, tenant header, cookies, timeout (AbortController), GET retry with backoff, x-request-id, 401 → sign-in, 403 → capability message, all errors → AppError.
- **A5 · Error model** · Foundations · High priority · depends on A4 · **Done**
  One AppError (network, timeout, unauthorized, forbidden, validation, notFound, conflict, server) + messageFor(error) naming cause and fix; per-route and per-widget error boundaries.
- **A6 · Logger** · Foundations · Medium priority · depends on A4 · **Done**
  shared/lib/log.ts: debug/info/warn/error with route, tenant, role, request id; redact PAN/Aadhaar/bank/email/phone; console in dev, Sentry or /log in prod; ESLint no-console elsewhere.
- **A7 · Common types** · Foundations · Medium priority · depends on — · **Not started**
  shared/lib/types.ts: Result<T,E>, branded ids (OrderId, PersonId, TenantId), Money {amount, currency}, IsoDate, Instant, Paginated<T>, SortSpec, FilterSpec, as-const status constants.
- **A8 · Helpers** · Foundations · Low priority · depends on — · **Done**
  Number/percent formatting, debounce/throttle, assertNever, invariant(). One topic per file, no utils.ts.
- **A9 · Config & feature flags** · Foundations · Medium priority · depends on A3 · **Not started**
  Typed config.ts from validated env; flags.ts with seed/API switch per navigation group for rollback-safe migration.
- **A10 · State library decision** · Foundations · Low priority · depends on — · **Done**
  Keep in-house createStore or move to Zustand behind the same createStore/useStoreSlice API (23 modules unchanged).
- **F5 · Housekeeping** · Quality, performance & security · Low priority · depends on — · **Done**
  Remove @vitest/coverage-v8; resolve local web/package-lock.json changes; set Vercel Root Directory to web.
  Notes: the Vercel Root Directory was set to `web` on 25 Sep 2026 (projects `titlecrm` and `title-crm-app`); the other two parts remain.

- **A11 · Web second-factor and enrol screens** · Quality, performance & security · High priority · depends on BE-08 · **Not started**
  The sign-in page has no second-factor or enrol screen: after the emailed code a person who must enrol (`enrol_second_factor`) or enter an authenticator or passkey code (`second_factor`) lands on `FactorStep`, which says so and sends them back. Build both: enrol an authenticator app (QR and code, confirm with a first code) or a passkey, show the recovery codes once, and the second-factor code step with recovery-code fallback. `/security` lists devices and history only; enrolling there while signed in is part of this task.

## Phase 2 · First visible pass

- **B1 · shadcn setup & theme tokens** · Component rewrite (shadcn) · High priority · depends on — · **Done**
  shadcn init; map design tokens (brand, ink, radius, shadows, Geist fonts, dark mode) into Tailwind v4 @theme; add cn(), cva, lucide icons.
- **B2 · Primitives** · Component rewrite (shadcn) · High priority · depends on B1 · **Done**
  Button, Input, Textarea, Select, Checkbox, Switch, Radio, Badge, Card, Tabs, Tooltip, Popover, DropdownMenu, Dialog, Sheet, Skeleton, Separator, ScrollArea.
  Notes: done in M1 for what the wrappers use; Tooltip, Popover, DropdownMenu, ScrollArea and Command arrive with their first use in M3. Radio stays a styled native radio. Dialogs still replace through openModal(); confirmLeave() stacks a confirm on top (M3 T19).
- **B3 · Keep existing component APIs** · Component rewrite (shadcn) · High priority · depends on B2 · **Done**
  Rebuild Btn, Card, Tabs, openModal(), toast() on shadcn so the 170 screens keep working; clean up screen by screen afterwards.
- **B4 · Toasts on Sonner** · Component rewrite (shadcn) · High priority · depends on B1 · **Done**
  notify.success/error/warning/info/loading; notify.promise(save()); actions (Undo, View order); stacking, pause on hover, dismiss; errors assertive, others polite; old toast(msg) → notify.info.
- **B5 · Dialogs & drawers** · Component rewrite (shadcn) · High priority · depends on B2 · **Done**
  Replace the single global modal with Dialog (stackable) and Sheet (side drawer).

## Phase 3 · Components & UX build-out

- **B6 · Forms** · Component rewrite (shadcn) · High priority · depends on A3, B2 · **Done**
  react-hook-form + zod + shadcn Form; Calendar date picker showing the time zone; Combobox for client, county and person pickers. ~50 forms.
  Notes: 30 forms (33 `useZodForm` sites) on react-hook-form + zod/mini through the existing `Form`/`Field`, not shadcn Form; the ~26 save-on-change panels stay off react-hook-form (D6). DatePicker on react-day-picker, Combobox on cmdk.
- **B7 · Tables** · Component rewrite (shadcn) · High priority · depends on B2 · **Done**
  One DataTable on TanStack Table: sort, sticky header, density toggle, column show/hide, pagination; keep labelled rows on phones. Replaces ~50 tables.
  Notes: 48 FlexTables moved to DataTable and FlexTable deleted; the 12 MatrixTable pivot grids stay (D1). Pages at 25 rows (owner D2), sticky header only past 15 rows (D3); density global, columns per table.
- **B8 · Charts, command palette, menus** · Component rewrite (shadcn) · Medium priority · depends on B2 · **Done**
  shadcn charts (Recharts) for reports and dashboard; Ctrl+K command palette; row-action dropdown menus; tooltips.
  Notes: only the weekly quality chart moved to Recharts (owner D5); report and dashboard charts dropped. Row menus only on rows with two or more actions, never on queues (D10).
- **C1 · Inline styles → components** · UI enhancement · Medium priority · depends on B2 · **Done**
  687 inline style={{}} remain; move recurring patterns into shared/ui primitives or classes.
  Notes: 773 `style={{` measured at the start, not 687; about 120 remain in screens, mostly computed from data.
- **C2 · Loading states** · UI enhancement · High priority · depends on B2 · **Done**
  Skeletons on every list, card and detail page; no layout shift when data arrives.
  Notes: skeletons on route loads, reports, My performance, person pages, My work and `DataTable loading`; seed-data lists render at once, so they get skeletons with the query hooks (task D2).
- **C3 · Empty states** · UI enhancement · High priority · depends on — · **Done**
  Every table, filter result and queue says why it is empty and what to do next.
- **C4 · Global search** · UI enhancement · Medium priority · depends on B8 · **Done**
  Search orders, people, clients and pages from the command palette.
  Notes: word-start matching, not fuzzy; each group capped at 8; people only where the person page is open to the caller, clients only with `pricing`.
- **C6 · Motion** · UI enhancement · Medium priority · depends on B2 · **Done**
  Transitions on dialogs, drawers, toasts and tab changes; respect prefers-reduced-motion.
- **C9 · Form UX** · UI enhancement · High priority · depends on B6 · **Done**
  Inline validation as you type, save-state indicator, unsaved-changes warning, zone-aware date pickers.
  Notes: fields validate once left, then as typed; save state on the four page forms; sign-in has no unsaved-changes warning.
- **F1 · Restore key tests** · Quality, performance & security · High priority · depends on — · **Done**
  Bring back permission and money-maths tests; Playwright journey per role in CI.
  Notes: the journey per role runs in CI (`npm run journeys`); the permission and money-maths tests are restored in `web/tests/domain`.

## Phase 4 · Polish & features

- **E6 · Search everything** · Missing features · Medium priority · depends on BE-39 · **In review**
  Ctrl K is one lazy search box over orders, people, clients, prospects, counties, invoices, pages, settings and actions, with chips, a preview of the highlighted row, a phone sheet and the same answers on the seed (`plans/search-everything.md`).

- **B9 · Retire old CSS** · Component rewrite (shadcn) · Medium priority · depends on B3, B6, B7 · **Done**
  Delete design.css / index.css rules as nothing uses them; update CLAUDE.md invariant 2 (tokens become the visual contract).
- **C5 · Keyboard shortcuts** · UI enhancement · Medium priority · depends on B5 · **Done**
  Production seat shortcuts (next order, finish stage, rate) and a ? help dialog.
- **C7 · Dark theme pass** · UI enhancement · Medium priority · depends on B1 · **Done**
  Contrast and surfaces on every screen; remember choice per user.
- **C8 · Mobile polish** · UI enhancement · Medium priority · depends on B2 · **Done**
  Bottom nav for staff on phones, larger touch targets on queue actions, swipe-friendly cards where tables are wide.
- **C11 · Consistency audit & gallery** · UI enhancement · Medium priority · depends on B9 · **Done**
  One spacing scale, radius and shadow set; check screens against the design; dev-only component gallery page.
- **E1 · Invoice create & send** · Missing features · High priority · depends on B6 · **Done**
  Invoicing is read-only today.
- **E2 · Won lead → client** · Missing features · Medium priority · depends on B6 · **Done**
  Converting a won lead creates the client with its deal value.
- **E3 · Recruit Joined → staff** · Missing features · Medium priority · depends on B6 · **Done**
  Marking a candidate Joined creates the staff record.
- **F2 · Performance** · Quality, performance & security · Medium priority · depends on A6 · **In progress**
  Web-vitals (LCP, INP, CLS) reporting, lazy routes, bundle-size budget in CI, cache times per concept.
  Done: lazy routes, bundle and lab-vitals budget in CI (`npm run budget`). Waiting: field web-vitals (needs the logger sink) and cache times per concept (need query hooks).
- **F3 · Security headers & lint** · Quality, performance & security · High priority · depends on — · **In progress**
  CSP and Referrer-Policy in vercel.json; lint against dangerouslySetInnerHTML; no secrets in VITE_*.
  Done: CSP, Referrer-Policy, nosniff and Permissions-Policy in vercel.json, checked by smoke; tests ban innerHTML and secret VITE_ names. Waiting: a lint rule for dangerouslySetInnerHTML (eslint.config.js is owner-only).
- **F4 · Automated accessibility** · Quality, performance & security · High priority · depends on — · **Done**
  axe check in CI to keep WCAG 2.2 AA guaranteed.

## Phase 5 · Backend integration

- **C10 · Notification centre** · UI enhancement · Low priority · depends on B4, D1 · **Not started**
  Real-time toasts and badges once the backend is live; a notification centre panel.
- **C12 · Print styles** · UI enhancement · Low priority · depends on — · **Not started**
  Payslips, invoices and the order report print cleanly.
- **D1 · API modules per concept** · Backend integration · High priority · depends on A1, A4 · **Not started**
  e.g. orders.api.ts: listOrders, getOrder, updateOrder — typed from the FastAPI contract.
- **D2 · Query hooks** · Backend integration · High priority · depends on D1 · **Not started**
  Query-key factories (orderKeys.list/detail), TanStack Query hooks, optimistic updates.
- **D3 · Wrap existing readers** · Backend integration · High priority · depends on D2 · **Not started**
  useOrders() and other store readers become thin wrappers over query hooks so screens stay unchanged.
- **D4 · Migrate by navigation group** · Backend integration · High priority · depends on D3, A9 · **Not started**
  Production → Business → HRMS → Reference → Configure; delete web/server when done.
  Notes: 18 Nov 2026 the order page, the Orders list and board, Team and Company › Workflow read the backend's viewer block, activity, row fields and `GET /api/workflow` (`docs/STATUS.md`); not yet run through the gates or browser checks.
  23 Nov 2026 the Order inbox and the order page's client form read `/api/intake` (drafts, apply to order, the documents of a draft or an order and their page images) through `src/domain/intake`, with a seed twin over `seedDrafts(now())` and `seedDocs.json` that answers with the backend's rules and refusals; the form opens in `DocDock` with the lazy `DocViewer`, and pops out at `/orders/$orderId/form` and `/orders/inbox/$draftId/form` (spec `docs/superpowers/specs/2026-11-23-pdf-orders-and-order-form-design.md`, rules in `web/CLAUDE.md`). What is not yet tested: `docs/STATUS.md`, 23 Nov.
- **D5 · Session hardening** · Backend integration · High priority · depends on A4 · **Not started**
  Silent token refresh, cross-tab sign-out sync, production build fails if demo mode is on.
- **E4 · Per-tenant branding** · Missing features · Low priority · depends on B1 · **Not started**
  Logo, colours and name per workspace.
- **E5 · Live carried backlog** · Missing features · Medium priority · depends on D4 · **Not started**
  Today's load reads carried backlog from the API instead of the fixed seed value.
