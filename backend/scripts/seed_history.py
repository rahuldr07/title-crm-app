from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from scripts.seed_base import Seeder, build, month_start, scaled_clients, scaled_counties
from scripts.seed_data import INVOICE_FIGURES, InvoiceFigure
from scripts.seed_orders import SCORES, STEP, STREETS, Plan, crew_for, walk
from titlecrm.modules.clients import service as clients_service
from titlecrm.modules.clients.schemas import RateCardCreate
from titlecrm.modules.invoices import service as invoices_service
from titlecrm.modules.invoices.schemas import DraftCreate, InvoiceIssue, PaymentCreate

BULK_PRODUCT = "10Y"
BULK_HOUR = 14
LAST_DAY = 26
FIRST_DAYS = 3
SLOW_EVERY = 12
SLOW_STEP = timedelta(hours=5)
METHODS = ("ach", "check", "wire", "ach", "card")
OVERDUE_EXTRA = 20
SETTLE_AFTER = 10
CENTS = Decimal(100)
MONTHS_SHOWN = 6


@dataclass(frozen=True, slots=True)
class Month:
    index: int
    first: date


@dataclass(frozen=True, slots=True)
class Billing:
    figure: InvoiceFigure
    count: int
    total: int
    paid: int


def cents(value: str) -> int:
    return int(Decimal(value) * CENTS)


def money(value: int) -> str:
    return f"{Decimal(value) / CENTS:.2f}"


def months_in_play(seed: Seeder) -> list[Month]:
    current = seed.anchor.astimezone(UTC).date().replace(day=1)
    return [
        Month(MONTHS_SHOWN - 1 - back, month_start(current, back))
        for back in range(seed.options.months - 1, -1, -1)
    ]


def billing_for(seed: Seeder, figure: InvoiceFigure) -> Billing:
    cap = seed.options.per_invoice
    count = min(figure.orders, cap)
    total = cents(figure.amount)
    paid = cents(figure.paid)
    if count != figure.orders:
        total = total // figure.orders * count
        paid = paid * count // figure.orders
    if figure.status == "paid":
        paid = total
    return Billing(figure, count, total, min(paid, total))


def received_days(seed: Seeder, month: Month, count: int) -> list[date]:
    limit = LAST_DAY
    if (month.first.year, month.first.month) == (seed.anchor.year, seed.anchor.month):
        limit = min(LAST_DAY, seed.anchor.day - 1)
    if limit < FIRST_DAYS:
        return []
    if count == 1:
        return [month.first.replace(day=limit)]
    spread = [1 + (i * (limit - 2)) // (count - 1) for i in range(count - 1)]
    return [*(month.first.replace(day=day) for day in spread), month.first.replace(day=limit)]


async def price_month(seed: Seeder, client: str, days: list[date], total: int) -> None:
    usual = total // len(days)
    final = total - usual * (len(days) - 1)
    cards = [(days[0], usual)]
    if len(days) > 1 and final != usual:
        cards.append((days[-1], final))
    for day, amount in cards:
        await seed.call(
            None,
            None,
            clients_service.create_rate_card,
            build(
                RateCardCreate,
                client_id=seed.clients[client],
                product_id=seed.products[BULK_PRODUCT],
                effective_from=day.isoformat(),
                amount=money(amount),
            ),
        )
        seed.counts["rate_cards"] += 1


async def deliver_month(
    seed: Seeder, client: str, month: Month, billing: Billing, turn: int
) -> list[UUID]:
    days = received_days(seed, month, billing.count)
    if not days:
        return []
    await price_month(seed, client, days, billing.total)
    counties = scaled_counties(seed.options.scale)
    past = (month.first.year, month.first.month) != (seed.anchor.year, seed.anchor.month)
    made: list[UUID] = []
    for number, day in enumerate(days):
        index = turn + number
        county = counties[index % len(counties)]
        plan = Plan(
            file_number=f"H{index:05d}-1",
            client=client,
            product=BULK_PRODUCT,
            status="sent",
            state=county.state,
            county=county.name,
            street=STREETS[index % len(STREETS)],
            city=county.name,
            received=datetime(day.year, day.month, day.day, BULK_HOUR, 0, tzinfo=UTC),
            crew=crew_for(seed, None, index),
            spacing=SLOW_STEP if past and index % SLOW_EVERY == SLOW_EVERY - 1 else STEP,
            marks=(SCORES[index % len(SCORES)], SCORES[(index + 2) % len(SCORES)]),
        )
        made.append(await walk(seed, plan))
    return made


def issue_day(seed: Seeder, month: Month, billing: Billing, terms: int) -> date:
    today = seed.anchor.astimezone(UTC).date()
    status = billing.figure.status
    if status == "overdue":
        return today - timedelta(days=terms + OVERDUE_EXTRA)
    if status in {"open", "part"}:
        return today - timedelta(days=MONTHS_SHOWN - 1 - month.index)
    return min(month_start(month.first, -1), today - timedelta(days=1))


async def issue_and_pay(seed: Seeder, draft: UUID, issued_on: date, settle: int) -> None:
    issued = await seed.call(
        None,
        None,
        invoices_service.issue_invoice,
        draft,
        build(InvoiceIssue, issued_on=issued_on.isoformat()),
    )
    seed.counts["invoices"] += 1
    if settle <= 0:
        return
    today = seed.anchor.astimezone(UTC).date()
    await seed.call(
        None,
        None,
        invoices_service.record_payment,
        draft,
        build(
            PaymentCreate,
            amount=money(min(settle, cents(str(issued.total)))),
            received_on=min(issued_on + timedelta(days=SETTLE_AFTER), today).isoformat(),
            method=METHODS[seed.counts["invoices"] % len(METHODS)],
        ),
    )
    seed.counts["payments"] += 1


async def bill(
    seed: Seeder, client: str, month: Month, billing: Billing, orders: list[UUID]
) -> None:
    spec = next(c for c in scaled_clients(seed.options.scale) if c.code == client)
    issued_on = issue_day(seed, month, billing, spec.terms_days)
    if not spec.every_order:
        made = await seed.call(
            None,
            None,
            invoices_service.create_draft,
            build(
                DraftCreate,
                client_id=seed.clients[client],
                month=f"{month.first.year}-{month.first.month:02d}",
            ),
        )
        await issue_and_pay(seed, made.id, issued_on, billing.paid)
        return
    remaining = billing.paid
    for order in orders:
        made = await seed.call(
            None,
            None,
            invoices_service.create_draft,
            build(DraftCreate, client_id=seed.clients[client], order_id=order),
        )
        settle = min(remaining, cents(str(made.total)))
        remaining -= settle
        await issue_and_pay(seed, made.id, issued_on, settle)


async def history(seed: Seeder) -> None:
    wanted = {c.code for c in scaled_clients(seed.options.scale)}
    months = {m.index: m for m in months_in_play(seed)}
    turn = 0
    for figure in INVOICE_FIGURES:
        month = months.get(figure.month_index)
        if figure.client not in wanted or month is None:
            continue
        billing = billing_for(seed, figure)
        orders = await deliver_month(seed, figure.client, month, billing, turn)
        turn += len(orders)
        if orders:
            await bill(seed, figure.client, month, billing, orders)
