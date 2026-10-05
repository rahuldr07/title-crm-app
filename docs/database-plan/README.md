# Database plan source

`../database-plan.md` is generated from `generate.py` (tables and columns), `db_plan_rules.md`
(naming and storage rules) and `db_plan_tail.md` (row-level security, diagram, open decisions).
Edit those, then regenerate and check:

    python3 generate.py ../database-plan

The script prints `0 problems` when every table has the standard columns, `_at` / `_on` / money
types follow the rules, and every foreign key points to a table in the plan. It also writes
`../database-plan.html`; render a PDF from that with any browser if needed.
