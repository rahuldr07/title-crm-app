# Personal stats, work from home, and monthly leave days

Owner request, 19 Nov 2026; design approved the same day.

> "Each person can see statistics of them, like what time they are logging in and logging out, how much time they are working, everything; and admin and lead can see everyone's. And some people will do WFH also; they should be marked separately. And the number of leaves per month should be adjustable; currently we have only one day leave."

## Goals

1. **My stats.** Every person sees their own monthly statistics. Leads see their team's and admins see everyone's.
2. **Work from home (WFH).** A day worked from home is marked separately from an office day, but treated the same for pay and attendance.
3. **Leave days per month.** The monthly leave allowance can be adjusted, as a company default and per person.

## Non-goals

- A WFH approval flow.
- A cap on WFH days.
- Any change to carry-forward or lapse rules.
- Any change to the Commitment report.

## 1. My stats

**Where it lives.** A new part of My time named "Stats", next to the parts that already exist. It opens on the current month and has a month picker.

**Who sees it.**

| Viewer | Sees | Opened from |
|---|---|---|
| The person | their own stats | My time |
| A lead | anyone in the departments they lead | the person's People record (Time tab) and from Team time, with the row's name linking to it |
| An admin (`attendance.view` across the company) | anyone | the same places as a lead |
| Anyone else | nothing; a refusal that names the permission needed | — |

**Contents, top to bottom.**

1. **Summary tiles.** Present days, WFH days, leave days, absent days and late marks for the month. "Present" includes WFH.
2. **Hours.**
   - Hours worked against expected hours for the month (expected comes from the person's schedule and holidays).
   - Overtime, both approved and pending.
   - A small bar per week.
3. **Day by day.** A compact table with one row per working day of the month, up to today:
   - date;
   - check-in time;
   - check-out time;
   - break time;
   - hours;
   - Office or Home;
   - marks such as Late, Left early, Leave (with its type), Absent, Holiday or Weekly off.

   Days still to come are not listed.
4. **Work output.** Orders and stages finished in the month and the average time per order. The figures reuse the same domain numbers as How I'm doing, so the two screens never disagree.

**Data rules.**
- Times are shown in IST, like the rest of attendance.
- The page works on both data paths: the seed data and the server.
- On the server path, read from the existing attendance and work-time endpoints. Add a read endpoint only where no existing one gives the month.

## 2. Work from home

**Checking in.** The check-in control asks "Office or Home" with two choices; Office is the default the first time, and after that the person's last choice. Whichever is chosen is stored on that day's first check-in.

**Changing it.**
- The same day, the person can switch it from My time with one tap.
- After that day, a change goes through the existing punch correction request.

**Pay and attendance.** WFH counts exactly like an office day: present, hours, late rules, overtime and pay are all unchanged.

**Where WFH shows.**
- The day by day table in Stats.
- A WFH count in the stats summary tiles and in the month card.
- A "Home" marker on the person's row in Team time, plus a WFH count in its summary.

**Server.** The attendance punch records a location, either `office` or `home`. The work happens in the backend's attendance module:
- a migration adding the location column;
- the API schema, regenerated into `contracts/openapi.yaml`;
- tests.

## 3. Leave days per month

**Company default.** Settings › Leave gets "Leave days per month", 1 today. Each person earns that many leave days each month, in steps of 0.5.

**Per-person override.**
- The person's record gets "Leave days per month" with "Company default (1)" or a number.
- Only admins can set it; anyone else gets a refusal naming the permission.

**What stays as it is.** Today's accrual machinery: monthly accrual, carry-forward and lapse. The monthly figure feeds the accrual of the leave type that earns monthly, Paid leave, so a yearly quota equals the monthly figure × 12.

**Server.** The backend's leave module gets:
- the company default on the leave policy, plus a per-person override on staff or the leave balance, whichever the module already keys accrual on;
- migrations;
- schemas;
- the contract regenerated;
- tests.

## Constraints

- **Repository rules.** `web/CLAUDE.md` and `backend/CLAUDE.md` both apply: no code comments, the shared kit, both data paths, WCAG AA, 44 px touch targets, and one-line imperative commits with no AI tag.
- **Testing the backend.**
  - Backend tests use testcontainers, which need Docker.
  - Never use the shared development database at `localhost:5433`.
  - Never run `scripts/dev.sh` or `alembic upgrade` against it.
- **Pushing.** A non-main branch may be pushed for a Vercel preview, after `git pull`.

## Calls made for the owner (changeable)

- WFH has no monthly limit.
- Only admins set a per-person leave override.
- Leads see their own departments only.
- The WFH choice is made at check-in, with no approval.
- The Stats day table lists only days up to today.
