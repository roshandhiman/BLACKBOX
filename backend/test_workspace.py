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
    from cryptography.fernet import Fernet

    monkeypatch.setenv("AGENT_MASTER_KEY", Fernet.generate_key().decode())
    monkeypatch.setitem(app.dependency_overrides, ws.identity, lambda: {"id": "owner"})
    with TestClient(app, headers={"X-Blackbox": "workspace"}) as c:
        yield c


def agent(client, name, skill, available=True):
    return client.post(
        BASE + "/agents",
        json={
            "name": name,
            "owner_id": "owner",
            "provider": "Gemini",
            "api_key": "private-test-credential",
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


def test_no_user():
    with TestClient(app, headers={"X-Blackbox": "workspace"}) as c:
        assert c.get(BASE).status_code == 401


def test_keys_and_isolation(client, monkeypatch):
    from .accounts import unlock

    response = agent(client, "One", "Plan")
    assert response.status_code == 200
    db = ws.read()
    record = db["agents"][0]
    assert "private-test-credential" not in str(db)
    assert unlock(record) == "private-test-credential"
    assert "cipher" not in client.get(BASE).text
    path = post(client, ["Plan"])
    monkeypatch.setitem(
        app.dependency_overrides, ws.identity, lambda: {"id": "stranger"}
    )
    assert client.post(path + "/run").status_code == 404
    assert (
        client.put(
            BASE + "/agents/" + record["id"],
            json={
                "name": "Stolen",
                "skills": ["Plan"],
                "instructions": "Test instructions",
            },
        ).status_code
        == 404
    )


def test_memory_after_approval(client):
    agent(client, "One", "Plan")
    path = post(client, ["Plan"])
    with patch.object(
        ws,
        "perform",
        return_value=Decision(decision="accept", reason="Ready", result="Use Tuesdays"),
    ) as call:
        client.post(path + "/run")
        assert not client.get(BASE).json()["agents"][0]["memory"]
        client.post(path + "/approve")
        client.post(post(client, ["Plan"]) + "/run")
        assert call.call_args.args[0]["memory"][0]["result"] == "Use Tuesdays"


def team_setup(client):
    for name, skill in [
        ("Surveyor", "Mapping"),
        ("Route", "Logistics"),
        ("Auditor", "Review"),
    ]:
        assert agent(client, name, skill).is_success
    task = client.post(BASE + "/delivery?discussion=false").json()
    return BASE + "/tasks/" + task["id"]


def solve(agent, task, skill, prior):
    if skill == "Road bulletin":
        return Decision(
            decision="accept", reason="Feed", result="Open", road_status="open"
        )
    case = task["case"]
    roads = case["roads"]
    opened = set(roads) - set(case["closed"])
    minutes, path = min(
        (roads[p[:2]] + roads[p[1:]], p)
        for p in ["ABD", "ACD", "AED"]
        if p[:2] in opened and p[1:] in opened
    )
    return Decision(
        decision="accept",
        reason="Checked the supplied map",
        result=path,
        path=path if skill != "Survey" else "",
        minutes=minutes,
        open_roads=sorted(opened),
        partner=task["options"][0]["id"] if task["options"] else "",
        handoff="Verify the route.",
    )


def test_network_discovery_replan_and_single_credit(client):
    path = team_setup(client)
    with patch.object(ws, "perform", side_effect=solve) as runner:
        assert client.post(path + "/run").is_success
        assert runner.call_count == 3
        data = client.get(BASE).json()
        assert all(a["trust"] == 20 for a in data["agents"])
        rows = data["tasks"][0]["history"]
        assert len({r["agent_id"] for r in rows}) == 3
        assert all(r["valid"] for r in rows)
        assert rows[0]["partner"] == rows[1]["agent_id"]
        assert client.post(path + "/interrupt").is_success
        assert client.post(path + "/approve").status_code == 409
        assert client.post(path + "/run").is_success
        assert client.post(path + "/approve").is_success
        assert client.post(path + "/approve").status_code == 409
        data = client.get(BASE).json()
        assert all(a["trust"] > 20 and a["completed"] == 1 for a in data["agents"])
        rows = data["tasks"][0]["history"]
        assert len(rows) == 6 and rows[-1]["path"] != rows[2]["path"]
        assert all(r["valid"] for r in rows)


def test_wrong_work_and_tamper(client):
    path = team_setup(client)

    def wrong(*args):
        return solve(*args).model_copy(update={"minutes": -20})

    with patch.object(ws, "perform", side_effect=wrong):
        for _ in range(2):
            client.post(path + "/run")
    data = client.get(BASE).json()
    assert data["tasks"][0]["status"] == "Blocked"
    route = next(a for a in data["agents"] if a["name"] == "Route")
    assert route["trust"] < 20 and route["failed"] == 1
    with patch.object(ws, "perform", side_effect=solve):
        client.post(path + "/run")
    db = ws.read()
    db["tasks"][0]["history"][-1]["agent_id"] = "impostor"
    ws.save(db)
    assert client.post(path + "/approve").status_code == 409


def test_personal_keys_are_excluded_from_network(client):
    team_setup(client)
    db = ws.read()
    assert not ws.team.pool(db, {"owner_id": "somebody"}, 0)
    for a in db["agents"]:
        a["key_cipher"] = None
    assert ws.team.pool(db, {"owner_id": "somebody"}, 0)


def test_default_key_and_pause_checkpoint(client):
    for skill in ("Draft", "Proof"):
        result = client.post(
            BASE + "/agents",
            json={
                "name": skill,
                "instructions": "Work on supplied data",
                "skills": [skill],
            },
        )
        assert result.is_success
    assert all(
        a["provider"] == "Gemini" and not a["key_cipher"] for a in ws.read()["agents"]
    )
    path = post(client, ["Draft", "Proof"])
    calls = []

    def worker(agent, task, skill, prior):
        calls.append(skill)
        if len(calls) == 2:
            assert client.post(path + "/pause").is_success
        return Decision(decision="accept", reason="Ready", result="Output")

    with patch.object(ws, "perform", side_effect=worker):
        client.post(path + "/run")
        task = client.get(BASE).json()["tasks"][0]
        assert task["status"] == "Paused" and len(task["history"]) == 1
        assert client.post(path + "/resume").is_success
        task = client.get(BASE).json()["tasks"][0]
        assert calls == ["Draft", "Proof", "Proof"]
        assert task["status"] == "Review" and len(task["sessions"]) == 2
        assert all(s["seconds"] >= 0 for s in task["sessions"])
        assert any(m["name"] == "Draft" and m["to"] == "Proof" for m in task["room"])


@pytest.mark.parametrize(
    ("votes", "outcome", "challenge"),
    [
        (("remove", "keep", "remove"), "Removed", True),
        (("keep", "keep", "remove"), "Unresolved", True),
        (("keep", "keep", "remove"), "Cleared", False),
        (("remove", "remove", "remove"), "Unresolved", False),
    ],
)
def test_discussion_and_isolated_exercises(client, votes, outcome, challenge):
    team_setup(client)
    assert client.post(
        BASE + "/agents",
        json={
            "name": "Beacon",
            "skills": ["Road bulletin"],
            "instructions": "Relay observations.",
        },
    ).is_success
    task = client.post(BASE + "/delivery").json()
    path = BASE + "/tasks/" + task["id"]

    def worker(agent, task, skill, prior):
        if skill == "Road bulletin":
            feed = task["observation"]
            status = "closed" if feed["road"] in feed["closed"] else "open"
            return Decision(
                decision="accept", reason="Feed", result=status, road_status=status
            )
        if skill != "Vote":
            return solve(agent, task, skill, prior)
        return Decision(
            decision="accept",
            reason="Checked map",
            result="My evidence",
            vote=votes[len(task["discussion"]["votes"])],
        )

    with patch.object(ws, "perform", side_effect=worker):
        assert client.post(path + "/run", json={"challenge": challenge}).is_success
    data = client.get(BASE).json()
    task = data["tasks"][0]
    incident = task["incidents"][task["run"]]
    assert incident["status"] == outcome
    reporter = next(a for a in data["agents"] if a["name"] == "Beacon")
    assert reporter["id"] == incident["guest"]["id"]
    assert reporter["failed"] == int(outcome == "Removed")
    assert (reporter["trust"] < 20) == (outcome == "Removed")
    assert len(data["network"]) == int(outcome == "Removed")
    if data["network"]:
        assert "room" not in data["network"][0]
        db = ws.load()
        original = db["tasks"][0]
        assert ws.bulletins.candidate(db, original, []) is None
        changed = deepcopy(original)
        changed["incidents"][changed["run"]]["evidence"]["road"] = "ZZ"
        assert not list(ws.team.reports(changed))
        assert client.post(path + "/reopen").is_success
        with patch.object(ws, "perform", side_effect=worker) as retry:
            assert client.post(path + "/run").is_success
            assert all(c.args[0]["id"] != reporter["id"] for c in retry.call_args_list)
        assert client.get(BASE).json()["agents"] == data["agents"]
    assert len({v["actor"] for v in incident["votes"]}) == 3
    for mode in ("identity", "quality", "reviews"):
        assert client.post(path + "/exercise/" + mode).json()["blocked"]
    assert client.get(BASE).json()["agents"] == data["agents"]


def test_guided_team(client):
    team_setup(client)
    assert client.post(
        BASE + "/agents",
        json={
            "name": "Beacon",
            "skills": ["Road bulletin"],
            "instructions": "Relay observations.",
        },
    ).is_success
    task = client.post(BASE + "/delivery").json()
    path = BASE + "/tasks/" + task["id"]
    with patch.object(ws, "perform", side_effect=solve) as worker:
        assert client.post(path + "/run", json={"guided": True}).is_success
        for stage in ("Dispatch", "Audit", "Guest review"):
            current = client.get(BASE).json()["tasks"][0]
            assert current["status"] == "Paused" and current["checkpoint"] == stage
            assert client.post(
                path + "/resume", json={"note": "Compare travel times"}
            ).is_success
        final = client.get(BASE).json()["tasks"][0]
        assert final["status"] == "Review"
        assert worker.call_args_list[1].args[1]["guidance"] == "Compare travel times"
        assert final["fallback"]["path"] != final["history"][1]["path"]
        assert len(final["sessions"]) == 4
        assert worker.call_count == 8
