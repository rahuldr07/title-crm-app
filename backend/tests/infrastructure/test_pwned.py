import hashlib

import httpx2
import pytest

from titlecrm.infrastructure import pwned

PASSWORD = "correct horse battery staple"
DIGEST = hashlib.sha1(PASSWORD.encode(), usedforsecurity=False).hexdigest().upper()


def serve(
    monkeypatch: pytest.MonkeyPatch, body: str = "", status: int = 200
) -> list[httpx2.Request]:
    seen: list[httpx2.Request] = []

    def answer(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(status, text=body)

    monkeypatch.setattr(pwned, "TRANSPORT", httpx2.MockTransport(answer))
    return seen


async def test_the_range_request_sends_only_the_prefix_and_asks_for_padding(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen = serve(monkeypatch)
    assert await pwned.breached(PASSWORD) is False
    assert [str(request.url) for request in seen] == [pwned.RANGE + DIGEST[:5]]
    assert seen[0].headers["add-padding"] == "true"


async def test_a_breached_password_is_found_and_padding_rows_are_ignored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    serve(monkeypatch, f"0000000000000000000000000000000000A:0\r\n{DIGEST[5:]}:3\r\n")
    assert await pwned.breached(PASSWORD) is True
    serve(monkeypatch, f"{DIGEST[5:]}:0\r\n")
    assert await pwned.breached(PASSWORD) is False
    serve(monkeypatch, f"{DIGEST[5:].lower()}:9\r\n")
    assert await pwned.breached(PASSWORD) is False


async def test_an_unreachable_or_failing_range_api_answers_unchecked(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def refuse(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("unreachable", request=request)

    monkeypatch.setattr(pwned, "TRANSPORT", httpx2.MockTransport(refuse))
    assert await pwned.breached(PASSWORD) is None
    serve(monkeypatch, status=503)
    assert await pwned.breached(PASSWORD) is None


async def test_lookups_inside_the_shared_scope_reuse_one_client(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen = serve(monkeypatch)
    made: list[httpx2.AsyncClient] = []
    real = pwned.opened

    def counted() -> httpx2.AsyncClient:
        made.append(real())
        return made[-1]

    monkeypatch.setattr(pwned, "opened", counted)
    async with pwned.shared():
        assert await pwned.breached(PASSWORD) is False
        assert await pwned.breached(PASSWORD) is False
    assert (len(made), len(seen), pwned.SHARED) == (1, 2, [])
    assert made[0].is_closed
    assert seen[0].headers["user-agent"] == "titlecrm"
