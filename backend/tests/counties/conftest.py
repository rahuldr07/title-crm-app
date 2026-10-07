import pytest

from titlecrm.infrastructure import http_client


async def public_resolver(host: str, port: int) -> list[str]:
    return ["93.184.215.14"]


@pytest.fixture(autouse=True)
def resolver(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(http_client, "RESOLVER", public_resolver)
