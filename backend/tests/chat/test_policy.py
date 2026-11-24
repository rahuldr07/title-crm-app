import io
import re
import zipfile
from pathlib import Path
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from tests.chat.conftest import Crew, Person, code
from tests.staff.conftest import served
from titlecrm.core.context import Impersonation, RequestContext, UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Problem
from titlecrm.modules.chat import queries, service
from titlecrm.modules.chat.models import Conversation, Member, Message
from titlecrm.modules.chat.schemas import MessageFilter
from titlecrm.modules.tenants import archive

__all__ = ["served"]
SOURCE = Path(__file__).parents[2] / "src"


async def visible(
    crew: Crew, who: Person | RequestContext, conversation: UUID
) -> tuple[int, int, int]:
    async def count(ctx: RequestContext) -> tuple[int, int, int]:
        conversations = await ctx.db.scalar(
            select(func.count()).where(Conversation.id == conversation)
        )
        members = await ctx.db.scalar(
            select(func.count()).where(Member.conversation_id == conversation)
        )
        messages = await ctx.db.scalar(
            select(func.count()).where(Message.conversation_id == conversation)
        )
        return conversations or 0, members or 0, messages or 0

    return await crew.run(who, count)


async def test_a_non_member_reads_no_rows_of_a_direct_message(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await crew.send(crew.asha, direct, "the lien is cleared")
    assert await visible(crew, crew.asha, direct) == (1, 2, 1)
    assert await visible(crew, crew.meena, direct) == (0, 0, 0)
    with pytest.raises(Problem) as refused:
        await crew.run(crew.meena, queries.messages, direct, MessageFilter())
    assert code(refused.value) == "chat.not_member"


async def test_an_admin_who_is_not_a_member_reads_nothing(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha)
    await crew.send(crew.asha, group, "private to the group")
    admin = await crew.ctx(crew.admin)
    assert "chat.moderate" in admin.capabilities
    assert await visible(crew, admin, group) == (0, 0, 0)
    with pytest.raises(Problem) as refused:
        await crew.run(admin, queries.messages, group, MessageFilter())
    assert code(refused.value) == "chat.not_member"


async def test_a_support_session_reads_none_of_the_persons_own_chat(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await crew.send(crew.asha, direct, "only for Ravi")
    support = await crew.support(crew.asha)
    assert await visible(crew, support, direct) == (0, 0, 0)

    async def mine(ctx: RequestContext) -> list[UUID]:
        return list(await ctx.db.scalar(select(queries.MY_IDS)) or [])

    assert await crew.run(support, mine) == []
    with pytest.raises(Problem) as refused:
        await crew.run(support, queries.messages, direct, MessageFilter())
    assert code(refused.value) == "auth.impersonation_blocked"


async def test_the_messages_endpoint_refuses_a_support_session(
    crew: Crew, served: tuple[FastAPI, TestClient]
) -> None:
    app, http = served
    direct = await crew.direct(crew.asha, crew.ravi)
    await crew.send(crew.asha, direct, "only for Ravi")
    found = await crew.ctx(crew.asha)
    who = Identity(
        crew.tenant,
        UserActor(crew.asha.account),
        found.capabilities,
        granted=found.granted,
        impersonation=Impersonation(uuid7(), crew.tenant, "Support", "Help"),
    )
    app.dependency_overrides[identity] = lambda: who
    got = http.get(f"/api/chat/conversations/{direct}/messages")
    assert (got.status_code, got.json()["code"]) == (403, "auth.impersonation_blocked")
    listed = http.get("/api/chat/conversations")
    assert listed.status_code == 403


async def test_the_company_export_holds_no_chat(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    group = await crew.group(crew.lead, crew.asha, title="Zebra Closers")
    await crew.send(crew.asha, direct, "Quokka secret body")
    await crew.send(crew.asha, group, "Platypus group body")

    async def build(ctx: RequestContext) -> archive.Built:
        return await archive.build(ctx, "Test company", "test")

    built = await crew.run(crew.system("tenants.run_export"), build)
    with zipfile.ZipFile(io.BytesIO(built.content)) as opened:
        names = opened.namelist()
        everything = b"\n".join(opened.read(name) for name in names).decode(errors="replace")
    assert not [name for name in names if "chat" in name]
    assert "Quokka" not in everything
    assert "Platypus" not in everything
    assert "Zebra Closers" not in everything


async def test_removal_hides_the_whole_history(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.ravi, group, "I was here")
    await crew.send(crew.asha, group, "so was I")
    assert (await visible(crew, crew.ravi, group))[2] == 2
    await crew.run(crew.lead, service.remove_member, group, crew.ravi.account)
    assert await visible(crew, crew.ravi, group) == (0, 0, 0)
    with pytest.raises(Problem) as refused:
        await crew.run(crew.ravi, queries.messages, group, MessageFilter())
    assert code(refused.value) == "chat.not_member"
    await crew.run(crew.asha, service.leave, group)
    assert await visible(crew, crew.asha, group) == (0, 0, 0)
    assert (await visible(crew, crew.lead, group))[2] == 2


def test_only_the_chat_jobs_turn_on_the_chat_system_switch() -> None:
    setter = re.compile(r"set_config\(\s*'app\.chat_system'")
    found = sorted(
        str(path.relative_to(SOURCE))
        for path in SOURCE.rglob("*.py")
        if setter.search(path.read_text(encoding="utf-8"))
    )
    assert found == ["titlecrm/modules/chat/jobs.py"]
