from datetime import UTC, datetime
from uuid import uuid7

from sqlalchemy import Engine, select, text
from sqlalchemy.orm import Session

from titlecrm.modules.tenants.models import Tenant, TenantStatus


def test_an_enum_and_a_moment_come_back_as_they_went_in(owner: Engine) -> None:
    tenant_id = uuid7()
    with Session(owner) as session, session.begin():
        session.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant_id)})
        session.add(
            Tenant(
                id=tenant_id,
                slug="orm-probe",
                name="Probe",
                status=TenantStatus.SUSPENDED,
                suspended_at=datetime.now(UTC),
            )
        )
        session.flush()
        session.expire_all()
        stored = session.scalars(select(Tenant).where(Tenant.id == tenant_id)).one()
        raw = session.execute(text("SELECT status FROM tenants WHERE id = :id"), {"id": tenant_id})
        assert stored.status is TenantStatus.SUSPENDED
        assert raw.scalar_one() == "suspended"
        assert stored.created_at.tzinfo is not None
