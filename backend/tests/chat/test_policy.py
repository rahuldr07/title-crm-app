import io
import json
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
from titlecrm.modules.chat.models import (
    Conversation,
    Member,
    MemberState,
    Mention,
    Message,
    MessageOrder,
    MessageReaction,
    Reaction,
    Revision,
)
from titlecrm.modules.chat.schemas import MessageFilter, MessageUpdate, ReactionUpdate
from titlecrm.modules.privacy import jobs as privacy_jobs
from titlecrm.modules.privacy import queries as privacy_queries
from titlecrm.modules.privacy import service as privacy_service
from titlecrm.modules.privacy.rules import RequestKind
from titlecrm.modules.privacy.schemas import ProcessCreate, RequestCreate
from titlecrm.modules.tenants import archive

__all__ = ["served"]
SOURCE = Path(__file__).parents[2] / "src"


TABLES = (Member, MemberState, Message, Mention, MessageOrder, MessageReaction, Revision)
NONE = dict.fromkeys(["chat_conversations", *(model.__tablename__ for model in TABLES)], 0)
OWN_STATE = NONE | {"chat_member_state": 1}


async def visible(crew: Crew, who: Person | RequestContext, conversation: UUID) -> dict[str, int]:
    async def count(ctx: RequestContext) -> dict[str, int]:
        found = {
            "chat_conversations": await ctx.db.scalar(
                select(func.count()).where(Conversation.id == conversation)
            )
            or 0
        }
        for model in TABLES:
            query = select(func.count()).where(model.conversation_id == conversation)
            found[model.__tablename__] = await ctx.db.scalar(query) or 0
        return found

    return await crew.run(who, count)


async def busy(crew: Crew, conversation: UUID, author: Person, named: Person) -> None:
    crew.order("ORD-00031")
    sent = await crew.send(author, conversation, f"@{named.name} see ORD-00031")
    await crew.run(
        author,
        service.change_message,
        sent.id,
        MessageUpdate(body=f"@{named.name} see ORD-00031 now"),
    )
    await crew.run(named, service.add_reaction, sent.id, ReactionUpdate(emoji=Reaction.THUMBS_UP))


async def test_a_non_member_reads_no_rows_of_a_direct_message(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await busy(crew, direct, crew.asha, crew.ravi)
    assert set((await visible(crew, crew.asha, direct)).values()) == {1, 2}
    assert await visible(crew, crew.meena, direct) == NONE
    with pytest.raises(Problem) as refused:
        await crew.run(crew.meena, queries.messages, direct, MessageFilter())
    assert code(refused.value) == "chat.not_member"


async def test_an_admin_who_is_not_a_member_reads_nothing(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha)
    await busy(crew, group, crew.asha, crew.lead)
    assert 0 not in (await visible(crew, crew.lead, group)).values()
    admin = await crew.ctx(crew.admin)
    assert "chat.moderate" in admin.capabilities
    assert await visible(crew, admin, group) == NONE
    with pytest.raises(Problem) as refused:
        await crew.run(admin, queries.messages, group, MessageFilter())
    assert code(refused.value) == "chat.not_member"


async def test_a_support_session_reads_none_of_the_persons_own_chat(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await busy(crew, direct, crew.asha, crew.ravi)
    assert 0 not in (await visible(crew, crew.asha, direct)).values()
    support = await crew.support(crew.asha)
    assert await visible(crew, support, direct) == NONE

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
        files = {name: opened.read(name) for name in names}
    everything = b"\n".join(files.values()).decode(errors="replace")
    assert not [name for name in names if "chat" in name]
    assert "Quokka" not in everything
    assert "Platypus" not in everything
    assert "Zebra Closers" not in everything
    audit = json.loads(files["data/audit_log.json"])
    assert audit
    assert not [row for row in audit if row["table_name"].startswith("chat_")]


async def test_removal_hides_the_whole_history(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.ravi, group, "I was here")
    await crew.send(crew.asha, group, "so was I")
    assert (await visible(crew, crew.ravi, group))["chat_messages"] == 2
    await crew.run(crew.lead, service.remove_member, group, crew.ravi.account)
    assert await visible(crew, crew.ravi, group) == OWN_STATE
    with pytest.raises(Problem) as refused:
        await crew.run(crew.ravi, queries.messages, group, MessageFilter())
    assert code(refused.value) == "chat.not_member"
    await crew.run(crew.asha, service.leave, group)
    assert await visible(crew, crew.asha, group) == OWN_STATE
    assert (await visible(crew, crew.lead, group))["chat_messages"] == 2


async def access_export(crew: Crew, filer: Person, subject: Person) -> tuple[UUID, int]:
    asked = RequestCreate(kind=RequestKind.ACCESS, subject_account_id=subject.account)
    filed = await crew.run(filer, privacy_service.file_request, asked)
    await crew.run(crew.admin, privacy_service.process_request, filed.id, ProcessCreate())
    queued = crew.rows(
        "SELECT count(*) FROM procrastinate.procrastinate_jobs"
        " WHERE task_name = 'privacy.include_chat' AND args->>'request_id' = :r",
        r=str(filed.id),
    )
    await crew.job(privacy_jobs.include_chat, request_id=filed.id)
    return filed.id, queued[0][0]


async def test_an_access_request_about_someone_else_exports_no_chat(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await crew.send(crew.asha, direct, "Quokka private note")
    request, queued = await access_export(crew, crew.admin, crew.asha)
    assert queued == 0
    exported = await crew.run(crew.admin, privacy_queries.request_export, request)
    assert "chat" not in exported.sections
    assert "Quokka" not in json.dumps(exported.model_dump(mode="json"))


async def test_a_self_filed_access_request_exports_the_persons_own_messages(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await crew.send(crew.asha, direct, "Quokka private note")
    request, queued = await access_export(crew, crew.asha, crew.asha)
    assert queued == 1
    exported = await crew.run(crew.asha, privacy_queries.request_export, request)
    assert [m["body"] for m in exported.sections["chat"]["messages"]] == ["Quokka private note"]
    by_admin = await crew.run(crew.admin, privacy_queries.request_export, request)
    assert "chat" not in by_admin.sections
    support = await crew.support(crew.asha)
    by_support = await crew.run(support, privacy_queries.request_export, request)
    assert "chat" not in by_support.sections


def test_only_the_chat_jobs_turn_on_the_chat_system_switch() -> None:
    setter = re.compile(r"set_config\(\s*'app\.chat_system'")
    found = sorted(
        str(path.relative_to(SOURCE))
        for path in SOURCE.rglob("*.py")
        if setter.search(path.read_text(encoding="utf-8"))
    )
    assert found == ["titlecrm/modules/chat/jobs.py"]
