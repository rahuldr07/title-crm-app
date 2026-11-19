# Final gates

Tested on build of HEAD 40821e0d (plus script-only commit 270ae9f1), preview :4199.

| Gate | Result |
| --- | --- |
| smoke | FAIL, 93/93 rendered, 2 problems: /billing and /billing?m=Jul+2026 scroll sideways 3px at 420px with Large text and Compact density |
| journeys | PASS (after script fix 270ae9f1) |
| check:pricing | PASS (0 problems) |
| flows:orders | PASS |
| flows:billing | PASS |
| flows:hr | PASS |
| flows:setup | PASS |
| look:guard | PASS, 18 of 18 unchanged |
| budget | PASS, within budget |

## Script fix
journeys menu walk: nav links now carry screen-reader badge text (", 5 broken links"); the name read now keeps the first line only.

## App defect, not fixed
Billing "This month" KPI tiles overflow their grid at 420px with Large text and Compact density (metric values 182-204px in 163-179px tiles; page scrollWidth 423 vs 420). Also reproduced on a build of aa257af0, so it is not from the fix round; left for the owner.
