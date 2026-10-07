import httpx2
import pytest
import stamina

from titlecrm.infrastructure import http_client


def lookup(addresses: dict[str, list[str]]):
    async def resolve(host: str, port: int) -> list[str]:
        return addresses[host]

    return resolve


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "10.0.0.5",
        "172.16.3.4",
        "192.168.1.1",
        "169.254.169.254",
        "::1",
        "fd00::1",
        "::ffff:127.0.0.1",
        "100.64.0.1",
    ],
)
def test_private_and_internal_addresses_are_not_public(ip: str) -> None:
    assert not http_client.public(ip)


def test_a_public_address_is_public() -> None:
    assert http_client.public("93.184.215.14")


async def test_a_link_to_an_internal_address_is_never_fetched(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fetched: list[str] = []

    async def handler(request: httpx2.Request) -> httpx2.Response:
        fetched.append(str(request.url))
        return httpx2.Response(200, text="secret")

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    monkeypatch.setattr(http_client, "RESOLVER", lookup({"metadata.internal": ["169.254.169.254"]}))
    answers = await http_client.check(["http://metadata.internal/latest"])
    answer = answers["http://metadata.internal/latest"]
    assert fetched == []
    assert answer.status is None
    assert answer.error == "the address is not on the public internet"


async def test_a_redirect_to_an_internal_address_is_not_followed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fetched: list[str] = []

    async def handler(request: httpx2.Request) -> httpx2.Response:
        fetched.append(request.url.host)
        return httpx2.Response(302, headers={"location": "http://inside.lan/admin"})

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    monkeypatch.setattr(
        http_client,
        "RESOLVER",
        lookup({"county.example.gov": ["93.184.215.14"], "inside.lan": ["10.1.2.3"]}),
    )
    answers = await http_client.check(["https://county.example.gov/"])
    assert fetched == ["county.example.gov"]
    assert (
        answers["https://county.example.gov/"].error == "the address is not on the public internet"
    )


async def test_a_public_redirect_is_followed(monkeypatch: pytest.MonkeyPatch) -> None:
    async def handler(request: httpx2.Request) -> httpx2.Response:
        if request.url.host == "old.example.gov":
            return httpx2.Response(301, headers={"location": "https://new.example.gov/records"})
        return httpx2.Response(200, text="ok")

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    stamina.set_testing(True, attempts=1)
    answers = await http_client.check(["https://old.example.gov/"])
    answer = answers["https://old.example.gov/"]
    assert answer.status == 200
    assert answer.final_url == "https://new.example.gov/records"


async def test_only_web_addresses_are_checked(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = await http_client.check(["ftp://county.example.gov/file"])
    assert (
        answers["ftp://county.example.gov/file"].error
        == "only http and https addresses are checked"
    )
