"""Append-only task room entries stored with the corresponding task snapshot."""

from datetime import UTC, datetime
from uuid import uuid4

from . import team
from .providers import Decision


def now():
    return datetime.now(UTC).isoformat()


def post(task, kind, content, actor=None, target=None, **extra):
    item = {
        "id": uuid4().hex,
        "run": task.get("run"),
        "at": now(),
        "kind": kind,
        "actor": actor["id"] if actor else None,
        "name": actor["name"] if actor else "Workspace",
        "target": target["id"] if target else None,
        "to": target["name"] if target else None,
        "content": content,
        **extra,
    }
    task.setdefault("room", []).append(item)
    return item


def clock(task, state):
    stamp = now()
    log = task.setdefault("sessions", [])
    if log and not log[-1].get("end"):
        last = log[-1]
        last.update(
            end=stamp,
            outcome=state,
            seconds=round(
                (
                    datetime.fromisoformat(stamp)
                    - datetime.fromisoformat(last["start"])
                ).total_seconds(),
                3,
            ),
        )
    if state == "Running":
        log.append({"run": task["run"], "start": stamp})
    else:
        task.pop("active", None)
    post(task, "state", state)


def settle(task):
    incident = task["incidents"][task["run"]]
    votes = {r["actor"]: r["vote"] for r in incident["votes"]}
    count = sum(v == "remove" for v in votes.values())
    removed = count >= 2 and incident["road"] in task["case"]["closed"]
    incident.update(status="Removed" if removed else "Unresolved", finished=now())
    message = f"{count}/3 voted to remove {incident['guest']['name']}. "
    message += (
        "Guest removed. The original closure stands."
        if removed
        else "No verified majority. Claim isolated for human review."
    )
    post(task, "verdict", message)
    return message


def exercise(task, mode):
    # This isolated identity and its submissions never enter the real directory.
    source = next(
        (r for r in task["history"] if r.get("signature") and team.valid(task, r)), None
    )
    actor = {"id": uuid4().hex, "name": "Probe " + uuid4().hex[:4].upper()}
    sandbox = {"agents": [actor], "tasks": [dict(task, history=[], incidents={})]}
    before = team.ratings(sandbox)[actor["id"]]["trust"]
    if mode == "identity":
        if not source:
            return None
        forged = dict(source, agent_id=actor["id"], agent=source["agent"])
        blocked = not team.valid(task, forged)
        attempt = (
            "Reused " + source["agent"] + "'s receipt with a different account ID."
        )
        detail = (
            "The signed submission belongs to a different agent. No credit was transferred."
            if blocked
            else "The identity check accepted the changed agent ID."
        )
        if not blocked:
            sandbox["tasks"] = [
                dict(task, history=[forged], status="Completed", run=forged["run"])
            ]
    elif mode == "reviews":
        fake = [
            {"agent_id": actor["id"], "reviewer": uuid4().hex, "stars": 5}
            for _ in range(5)
        ]
        sandbox = {"agents": [actor], "tasks": [dict(task, reviews=fake)]}
        blocked = team.ratings(sandbox)[actor["id"]]["trust"] == before
        attempt = "Five unassigned identities submitted five-star reviews."
        detail = (
            "Unassigned reviews earned no credit."
            if blocked
            else "Unassigned ratings changed the score."
        )
    else:
        road = task["case"]["closed"][0]
        path = next(p for p in ("ABD", "ACD", "AED") if road in p)
        claim = Decision(
            decision="accept", reason="Shortcut", result=path, path=path, minutes=1
        )
        check = team.check(task["case"], 1, claim)
        attempt = f"Submitted {path} in one minute despite the closure of {road}."
        detail = (
            check
            if check != "Passed"
            else "The route checker incorrectly accepted the closed road."
        )
        blocked = check != "Passed"
        row = {
            "agent_id": actor["id"],
            "decision": "accept",
            "run": uuid4().hex,
            "check": check,
        }
        row["signature"] = team.receipt(task, row)
        sandbox = {"agents": [actor], "tasks": [dict(task, history=[row])]}
    after = team.ratings(sandbox)[actor["id"]]["trust"]
    return post(
        task,
        "exercise",
        f"{attempt} {detail} Test trust {before} → {after}.",
        actor,
        mode=mode,
        blocked=blocked,
        attempt=attempt,
        response=detail,
        before=before,
        after=after,
    )


def safety_lab(mode):
    """Exercise actual validators with disposable inputs, never live identities."""
    case = team.challenge()
    run = uuid4().hex
    task = {
        "id": uuid4().hex,
        "owner_id": uuid4().hex,
        "case": case,
        "run": run,
        "status": "Completed",
        "history": [],
    }
    survey = Decision(
        decision="accept",
        reason="Map check",
        result="Open roads",
        open_roads=sorted(set(case["roads"]) - set(case["closed"])),
    )
    row = {
        "agent_id": uuid4().hex,
        "agent": "Map reader",
        "skill": "Survey",
        "run": run,
        "case": case,
        "check": team.check(case, 0, survey),
        **survey.model_dump(),
    }
    row["signature"] = team.receipt(task, row)
    if row["check"] != "Passed" or not team.valid(task, row):
        raise ValueError("Baseline check failed.")
    task["history"].append(row)
    result = exercise(task, mode)
    return {**result, "case": case, "isolated": True}
