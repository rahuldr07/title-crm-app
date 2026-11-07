from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo

from tests.payroll.seeds import rates, rows
from titlecrm.core.refusal import Refusal
from titlecrm.modules.assignment import rules as assignment
from titlecrm.modules.attendance import rules as attendance
from titlecrm.modules.clients import rules as clients
from titlecrm.modules.invoices import rules as invoices
from titlecrm.modules.leads import rules as leads
from titlecrm.modules.leave import rules as leave
from titlecrm.modules.orders import rules as orders
from titlecrm.modules.payroll.rules import pay, settlement, statutory, tax, words
from titlecrm.modules.payroll.rules.rates import resolve_gratuity
from titlecrm.modules.sla import rules as sla
from titlecrm.modules.staff import rules as staff

Json = Any
Adapter = Callable[[Json, Json], Json]

NAMESPACE = UUID("6f1c2f0e-8c1b-4d5e-9a57-1b7d3a3c0f11")
IST = ZoneInfo("Asia/Kolkata")
D = Decimal
PAYROLL_DAY = date(2026, 8, 1)
STAGE_CODES = {
    "Search": "search",
    "Search QC": "search_qc",
    "Typing": "typing",
    "Typing QC": "typing_qc",
    "RTS": "rts",
}
STAGE_NAMES = {code: name for name, code in STAGE_CODES.items()}


def ident(*parts: str) -> UUID:
    return uuid5(NAMESPACE, "/".join(parts))


def text(amount: Decimal) -> str:
    return f"{amount:.2f}"


def whole(amount: Decimal) -> str:
    return str(int(amount.to_integral_value(rounding=ROUND_HALF_UP)))


def promise_hours(_: Json, case: Json) -> Json:
    found = case["input"]
    client, product = ident("client", found["client"]), ident("product", found["product"])
    promises = [
        sla.Promise(
            ident("rule", str(i)),
            None if rule["cl"].startswith("\u2014") else ident("client", rule["cl"]),
            None if rule["pr"] == "Any" else ident("product", rule["pr"]),
            rule["h"],
        )
        for i, rule in enumerate(found["rules"])
    ]
    chosen = sla.promise_for(promises, client, product)
    assert isinstance(chosen, sla.Promise)
    return chosen.promise_hours


def tier_hours(_: Json, case: Json) -> Json:
    found = case["input"]
    terms = orders.TierTerms(None, None, None)
    return orders.tier_hours(found["base"], orders.Tier(found["tier"]), terms)


def stage_windows(_: Json, case: Json) -> Json:
    found = case["input"]
    bps = {k: int(D(str(v)) * 100) for k, v in found["shares"].items()}
    shares = sla.Shares(*(bps[name] for name in STAGE_CODES))
    buffer = int(D(str(found["buffer_percent"])) * 100)
    windows = sla.stage_windows(found["hours"], buffer, shares)
    return [
        {
            "stage": STAGE_NAMES[w.stage],
            "span_seconds": int(w.span.total_seconds()),
            "by_seconds": int(w.by.total_seconds()),
        }
        for w in windows
    ]


def shares_for(_: Json, case: Json) -> Json:
    found = case["input"]
    budget = found["budget"]
    base = {k: int(D(str(v)) * 100) for k, v in budget["base"].items()}
    default = sla.Shares(*(base[name] for name in STAGE_CODES))
    splits = [
        sla.Split(
            ident("product", over["pr"]),
            None,
            sla.Shares(*(int(D(str(over["shares"][name])) * 100) for name in STAGE_CODES)),
        )
        for over in budget["over"]
    ]
    chosen = sla.shares_for(splits, ident("product", found["product"]), "standard", default)
    return {name: chosen.values[i] // 100 for i, name in enumerate(STAGE_CODES)}


def card(amount: str, surcharge: str, tier: str) -> clients.Card:
    extra = D(surcharge)
    return clients.Card(
        ident("card"),
        None,
        None,
        date(2026, 1, 1),
        D(amount),
        extra if tier == "priority" else D(0),
        extra if tier == "rush" else D(0),
    )


def price_for(_: Json, case: Json) -> Json:
    found = case["input"]
    return text(
        clients.price_for(
            card(found["amount"], found["surcharge"], found["tier"]), clients.Tier(found["tier"])
        )
    )


def quote(_: Json, case: Json) -> Json:
    found = case["input"]
    return text(
        clients.price_for(
            card(found["product_fee"], found["surcharge"], found["tier"]),
            clients.Tier(found["tier"]),
        )
    )


def payroll_rates() -> Any:
    return rates(PAYROLL_DAY)


def structure(_: Json, case: Json) -> Json:
    found = case["input"]
    built = pay.structure_of(D(found["ctc"]), pay.StructureSpec(), payroll_rates())
    return {
        "monthly": whole(built.monthly),
        "basic": whole(built.basic),
        "hra": whole(built.hra),
        "special": whole(built.special),
        "gross": whole(built.gross),
        "employer_pf": whole(built.employer_pf),
        "gratuity": whole(built.gratuity),
    }


def provident_fund(_: Json, case: Json) -> Json:
    found = case["input"]
    result = statutory.provident_fund(
        D(found["basic"]), payroll_rates().pf, found["pf_on_full_basic"]
    )
    return {"employee": whole(result.employee)}


def esi(_: Json, case: Json) -> Json:
    found = case["input"]
    gross = D(found["gross"])
    spec = payroll_rates().esi
    result = statutory.employee_state_insurance(gross, gross <= D(found["limit"]), spec)
    return {"employee": whole(result.employee), "employer": whole(result.employer)}


def professional_tax(_: Json, case: Json) -> Json:
    found = case["input"]
    return whole(statutory.professional_tax(D(found["gross"]), 6, payroll_rates().professional_tax))


def tds(_: Json, case: Json) -> Json:
    found = case["input"]
    spec = payroll_rates().tds_old if found["regime"] == "old" else payroll_rates().tds_new
    projected, declared = D(found["annual_gross"]), D(found["declared"])
    income = tax.taxable_income(projected, spec, declared)
    annual = tax.annual_tax(income, spec)
    monthly = tax.monthly_tds(projected, D(0), 12, spec, declared).monthly
    return {"annual": whole(annual), "monthly": whole(monthly)}


def payslip(_: Json, case: Json) -> Json:
    found = case["input"]
    first = date(2026, {"Mar": 3, "Apr": 4, "May": 5, "Jun": 6, "Jul": 7}[found["month"][:3]], 1)
    ctc = D(found["ctc"])
    on = payroll_rates()
    built = pay.structure_of(ctc, pay.StructureSpec(), on)
    left = tax.months_left(first)
    regime = on.tds_old if found["regime"] == "old" else on.tds_new
    done = 12 - left
    yearly = tax.annual_tax(tax.taxable_income(built.gross * 12, regime, D(0)), regime)
    spent = (yearly / 12).quantize(D(1), rounding=ROUND_HALF_UP) * done
    days = [first + timedelta(days=n) for n in range(found["lop"])]
    person = pay.Person("s1", "Staff", date(2020, 1, 1), None, ctc, found["regime"])
    facts = pay.Facts(
        absent_days=frozenset(days),
        claims=(pay.Claim(first, found["overtime_minutes"]),) if found["overtime_minutes"] else (),
        overtime_rate_bps=10000,
    )
    adjustments = pay.Adjustments(
        arrears=(pay.Entry("Arrears", D(found["arrears"])),) if D(found["arrears"]) else (),
        reimbursements=(pay.Entry("Claims", D(found["claims"])),) if D(found["claims"]) else (),
        deductions=(pay.Entry("Loans", D(found["loans"])),) if D(found["loans"]) else (),
    )
    inputs = pay.Inputs(
        person,
        first,
        pay.StructureSpec(),
        pay.PaySettings(days_basis="fixed", fixed_days=found["working"]),
        on,
        facts,
        pay.Earlier(built.gross * done, spent),
        adjustments,
    )
    slip = pay.compute(inputs)
    amounts = {line.code: line.amount for line in slip.earnings}
    return {
        "basic": whole(amounts["basic"]),
        "hra": whole(amounts["hra"]),
        "special": whole(amounts["special"]),
        "overtime": whole(slip.overtime.amount),
        "gross": whole(slip.gross),
        "pf": whole(slip.pf.employee),
        "esi": whole(slip.esi.employee),
        "professional_tax": whole(slip.pt),
        "tds": whole(slip.tds.monthly),
        "total_deductions": whole(slip.total_deductions),
        "net": whole(slip.net),
    }


def amount_in_words(_: Json, case: Json) -> Json:
    rupees = int(D(case["input"]["amount"]).to_integral_value(rounding=ROUND_HALF_UP))
    return words.in_words(rupees)


def fiscal_year(_: Json, case: Json) -> Json:
    found = case["input"]
    return {"start_year": tax.financial_year(date(found["year"], found["month"], 1))}


def settlement_case(_: Json, case: Json) -> Json:
    found = case["input"]
    month, day, year = (int(x) for x in found["joined"].split("/"))
    joined = date(year, month, day)
    last = date.fromisoformat(found["on"])
    on = payroll_rates()
    basic = pay.structure_of(D(found["ctc"]), pay.StructureSpec(), on).basic
    spec = rates_gratuity()
    result = settlement.gratuity(basic, joined, last, spec, False)
    return {"completed_years": result.service.years, "gratuity": whole(result.amount)}


def rates_gratuity() -> Any:
    found = resolve_gratuity(rows(), PAYROLL_DAY)
    assert not isinstance(found, Refusal)
    return found


def pay_identifier(_: Json, case: Json) -> Json:
    found = case["input"]
    if not found["value"].strip():
        return True
    return staff.normal_pay(staff.PayField(found["kind"]), found["value"]) is not None


def bank_details(_: Json, case: Json) -> Json:
    found = case["input"]
    account = staff.normal_pay(staff.PayField.BANK_ACCOUNT, found["account"])
    return account is not None and staff.normal_ifsc(found["ifsc"]) is not None


def email(_: Json, case: Json) -> Json:
    return staff.normal_email(case["input"]["email"]) is not None


def clock_time(value: str, on: date) -> datetime:
    hour, minute = (int(x) for x in value.split(":"))
    return datetime.combine(on, time(hour, minute), IST)


def worked_minutes(_: Json, case: Json) -> Json:
    found = case["input"]
    day = date(2026, 10, 5)
    start = clock_time(found["in"], day)
    stop = clock_time(found["out"], day)
    stop += timedelta(days=1) if stop < start else timedelta(0)
    marks = [
        attendance.Mark(attendance.Direction.IN, start),
        attendance.Mark(attendance.Direction.OUT, stop),
    ]
    return attendance.pair(marks).worked_minutes


def late_minutes(_: Json, case: Json) -> Json:
    found = case["input"]
    day = date(2026, 10, 5)
    hour, minute = (int(x) for x in found["shift_start"].split(":"))
    shift = attendance.ShiftSpec("s", time(hour, minute), found["shift_minutes"])
    arrived = clock_time(found["arrive"], day)
    return attendance.late_minutes(arrived, shift, day, found["grace"], IST)


def place(_: Json, case: Json) -> Json:
    found = case["input"]
    sites = [
        attendance.SiteSpec(
            ident("site", s["key"]), s["latitude"], s["longitude"], s["radius_metres"]
        )
        for s in found["sites"]
    ]
    result = attendance.place(found["latitude"], found["longitude"], sites)
    keys = {ident("site", s["key"]): s["key"] for s in found["sites"]}
    return {
        "inside": result.site_id is not None,
        "site": keys.get(result.site_id) if result.site_id else None,
    }


def distance(_: Json, case: Json) -> Json:
    a, b = case["input"]["a"], case["input"]["b"]
    return attendance.metres_between(a[0], a[1], b[0], b[1])


def rating(_: Json, case: Json) -> Json:
    found = case["input"]
    scores = orders.Scores(found["accuracy"], found["completeness"], found["format"])
    if orders.check_scores(scores) is not None:
        return {"complete": False}
    return {
        "complete": True,
        "average": text(orders.overall(scores)),
        "defect": orders.is_defect(scores),
    }


def order_state(fixture: Json, case: Json) -> Json:
    status = {"open": "search", "done": orders.SENT, "canceled": orders.CANCELED}
    found = case["input"]
    return orders.standing(
        status[found["status"]],
        None,
        datetime.fromisoformat(found["due"]),
        datetime.fromisoformat(fixture["now"]),
    ).value


def summary(_: Json, case: Json) -> Json:
    rows = [orders.Scores(*row) for row in case["input"]["rows"]]
    result = orders.summarize(
        len(rows),
        sum(r.accuracy for r in rows),
        sum(r.completeness for r in rows),
        sum(r.format for r in rows),
        sum(1 for r in rows if orders.is_defect(r)),
    )

    def shown(value: Decimal | None) -> str | None:
        return None if value is None else text(value)

    return {
        "count": result.count,
        "accuracy": shown(result.accuracy),
        "completeness": shown(result.completeness),
        "format": shown(result.format),
        "overall": shown(result.overall),
        "defects": result.defects,
    }


def staleness(_: Json, case: Json) -> Json:
    found = case["input"]
    status = "not_now" if found["status"] == "notnow" else found["status"]
    now = datetime(2026, 8, 3, 17, 30, tzinfo=UTC)
    limits = leads.Thresholds(found["warn_days"], found["bad_days"])
    last = now - timedelta(days=found["idle_days"], hours=1)
    touch = leads.Touch(status, found["flagged"], None, last)
    idle = leads.days_idle(last, now)
    return {
        "staleness": leads.staleness(status, idle, limits).value,
        "needs_follow_up": leads.needs_follow_up(touch, now.date(), now, limits),
    }


def invoice_status(_: Json, case: Json) -> Json:
    found = case["input"]
    digits = (
        "".join(ch for ch in found["terms"].split("Net")[-1] if ch.isdigit())
        if "Net" in found["terms"]
        else ""
    )
    issued = date.fromisoformat(found["issued"])
    position = invoices.Position(
        True,
        False,
        D(found["total"]),
        D(found["paid"]),
        D(0),
        invoices.due_on(issued, int(digits or 0)),
    )
    names = {"issued": "open", "partly_paid": "part"}
    standing = invoices.standing(position, date.fromisoformat(found["today"])).value
    owed = invoices.outstanding(position.total, position.paid, position.credited)
    return {"status": names.get(standing, standing), "balance": text(owed)}


def invoice_totals(_: Json, case: Json) -> Json:
    found = case["input"]
    total = invoices.total_of(D(x) for x in found["totals"])
    paid = invoices.total_of(D(x) for x in found["paid"])
    return {
        "total": text(total),
        "paid": text(paid),
        "outstanding": text(invoices.outstanding(total, paid, D(0))),
    }


def leave_balance(_: Json, case: Json) -> Json:
    found = case["input"]
    today = date.fromisoformat(found["today"])
    joined = date.fromisoformat(found["joined"])
    out: dict[str, Any] = {}
    for kind in found["types"]:
        spec = leave.TypeSpec(
            ident("type", kind["code"]),
            kind["code"],
            kind["code"],
            True,
            True,
            False,
            0,
            D(kind["days_per_year"]),
            leave.Accrual.MONTHLY,
            D(kind["carry"]),
            False,
            None,
        )
        uses = [
            leave.Taken(date.fromisoformat(r["on"]), D(str(r["days"])), r["status"] == "pending")
            for r in found["requests"]
            if r["type"] == kind["code"]
            and r["person"] == "p"
            and r["status"] in ("approved", "pending")
        ]
        book = leave.Book(joined, uses)
        result = leave.balance_for(spec, book, found["year_start_month"], today, today)
        out[kind["code"]] = {
            "earned": f"{result.earned.normalize():f}",
            "taken": f"{result.taken.normalize():f}",
            "pending": f"{result.pending.normalize():f}",
            "left": f"{result.left.normalize():f}",
        }
    return out


def narrow_pool(fixture: Json, case: Json) -> Json:
    found = case["input"]
    day = date.fromisoformat(found["day"])
    stage = STAGE_CODES[found["stage"]]
    people: list[assignment.Person] = []
    for entry in fixture["people"]:
        states = entry["states"]
        named = {
            state: frozenset(ident("county", state, name) for name in names)
            for state, names in entry["counties"].items()
            if names
        }
        coverage = assignment.Coverage(
            states == "all",
            frozenset() if states == "all" else frozenset(states),
            named,
            entry["products"] == "all",
            frozenset()
            if entry["products"] == "all"
            else frozenset(ident("product", p) for p in entry["products"]),
        )
        people.append(
            assignment.Person(
                ident("account", entry["id"]),
                ident("member", entry["id"]),
                entry["name"],
                frozenset(STAGE_CODES[d] for d in entry["departments"] if d in STAGE_CODES),
                entry["cap"],
                coverage,
                entry["position"],
            )
        )
    away = {
        spell["person"]
        for spell in fixture["leave"]
        if date.fromisoformat(spell["from"]) <= day <= date.fromisoformat(spell["to"])
    }
    free = frozenset(
        (ident("member", e["id"]), day)
        for e in fixture["people"]
        if e["available"] and e["id"] not in away
    )
    custom = tuple(
        assignment.CustomRule(
            ident("rule", r["id"]),
            r["name"],
            assignment.RuleKind.COVER,
            STAGE_CODES[r["cond"]["stage"]] if r["cond"].get("stage") else None,
            None,
            ident("product", r["cond"]["product"]) if r["cond"].get("product") else None,
            None,
            None,
            frozenset(ident("member", p) for p in r["pool"]),
        )
        for r in fixture["rules"]
        if r["kind"] == "route" and r["on"]
    )
    pairs = {STAGE_CODES[k]: STAGE_CODES[v] for k, v in fixture["pairs"].items()}
    loads = {(ident("account", pid), day): n for pid, n in found["loads"].items()}
    holders = {STAGE_CODES[s]: ident("account", pid) for s, pid in found["holders"].items()}
    situation = assignment.Situation(
        tuple(people),
        custom,
        assignment.Enforce(),
        assignment.Availability(free),
        pairs,
        STAGE_NAMES,
        holders,
        loads,
        day,
    )
    county = (
        None
        if found["county"] in ("", "\u2014")
        else ident("county", found["state"], found["county"])
    )
    subject = assignment.Subject(
        stage, ident("client"), ident("product", found["product"]), found["state"], county
    )
    result = assignment.choose(situation, subject)
    if isinstance(result, assignment.Pick):
        by_account = {ident("account", e["id"]): e["id"] for e in fixture["people"]}
        return {"pick": by_account[result.person.account_id]}
    causes = {
        assignment.Cause.AT_TARGET: "capacity",
        assignment.Cause.UNAVAILABLE: "unavailable",
        assignment.Cause.NO_CANDIDATE: "no-dept",
        assignment.Cause.COVERAGE: "coverage",
        assignment.Cause.SELF_REVIEW: "self",
    }
    return {"stop": causes[result.cause]}


def self_review(_: Json, case: Json) -> Json:
    found = case["input"]
    stage = STAGE_CODES[found["stage"]]
    person = ident("account", found["person"])
    holders = {STAGE_CODES[s]: ident("account", p) for s, p in found["holders"].items()}
    pairs = {"search_qc": "search", "typing_qc": "typing"}
    situation = assignment.Situation(
        (),
        (),
        assignment.Enforce(),
        assignment.Availability(frozenset()),
        pairs,
        STAGE_NAMES,
        holders,
        {},
        date(2026, 8, 3),
    )
    other = assignment.self_review_with(situation, stage, person)
    return STAGE_NAMES[other] if other else None


ADAPTERS: dict[str, Adapter] = {
    "sla/promise_hours": promise_hours,
    "sla/tier_hours": tier_hours,
    "sla/stage_windows": stage_windows,
    "sla/shares_for": shares_for,
    "clients/price_for": price_for,
    "clients/quote": quote,
    "payroll/structure": structure,
    "payroll/provident_fund": provident_fund,
    "payroll/esi": esi,
    "payroll/professional_tax": professional_tax,
    "payroll/tds": tds,
    "payroll/payslip": payslip,
    "payroll/amount_in_words": amount_in_words,
    "payroll/fiscal_year": fiscal_year,
    "payroll/settlement": settlement_case,
    "staff/pay_identifiers": pay_identifier,
    "staff/bank_details": bank_details,
    "staff/email": email,
    "attendance/worked_minutes": worked_minutes,
    "attendance/late_minutes": late_minutes,
    "attendance/place": place,
    "attendance/distance": distance,
    "quality/rating": rating,
    "quality/summary": summary,
    "orders/state": order_state,
    "leads/staleness": staleness,
    "invoices/status": invoice_status,
    "invoices/totals": invoice_totals,
    "leave/balance": leave_balance,
    "assignment/narrow_pool": narrow_pool,
    "assignment/self_review": self_review,
}

PENDING: dict[str, str] = {
    "attendance/rest_check": "the break rule has no Python port yet (BE-25 deferred it)",
    "invoices/month_bounds": "invoice list date ranges have no Python port yet (BE-33 screens)",
}
