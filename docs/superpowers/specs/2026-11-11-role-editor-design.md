# Role editor by module and action

## Why

Owners found the Roles screen hard to read. The editor was a long modal with one level dropdown
per area, and the words View / Work / Manage / Settings meant different things in each area. The
overview cells mixed a level, a scope and a footnote ("Manage · department / whole company today").

## What it becomes

The model mature products use (Dynamics 365, Zoho, Keka): sub-modules down the side, the same
six actions across the top, and one "whose records" setting per row.

- **Modules and sub-modules.** Production (Orders, Assignment, Quality, Reports), Sales (Leads,
  Clients, Invoices), People and HR (Staff records, Attendance, Leave, Hiring), Money (Payroll,
  Loans, Petty cash), Admin (Company settings).
- **Six fixed actions:** View, Create, Edit, Approve, Export, Configure. A cell with nothing behind
  it is a dot. A cell names the exact permissions it covers on hover and to screen readers.
- **More actions:** one-off permissions (cancel, reopen, backdate, lift a block, record payments,
  publish payslips) sit under "N more" on their row.
- **Whose records:** each row has "Sees" (the View cell) and "Acts on" (every other action in the
  row): Their own, Their department, Everyone. A picker only shows when there is a choice. An
  action that cannot be that narrow is given at its narrowest allowed scope and the cell says so.
- **Sensitive data** tab: data inside screens the role can already open (fees, deal values, rate
  cards, personal details, ID numbers), each with its own scope where it has a choice.
- **Admin powers** tab: roles, audit, privacy, sessions, second factors, sign-in policy, support
  access and the full company export, each marked when it needs a passkey.
- **Always applies** note: you cannot decide your own request, approve your own work or count a
  box you look after; no role lifts these.
- The editor is a full page (`/roles/$roleId`, `new` for a new role) with a live summary of what
  the role can do. The staff form's quick "New role" keeps a wide dialog with the same editor.
- The Roles tab's overview groups rows by module and shows the actions held ("View, Edit,
  Approve") with the scope on a second line, plus counts for sensitive data and admin powers.

## Constraints

- No backend change. Grants stay one scope per permission; the grid is a view over them, and
  ticking an action also grants the view it implies (`implies` in the registry).
- The seed build (the one Vercel serves) is the path changed. The server path keeps its own
  permission list until RBAC phase 2.
- Department scope is still not enforced, and the editor keeps saying so.

## Calls made without the owner

- Per-row "Sees / Acts on" rather than a scope on every cell; storage keeps per-permission scope,
  so a mixed role still shows each odd cell's scope.
- Which permission sits in which cell (in `src/domain/auth/modules.ts`).
- A new row's scope starts at its narrowest choice.
