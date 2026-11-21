# Decisions of 21 Nov 2026

| # | Decision |
|---|---|
| 95 | **Casual leave is not encashable** (open decision 92). A full and final settlement pays out no unused casual leave; only a kind an admin marks encashable is paid out (owner, 21 Nov 2026). Built in `leave/service.py` (`DEFAULT_TYPES` installs Casual leave with `encashable` false) and migration 0079, which sets every company's Casual type to not encashable; the web seed's Casual leave is not encashable and its settlement line reads "Leave encashment: no kind of leave is paid out". |
