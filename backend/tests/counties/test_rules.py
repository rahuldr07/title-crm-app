import pytest

from titlecrm.modules.counties.rules import LinkHealth, Reply, asks_for_login, classify, host_of

URL = "https://records.example.gov/search"


def reply(
    status: int | None = 200,
    *,
    final: str = URL,
    elapsed: int = 300,
    body: str = "<html>Search</html>",
    error: str | None = None,
) -> Reply:
    return Reply(URL, final, status, elapsed, body, error)


@pytest.mark.parametrize(
    ("given", "health"),
    [
        (reply(), LinkHealth.OK),
        (reply(404), LinkHealth.BROKEN),
        (reply(500), LinkHealth.BROKEN),
        (reply(503), LinkHealth.BROKEN),
        (reply(None, error="ConnectError: name not resolved"), LinkHealth.BROKEN),
        (reply(401), LinkHealth.LOGIN_REQUIRED),
        (reply(403), LinkHealth.LOGIN_REQUIRED),
        (reply(final="https://other.example.com/search"), LinkHealth.MOVED),
        (reply(final="https://records.example.gov/new-path"), LinkHealth.OK),
        (reply(final="https://www.records.example.gov/search"), LinkHealth.OK),
        (reply(body='<form><input type="password"></form>'), LinkHealth.LOGIN_REQUIRED),
        (reply(elapsed=5001), LinkHealth.SLOW),
        (reply(elapsed=5000), LinkHealth.OK),
        (reply(404, final="https://other.example.com"), LinkHealth.BROKEN),
        (reply(body="Please Sign In", elapsed=9000), LinkHealth.LOGIN_REQUIRED),
    ],
)
def test_a_reply_is_classified(given: Reply, health: LinkHealth) -> None:
    assert classify(given).health is health


def test_the_slow_threshold_can_be_changed() -> None:
    assert classify(reply(elapsed=800), slow_ms=500).health is LinkHealth.SLOW
    assert classify(reply(elapsed=800), slow_ms=1000).health is LinkHealth.OK


def test_a_good_reply_has_no_detail_and_a_bad_one_says_why() -> None:
    assert classify(reply()).detail is None
    assert "404" in (classify(reply(404)).detail or "")
    assert "other.example.com" in (
        classify(reply(final="https://other.example.com/x")).detail or ""
    )


def test_hosts_ignore_scheme_case_and_www() -> None:
    assert host_of("WWW.Example.com/path") == "example.com"
    assert host_of("https://a.example.com/x") == "a.example.com"


def test_login_markers_are_read_case_blind() -> None:
    assert asks_for_login('<INPUT TYPE="PASSWORD">')
    assert not asks_for_login("<p>Search records by name</p>")
