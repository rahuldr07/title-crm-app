from alembic import op

from migrations.helpers import create_definer

revision = "0086"
down_revision = "0085"
branch_labels = None
depends_on = None

SIGNATURE = "intake_stale_messages(timestamptz)"
STALE = """
CREATE FUNCTION intake_stale_messages(p_before timestamptz)
RETURNS TABLE (tenant_id uuid, message_id uuid, kind text)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY
    SELECT m.tenant_id, m.id, 'no_draft'::text
      FROM public.intake_messages m
     WHERE m.status IN ('new', 'failed') AND m.created_at < p_before
       AND NOT EXISTS (
         SELECT 1 FROM public.intake_drafts d
          WHERE d.tenant_id = m.tenant_id AND d.message_id = m.id)
    UNION ALL
    SELECT d.tenant_id, d.message_id, 'stuck'::text
      FROM public.intake_drafts d
      JOIN public.intake_messages dm ON dm.tenant_id = d.tenant_id AND dm.id = d.message_id
     WHERE d.reading = 'reading' AND d.updated_at < p_before AND dm.status <> 'new'
       AND NOT EXISTS (
         SELECT 1 FROM procrastinate.procrastinate_jobs j
          WHERE j.task_name IN ('intake.read_documents', 'intake.read_with_claude')
            AND j.status IN ('todo', 'doing')
            AND j.args ->> 'message' = d.message_id::text);
END
$$
"""


def upgrade() -> None:
    create_definer(SIGNATURE, STALE, platform_only=True)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {SIGNATURE}")
