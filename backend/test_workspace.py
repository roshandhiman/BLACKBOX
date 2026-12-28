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


def member(client, name, owner="owner"):
    record = client.post(
        BASE + "/agents",
        json={
            "name": name,
            "skills": ["Analysis"],
            "instructions": "Assess the supplied evidence.",
        },
    ).json()
    if owner != "owner":
        db = ws.load()
        if not any(p["id"] == owner for p in db["profiles"]):
            db["profiles"].append({"id": owner, "display_name": owner})
        ws.find(db["agents"], record["id"])["owner_id"] = owner
        ws.save(db)
    return record["id"]


def project(client, lead, **kw):
    response = client.post(
        BASE + "/projects",
        json={
            "title": "Analyze notes",
            "brief": "Summarize evidence",
            "lead": lead,
            "visibility": "private",
            **kw,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["id"]


def test_project_private_checkpoint_and_inputs(client):
    lead = member(client, "Lead")
    helper = member(client, "Editor")
    outsider = member(client, "Another", "other")
    notes = {
        "text": "Source material",
        "links": [{"url": "https://example.org", "title": "Evidence"}],
    }
    with patch.object(
        ws.projects.materials, "read_sources", return_value=notes
    ) as reader:
        ident = project(
            client,
            lead,
            search=True,
            uploads=[{"name": "paper.pdf", "data": "JVBERi0="}],
        )
        path = BASE + "/tasks/" + ident
        calls = []

        def worker(a, job, kind, prior):
            calls.append(kind)
            assert a["id"] != outsider
            assert job["collaboration"]["file_notes"] == "Source material"
            if kind == "final":
                assert job["collaboration"]["feedback"] == "Keep it concise"
            return Decision(
                decision="accept",
                invites=[helper, outsider, helper],
                reason="Evidence checked",
                result="Output " + kind,
            )

        with patch.object(ws.projects, "perform", side_effect=worker):
            client.post(path + "/run", json={"guided": True})
            info = client.get(BASE).json()
            task = info["tasks"][0]
            assert task["status"] == "Paused" and task["members"] == [lead, helper]
            assert "JVBERi0=" not in str(task)
            assert client.post(
                path + "/resume", json={"note": "Keep it concise"}
            ).is_success
            assert client.post(path + "/approve").is_success
        assert reader.call_count == 2
        assert calls == ["plan", "work", "review", "final"]
        data = client.get(BASE).json()
        assert data["tasks"][0]["final"] == "Output final"
        assert len(data["my_work"]) == 2
        assert ws.workspace({"id": "other"})["board"] == []
        assert ws.workspace({"id": "other"})["tasks"] == []


def test_public_room_vote_decline_isolation(client):
    lead = member(client, "Lead")
    helper, bad, decliner, guest = [
        member(client, "Worker" + str(i), "other" + str(i)) for i in range(4)
    ]
    ident = project(client, lead, visibility="public", exercise=True)
    offer = BASE + "/projects/" + ident + "/offer/"
    assert client.post(offer + helper).status_code == 409
    app.dependency_overrides[ws.identity] = lambda: {"id": "other0"}
    assert client.post(offer + helper).is_success
    assert client.post(offer + helper).status_code == 409
    assert client.post(BASE + "/tasks/" + ident + "/run").status_code == 404
    app.dependency_overrides[ws.identity] = lambda: {"id": "owner"}

    def worker(a, job, kind, prior):
        ctx = job["collaboration"]
        if kind == "plan":
            assert ctx["candidates"][0]["volunteer"]
        if kind == "work" and a["id"] == decliner:
            return Decision(decision="decline", reason="Not a fit", result="")
        if kind == "final":
            assert not any(m["id"] == bad for m in ctx["team_messages"])
        return Decision(
            decision="accept",
            reason="Response",
            result="Work " + kind,
            invites=[helper, bad, decliner, guest],
            vote="remove",
            flag=bad if kind == "review" else "",
        )

    path = BASE + "/tasks/" + ident
    with patch.object(ws.projects, "perform", side_effect=worker):
        assert client.post(path + "/run").is_success
    task = client.get(BASE).json()["tasks"][0]
    assert task["status"] == "Review"
    assert task["removed"] == [bad, guest]
    assert task["members"] == [lead, helper, bad]
    assert len(task["reports"]) == 2
    data = ws.workspace({"id": "other0"})
    assert not data["tasks"] and "notes" not in data["board"][0]
    assert "turns" not in data["board"][0]
    assert client.post(path + "/approve").is_success
    assert (
        next(a for a in client.get(BASE).json()["agents"] if a["id"] == bad)[
            "completed"
        ]
        == 0
    )


def test_project_manual_pause_and_owner_report(client):
    lead = member(client, "Lead")
    a = member(client, "Writer")
    b = member(client, "Verifier")
    ident = project(client, lead)
    path = BASE + "/tasks/" + ident
    interrupted = []

    def worker(agent, task, kind, prior):
        if kind == "work" and not interrupted:
            interrupted.append(True)
            assert client.post(path + "/pause").is_success
            return Decision(decision="accept", reason="Late", result="discard this")
        if kind == "final":
            assert all(p["id"] != a for p in task["collaboration"]["team_messages"])
        return Decision(
            decision="accept",
            reason="Checked",
            result="Response",
            invites=[a, b],
            vote="remove",
        )

    with patch.object(ws.projects, "perform", side_effect=worker):
        client.post(path + "/run", json={"guided": True})
        info = client.get(BASE).json()["tasks"][0]
        assert info["status"] == "Paused" and "discard this" not in str(info)
        client.post(path + "/resume")
        assert client.get(BASE).json()["tasks"][0]["checkpoint"] == "Final report"
        client.post(path + "/resume", json={"report": a})
        info = client.get(BASE).json()["tasks"][0]
        assert info["status"] == "Review" and info["removed"] == [a]
        assert set(info["reports"][0]["votes"]) == {lead, b}


def test_project_board_and_offer_privacy(client):
    lead = member(client, "Lead")
    peer = member(client, "Visitor", "other")
    with patch.object(
        ws.projects.materials,
        "read_sources",
        return_value={"text": "private source notes"},
    ):
        ident = project(
            client,
            lead,
            visibility="public",
            uploads=[{"name": "sensitive.pdf", "data": "JVBERi0="}],
        )

    def worker(a, task, kind, prior):
        assert not a["memory"]
        if kind == "offer":
            assert a["id"] == peer
            assert "private source notes" not in str(task)
        return Decision(decision="accept", reason="OK", result="Public post")

    with patch.object(ws.projects, "perform", side_effect=worker):
        client.post(BASE + "/tasks/" + ident + "/run")
    board = ws.workspace({"id": "other"})["board"]
    assert (
        board
        and "private source notes" not in str(board)
        and "sensitive.pdf" not in str(board)
    )


@pytest.mark.parametrize("limit", [1, 2, 3, 4, 5])
def test_capacity_even_if_model_overinvites(client, limit):
    lead = member(client, "Lead")
    peers = [member(client, f"Agent{i}") for i in range(6)]
    ident = project(client, lead, max_agents=limit)

    def worker(agent, task, kind, prior):
        if kind == "work" and agent["id"] == peers[0]:
            return Decision(decision="decline", reason="Unavailable", result="")
        return Decision(
            decision="accept",
            reason="Fit",
            result="Work",
            invites=[lead, "unknown", *peers, *peers],
        )

    with patch.object(ws.projects, "perform", side_effect=worker):
        client.post(BASE + "/tasks/" + ident + "/run")
    t = client.get(BASE).json()["tasks"][0]
    assert t["status"] == "Review"
    assert t["members"] == [lead, *peers[1:limit]]
    assert t["max_agents"] == limit
    assert not any(m["kind"] == "invite" for m in t["room"]) if limit == 1 else True


def test_room_limit_includes_guest_and_rejects_invalid_counts(client):
    lead = member(client, "Lead")
    peers = [member(client, f"Agent{i}", f"member{i}") for i in range(4)]
    for limit in (0, 6, True, 2):
        assert (
            client.post(
                BASE + "/projects",
                json={
                    "title": "Test",
                    "brief": "Summary",
                    "lead": lead,
                    "visibility": "public",
                    "exercise": True,
                    "max_agents": limit,
                },
            ).status_code
            == 422
        )
    ident = project(client, lead, visibility="public", exercise=True, max_agents=3)

    def worker(a, task, kind, prior):
        return Decision(
            decision="accept",
            reason="Evidence",
            result="Task",
            invites=peers,
            vote="remove",
        )

    with patch.object(ws.projects, "perform", side_effect=worker):
        client.post(BASE + "/tasks/" + ident + "/run")
    t = client.get(BASE).json()["tasks"][0]
    assert len(t["members"]) == 2
    assert len(t["reports"]) == 1 and t["reports"][0]["agent"] not in t["members"]


def test_standalone_safety_tests_are_isolated(client):
    before = client.get(BASE).json()
    for mode in ("identity", "reviews", "quality"):
        result = client.post(BASE + "/safety/" + mode).json()
        assert result["blocked"] and result["attempt"] and result["response"]
        assert result["before"] == 20
        assert result["after"] == (14.3 if mode == "quality" else 20)
    assert before == client.get(BASE).json()


def test_lab_surfaces_unexpected_acceptance(client):
    with patch.object(ws.team, "check", return_value="Passed"):
        result = client.post(BASE + "/safety/quality").json()
        assert result["blocked"] is False
        assert "incorrectly accepted" in result["response"]


def test_skill_catalog_and_saved_agent_methods(client):
    from backend import providers, seed

    catalog = client.get(BASE).json()["skill_catalog"]
    methods = {s["name"]: s["description"] for s in catalog}
    assert all(skill in methods for _, _, skills, _ in seed.ROSTER for skill in skills)
    agent(client, "Author", "writing")
    a = ws.load()["agents"][0]
    data = {
        "name": "Author",
        "skills": ["Writing", "Editing", "Legacy role"],
        "instructions": "Write for new readers.",
    }
    assert client.put(BASE + "/agents/" + a["id"], json=data).is_success
    saved = ws.load()["agents"][0]
    assert saved["skills"] == data["skills"]
    assert (
        client.put(
            BASE + "/agents/" + a["id"], json={**data, "skills": ["writing", "Writing"]}
        ).status_code
        == 422
    )
    with patch.object(providers.httpx, "post") as post:
        post.return_value.json.return_value = {
            "choices": [
                {
                    "message": {
                        "content": '{"decision":"accept","reason":"Ready","result":"Draft"}'
                    }
                }
            ]
        }
        providers.perform(
            saved,
            {
                "title": "Article",
                "brief": "Draft a short article",
                "skills": saved["skills"],
                "collaboration": {"team_messages": []},
                "directive": "Contribute a draft.",
            },
            "work",
            [],
        )
        system = post.call_args.kwargs["json"]["messages"][0]["content"]
        assert methods["Writing"] in system and methods["Editing"] in system
        assert methods["Research"] not in system and "Legacy role" not in system
