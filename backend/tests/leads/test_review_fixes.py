import asyncio
from datetime import UTC, datetime
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.leads.test_leads import LEADS, PEOPLE, admin, make, served, staff
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.modules.leads.loading import lock_lead
from titlecrm.modules.leads.models import LeadActivity

__all__ = ["served", "staff"]
HEADER = "company_name,note\n"


def test_an_unquoted_carriage_return_in_an_import_is_a_422_not_a_crash(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    for body in ("\r0", HEADER + "A\r0,x\n", HEADER + "A," + "x" * 200_000 + "\n"):
        for dry_run in (True, False):
            refused = http.post(f"{LEADS}/import", json={"csv": body, "dry_run": dry_run})
            assert refused.status_code == 422, (body[:20], refused.text)
            assert refused.json()["code"] in {"leads.import_header", "leads.import_invalid"}


def test_a_closed_lead_cannot_be_flagged_by_a_later_change(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http, flagged=True)
    closed = http.post(f"{LEADS}/{made['id']}/lose", json={"reason": "Went elsewhere"})
    assert closed.status_code == 200, closed.text
    assert closed.json()["flagged"] is False
    again = http.post(f"{LEADS}/{made['id']}/change", json={"flagged": True, "notes": "x"}).json()
    assert (again["status"], again["flagged"], again["notes"]) == ("lost", False, "x")
    revived = http.post(f"{LEADS}/{made['id']}/change", json={"status": "contacted"}).json()
    assert revived["flagged"] is False
    flagged = http.post(f"{LEADS}/{made['id']}/change", json={"flagged": True}).json()
    assert (flagged["status"], flagged["flagged"]) == ("contacted", True)


async def test_locking_a_lead_does_not_block_a_new_activity_on_it(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = admin(served, tenant)
    lead_id = UUID(make(http)["id"])
    who = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(PEOPLE[tenant]),
        tenant_id=tenant,
        capabilities=frozenset({"leads.view", "leads.manage"}),
    )

    async def add_activity() -> None:
        async with transaction(company_engine, who) as scoped:
            scoped.db.add(
                LeadActivity(
                    tenant_id=tenant,
                    lead_id=lead_id,
                    kind="note",
                    summary="while locked",
                    occurred_at=datetime.now(UTC),
                )
            )
            await scoped.db.flush()

    async with transaction(company_engine, who) as holder:
        await lock_lead(holder, lead_id)
        await asyncio.wait_for(add_activity(), timeout=3)


def test_the_audit_log_leaves_out_a_leads_expected_value(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = make(http, expected_value="12500.50")
    http.post(f"{LEADS}/{made['id']}/change", json={"expected_value": "999.00"})
    with owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT old_values::text, new_values::text, redacted_changes FROM audit_log"
                " WHERE tenant_id = :t AND table_name = 'leads'"
            ),
            {"t": tenant},
        ).all()
    assert rows
    for old, new, _ in rows:
        assert "expected_value" not in (old or "") + (new or "")
        assert "12500.50" not in (old or "") + (new or "")
    assert any("expected_value" in (names or []) for _, _, names in rows)
