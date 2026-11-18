from collections.abc import Callable, Coroutine, Sequence
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Date,
    Select,
    case,
    cast,
    func,
    literal,
    select,
)

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, start_of_day, zone
from titlecrm.core.errors import Forbidden, refused
from titlecrm.core.money import ZERO
from titlecrm.core.refusal import Refusal
from titlecrm.modules.auth.models import Account
from titlecrm.modules.clients.models import Client, Product
from titlecrm.modules.company import staff_zone
from titlecrm.modules.orders import CANCELED, SENT, Stage, visible_order_ids
from titlecrm.modules.orders.models import Order, OrderRating, OrderStage
from titlecrm.modules.reports import rules
from titlecrm.modules.reports.rules import Grouping, ReportKind
from titlecrm.modules.reports.schemas import (
    Cell,
    ColumnKind,
    ReportColumn,
    ReportFilter,
    ReportOut,
)

Row = list[Cell]
Built = tuple[list[ReportColumn], list[Row], Row | None]


def column(key: str, label: str, kind: ColumnKind = ColumnKind.COUNT) -> ReportColumn:
    return ReportColumn(key=key, label=label, kind=kind)


def money(value: object) -> str:
    return f"{Decimal(str(value or 0)):.2f}"


def seconds_between(later: Any, earlier: Any) -> Any:
    return func.extract("epoch", later - earlier)


class Scope:
    def __init__(
        self,
        ctx: RequestContext,
        span: tuple[date, date],
        tz_name: str,
        wanted: ReportFilter,
        visible: Select[tuple[UUID]],
    ) -> None:
        first, last = span
        self.ctx = ctx
        self.visible = visible
        self.first = first
        self.last = last
        self.tz_name = tz_name
        self.tz = zone(tz_name)
        self.since = start_of_day(first, self.tz)
        self.until = start_of_day(last + timedelta(days=1), self.tz)
        self.wanted = wanted

    def local_day(self, moment: Any) -> Any:
        return cast(func.timezone(self.tz_name, moment), Date)

    def orders(self, query: Select[Any]) -> Select[Any]:
        query = query.where(Order.id.in_(self.visible))
        if self.wanted.client_id is not None:
            query = query.where(Order.client_id == self.wanted.client_id)
        if self.wanted.product_id is not None:
            query = query.where(Order.product_id == self.wanted.product_id)
        return query

    def between(self, moment: Any) -> Any:
        return (moment >= self.since) & (moment < self.until)

    def days(self) -> list[date]:
        return [self.first + timedelta(days=i) for i in range((self.last - self.first).days + 1)]


def totals(
    columns: Sequence[ReportColumn], rows: list[Row], **derived: Callable[[dict[str, Cell]], Cell]
) -> Row:
    found: dict[str, Cell] = {columns[0].key: "Total"}
    for index, spec in enumerate(columns[1:], start=1):
        if spec.kind is ColumnKind.COUNT:
            found[spec.key] = sum(int(row[index] or 0) for row in rows)
        elif spec.kind is ColumnKind.MONEY:
            found[spec.key] = money(sum((Decimal(str(row[index] or 0)) for row in rows), ZERO))
        else:
            found[spec.key] = None
    found |= {key: make(found) for key, make in derived.items()}
    return [found[spec.key] for spec in columns]


async def received_delivered(scope: Scope) -> Built:
    ctx = scope.ctx
    received_day = scope.local_day(Order.received_at)
    delivered_day = scope.local_day(Order.delivered_at)
    received = dict(
        (
            await ctx.db.execute(
                scope.orders(
                    select(received_day, func.count()).where(
                        scope.between(Order.received_at), Order.status_code != CANCELED
                    )
                ).group_by(received_day)
            )
        )
        .tuples()
        .all()
    )
    delivered: dict[date, tuple[int, int]] = {
        day: (n, late)
        for day, n, late in (
            await ctx.db.execute(
                scope.orders(
                    select(
                        delivered_day,
                        func.count(),
                        func.count().filter(Order.delivered_at > Order.due_at),
                    ).where(
                        Order.status_code == SENT,
                        Order.delivered_at.is_not(None),
                        scope.between(Order.delivered_at),
                    )
                ).group_by(delivered_day)
            )
        ).tuples()
    }
    columns = [
        column("day", "Day", ColumnKind.TEXT),
        column("received", "Received"),
        column("delivered", "Delivered"),
        column("late", "Delivered late"),
    ]
    rows: list[Row] = [
        [day.isoformat(), received.get(day, 0), *delivered.get(day, (0, 0))] for day in scope.days()
    ]
    return columns, rows, totals(columns, rows)


def timing_columns(first: ReportColumn) -> list[ReportColumn]:
    return [
        first,
        column("delivered", "Delivered"),
        column("late", "Late"),
        column("on_time_bps", "On time", ColumnKind.BPS),
        column("avg_hours", "Average hours taken", ColumnKind.HOURS),
        column("avg_promise_hours", "Average promised hours", ColumnKind.HOURS),
    ]


async def turnaround(scope: Scope, group: Grouping) -> Built:
    if group is Grouping.STAGE:
        return await turnaround_by_stage(scope)
    by_client = group is Grouping.CLIENT
    owner = Client if by_client else Product
    link = Order.client_id if by_client else Order.product_id
    taken = seconds_between(Order.delivered_at, Order.received_at)
    found = await scope.ctx.db.execute(
        scope.orders(
            select(
                owner.code,
                owner.name,
                func.count(),
                func.count().filter(Order.delivered_at > Order.due_at),
                func.avg(taken),
                func.avg(Order.promise_hours),
            )
            .join(owner, (owner.tenant_id == Order.tenant_id) & (owner.id == link))
            .where(
                Order.status_code == SENT,
                Order.delivered_at.is_not(None),
                scope.between(Order.delivered_at),
            )
        )
        .group_by(owner.id, owner.code, owner.name)
        .order_by(owner.code)
    )
    rows: list[Row] = []
    for code, name, count, late, avg_taken, avg_promise in found.tuples():
        rows.append(
            [
                f"{code} {name}",
                count,
                late,
                rules.on_time_bps(count, late),
                rules.hours(avg_taken),
                rules.rounded(avg_promise),
            ]
        )
    columns = timing_columns(column("name", "Client" if by_client else "Product", ColumnKind.TEXT))
    total = totals(
        columns,
        rows,
        on_time_bps=lambda t: rules.on_time_bps(int(t["delivered"] or 0), int(t["late"] or 0)),
    )
    return columns, rows, total


async def turnaround_by_stage(scope: Scope) -> Built:
    taken = seconds_between(OrderStage.finished_at, OrderStage.started_at)
    found = await scope.ctx.db.execute(
        scope.orders(
            select(
                OrderStage.stage,
                func.count(),
                func.avg(taken).filter(OrderStage.started_at.is_not(None)),
            )
            .join(
                Order,
                (Order.tenant_id == OrderStage.tenant_id) & (Order.id == OrderStage.order_id),
            )
            .where(OrderStage.finished_at.is_not(None), scope.between(OrderStage.finished_at))
        )
        .group_by(OrderStage.stage)
        .order_by(OrderStage.stage)
    )
    by_stage = {stage.value: (count, avg) for stage, count, avg in found.tuples()}
    columns = [
        column("stage", "Stage", ColumnKind.TEXT),
        column("finished", "Stages finished"),
        column("avg_hours", "Average hours taken", ColumnKind.HOURS),
    ]
    rows: list[Row] = []
    for stage in Stage:
        count, avg = by_stage.get(stage.value, (0, None))
        rows.append([stage.value, count, rules.hours(avg)])
    return columns, rows, totals(columns, rows)


async def productivity(scope: Scope) -> Built:
    taken = seconds_between(OrderStage.finished_at, OrderStage.started_at)
    found = await scope.ctx.db.execute(
        scope.orders(
            select(
                Account.name,
                func.count(),
                func.count(func.distinct(OrderStage.order_id)),
                func.avg(taken).filter(OrderStage.started_at.is_not(None)),
            )
            .join(
                Order,
                (Order.tenant_id == OrderStage.tenant_id) & (Order.id == OrderStage.order_id),
            )
            .join(
                Account,
                (Account.tenant_id == OrderStage.tenant_id)
                & (Account.id == OrderStage.finished_by_id),
            )
            .where(OrderStage.finished_at.is_not(None), scope.between(OrderStage.finished_at))
        )
        .group_by(Account.id, Account.name)
        .order_by(func.count().desc(), Account.name, Account.id)
    )
    columns = [
        column("staff", "Staff", ColumnKind.TEXT),
        column("stages", "Stages finished"),
        column("orders", "Orders touched"),
        column("avg_hours", "Average hours per stage", ColumnKind.HOURS),
    ]
    rows: list[Row] = [
        [name, stages, orders, rules.hours(avg)] for name, stages, orders, avg in found.tuples()
    ]
    return columns, rows, totals(columns, rows, orders=lambda _: None)


async def quality(scope: Scope, group: Grouping) -> Built:
    by_staff = group is Grouping.STAFF
    key: Any = Account.name if by_staff else OrderRating.stage
    query = (
        select(
            key,
            func.count(),
            func.avg(OrderRating.accuracy),
            func.avg(OrderRating.completeness),
            func.avg(OrderRating.format),
            func.avg(OrderRating.score),
            func.count().filter(OrderRating.defect),
        )
        .join(
            Order,
            (Order.tenant_id == OrderRating.tenant_id) & (Order.id == OrderRating.order_id),
        )
        .where(scope.between(OrderRating.rated_at))
    )
    if by_staff:
        query = query.join(
            Account,
            (Account.tenant_id == OrderRating.tenant_id) & (Account.id == OrderRating.rated_id),
        ).group_by(Account.id, Account.name)
    else:
        query = query.group_by(OrderRating.stage)
    found = await scope.ctx.db.execute(scope.orders(query).order_by(key))
    rows: list[Row] = []
    for name, count, accuracy, completeness, fmt, score, defects in found.tuples():
        label = name if by_staff else name.value
        rows.append(
            [
                label,
                count,
                rules.rounded(accuracy),
                rules.rounded(completeness),
                rules.rounded(fmt),
                rules.rounded(score),
                defects,
                rules.share_bps(defects, count),
            ]
        )
    columns = [
        column("name", "Staff" if by_staff else "Stage", ColumnKind.TEXT),
        column("ratings", "Ratings"),
        column("accuracy", "Accuracy", ColumnKind.SCORE),
        column("completeness", "Completeness", ColumnKind.SCORE),
        column("format", "Format", ColumnKind.SCORE),
        column("score", "Score", ColumnKind.SCORE),
        column("defects", "Defects"),
        column("defect_bps", "Defect rate", ColumnKind.BPS),
    ]
    total = totals(
        columns,
        rows,
        defect_bps=lambda t: rules.share_bps(int(t["defects"] or 0), int(t["ratings"] or 0)),
    )
    return columns, rows, total


async def revenue(scope: Scope, group: Grouping) -> Built:
    by_client = group is Grouping.CLIENT
    key: Any = (
        Client.code
        if by_client
        else func.to_char(func.timezone(scope.tz_name, Order.delivered_at), "YYYY-MM")
    )
    query = select(
        key,
        *([Client.name] if by_client else [literal("")]),
        func.count(),
        func.coalesce(func.sum(Order.fee), 0),
    ).where(
        Order.status_code == SENT,
        Order.delivered_at.is_not(None),
        scope.between(Order.delivered_at),
    )
    if by_client:
        query = query.join(
            Client, (Client.tenant_id == Order.tenant_id) & (Client.id == Order.client_id)
        ).group_by(Client.id, Client.code, Client.name)
    else:
        query = query.group_by(key)
    found = await scope.ctx.db.execute(scope.orders(query).order_by(key))
    rows: list[Row] = [
        [f"{code} {name}" if by_client else code, count, money(total)]
        for code, name, count, total in found.tuples()
    ]
    columns = [
        column("name", "Client" if by_client else "Month", ColumnKind.TEXT),
        column("orders", "Orders delivered"),
        column("revenue", "Revenue", ColumnKind.MONEY),
    ]
    return columns, rows, totals(columns, rows)


async def aging(scope: Scope, priced: bool) -> Built:
    age = func.floor(seconds_between(literal(scope.ctx.now), Order.received_at) / 86400)
    edges = [(name, below) for name, below in rules.BUCKETS if below is not None]
    label = case(
        *((age < below, literal(name)) for name, below in edges),
        else_=literal(rules.BUCKETS[-1][0]),
    )
    late = (Order.paused_at.is_(None)) & (Order.due_at < scope.ctx.now)
    found = await scope.ctx.db.execute(
        scope.orders(
            select(
                label,
                func.count(),
                func.count().filter(late),
                func.coalesce(func.sum(Order.fee), 0),
            ).where(Order.status_code.not_in([SENT, CANCELED]))
        ).group_by(label)
    )
    seen = {name: (count, past, value) for name, count, past, value in found.tuples()}
    columns = [
        column("bucket", "Age", ColumnKind.TEXT),
        column("open", "Open orders"),
        column("past_due", "Past due"),
    ]
    if priced:
        columns.append(column("value", "Open value", ColumnKind.MONEY))
    rows: list[Row] = []
    for name, _ in rules.BUCKETS:
        count, past, value = seen.get(name, (0, 0, 0))
        row: Row = [name, count, past]
        if priced:
            row.append(money(value))
        rows.append(row)
    return columns, rows, totals(columns, rows)


async def sla_breaches(scope: Scope) -> Built:
    ctx = scope.ctx
    due_day = scope.local_day(Order.due_at)
    late_hours = seconds_between(Order.delivered_at, Order.due_at)
    delivered_late = {
        day: (count, avg)
        for day, count, avg in (
            await ctx.db.execute(
                scope.orders(
                    select(due_day, func.count(), func.avg(late_hours)).where(
                        Order.status_code == SENT,
                        Order.delivered_at > Order.due_at,
                        scope.between(Order.due_at),
                    )
                ).group_by(due_day)
            )
        ).tuples()
    }
    still_open = dict(
        (
            await ctx.db.execute(
                scope.orders(
                    select(due_day, func.count()).where(
                        Order.status_code.not_in([SENT, CANCELED]),
                        Order.paused_at.is_(None),
                        Order.due_at < ctx.now,
                        scope.between(Order.due_at),
                    )
                ).group_by(due_day)
            )
        )
        .tuples()
        .all()
    )
    columns = [
        column("day", "Deadline day", ColumnKind.TEXT),
        column("delivered_late", "Delivered late"),
        column("open_past_due", "Still open and past due"),
        column("breaches", "Breaches"),
        column("avg_hours_late", "Average hours late", ColumnKind.HOURS),
    ]
    rows: list[Row] = []
    for day in scope.days():
        count, avg = delivered_late.get(day, (0, None))
        waiting = still_open.get(day, 0)
        if count or waiting:
            rows.append([day.isoformat(), count, waiting, count + waiting, rules.hours(avg)])
    return columns, rows, totals(columns, rows)


async def build(scope: Scope, kind: ReportKind, group: Grouping) -> Built:
    makers: dict[ReportKind, Callable[[], Coroutine[Any, Any, Built]]] = {
        ReportKind.TURNAROUND: lambda: turnaround(scope, group),
        ReportKind.QUALITY: lambda: quality(scope, group),
        ReportKind.REVENUE: lambda: revenue(scope, group),
        ReportKind.PRODUCTIVITY: lambda: productivity(scope),
        ReportKind.SLA_BREACHES: lambda: sla_breaches(scope),
        ReportKind.RECEIVED_DELIVERED: lambda: received_delivered(scope),
        ReportKind.AGING: lambda: aging(scope, "pricing" in scope.ctx.capabilities),
    }
    return await makers[kind]()


async def scoped(ctx: RequestContext, first: date, last: date, wanted: ReportFilter) -> Scope:
    return Scope(ctx, (first, last), await staff_zone(ctx), wanted, await visible_order_ids(ctx))


def need(ctx: RequestContext, kind: ReportKind) -> None:
    for capability in rules.CAPABILITIES[kind]:
        if capability not in ctx.capabilities:
            raise Forbidden("permissions.missing", f"This needs the {capability} permission.")


async def resolve(
    ctx: RequestContext, kind: ReportKind, wanted: ReportFilter
) -> tuple[Grouping, date, date]:
    need(ctx, kind)
    tz = zone(await staff_zone(ctx))
    window = rules.window_days(wanted.since, wanted.until, local_date(ctx.now, tz))
    if isinstance(window, Refusal):
        raise refused(window)
    group = rules.group_for(kind, wanted.group)
    if isinstance(group, Refusal):
        raise refused(group)
    return group, window[0], window[1]


async def produce(ctx: RequestContext, kind: ReportKind, wanted: ReportFilter) -> ReportOut:
    group, first, last = await resolve(ctx, kind, wanted)
    columns, rows, total = await build(await scoped(ctx, first, last, wanted), kind, group)
    return ReportOut(
        kind=kind,
        group=group,
        since=first,
        until=last,
        generated_at=ctx.now,
        columns=columns,
        rows=rows,
        totals=total,
    )
