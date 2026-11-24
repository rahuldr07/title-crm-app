import base64
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

import httpx2

from titlecrm.core.config import settings

URL = "https://api.baiduqianfan.ai/v1/chat/completions"
TIMEOUT = 240.0
PAGE = "<PAGE>"
RETRY_AFTER = 5
RETRY_CAP = 300
TOO_MANY = 429
CLIENT_ERROR = 400


class RateLimited(Exception):
    def __init__(self, retry_after: int) -> None:
        super().__init__("rate limited")
        self.retry_after = retry_after


class Rejected(Exception):
    def __init__(self, status: int) -> None:
        super().__init__(f"qianfan returned {status}")
        self.status = status


class Dropped(Exception):
    pass


@dataclass(frozen=True, slots=True)
class Page:
    number: int
    text: str


@dataclass(frozen=True, slots=True)
class Usage:
    prompt_tokens: int
    completion_tokens: int
    limited: bool


@dataclass(slots=True)
class Stream:
    buffer: str = ""
    number: int = 1
    limited: bool = False
    prompt_tokens: int = 0
    completion_tokens: int = 0
    done: bool = False
    pages: list[Page] = field(default_factory=list)


def wait_of(header: str | None) -> int:
    if header and header.strip().isdigit():
        return min(RETRY_CAP, max(1, int(header.strip())))
    return RETRY_AFTER


def payload(data: bytes, content_type: str, model: str, max_page_tokens: int) -> dict[str, Any]:
    encoded = base64.b64encode(data).decode("ascii")
    return {
        "model": model,
        "messages": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{content_type};base64,{encoded}"},
                    }
                ],
            }
        ],
        "stream": True,
        "stream_options": {"include_usage": True},
        "temperature": 0,
        "metadata": {"max_page_tokens": max_page_tokens},
    }


def _take(state: Stream) -> list[Page]:
    ready: list[Page] = []
    while PAGE in state.buffer:
        head, state.buffer = state.buffer.split(PAGE, 1)
        text = head.strip()
        if text:
            ready.append(Page(state.number, text))
            state.number += 1
    return ready


def _flush(state: Stream) -> list[Page]:
    text = state.buffer.strip()
    state.buffer = ""
    if not text:
        return []
    page = Page(state.number, text)
    state.number += 1
    return [page]


def _apply(state: Stream, body: dict[str, Any]) -> list[Page]:
    usage = body.get("usage")
    if isinstance(usage, dict):
        state.prompt_tokens = int(usage.get("prompt_tokens") or 0)
        state.completion_tokens = int(usage.get("completion_tokens") or 0)
    choices = body.get("choices")
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        return []
    choice = choices[0]
    if choice.get("finish_reason") == "length":
        state.limited = True
    delta = choice.get("delta")
    if not isinstance(delta, dict):
        return []
    piece = delta.get("content")
    if not isinstance(piece, str) or not piece:
        return []
    state.buffer += piece
    return _take(state)


def push(state: Stream, line: str) -> list[Page]:
    ready: list[Page] = []
    if not line.startswith("data:"):
        return ready
    raw = line.removeprefix("data:").strip()
    if raw == "[DONE]":
        state.done = True
        return _flush(state)
    try:
        body = json.loads(raw)
    except json.JSONDecodeError:
        raise Dropped from None
    if not isinstance(body, dict):
        raise Dropped
    return _apply(state, body)


def usage_of(state: Stream) -> Usage:
    return Usage(state.prompt_tokens, state.completion_tokens, state.limited)


async def events(
    data: bytes,
    content_type: str,
    *,
    model: str,
    max_page_tokens: int,
    transport: httpx2.AsyncBaseTransport | None = None,
) -> AsyncIterator[Page | Usage]:
    key = settings().qianfan_api_key
    if key is None:
        raise Rejected(401)
    headers = {
        "Authorization": f"Bearer {key.get_secret_value()}",
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
    }
    timeout = httpx2.Timeout(TIMEOUT, connect=10.0)
    state = Stream()
    async with httpx2.AsyncClient(transport=transport, timeout=timeout) as client:
        request = client.build_request(
            "POST",
            URL,
            headers=headers,
            json=payload(data, content_type, model, max_page_tokens),
        )
        response = await client.send(request, stream=True)
        try:
            if response.status_code == TOO_MANY:
                raise RateLimited(wait_of(response.headers.get("retry-after")))
            if response.status_code >= CLIENT_ERROR:
                raise Rejected(response.status_code)
            async for line in response.aiter_lines():
                for page in push(state, line):
                    yield page
                if state.done:
                    break
        finally:
            await response.aclose()
    if not state.done:
        raise Dropped
    yield usage_of(state)
