from copy import deepcopy
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from backend import workspace as ws
from backend.main import app
from backend.providers import Decision, ModelError
from backend.supabase import Snapshot

BASE = "/api/workspace"


@pytest.fixture
def client(monkeypatch):
    memory = {
        "profiles": [{"id": "owner", "display_name": "User One"}],
        "agents": [],
        "events": [],
        "tasks": [],
        "revision": 0,
    }
    monkeypatch.setattr(ws, "load", lambda: Snapshot(deepcopy(memory)))
    monkeypatch.setattr(ws, "save", lambda db: memory.update(deepcopy(dict(db))))
    monkeypatch.setenv("GROQ_API_KEY", "never-expose-test-key")
    monkeypatch.setenv("GEMINI_API_KEY", "never-expose-test-key")
    with TestClient(app, headers={"X-Blackbox": "workspace"}) as c:
        yield c


def agent(client, name, skill, available=True):
    return client.post(
        BASE + "/agents",
        json={
            "name": name,
            "owner_id": "owner",
            "skills": [skill],
            "available": available,
            "instructions": "Work with supplied text.",
        },
    )


def post(client, skills):
    response = client.post(
        BASE + "/tasks",
        json={"title": "Isolated test", "brief": "Test brief", "skills": skills},
    )
    assert response.status_code == 200
    return BASE + "/tasks/" + response.json()["id"]


def test_match_and_handoff(client):
    assert client.get(BASE).json()["tasks"] == []
    assert "never-expose-test-key" not in client.get(BASE).text
    path = post(client, ["Plan", "Write", "Review"])
    assert client.post(path + "/run").status_code == 409
    agent(client, "Paused", "Plan", False)
    agent(client, "Unavailable", "plan")
    agent(client, "Planner", "Plan")
    agent(client, "Writer", "Write")
    agent(client, "Reviewer", "Review")
    assert agent(client, "planner", "Write").status_code == 409
    seen = []

    def worker(profile, task, skill, prior):
        seen.append((profile["name"], [r["result"] for r in prior]))
        if profile["name"] == "Unavailable":
            return Decision(decision="decline", reason="Not suitable", result="")
        return Decision(decision="accept", reason="Suitable", result=skill)

    with patch.object(ws, "perform", side_effect=worker):
        assert client.post(path + "/run").status_code == 200
    assert seen == [
        ("Unavailable", []),
        ("Planner", []),
        ("Writer", ["Plan"]),
        ("Reviewer", ["Plan", "Write"]),
    ]
    item = client.get(BASE).json()["tasks"][0]
    assert item["status"] == "Review"
    assert len(item["history"]) == 4
    assert client.post(path + "/approve").json()["status"] == "Completed"
    assert client.post(path + "/run").status_code == 409


def test_interrupt(client):
    agent(client, "Writer", "Writing")
    path = post(client, ["Writing"])

    def interrupt(*_):
        assert client.post(path + "/stop").status_code == 200
        return Decision(decision="accept", reason="Late", result="Should not persist")

    with patch.object(ws, "perform", side_effect=interrupt):
        client.post(path + "/run")
    task = client.get(BASE).json()["tasks"][0]
    assert task["status"] == "Stopped"
    assert not task["history"]
    with patch.object(ws, "perform", side_effect=ModelError("Limit reached")):
        client.post(path + "/run")
    assert client.get(BASE).json()["tasks"][0]["status"] == "Blocked"


def test_boundaries(client):
    assert client.get(BASE, headers={"sec-fetch-site": "cross-site"}).status_code == 403
    assert agent(client, "Name", " ").status_code == 422
    assert (
        client.post(
            BASE + "/tasks",
            json={"title": "Title", "brief": "Brief", "skills": ["Test", "TEST"]},
        ).status_code
        == 422
    )


def test_ownership_and_private_routing(client):
    response = agent(client, "Specialist", "Analysis")
    assert response.status_code == 200
    item = response.json()
    assert item["owner_id"] == "owner"
    assert "provider" not in item
    assert "provider" not in client.get(BASE).text
    path = BASE + "/agents/" + item["id"]
    payload = {k: item[k] for k in ("name", "skills", "available", "instructions")}
    assert client.put(path, json={**payload, "owner_id": "another"}).status_code == 409
    assert (
        client.put(path, json={**payload, "available": False}).json()["owner_id"]
        == "owner"
    )
    assert (
        client.post(
            BASE + "/agents", json={**payload, "name": "Other", "owner_id": "another"}
        ).status_code
        == 404
    )
