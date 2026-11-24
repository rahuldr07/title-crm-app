from datetime import date
from importlib import import_module
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    audit,
    company_keys,
    create_definer,
    create_sql_definer,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)
from titlecrm.core.orm import Access, Xid8

revision = "0081"
down_revision = "0080"
branch_labels = None
depends_on = None

ADDED = date(2026, 11, 24)
USE, GROUPS, ANNOUNCE, MODERATE = "chat.use", "chat.groups.create", "chat.announce", "chat.moderate"
PERMISSIONS = {
    USE: ("Read and write in their conversations and start direct messages", "work", "own"),
    GROUPS: ("Make a group", "manage", "company"),
    ANNOUNCE: ("Post in Announcements", "manage", "company"),
    MODERATE: (
        "Remove any message in a room, group or Announcements they are in, and archive a group",
        "manage",
        "company",
    ),
}
EVERYONE = (USE,)
TEMPLATES = {
    "admin": (USE, GROUPS, ANNOUNCE, MODERATE),
    "ops": (USE, GROUPS, ANNOUNCE),
    "lead": (USE, GROUPS),
    "hr": (USE, GROUPS, ANNOUNCE),
    "processor": EVERYONE,
    "qc": EVERYONE,
    "sales": EVERYONE,
    "accounts": EVERYONE,
}
KINDS = "'direct', 'room', 'group', 'announce', 'order'"
EMOJI = "'👍', '✅', '👀', '🙏'"
BODY = "char_length(body) BETWEEN 1 AND 4000"
USER = "nullif(current_setting('app.user_id', true), '')::uuid"
NO_IMPERSONATOR = "coalesce(current_setting('app.impersonator', true), '') = ''"
MINE_SIGNATURE = "chat_my_conversations()"
MINE = """
CREATE FUNCTION chat_my_conversations() RETURNS uuid[]
{header}
AS $$
  SELECT CASE WHEN coalesce(current_setting('app.impersonator', true), '') <> '' THEN '{}'
  ELSE ARRAY(
    SELECT m.conversation_id FROM public.chat_members m
     WHERE m.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
       AND m.account_id = nullif(current_setting('app.user_id', true), '')::uuid
       AND m.left_at IS NULL
    UNION
    SELECT c.id FROM public.chat_conversations c
     WHERE c.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
       AND c.kind = 'announce'
       AND nullif(current_setting('app.user_id', true), '')::uuid IS NOT NULL
    UNION
    SELECT c.id FROM public.chat_conversations c
     WHERE c.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
       AND c.created_by = nullif(current_setting('app.user_id', true), '')::uuid
       AND NOT EXISTS (
         SELECT FROM public.chat_members m
          WHERE m.tenant_id = c.tenant_id AND m.conversation_id = c.id
       )
  ) END
$$
"""
SYSTEM_SIGNATURE = "chat_system()"
SYSTEM = """
CREATE FUNCTION chat_system() RETURNS boolean
{header}
AS $$
  SELECT coalesce(current_setting('app.chat_system', true), '') = 'on'
$$
"""
GUARDED = (
    "chat_messages",
    "chat_mentions",
    "chat_message_orders",
    "chat_message_revisions",
    "chat_reactions",
    "chat_counters",
    "chat_members",
)
MINE_ANY = "= ANY ((SELECT chat_my_conversations())::uuid[])"
SYSTEM_OR = "(SELECT chat_system()) OR "
FIXED_SIGNATURE = "chat_fixed()"
FIXED = """
CREATE FUNCTION chat_fixed() RETURNS trigger
{header}
AS $$
BEGIN
  IF public.chat_system() THEN
    RETURN new;
  END IF;
  IF tg_table_name = 'chat_conversations' THEN
    IF (new.kind, new.direct_a, new.direct_b, new.department_id, new.order_id, new.created_by)
       IS DISTINCT FROM
       (old.kind, old.direct_a, old.direct_b, old.department_id, old.order_id, old.created_by) THEN
      RAISE EXCEPTION 'chat.fixed' USING ERRCODE = 'CHT01';
    END IF;
  ELSIF tg_op = 'UPDATE' THEN
    IF (new.conversation_id, new.account_id) IS DISTINCT FROM (old.conversation_id, old.account_id)
    THEN
      RAISE EXCEPTION 'chat.fixed' USING ERRCODE = 'CHT01';
    END IF;
  ELSIF EXISTS (
    SELECT FROM public.chat_conversations c
     WHERE c.tenant_id = new.tenant_id AND c.id = new.conversation_id
       AND c.kind = 'direct' AND new.account_id NOT IN (c.direct_a, c.direct_b)
  ) THEN
    RAISE EXCEPTION 'chat.not_in_pair' USING ERRCODE = 'CHT02';
  END IF;
  RETURN new;
END
$$
"""
SEED = """
INSERT INTO chat_conversations (id, tenant_id, kind, title)
  SELECT gen_random_uuid(), t.id, 'announce', 'Announcements' FROM tenants t;
INSERT INTO chat_conversations (id, tenant_id, kind, title, department_id)
  SELECT gen_random_uuid(), d.tenant_id, 'room', d.name, d.id
    FROM departments d WHERE d.retired_at IS NULL;
INSERT INTO chat_counters (id, tenant_id, conversation_id)
  SELECT gen_random_uuid(), c.tenant_id, c.id FROM chat_conversations c;
INSERT INTO chat_members (id, tenant_id, conversation_id, account_id)
  SELECT gen_random_uuid(), c.tenant_id, c.id, p.account_id
    FROM chat_conversations c
    CROSS JOIN LATERAL (
      SELECT s.account_id
        FROM staff_departments sd
        JOIN staff_members s ON s.tenant_id = sd.tenant_id AND s.id = sd.staff_member_id
        JOIN departments d ON d.tenant_id = sd.tenant_id AND d.id = sd.department_id
       WHERE sd.tenant_id = c.tenant_id AND d.retired_at IS NULL
         AND s.account_id IS NOT NULL AND s.employment_status <> 'left'
         AND (d.id = c.department_id OR d.qc_of_department_id = c.department_id)
      UNION
      SELECT dm.account_id
        FROM department_members dm
        JOIN role_members rm ON rm.tenant_id = dm.tenant_id AND rm.account_id = dm.account_id
        JOIN roles r ON r.tenant_id = rm.tenant_id AND r.id = rm.role_id
       WHERE dm.tenant_id = c.tenant_id AND dm.department_id = c.department_id
         AND r.key = 'lead' AND (rm.ends_at IS NULL OR rm.ends_at > now())
    ) p
    JOIN accounts a ON a.tenant_id = c.tenant_id AND a.id = p.account_id AND a.status = 'active'
   WHERE c.kind = 'room';
INSERT INTO chat_member_state (id, tenant_id, conversation_id, account_id)
  SELECT gen_random_uuid(), m.tenant_id, m.conversation_id, m.account_id FROM chat_members m
"""
GRANTED = """
INSERT INTO role_grants (id, tenant_id, role_id, permission, scope)
  SELECT gen_random_uuid(), r.tenant_id, r.id, g.key, g.value
    FROM roles r
    LEFT JOIN role_templates t ON t.key = r.template_key
    CROSS JOIN LATERAL jsonb_each_text(coalesce(t.grants, '{"chat.use": "own"}')) AS g
   WHERE NOT r.is_owner AND g.key LIKE 'chat.%'
ON CONFLICT DO NOTHING
"""
DEFAULTS_SIGNATURE = "install_chat_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_chat_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.schedules (id, tenant_id, job, local_time, days, time_zone, next_run_at)
  VALUES (gen_random_uuid(), p_tenant, 'chat.sync_rooms', '01:30', 127,
    coalesce((SELECT staff_tz FROM public.company_settings WHERE tenant_id = p_tenant),
             'Asia/Kolkata'), now() + interval '1 day')
  ON CONFLICT DO NOTHING;
END
$$
"""
BEFORE = (
    "  PERFORM public.install_workflow_defaults(p_id);\n"
    "  PERFORM public.install_sla_defaults(p_id);\n"
    "  PERFORM public.install_staff_defaults(p_id);\n"
    "  PERFORM public.install_notification_defaults(p_id);\n"
    "  PERFORM public.install_privacy_defaults(p_id);\n"
    "  PERFORM public.install_payroll_defaults(p_id);\n"
    "  PERFORM public.install_report_defaults(p_id);\n"
)
AFTER = BEFORE + "  PERFORM public.install_chat_defaults(p_id);\n"
CATALOGUE = sa.table(
    "permission_catalogue",
    sa.column("key", sa.Text()),
    sa.column("area", sa.Text()),
    sa.column("level", sa.Text()),
    sa.column("sensitive", sa.Boolean()),
    sa.column("needs_passkey", sa.Boolean()),
    sa.column("added_in", sa.Date()),
)
SCOPES = sa.table(
    "permission_scopes", sa.column("permission", sa.Text()), sa.column("scope", sa.Text())
)
TEMPLATE_ROWS = sa.table(
    "role_templates", sa.column("key", sa.Text()), sa.column("grants", postgresql.JSONB())
)
ROLE_GRANTS = sa.table("role_grants", sa.column("permission", sa.Text()))


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def key(table: str, column: str, target: str) -> sa.Constraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        [f"{target}.tenant_id", f"{target}.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_{target}"),
    )


def account(table: str, column: str = "account_id") -> sa.Constraint:
    return key(table, column, "accounts")


def conversation(table: str, name: str | None = None) -> sa.Constraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "conversation_id"],
        ["chat_conversations.tenant_id", "chat_conversations.id"],
        name=op.f(name or f"fk_{table}_tenant_id_conversation_id_chat_conversations"),
        ondelete="CASCADE",
    )


def message(table: str) -> sa.Constraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "conversation_id", "message_id"],
        ["chat_messages.tenant_id", "chat_messages.conversation_id", "chat_messages.id"],
        name=op.f(f"fk_{table}_message"),
        ondelete="CASCADE",
    )


def seq(table: str, name: str | None = None) -> sa.Constraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "conversation_id", "seq"],
        ["chat_messages.tenant_id", "chat_messages.conversation_id", "chat_messages.seq"],
        name=op.f(name or f"fk_{table}_tenant_id_conversation_id_seq_chat_messages"),
        ondelete="CASCADE",
    )


def unique(table: str, *columns: str) -> sa.Constraint:
    return sa.UniqueConstraint(
        "tenant_id", *columns, name=op.f(f"uq_{table}_tenant_id_{'_'.join(columns)}")
    )


def check(table: str, name: str, expression: str) -> sa.Constraint:
    return sa.CheckConstraint(expression, name=op.f(f"ck_{table}_{name}"))


def uuid(name: str, nullable: bool = False) -> sa.Column[Any]:
    return sa.Column(name, sa.Uuid(), nullable=nullable)


def moment(name: str, nullable: bool = True) -> sa.Column[Any]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        server_default=None if nullable else sa.text("now()"),
        nullable=nullable,
    )


def changed() -> sa.Column[Any]:
    return sa.Column(
        "changed_xid", Xid8(), server_default=sa.text("pg_current_xact_id()"), nullable=False
    )


def flag(name: str, default: str) -> sa.Column[Any]:
    return sa.Column(name, sa.Boolean(), server_default=sa.text(default), nullable=False)


def table(name: str, *items: Any, audited: bool = False, access: Access = "crud") -> None:
    op.create_table(
        name,
        uuid("id"),
        uuid("tenant_id"),
        *items,
        *stamps(),
        *company_keys(name, account=False),
    )
    enable_tenant_rls(name)
    grant_app(name, access)
    if audited:
        audit(name)


def tables() -> None:
    c = "chat_conversations"
    table(
        c,
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=True),
        uuid("department_id", True),
        uuid("order_id", True),
        uuid("direct_a", True),
        uuid("direct_b", True),
        sa.Column("who_adds", sa.Text(), server_default=sa.text("'owners'"), nullable=False),
        uuid("created_by", True),
        moment("retired_at"),
        key(c, "department_id", "departments"),
        key(c, "order_id", "orders"),
        account(c, "direct_a"),
        account(c, "direct_b"),
        account(c, "created_by"),
        unique(c, "direct_a", "direct_b"),
        check(c, "kind", f"kind IN ({KINDS})"),
        check(c, "who_adds", "who_adds IN ('owners', 'anyone')"),
        check(
            c,
            "direct",
            "(kind = 'direct' AND direct_a < direct_b)"
            " OR (kind <> 'direct' AND direct_a IS NULL AND direct_b IS NULL)",
        ),
        check(c, "group_title", "kind <> 'group' OR char_length(title) BETWEEN 1 AND 60"),
        audited=True,
        access="edit",
    )
    op.create_index("ix_chat_conversations_tenant_id_created_by", c, ["tenant_id", "created_by"])
    for kind, columns in (
        ("room", ["tenant_id", "department_id"]),
        ("announce", ["tenant_id"]),
        ("order", ["tenant_id", "order_id"]),
    ):
        op.create_index(
            f"uq_{c}_{kind}",
            c,
            columns,
            unique=True,
            postgresql_where=sa.text(f"kind = '{kind}'"),
        )
    t = "chat_counters"
    table(
        t,
        uuid("conversation_id"),
        sa.Column("last_seq", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        moment("last_message_at"),
        changed(),
        conversation(t),
        unique(t, "conversation_id"),
    )
    t = "chat_members"
    table(
        t,
        uuid("conversation_id"),
        uuid("account_id"),
        sa.Column("role", sa.Text(), server_default=sa.text("'member'"), nullable=False),
        moment("joined_at", nullable=False),
        moment("left_at"),
        changed(),
        conversation(t),
        account(t),
        unique(t, "conversation_id", "account_id"),
        check(t, "role", "role IN ('owner', 'member')"),
        audited=True,
        access="edit",
    )
    op.create_index(
        "ix_chat_members_current",
        t,
        ["tenant_id", "account_id"],
        postgresql_where=sa.text("left_at IS NULL"),
    )
    t = "chat_member_state"
    table(
        t,
        uuid("conversation_id"),
        uuid("account_id"),
        sa.Column("last_read_seq", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        moment("muted_until"),
        flag("pinned", "false"),
        flag("hidden", "false"),
        changed(),
        conversation(t, "fk_chat_member_state_conversation"),
        account(t),
        unique(t, "conversation_id", "account_id"),
    )
    op.create_index(
        "ix_chat_member_state_tenant_id_account_id_changed_xid",
        t,
        ["tenant_id", "account_id", "changed_xid"],
    )
    t = "chat_messages"
    table(
        t,
        uuid("conversation_id"),
        sa.Column("seq", sa.BigInteger(), nullable=False),
        uuid("author_id"),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("reply_to_seq", sa.BigInteger(), nullable=True),
        uuid("client_id"),
        moment("edited_at"),
        moment("removed_at"),
        uuid("removed_by", True),
        changed(),
        conversation(t),
        account(t, "author_id"),
        account(t, "removed_by"),
        unique(t, "conversation_id", "seq"),
        unique(t, "conversation_id", "id"),
        unique(t, "author_id", "client_id"),
        check(t, "body", BODY),
    )
    op.create_index(
        "ix_chat_messages_tenant_id_author_id_created_at",
        t,
        ["tenant_id", "author_id", "created_at"],
    )
    op.create_index(
        "ix_chat_messages_tenant_id_conversation_id_changed_xid",
        t,
        ["tenant_id", "conversation_id", "changed_xid"],
    )
    t = "chat_mentions"
    table(
        t,
        uuid("conversation_id"),
        sa.Column("seq", sa.BigInteger(), nullable=False),
        uuid("account_id"),
        seq(t),
        account(t),
    )
    op.create_index(
        "ix_chat_mentions_tenant_id_account_id_conversation_id_seq",
        t,
        ["tenant_id", "account_id", "conversation_id", "seq"],
    )
    t = "chat_message_orders"
    table(
        t,
        uuid("conversation_id"),
        sa.Column("seq", sa.BigInteger(), nullable=False),
        uuid("order_id"),
        seq(t, "fk_chat_message_orders_message"),
        key(t, "order_id", "orders"),
    )
    t = "chat_message_revisions"
    table(
        t,
        uuid("conversation_id"),
        uuid("message_id"),
        sa.Column("body", sa.Text(), nullable=False),
        moment("changed_at", nullable=False),
        uuid("changed_by"),
        message(t),
        account(t, "changed_by"),
        check(t, "body", BODY),
    )
    t = "chat_reactions"
    table(
        t,
        uuid("conversation_id"),
        uuid("message_id"),
        uuid("account_id"),
        sa.Column("emoji", sa.Text(), nullable=False),
        message(t),
        account(t),
        unique(t, "message_id", "account_id", "emoji"),
        check(t, "emoji", f"emoji IN ({EMOJI})"),
    )
    t = "chat_settings"
    table(
        t,
        sa.Column("retention_days", sa.BigInteger(), nullable=True),
        flag("mentions_break_mute", "true"),
        sa.UniqueConstraint("tenant_id", name=op.f(f"uq_{t}_tenant_id")),
        check(t, "retention_days", "retention_days IS NULL OR retention_days >= 1"),
        audited=True,
    )


def membership(name: str, using: str, check: str | None = None) -> None:
    op.execute(
        f"CREATE POLICY chat_membership ON {name} AS RESTRICTIVE FOR ALL USING ({using})"
        f" WITH CHECK ({check or using})"
    )


def policies() -> None:
    create_sql_definer(SYSTEM_SIGNATURE, SYSTEM)
    create_sql_definer(MINE_SIGNATURE, MINE)
    mine = f"{SYSTEM_OR}conversation_id {MINE_ANY}"
    for name in GUARDED:
        membership(name, mine)
    membership("chat_member_state", f"{mine} OR (account_id = {USER} AND {NO_IMPERSONATOR})")
    create_definer(FIXED_SIGNATURE, FIXED, anonymous_only=False)
    for name, events in (
        ("chat_conversations", "UPDATE"),
        ("chat_members", "INSERT OR UPDATE"),
    ):
        op.execute(
            f"CREATE TRIGGER chat_fixed BEFORE {events} ON {name}"
            f" FOR EACH ROW EXECUTE FUNCTION {FIXED_SIGNATURE}"
        )
    membership(
        "chat_conversations",
        f"{SYSTEM_OR}id {MINE_ANY}",
        f"{SYSTEM_OR}((id {MINE_ANY} OR (created_by = {USER} AND {NO_IMPERSONATOR}))"
        f" AND (kind = 'group' OR (kind = 'direct' AND {USER} IN (direct_a, direct_b))))",
    )


def permissions() -> None:
    add_capabilities(*((name, text, ()) for name, (text, _, _) in PERMISSIONS.items()))
    op.execute(
        postgresql.insert(CATALOGUE)
        .values(
            [
                {
                    "key": name,
                    "area": "chat",
                    "level": level,
                    "sensitive": False,
                    "needs_passkey": False,
                    "added_in": ADDED,
                }
                for name, (_, level, _) in PERMISSIONS.items()
            ]
        )
        .on_conflict_do_nothing()
    )
    op.execute(
        postgresql.insert(SCOPES)
        .values(
            [{"permission": name, "scope": scope} for name, (_, _, scope) in PERMISSIONS.items()]
        )
        .on_conflict_do_nothing()
    )
    for template, names in TEMPLATES.items():
        added = sa.func.jsonb_build_object(
            *(part for name in names for part in (name, PERMISSIONS[name][2]))
        )
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == template)
            .values(grants=TEMPLATE_ROWS.c.grants.op("||")(added))
        )
    op.execute(GRANTED)


def attachments() -> None:
    a = "data_request_attachments"
    table(
        a,
        uuid("request_id"),
        sa.Column("section", sa.Text(), nullable=False),
        sa.Column("body", postgresql.JSONB(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "request_id"],
            ["data_requests.tenant_id", "data_requests.id"],
            name=op.f(f"fk_{a}_tenant_id_request_id_data_requests"),
            ondelete="CASCADE",
        ),
        unique(a, "request_id", "section"),
    )


def upgrade() -> None:
    tables()
    attachments()
    policies()
    for statement in SEED.split(";"):
        op.execute(statement)
    permissions()
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_chat_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(AFTER))


def downgrade() -> None:
    op.execute(legacy_provision(BEFORE))
    op.execute("DELETE FROM schedules WHERE job = 'chat.sync_rooms'")
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    op.drop_table("data_request_attachments")
    names = list(PERMISSIONS)
    op.execute(sa.delete(ROLE_GRANTS).where(ROLE_GRANTS.c.permission.in_(names)))
    for template in TEMPLATES:
        op.execute(
            sa.update(TEMPLATE_ROWS)
            .where(TEMPLATE_ROWS.c.key == template)
            .values(
                grants=TEMPLATE_ROWS.c.grants.op("-")(
                    sa.cast(postgresql.array(names), postgresql.ARRAY(sa.Text()))
                )
            )
        )
    op.execute(sa.delete(SCOPES).where(SCOPES.c.permission.in_(names)))
    op.execute(sa.delete(CATALOGUE).where(CATALOGUE.c.key.in_(names)))
    remove_capabilities(*names)
    for name in (
        "chat_settings",
        "chat_reactions",
        "chat_message_revisions",
        "chat_message_orders",
        "chat_mentions",
        "chat_messages",
        "chat_member_state",
        "chat_members",
        "chat_counters",
        "chat_conversations",
    ):
        op.drop_table(name)
    op.execute(f"DROP FUNCTION {FIXED_SIGNATURE}")
    op.execute(f"DROP FUNCTION {MINE_SIGNATURE}")
    op.execute(f"DROP FUNCTION {SYSTEM_SIGNATURE}")
