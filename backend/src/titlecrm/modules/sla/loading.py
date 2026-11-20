from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import zone
from titlecrm.core.errors import Conflict
from titlecrm.modules.company import client_calendar
from titlecrm.modules.sla import rules
from titlecrm.modules.sla.models import ProductBudgetSplit, SlaSettings
from titlecrm.modules.sla.schemas import SharesOut, SlaSettingsOut, SplitOut

DEFAULT_ON_TIME_TARGET_BPS = 9800


def shares_of(row: SlaSettings | ProductBudgetSplit) -> rules.Shares:
    return rules.Shares(
        row.search_bps, row.search_qc_bps, row.typing_bps, row.typing_qc_bps, row.rts_bps
    )


def shares_out(shares: rules.Shares) -> SharesOut:
    return SharesOut(
        search=shares.search,
        search_qc=shares.search_qc,
        typing=shares.typing,
        typing_qc=shares.typing_qc,
        rts=shares.rts,
    )


def clock_of(row: SlaSettings) -> rules.Clock:
    return rules.Clock(
        row.clock_mode, row.business_start, row.business_end, frozenset(row.business_weekdays)
    )


def default_settings(ctx: RequestContext) -> SlaSettings:
    return SlaSettings(
        tenant_id=ctx.tenant_id,
        clock_mode=rules.ClockMode.ALWAYS,
        business_start=time(9, 0),
        business_end=time(18, 0),
        business_weekdays=[1, 2, 3, 4, 5],
        buffer_bps=1000,
        at_risk_bps=8000,
        on_time_target_bps=DEFAULT_ON_TIME_TARGET_BPS,
        search_bps=rules.DEFAULT_SHARES.search,
        search_qc_bps=rules.DEFAULT_SHARES.search_qc,
        typing_bps=rules.DEFAULT_SHARES.typing,
        typing_qc_bps=rules.DEFAULT_SHARES.typing_qc,
        rts_bps=rules.DEFAULT_SHARES.rts,
    )


async def settings_row(ctx: RequestContext) -> SlaSettings:
    found = await ctx.db.scalar(select(SlaSettings))
    return found if found is not None else default_settings(ctx)


async def present_settings(ctx: RequestContext, row: SlaSettings) -> SlaSettingsOut:
    return SlaSettingsOut(
        clock_mode=row.clock_mode,
        business_start=row.business_start.strftime("%H:%M"),
        business_end=row.business_end.strftime("%H:%M"),
        business_weekdays=sorted(row.business_weekdays),
        buffer_bps=row.buffer_bps,
        at_risk_bps=row.at_risk_bps,
        on_time_target_bps=row.on_time_target_bps,
        shares=shares_out(shares_of(row)),
        zone=(await client_calendar(ctx)).zone,
    )


def split_out(row: ProductBudgetSplit) -> SplitOut:
    return SplitOut.model_validate(
        {
            "id": row.id,
            "product_id": row.product_id,
            "tier": row.tier,
            "shares": shares_out(shares_of(row)),
        }
    )


@dataclass(frozen=True, slots=True)
class SlaCalendar:
    clock: rules.Clock
    holidays: frozenset[date]
    zone: ZoneInfo
    buffer_bps: int
    at_risk_bps: int
    shares: rules.Shares
    splits: tuple[rules.Split, ...]

    def __post_init__(self) -> None:
        found = rules.check_clock(self.clock)
        if self.clock.mode is rules.ClockMode.BUSINESS_HOURS and found is not None:
            raise Conflict(found.code, f"{found.detail} Fix the business hours in SLA settings.")

    def in_zone(self, name: str) -> SlaCalendar:
        return replace(self, zone=zone(name))

    def snapshot(self) -> dict[str, Any]:
        return {
            "mode": self.clock.mode.value,
            "start": self.clock.start.strftime("%H:%M"),
            "end": self.clock.end.strftime("%H:%M"),
            "weekdays": sorted(self.clock.weekdays),
            "holidays": sorted(day.isoformat() for day in self.holidays),
            "zone": self.zone.key,
        }

    def under(self, held: dict[str, Any] | None) -> SlaCalendar:
        if held is None:
            return self
        clock = rules.Clock(
            rules.ClockMode(held["mode"]),
            time.fromisoformat(held["start"]),
            time.fromisoformat(held["end"]),
            frozenset(held["weekdays"]),
        )
        return replace(
            self,
            clock=clock,
            holidays=frozenset(date.fromisoformat(day) for day in held["holidays"]),
            zone=zone(held["zone"]),
        )

    def due_at(self, received: datetime, hours: int) -> datetime:
        return rules.add_working_hours(received, hours, self.clock, self.holidays, self.zone)

    def working_between(self, begin: datetime, end: datetime) -> timedelta:
        return rules.working_time_between(begin, end, self.clock, self.holidays, self.zone)

    def push(self, at: datetime, span: timedelta) -> datetime:
        return rules.add_working_time(at, span, self.clock, self.holidays, self.zone)

    def checkpoints(
        self,
        received: datetime,
        turnaround_hours: int,
        product_id: UUID,
        tier: str,
    ) -> tuple[tuple[str, datetime], ...]:
        shares = rules.shares_for(list(self.splits), product_id, tier, self.shares)
        windows = rules.stage_windows(turnaround_hours, self.buffer_bps, shares)
        return rules.stage_checkpoints(received, windows, self.clock, self.holidays, self.zone)

    def windows(
        self,
        turnaround_hours: int,
        product_id: UUID,
        tier: str,
        *,
        proposal: tuple[UUID | None, rules.Shares] | None = None,
        buffer_bps: int | None = None,
    ) -> tuple[rules.StageWindow, ...]:
        held = rules.shares_for(list(self.splits), product_id, tier, self.shares)
        if proposal is not None:
            product, shares = proposal
            own = any(
                (split.product_id, split.tier)
                in ((product_id, tier), (product_id, None), (None, tier))
                for split in self.splits
            )
            if product == product_id or (product is None and not own):
                held = shares
        return rules.stage_windows(
            turnaround_hours, self.buffer_bps if buffer_bps is None else buffer_bps, held
        )

    def standing(self, moments: rules.Moments, delivered_at: datetime | None) -> rules.SlaStanding:
        if delivered_at is not None:
            return rules.settled(delivered_at, moments.due)
        return rules.standing(
            moments, self.at_risk_bps, rules.Calendar(self.clock, self.holidays, self.zone)
        )


async def load_calendar(ctx: RequestContext) -> SlaCalendar:
    row = await settings_row(ctx)
    found = await client_calendar(ctx)
    held = await ctx.db.scalars(select(ProductBudgetSplit))
    return SlaCalendar(
        clock=clock_of(row),
        holidays=found.holidays,
        zone=zone(found.zone),
        buffer_bps=row.buffer_bps,
        at_risk_bps=row.at_risk_bps,
        shares=shares_of(row),
        splits=tuple(rules.Split(s.product_id, s.tier, shares_of(s)) for s in held),
    )
