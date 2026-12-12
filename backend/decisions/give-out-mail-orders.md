# Giving out mail orders (owner, 4 Dec 2026)

Mail orders wait with nobody on them until a lead gives them out (owner, 3 Dec 2026). Spec:
`docs/superpowers/specs/2026-12-04-give-out-mail-orders-design.md`.

| # | Decision |
|---|---|
| 1 | **Never past a target.** Giving out always keeps every daily target, rush too, even with the company's target setting off. A stage nobody can take goes to Nobody on it, and a lead places it by hand with a reason. |
| 2 | **Rush only goes first.** The queue is rush, priority, standard, then due, received and id. Levels keep their meaning (which products a person may search); there is no level ranking. |
| 3 | **Checkpoints from the give-out.** Each unfinished stage's checkpoint is worked out again with the order's split, starting at the give-out time, and none is later than the due date (the last stages take the squeeze). The client's due date stays from when the mail arrived. |
| 4 | **Rush mail tells the leads.** A rush mail order made waiting sends every `assign.manage` holder the bell notice "Rush order ORD-… is waiting to be given out", linking to Team › To give out, under the "Orders that need you" kind, once per order. |
| 5 | **Mail orders always wait.** An order made from mail, by a person or automatically, starts with nobody on any stage and `give_out_pending` set. A typed-in order is placed as soon as it is made, as before. Open decision 112 asks whether a company may switch waiting off. |
| 6 | **Given out is a tree first.** Team › Given out shows department, person and orders as a tree, each person linking to their page, with a summary flow of client, stage and person above it ("both, tree first"). |
| 7 | **Given out opens on the plan day.** With no day chosen it shows the plan day of `/assignment/capacity`, the same day Today's load and giving out use. |
