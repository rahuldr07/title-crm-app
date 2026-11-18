from alembic import op

revision = "0067"
down_revision = "0066"
branch_labels = None
depends_on = None

PAIRING = """
CREATE FUNCTION pair_stage_access() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  gone integer;
  added integer;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.qc_of_department_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.qc_of_department_id IS NOT DISTINCT FROM OLD.qc_of_department_id THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM public.workflow_settings WHERE tenant_id = NEW.tenant_id FOR UPDATE;
  DELETE FROM public.stage_access
   WHERE tenant_id = NEW.tenant_id AND department_id = NEW.id AND access = 'sees';
  GET DIAGNOSTICS gone = ROW_COUNT;
  INSERT INTO public.stage_access (id, tenant_id, stage, department_id, access)
  SELECT gen_random_uuid(), NEW.tenant_id, w.stage, NEW.id, 'sees'
    FROM public.stage_access w
   WHERE w.tenant_id = NEW.tenant_id
     AND w.department_id = NEW.qc_of_department_id
     AND w.access = 'works'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  IF gone + added > 0 THEN
    UPDATE public.workflow_settings SET version = version + 1 WHERE tenant_id = NEW.tenant_id;
  END IF;
  RETURN NEW;
END
$$
"""
BACKFILL = """
INSERT INTO public.stage_access (id, tenant_id, stage, department_id, access)
SELECT gen_random_uuid(), q.tenant_id, w.stage, q.id, 'sees'
  FROM public.departments q
  JOIN public.stage_access w
    ON w.tenant_id = q.tenant_id AND w.department_id = q.qc_of_department_id
   AND w.access = 'works'
 WHERE q.retired_at IS NULL
ON CONFLICT DO NOTHING
"""


def upgrade() -> None:
    op.execute(PAIRING)
    op.execute(
        "CREATE TRIGGER pair_stage_access"
        " AFTER INSERT OR UPDATE OF qc_of_department_id ON departments"
        " FOR EACH ROW EXECUTE FUNCTION pair_stage_access()"
    )
    op.execute(BACKFILL)


def downgrade() -> None:
    op.execute("DROP TRIGGER pair_stage_access ON departments")
    op.execute("DROP FUNCTION pair_stage_access()")
