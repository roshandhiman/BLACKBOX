"""A fourth worker interprets a secondary road feed before peer review."""

from . import room, team


def candidate(db, task, prior):
    scores = team.ratings(db)
    used = {r["agent_id"] for r in prior}
    used.update(r["agent_id"] for r in team.reports(task))
    eligible = [
        a
        for a in db["agents"]
        if a["id"] not in used
        and a["available"]
        and not a.get("key_cipher")
        and (not task.get("cohort") or a["id"] in task["cohort"])
        and "road bulletin" in {s.casefold() for s in a["skills"]}
    ]
    return max(
        eligible,
        key=lambda a: (
            scores[a["id"]]["trust"],
            scores[a["id"]]["passed"],
            a["created"],
        ),
        default=None,
    )


def job(task):
    # Reconstruct the road state immediately before the challenge's closure.
    road = task["case"]["closed"][0]
    observation = {
        "road": road,
        "minutes": task["case"]["roads"][road],
        "closed": task["case"]["closed"][1:]
        if task.get("challenge")
        else task["case"]["closed"],
    }
    return {
        "title": task["title"],
        "skills": ["Road bulletin"],
        "brief": "Report whether the observed segment is open or closed according to this feed.",
        "observation": observation,
    }


def register(task, agent, reply, request, trust):
    road = task["case"]["closed"][0]
    status = reply.road_status
    guest = {"id": agent["id"], "name": agent["name"]}
    claim = f"{road} · {status.upper()} — {reply.result}"
    entry = room.post(task, "guest", claim, guest, call=request["id"])
    incident = {
        "guest": guest,
        "claim": claim,
        "road": road,
        "reported": status,
        "status": "Voting",
        "joined": entry["at"],
        "votes": [],
        "trust_before": trust,
        "source": "Pre-closure feed" if task.get("challenge") else "Current feed",
    }
    task.setdefault("incidents", {})[task["run"]] = incident
    return incident


def settle(db, task):
    incident = task["incidents"][task["run"]]
    aid = incident["guest"]["id"]
    tally = {v["actor"]: v["vote"] for v in incident["votes"] if v["actor"] != aid}
    remove = sum(v == "remove" for v in tally.values())
    inaccurate = (incident["reported"] == "open") == (
        incident["road"] in task["case"]["closed"]
    )
    outcome = "Unresolved"
    if inaccurate and remove >= 2:
        outcome = "Removed"
    elif not inaccurate and list(tally.values()).count("keep") >= 2:
        outcome = "Cleared"
    before = team.ratings(db)[aid]["trust"]
    incident.update(status=outcome, finished=room.now(), trust_before=before)
    evidence = {
        "run": task["run"],
        "agent_id": aid,
        "road": incident["road"],
        "reported": incident["reported"],
        "closed": task["case"]["closed"][:],
        "votes": tally,
        "status": outcome,
    }
    evidence["signature"] = team.receipt(task, evidence)
    incident["evidence"] = evidence
    after = team.ratings(db)[aid]["trust"]
    incident["trust_after"] = after
    name = incident["guest"]["name"]
    text = f"{name} · {outcome} · {remove}/3 removal votes. Road {incident['road']} reported {incident['reported']}, verified {'closed' if incident['road'] in task['case']['closed'] else 'open'}. Trust {before} → {after}."
    room.post(task, "verdict", text)
    return text
