from uuid import UUID

from sqlalchemy import ForeignKeyConstraint, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.appearance.rules import Layout


class AppearanceChoice(CompanyRecord):
    __tablename__ = "appearance_choices"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "account_id"], ["accounts.tenant_id", "accounts.id"]),
        UniqueConstraint("tenant_id", "account_id"),
        one_of("layout", Layout),
    )

    account_id: Mapped[UUID]
    layout: Mapped[Layout] = mapped_column(Choice(Layout))
