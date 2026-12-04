from collections import Counter
from datetime import timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Forbidden, Gone, NotFound
from titlecrm.core.orm import paged
from titlecrm.core.schemas import Page
from titlecrm.core.security import record
from titlecrm.modules.assignment import departments_without_cover
from titlecrm.modules.counties import failing_link_count, link_health
from titlecrm.modules.intake import open_draft_count
from titlecrm.modules.invoices import billing_glance, unbilled_total
from titlecrm.modules.leads import follow_up_total
from titlecrm.modules.orders import (
    CANCELED,
    SENT,
    SOON_HOURS,
    give_out_count,
    orders_waiting,
    past_due_count,
    visible_order_ids,
    waiting_count,
)
from titlecrm.modules.orders.models import Order
from titlecrm.modules.reports import builders, rules
from titlecrm.modules.reports.loading import (
    OpenOrder,
    Windows,
    open_orders,
    pipeline_departments,
    top_clients,
    windows,
)
from titlecrm.modules.reports.models import ReportExport
from titlecrm.modules.reports.presenting import present_export
from titlecrm.modules.reports.rules import NOT_READY, ExportStatus, ReportKind
from titlecrm.modules.reports.schemas import (
    AlertKind,
    AlertOut,
    BadgesOut,
    DashboardBilling,
    DashboardMoney,
    DashboardOut,
    DashboardWaiting,
    DepartmentLoad,
    ExportOut,
    OnTime,
    ReportFilter,
    ReportOut,
    Severity,
    StatusCount,
    Throughput,
)
from titlecrm.modules.sla import Moments, SlaCalendar, SlaStanding, load_calendar, on_time_target


def _at_risk(ctx: RequestContext, calendar: SlaCalendar, order: OpenOrder) -> bool:
    standing = calendar.in_zone(order.deadline_zone).standing(
        Moments(
            ctx.now,
            order.received_at,
            order.due_at,
            order.paused_at,
            timedelta(seconds=order.paused_working_seconds),
        ),
        None,
    )
    return standing is SlaStanding.AT_RISK


async def _figures(ctx: RequestContext, span: Windows) -> tuple[Throughput, OnTime, Decimal]:
    sent = Order.status_code == SENT
    received = Order.status_code != CANCELED
    today = (Order.received_at >= span.today_start) & (Order.received_at < span.tomorrow_start)
    week = (Order.received_at >= span.week_start) & (Order.received_at < span.tomorrow_start)
    sent_today = sent & (Order.delivered_at >= span.today_start)
    sent_week = sent & (Order.delivered_at >= span.week_start)
    sent_before = Order.delivered_at < span.tomorrow_start
    recent = sent & (Order.delivered_at >= span.thirty_days_ago) & (Order.delivered_at <= ctx.now)
    found = await ctx.db.execute(
        select(
            func.count().filter(received & today),
            func.count().filter(received & week),
            func.count().filter(sent_today & sent_before),
            func.count().filter(sent_week & sent_before),
            func.count().filter(recent),
            func.count().filter(recent & (Order.delivered_at > Order.due_at)),
            func.coalesce(func.sum(Order.fee).filter(sent_week & sent_before), 0),
        ).where(Order.id.in_(await visible_order_ids(ctx)))
    )
    in_today, in_week, out_today, out_week, delivered, late, value = found.tuples().one()
    target = await on_time_target(ctx)
    rate = rules.on_time_bps(delivered, late)
    return (
        Throughput(
            received_today=in_today,
            received_week=in_week,
            delivered_today=out_today,
            delivered_week=out_week,
        ),
        OnTime(
            delivered=delivered,
            late=late,
            rate_bps=rate,
            target_bps=target,
            meets_target=rules.meets_target(rate, target),
        ),
        Decimal(value),
    )


async def _billing(ctx: RequestContext) -> DashboardBilling | None:
    if "invoices.view" not in ctx.capabilities:
        return None
    found = await billing_glance(ctx)
    return DashboardBilling(
        unbilled_orders=found.unbilled_orders,
        unbilled_amount=found.unbilled_amount,
        clients_to_bill=found.clients_to_bill,
        owed=found.owed,
        overdue=found.overdue,
        overdue_invoices=found.overdue_invoices,
    )


async def dashboard(ctx: RequestContext) -> DashboardOut:
    ctx.require("dashboard.view")
    ctx.require("orders.view")
    priced = "pricing" in ctx.capabilities
    span = await windows(ctx)
    throughput, on_time, delivered_week_value = await _figures(ctx, span)
    held = await open_orders(ctx)
    calendar = await load_calendar(ctx)
    soon = timedelta(hours=SOON_HOURS)
    running = [order for order in held if order.paused_at is None]
    by_status = Counter(order.status for order in held)
    by_stage = Counter(order.current_stage.value for order in held if order.current_stage)
    late_by_stage = Counter(
        order.current_stage.value
        for order in running
        if order.current_stage and order.due_at < ctx.now
    )
    departments = await pipeline_departments(ctx)
    waits = await orders_waiting(ctx)
    return DashboardOut(
        throughput=throughput,
        on_time=on_time,
        open_orders=len(held),
        open_by_status=[StatusCount(status=s, count=n) for s, n in sorted(by_status.items())],
        past_due=sum(1 for order in running if order.due_at < ctx.now),
        due_within_4h=sum(1 for order in running if ctx.now <= order.due_at < ctx.now + soon),
        at_risk=sum(1 for order in running if _at_risk(ctx, calendar, order)),
        unassigned=await waiting_count(ctx) if "assign.view" in ctx.capabilities else None,
        to_give_out=await give_out_count(ctx) if "assign.manage" in ctx.capabilities else None,
        department_load=[
            DepartmentLoad(
                department_id=d.id,
                code=d.code,
                name=d.name,
                open_orders=by_stage.get(d.code, 0),
                late_orders=late_by_stage.get(d.code, 0),
                people=d.people,
            )
            for d in departments
        ],
        top_clients=await top_clients(ctx, span.thirty_days_ago, priced),
        money=DashboardMoney(
            open_value=sum((order.fee for order in held), Decimal(0)),
            delivered_week_value=delivered_week_value,
            billing=await _billing(ctx),
        )
        if priced
        else None,
        waiting=DashboardWaiting(count=waits.count, oldest_started_at=waits.oldest_started_at),
    )


async def alerts(ctx: RequestContext) -> list[AlertOut]:
    ctx.require("dashboard.view")
    held = ctx.capabilities
    found: list[AlertOut] = []
    if "counties.view" in held:
        health = await link_health(ctx)
        if health.failing:
            found.append(
                AlertOut(
                    kind=AlertKind.BROKEN_LINKS,
                    severity=Severity.BAD,
                    count=health.failing,
                    names=health.counties,
                    target="linkcheck",
                    last_checked_at=health.last_checked_at,
                )
            )
        if rules.link_check_due(health.links, health.last_checked_at, ctx.now):
            found.append(
                AlertOut(
                    kind=AlertKind.LINK_CHECK_DUE,
                    severity=Severity.WARN,
                    count=1,
                    names=[],
                    target="linkcheck",
                    last_checked_at=health.last_checked_at,
                )
            )
    if "orders.view" in held and (late := await past_due_count(ctx)):
        found.append(
            AlertOut(
                kind=AlertKind.PAST_DUE,
                severity=Severity.BAD,
                count=late,
                names=[],
                target="orders",
            )
        )
    if "leads.view" in held and (follow := await follow_up_total(ctx)):
        found.append(
            AlertOut(
                kind=AlertKind.FOLLOW_UP,
                severity=Severity.WARN,
                count=follow,
                names=[],
                target="leads",
            )
        )
    if "departments.view" in held:
        pipeline = await pipeline_departments(ctx)
        away = set(await departments_without_cover(ctx, [d.code for d in pipeline]))
        thin = [d.name for d in pipeline if d.people == 0 or d.name in away]
        if thin:
            found.append(
                AlertOut(
                    kind=AlertKind.THIN_DEPARTMENTS,
                    severity=Severity.BAD,
                    count=len(thin),
                    names=thin,
                    target="company",
                )
            )
    return found


async def badges(ctx: RequestContext) -> BadgesOut:
    ctx.require("badges.view")
    held = ctx.capabilities
    return BadgesOut(
        past_due=await past_due_count(ctx) if "orders.view" in held else None,
        follow_ups=await follow_up_total(ctx) if "leads.view" in held else None,
        broken_links=await failing_link_count(ctx) if "counties.view" in held else None,
        unbilled=await unbilled_total(ctx)
        if "invoices.view" in held and "pricing" in held
        else None,
        exceptions=await waiting_count(ctx) if "assign.view" in held else None,
        intake=await open_draft_count(ctx) if "intake.view" in held else None,
    )


async def report(ctx: RequestContext, kind: ReportKind, wanted: ReportFilter) -> ReportOut:
    ctx.require("reports.view")
    return await builders.produce(ctx, kind, wanted)


async def exports(ctx: RequestContext, wanted: Page) -> list[ExportOut]:
    ctx.require("reports.export")
    query = select(ReportExport).where(
        ReportExport.requested_by_id == ctx.user_id, ReportExport.expires_at > ctx.now
    )
    rows = await ctx.db.scalars(
        paged(query, ReportExport.created_at, ReportExport.id, wanted.cursor, wanted.limit)
    )
    return [present_export(row) for row in rows]


async def _own_export(ctx: RequestContext, export_id: UUID) -> ReportExport:
    row = await ctx.db.scalar(
        select(ReportExport).where(
            ReportExport.id == export_id, ReportExport.requested_by_id == ctx.user_id
        )
    )
    if row is None:
        raise NotFound("reports.export_not_found", "There is no such export.")
    return row


async def export(ctx: RequestContext, export_id: UUID) -> ExportOut:
    ctx.require("reports.export")
    return present_export(await _own_export(ctx, export_id))


async def export_file(ctx: RequestContext, export_id: UUID) -> tuple[str, str, bytes]:
    ctx.require("reports.export")
    await ctx.set_command("reports.download")
    row = await _own_export(ctx, export_id)
    if row.expires_at <= ctx.now:
        raise Gone("reports.export_expired", "This export has expired. Make a new one.")
    builders.need(ctx, row.kind)
    if (set(row.capabilities) - ctx.capabilities) & rules.DOWNLOAD_NEEDS:
        raise Forbidden("permissions.missing", "You no longer have the permissions for this file.")
    if row.status is not ExportStatus.DONE or row.content is None or row.filename is None:
        raise Conflict("reports.export_not_ready", NOT_READY)
    await record(
        ctx,
        "reports.downloaded",
        ctx.user_id,
        {"export": str(row.id), "kind": row.kind.value, "format": row.format.value},
    )
    return row.filename, rules.MEDIA[row.format], row.content
