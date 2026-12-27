from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient

from backend.main import app


def test_health(monkeypatch):
    monkeypatch.setenv("POSTGRES_PASSWORD", "test")
    with TestClient(app) as client, patch("backend.main.psycopg.connect") as connect:
        assert client.get("/api/health").json() == {"status": "ok"}
        connect.side_effect = psycopg.OperationalError("private details")
        response = client.get("/api/health")
        assert response.status_code == 503
        assert "private details" not in response.text
