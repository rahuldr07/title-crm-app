from datetime import datetime

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture
from tests.invoices.test_invoices import (
    INVOICES,
    LAST_MONTH,
    THIS_MONTH,
    ZONE,
    deliver,
    draft,
    issue,
)
from tests.orders.test_orders import seed
from titlecrm.modules.invoices import rules

__all__ = ["crew_fixture", "world_fixture"]

READS = ("matrix", "ageing", "summary", "glance", "to-bill", "export.csv")


def test_the_money_figures_agree_from_matrix_to_ageing_to_dashboard(world: World) -> None:
    admin = world.acting("admin")
    late = seed(admin, "AAA", payment_terms_days=0)
    deliver(admin, late)
    deliver(admin, late)
    overdue = issue(admin, draft(admin, late), issued_on=LAST_MONTH.isoformat())
    admin.post(
        f"{INVOICES}/{overdue['id']}/payments/add", json={"amount": "10.00", "method": "ach"}
    )
    fresh = seed(admin, "BBB")
    deliver(admin, fresh)
    issue(admin, draft(admin, fresh))
    settled = seed(admin, "CCC")
    deliver(admin, settled)
    paid = issue(admin, draft(admin, settled))
    admin.post(f"{INVOICES}/{paid['id']}/payments/add", json={"amount": "30.00", "method": "wire"})
    waiting = seed(admin, "DDD")
    deliver(admin, waiting)
    deliver(admin, waiting)

    matrix = admin.get(f"{INVOICES}/matrix").json()
    assert matrix["months"] == [THIS_MONTH]
    assert [(row["code"], row["total"]) for row in matrix["clients"]] == [
        ("AAA", "60.00"),
        ("BBB", "30.00"),
        ("CCC", "30.00"),
    ]
    assert matrix["grand_total"] == "120.00"

    ageing = admin.get(f"{INVOICES}/ageing").json()
    today = datetime.now(ZONE).date()
    bucket = rules.age_bucket(rules.days_past_due(LAST_MONTH, today)).value
    assert [(row["client_code"], row["total"]) for row in ageing["rows"]] == [
        ("AAA", "50.00"),
        ("BBB", "30.00"),
    ]
    assert (ageing["rows"][0][bucket], ageing["rows"][1]["not_yet_due"]) == ("50.00", "30.00")
    assert (ageing["totals"]["total"], ageing["totals"]["invoices"]) == ("80.00", 2)

    by_month = admin.get(f"{INVOICES}/summary").json()
    assert by_month["totals"]["billed"] == matrix["grand_total"]
    assert (
        by_month["totals"]["paid"],
        by_month["totals"]["owed"],
        by_month["totals"]["overdue"],
    ) == ("40.00", "80.00", "50.00")
    assert by_month["totals"]["owed"] == ageing["totals"]["total"]
    by_client = admin.get(f"{INVOICES}/summary", params={"by": "client"}).json()
    assert [(row["client_code"], row["billed"]) for row in by_client["rows"]] == [
        ("AAA", "60.00"),
        ("BBB", "30.00"),
        ("CCC", "30.00"),
    ]
    wide = {"issued_from": "2025-01-01", "issued_to": "2026-06-30"}
    assert admin.get(f"{INVOICES}/summary", params=wide).status_code == 422

    exported = admin.get(f"{INVOICES}/export.csv").text.splitlines()
    assert len(exported) == 4
    assert sorted(line.split(",")[6] for line in exported[1:]) == ["issued", "overdue", "paid"]

    glance = admin.get(f"{INVOICES}/glance").json()
    assert (glance["unbilled_orders"], glance["unbilled_amount"], glance["clients_to_bill"]) == (
        2,
        "60.00",
        1,
    )
    assert (glance["owed"], glance["overdue"], glance["overdue_invoices"]) == (
        "80.00",
        "50.00",
        1,
    )
    assert admin.get("/api/badges").json()["unbilled"] == glance["unbilled_orders"]

    billing = world.acting("billing")
    assert billing.get(f"{INVOICES}/ageing").json() == ageing
    assert billing.get(f"{INVOICES}/glance").json() == glance
    for who in ("lead", "sales", "staff"):
        blind = world.acting(who)
        for path in READS:
            assert problem(blind.get(f"{INVOICES}/{path}")) == DENIED, (who, path)
    assert world.acting("lead").get("/api/badges").json()["unbilled"] is None
