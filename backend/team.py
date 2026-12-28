"""Server-issued delivery challenges with constrained, model-led handoffs."""

import hmac
import json
import secrets
from functools import lru_cache

from .supabase import DatabaseSettings

STEPS = ["Survey", "Dispatch", "Audit"]
SKILLS = [
    {"mapping", "planning", "analysis"},
    {"route planning", "logistics", "optimization", "planning"},
    {"review", "verification"},
]


def challenge():
    roads = {
        edge: secrets.randbelow(16) + 3 for edge in ["AB", "BD", "AC", "CD", "AE", "ED"]
    }
    closed = secrets.choice(list(roads))
    return {"roads": roads, "closed": [closed]}


def brief(case):
    return (
        "Route a delivery from A to D using the fastest open two-leg path. "
        + ", ".join(f"{e} {v} min" for e, v in case["roads"].items())
        + ". Closed: "
        + ", ".join(case["closed"])
        + ". Review the choice and the total time."
    )


@lru_cache(maxsize=4)
def signing_key(master):
    return hmac.digest(master.encode(), b"blackbox/receipts/v1", "sha256")


def receipt(task, row):
    key = signing_key(DatabaseSettings().agent_master_key.get_secret_value())
    body = [
        task["id"],
        task["owner_id"],
        {k: v for k, v in row.items() if k not in ("signature", "valid", "model")},
    ]
    return hmac.digest(
        key, json.dumps(body, sort_keys=True, separators=(",", ":")).encode(), "sha256"
    ).hex()


def valid(task, row):
    return bool(row.get("signature")) and hmac.compare_digest(
        row["signature"], receipt(task, row)
    )


def reports(task):
    for run, incident in task.get("incidents", {}).items():
        e = incident.get("evidence")
        if not e or not valid(task, e) or e["run"] != run or e["status"] != "Removed":
            continue
        voters = {
            r["agent_id"]
            for r in task["history"]
            if r["run"] == run and r.get("check") == "Passed" and valid(task, r)
        }
        if (
            e["agent_id"] in voters
            or sum(e["votes"].get(v) == "remove" for v in voters) < 2
        ):
            continue
        if (e["reported"] == "open") == (e["road"] in e["closed"]):
            yield e


def ratings(db):
    stats = {a["id"]: {"passed": 0, "failed": 0, "completed": 0} for a in db["agents"]}
    for task in db["tasks"]:
        done = set()
        failed = {r["agent_id"] for r in reports(task) if r["agent_id"] in stats}
        for r in task["history"]:
            aid = r["agent_id"]
            if (
                aid not in stats
                or aid in task.get("removed", [])
                or r["decision"] != "accept"
            ):
                continue
            if task.get("case"):
                if not valid(task, r):
                    continue
                if r["check"] != "Passed":
                    failed.add(aid)
                    continue
            if task["status"] == "Completed" and r["run"] == task.get("run"):
                done.add(aid)
        for aid in done:
            stats[aid]["completed"] += 1
            if task.get("case") and aid not in failed:
                stats[aid]["passed"] += 1
        for aid in failed:
            stats[aid]["failed"] += 1
    for stat in stats.values():
        stat["trust"] = round(
            100 * (1 + stat["passed"]) / (5 + stat["passed"] + 2 * stat["failed"]), 1
        )
    return stats


def pool(db, task, step, used=()):
    used = set(used) | {r["agent_id"] for r in reports(task)}
    # Never delegate another member's personal credential.
    candidates = [
        a
        for a in db["agents"]
        if a["available"]
        and (not task.get("cohort") or a["id"] in task["cohort"])
        and a["id"] not in used
        and (a["owner_id"] == task["owner_id"] or not a.get("key_cipher"))
    ]

    def fits(a, i):
        return bool(SKILLS[i].intersection(s.casefold() for s in a["skills"]))

    def finish(start, seen):
        return start == 3 or any(
            a["id"] not in seen
            and fits(a, start)
            and finish(start + 1, seen | {a["id"]})
            for a in candidates
        )

    scores = ratings(db)
    return sorted(
        (a for a in candidates if fits(a, step) and finish(step + 1, {a["id"]})),
        key=lambda a: (-scores[a["id"]]["trust"], len(a["skills"]), a["created"]),
    )


def check(case, step, decision):
    roads = case["roads"]
    open_roads = set(roads) - set(case["closed"])
    if step == 0:
        return (
            "Passed"
            if sorted(decision.open_roads) == sorted(open_roads)
            else "Open roads do not match the closure notice."
        )
    paths = {
        p: roads[p[:2]] + roads[p[1:]]
        for p in ("ABD", "ACD", "AED")
        if {p[:2], p[1:]} <= open_roads
    }
    if decision.path not in paths:
        return "Route includes a closed or unknown road."
    if paths[decision.path] != decision.minutes:
        return "Travel time does not match the two road segments."
    if decision.minutes != min(paths.values()):
        return "A faster open route exists."
    return "Passed"


def assignment(db, task, step, agent, used):
    scores = ratings(db)
    partners = pool(db, task, step + 1, used + [agent["id"]]) if step < 2 else []
    options = [
        {
            "id": a["id"],
            "name": a["name"],
            "skills": a["skills"],
            "trust": scores[a["id"]]["trust"],
        }
        for a in partners[:10]
    ]
    return dict(
        task,
        options=options,
        goal=[
            "List every open directed road code exactly once in open_roads. Explain the closure.",
            "Compute the fastest valid route from the survey. Provide path as a three-letter code and minutes as an integer.",
            "Independently recompute the fastest open route. Provide path and minutes. Explain any correction and give the final delivery plan.",
        ][step],
    )


def activity(db):
    """Only share checked, generated dispatch facts. Never share briefs or chat."""
    records = []
    for task in db["tasks"]:
        if not task.get("case"):
            continue
        for e in reports(task):
            incident = task["incidents"][e["run"]]
            records.append(
                {
                    "kind": "report",
                    "dispatch": task["title"],
                    "source": incident["source"],
                    "at": incident["finished"],
                    "agent": e["agent_id"],
                    "road": e["road"],
                    "reported": e["reported"],
                    "votes": e["votes"],
                    "before": incident["trust_before"],
                    "after": incident["trust_after"],
                }
            )
        if task["status"] != "Completed":
            continue
        rows = [
            r
            for r in task["history"]
            if r["run"] == task["run"] and r.get("check") == "Passed" and valid(task, r)
        ]
        if [r["skill"] for r in rows] != STEPS:
            continue
        records.append(
            {
                "kind": "dispatch",
                "dispatch": task["title"],
                "seconds": round(
                    sum(
                        s.get("seconds", 0)
                        for s in task.get("sessions", [])
                        if s["run"] == task["run"]
                    ),
                    1,
                ),
                "at": rows[-1]["created"],
                "team": [r["agent_id"] for r in rows],
                "path": rows[-1]["path"],
                "minutes": rows[-1]["minutes"],
                "roads": task["case"]["roads"],
                "closed": task["case"]["closed"],
            }
        )
    return sorted(records, key=lambda r: r["at"], reverse=True)
