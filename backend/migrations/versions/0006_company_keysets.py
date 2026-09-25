import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_table

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "company_keysets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("keyset", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("purpose IN ('aead', 'mac')", name=op.f("ck_company_keysets_purpose")),
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f("fk_company_keysets_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_company_keysets")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f("uq_company_keysets_tenant_id_id")),
        sa.UniqueConstraint(
            "tenant_id", "purpose", name=op.f("uq_company_keysets_tenant_id_purpose")
        ),
    )
    company_table("company_keysets", access="append", exclude=("keyset",))


def downgrade() -> None:
    op.drop_table("company_keysets")
