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


def test_runtime(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("POSTGRES_PASSWORD", "test")
    monkeypatch.setenv("OPENAI_API_KEY", "private-test-value")
    monkeypatch.setenv("AI_MODEL", "")
    with TestClient(app) as client, patch("backend.main.psycopg.connect") as connect:
        assert client.get("/api/runtime").json() == {
            "database": True,
            "model_configured": False,
        }
        monkeypatch.setenv("AI_MODEL", "test-model")
        connect.side_effect = psycopg.OperationalError()
        assert client.get("/api/runtime").json() == {
            "database": False,
            "model_configured": True,
        }
