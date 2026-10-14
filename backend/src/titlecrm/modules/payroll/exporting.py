import hashlib
from dataclasses import dataclass
from decimal import Decimal

from titlecrm.core.context import RequestContext
from titlecrm.core.security import record
from titlecrm.modules.payroll.models import Export, ExportKind, Run


@dataclass(frozen=True, slots=True)
class Made:
    kind: ExportKind
    period: str
    count: int
    total: Decimal | None
    text: str


async def record_export(ctx: RequestContext, run: Run | None, made: Made) -> str:
    checksum = hashlib.sha256(made.text.encode()).hexdigest()
    ctx.db.add(
        Export(
            tenant_id=ctx.tenant_id,
            run_id=run.id if run else None,
            kind=made.kind,
            period=made.period,
            row_count=made.count,
            total=made.total,
            checksum=checksum,
            generated_by_id=ctx.user_id,
            generated_at=ctx.now,
        )
    )
    await ctx.db.flush()
    await record(
        ctx,
        f"payroll.{made.kind.value}",
        ctx.user_id,
        {"period": made.period, "rows": made.count, "checksum": checksum},
    )
    return checksum
