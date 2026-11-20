from alembic import op

revision = "0076"
down_revision = "0075"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE auth_emails VALIDATE CONSTRAINT ck_auth_emails_kind")


def downgrade() -> None:
    pass
