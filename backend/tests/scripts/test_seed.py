from collections.abc import Iterator
from datetime import UTC, datetime
from uuid import uuid7

import pytest
import tink
from sqlalchemy import Engine, func, select, text
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import Session
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from scripts import seed
from scripts.seed_base import Options
from tests.auth.conftest import PASSWORD
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.modules.auth.models import Account, AccountStatus, AuthEmail
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.clients.models import Client, Product, RateCard
from titlecrm.modules.counties.models import County
from titlecrm.modules.invoices.models import Invoice, Payment
from titlecrm.modules.leads.models import Lead
from titlecrm.modules.orders.models import Order, OrderRating
from titlecrm.modules.sla.models import PromiseRule
from titlecrm.modules.staff.models import StaffMember

ANCHOR = datetime(2026, 10, 14, 12, 0, tzinfo=UTC)
SEED_PASSWORD = "river lantern copper meadow"


@pytest.fixture
def configured(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv(
        "TITLECRM_MASTER_KEYSET",
        keysets.serialize(
            tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM), secret_key_access.TOKEN
        ),
    )
    settings.cache_clear()
    crypto.master.cache_clear()
    yield
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


def options(slug: str, environment: str = "test") -> Options:
    return Options(
        slug=slug,
        name="Keystone Abstract",
        scale="small",
        admin_email=f"harry-{slug}@keystone.example",
        admin_name="Harry Whitfield",
        domain=f"{slug}.example",
        password=SEED_PASSWORD,
        orders_per_invoice=None,
        anchor=ANCHOR,
        environment=environment,
    )


def counted(owner: Engine, tenant_slug: str) -> dict[str, int]:
    with Session(owner) as db:
        tenant = db.execute(
            text("SELECT id FROM tenants WHERE slug = :slug"), {"slug": tenant_slug}
        ).scalar_one()

        def of(model: type) -> int:
            return (
                db.scalar(select(func.count()).select_from(model).where(model.tenant_id == tenant))
                or 0
            )

        found = {
            "clients": of(Client),
            "products": of(Product),
            "rate_cards": of(RateCard),
            "promise_rules": of(PromiseRule),
            "counties": of(County),
            "staff": of(StaffMember),
            "accounts": of(Account),
            "orders": of(Order),
            "ratings": of(OrderRating),
            "invoices": of(Invoice),
            "payments": of(Payment),
            "leads": of(Lead),
        }
        found["sent"] = (
            db.scalar(
                select(func.count())
                .select_from(Order)
                .where(Order.tenant_id == tenant, Order.status_code == "sent")
            )
            or 0
        )
        found["defects"] = (
            db.scalar(
                select(func.count())
                .select_from(OrderRating)
                .where(OrderRating.tenant_id == tenant, OrderRating.defect.is_(True))
            )
            or 0
        )
    return found


async def test_the_small_seed_builds_the_company_and_a_second_run_does_nothing(
    configured: None, company_engine: AsyncEngine, owner: Engine
) -> None:
    slug = f"seed-{uuid7().hex[:10]}"
    first = await seed.run(company_engine, options(slug))
    found = counted(owner, slug)
    assert found["clients"] == 2
    assert found["products"] == 10
    assert found["promise_rules"] >= 6
    assert found["counties"] >= 5
    assert found["staff"] == 10
    assert found["accounts"] == 11
    assert found["leads"] == 3
    assert found["orders"] >= 18
    assert found["sent"] >= 9
    assert found["ratings"] >= 20
    assert found["defects"] >= 1
    assert found["invoices"] >= 4
    assert found["payments"] >= 1
    assert any("password" in line for line in first)
    again = await seed.run(company_engine, options(slug))
    assert again == [f"company {slug} is already seeded; nothing to do"]
    assert counted(owner, slug) == found


async def test_seeded_accounts_can_sign_in_and_the_invites_are_not_mailed(
    configured: None, company_engine: AsyncEngine, owner: Engine
) -> None:
    slug = f"seed-{uuid7().hex[:10]}"
    await seed.run(company_engine, options(slug))
    with Session(owner) as db:
        tenant = db.execute(
            text("SELECT id FROM tenants WHERE slug = :slug"), {"slug": slug}
        ).scalar_one()
        accounts = list(db.scalars(select(Account).where(Account.tenant_id == tenant)))
        unsent = db.scalar(
            select(func.count())
            .select_from(AuthEmail)
            .where(AuthEmail.tenant_id == tenant, AuthEmail.sent_at.is_(None))
        )
    assert accounts
    assert {a.status for a in accounts} == {AccountStatus.ACTIVE}
    assert unsent == 0
    assert (await verify_password(SEED_PASSWORD, accounts[0].password_hash))[0]
    assert not (await verify_password(PASSWORD, accounts[0].password_hash))[0]


async def test_staging_leaves_the_accounts_invited_without_a_password(
    configured: None, company_engine: AsyncEngine, owner: Engine
) -> None:
    slug = f"seed-{uuid7().hex[:10]}"
    lines = await seed.run(company_engine, options(slug, "staging"))
    with Session(owner) as db:
        tenant = db.execute(
            text("SELECT id FROM tenants WHERE slug = :slug"), {"slug": slug}
        ).scalar_one()
        accounts = list(db.scalars(select(Account).where(Account.tenant_id == tenant)))
    assert {a.status for a in accounts} == {AccountStatus.INVITED}
    assert {a.password_hash for a in accounts} == {None}
    assert not any(SEED_PASSWORD in line for line in lines)


async def test_production_is_refused_before_anything_is_written(
    configured: None, company_engine: AsyncEngine, owner: Engine
) -> None:
    slug = f"seed-{uuid7().hex[:10]}"
    with pytest.raises(seed.Refused, match="production"):
        await seed.run(company_engine, options(slug, "production"))
    with Session(owner) as db:
        found = db.execute(text("SELECT count(*) FROM tenants WHERE slug = :slug"), {"slug": slug})
        assert found.scalar_one() == 0


async def test_a_company_that_was_not_seeded_is_left_alone(
    configured: None, company_engine: AsyncEngine, owner: Engine
) -> None:
    slug = f"seed-{uuid7().hex[:10]}"
    await seed.provision(
        company_engine,
        seed.NewCompany(
            slug, "Someone Else", f"a-{slug}@other.example", "A", id=seed.tenant_id_for(slug)
        ),
    )
    with pytest.raises(seed.Refused, match="not seeded"):
        await seed.run(company_engine, options(slug))


def test_the_guard_accepts_only_safe_environments_unless_allowed() -> None:
    for safe in ("development", "test", "staging"):
        seed.refuse_unsafe(safe)
    with pytest.raises(seed.Refused, match="--allow"):
        seed.refuse_unsafe("production")
    with pytest.raises(seed.Refused):
        seed.refuse_unsafe("anything-else")
    seed.refuse_unsafe("production", allow=True)


def test_the_allow_flag_reaches_the_options() -> None:
    assert seed.options_from(seed.parse(["--allow"]), "production").allow is True
    assert seed.options_from(seed.parse([]), "production").allow is False
