from fastapi.testclient import TestClient

from titlecrm.main import app


def test_live_answers_while_the_process_runs() -> None:
    response = TestClient(app).get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
