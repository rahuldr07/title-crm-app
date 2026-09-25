# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in `backend/`, the
production API (the root `CLAUDE.md` maps the rest of the repository).

# Title CRM backend

Python 3.14, FastAPI, SQLAlchemy 2.1 async on psycopg 3, PostgreSQL row-level security,
Procrastinate jobs. Nothing is built yet. `TASKS.md` holds the task list, the settled decisions and
the library pins; start a task only when asked, and do the tasks it depends on first.

## Read `ARCHITECTURE.md` first when you

- add or split a module, or make one module call another: sections 3 and 7;
- add a table, a column or a migration: section 5;
- write a command, a preview or an endpoint: sections 4 and 11;
- add a job, a webhook or anything that calls an outside system: sections 7, 8 and 9;
- touch locking, numbering or anything two people can do at once: section 6;
- port a rule from `web/src/domain`: sections 12 and 13;
- write tests: section 14.

It is the single source for the design. When the code needs a rule it does not state, add the rule
there in the same change.

## Every change

- Code goes in the module that owns the table it writes. Another module is reached through its
  `__init__.py`; an upward or undeclared call is a queued job (`core.jobs.defer`).
- A service function starts with `ctx.require(...)`, never commits, and returns a schema built
  before the commit.
- Rules in `rules.py` take frozen dataclasses and `now`, and return a change or a `Refusal`. They
  import only the standard library, `core.money`, `core.dates` and `core.refusal`.
- Outside systems are called only from `jobs.py` and the outbound modules, with no transaction
  open.
- Money is `Decimal` with a named rounding rule; moments are `timestamptz`; dates stay dates; the
  two zones are `Asia/Kolkata` (staff) and `America/New_York` (clients).
- Tests run as the app role in a fresh company against real PostgreSQL. A behaviour change comes
  with the test that shows it.
- No comments in code. The only exceptions are the functional directives the root `CLAUDE.md`
  lists; a reason that needs writing down goes in `ARCHITECTURE.md`.

The checks in `ARCHITECTURE.md` section 16 enforce these; when one fails, change the code, not the
check. BE-01 adds the commands and gates; record them here when it lands.
