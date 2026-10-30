import asyncio
import gzip
from collections.abc import AsyncIterator
from typing import override
from uuid import uuid7

import httpcore2
import httpx2
import pytest
import stamina
import structlog.testing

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
        "::127.0.0.1",
        "::10.0.0.1",
        "::93.184.215.14",
        "64:ff9b::7f00:1",
        "64:ff9b::a00:1",
        "64:ff9b::a9fe:a9fe",
        "2002:7f00:1::1",
        "2002:0a00:0001::1",
        "2002:c0a8:0101::1",
        "fec0::1",
        "feff::1",
        "2001:0:4136:e378:8000:63bf:3fff:fdd2",
        "::ffff:10.0.0.1",
    ],
)
def test_private_and_internal_addresses_are_not_public(ip: str) -> None:
    assert not http_client.public(ip)


@pytest.mark.parametrize("ip", ["93.184.215.14", "64:ff9b::5db8:d70e", "2002:5db8:d70e::1"])
def test_a_public_address_is_public(ip: str) -> None:
    assert http_client.public(ip)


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


@pytest.fixture
def public_world(monkeypatch: pytest.MonkeyPatch) -> None:
    stamina.set_testing(True, attempts=1)

    async def anywhere(host: str, port: int) -> list[str]:
        return ["93.184.215.14"]

    monkeypatch.setattr(http_client, "RESOLVER", anywhere)


@pytest.mark.parametrize(
    "url",
    [
        "http://a.example:99999/",
        "http://a.example:0/",
        "http://a..example/",
        "http://[::1/",
        "http://a.example:port/",
        "https://exa mple.gov/",
        "http://\u2100.example/",
        "https://" + "a" * 300 + ".example/",
    ],
)
async def test_one_malformed_address_never_stops_the_others(
    url: str, public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(200, text="fine")

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    good = ["https://one.example.gov/", "https://two.example.gov/"]
    answers = await http_client.check([good[0], url, good[1]])
    assert [answers[link].status for link in good] == [200, 200]
    bad = answers[url]
    assert bad.status is None
    assert bad.error
    assert len(bad.error) <= 200


class Endless(httpx2.AsyncByteStream):
    def __init__(self, chunks: list[bytes]) -> None:
        self.chunks = chunks
        self.sent = 0

    @override
    async def __aiter__(self) -> AsyncIterator[bytes]:
        for chunk in self.chunks:
            self.sent += len(chunk)
            yield chunk


async def test_a_compressed_bomb_is_cut_off_before_it_inflates(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    bomb = gzip.compress(b"\0" * 400_000_000, 1)
    stream = Endless([bomb[n : n + 8192] for n in range(0, len(bomb), 8192)])

    async def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(200, headers={"content-encoding": "gzip"}, stream=stream)

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    answers = await http_client.check(["https://bomb.example.gov/"])
    answer = answers["https://bomb.example.gov/"]
    assert answer.status == 200
    assert len(answer.body) == http_client.BODY_LIMIT
    assert stream.sent < len(bomb)


async def test_a_plain_body_is_cut_at_the_limit(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    stream = Endless([b"a" * 10000] * 1000)

    async def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(200, stream=stream)

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    answers = await http_client.check(["https://big.example.gov/"])
    assert len(answers["https://big.example.gov/"].body) == http_client.BODY_LIMIT
    assert stream.sent <= 4 * http_client.BODY_LIMIT


async def test_a_compressed_page_is_read_normally(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            200,
            headers={"content-encoding": "gzip"},
            stream=Endless([gzip.compress(b"<html>Search records</html>")]),
        )

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    answers = await http_client.check(["https://ok.example.gov/"])
    assert answers["https://ok.example.gov/"].body == "<html>Search records</html>"


async def test_a_slow_server_is_cut_off_by_the_overall_deadline(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def handler(request: httpx2.Request) -> httpx2.Response:
        await asyncio.sleep(0.05)
        return httpx2.Response(302, headers={"location": f"/{uuid7().hex}"})

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    monkeypatch.setattr(http_client, "DEADLINE", 0.12)
    answers = await http_client.check(["https://slow.example.gov/"])
    answer = answers["https://slow.example.gov/"]
    assert (answer.status, answer.error) == (None, "timed out")
    assert answer.elapsed_ms < 1000


async def test_a_dns_lookup_that_hangs_times_out(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def hang(host: str, port: int) -> list[str]:
        await asyncio.sleep(30)
        return ["93.184.215.14"]

    monkeypatch.setattr(http_client, "RESOLVER", hang)
    monkeypatch.setattr(http_client, "DNS_TIMEOUT", 0.05)
    answers = await http_client.check(["https://hang.example.gov/", "https://hang.example.gov/2"])
    assert all(answer.status is None and answer.error for answer in answers.values())


async def test_a_busy_host_does_not_hold_the_global_slots_from_other_hosts(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    release = asyncio.Event()
    finished: list[str] = []

    async def handler(request: httpx2.Request) -> httpx2.Response:
        if request.url.host == "busy.example.gov":
            await release.wait()
        finished.append(request.url.host)
        return httpx2.Response(200, text="ok")

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    urls = [f"https://busy.example.gov/{n}" for n in range(6)]
    urls += [f"https://quiet{n}.example.gov/" for n in range(4)]
    task = asyncio.create_task(http_client.check(urls, per_host=1, overall=2))
    for _ in range(100):
        if len(finished) == 4:
            break
        await asyncio.sleep(0.01)
    assert sorted(finished) == [f"quiet{n}.example.gov" for n in range(4)]
    release.set()
    answers = await task
    assert all(answer.status == 200 for answer in answers.values())


async def test_stacked_encodings_are_not_unpacked(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    layered = gzip.compress(gzip.compress(b"\0" * 10_000_000))

    async def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            200, headers={"content-encoding": "gzip, gzip"}, stream=Endless([layered])
        )

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    answers = await http_client.check(["https://layers.example.gov/"])
    answer = answers["https://layers.example.gov/"]
    assert (answer.status, answer.body) == (200, "")


class Stream(httpcore2.AsyncMockStream):
    def __init__(self, names: list[str | None]) -> None:
        super().__init__([b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"])
        self.names = names

    @override
    async def start_tls(
        self,
        ssl_context: object,
        server_hostname: str | None = None,
        timeout: float | None = None,
    ) -> httpcore2.AsyncNetworkStream:
        self.names.append(server_hostname)
        return self


class Dialler(httpcore2.AsyncNetworkBackend):
    def __init__(self) -> None:
        self.dialled: list[str] = []
        self.names: list[str | None] = []

    @override
    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: object = None,
    ) -> httpcore2.AsyncNetworkStream:
        self.dialled.append(host)
        return Stream(self.names)


async def test_a_host_that_rebinds_after_the_check_is_never_dialled(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    answers = iter([["93.184.215.14"], ["10.0.0.1"]])

    async def rebinding(host: str, port: int) -> list[str]:
        return next(answers)

    dialler = Dialler()
    monkeypatch.setattr(http_client, "NETWORK", dialler)
    monkeypatch.setattr(http_client, "RESOLVER", rebinding)
    answer = (await http_client.check(["http://rebind.example/"]))["http://rebind.example/"]
    assert dialler.dialled == []
    assert answer.error == "the address is not on the public internet"


async def test_the_vetted_address_is_dialled_with_the_real_name_for_tls(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    dialler = Dialler()
    monkeypatch.setattr(http_client, "NETWORK", dialler)
    answer = (await http_client.check(["https://county.example.gov/"]))[
        "https://county.example.gov/"
    ]
    assert (answer.status, answer.body) == (200, "ok")
    assert dialler.dialled == ["93.184.215.14"]
    assert dialler.names == ["county.example.gov"]


async def test_an_unexpected_failure_logs_the_host_and_not_the_address(
    public_world: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def handler(request: httpx2.Request) -> httpx2.Response:
        raise LookupError(str(request.url))

    monkeypatch.setattr(http_client, "TRANSPORT", httpx2.MockTransport(handler))
    with structlog.testing.capture_logs() as logs:
        await http_client.check(["https://asha:hunter2@ok.example.gov/records"])
    assert logs == [
        {
            "event": "link check failed unexpectedly",
            "host": "ok.example.gov",
            "error": "LookupError",
            "log_level": "error",
        }
    ]
