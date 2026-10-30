from datetime import UTC, datetime
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.authenticator import Authenticator
from tests.auth.conftest import PASSWORD, account, grant, signed_in, use
from tests.company.test_company import problem
from tests.conftest import provision
from tests.core.test_jobs import queue as queue_job
from tests.core.test_jobs import run_jobs
from tests.orders.test_orders import PEOPLE, admin, place, seed
from tests.permissions.conftest import person
from tests.tenants.conftest import enrolled, invite, platform_ctx, sign_in
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.tenants.dependencies import COOKIE
from titlecrm.modules.tenants.models import Tenant

BASE = "/api/platform"
COUNTS = (
    "SELECT count(*) FROM platform_accounts",
    "SELECT count(*) FROM platform_sessions",
    "SELECT count(*) FROM platform_events",
    "SELECT count(*) FROM job_failures",
)


def tenant_row(console: TestClient, tenant: UUID) -> dict[str, object]:
    found = console.get(f"{BASE}/tenants/{tenant}")
    assert found.status_code == 200, found.text
    return found.json()


def kinds(owner: Engine) -> list[str]:
    with owner.connect() as db:
        return list(
            db.execute(text("SELECT kind FROM platform_events ORDER BY created_at, id")).scalars()
        )


async def test_a_platform_user_enrols_a_passkey_and_signs_in_with_it(
    console: TestClient, company_engine: AsyncEngine
) -> None:
    email = f"first-{uuid7().hex}@platform.example"
    key = await enrolled(console, company_engine, email)
    assert console.get(f"{BASE}/me").status_code == 401
    sign_in(console, key, email)
    me = console.get(f"{BASE}/me")
    assert me.status_code == 200
    assert me.json()["email"] == email


async def test_enrolment_needs_the_right_token_and_works_once(
    console: TestClient, company_engine: AsyncEngine
) -> None:
    email = f"once-{uuid7().hex}@platform.example"
    token = await invite(company_engine, email)
    wrong = console.post(f"{BASE}/enrol/options", json={"email": email, "token": "nope"})
    assert problem(wrong) == (401, "tenants.enrol_refused")
    key = Authenticator()
    options = console.post(f"{BASE}/enrol/options", json={"email": email, "token": token}).json()
    body = {"email": email, "token": token, "credential": key.register(options["options"])}
    assert console.post(f"{BASE}/enrol", json=body).status_code == 204
    assert problem(console.post(f"{BASE}/enrol", json=body)) == (401, "tenants.enrol_refused")


async def test_sign_in_refuses_an_unknown_person_and_a_replayed_assertion(
    console: TestClient, company_engine: AsyncEngine
) -> None:
    email = f"replay-{uuid7().hex}@platform.example"
    key = await enrolled(console, company_engine, email)
    stranger = console.post(f"{BASE}/sign-in/options", json={"email": "nobody@platform.example"})
    assert stranger.status_code == 200
    options = console.post(f"{BASE}/sign-in/options", json={"email": email}).json()["options"]
    assertion = key.sign(options)
    body = {"email": email, "credential": assertion}
    assert console.post(f"{BASE}/sign-in", json=body).status_code == 200
    console.cookies.clear()
    assert problem(console.post(f"{BASE}/sign-in", json=body)) == (401, "tenants.sign_in_refused")


async def test_signing_out_ends_the_session(owner_console: TestClient) -> None:
    assert owner_console.get(f"{BASE}/tenants").status_code == 200
    token = owner_console.cookies.get(COOKIE)
    assert owner_console.post(f"{BASE}/sign-out").status_code == 200
    owner_console.cookies.set(COOKIE, token or "")
    assert problem(owner_console.get(f"{BASE}/tenants")) == (401, "auth.signed_out")


async def test_a_write_needs_the_cross_site_token(owner_console: TestClient) -> None:
    del owner_console.headers["x-csrf-token"]
    refused = owner_console.post(f"{BASE}/jobs/1/retry")
    assert problem(refused) == (403, "auth.csrf")


async def test_a_signed_out_caller_is_refused(console: TestClient) -> None:
    assert problem(console.get(f"{BASE}/tenants")) == (401, "auth.signed_out")
    assert problem(console.post(f"{BASE}/tenants/add", json={})) == (401, "auth.signed_out")


async def test_a_company_session_is_refused_on_every_console_route(
    console: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"admin-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, who)
    grant(console, "company.manage", "company.view", "audit.view")
    use(console, raw)
    routes = [
        ("get", f"{BASE}/tenants"),
        ("get", f"{BASE}/tenants/{tenant}"),
        ("get", f"{BASE}/tenants/{tenant}/usage"),
        ("get", f"{BASE}/jobs"),
        ("get", f"{BASE}/events"),
        ("get", f"{BASE}/me"),
    ]
    for method, path in routes:
        assert problem(getattr(console, method)(path)) == (403, "platform.only"), path
    csrf = console.get("/api/auth/csrf").json()["token"]
    headers = {"x-csrf-token": csrf}
    for path, body in [
        (f"{BASE}/tenants/{tenant}/suspend", {"reason": "no"}),
        (f"{BASE}/tenants/{tenant}/change", {"seats": 1}),
        (f"{BASE}/jobs/1/retry", None),
    ]:
        response = console.post(path, json=body, headers=headers)
        assert problem(response) == (403, "platform.only"), path


async def test_a_tenant_scope_cannot_reach_the_console_tables_or_functions(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    inside = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)
    async with transaction(company_engine, inside) as ctx:
        seen = [(await ctx.db.execute(text(query))).scalar_one() for query in COUNTS]
    assert seen == [0, 0, 0, 0]
    for call in (
        "SELECT * FROM platform_tenants(NULL)",
        "SELECT * FROM platform_set_status(gen_random_uuid(), 'suspended')",
        "SELECT * FROM platform_change_plan(gen_random_uuid(), 'x', 1)",
        "SELECT * FROM platform_usage(gen_random_uuid(), now(), now())",
    ):
        with pytest.raises(DBAPIError, match="runs only in the platform scope"):
            async with transaction(company_engine, inside) as ctx:
                await ctx.db.execute(text(call))
    with pytest.raises(DBAPIError):
        async with transaction(company_engine, inside) as ctx:
            await ctx.db.execute(
                text(
                    "INSERT INTO platform_events (id, kind, detail)"
                    " VALUES (gen_random_uuid(), 'x', '{}')"
                )
            )


async def test_the_platform_scope_sees_no_company_rows_directly(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    async with transaction(company_engine, platform_ctx()) as ctx:
        direct = (await ctx.db.scalars(select(Tenant.id))).all()
        accounts = (await ctx.db.execute(text("SELECT count(*) FROM accounts"))).scalar_one()
    assert (direct, accounts) == ([], 0)


async def test_the_directory_lists_plan_seats_status_and_activity(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"a-{tenant.hex}@acme.example")
    await account(company_engine, tenant, f"b-{tenant.hex}@acme.example")
    await signed_in(company_engine, tenant, who)
    row = tenant_row(owner_console, tenant)
    assert (row["plan"], row["seats"], row["seats_used"], row["status"]) == (
        "standard",
        50,
        2,
        "active",
    )
    assert row["last_activity_at"] is not None
    listed = owner_console.get(f"{BASE}/tenants").json()
    assert str(tenant) in [item["id"] for item in listed]
    cursor = {"before_at": listed[0]["created_at"], "before_id": listed[0]["id"], "limit": 1}
    assert owner_console.get(f"{BASE}/tenants", params=cursor).json() == listed[1:2]
    assert problem(owner_console.get(f"{BASE}/tenants/{uuid7()}")) == (404, "tenants.not_found")


async def test_a_company_with_no_sessions_has_no_activity(
    owner_console: TestClient, tenant: UUID
) -> None:
    assert tenant_row(owner_console, tenant)["last_activity_at"] is None


async def test_provisioning_creates_the_company_and_invites_its_first_admin(
    owner_console: TestClient, company_engine: AsyncEngine, owner: Engine, jobs: None
) -> None:
    slug = f"newco-{uuid7().hex[:12]}"
    made = owner_console.post(
        f"{BASE}/tenants/add",
        json={
            "slug": slug,
            "name": "New Co",
            "admin_email": "Boss@NewCo.example",
            "admin_name": "Boss",
            "plan": "pro",
            "seats": 5,
        },
    )
    assert made.status_code == 201, made.text
    body = made.json()
    assert (body["slug"], body["plan"], body["seats"], body["seats_used"]) == (slug, "pro", 5, 1)
    await run_jobs(company_engine)
    with owner.connect() as db:
        invited = db.execute(
            text(
                "SELECT a.status, a.email, count(l.id) FROM accounts a"
                " LEFT JOIN account_links l ON l.account_id = a.id AND l.purpose = 'invite'"
                " WHERE a.tenant_id = :t GROUP BY a.status, a.email"
            ),
            {"t": body["id"]},
        ).one()
    assert tuple(invited) == ("invited", "boss@newco.example", 1)
    duplicate = owner_console.post(
        f"{BASE}/tenants/add",
        json={"slug": slug, "name": "Again", "admin_email": "x@y.example", "admin_name": "X"},
    )
    assert problem(duplicate) == (409, "tenants.slug_taken")
    assert "tenant.provisioned" in kinds(owner)


@pytest.mark.parametrize(
    "body",
    [
        {"slug": "Bad Slug", "name": "N", "admin_email": "a@b.example", "admin_name": "A"},
        {"slug": "okay-slug", "name": "N", "admin_email": "nope", "admin_name": "A"},
        {
            "slug": "okay-slug",
            "name": "N",
            "admin_email": "a@b.example",
            "admin_name": "A",
            "seats": 0,
        },
        {
            "slug": "okay-slug",
            "name": "N",
            "admin_email": "a@b.example",
            "admin_name": "A",
            "seats": True,
        },
    ],
)
async def test_provisioning_validates_its_input(
    owner_console: TestClient, body: dict[str, object]
) -> None:
    assert owner_console.post(f"{BASE}/tenants/add", json=body).status_code == 422


async def test_plan_and_seats_change_and_are_audited(
    owner_console: TestClient, tenant: UUID, owner: Engine
) -> None:
    changed = owner_console.post(
        f"{BASE}/tenants/{tenant}/change", json={"plan": "pro", "seats": 10}
    )
    assert changed.status_code == 200, changed.text
    assert (changed.json()["plan"], changed.json()["seats"]) == ("pro", 10)
    only_plan = owner_console.post(f"{BASE}/tenants/{tenant}/change", json={"plan": "basic"})
    assert (only_plan.json()["plan"], only_plan.json()["seats"]) == ("basic", 10)
    with owner.connect() as db:
        trail = (
            db.execute(
                text(
                    "SELECT new_values ->> 'plan', new_values ->> 'seats' FROM audit_log"
                    " WHERE row_id = :t AND table_name = 'tenants' AND operation = 'UPDATE'"
                    " ORDER BY at, id"
                ),
                {"t": tenant},
            )
            .tuples()
            .all()
        )
    assert trail[-2:] == [("pro", "10"), ("basic", "10")]
    assert kinds(owner).count("tenant.plan_changed") >= 2


async def test_the_seat_limit_cannot_go_below_the_seats_in_use(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    for name in "abc":
        await account(company_engine, tenant, f"{name}-{tenant.hex}@acme.example")
    low = owner_console.post(f"{BASE}/tenants/{tenant}/change", json={"seats": 2})
    assert problem(low) == (409, "tenants.seats_below_used")
    assert tenant_row(owner_console, tenant)["seats"] == 50
    exact = owner_console.post(f"{BASE}/tenants/{tenant}/change", json={"seats": 3})
    assert exact.status_code == 200
    assert exact.json()["seats"] == 3


async def test_a_disabled_account_frees_a_seat_for_the_limit(
    owner_console: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    gone = await account(company_engine, tenant, f"gone-{tenant.hex}@acme.example")
    await account(company_engine, tenant, f"stay-{tenant.hex}@acme.example")
    scoped = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests"), tenant_id=tenant)
    async with transaction(company_engine, scoped) as ctx:
        row = await ctx.db.get(Account, gone)
        assert row is not None
        row.status = AccountStatus.DISABLED
    one = owner_console.post(f"{BASE}/tenants/{tenant}/change", json={"seats": 1})
    assert one.status_code == 200, one.text


async def test_a_change_must_name_something_and_valid_values(
    owner_console: TestClient, tenant: UUID
) -> None:
    url = f"{BASE}/tenants/{tenant}/change"
    assert owner_console.post(url, json={}).status_code == 422
    assert owner_console.post(url, json={"seats": 0}).status_code == 422
    assert owner_console.post(url, json={"seats": False}).status_code == 422
    assert owner_console.post(url, json={"plan": "Not A Plan"}).status_code == 422
    assert problem(owner_console.post(f"{BASE}/tenants/{uuid7()}/change", json={"seats": 3})) == (
        404,
        "tenants.not_found",
    )


async def test_suspension_blocks_sign_in_and_the_api_and_ends_sessions(
    owner_console: TestClient,
    visitor: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
) -> None:
    console = visitor
    who = await account(company_engine, tenant, f"user-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, who)
    other = await signed_in(company_engine, tenant, who)

    use(console, raw)
    assert console.get("/api/auth/me").status_code == 200

    suspended = owner_console.post(
        f"{BASE}/tenants/{tenant}/suspend", json={"reason": "Unpaid invoice"}
    )
    assert suspended.status_code == 200, suspended.text
    assert suspended.json()["tenant"]["status"] == "suspended"
    assert suspended.json()["sessions_revoked"] == 2

    for cookie in (raw, other):
        use(console, cookie)
        assert problem(console.get("/api/auth/me")) == (401, "auth.signed_out")
    console.cookies.clear()
    refused = console.post(
        "/api/auth/sign-in/password",
        json={"email": f"user-{tenant.hex}@acme.example", "password": PASSWORD},
    )
    assert refused.status_code in {401, 403}
    with owner.connect() as db:
        live = db.execute(
            text(
                "SELECT count(*) FROM account_sessions WHERE tenant_id = :t AND revoked_at IS NULL"
            ),
            {"t": tenant},
        ).scalar_one()
        reasons = (
            db.execute(
                text("SELECT DISTINCT revoked_reason FROM account_sessions WHERE tenant_id = :t"),
                {"t": tenant},
            )
            .scalars()
            .all()
        )
    assert (live, reasons) == (0, ["admin_revoked"])

    again = owner_console.post(f"{BASE}/tenants/{tenant}/suspend", json={"reason": "again"})
    assert problem(again) == (409, "tenants.already_suspended")
    assert tenant_row(owner_console, tenant)["status"] == "suspended"


async def test_reactivation_lets_people_sign_in_again(
    owner_console: TestClient,
    visitor: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
) -> None:
    console = visitor
    who = await account(company_engine, tenant, f"back-{tenant.hex}@acme.example")
    owner_console.post(f"{BASE}/tenants/{tenant}/suspend", json={"reason": "Pause"})
    not_suspended = owner_console.post(f"{BASE}/tenants/{uuid7()}/reactivate", json={"reason": "x"})
    assert problem(not_suspended) == (404, "tenants.not_found")
    active = owner_console.post(f"{BASE}/tenants/{tenant}/reactivate", json={"reason": "Paid"})
    assert active.status_code == 200, active.text
    assert (active.json()["tenant"]["status"], active.json()["sessions_revoked"]) == ("active", 0)
    twice = owner_console.post(f"{BASE}/tenants/{tenant}/reactivate", json={"reason": "Paid"})
    assert problem(twice) == (409, "tenants.already_active")
    raw = await signed_in(company_engine, tenant, who)
    use(console, raw)
    assert console.get("/api/auth/me").status_code == 200


async def test_suspending_one_company_leaves_another_working(
    owner_console: TestClient, visitor: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    console = visitor
    elsewhere = await provision(company_engine)
    mine = await account(company_engine, elsewhere, f"safe-{elsewhere.hex}@acme.example")
    raw = await signed_in(company_engine, elsewhere, mine)
    owner_console.post(f"{BASE}/tenants/{tenant}/suspend", json={"reason": "Pause"})
    use(console, raw)
    assert console.get("/api/auth/me").status_code == 200
    assert tenant_row(owner_console, elsewhere)["status"] == "active"


async def test_suspend_and_reactivate_need_a_reason(
    owner_console: TestClient, tenant: UUID
) -> None:
    assert owner_console.post(f"{BASE}/tenants/{tenant}/suspend", json={}).status_code == 422
    assert (
        owner_console.post(f"{BASE}/tenants/{tenant}/suspend", json={"reason": ""}).status_code
        == 422
    )
    assert (
        owner_console.post(
            f"{BASE}/tenants/{tenant}/reactivate", json={"reason": "\x00"}
        ).status_code
        == 422
    )


async def test_suspension_is_audited_with_its_reason_and_actor(
    owner_console: TestClient, tenant: UUID, owner: Engine
) -> None:
    owner_console.post(f"{BASE}/tenants/{tenant}/suspend", json={"reason": "Chargeback"})
    with owner.connect() as db:
        row = db.execute(
            text(
                "SELECT command, reason FROM audit_log WHERE row_id = :t AND table_name = 'tenants'"
                " AND new_values ->> 'status' = 'suspended' ORDER BY at DESC LIMIT 1"
            ),
            {"t": tenant},
        ).one()
        event = db.execute(
            text(
                "SELECT detail ->> 'reason', actor_id FROM platform_events"
                " WHERE kind = 'tenant.suspended' AND subject_tenant = :t"
            ),
            {"t": tenant},
        ).one()
    assert tuple(row) == ("tenants.suspended", "Chargeback")
    assert event[0] == "Chargeback"
    assert event[1] is not None
    listed = owner_console.get(f"{BASE}/events").json()
    assert listed[0]["kind"] == "tenant.suspended"
    cursor = {"before_at": listed[0]["at"], "before_id": listed[0]["id"], "limit": 1}
    assert owner_console.get(f"{BASE}/events", params=cursor).json() == listed[1:2]


async def test_usage_counts_orders_this_month_and_active_accounts(
    owner_console: TestClient,
    served: tuple[FastAPI, TestClient],
    company_engine: AsyncEngine,
    tenant: UUID,
) -> None:
    PEOPLE[tenant] = await person(company_engine, tenant)
    http = admin(served, tenant)
    ids = seed(http)
    now = datetime.now(UTC)
    await place(company_engine, tenant, now, ids)
    await place(company_engine, tenant, now, ids)
    month = now.strftime("%Y-%m")
    used = owner_console.get(f"{BASE}/tenants/{tenant}/usage")
    assert used.status_code == 200, used.text
    assert used.json() == {
        "tenant_id": str(tenant),
        "month": month,
        "orders_placed": 2,
        "active_accounts": 1,
        "storage_bytes": 0,
        "storage_measured": False,
    }
    past = owner_console.get(f"{BASE}/tenants/{tenant}/usage", params={"month": "2020-01"})
    assert past.json()["orders_placed"] == 0
    assert (
        owner_console.get(f"{BASE}/tenants/{tenant}/usage", params={"month": "2020-13"}).status_code
        == 422
    )
    assert problem(owner_console.get(f"{BASE}/tenants/{uuid7()}/usage")) == (
        404,
        "tenants.not_found",
    )


def counts(console: TestClient) -> dict[str, int]:
    found = console.get(f"{BASE}/jobs")
    assert found.status_code == 200, found.text
    return found.json()["counts"]


async def test_the_jobs_page_counts_states_and_shows_recent_failures_with_their_error(
    owner_console: TestClient, company_engine: AsyncEngine, ctx: RequestContext, jobs: None
) -> None:
    before = counts(owner_console)
    await queue_job(company_engine, ctx, "tests.explode")
    queued = counts(owner_console)
    assert queued["queued"] == before["queued"] + 1
    await run_jobs(company_engine)
    after = counts(owner_console)
    assert after["failed"] == before["failed"] + 1
    page = owner_console.get(f"{BASE}/jobs").json()
    latest = page["failures"][0]
    assert latest["task"] == "tests.explode"
    assert latest["tenant_id"] == str(ctx.tenant_id)
    assert latest["error"] == "LookupError"
    assert latest["failed_at"] is not None
    assert owner_console.get(f"{BASE}/jobs", params={"limit": 0}).status_code == 422
    assert len(owner_console.get(f"{BASE}/jobs", params={"limit": 1}).json()["failures"]) == 1
    older = {"before_id": latest["job_id"], "limit": 1}
    assert (
        owner_console.get(f"{BASE}/jobs", params=older).json()["failures"]
        == (page["failures"][1:2])
    )


async def test_a_failed_job_can_be_retried_once_and_the_retry_is_audited(
    owner_console: TestClient,
    company_engine: AsyncEngine,
    ctx: RequestContext,
    jobs: None,
    owner: Engine,
) -> None:
    await queue_job(company_engine, ctx, "tests.explode")
    await run_jobs(company_engine)
    failed = owner_console.get(f"{BASE}/jobs").json()["failures"][0]
    job = failed["job_id"]
    before = counts(owner_console)
    retried = owner_console.post(f"{BASE}/jobs/{job}/retry")
    assert retried.status_code == 204, retried.text
    after = counts(owner_console)
    assert (after["failed"], after["queued"]) == (before["failed"] - 1, before["queued"] + 1)
    with owner.connect() as db:
        row = db.execute(
            text(
                "SELECT status::text, attempts FROM procrastinate.procrastinate_jobs WHERE id = :i"
            ),
            {"i": job},
        ).one()
    assert tuple(row) == ("todo", 0)
    assert problem(owner_console.post(f"{BASE}/jobs/{job}/retry")) == (
        409,
        "tenants.job_not_failed",
    )
    assert "job.retried" in kinds(owner)
    await run_jobs(company_engine)
    again = owner_console.get(f"{BASE}/jobs").json()["failures"][0]
    assert again["job_id"] == job
    assert again["error"] == "LookupError"


async def test_retrying_a_job_that_does_not_exist_is_a_not_found(owner_console: TestClient) -> None:
    assert problem(owner_console.post(f"{BASE}/jobs/987654321/retry")) == (
        404,
        "tenants.job_not_found",
    )


async def test_the_platform_company_cannot_be_suspended(
    owner_console: TestClient, tenant: UUID, owner: Engine
) -> None:
    with owner.begin() as db:
        db.execute(text("UPDATE tenants SET is_platform = true WHERE id = :t"), {"t": tenant})
    try:
        refused = owner_console.post(
            f"{BASE}/tenants/{tenant}/suspend", json={"reason": "Trying to lock everyone out"}
        )
        assert problem(refused) == (409, "tenants.platform_protected")
    finally:
        with owner.begin() as db:
            db.execute(text("UPDATE tenants SET is_platform = false WHERE id = :t"), {"t": tenant})


async def test_sign_in_options_do_not_reveal_which_emails_exist(
    console: TestClient, company_engine: AsyncEngine
) -> None:
    email = f"known-{uuid7().hex}@platform.example"
    await enrolled(console, company_engine, email)
    known = console.post(f"{BASE}/sign-in/options", json={"email": email}).json()["options"]
    ghost = f"ghost-{uuid7().hex}@platform.example"
    first = console.post(f"{BASE}/sign-in/options", json={"email": ghost}).json()["options"]
    again = console.post(f"{BASE}/sign-in/options", json={"email": ghost}).json()["options"]
    assert len(known["allowCredentials"]) == len(first["allowCredentials"]) == 1
    assert first["allowCredentials"] == again["allowCredentials"]
    assert known["allowCredentials"] != first["allowCredentials"]


async def test_sign_in_attempts_are_limited_per_email_and_failures_are_recorded(
    console: TestClient, owner: Engine
) -> None:
    email = f"flood-{uuid7().hex}@platform.example"
    answers = [
        console.post(f"{BASE}/sign-in/options", json={"email": email}).status_code
        for _ in range(12)
    ]
    assert answers[:10] == [200] * 10
    assert answers[10:] == [429, 429]
    other = f"fail-{uuid7().hex}@platform.example"
    key = Authenticator()
    options = console.post(f"{BASE}/sign-in/options", json={"email": other}).json()["options"]
    body = {"email": other, "credential": key.sign(options)}
    assert problem(console.post(f"{BASE}/sign-in", json=body)) == (401, "tenants.sign_in_refused")
    assert "platform.sign_in_failed" in kinds(owner)
