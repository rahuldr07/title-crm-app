from uuid import UUID

from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.jobs import Work, task
from titlecrm.core.money import INR_RUPEE
from titlecrm.modules.payroll.loading import frame_of_row
from titlecrm.modules.payroll.models import Document, Payslip
from titlecrm.modules.payroll.rules import views, words
from titlecrm.modules.tenants import current_workspace

RENDER = "payroll.render_payslip"


@task(RENDER, queue="pdf", attempts=5)
async def render_payslip(work: Work, payslip_id: UUID) -> None:
    async with work.write() as ctx:
        row = await ctx.db.get(Payslip, payslip_id)
        if row is None:
            return
        frame = frame_of_row(row)
        company = (await current_workspace(ctx)).name
        spoken = words.in_words(int(INR_RUPEE(row.net_pay)))
        await ctx.db.execute(
            insert(Document)
            .values(
                tenant_id=ctx.tenant_id,
                payslip_id=row.id,
                format="structured",
                pdf_state="deferred",
                document=views.document_of(frame, company, spoken),
            )
            .on_conflict_do_nothing(index_elements=["tenant_id", "payslip_id"])
        )
