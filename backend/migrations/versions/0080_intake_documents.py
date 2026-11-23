import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_keys, enable_tenant_rls, grant_app, stamps

revision = "0080"
down_revision = "0079"
branch_labels = None
depends_on = None

PAGES = "intake_pages"
ATTACHMENTS = "intake_attachments"
DRAFTS = "intake_drafts"
ROLES = "'form', 'other', 'file'"
READ_STATES = "'read', 'scanned', 'partly_scanned', 'unreadable', 'locked', 'not_a_document'"


def upgrade() -> None:
    op.create_table(
        PAGES,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("attachment_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.BigInteger(), nullable=False),
        sa.Column("width", sa.REAL(), nullable=False),
        sa.Column("height", sa.REAL(), nullable=False),
        sa.Column("image_key", sa.Text(), nullable=False),
        sa.Column("thumb_key", sa.Text(), nullable=False),
        sa.Column("scanned", sa.Boolean(), nullable=False),
        sa.Column("lines", postgresql.JSONB(), nullable=False),
        *stamps(),
        *company_keys(PAGES, account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "attachment_id"],
            [f"{ATTACHMENTS}.tenant_id", f"{ATTACHMENTS}.id"],
            name=op.f(f"fk_{PAGES}_tenant_id_attachment_id_{ATTACHMENTS}"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "attachment_id",
            "number",
            name=op.f(f"uq_{PAGES}_tenant_id_attachment_id_number"),
        ),
        sa.CheckConstraint("number >= 1", name=op.f(f"ck_{PAGES}_number")),
    )
    enable_tenant_rls(PAGES)
    grant_app(PAGES, "append")
    op.add_column(ATTACHMENTS, sa.Column("role", sa.Text(), nullable=True))
    op.add_column(ATTACHMENTS, sa.Column("read_state", sa.Text(), nullable=True))
    op.add_column(ATTACHMENTS, sa.Column("page_count", sa.BigInteger(), nullable=True))
    op.add_column(ATTACHMENTS, sa.Column("pages_kept", sa.BigInteger(), nullable=True))
    op.create_check_constraint(op.f(f"ck_{ATTACHMENTS}_role"), ATTACHMENTS, f"role IN ({ROLES})")
    op.create_check_constraint(
        op.f(f"ck_{ATTACHMENTS}_read_state"), ATTACHMENTS, f"read_state IN ({READ_STATES})"
    )
    for name in ("parcel_number", "legal_description", "lender"):
        op.add_column(DRAFTS, sa.Column(name, sa.Text(), nullable=True))
    for name, empty in (("former_names", "'[]'"), ("instructions", "'[]'"), ("readings", "'{}'")):
        op.add_column(
            DRAFTS,
            sa.Column(
                name, postgresql.JSONB(), server_default=sa.text(f"{empty}::jsonb"), nullable=False
            ),
        )
    op.add_column(
        DRAFTS, sa.Column("reading", sa.Text(), server_default=sa.text("'done'"), nullable=False)
    )
    op.add_column(
        DRAFTS, sa.Column("applied", sa.Boolean(), server_default=sa.text("false"), nullable=False)
    )
    op.create_check_constraint(
        op.f(f"ck_{DRAFTS}_reading"), DRAFTS, "reading IN ('reading', 'done')"
    )


def downgrade() -> None:
    op.drop_constraint(op.f(f"ck_{DRAFTS}_reading"), DRAFTS, type_="check")
    for name in (
        "applied",
        "reading",
        "readings",
        "instructions",
        "former_names",
        "lender",
        "legal_description",
        "parcel_number",
    ):
        op.drop_column(DRAFTS, name)
    op.drop_constraint(op.f(f"ck_{ATTACHMENTS}_read_state"), ATTACHMENTS, type_="check")
    op.drop_constraint(op.f(f"ck_{ATTACHMENTS}_role"), ATTACHMENTS, type_="check")
    for name in ("pages_kept", "page_count", "read_state", "role"):
        op.drop_column(ATTACHMENTS, name)
    op.drop_table(PAGES)
