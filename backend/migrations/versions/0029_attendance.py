from typing import Any
from uuid import UUID

import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0029"
down_revision = "0028"
branch_labels = None
depends_on = None

EVERYONE = ("staff", "lead", "admin")
CAPABILITIES = (
    ("attendance.punch", "Punch in and out and ask for corrections, overtime and swaps", EVERYONE),
    ("attendance.view", "See the team's attendance, rosters and late logins", ("lead", "admin")),
    (
        "attendance.manage",
        "Manage sites, shifts, rosters and attendance rules, and decide for every department",
        ("admin",),
    ),
)
DECISIONS = "'approved', 'refused'"


def member_key(table: str, column: str = "staff_member_id") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["staff_members.tenant_id", "staff_members.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_staff_members"),
    )


def shift_key(table: str, column: str = "shift_id") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["attendance_shifts.tenant_id", "attendance_shifts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_attendance_shifts"),
    )


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def base() -> list[sa.Column[UUID]]:
    return [
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
    ]


def decision_columns() -> list[sa.Column[Any]]:
    return [
        sa.Column("decision", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
    ]


def decision_checks(table: str) -> list[sa.Constraint]:
    return [
        account_key(table, "decided_by_id"),
        sa.CheckConstraint(f"decision IN ({DECISIONS})", name=op.f(f"ck_{table}_decision")),
        sa.CheckConstraint(
            "(decision IS NULL) = (decided_at IS NULL)", name=op.f(f"ck_{table}_decided_at")
        ),
    ]


def upgrade() -> None:
    op.create_table(
        "attendance_sites",
        *base(),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("latitude", sa.Numeric(9, 6), nullable=False),
        sa.Column("longitude", sa.Numeric(9, 6), nullable=False),
        sa.Column("radius_metres", sa.BigInteger(), server_default=sa.text("250"), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("attendance_sites", account=False),
        sa.CheckConstraint(
            "latitude BETWEEN -90 AND 90", name=op.f("ck_attendance_sites_latitude")
        ),
        sa.CheckConstraint(
            "longitude BETWEEN -180 AND 180", name=op.f("ck_attendance_sites_longitude")
        ),
        sa.CheckConstraint(
            "radius_metres BETWEEN 10 AND 10000", name=op.f("ck_attendance_sites_radius")
        ),
    )
    company_table("attendance_sites")
    op.create_table(
        "attendance_shifts",
        *base(),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("starts_time", sa.Time(), nullable=False),
        sa.Column("duration_minutes", sa.BigInteger(), nullable=False),
        sa.Column("colour", sa.Text(), nullable=True),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("attendance_shifts", account=False),
        sa.UniqueConstraint("tenant_id", "code", name=op.f("uq_attendance_shifts_tenant_id_code")),
        sa.CheckConstraint(
            "code ~ '^[a-z][a-z0-9_]{1,39}$'", name=op.f("ck_attendance_shifts_code_format")
        ),
        sa.CheckConstraint(
            "duration_minutes BETWEEN 60 AND 960", name=op.f("ck_attendance_shifts_duration")
        ),
    )
    company_table("attendance_shifts")
    op.create_table(
        "attendance_roster_days",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("weekday", sa.BigInteger(), nullable=False),
        sa.Column("shift_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("attendance_roster_days", account=False),
        member_key("attendance_roster_days"),
        shift_key("attendance_roster_days"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            "weekday",
            name=op.f("uq_attendance_roster_days_tenant_id_staff_member_id_weekday"),
        ),
        sa.CheckConstraint(
            "weekday BETWEEN 1 AND 7", name=op.f("ck_attendance_roster_days_weekday")
        ),
    )
    company_table("attendance_roster_days")
    op.create_table(
        "attendance_roster_entries",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("shift_id", sa.Uuid(), nullable=True),
        sa.Column("source", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("attendance_roster_entries", account=False),
        member_key("attendance_roster_entries"),
        shift_key("attendance_roster_entries"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            "work_on",
            name=op.f("uq_attendance_roster_entries_tenant_id_staff_member_id_work_on"),
        ),
        sa.CheckConstraint(
            "source IN ('planned', 'swap', 'change')",
            name=op.f("ck_attendance_roster_entries_source"),
        ),
    )
    op.create_index(
        "ix_attendance_roster_entries_tenant_id_work_on",
        "attendance_roster_entries",
        ["tenant_id", "work_on"],
    )
    company_table("attendance_roster_entries")
    op.create_table(
        "attendance_punches",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("direction", sa.Text(), nullable=False),
        sa.Column("punched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column(
            "location_consent", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("latitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("longitude", sa.Numeric(9, 6), nullable=True),
        sa.Column("accuracy_metres", sa.BigInteger(), nullable=True),
        sa.Column("site_id", sa.Uuid(), nullable=True),
        sa.Column("flag_reason", sa.Text(), nullable=True),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("attendance_punches", account=False),
        member_key("attendance_punches"),
        sa.ForeignKeyConstraint(
            ["tenant_id", "site_id"],
            ["attendance_sites.tenant_id", "attendance_sites.id"],
            name=op.f("fk_attendance_punches_tenant_id_site_id_attendance_sites"),
        ),
        account_key("attendance_punches", "created_by_id"),
        sa.CheckConstraint(
            "direction IN ('in', 'out')", name=op.f("ck_attendance_punches_direction")
        ),
        sa.CheckConstraint(
            "source IN ('app', 'correction')", name=op.f("ck_attendance_punches_source")
        ),
        sa.CheckConstraint(
            "flag_reason IN ('outside_site', 'no_location')",
            name=op.f("ck_attendance_punches_flag_reason"),
        ),
        sa.CheckConstraint(
            "location_consent OR (latitude IS NULL AND longitude IS NULL)",
            name=op.f("ck_attendance_punches_location_needs_consent"),
        ),
        sa.CheckConstraint(
            "(latitude IS NULL) = (longitude IS NULL)",
            name=op.f("ck_attendance_punches_location_pair"),
        ),
    )
    op.create_index(
        "ix_attendance_punches_tenant_id_staff_member_id_punched_at",
        "attendance_punches",
        ["tenant_id", "staff_member_id", "punched_at"],
    )
    op.create_index(
        "ix_attendance_punches_tenant_id_work_on", "attendance_punches", ["tenant_id", "work_on"]
    )
    company_table("attendance_punches", access="append")
    op.create_table(
        "attendance_corrections",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("claimed_in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("claimed_out_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        *decision_columns(),
        *stamps(),
        *company_keys("attendance_corrections", account=False),
        member_key("attendance_corrections"),
        *decision_checks("attendance_corrections"),
        sa.CheckConstraint(
            "kind IN ('missed_in', 'missed_out', 'no_punch')",
            name=op.f("ck_attendance_corrections_kind"),
        ),
    )
    op.create_index(
        "uq_attendance_corrections_open",
        "attendance_corrections",
        ["tenant_id", "staff_member_id", "work_on"],
        unique=True,
        postgresql_where=sa.text("decision IS NULL"),
    )
    company_table("attendance_corrections")
    op.create_table(
        "attendance_overtime_claims",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("minutes", sa.BigInteger(), nullable=False),
        sa.Column("computed_minutes", sa.BigInteger(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        *decision_columns(),
        *stamps(),
        *company_keys("attendance_overtime_claims", account=False),
        member_key("attendance_overtime_claims"),
        *decision_checks("attendance_overtime_claims"),
        sa.CheckConstraint("minutes > 0", name=op.f("ck_attendance_overtime_claims_minutes")),
        sa.CheckConstraint(
            "computed_minutes >= 0", name=op.f("ck_attendance_overtime_claims_computed")
        ),
    )
    op.create_index(
        "uq_attendance_overtime_claims_live",
        "attendance_overtime_claims",
        ["tenant_id", "staff_member_id", "work_on"],
        unique=True,
        postgresql_where=sa.text("decision IS DISTINCT FROM 'refused'"),
    )
    company_table("attendance_overtime_claims")
    op.create_table(
        "attendance_shift_swaps",
        *base(),
        sa.Column("requester_staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("cover_staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("cover_response", sa.Text(), nullable=True),
        sa.Column("cover_responded_at", sa.DateTime(timezone=True), nullable=True),
        *decision_columns(),
        *stamps(),
        *company_keys("attendance_shift_swaps", account=False),
        member_key("attendance_shift_swaps", "requester_staff_member_id"),
        member_key("attendance_shift_swaps", "cover_staff_member_id"),
        *decision_checks("attendance_shift_swaps"),
        sa.CheckConstraint(
            "requester_staff_member_id <> cover_staff_member_id",
            name=op.f("ck_attendance_shift_swaps_two_people"),
        ),
        sa.CheckConstraint(
            "cover_response IN ('agreed', 'declined')",
            name=op.f("ck_attendance_shift_swaps_cover_response"),
        ),
        sa.CheckConstraint(
            "(cover_response IS NULL) = (cover_responded_at IS NULL)",
            name=op.f("ck_attendance_shift_swaps_cover_responded_at"),
        ),
    )
    op.create_index(
        "uq_attendance_shift_swaps_open",
        "attendance_shift_swaps",
        ["tenant_id", "requester_staff_member_id", "work_on"],
        unique=True,
        postgresql_where=sa.text("decision IS NULL"),
    )
    company_table("attendance_shift_swaps")
    op.create_table(
        "attendance_settings",
        *base(),
        sa.Column(
            "late_grace_minutes", sa.BigInteger(), server_default=sa.text("10"), nullable=False
        ),
        sa.Column(
            "overtime_min_minutes", sa.BigInteger(), server_default=sa.text("15"), nullable=False
        ),
        sa.Column(
            "overtime_monthly_cap_minutes",
            sa.BigInteger(),
            server_default=sa.text("1200"),
            nullable=False,
        ),
        sa.Column(
            "overtime_needs_approval",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "overtime_rate_bps", sa.BigInteger(), server_default=sa.text("20000"), nullable=False
        ),
        *stamps(),
        *company_keys("attendance_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_attendance_settings_tenant_id")),
        sa.CheckConstraint(
            "late_grace_minutes BETWEEN 0 AND 120", name=op.f("ck_attendance_settings_grace")
        ),
        sa.CheckConstraint(
            "overtime_min_minutes BETWEEN 1 AND 240",
            name=op.f("ck_attendance_settings_overtime_min"),
        ),
        sa.CheckConstraint(
            "overtime_monthly_cap_minutes >= 0", name=op.f("ck_attendance_settings_overtime_cap")
        ),
        sa.CheckConstraint(
            "overtime_rate_bps >= 10000", name=op.f("ck_attendance_settings_overtime_rate")
        ),
    )
    company_table("attendance_settings")
    op.create_table(
        "attendance_late_reviews",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("waived", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("waived_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("attendance_late_reviews", account=False),
        member_key("attendance_late_reviews"),
        account_key("attendance_late_reviews", "waived_by_id"),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            "work_on",
            name=op.f("uq_attendance_late_reviews_tenant_id_staff_member_id_work_on"),
        ),
    )
    company_table("attendance_late_reviews")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in (
        "attendance_late_reviews",
        "attendance_settings",
        "attendance_shift_swaps",
        "attendance_overtime_claims",
        "attendance_corrections",
        "attendance_punches",
        "attendance_roster_entries",
        "attendance_roster_days",
        "attendance_shifts",
        "attendance_sites",
    ):
        op.drop_table(table)
