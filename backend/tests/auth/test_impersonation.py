from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import Engine, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import account, csrf, signed_in, use
from tests.auth.test_links import problem, stepped_up
from tests.conftest import provision
from tests.permissions.conftest import company, grant, join_role
from titlecrm.core.database import transaction
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.flows import digest
from titlecrm.modules.auth.models import AccountSession
from titlecrm.modules.auth.schemas import SupportAccessCreate
from titlecrm.modules.permissions.models import BuiltinRole, GrantEffect
from titlecrm.modules.staff.models import StaffMember
from titlecrm.modules.staff.rules import Origin

START = "/api/auth/impersonation"
END = "/api/auth/impersonation/end"
ACCESS = "/api/auth/support-access"
GRANT = f"{ACCESS}/grant"
REASON = "Customer reported a stuck order and asked us to look"


@pytest.fixture
async def platform(company_engine: AsyncEngine, owner: Engine) -> AsyncIterator[UUID]:
    made = await provision(company_engine)
    with owner.begin() as db:
        db.execute(text("UPDATE tenants SET is_platform = true WHERE id = :t"), {"t": made})
    yield made
    with owner.begin() as db:
        db.execute(text("UPDATE tenants SET is_platform = false WHERE id = :t"), {"t": made})


@dataclass
class Scene:
    client: TestClient
    owner: Engine
    platform: UUID
    tenant: UUID
    staff: UUID
    target: UUID
    staff_session: str = ""
    support: str = ""

    def body(self, **changes: Any) -> dict[str, Any]:
        return {
            "tenant_id": str(self.tenant),
            "account_id": str(self.target),
            "reason": REASON,
            **changes,
        }

    def allow(self, hours: int = 24) -> None:
        with self.owner.begin() as db:
            db.execute(
                text(
                    "INSERT INTO support_access_grants"
                    " (id, tenant_id, granted_by, expires_at)"
                    " VALUES (:id, :t, :by, now() + make_interval(hours => :h))"
                ),
                {"id": uuid7(), "t": self.tenant, "by": self.target, "h": hours},
            )

    def as_staff(self) -> None:
        use(self.client, self.staff_session)
        stepped_up(self.owner, self.client)

    def begin(self, **changes: Any) -> Any:
        self.as_staff()
        started = self.client.post(START, json=self.body(**changes), headers=csrf(self.client))
        if started.status_code == 201:
            self.support = started.cookies[COOKIE]
            use(self.client, self.support)
        return started

    def events(self, tenant: UUID, kind: str) -> list[dict[str, Any]]:
        with self.owner.connect() as db:
            rows = db.execute(
                text(
                    "SELECT detail FROM security_events WHERE tenant_id = :t AND kind = :k"
                    " ORDER BY created_at, id"
                ),
                {"t": tenant, "k": kind},
            ).all()
        return [row.detail for row in rows]


@pytest.fixture
async def scene(
    client: TestClient,
    company_engine: AsyncEngine,
    owner: Engine,
    platform: UUID,
    coded: UUID,
) -> Scene:
    staff = await account(company_engine, platform, f"support-{uuid7().hex}@platform.example")
    await grant(
        company_engine, platform, "platform.impersonate", GrantEffect.ALLOW, account_id=staff
    )
    target = await account(company_engine, coded, f"admin-{uuid7().hex}@acme.example")
    await join_role(company_engine, coded, target, BuiltinRole.ADMIN)
    found = Scene(client, owner, platform, coded, staff, target)
    found.staff_session = await signed_in(company_engine, platform, staff, "password+passkey")
    return found


def impersonated(scene: Scene) -> Any:
    scene.allow()
    started = scene.begin()
    assert started.status_code == 201
    return started


def my_session(scene: Scene) -> dict[str, Any]:
    return scene.client.get("/api/auth/me").json()


def test_platform_staff_with_a_grant_start_a_timed_session_as_the_person(scene: Scene) -> None:
    scene.allow()
    started = scene.begin()
    assert started.status_code == 201
    body = started.json()
    ends = datetime.fromisoformat(body["expires_at"])
    assert timedelta(minutes=29) < ends - datetime.now(UTC) <= timedelta(minutes=30)
    me = my_session(scene)
    assert (me["account_id"], me["tenant_id"]) == (str(scene.target), str(scene.tenant))
    assert me["impersonation"]["reason"] == REASON
    assert me["impersonation"]["by_name"] == "Asha Rao"
    assert datetime.fromisoformat(me["impersonation"]["ends_at"]) == ends


def test_the_banner_is_absent_for_ordinary_sessions(scene: Scene) -> None:
    scene.as_staff()
    assert my_session(scene)["impersonation"] is None


def test_the_session_is_capped_at_the_requested_minutes_and_the_grant(scene: Scene) -> None:
    scene.allow(hours=1)
    started = scene.begin(minutes=10)
    ends = datetime.fromisoformat(started.json()["expires_at"])
    assert ends - datetime.now(UTC) <= timedelta(minutes=10)
    assert scene.begin(minutes=61).status_code == 422
    assert scene.begin(minutes=True).status_code == 422


def test_a_session_ends_at_its_time_box(scene: Scene) -> None:
    impersonated(scene)
    with scene.owner.begin() as db:
        db.execute(
            update(AccountSession)
            .where(AccountSession.token_hash == digest(scene.support))
            .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
    assert problem(scene.client.get("/api/auth/me")) == (401, "auth.session_expired")


def test_no_grant_means_no_session(scene: Scene) -> None:
    assert problem(scene.begin()) == (404, "auth.support_unavailable")


def test_an_expired_or_revoked_grant_means_no_session(scene: Scene) -> None:
    with scene.owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO support_access_grants (id, tenant_id, granted_by, expires_at)"
                " VALUES (:id, :t, :by, now() - interval '1 minute')"
            ),
            {"id": uuid7(), "t": scene.tenant, "by": scene.target},
        )
    assert problem(scene.begin()) == (404, "auth.support_unavailable")
    scene.allow()
    with scene.owner.begin() as db:
        db.execute(
            text(
                "UPDATE support_access_grants SET revoked_at = now(), revoked_by = granted_by"
                " WHERE tenant_id = :t"
            ),
            {"t": scene.tenant},
        )
    assert problem(scene.begin()) == (404, "auth.support_unavailable")


async def test_platform_staff_signed_in_without_a_passkey_are_refused(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    scene.allow()
    scene.staff_session = await signed_in(
        company_engine, scene.platform, scene.staff, "password+totp"
    )
    assert problem(scene.begin()) == (403, "auth.passkey_required")


async def test_a_step_up_is_needed(scene: Scene) -> None:
    scene.allow()
    use(scene.client, scene.staff_session)
    refused = scene.client.post(START, json=scene.body(), headers=csrf(scene.client))
    assert problem(refused) == (401, "auth.step_up_required")


async def test_someone_in_an_ordinary_company_cannot_start_one_even_with_the_capability(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    other = await account(company_engine, scene.tenant, f"rogue-{uuid7().hex}@acme.example")
    await grant(
        company_engine, scene.tenant, "platform.impersonate", GrantEffect.ALLOW, account_id=other
    )
    scene.allow()
    use(scene.client, await signed_in(company_engine, scene.tenant, other, "password+passkey"))
    stepped_up(scene.owner, scene.client)
    refused = scene.client.post(START, json=scene.body(), headers=csrf(scene.client))
    assert problem(refused) == (403, "auth.not_platform_staff")


def test_a_short_reason_is_refused(scene: Scene) -> None:
    scene.allow()
    assert scene.begin(reason="because").status_code == 422


async def test_the_target_must_be_an_active_person_of_the_company(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    scene.allow()
    assert problem(scene.begin(account_id=str(uuid7()))) == (404, "auth.support_unavailable")
    assert problem(scene.begin(tenant_id=str(scene.platform))) == (404, "auth.support_unavailable")
    with scene.owner.begin() as db:
        db.execute(
            text("UPDATE accounts SET status = 'disabled' WHERE id = :a"), {"a": scene.target}
        )
    assert problem(scene.begin()) == (404, "auth.support_unavailable")


def test_a_starting_a_second_session_replaces_the_first(scene: Scene) -> None:
    impersonated(scene)
    first = scene.support
    scene.begin()
    use(scene.client, first)
    assert problem(scene.client.get("/api/auth/me")) == (401, "auth.signed_out")


def test_every_action_is_audited_with_both_identities(scene: Scene) -> None:
    impersonated(scene)
    added = scene.client.post(
        "/api/departments/add", json={"name": "Searchers"}, headers=csrf(scene.client)
    )
    assert added.status_code == 201
    with scene.owner.connect() as db:
        audited = db.execute(
            text(
                "SELECT actor_id, impersonator_id FROM audit_log"
                " WHERE tenant_id = :t AND table_name = 'departments'"
                " AND command = 'departments.create'"
            ),
            {"t": scene.tenant},
        ).all()
    assert audited
    assert {(row.actor_id, row.impersonator_id) for row in audited} == {(scene.target, scene.staff)}
    actions = scene.events(scene.tenant, "impersonation.action")
    assert ("/api/departments/add", "POST") in {
        (found["route"], found["method"]) for found in actions
    }
    assert all(found["impersonator"] == str(scene.staff) for found in actions)


def test_starting_and_ending_are_logged_in_both_companies(scene: Scene) -> None:
    impersonated(scene)
    mine = scene.events(scene.platform, "impersonation.started")
    theirs = scene.events(scene.tenant, "impersonation.started")
    assert (mine[0]["tenant"], mine[0]["reason"]) == (str(scene.tenant), REASON)
    assert (theirs[0]["by"], theirs[0]["reason"]) == (str(scene.staff), REASON)
    ended = scene.client.post(END, headers=csrf(scene.client))
    assert ended.json() == {"next": "signed_out"}
    assert scene.events(scene.platform, "impersonation.ended")
    assert scene.events(scene.tenant, "impersonation.ended")[0]["by"] == str(scene.staff)


def test_ending_signs_the_support_session_out(scene: Scene) -> None:
    impersonated(scene)
    token = scene.support
    assert scene.client.post(END, headers=csrf(scene.client)).status_code == 200
    use(scene.client, token)
    assert problem(scene.client.get("/api/auth/me")) == (401, "auth.signed_out")


def test_a_normal_session_cannot_end_a_support_session(scene: Scene) -> None:
    scene.as_staff()
    ended = scene.client.post(END, headers=csrf(scene.client))
    assert problem(ended) == (409, "auth.not_impersonating")


def test_signing_out_ends_the_support_session_and_logs_it(scene: Scene) -> None:
    impersonated(scene)
    assert scene.client.post("/api/auth/sign-out").status_code == 200
    assert scene.events(scene.tenant, "impersonation.ended")


def test_permission_changes_are_blocked(scene: Scene) -> None:
    impersonated(scene)
    body = {
        "grants": [
            {
                "kind": "person",
                "subject_id": str(scene.target),
                "capability": "leave.approve",
                "effect": "allow",
            }
        ],
        "reason": "Trying to widen access",
    }
    refused = scene.client.post("/api/permissions/changes", json=body, headers=csrf(scene.client))
    assert problem(refused) == (403, "auth.impersonation_blocked")
    roles = scene.client.post(
        "/api/permissions/roles/add", json={"name": "Sneaky"}, headers=csrf(scene.client)
    )
    assert problem(roles) == (403, "auth.impersonation_blocked")


def test_the_pay_reveal_is_blocked(scene: Scene) -> None:
    impersonated(scene)
    revealed = scene.client.post(
        f"/api/staff/{uuid7()}/pay/reveal", json={"field": "pan"}, headers=csrf(scene.client)
    )
    assert problem(revealed) == (403, "auth.impersonation_blocked")


def test_password_and_second_factor_changes_are_blocked(scene: Scene) -> None:
    impersonated(scene)
    headers = csrf(scene.client)
    for path, body in (
        ("/api/auth/password", {"current_password": "x" * 16, "password": "y" * 20}),
        ("/api/auth/email-change", {"email": "new@acme.example"}),
        ("/api/auth/second-factors/totp", None),
        ("/api/auth/second-factors/passkeys/options", None),
        ("/api/auth/second-factors/recovery-codes", None),
        ("/api/auth/step-up/password", {"password": "x" * 16}),
        ("/api/auth/sign-out-everywhere", None),
        ("/api/auth/sessions/sign-out-others", None),
    ):
        refused = scene.client.post(path, json=body, headers=headers)
        assert problem(refused) == (403, "auth.impersonation_blocked"), path


def test_blocked_attempts_are_logged_as_such(scene: Scene) -> None:
    impersonated(scene)
    scene.client.post(
        "/api/permissions/roles/add", json={"name": "Sneaky"}, headers=csrf(scene.client)
    )
    blocked = scene.events(scene.tenant, "impersonation.blocked")
    assert blocked
    assert blocked[0]["capability"] == "permissions.manage"


def test_passkey_only_capabilities_are_not_available_to_a_support_session(scene: Scene) -> None:
    impersonated(scene)
    me = my_session(scene)
    assert "permissions.manage" not in me["capabilities"]
    assert "payroll.approve" in me["withheld"]


def test_ordinary_work_is_allowed(scene: Scene) -> None:
    impersonated(scene)
    assert scene.client.get("/api/departments").status_code == 200


async def test_admin_support_access_lifecycle(scene: Scene, company_engine: AsyncEngine) -> None:
    use(
        scene.client,
        await signed_in(company_engine, scene.tenant, scene.target, "password+passkey"),
    )
    stepped_up(scene.owner, scene.client)
    made = scene.client.post(
        GRANT, json={"hours": 2, "note": "Stuck order"}, headers=csrf(scene.client)
    )
    assert made.status_code == 201
    assert scene.client.get(ACCESS).json()[0]["note"] == "Stuck order"
    assert scene.events(scene.tenant, "support_access.granted")
    admin = await signed_in(company_engine, scene.tenant, scene.target, "password+passkey")
    assert scene.begin().status_code == 201
    use(scene.client, admin)
    stepped_up(scene.owner, scene.client)
    revoked = scene.client.post(f"{ACCESS}/revoke", headers=csrf(scene.client))
    assert revoked.json() == {"revoked": 1}
    assert problem(scene.begin()) == (404, "auth.support_unavailable")


async def test_support_access_cannot_be_managed_from_a_support_session(scene: Scene) -> None:
    impersonated(scene)
    refused = scene.client.post(GRANT, json={"hours": 1}, headers=csrf(scene.client))
    assert problem(refused) == (403, "auth.impersonation_blocked")


async def test_support_access_needs_a_step_up(scene: Scene, company_engine: AsyncEngine) -> None:
    use(
        scene.client,
        await signed_in(company_engine, scene.tenant, scene.target, "password+passkey"),
    )
    refused = scene.client.post(GRANT, json={"hours": 1}, headers=csrf(scene.client))
    assert problem(refused) == (401, "auth.step_up_required")


async def test_a_disabled_staff_account_ends_its_support_sessions(scene: Scene) -> None:
    impersonated(scene)
    with scene.owner.begin() as db:
        db.execute(
            text("UPDATE accounts SET status = 'disabled' WHERE id = :a"), {"a": scene.staff}
        )
    assert problem(scene.client.get("/api/auth/me")) == (401, "auth.signed_out")


async def test_only_one_company_can_be_the_platform(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    second = await provision(company_engine)
    with pytest.raises(Exception, match="uq_tenants_is_platform"), scene.owner.begin() as db:
        db.execute(text("UPDATE tenants SET is_platform = true WHERE id = :t"), {"t": second})


def test_reads_are_logged_even_when_the_client_claims_to_be_polling(scene: Scene) -> None:
    impersonated(scene)
    before = len(scene.events(scene.tenant, "impersonation.action"))
    polled = scene.client.get("/api/departments", headers={"x-poll": "1"})
    assert polled.status_code == 200
    actions = scene.events(scene.tenant, "impersonation.action")
    assert len(actions) == before + 1
    assert (actions[-1]["route"], actions[-1]["method"]) == ("/api/departments", "GET")


def test_a_write_and_its_action_row_commit_together(scene: Scene) -> None:
    impersonated(scene)
    added = scene.client.post(
        "/api/departments/add", json={"name": "Closers"}, headers=csrf(scene.client)
    )
    assert added.status_code == 201
    actions = scene.events(scene.tenant, "impersonation.action")
    assert [found["route"] for found in actions].count("/api/departments/add") == 1


def test_privacy_processing_and_retention_are_blocked_in_a_support_session(scene: Scene) -> None:
    impersonated(scene)
    headers = csrf(scene.client)
    for path, body in (
        (f"/api/privacy/requests/{uuid7()}/process", {"decision": "complete"}),
        ("/api/privacy/retention/change", {"kind": "notifications", "keep_days": 400}),
        ("/api/privacy/retention/run", None),
    ):
        refused = scene.client.post(path, json=body, headers=headers)
        assert problem(refused) == (403, "auth.impersonation_blocked"), path


def test_leaving_and_reactivating_a_person_are_blocked_in_a_support_session(scene: Scene) -> None:
    impersonated(scene)
    headers = csrf(scene.client)
    member = uuid7()
    for path, body in (
        (f"/api/staff/{member}/notice", {"reason": "Resigned from the role"}),
        (f"/api/staff/{member}/leave", {"left_on": "2026-10-01", "reason": "Resigned"}),
        (f"/api/staff/{member}/reactivate", None),
    ):
        refused = scene.client.post(path, json=body, headers=headers)
        assert problem(refused) == (403, "auth.impersonation_blocked"), path


def test_report_exports_are_blocked_in_a_support_session(scene: Scene) -> None:
    impersonated(scene)
    refused = scene.client.post(
        "/api/reports/exports/add", json={"kind": "revenue"}, headers=csrf(scene.client)
    )
    assert problem(refused) == (403, "auth.impersonation_blocked")


async def test_starting_a_session_queues_a_prompt_security_check(scene: Scene, jobs: None) -> None:
    impersonated(scene)
    with scene.owner.connect() as db:
        queued = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = 'notifications.watch_security'"
                " AND args ->> 'tenant_id' = :t"
            ),
            {"t": str(scene.tenant)},
        ).scalar_one()
    assert queued >= 1


def test_a_session_dies_when_its_grant_is_revoked_even_if_the_session_row_survives(
    scene: Scene,
) -> None:
    impersonated(scene)
    assert scene.client.get("/api/departments").status_code == 200
    with scene.owner.begin() as db:
        db.execute(
            text(
                "UPDATE support_access_grants SET revoked_at = now(), revoked_by = granted_by"
                " WHERE tenant_id = :t"
            ),
            {"t": scene.tenant},
        )
    assert problem(scene.client.get("/api/auth/me")) == (401, "auth.signed_out")


async def test_revoking_leaves_grants_that_had_already_expired_untouched(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    with scene.owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO support_access_grants (id, tenant_id, granted_by, expires_at)"
                " VALUES (:id, :t, :by, now() - interval '1 minute')"
            ),
            {"id": uuid7(), "t": scene.tenant, "by": scene.target},
        )
    scene.allow()
    use(
        scene.client,
        await signed_in(company_engine, scene.tenant, scene.target, "password+passkey"),
    )
    stepped_up(scene.owner, scene.client)
    assert scene.client.post(f"{ACCESS}/revoke", headers=csrf(scene.client)).status_code == 200
    with scene.owner.connect() as db:
        stamped = db.execute(
            text(
                "SELECT count(*) FROM support_access_grants"
                " WHERE tenant_id = :t AND revoked_at IS NOT NULL"
            ),
            {"t": scene.tenant},
        ).scalar_one()
    assert stamped == 1


def test_support_access_hours_must_be_a_number_not_text() -> None:
    with pytest.raises(ValidationError):
        SupportAccessCreate.model_validate({"hours": "4"})
    assert SupportAccessCreate.model_validate({"hours": 4}).hours == 4


async def test_pay_reads_and_personal_details_are_hidden_in_a_support_session(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    member = uuid7()
    async with transaction(company_engine, company(scene.tenant)) as ctx:
        ctx.db.add(
            StaffMember(
                id=member,
                tenant_id=scene.tenant,
                full_name="Private Person",
                origin=Origin.ADDED,
                joined_on=date(2024, 1, 1),
                phone_e164="+919876543210",
                born_on=date(1990, 2, 3),
            )
        )
    impersonated(scene)
    assert problem(scene.client.get("/api/payroll/runs")) == (403, "auth.impersonation_blocked")
    shown = scene.client.get(f"/api/staff/{member}").json()
    assert (shown["full_name"], shown["phone_e164"], shown["born_on"]) == (
        "Private Person",
        None,
        None,
    )
    grants = my_session(scene)["grants"]
    assert {"pay.view", "people.personal", "people.reveal_ids", "roles.manage"}.isdisjoint(grants)
    assert grants["people.view"] == "company"
