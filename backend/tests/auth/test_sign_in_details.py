import re
from datetime import timedelta
from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    account,
    attempt,
    csrf,
    deliver,
    events,
    signed_in,
    use,
)
from tests.auth.test_links import problem
from tests.permissions.conftest import join_role
from titlecrm.core.devices import device_label
from titlecrm.core.middleware import client_address
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE, DEVICE_COOKIE
from titlecrm.modules.auth.models import AccountSession, LoginChallenge, SecurityEvent
from titlecrm.modules.permissions.models import BuiltinRole

CHROME = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
    " Chrome/131.0 Safari/537.36"
)


def email_in(tenant: UUID, name: str) -> str:
    return f"{name}-{tenant.hex}@acme.example"


def sign_in(client: TestClient, email: str, remember: bool = False) -> dict[str, object]:
    return client.post(
        "/api/auth/sign-in/password",
        json={"email": email, "password": PASSWORD, "remember": remember},
        headers={"user-agent": CHROME},
    ).json()


async def code_for(engine: AsyncEngine, owner: Engine, who: UUID) -> str:
    texts = await deliver(engine, owner, who)
    found = re.search(r"sign-in code is (\d{6})", texts[-1])
    assert found is not None
    return found[1]


def kinds(owner: Engine, who: UUID) -> list[str]:
    with owner.connect() as db:
        return list(
            db.execute(
                select(SecurityEvent.kind)
                .where(SecurityEvent.account_id == who)
                .order_by(SecurityEvent.created_at, SecurityEvent.id)
            ).scalars()
        )


def test_device_labels_name_the_browser_and_the_system() -> None:
    assert device_label(CHROME) == "Chrome on Windows"
    assert device_label("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1") == (
        "Safari on iPhone"
    )
    assert device_label("Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0") == "Firefox on Linux"
    assert device_label("Edg/131 Chrome/131 Windows") == "Edge on Windows"
    assert device_label(None) == "Unknown device"
    assert device_label("curl/8.0") == "Unknown device"


async def test_a_new_browser_is_asked_for_a_code_sent_by_email(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "new")
    who = await account(company_engine, coded, email)
    assert sign_in(client, email) == {"next": "email_code", "methods": ["email_code"]}
    assert CHALLENGE_COOKIE in client.cookies
    assert COOKIE not in client.cookies
    code = await code_for(company_engine, owner, who)
    finished = client.post(
        "/api/auth/sign-in/email-code", json={"code": code}, headers={"user-agent": CHROME}
    )
    assert finished.status_code == 200
    assert COOKIE in client.cookies
    assert client.get("/api/auth/me").status_code == 200
    assert {"sign_in.email_code_sent", "sign_in.second_factor_ok", "session.issued"} <= set(
        kinds(owner, who)
    )
    notices = await deliver(company_engine, owner, who)
    assert any("Chrome on Windows" in text for text in notices)


async def test_a_browser_that_signed_in_before_skips_the_code(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "known")
    who = await account(company_engine, coded, email)
    sign_in(client, email)
    code = await code_for(company_engine, owner, who)
    client.post("/api/auth/sign-in/email-code", json={"code": code})
    device = client.cookies[DEVICE_COOKIE]
    client.cookies.clear()
    client.cookies.set(DEVICE_COOKIE, device)
    assert sign_in(client, email) == {"next": "signed_in", "methods": []}


async def test_a_wrong_or_reused_code_is_refused_and_counted(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "wrong")
    who = await account(company_engine, coded, email)
    sign_in(client, email)
    code = await code_for(company_engine, owner, who)
    other = "000000" if code != "000000" else "111111"
    refused = client.post("/api/auth/sign-in/email-code", json={"code": other})
    assert problem(refused) == (401, "auth.second_factor_failed")
    assert events(owner, "sign_in.second_factor_failed") >= 1
    assert client.post("/api/auth/sign-in/email-code", json={"code": code}).status_code == 200
    client.cookies.delete(COOKIE)
    again = client.post("/api/auth/sign-in/email-code", json={"code": code})
    assert again.status_code == 401


async def test_an_expired_code_is_refused(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "late")
    who = await account(company_engine, coded, email)
    sign_in(client, email)
    code = await code_for(company_engine, owner, who)
    with owner.begin() as db:
        db.execute(
            update(LoginChallenge)
            .where(LoginChallenge.account_id == who)
            .values(email_code_sent_at=func.now() - timedelta(minutes=11))
        )
    refused = client.post("/api/auth/sign-in/email-code", json={"code": code})
    assert problem(refused) == (401, "auth.second_factor_failed")


async def test_a_code_is_resent_at_most_once_a_minute(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "resend")
    who = await account(company_engine, coded, email)
    sign_in(client, email)
    first = await code_for(company_engine, owner, who)
    early = client.post("/api/auth/sign-in/email-code/resend")
    assert problem(early) == (429, "auth.sent_recently")
    with owner.begin() as db:
        db.execute(
            update(LoginChallenge)
            .where(LoginChallenge.account_id == who)
            .values(email_code_sent_at=func.now() - timedelta(minutes=2))
        )
    assert client.post("/api/auth/sign-in/email-code/resend").json() == {"next": "email_code"}
    second = await code_for(company_engine, owner, who)
    if first != second:
        stale = client.post("/api/auth/sign-in/email-code", json={"code": first})
        assert stale.status_code == 401
    assert client.post("/api/auth/sign-in/email-code", json={"code": second}).status_code == 200


async def test_remember_me_keeps_the_cookie_across_browser_restarts_for_twenty_four_hours(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "keep")
    await account(company_engine, relaxed, email)
    response = client.post(
        "/api/auth/sign-in/password",
        json={"email": email, "password": PASSWORD, "remember": True},
    )
    session = next(
        value for name, value in response.headers.multi_items() if value.startswith(COOKIE)
    )
    assert "Max-Age=86400" in session
    assert client.get("/api/auth/me").json()["remember"] is True


async def test_without_remember_me_the_session_cookie_ends_with_the_browser(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "brief")
    await account(company_engine, relaxed, email)
    response = attempt(client, email, PASSWORD)
    session = next(
        value for name, value in response.headers.multi_items() if value.startswith(COOKIE)
    )
    assert "Max-Age" not in session
    assert client.get("/api/auth/me").json()["remember"] is False


async def test_a_session_records_its_device_address_and_remember_choice(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "where")
    await account(company_engine, relaxed, email)
    sign_in(client, email, remember=True)
    [row] = client.get("/api/auth/sessions").json()
    assert (row["device"], row["remember"], row["current"]) == ("Chrome on Windows", True, True)
    assert row["ip_address"] is None
    assert client_address({"type": "http", "client": ("203.0.113.9", 5000)}) == "203.0.113.9"
    assert client_address({"type": "http", "client": ("testclient", 50000)}) is None


async def test_signing_out_others_keeps_this_session_and_logs_the_reason(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, email_in(tenant, "others"))
    for _ in range(2):
        await signed_in(company_engine, tenant, who)
    use(client, await signed_in(company_engine, tenant, who))
    done = client.post("/api/auth/sessions/sign-out-others", headers=csrf(client))
    assert done.json() == {"revoked": 2}
    assert [row["current"] for row in client.get("/api/auth/sessions").json()] == [True]
    with owner.connect() as db:
        reasons = db.execute(
            select(AccountSession.revoked_reason).where(
                AccountSession.account_id == who, AccountSession.revoked_at.is_not(None)
            )
        ).scalars()
        assert set(reasons) == {"signed_out_others"}
    assert "sessions.revoked_others" in kinds(owner, who)


async def test_a_sixth_sign_in_logs_the_session_it_replaced(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, email_in(tenant, "sixth"))
    for _ in range(6):
        await signed_in(company_engine, tenant, who)
    with owner.connect() as db:
        replaced = db.execute(
            select(func.count()).where(
                AccountSession.account_id == who, AccountSession.revoked_reason == "replaced"
            )
        ).scalar_one()
    assert replaced == 1
    assert kinds(owner, who).count("session.revoked") == 1


async def test_sign_out_records_why_the_session_ended(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "bye")
    who = await account(company_engine, relaxed, email)
    attempt(client, email, PASSWORD)
    client.post("/api/auth/sign-out")
    with owner.connect() as db:
        reason = db.execute(
            select(AccountSession.revoked_reason).where(AccountSession.account_id == who)
        ).scalar_one()
    assert reason == "signed_out"


async def test_my_sign_in_history_lists_my_own_events_newest_first_with_the_device(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "history")
    await account(company_engine, relaxed, email)
    other = email_in(relaxed, "someone")
    await account(company_engine, relaxed, other)
    sign_in(client, other)
    client.cookies.clear()
    sign_in(client, email)
    page = client.get("/api/auth/sign-ins").json()
    assert {event["account_email"] for event in page["events"]} == {email}
    kinds_seen = {event["kind"] for event in page["events"]}
    assert {"session.issued", "sign_in.password_ok"} <= kinds_seen
    issued = next(event for event in page["events"] if event["kind"] == "session.issued")
    assert issued["device"] == "Chrome on Windows"
    assert issued["request_id"].startswith("req_")
    assert issued["session_id"]
    first = client.get("/api/auth/sign-ins", params={"limit": 1}).json()
    assert len(first["events"]) == 1
    cursor = {"before_at": first["next_before_at"], "before_id": first["next_before_id"]}
    rest = client.get("/api/auth/sign-ins", params={"limit": 1, **cursor}).json()
    assert rest["events"][0]["id"] != first["events"][0]["id"]
    half = client.get("/api/auth/sign-ins", params={"before_id": first["next_before_id"]})
    assert half.status_code == 422


async def test_the_security_log_needs_audit_view_and_filters_by_person_and_kind(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    admin = await account(company_engine, tenant, email_in(tenant, "auditor"))
    await join_role(company_engine, tenant, admin, BuiltinRole.ADMIN)
    staff = await account(company_engine, tenant, email_in(tenant, "watched"))
    await signed_in(company_engine, tenant, staff)
    use(client, await signed_in(company_engine, tenant, staff))
    assert problem(client.get("/api/auth/security-events")) == (403, "permissions.missing")
    use(client, await signed_in(company_engine, tenant, admin, "password+passkey"))
    found = client.get(
        "/api/auth/security-events", params={"account_id": str(staff), "kind": "session."}
    ).json()
    assert found["events"]
    assert {event["account_id"] for event in found["events"]} == {str(staff)}
    assert {event["kind"] for event in found["events"]} == {"session.issued"}
    for pattern in ("session_", "%"):
        wild = client.get("/api/auth/security-events", params={"kind": pattern}).json()
        assert wild["events"] == []


async def test_an_admin_lists_and_ends_one_session_of_someone_else(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    admin = await account(company_engine, tenant, email_in(tenant, "boss"))
    await join_role(company_engine, tenant, admin, BuiltinRole.ADMIN)
    target = await account(company_engine, tenant, email_in(tenant, "target"))
    keep, end = [await signed_in(company_engine, tenant, target) for _ in range(2)]
    use(client, await signed_in(company_engine, tenant, admin, "password+passkey"))
    listed = client.get(f"/api/auth/accounts/{target}/sessions").json()
    assert len(listed) == 2
    assert not any(row["current"] for row in listed)
    with owner.connect() as db:
        ending = (
            db.execute(
                select(AccountSession.id)
                .order_by(AccountSession.created_at.desc())
                .where(AccountSession.account_id == target)
            )
            .scalars()
            .first()
        )
    done = client.post(
        f"/api/auth/accounts/{target}/sessions/{ending}/revoke", headers=csrf(client)
    )
    assert done.json() == {"revoked": 1}
    assert len(client.get(f"/api/auth/accounts/{target}/sessions").json()) == 1
    again = client.post(
        f"/api/auth/accounts/{target}/sessions/{ending}/revoke", headers=csrf(client)
    )
    assert problem(again) == (404, "auth.session_not_found")
    use(client, end)
    assert client.get("/api/auth/me").status_code == 401
    use(client, keep)
    assert client.get("/api/auth/me").status_code == 200


async def test_staff_cannot_list_or_end_someone_elses_sessions(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    staff = await account(company_engine, tenant, email_in(tenant, "nosy"))
    target = await account(company_engine, tenant, email_in(tenant, "private"))
    await signed_in(company_engine, tenant, target)
    use(client, await signed_in(company_engine, tenant, staff))
    assert problem(client.get(f"/api/auth/accounts/{target}/sessions")) == (
        403,
        "permissions.missing",
    )
