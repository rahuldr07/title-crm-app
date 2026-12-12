import json
from datetime import UTC, datetime, time, timedelta
from typing import Any

import pytest

from tests.attendance.conftest import department
from tests.conftest import provision
from tests.invoices.test_invoices import LAST_MONTH
from tests.orders.test_orders import create, seed
from tests.permissions.conftest import company, person
from tests.search.conftest import ACCOUNT, EVERYTHING, IFSC, IST, PAN, World, act_as
from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.modules.permissions.models import DepartmentMember
from titlecrm.modules.search import queries
from titlecrm.modules.search.schemas import SearchFilter
from titlecrm.modules.staff.models import StaffDepartment

READERS = {"orders.view", "orders.read_all", "clients.view", "people.view", "counties.view"}
CUSTOM = {"orders.view", "clients.view", "people.view", "counties.view", "leads.view"}


def numbers(found: dict[str, Any], group: str = "orders") -> list[str]:
    return [hit["number"] for hit in found[group]["hits"]]


def whys(found: dict[str, Any]) -> dict[str, list[tuple[str, str]]]:
    return {
        hit["number"]: [(why["field"], why["value"]) for why in hit["why"]]
        for hit in found["orders"]["hits"]
    }


def test_a_surname_finds_every_order_with_it_and_says_why(world: World) -> None:
    found = world.get(q="delgado")
    assert numbers(found) == ["ORD-04821", "ORD-04824"]
    assert whys(found) == {
        "ORD-04821": [("buyer", "Rosa Delgado, Martin Delgado")],
        "ORD-04824": [("seller", "Ray Delgado")],
    }
    assert found["corrected"] == []


def test_the_order_number_is_found_by_its_digits_first_and_alone(world: World) -> None:
    for typed in ("4821", "04821", "ORD-04821", "ord 04821"):
        found = world.get(q=typed)
        assert numbers(found) == ["ORD-04821"], typed
        assert found["orders"]["hits"][0]["strength"] == 5, typed


@pytest.mark.parametrize("typed", ["12034567", "12-034", "12.034.567", "12 034 567 000"])
def test_a_parcel_is_found_with_or_without_its_punctuation_or_all_of_it(
    world: World, typed: str
) -> None:
    found = world.get(q=typed)
    assert numbers(found) == ["ORD-04823"]
    assert found["orders"]["hits"][0]["strength"] == 4
    assert whys(found)["ORD-04823"] == [("parcel", "12-034-567-000")]


@pytest.mark.parametrize("typed", ["hw-25-1187", "HW251187", "HW 25 1187"])
def test_a_clients_file_number_is_found_with_or_without_its_dashes(
    world: World, typed: str
) -> None:
    found = world.get(q=typed)
    assert numbers(found) == ["ORD-04822"]
    assert whys(found)["ORD-04822"] == [("client_file_number", "HW-25-1187")]


def test_two_digits_match_no_identifier(world: World) -> None:
    found = world.get(q="48")
    assert found["orders"]["total"] == 0


@pytest.mark.parametrize("typed", ["o'donnell", "odonnell", "O\u2019Donnell", "ODONNELL"])
def test_a_name_is_found_however_its_apostrophe_is_typed(world: World, typed: str) -> None:
    assert numbers(world.get(q=typed)) == ["ORD-04823"]


@pytest.mark.parametrize(
    ("typed", "number"),
    [
        ("desai", "ORD-04825"),
        ("kapoor", "ORD-04825"),
        ("desai kapoor", "ORD-04825"),
        ("estate", "ORD-04826"),
        ("harold finch", "ORD-04826"),
    ],
)
def test_a_double_barrelled_or_prefixed_name_is_found_by_any_of_its_words(
    world: World, typed: str, number: str
) -> None:
    assert numbers(world.get(q=typed)) == [number]


def test_a_county_a_lender_and_the_clients_instructions_are_found_and_named(world: World) -> None:
    county = world.get(q="larkspur")
    assert whys(county) == {"ORD-04824": [("county", "Larkspur County")]}
    assert [hit["name"] for hit in county["counties"]["hits"]] == ["Larkspur County"]
    assert whys(world.get(q="bluewater")) == {"ORD-04830": [("lender", "Bluewater Home Loans")]}
    assert whys(world.get(q="closing friday")) == {
        "ORD-04824": [("instructions", "Rush. Closing is Friday")]
    }


def test_a_misspelt_name_is_corrected_only_when_nothing_matched_as_typed(world: World) -> None:
    found = world.get(q="whitlok")
    assert found["corrected"] == [{"typed": "whitlok", "read": "whitlock"}]
    assert [hit["name"] for hit in found["clients"]["hits"]] == ["Hale & Whitlock LLP"]
    assert set(numbers(found)) == {"ORD-04822", "ORD-04827", "ORD-04832"}
    assert whys(found)["ORD-04827"] == [("buyer", "Whitlock Farms LLC")]
    exact = world.get(q="whitlock")
    assert exact["corrected"] == []
    assert set(numbers(exact)) == {"ORD-04822", "ORD-04827", "ORD-04832"}


def test_fuzzy_reaches_one_edit_for_a_name_and_not_two_at_this_length(world: World) -> None:
    for typed in ("delgadp", "delgadoo"):
        found = world.get(q=typed)
        assert numbers(found) == ["ORD-04821", "ORD-04824"], typed
        assert found["corrected"] == [{"typed": typed, "read": "delgado"}], typed
    for typed in ("delgdo", "bluwater", "abc"):
        found = world.get(q=typed)
        assert found["orders"]["total"] == 0, typed
        assert found["corrected"] == [], typed


def test_filter_words_narrow_orders_and_nothing_else(world: World) -> None:
    rush_today = world.get(q="rush due today", rest="", rush="true", due="today")
    assert numbers(rush_today) == ["ORD-04829"]
    late = world.get(q="late", rest="", due="late")
    assert "ORD-04795" in numbers(late)
    assert "ORD-04829" not in numbers(late)
    late_mark = world.get(q="late mark", rest="mark", due="late")
    assert late_mark["orders"]["total"] == 0
    assert world.get(q="late mark")["orders"]["total"] == 0
    assert set(numbers(world.get(q="rush", rest="", rush="true"))) == {"ORD-04829", "ORD-04832"}
    yesterday = world.get(q="x", rest="", received="yesterday")
    assert "ORD-04833" in numbers(yesterday)
    assert "ORD-04829" not in numbers(yesterday)
    tuesday = world.get(
        q="that rush order from hale whitlock last tuesday",
        rest="hale whitlock",
        received="tue",
        rush="true",
    )
    assert numbers(tuesday) == ["ORD-04832"]
    today = datetime.now(IST).date()
    quiet = next(
        today - timedelta(days=n)
        for n in (2, 3, 4, 6)
        if (today - timedelta(days=n)).weekday() != 1
    )
    assert numbers(world.get(q="x", rest="", received=quiet.strftime("%a").lower())) == []


def test_a_holder_word_names_the_holder_and_only_their_open_orders(world: World) -> None:
    found = world.get(q="@uma late", rest="", holder="uma", due="late")
    assert found["holder"] == {"id": str(world.accounts["uma"]), "name": "Uma Reddy"}
    assert numbers(found) == ["ORD-04795"]
    held = world.get(q="uma", rest="", holder="uma")
    assert numbers(held) == ["ORD-04790", "ORD-04795"] or set(numbers(held)) == {
        "ORD-04790",
        "ORD-04795",
    }


def test_a_holder_who_is_nobody_gives_no_orders_but_people_still_list_the_name(
    world: World,
) -> None:
    found = world.get(q="zz", rest="", holder="zz")
    assert found["orders"]["total"] == 0
    assert found["holder"] is None
    assert [hit["name"] for hit in found["people"]["hits"]] == ["Zzaid Khan"]


def test_pruitt_with_rush_finds_no_orders_and_pruitt_alone_finds_the_one(world: World) -> None:
    assert world.get(q="pruitt rush", rest="pruitt", rush="true")["orders"]["total"] == 0
    assert numbers(world.get(q="pruitt")) == ["ORD-04828"]


def test_people_clients_prospects_and_invoices_are_found_by_name_and_code(world: World) -> None:
    found = world.get(q="uma")
    assert [hit["name"] for hit in found["people"]["hits"]] == ["Uma Reddy", "Uma Sankar"]
    assert found["people"]["total"] == 2
    vale = world.get(q="vale")
    assert [hit["name"] for hit in vale["clients"]["hits"]] == ["Vale Invoicing"]
    assert vale["invoices"]["total"] == 1
    assert vale["invoices"]["hits"][0]["client_name"] == "Vale Invoicing"
    by_code = world.get(q="VAL")
    assert [hit["name"] for hit in by_code["clients"]["hits"]] == ["Vale Invoicing"]
    assert [hit["name"] for hit in world.get(q="val")["clients"]["hits"]] == ["Vale Invoicing"]
    number = vale["invoices"]["hits"][0]["number"]
    assert world.get(q=number)["invoices"]["total"] == 1
    prospect = world.get(q="vanderbilt")
    assert [hit["company_name"] for hit in prospect["prospects"]["hits"]] == [
        "Vanderbilt American Title"
    ]
    contact = world.get(q="vance")
    assert [hit["company_name"] for hit in contact["prospects"]["hits"]] == [
        "Vanderbilt American Title"
    ]


def test_leavers_and_won_prospects_are_not_listed_as_themselves(world: World) -> None:
    assert world.get(q="lena")["people"]["total"] == 0
    won = world.get(q="won")
    assert won["prospects"]["total"] == 0
    assert [hit["name"] for hit in won["clients"]["hits"]] == ["Won Title Group"]


def test_a_prospect_owner_with_own_scope_sees_only_their_own_prospects(world: World) -> None:
    world.as_(
        "leads.view",
        who=world.accounts["rep"],
        granted={"leads.view": PermissionScope.OWN},
    )
    assert world.get(q="vanderbilt")["prospects"]["total"] == 0
    cobalt = world.get(q="cobalt")
    assert [hit["company_name"] for hit in cobalt["prospects"]["hits"]] == ["Cobalt Escrow"]
    world.as_(*EVERYTHING)
    assert world.get(q="vanderbilt")["prospects"]["total"] == 1


def test_a_staff_account_that_reads_everything_finds_an_order_held_by_someone_else(
    world: World,
) -> None:
    world.as_(*READERS, who=world.accounts["rep"])
    found = world.get(q="4790")
    assert numbers(found) == ["ORD-04790"]
    assert found["orders"]["hits"][0]["holder_name"] == "Uma Reddy"
    assert found["orders"]["hits"][0]["strength"] == 5


def test_an_account_that_may_only_view_orders_never_finds_one_it_does_not_work(
    world: World,
) -> None:
    world.as_(*CUSTOM, who=world.accounts["rep"])
    for typed in ("ORD-04790", "4790", "04790", "menon", "ashok"):
        found = world.get(q=typed)
        assert found["orders"]["total"] == 0, typed
        assert found["orders"]["hits"] == [], typed
        for group in ("people", "clients", "prospects", "counties"):
            assert found[group]["total"] == 0, (typed, group)
        assert "04790" not in json.dumps(found)
        assert "Menon" not in json.dumps(found)


def test_a_lender_word_never_reveals_an_order_the_viewer_cannot_open(world: World) -> None:
    world.as_(*CUSTOM, who=world.accounts["rep"])
    found = world.get(q="bluewater")
    assert found["orders"]["total"] == 0
    assert "Bluewater" not in json.dumps(found)
    world.as_(*EVERYTHING)
    assert numbers(world.get(q="bluewater")) == ["ORD-04830"]


def test_invoices_exist_only_for_those_with_invoices_and_pricing(world: World) -> None:
    assert world.get(q="vale")["invoices"]["total"] == 1
    for missing in ("pricing", "invoices.view"):
        world.as_(*(EVERYTHING - {missing}))
        found = world.get(q="vale")
        assert found["invoices"] is None, missing
        assert "INV-" not in json.dumps(found), missing


def test_groups_the_viewer_may_not_search_are_absent_not_empty(world: World) -> None:
    world.as_("orders.view", "orders.read_all")
    found = world.get(q="uma")
    assert {key for key, value in found.items() if value is None} - {"holder"} == {
        "people",
        "clients",
        "prospects",
        "counties",
        "invoices",
    }
    assert found["orders"] is not None


def test_on_leave_today_is_told_only_to_those_who_may_see_leave(world: World) -> None:
    told = {hit["name"]: hit["on_leave_today"] for hit in world.get(q="uma")["people"]["hits"]}
    assert told == {"Uma Reddy": True, "Uma Sankar": False}
    for missing in (("leave.view", "leave.approve"),):
        world.as_(*(EVERYTHING - set(missing)))
        hidden = world.get(q="uma")["people"]["hits"]
        assert [hit["on_leave_today"] for hit in hidden] == [None, None]
    world.as_(*(EVERYTHING - {"leave.view"}))
    assert world.get(q="uma")["people"]["hits"][0]["on_leave_today"] is True
    world.as_(*(EVERYTHING - {"leave.approve"}))
    assert world.get(q="uma")["people"]["hits"][0]["on_leave_today"] is True


async def test_a_department_lead_is_told_who_is_on_leave_only_in_their_own_department(
    world: World,
) -> None:
    mine = await department(world.engine, world.tenant)
    other = await department(world.engine, world.tenant)
    lead = await person(world.engine, world.tenant)
    async with transaction(world.engine, company(world.tenant)) as ctx:
        ctx.db.add(DepartmentMember(tenant_id=world.tenant, department_id=mine, account_id=lead))
        ctx.db.add(
            StaffDepartment(
                tenant_id=world.tenant,
                staff_member_id=world.people["uma"],
                department_id=mine,
            )
        )
        ctx.db.add(
            StaffDepartment(
                tenant_id=world.tenant,
                staff_member_id=world.people["sankar"],
                department_id=other,
            )
        )
    world.as_(
        "people.view",
        "leave.view",
        who=lead,
        granted={
            "people.view": PermissionScope.COMPANY,
            "leave.view": PermissionScope.DEPARTMENT,
        },
    )
    told = {hit["name"]: hit["on_leave_today"] for hit in world.get(q="uma")["people"]["hits"]}
    assert told == {"Uma Reddy": True, "Uma Sankar": None}


def test_a_person_hit_carries_the_account_id_or_none_without_an_account(world: World) -> None:
    uma = world.get(q="uma")["people"]["hits"]
    assert {hit["name"]: hit["account_id"] for hit in uma}["Uma Reddy"] == str(
        world.accounts["uma"]
    )
    assert world.get(q="zzaid")["people"]["hits"][0]["account_id"] is None


def test_a_leave_reason_a_pay_detail_and_bank_numbers_never_come_back(world: World) -> None:
    seen = ""
    for typed in ("uma", "reddy", "salary", "uma reddy", "wedding", "pan", "ctc", "hdfc"):
        seen += json.dumps(world.get(q=typed))
    for secret in (PAN, ACCOUNT, IFSC, "960000", "Family wedding", "annual_ctc", "bank_", "pan"):
        assert secret not in seen, secret
    assert "Uma Reddy" in seen


async def test_another_companys_buyer_is_never_found(world: World) -> None:
    other = await provision(world.engine)
    owner = await person(world.engine, other)
    act_as(world.app, other, *EVERYTHING, who=owner)
    ids = seed(world.http, code="OTH", name="Zorbian Settlements")
    create(world.http, ids, buyers=["Quillon Zorbian"], client_file_number="ZZ-99-1234")
    assert world.get(q="zorbian")["orders"]["total"] == 1
    world.as_(*EVERYTHING)
    for typed in ("zorbian", "quillon", "ZZ-99-1234", "zz991234", "oth"):
        found = world.get(q=typed)
        assert found["orders"]["total"] == 0, typed
        assert found["clients"]["total"] == 0, typed
        assert "orbian" not in json.dumps(found), typed


async def test_an_invoice_is_overdue_by_its_clients_day_not_utc(world: World) -> None:
    due = LAST_MONTH
    before = datetime.combine(due + timedelta(days=1), time(2, 0), UTC)
    after = datetime.combine(due + timedelta(days=1), time(10, 0), UTC)

    async def status(now: datetime) -> str:
        who = RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(world.admin),
            tenant_id=world.tenant,
            capabilities=EVERYTHING,
            now=now,
        )
        async with transaction(world.engine, who, read_only=True) as ctx:
            found = await queries.search(ctx, SearchFilter(q="vale"))
        assert found.invoices is not None
        return found.invoices.hits[0].status

    assert due.isoformat() in world.invoices["overdue"]["due_on"]
    assert await status(before) == "issued"
    assert await status(after) == "overdue"


def test_the_orders_list_searches_with_the_same_word_match(world: World) -> None:
    for typed, number in (("delgado", {"ORD-04821", "ORD-04824"}), ("odonnell", {"ORD-04823"})):
        listed = world.http.get("/api/orders/list", params={"q": typed})
        assert listed.status_code == 200, listed.text
        assert {row["number"] for row in listed.json()["rows"]} == number, typed
    parcel = world.http.get("/api/orders/list", params={"q": "12-034"})
    assert [row["number"] for row in parcel.json()["rows"]] == ["ORD-04823"]
    word = world.http.get("/api/orders/list", params={"q": "rosa martin"})
    assert [row["number"] for row in word.json()["rows"]] == ["ORD-04821"]


def test_a_list_search_of_only_dropped_words_applies_no_word_clause(world: World) -> None:
    everything = world.http.get("/api/orders/list")
    dropped = world.http.get("/api/orders/list", params={"q": "a b"})
    assert dropped.status_code == 200, dropped.text
    assert dropped.json()["total"] == everything.json()["total"] > 0
