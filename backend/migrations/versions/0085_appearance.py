import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0085"
down_revision = "0084"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "appearance_choices",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("layout", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("appearance_choices", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "account_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_appearance_choices_tenant_id_account_id_accounts"),
        ),
        sa.UniqueConstraint(
            "tenant_id", "account_id", name=op.f("uq_appearance_choices_tenant_id_account_id")
        ),
        sa.CheckConstraint(
            "layout IN ('main', 'reference')", name=op.f("ck_appearance_choices_layout")
        ),
    )
    company_table("appearance_choices")


def downgrade() -> None:
    op.drop_table("appearance_choices")
