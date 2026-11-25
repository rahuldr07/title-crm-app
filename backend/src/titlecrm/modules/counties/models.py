from datetime import datetime
from uuid import UUID

from sqlalchemy import ForeignKeyConstraint, Index, UniqueConstraint, func, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of, words_index
from titlecrm.modules.counties.rules import LinkHealth


class County(CompanyRecord):
    __tablename__ = "counties"
    __table_args__ = company_table_args(
        Index(
            "uq_counties_tenant_id_state_lower_name",
            "tenant_id",
            "state",
            func.lower("name"),
            unique=True,
        ),
        words_index(__tablename__, "name"),
    )

    state: Mapped[str]
    name: Mapped[str]
    fips: Mapped[str | None]
    index_start_year: Mapped[int | None]
    notes: Mapped[str | None]


class CountyLink(CompanyRecord):
    __tablename__ = "county_links"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "county_id"], ["counties.tenant_id", "counties.id"], ondelete="CASCADE"
        ),
        UniqueConstraint("tenant_id", "county_id", "kind"),
        Index("ix_county_links_tenant_id_last_status", "tenant_id", "last_status"),
        Index(
            "ix_county_links_failing",
            "tenant_id",
            postgresql_where=text("last_status IN ('broken', 'moved', 'login_required', 'slow')"),
        ),
        one_of("last_status", LinkHealth),
    )

    county_id: Mapped[UUID]
    kind: Mapped[str]
    url: Mapped[str | None]
    last_status: Mapped[LinkHealth] = mapped_column(
        Choice(LinkHealth), server_default=text("'unchecked'")
    )
    status_since_at: Mapped[datetime | None]
    last_checked_at: Mapped[datetime | None]
    last_ms: Mapped[int | None]
    last_error: Mapped[str | None]
