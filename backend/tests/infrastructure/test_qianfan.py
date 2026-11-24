import json
from collections.abc import Iterator

import httpx2
import pytest

from titlecrm.core.config import settings
from titlecrm.infrastructure import qianfan

SECRET = "test-key"


def settle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", "postgresql://app@localhost/titlecrm")
    monkeypatch.setenv("TITLECRM_QIANFAN_API_KEY", SECRET)
    settings.cache_clear()


@pytest.fixture(autouse=True)
def fresh() -> Iterator[None]:
    yield
    settings.cache_clear()


def sse(*events: str) -> str:
    return "".join(f"data: {event}\n\n" for event in events)


def test_pages_split_on_the_marker_and_a_dropped_stream_stops() -> None:
    state = qianfan.Stream()
    first = qianfan.push(
        state,
        'data: {"choices":[{"delta":{"content":"<PAGE>\\nOne deed"},"finish_reason":null}]}',
    )
    assert first == []
    second = qianfan.push(
        state,
        'data: {"choices":[{"delta":{"content":"<PAGE>\\nTwo deeds"},"finish_reason":"length"}]}',
    )
    assert [page.text for page in second] == ["One deed"]
    assert state.limited
    with pytest.raises(qianfan.Dropped):
        qianfan.push(state, "data: {")
    done = qianfan.push(state, "data: [DONE]")
    assert [page.text for page in done] == ["Two deeds"]
    assert qianfan.usage_of(state).limited


async def test_a_stream_sends_an_integer_page_cap_and_returns_usage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settle(monkeypatch)
    seen: dict[str, object] = {}

    def handle(request: httpx2.Request) -> httpx2.Response:
        seen["body"] = json.loads(request.content.decode())
        seen["auth"] = request.headers["authorization"]
        body = sse(
            json.dumps(
                {"choices": [{"delta": {"content": "Recorded deed"}, "finish_reason": "stop"}]}
            ),
            json.dumps({"usage": {"prompt_tokens": 11, "completion_tokens": 7}}),
            "[DONE]",
        )
        return httpx2.Response(200, text=body)

    found = [
        event
        async for event in qianfan.events(
            b"%PDF",
            "application/pdf",
            model="unlimited-ocr-2",
            max_page_tokens=12000,
            transport=httpx2.MockTransport(handle),
        )
    ]
    body = seen["body"]
    assert isinstance(body, dict)
    assert body["metadata"]["max_page_tokens"] == 12000
    assert body["temperature"] == 0
    assert seen["auth"] == f"Bearer {SECRET}"
    assert isinstance(found[0], qianfan.Page)
    assert found[0].text == "Recorded deed"
    assert found[1] == qianfan.Usage(11, 7, False)
    settings.cache_clear()


async def test_a_429_raises_the_wait(monkeypatch: pytest.MonkeyPatch) -> None:
    settle(monkeypatch)

    def handle(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(429, headers={"retry-after": "12"})

    with pytest.raises(qianfan.RateLimited) as raised:
        async for _ in qianfan.events(
            b"x",
            "image/jpeg",
            model="unlimited-ocr-2",
            max_page_tokens=12000,
            transport=httpx2.MockTransport(handle),
        ):
            pass
    assert raised.value.retry_after == 12
    settings.cache_clear()


async def test_a_stream_that_ends_early_is_dropped(monkeypatch: pytest.MonkeyPatch) -> None:
    settle(monkeypatch)

    def handle(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            200,
            text=sse(
                json.dumps({"choices": [{"delta": {"content": "Half"}, "finish_reason": None}]})
            ),
        )

    with pytest.raises(qianfan.Dropped):
        async for _ in qianfan.events(
            b"x",
            "image/png",
            model="unlimited-ocr-2",
            max_page_tokens=12000,
            transport=httpx2.MockTransport(handle),
        ):
            pass
    settings.cache_clear()
