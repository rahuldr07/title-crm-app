from fastapi.testclient import TestClient

from titlecrm.main import app


def test_live_answers_while_the_process_runs() -> None:
    response = TestClient(app).get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_every_response_gets_a_fresh_request_id_from_the_server() -> None:
    http = TestClient(app)
    first = http.get("/health/live", headers={"x-request-id": "req_chosen_by_client"})
    second = http.get("/health/live")
    assert first.headers["x-request-id"].startswith("req_0")
    assert first.headers["x-request-id"] != second.headers["x-request-id"]
