from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict
from titlecrm.modules.payroll.exporting import Made, record_export
from titlecrm.modules.payroll.loading import month_key, month_start, run_frames, run_or_404
from titlecrm.modules.payroll.models import ExportKind, Payslip, Run
from titlecrm.modules.payroll.presenting import form_names
from titlecrm.modules.payroll.rules import files, views
from titlecrm.modules.payroll.rules.runs import RunStatus
from titlecrm.modules.payroll.rules.tax import quarter_months
from titlecrm.modules.payroll.schemas import ExportOut, Form138Filter, Form138Out, Form138RowOut
from titlecrm.modules.staff import pay_identifiers, payees

ZERO = Decimal(0)
NOT_READY = "The file is made once the run is approved."


def ensure_approved(run: Run) -> None:
    if run.status is RunStatus.DRAFT:
        raise Conflict("payroll.run_not_ready", NOT_READY)


def export_out(
    made: Made, name: str, checksum: str, note: str | None, missing: list[str]
) -> ExportOut:
    return ExportOut(
        kind=made.kind.value,
        period=made.period,
        row_count=made.count,
        total=made.total,
        checksum=checksum,
        note=note,
        missing=missing,
        filename=name,
        text=made.text,
    )


async def bank_file(ctx: RequestContext, run_id: UUID) -> ExportOut:
    ctx.require("payroll.view")
    ctx.require("people.pay.view")
    ctx.require_step_up()
    await ctx.set_command("payroll.bank_file")
    run = await run_or_404(ctx, run_id)
    ensure_approved(run)
    frames = await run_frames(ctx, run)
    ids = [row.staff_member_id for row, _ in frames]
    sealed = await pay_identifiers(ctx, ids, ["bank_account"])
    people = {p.id: p for p in await payees(ctx, ids)}
    lines = []
    for row, frame in frames:
        who = people.get(row.staff_member_id)
        account = sealed.get(row.staff_member_id, {}).get("bank_account")
        lines.append(
            views.bank_line(
                frame,
                account,
                who.bank_ifsc if who else None,
                who.bank_account_name if who else None,
            )
        )
    credit_day = int(frames[0][1].inputs["structure_spec"]["salary_credit_day"]) if frames else 7
    built = files.bank_file(lines, month_start(run.period_month), credit_day)
    made = Made(ExportKind.BANK_FILE, run.period_month, built.paid, built.total, built.text)
    checksum = await record_export(ctx, run, made)
    note = f"{len(built.skipped)} left out for missing bank details" if built.skipped else None
    return export_out(made, f"salary-{run.period_month}.csv", checksum, note, list(built.skipped))


async def ecr(ctx: RequestContext, run_id: UUID) -> ExportOut:
    ctx.require("payroll.view")
    ctx.require("people.pay.view")
    ctx.require_step_up()
    await ctx.set_command("payroll.ecr")
    run = await run_or_404(ctx, run_id)
    ensure_approved(run)
    frames = await run_frames(ctx, run)
    uans = await pay_identifiers(ctx, [r.staff_member_id for r, _ in frames], ["uan"])
    built = files.ecr(
        [views.ecr_line(f, uans.get(r.staff_member_id, {}).get("uan")) for r, f in frames]
    )
    made = Made(
        ExportKind.ECR,
        run.period_month,
        built.rows,
        built.total_employee + built.total_employer,
        built.text,
    )
    checksum = await record_export(ctx, run, made)
    return export_out(made, f"ecr-{run.period_month}.txt", checksum, None, list(built.missing_uan))


async def esi(ctx: RequestContext, run_id: UUID) -> ExportOut:
    ctx.require("payroll.view")
    ctx.require("people.pay.view")
    ctx.require_step_up()
    await ctx.set_command("payroll.esi")
    run = await run_or_404(ctx, run_id)
    ensure_approved(run)
    frames = await run_frames(ctx, run)
    numbers = await pay_identifiers(ctx, [r.staff_member_id for r, _ in frames], ["esic_number"])
    built = files.esi_file(
        [
            views.esi_line(f, numbers.get(r.staff_member_id, {}).get("esic_number"))
            for r, f in frames
        ]
    )
    made = Made(
        ExportKind.ESI,
        run.period_month,
        built.rows,
        built.total_employee + built.total_employer,
        built.text,
    )
    checksum = await record_export(ctx, run, made)
    return export_out(
        made, f"esi-{run.period_month}.csv", checksum, files.ESI_NOTE, list(built.missing_number)
    )


async def form_138(ctx: RequestContext, wanted: Form138Filter) -> Form138Out:
    ctx.require("payroll.view")
    ctx.require("people.pay.view")
    ctx.require_step_up()
    await ctx.set_command("payroll.form_138")
    months = quarter_months(wanted.financial_year, wanted.quarter)
    keys = [month_key(m) for m in months]
    rows = list(
        await ctx.db.scalars(
            select(Payslip)
            .join(Run, Run.id == Payslip.run_id)
            .where(Payslip.period_month.in_(keys), Run.status != RunStatus.DRAFT)
            .order_by(Payslip.period_month)
        )
    )
    ids = sorted({r.staff_member_id for r in rows})
    pans = await pay_identifiers(ctx, ids, ["pan"])
    people = {p.id: p for p in await payees(ctx, ids)}
    grouped: dict[UUID, list[files.TdsMonth]] = {}
    for r in rows:
        grouped.setdefault(r.staff_member_id, []).append(
            files.TdsMonth(month_start(r.period_month), r.gross, r.tds)
        )
    sections = await form_names(ctx, months[-1])
    built = files.form_138(
        [
            files.TdsPerson(
                people[i].full_name if i in people else str(i),
                pans.get(i, {}).get("pan"),
                tuple(grouped[i]),
            )
            for i in grouped
        ],
        wanted.financial_year,
        wanted.quarter,
        sections,
    )
    await record_export(
        ctx,
        None,
        Made(
            ExportKind.FORM_138,
            files.quarter_label(wanted.financial_year, wanted.quarter),
            len(built.rows),
            built.total_tds,
            repr(built),
        ),
    )
    return Form138Out(
        form=built.form,
        certificate=built.certificate,
        section=built.section,
        quarter=files.quarter_label(wanted.financial_year, wanted.quarter),
        financial_year=wanted.financial_year,
        rows=[
            Form138RowOut(
                name=p.name,
                pan=p.pan,
                months=[
                    {"month": month_key(m.month), "gross": f"{m.gross:.2f}", "tds": f"{m.tds:.2f}"}
                    for m in p.months
                ],
                gross=sum((m.gross for m in p.months), ZERO),
                tds=sum((m.tds for m in p.months), ZERO),
            )
            for p in built.rows
        ],
        total_gross=built.total_gross,
        total_tds=built.total_tds,
        missing_pan=list(built.missing_pan),
        runs_included=sorted({r.period_month for r in rows}),
    )
