# Automatic orders from mail (owner, 2 Dec 2026)

Replaces the decision of 12 Nov 2026 that a person always confirms a draft, for clients an admin
switches on (owner, 2 Dec 2026). Migration 0093. Design: `backend/ARCHITECTURE.md` section 8.

| # | Decision |
|---|---|
| 1 | **A switch per client.** `clients.intake_automatic`, set by `clients.manage` through the client's change route; off by default. |
| 2 | **One verdict.** `intake/rules/verdict.py` lists the reasons a draft is not clean, in the order of `REASONS`. No reasons means it would be created. The same list is shown to people (`DraftOut.reasons`) and decides the job. |
| 3 | **Only Resend's DMARC verdict counts.** A message is trusted only when `provider == "resend"` and `dmarc == "pass"`. The generic hook's `dmarc` comes from a header anyone can write, so mail through it is never automatic (open decision 111). |
| 4 | **Claude must have read and agreed.** No Claude reading, a disagreement on a field, or several orders in one mail each hold the draft (`claude`, `claude_disagreed`, `several`). For product and county, agreed means Claude's own text resolves to the same value without aliases, or equals the alias text. |
| 5 | **Three further reasons.** `forwarded` (client matched from a forwarded mail, unless the client itself forwarded it and the inner sender is the same client), `alias_unverified` (client found through a learned address that is not a sender-learned, DMARC-passed alias still aimed at this client, or not explained by the plain rules), `not_in_latest_reading` (position beyond the order count of the latest reading). |
| 6 | **A snapshot, and what counts as right.** A reading with no correction stores `reasons` and `read_values`. When a person decides, `agreed` records whether the values they confirmed equal the snapshot. `GET /api/intake/clients/{id}/shadow` counts the last 50 decided drafts: decided, would have been created, and right. A person decides from these figures when to switch a client on (open decision 110). |
| 7 | **A job, with two capabilities.** `intake.create_automatically` runs as the system with `intake.manage` and `orders.create` only. It judges again when it runs and writes `order_created` skipped with `off`, `paused` or `not_ready` (and the reasons) when anything changed, including a person's correction (`touched`). |
| 8 | **Exactly one order.** The job and a person both go through `confirm_draft`: assignment lock first, then the draft row, which must still be open. The loser rolls back with 409 `intake.draft_closed`. In the automatic path a duplicate check runs again right after the assignment lock and a match skips with `intake.duplicate_order`, so two jobs for same-detail drafts make one order. |
| 9 | **A pause for the whole company.** `POST /api/intake/automatic {"paused": true}` (`clients.manage`) stops every automatic creation until resumed; drafts stay waiting for people. |
| 10 | **Marked as automatic.** The order has no `created_by_id`, its activity reads "Created automatically from mail", the draft has `automatic` true and no `decided_by_id`, and the inbox says "Done automatically today: N". A revision (a change to an open order) is never created automatically. |
