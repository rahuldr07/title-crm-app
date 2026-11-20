import asyncio
from collections.abc import Awaitable, Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, insert, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.authenticator import Authenticator, b64
from tests.auth.conftest import (
    account,
    csrf,
    enrolled,
    events,
    guard,
    session_of,
)
from tests.auth.test_links import (
    check,
    count,
    mails,
    pending,
    problem,
    stepped_up,
)
from tests.auth.test_links import (
    enrolled as enrolled_with_codes,
)
from tests.auth.test_reauthentication import passkey_step_up, step_up, step_up_options, with_passkey
from tests.auth.test_second_factor import passkey_answer
from tests.auth.test_second_factor import password as sign_in
from tests.conftest import provision
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.modules.auth import second_factors, service
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.models import (
    Account,
    AuthEmail,
    EmailKind,
    Passkey,
    SecondFactorReset,
)
from titlecrm.modules.auth.passwords import hash_password
from titlecrm.modules.auth.rules import LinkPurpose

BASE = "/api/auth/second-factors"
LATER = timedelta(seconds=30)
WRITES: list[tuple[str, dict[str, Any] | None]] = [
    ("/totp", None),
    ("/totp/confirm", {"code": "123456"}),
    ("/totp/remove", None),
    ("/passkeys/options", None),
    ("/passkeys", {"credential": {}}),
    ("/passkeys/{id}/rename", {"name": "Desk key"}),
    ("/passkeys/{id}/remove", None),
    ("/recovery-codes", None),
]


def write(client: TestClient, path: str, body: dict[str, Any] | None = None) -> Any:
    return client.post(f"{BASE}{path}", json=body, headers=csrf(client))


def factors(client: TestClient) -> dict[str, Any]:
    return client.get(BASE).json()


def passkey_row(owner: Engine, tenant: UUID, who: UUID, name: str = "Old key") -> UUID:
    made = uuid7()
    with owner.begin() as db:
        db.execute(
            insert(Passkey).values(
                id=made,
                tenant_id=tenant,
                account_id=who,
                credential_id=made.bytes,
                public_key=b"public",
                sign_count=0,
                name=name,
            )
        )
    return made


def held(owner: Engine, who: UUID) -> tuple[int, int, int]:
    return (
        count(owner, "SELECT count(*) FROM totp_credentials WHERE account_id = :who", who),
        count(owner, "SELECT count(*) FROM passkeys WHERE account_id = :who", who),
        count(owner, "SELECT count(*) FROM recovery_codes WHERE account_id = :who", who),
    )


def unhurried(owner: Engine, who: UUID) -> None:
    with owner.begin() as db:
        db.execute(
            update(AuthEmail)
            .where(AuthEmail.account_id == who)
            .values({AuthEmail.created_at: AuthEmail.created_at - timedelta(minutes=2)})
        )


def register(client: TestClient, key: Authenticator, name: str = "Desk key") -> Any:
    options = write(client, "/passkeys/options").json()["options"]
    return write(client, "/passkeys", {"credential": key.register(options), "name": name})


def new_authenticator(client: TestClient) -> tuple[pyotp.TOTP, Any]:
    totp = pyotp.TOTP(write(client, "/totp").json()["secret"])
    return totp, write(client, "/totp/confirm", {"code": totp.now()})


async def open_reset(
    engine: AsyncEngine, owner: Engine, tenant: UUID, who: UUID
) -> tuple[UUID, str]:
    requester = await account(engine, tenant, f"requester-{uuid7().hex}@acme.example")
    made = uuid7()
    with owner.begin() as db:
        db.execute(
            insert(SecondFactorReset).values(
                id=made,
                tenant_id=tenant,
                account_id=who,
                requested_by=requester,
                identity_check="Video call with their lead",
                code_hash=await hash_password("12345678"),
                needs_approval=True,
                expires_at=func.now() + timedelta(hours=24),
            )
        )
    return made, await pending(engine, owner, tenant, who, LinkPurpose.SECOND_FACTOR_RESET)


async def approve_as_admin(engine: AsyncEngine, tenant: UUID, reset: UUID) -> str:
    approver = await account(engine, tenant, f"approver-{uuid7().hex}@acme.example")
    ctx = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(approver),
        tenant_id=tenant,
        capabilities=frozenset({"auth.second_factors.reset"}),
        stepped_up_at=datetime.now(UTC),
    )
    try:
        async with transaction(engine, ctx) as scoped:
            await service.approve_second_factor_reset(scoped, reset)
    except Problem as error:
        return error.code
    return "approved"


async def test_listing_shows_passkeys_the_authenticator_and_recovery_codes_left(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "listing")
    stepped_up(owner, client)
    assert register(client, Authenticator(), "Yubikey").status_code == 201
    found = factors(client)
    assert (found["authenticator"], found["recovery_codes_left"]) == (True, 10)
    [key] = found["passkeys"]
    assert (key["name"], key["last_used_at"]) == ("Yubikey", None)
    assert set(key) == {"id", "name", "created_at", "last_used_at"}


@pytest.mark.parametrize("route", WRITES)
async def test_every_factor_write_needs_a_recent_step_up(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    route: tuple[str, dict[str, Any] | None],
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "unstepped")
    key = passkey_row(owner, tenant, who)
    before = held(owner, who)
    path, body = route
    response = write(client, path.format(id=key), body)
    assert problem(response) == (401, "auth.step_up_required")
    assert held(owner, who) == before
    assert mails(owner, who, EmailKind.FACTORS_CHANGED) == []


async def test_factor_writes_need_the_cross_site_token(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "forged")
    stepped_up(owner, client)
    assert problem(client.post(f"{BASE}/recovery-codes")) == (403, "auth.csrf")


async def test_a_confirmed_new_authenticator_replaces_the_old_one_only_on_confirm(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, old, at = await enrolled(client, company_engine, tenant, "newphone")
    token = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    before = events(owner, "totp.enrolled")
    stepped_up(owner, client)
    fresh = pyotp.TOTP(write(client, "/totp").json()["secret"])
    assert step_up(client, old.at(at + LATER)).status_code == 200
    assert check(client, token).status_code == 200
    now = datetime.now(UTC)
    confirmed = write(client, "/totp/confirm", {"code": fresh.at(now)})
    assert (confirmed.status_code, confirmed.json()["authenticator"]) == (200, True)
    assert problem(step_up(client, old.at(at + 2 * LATER))) == (422, "auth.step_up_failed")
    assert step_up(client, fresh.at(now + LATER)).status_code == 200
    assert held(owner, who)[0] == 1
    assert events(owner, "totp.enrolled") == before + 1
    assert len(mails(owner, who, EmailKind.FACTORS_CHANGED)) == 1
    assert problem(check(client, token)) == (410, "auth.link_expired")


async def test_a_wrong_confirmation_code_leaves_the_old_authenticator(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, old, at = await enrolled(client, company_engine, tenant, "mistyped")
    stepped_up(owner, client)
    fresh = pyotp.TOTP(write(client, "/totp").json()["secret"])
    wrong = next(f"{guess:06d}" for guess in range(10**6) if f"{guess:06d}" != fresh.now())
    response = write(client, "/totp/confirm", {"code": wrong})
    assert problem(response) == (422, "auth.authenticator_mismatch")
    assert response.json()["fields"] == {"code": response.json()["detail"]}
    assert mails(owner, who, EmailKind.FACTORS_CHANGED) == []
    assert step_up(client, old.at(at + LATER)).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_an_authenticator_can_be_added_to_a_passkey_only_account(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, _ = await with_passkey(client, company_engine, tenant, "keyonly")
    stepped_up(owner, client)
    _, confirmed = new_authenticator(client)
    assert confirmed.status_code == 200
    assert factors(client)["authenticator"] is True
    assert held(owner, who)[:2] == (1, 1)


async def test_a_passkey_added_while_signed_in_can_sign_in_and_its_registration_works_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "addkey")
    before = events(owner, "passkey.added")
    stepped_up(owner, client)
    key = Authenticator()
    options = write(client, "/passkeys/options").json()["options"]
    answer = key.register(options)
    added = write(client, "/passkeys", {"credential": answer, "name": "Laptop"})
    assert added.status_code == 201
    assert [found["name"] for found in added.json()["passkeys"]] == ["Laptop"]
    replayed = write(client, "/passkeys", {"credential": answer, "name": "Again"})
    assert problem(replayed) == (422, "auth.passkey_invalid")
    assert held(owner, who)[1] == 1
    assert events(owner, "passkey.added") == before + 1
    assert sign_in(client, email)["methods"] == ["passkey", "totp", "recovery_code"]
    assert passkey_answer(client, key).status_code == 200


async def test_registration_options_exclude_the_accounts_own_passkeys(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "exclude")
    stepped_up(owner, client)
    key = Authenticator()
    assert register(client, key).status_code == 201
    options = write(client, "/passkeys/options").json()["options"]
    assert [found["id"] for found in options["excludeCredentials"]] == [b64(key.credential_id)]


async def test_registration_options_name_their_command(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "optionscommand")
    ctx = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(who),
        tenant_id=tenant,
        session_id=session_of(owner, client.cookies[COOKIE]),
        stepped_up_at=datetime.now(UTC),
    )
    async with transaction(company_engine, ctx) as scoped:
        await second_factors.passkey_options(scoped)
        command = await scoped.db.scalar(text("SELECT current_setting('app.command', true)"))
    assert command == "auth.passkey_options"


async def test_a_malformed_or_already_registered_passkey_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "duplicate")
    other = await account(company_engine, tenant, f"other-{tenant.hex}@acme.example")
    stepped_up(owner, client)
    write(client, "/passkeys/options")
    malformed = write(client, "/passkeys", {"credential": {"id": "x", "type": "public-key"}})
    assert problem(malformed) == (422, "auth.passkey_invalid")
    key = Authenticator()
    with owner.begin() as db:
        db.execute(
            insert(Passkey).values(
                id=uuid7(),
                tenant_id=tenant,
                account_id=other,
                credential_id=key.credential_id,
                public_key=b"public",
                sign_count=0,
                name="Theirs",
            )
        )
    assert problem(register(client, key)) == (422, "auth.passkey_invalid")
    assert held(owner, who)[1] == 0


async def test_an_account_holds_at_most_ten_passkeys(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "tenkeys")
    for _ in range(10):
        passkey_row(owner, tenant, who)
    stepped_up(owner, client)
    assert problem(register(client, Authenticator())) == (409, "auth.too_many_passkeys")
    assert held(owner, who)[1] == 10


async def test_renaming_a_passkey_changes_only_its_name_and_revokes_nothing(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "rename")
    key = passkey_row(owner, tenant, who)
    token = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    before = events(owner, "passkey.renamed")
    stepped_up(owner, client)
    renamed = write(client, f"/passkeys/{key}/rename", {"name": "Work laptop"})
    assert renamed.status_code == 200
    assert [found["name"] for found in renamed.json()["passkeys"]] == ["Work laptop"]
    assert events(owner, "passkey.renamed") == before + 1
    assert check(client, token).status_code == 200
    assert mails(owner, who, EmailKind.FACTORS_CHANGED) == []


async def test_another_accounts_passkey_cannot_be_renamed_or_removed(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "meddler")
    neighbour = await account(company_engine, tenant, f"neighbour-{tenant.hex}@acme.example")
    elsewhere = await provision(company_engine)
    stranger = await account(company_engine, elsewhere, f"stranger-{elsewhere.hex}@acme.example")
    keys = [passkey_row(owner, tenant, neighbour), passkey_row(owner, elsewhere, stranger)]
    stepped_up(owner, client)
    for key in keys:
        renamed = write(client, f"/passkeys/{key}/rename", {"name": "Mine now"})
        assert problem(renamed) == (404, "auth.passkey_not_found")
        assert problem(write(client, f"/passkeys/{key}/remove")) == (
            404,
            "auth.passkey_not_found",
        )
    with owner.connect() as db:
        names = db.execute(select(Passkey.name).where(Passkey.id.in_(keys))).scalars().all()
    assert names == ["Old key", "Old key"]


async def test_removing_a_passkey_keeps_the_rest_and_mails_a_notice(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "removekey")
    gone, kept = passkey_row(owner, tenant, who, "Lost"), passkey_row(owner, tenant, who, "Kept")
    before = events(owner, "passkey.removed")
    stepped_up(owner, client)
    removed = write(client, f"/passkeys/{gone}/remove")
    assert removed.status_code == 200
    assert [found["id"] for found in removed.json()["passkeys"]] == [str(kept)]
    assert events(owner, "passkey.removed") == before + 1
    [notice] = mails(owner, who, EmailKind.FACTORS_CHANGED)
    assert "A passkey was removed" in notice.body
    assert notice.sealed_token is None


@pytest.mark.usefixtures("answering")
async def test_the_last_passkey_or_authenticator_cannot_be_removed(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, _ = await with_passkey(client, company_engine, tenant, "lastkey")
    [key] = factors(client)["passkeys"]
    stepped_up(owner, client)
    assert problem(write(client, f"/passkeys/{key['id']}/remove")) == (409, "auth.last_factor")
    assert held(owner, who)[1] == 1
    _, other, _, _ = await enrolled(client, company_engine, tenant, "lastapp")
    stepped_up(owner, client)
    assert problem(write(client, "/totp/remove")) == (409, "auth.last_factor")
    assert held(owner, other)[0] == 1


async def test_removing_the_authenticator_also_drops_a_pending_seed(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "dropseed")
    passkey_row(owner, tenant, who)
    stepped_up(owner, client)
    assert write(client, "/totp").status_code == 200
    assert held(owner, who)[0] == 2
    removed = write(client, "/totp/remove")
    assert (removed.status_code, removed.json()["authenticator"]) == (200, False)
    assert held(owner, who)[0] == 0
    assert problem(write(client, "/totp/remove")) == (404, "auth.no_authenticator")


@pytest.mark.concurrency
async def test_two_concurrent_removals_leave_a_factor(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "tworemovals")
    key = passkey_row(owner, tenant, who)
    session = session_of(owner, client.cookies[COOKIE])

    async def attempt(call: Callable[[RequestContext], Awaitable[object]]) -> str:
        ctx = RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(who),
            tenant_id=tenant,
            session_id=session,
            stepped_up_at=datetime.now(UTC),
        )
        try:
            async with transaction(company_engine, ctx) as scoped:
                await call(scoped)
        except Problem as error:
            return error.code
        return "removed"

    answers = await asyncio.gather(
        attempt(second_factors.remove_authenticator),
        attempt(lambda ctx: second_factors.remove_passkey(ctx, key)),
    )
    assert sorted(answers) == ["auth.last_factor", "removed"]
    assert sum(held(owner, who)[:2]) == 1


@pytest.mark.usefixtures("answering")
async def test_regenerating_recovery_codes_voids_the_old_ones_and_mails_a_notice(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _, old = await enrolled_with_codes(client, company_engine, tenant, "regen")
    stepped_up(owner, client)
    response = write(client, "/recovery-codes")
    fresh = response.json()["recovery_codes"]
    assert (response.status_code, len(set(fresh))) == (200, 10)
    assert len(mails(owner, who, EmailKind.FACTORS_CHANGED)) == 1
    sign_in(client, email)
    stale = client.post("/api/auth/sign-in/recovery-code", json={"code": old[0]})
    assert problem(stale) == (401, "auth.second_factor_failed")
    assert client.post("/api/auth/sign-in/recovery-code", json={"code": fresh[0]}).status_code == (
        200
    )


async def test_factor_changes_are_limited_per_account(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "limited")
    stepped_up(owner, client)
    assert write(client, "/recovery-codes").status_code == 200
    before = held(owner, who)
    assert problem(write(client, "/recovery-codes")) == (429, "auth.sent_recently")
    assert problem(register(client, Authenticator())) == (429, "auth.sent_recently")
    assert held(owner, who) == before
    assert len(mails(owner, who, EmailKind.FACTORS_CHANGED)) == 1
    unhurried(owner, who)
    assert register(client, Authenticator()).status_code == 201


@pytest.mark.parametrize("change", ["confirm", "add", "remove", "remove_totp", "regenerate"])
async def test_every_factor_change_revokes_open_links_and_cancels_an_open_reset(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine, change: str
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, f"change-{change}")
    key = passkey_row(owner, tenant, who)
    reset, token = await open_reset(company_engine, owner, tenant, who)
    stepped_up(owner, client)
    if change == "confirm":
        response = new_authenticator(client)[1]
    elif change == "add":
        response = register(client, Authenticator())
    elif change == "remove":
        response = write(client, f"/passkeys/{key}/remove")
    elif change == "remove_totp":
        response = write(client, "/totp/remove")
    else:
        response = write(client, "/recovery-codes")
    assert response.status_code in {200, 201}
    assert problem(check(client, token)) == (410, "auth.link_expired")
    with owner.connect() as db:
        cancelled = db.execute(
            select(SecondFactorReset.cancelled_at).where(SecondFactorReset.id == reset)
        ).scalar_one()
    assert cancelled is not None
    assert await approve_as_admin(company_engine, tenant, reset) == "auth.reset_closed"


@pytest.mark.usefixtures("answering")
async def test_a_recovery_code_steps_up_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _, codes = await enrolled_with_codes(client, company_engine, tenant, "codeup")
    before = events(owner, "session.stepped_up")
    stepped = client.post(
        "/api/auth/step-up/recovery-code", json={"code": codes[0]}, headers=csrf(client)
    )
    assert stepped.status_code == 200
    assert events(owner, "session.stepped_up") == before + 1
    other = TestClient(client.app, base_url="https://testserver")
    sign_in(other, email)
    reused = other.post("/api/auth/sign-in/recovery-code", json={"code": codes[0]})
    assert problem(reused) == (401, "auth.second_factor_failed")
    counted = guard(owner, who)[0]
    wrong = {"code": "AAAA-AAAA-AAAA-AAAA"}
    for _ in range(4):
        missed = client.post("/api/auth/step-up/recovery-code", json=wrong, headers=csrf(client))
        assert problem(missed) == (422, "auth.step_up_failed")
        assert missed.json()["fields"] == {"code": "That did not match."}
    headers = csrf(client)
    last = client.post("/api/auth/step-up/recovery-code", json=wrong, headers=headers)
    assert problem(last) == (401, "auth.signed_out")
    assert guard(owner, who)[0] == counted + 5


@pytest.mark.usefixtures("answering")
async def test_after_a_recovery_code_sign_in_a_new_authenticator_can_be_set_up(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _, codes = await enrolled_with_codes(client, company_engine, tenant, "lostphone")
    sign_in(client, email)
    assert client.post("/api/auth/sign-in/recovery-code", json={"code": codes[0]}).status_code == (
        200
    )
    stepped = client.post(
        "/api/auth/step-up/recovery-code", json={"code": codes[1]}, headers=csrf(client)
    )
    assert stepped.status_code == 200
    totp, confirmed = new_authenticator(client)
    assert confirmed.status_code == 200
    assert factors(client)["recovery_codes_left"] == 8
    sign_in(client, email)
    later = client.post("/api/auth/sign-in/totp", json={"code": totp.at(datetime.now(UTC) + LATER)})
    assert later.status_code == 200
    assert held(owner, who)[0] == 1


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_a_passkey_step_up_racing_a_passkey_removal_never_answers_busy(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, key = await with_passkey(client, company_engine, tenant, "racekey")
    passkey_row(owner, tenant, who, "Spare")
    [mine] = [found for found in factors(client)["passkeys"] if found["name"] == "Passkey"]
    stepped_up(owner, client)
    answer, headers = key.sign(step_up_options(client)), csrf(client)
    loop = asyncio.get_running_loop()
    with ThreadPoolExecutor(max_workers=2) as pool, owner.connect() as db:
        db.execute(select(Account.id).where(Account.id == who).with_for_update())
        racing = [
            loop.run_in_executor(pool, lambda: passkey_step_up(client, answer)),
            loop.run_in_executor(
                pool,
                lambda: client.post(f"{BASE}/passkeys/{mine['id']}/remove", headers=headers),
            ),
        ]
        await asyncio.sleep(1)
        db.rollback()
        answers = await asyncio.gather(*racing)
    statuses = sorted(response.status_code for response in answers)
    assert 409 not in statuses
    assert statuses in ([200, 200], [200, 422])
    assert held(owner, who)[1] == 1
