from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import Row, Select, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import start_of_day, zone
from titlecrm.core.refusal import Refusal
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.models import (
    OrderRating,
    OrderRatingRevision,
    OrderStage,
    QualitySettings,
)
from titlecrm.modules.orders.schemas import (
    QualityFigures,
    QualityRange,
    QualitySettingsOut,
    RatingOut,
    RatingRevisionOut,
)
from titlecrm.modules.staff import names_of_accounts


async def quality_row(ctx: RequestContext) -> QualitySettings:
    found = await ctx.db.scalar(select(QualitySettings))
    if found is not None:
        return found
    return QualitySettings(tenant_id=ctx.tenant_id, rating_required=True, defect_threshold=3)


def settings_out(row: QualitySettings) -> QualitySettingsOut:
    return QualitySettingsOut(
        rating_required=row.rating_required, defect_threshold=row.defect_threshold
    )


def revision_out(
    row: OrderRating | OrderRatingRevision, number: int, names: dict[UUID, str]
) -> RatingRevisionOut:
    return RatingRevisionOut(
        revision=number,
        rater_id=row.rater_id,
        rater_name=names.get(row.rater_id),
        accuracy=row.accuracy,
        completeness=row.completeness,
        format=row.format,
        score=row.score,
        overall=row.overall,
        defect=row.defect,
        note=row.note,
        rated_at=row.rated_at,
    )


def scores_of(row: OrderRating | OrderRatingRevision) -> rules.Scores:
    return rules.Scores(row.accuracy, row.completeness, row.format)


async def present_ratings(ctx: RequestContext, rows: list[OrderRating]) -> list[RatingOut]:
    history: dict[UUID, list[OrderRatingRevision]] = defaultdict(list)
    for old in await ctx.db.scalars(
        select(OrderRatingRevision)
        .where(OrderRatingRevision.rating_id.in_([row.id for row in rows]))
        .order_by(OrderRatingRevision.revision)
    ):
        history[old.rating_id].append(old)
    names = await names_of_accounts(
        ctx,
        {
            *(row.rated_id for row in rows),
            *(row.rater_id for row in rows),
            *(old.rater_id for olds in history.values() for old in olds),
        },
    )
    return [
        RatingOut(
            id=row.id,
            order_id=row.order_id,
            stage=row.stage.value,
            rated_id=row.rated_id,
            rated_name=names.get(row.rated_id),
            rater_id=row.rater_id,
            rater_name=names.get(row.rater_id),
            accuracy=row.accuracy,
            completeness=row.completeness,
            format=row.format,
            score=row.score,
            overall=row.overall,
            defect=row.defect,
            lowest_criterion=rules.lowest(scores_of(row)),
            note=row.note,
            rated_at=row.rated_at,
            revision=row.revision,
            revisions=[revision_out(old, old.revision, names) for old in history[row.id]],
        )
        for row in rows
    ]


async def missing_ratings(
    ctx: RequestContext, order_id: UUID, finishing: tuple[rules.Stage, ...], to_sent: bool
) -> Refusal | None:
    checkers = (
        tuple(rules.CHECKED) if to_sent else tuple(s for s in finishing if s in rules.CHECKED)
    )
    if not checkers or not (await quality_row(ctx)).rating_required:
        return None
    stages = {
        row.stage: row
        for row in await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order_id))
    }
    given = {
        row.stage: row
        for row in await ctx.db.scalars(select(OrderRating).where(OrderRating.order_id == order_id))
    }
    held: dict[rules.Stage, rules.Worked] = {}
    for checker in checkers:
        work = rules.CHECKED[checker]
        rating = given.get(work)
        finished_at = stages[work].finished_at
        if rating is not None and (finished_at is None or rating.rated_at <= finished_at):
            rating = None
        held[work] = rules.Worked(
            stages[work].finished_by_id,
            rating.rated_id if rating else None,
            rating.rater_id if rating else None,
            stages[checker].finished_by_id,
        )
    finishing_now = frozenset(
        checker for checker in checkers if stages[checker].status is not rules.StageStatus.FINISHED
    )
    closer = next(
        (stages[c].assignee_id for c in finishing_now if stages[c].assignee_id is not None),
        ctx.user_id,
    )
    return rules.rating_required(rules.unrated(checkers, finishing_now, closer, held))


def window(wanted: QualityRange, zone_name: str) -> tuple[datetime | None, datetime | None]:
    tz = zone(zone_name)
    since = start_of_day(wanted.since, tz) if wanted.since else None
    until = start_of_day(wanted.until + timedelta(days=1), tz) if wanted.until else None
    return since, until


def ranged(
    query: Select[Any], wanted: QualityRange, bounds: tuple[datetime | None, datetime | None]
) -> Select[Any]:
    since, until = bounds
    if since is not None:
        query = query.where(OrderRating.rated_at >= since)
    if until is not None:
        query = query.where(OrderRating.rated_at < until)
    if wanted.stage is not None:
        query = query.where(OrderRating.stage == rules.Stage(wanted.stage.value))
    return query


FIGURES = (
    func.count(OrderRating.id),
    func.coalesce(func.sum(OrderRating.accuracy), 0),
    func.coalesce(func.sum(OrderRating.completeness), 0),
    func.coalesce(func.sum(OrderRating.format), 0),
    func.coalesce(func.sum(OrderRating.score), 0),
    func.count(OrderRating.id).filter(OrderRating.defect),
)


def figures_of(row: Row[Any], offset: int) -> QualityFigures:
    count, accuracy, completeness, fmt, score, defects = (
        int(value) for value in row[offset : offset + 6]
    )
    found = rules.summarize(count, rules.Scores(accuracy, completeness, fmt), score, defects)
    return QualityFigures(
        count=found.count,
        accuracy=found.accuracy,
        completeness=found.completeness,
        format=found.format,
        overall=found.overall,
        score=found.score,
        defects=found.defects,
        defect_rate=found.defect_rate,
    )
