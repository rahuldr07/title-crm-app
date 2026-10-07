import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import create_definer

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

REASONS = (
    "signed_out",
    "signed_out_everywhere",
    "signed_out_others",
    "revoked",
    "admin_revoked",
    "credentials_changed",
    "replaced",
    "expired",
    "too_many_tries",
)
KINDS = (
    "'invite', 'password_reset', 'password_changed', 'email_change', 'email_changed',"
    " 'recovery', 'second_factors_removed', 'second_factor_reset',"
    " 'second_factor_reset_started', 'second_factors_changed', 'recovery_refused'"
)
NEW_KINDS = ("sign_in_code", "new_device")
OLD_RECORD = "record_security_event(uuid, uuid, text, jsonb)"
RECORD_SIGNATURE = "record_security_event(uuid, uuid, text, jsonb, inet, text, uuid, text)"
RECORD = """
CREATE FUNCTION record_security_event(
  p_tenant uuid, p_account uuid, p_kind text, p_detail jsonb,
  p_ip inet, p_device text, p_session uuid, p_request text
) RETURNS void
{header}
AS $$
BEGIN
  IF p_tenant IS NULL AND current_setting('app.scope', true) IS DISTINCT FROM 'anonymous' THEN
    RAISE EXCEPTION 'an event without a company is written only in the anonymous scope'
      USING ERRCODE = '42501';
  END IF;
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid
     AND p_tenant IS NOT NULL THEN
    RAISE EXCEPTION 'an event cannot be written into another company' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.security_events
    (id, tenant_id, account_id, kind, detail, ip_address, device, session_id, request_id)
  VALUES (gen_random_uuid(), p_tenant, p_account, p_kind, p_detail,
    p_ip, p_device, p_session, p_request);
END
$$
"""
PREVIOUS_RECORD = """
CREATE FUNCTION record_security_event(
  p_tenant uuid, p_account uuid, p_kind text, p_detail jsonb
) RETURNS void
{header}
AS $$
BEGIN
  IF p_tenant IS NULL AND current_setting('app.scope', true) IS DISTINCT FROM 'anonymous' THEN
    RAISE EXCEPTION 'an event without a company is written only in the anonymous scope'
      USING ERRCODE = '42501';
  END IF;
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid
     AND p_tenant IS NOT NULL THEN
    RAISE EXCEPTION 'an event cannot be written into another company' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.security_events (id, tenant_id, account_id, kind, detail)
  VALUES (gen_random_uuid(), p_tenant, p_account, p_kind, p_detail);
END
$$
"""


def listed(values: tuple[str, ...]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def kinds(values: str) -> None:
    op.drop_constraint(op.f("ck_auth_emails_kind"), "auth_emails", type_="check")
    op.execute(
        f"ALTER TABLE auth_emails ADD CONSTRAINT ck_auth_emails_kind CHECK (kind IN ({values}))"
    )


def upgrade() -> None:
    for column in (
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("device", sa.Text(), nullable=True),
        sa.Column("remember", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("revoked_reason", sa.Text(), nullable=True),
    ):
        op.add_column("account_sessions", column)
    op.create_check_constraint(
        op.f("ck_account_sessions_revoked_reason"),
        "account_sessions",
        f"revoked_reason IS NULL OR revoked_reason IN ({listed(REASONS)})",
    )
    for column in (
        sa.Column("remember", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("email_code_hash", sa.Text(), nullable=True),
        sa.Column("email_code_sent_at", sa.DateTime(timezone=True), nullable=True),
    ):
        op.add_column("login_challenges", column)
    op.add_column(
        "sign_in_policies",
        sa.Column("email_code_new_devices", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    for column in (
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("device", sa.Text(), nullable=True),
        sa.Column("session_id", sa.Uuid(), nullable=True),
        sa.Column("request_id", sa.Text(), nullable=True),
    ):
        op.add_column("security_events", column)
    op.create_index(
        "ix_security_events_tenant_id_created_at_id",
        "security_events",
        ["tenant_id", "created_at", "id"],
    )
    op.create_index(
        "ix_security_events_tenant_id_account_id_created_at",
        "security_events",
        ["tenant_id", "account_id", "created_at"],
    )
    kinds(f"{KINDS}, {listed(NEW_KINDS)}")
    op.execute(f"DROP FUNCTION {OLD_RECORD}")
    create_definer(RECORD_SIGNATURE, RECORD, anonymous_only=False)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {RECORD_SIGNATURE}")
    create_definer(OLD_RECORD, PREVIOUS_RECORD, anonymous_only=False)
    found = sa.table("auth_emails", sa.column("kind"))
    op.execute(sa.delete(found).where(found.c.kind.in_(NEW_KINDS)))
    kinds(KINDS)
    op.drop_index("ix_security_events_tenant_id_account_id_created_at", "security_events")
    op.drop_index("ix_security_events_tenant_id_created_at_id", "security_events")
    for column in ("request_id", "session_id", "device", "ip_address"):
        op.drop_column("security_events", column)
    op.drop_column("sign_in_policies", "email_code_new_devices")
    for column in ("email_code_sent_at", "email_code_hash", "remember"):
        op.drop_column("login_challenges", column)
    op.drop_constraint(
        op.f("ck_account_sessions_revoked_reason"), "account_sessions", type_="check"
    )
    for column in ("revoked_reason", "remember", "device", "ip_address"):
        op.drop_column("account_sessions", column)
