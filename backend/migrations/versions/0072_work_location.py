import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0072"
down_revision = "0071"
branch_labels = None
depends_on = None

KINDS = "'missed_in', 'missed_out', 'no_punch'"
LOCATIONS = "'office', 'home'"


def kinds(values: str) -> None:
    op.execute("ALTER TABLE attendance_corrections DROP CONSTRAINT ck_attendance_corrections_kind")
    op.execute(
        "ALTER TABLE attendance_corrections ADD CONSTRAINT ck_attendance_corrections_kind"
        f" CHECK (kind IN ({values})) NOT VALID"
    )


def upgrade() -> None:
    op.create_table(
        "attendance_work_places",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("attendance_work_places", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
            name=op.f("fk_attendance_work_places_tenant_id_staff_member_id_staff_members"),
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            "work_on",
            name=op.f("uq_attendance_work_places_tenant_id_staff_member_id_work_on"),
        ),
        sa.CheckConstraint(
            f"location IN ({LOCATIONS})", name=op.f("ck_attendance_work_places_location")
        ),
    )
    company_table("attendance_work_places")
    op.add_column("attendance_corrections", sa.Column("location", sa.Text(), nullable=True))
    op.execute(
        "ALTER TABLE attendance_corrections ADD CONSTRAINT ck_attendance_corrections_location"
        f" CHECK (location IN ({LOCATIONS})) NOT VALID"
    )
    kinds(f"{KINDS}, 'location'")


def downgrade() -> None:
    op.execute("DELETE FROM attendance_corrections WHERE kind = 'location'")
    kinds(KINDS)
    op.execute(
        "ALTER TABLE attendance_corrections DROP CONSTRAINT ck_attendance_corrections_location"
    )
    op.drop_column("attendance_corrections", "location")
    op.drop_table("attendance_work_places")
