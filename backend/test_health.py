from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.main import app


def test_health():
    with TestClient(app) as client, patch("backend.main.load") as connect:
        assert client.get("/api/health").json() == {"status": "ok"}
        connect.side_effect = HTTPException(503, "private details")
        response = client.get("/api/health")
        assert response.status_code == 503
        assert "private details" not in response.text


def test_runtime(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("GROQ_API_KEY", "")
    with TestClient(app) as client, patch("backend.main.load") as connect:
        assert client.get("/api/runtime").json() == {
            "database": True,
            "model_configured": False,
        }
        monkeypatch.setenv("GROQ_API_KEY", "private-test-value")
        connect.side_effect = HTTPException(503, "private details")
        assert client.get("/api/runtime").json() == {
            "database": False,
            "model_configured": True,
        }
