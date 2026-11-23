import logging
from typing import Any, cast

from anthropic import AsyncAnthropic
from pydantic import BaseModel

from titlecrm.core.config import settings
from titlecrm.core.database import outside_transaction

log = logging.getLogger("titlecrm.claude")


async def parse[T: BaseModel](
    *, system: str, content: list[dict[str, object]], output: type[T], max_tokens: int = 8000
) -> T | None:
    outside_transaction("claude")
    key = settings().anthropic_api_key
    if key is None:
        return None
    async with AsyncAnthropic(api_key=key.get_secret_value()) as client:
        response = await client.beta.messages.parse(
            model=settings().intake_model,
            max_tokens=max_tokens,
            system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": cast("Any", content)}],
            output_format=output,
            inference_geo="us",
        )
    if response.stop_reason in {"refusal", "max_tokens"}:
        log.warning("claude stopped with %s", response.stop_reason)
        return None
    return response.parsed_output
