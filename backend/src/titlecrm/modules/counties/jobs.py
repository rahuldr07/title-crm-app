from sqlalchemy import select, update

from titlecrm.core.jobs import Work, defer, task
from titlecrm.infrastructure import http_client
from titlecrm.modules.counties.models import CountyLink
from titlecrm.modules.counties.rules import Reply, Verdict, classify

BATCH = 200
ANNOUNCE_JOB = "notifications.announce_broken_links"


def verdict_for(url: str, fetched: http_client.Fetched) -> Verdict:
    return classify(
        Reply(
            url=url,
            final_url=fetched.final_url,
            status=fetched.status,
            elapsed_ms=fetched.elapsed_ms,
            body=fetched.body,
            error=fetched.error,
        )
    )


@task("counties.check_links", attempts=2)
async def check_links(work: Work) -> None:
    async with work.read() as ctx:
        rows = (
            await ctx.db.execute(
                select(CountyLink.id, CountyLink.url, CountyLink.last_status).where(
                    CountyLink.url.is_not(None), CountyLink.url != ""
                )
            )
        ).all()
    wanted = {row.id: (row.url, row.last_status) for row in rows if row.url}
    if not wanted:
        return
    fetched = await http_client.check([url for url, _ in wanted.values()])
    pending = list(wanted.items())
    for start in range(0, len(pending), BATCH):
        async with work.write() as ctx:
            for link_id, (url, before) in pending[start : start + BATCH]:
                answer = fetched[url]
                verdict = verdict_for(url, answer)
                values: dict[str, object] = {
                    "last_status": verdict.health,
                    "last_checked_at": ctx.now,
                    "last_ms": answer.elapsed_ms,
                    "last_error": verdict.detail,
                }
                if verdict.health is not before:
                    values["status_since_at"] = ctx.now
                await ctx.db.execute(
                    update(CountyLink)
                    .where(CountyLink.id == link_id, CountyLink.url == url)
                    .values(**values)
                )
            if start + BATCH >= len(pending):
                await defer(ctx, ANNOUNCE_JOB, since=work.ctx.now)
