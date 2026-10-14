from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import Text

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.assignment.rules import OnChange, RuleKind


def to_member(local: str = "staff_member_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["staff_members.tenant_id", "staff_members.id"], ondelete="CASCADE"
    )


class AssignmentSettings(CompanyRecord):
    __tablename__ = "assignment_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"), one_of("on_change", OnChange)
    )

    enforce_availability: Mapped[bool] = mapped_column(server_default=text("true"))
    enforce_target: Mapped[bool] = mapped_column(server_default=text("true"))
    enforce_place: Mapped[bool] = mapped_column(server_default=text("true"))
    enforce_product: Mapped[bool] = mapped_column(server_default=text("true"))
    auto_place: Mapped[bool] = mapped_column(server_default=text("true"))
    on_change: Mapped[OnChange] = mapped_column(Choice(OnChange), server_default=text("'new'"))


class AssignmentRule(CompanyRecord):
    __tablename__ = "assignment_rules"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        ForeignKeyConstraint(["tenant_id", "product_id"], ["products.tenant_id", "products.id"]),
        ForeignKeyConstraint(
            ["tenant_id", "county_id"], ["counties.tenant_id", "counties.id"], ondelete="CASCADE"
        ),
        one_of("kind", RuleKind),
        CheckConstraint(
            "stage IN ('search', 'search_qc', 'typing', 'typing_qc', 'rts')", name="stage"
        ),
        CheckConstraint("state ~ '^[A-Z]{2}$'", name="state"),
        CheckConstraint("char_length(name) BETWEEN 1 AND 120", name="name"),
        CheckConstraint("position >= 1", name="position"),
        Index(
            "uq_assignment_rules_tenant_id_lower_name", "tenant_id", func.lower("name"), unique=True
        ),
        Index("ix_assignment_rules_tenant_id_position", "tenant_id", "position"),
    )

    name: Mapped[str]
    kind: Mapped[RuleKind] = mapped_column(Choice(RuleKind))
    enabled: Mapped[bool] = mapped_column(server_default=text("true"))
    position: Mapped[int]
    stage: Mapped[str | None]
    client_id: Mapped[UUID | None]
    product_id: Mapped[UUID | None]
    county_id: Mapped[UUID | None]
    state: Mapped[str | None]


class AssignmentRulePerson(CompanyRecord):
    __tablename__ = "assignment_rule_people"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "rule_id"],
            ["assignment_rules.tenant_id", "assignment_rules.id"],
            ondelete="CASCADE",
        ),
        to_member(),
        UniqueConstraint("tenant_id", "rule_id", "staff_member_id"),
        Index("ix_assignment_rule_people_staff_member_id", "staff_member_id"),
    )

    rule_id: Mapped[UUID]
    staff_member_id: Mapped[UUID]


class AssignmentLevel(CompanyRecord):
    __tablename__ = "assignment_levels"
    __table_args__ = company_table_args(
        CheckConstraint("char_length(name) BETWEEN 1 AND 80", name="name"),
        CheckConstraint("array_position(states, NULL) IS NULL", name="states_filled"),
        Index(
            "uq_assignment_levels_tenant_id_lower_name",
            "tenant_id",
            func.lower("name"),
            unique=True,
        ),
    )

    name: Mapped[str]
    note: Mapped[str | None]
    all_states: Mapped[bool] = mapped_column(server_default=text("false"))
    states: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    all_products: Mapped[bool] = mapped_column(server_default=text("false"))


class AssignmentLevelProduct(CompanyRecord):
    __tablename__ = "assignment_level_products"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "level_id"],
            ["assignment_levels.tenant_id", "assignment_levels.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "product_id"], ["products.tenant_id", "products.id"], ondelete="CASCADE"
        ),
        UniqueConstraint("tenant_id", "level_id", "product_id"),
    )

    level_id: Mapped[UUID]
    product_id: Mapped[UUID]


class AssignmentLevelCounty(CompanyRecord):
    __tablename__ = "assignment_level_counties"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "level_id"],
            ["assignment_levels.tenant_id", "assignment_levels.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["tenant_id", "county_id"], ["counties.tenant_id", "counties.id"], ondelete="CASCADE"
        ),
        UniqueConstraint("tenant_id", "level_id", "county_id"),
        CheckConstraint("state ~ '^[A-Z]{2}$'", name="state"),
    )

    level_id: Mapped[UUID]
    county_id: Mapped[UUID]
    state: Mapped[str]


class AssignmentLevelMember(CompanyRecord):
    __tablename__ = "assignment_level_members"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "level_id"],
            ["assignment_levels.tenant_id", "assignment_levels.id"],
        ),
        to_member(),
        UniqueConstraint("tenant_id", "staff_member_id"),
        Index("ix_assignment_level_members_level_id", "level_id"),
    )

    level_id: Mapped[UUID]
    staff_member_id: Mapped[UUID]
