"""Authenticated network, with owner-scoped tasks and agent memory."""

from datetime import UTC, datetime
from os import getenv
from threading import RLock
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
)

from . import bulletins, projects, room, team
from .accounts import identity, join, seal
from .providers import MODELS, ModelError, perform, providers
from .skills import CATALOG
from .supabase import load

lock = RLock()
running = set()


def local_request(request: Request):
    if request.headers.get("x-blackbox") != "workspace":
        raise HTTPException(403, "Open the local workspace to continue.")
    if request.headers.get("sec-fetch-site") not in (None, "same-origin"):
        raise HTTPException(403, "Only same-origin requests allowed.")


router = APIRouter(prefix="/api/workspace", dependencies=[Depends(local_request)])
Skill = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)
]


class Profile(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    skills: list[Skill] = Field(min_length=1, max_length=6)

    @field_validator("skills")
    @classmethod
    def distinct(cls, skills):
        if len({s.casefold() for s in skills}) != len(skills):
            raise ValueError("Use each skill only once.")
        return skills


class Agent(Profile):
    name: str = Field(min_length=2, max_length=48)
    instructions: str = Field(min_length=5, max_length=1600)
    owner_id: str | None = None
    provider: Literal["Gemini", "Grok"] | None = None
    api_key: SecretStr | None = None
    use_default: bool = False
    available: bool = True


class Task(Profile):
    title: str = Field(min_length=3, max_length=100)
    brief: str = Field(min_length=5, max_length=4000)
    skills: list[Skill] = Field(min_length=1, max_length=3)


def now():
    return datetime.now(UTC).isoformat()


def event(db, message, task=None):
    db["events"].insert(
        0, {"id": uuid4().hex, "message": message, "created": now(), "task": task}
    )


def save(db):
    db.persist()


def read():
    db = load()
    # A different Vercel instance may still be executing the task.
    if getenv("VERCEL"):
        return db
    for task in db["tasks"]:
        if task["status"] == "Running" and task["run"] not in running:
            task.update(
                status="Stopped",
                error="Server restarted. Run again to resume from the beginning.",
            )
            room.clock(task, "Stopped")
            event(db, "Run interrupted: " + task["title"], task["id"])
            save(db)
    return db


def find(items, ident):
    for item in items:
        if item["id"] == ident:
            return item
    raise HTTPException(404, "Item no longer exists.")


def eligible(db, skill, owner):
    return [
        a
        for a in db["agents"]
        if a["owner_id"] == owner
        and a["available"]
        and skill.casefold() in [s.casefold() for s in a["skills"]]
    ]


def memories(db, agent):
    notes = []
    for task in db["tasks"]:
        if task.get("owner_id") != agent["owner_id"] or task["status"] != "Completed":
            continue
        for row in task["history"]:
            if (
                row["run"] == task["run"]
                and row["agent_id"] == agent["id"]
                and row["decision"] == "accept"
                and row["agent_id"] not in task.get("removed", [])
                and (
                    not task.get("case")
                    or (row.get("check") == "Passed" and team.valid(task, row))
                )
            ):
                notes.append(
                    {
                        "task": task["title"],
                        "skill": row["skill"],
                        "result": row["result"][:1400],
                        "created": row["created"],
                    }
                )
    return sorted(notes, key=lambda n: n["created"], reverse=True)[:6]


def public_agent(a):
    return {
        k: a[k]
        for k in (
            "id",
            "name",
            "owner_id",
            "skills",
            "instructions",
            "available",
            "created",
        )
    }


@router.get("")
def workspace(user: Annotated[dict, Depends(identity)]):
    uid = user["id"]
    with lock:
        db = read()
        if not any(p["id"] == uid for p in db["profiles"]):
            join(user)
            db = read()
        tasks = [t for t in db["tasks"] if t.get("owner_id") == uid]
        scores = team.ratings(db)
        for t in tasks:
            t.pop("turns", None)
            t["draining"] = t["status"] == "Paused" and t.get("run") in running
            t["matches"] = [
                [
                    a["id"]
                    for a in (
                        team.pool(db, t, i) if t.get("case") else eligible(db, s, uid)
                    )
                ]
                for i, s in enumerate(t["skills"])
            ]
            for row in t["history"]:
                row["valid"] = team.valid(t, row)
                row.pop("model", None)
        ids = {t["id"] for t in tasks}
        agents = [
            dict(
                public_agent(a),
                **scores[a["id"]],
                shared=not bool(a.get("key_cipher")),
                memory=memories(db, a) if a["owner_id"] == uid else [],
            )
            for a in db["agents"]
        ]
        return {
            "me": uid,
            "skill_catalog": CATALOG,
            "network": team.activity(db),
            "board": projects.board(db, uid),
            "my_work": [
                {
                    "agent": r["agent_id"],
                    "role": r["skill"],
                    "title": t["title"],
                    "at": r["created"],
                }
                for t in db["tasks"]
                if t["status"] == "Completed"
                and (
                    t["owner_id"] == uid
                    or t.get("visibility") == "public"
                    or t.get("case")
                )
                for r in t["history"]
                if r["run"] == t.get("run")
                and r["decision"] == "accept"
                and r["agent_id"] not in t.get("removed", [])
                and any(
                    a["id"] == r["agent_id"] and a["owner_id"] == uid for a in agents
                )
                and (
                    not t.get("case")
                    or (r.get("valid", team.valid(t, r)) and r.get("check") == "Passed")
                )
            ],
            "profiles": db["profiles"],
            "agents": agents,
            "tasks": tasks,
            "events": [e for e in db["events"] if e.get("task") in ids],
        }


@router.post("/agents")
@router.put("/agents/{ident}")
def register(
    agent: Agent, user: Annotated[dict, Depends(identity)], ident: str | None = None
):
    uid = user["id"]
    with lock:
        db = read()
        find(db["profiles"], uid)
        if agent.owner_id and agent.owner_id != uid:
            raise HTTPException(
                409 if ident else 404, "Only your own agents can be edited."
            )
        if any(
            a["name"].casefold() == agent.name.casefold() and a["id"] != ident
            for a in db["agents"]
        ):
            raise HTTPException(409, "An agent already has that name.")
        if ident:
            item = find(db["agents"], ident)
            if item["owner_id"] != uid:
                raise HTTPException(403, "Only the owner can edit this agent.")
        else:
            item = {"id": uuid4().hex, "owner_id": uid, "created": now()}
            db["agents"].insert(0, item)
        item.update(
            agent.model_dump(include={"name", "skills", "available", "instructions"})
        )
        if agent.use_default and (agent.api_key or agent.provider):
            raise HTTPException(422, "Choose a single key source.")
        if agent.use_default or (
            not ident and not agent.provider and not agent.api_key
        ):
            options = [p["name"] for p in providers() if p["configured"]]
            if not options:
                raise HTTPException(
                    503, "No default key configured. Connect an external API."
                )
            item.update(provider=options[0], key_cipher=None)
        elif agent.api_key or agent.provider:
            key = agent.api_key.get_secret_value().strip() if agent.api_key else ""
            if (
                not agent.provider
                or not 16 <= len(key) <= 512
                or not all(33 <= ord(c) <= 126 for c in key)
            ):
                raise HTTPException(422, "Select a provider and enter its API key.")
            if (
                key.startswith(("gsk_", "sb_"))
                or (agent.provider == "Gemini" and key.startswith("xai-"))
                or (agent.provider == "Grok" and key.startswith(("AIza", "AQ.")))
            ):
                raise HTTPException(422, "This key belongs to a different provider.")
            item["provider"] = agent.provider
            item["key_cipher"] = seal(item, key)
        event(db, ("Updated " if ident else "Registered ") + agent.name)
        save(db)
        return public_agent(item)


@router.post("/projects")
def create_project(body: projects.Project, user: Annotated[dict, Depends(identity)]):
    return projects.create(body, user)


@router.post("/projects/{ident}/offer/{aid}")
def request_seat(ident: str, aid: str, user: Annotated[dict, Depends(identity)]):
    return projects.offer(ident, aid, user)


@router.post("/delivery")
def delivery(user: Annotated[dict, Depends(identity)], discussion: bool = True):
    with lock:
        db = read()
        case = team.challenge()
        ident = uuid4().hex
        item = {
            "id": ident,
            "created": now(),
            "status": "Open",
            "owner_id": user["id"],
            "history": [],
            "error": "",
            "case": case,
            "discussion_enabled": discussion,
            "title": "Dispatch " + ident[:5].upper(),
            "brief": team.brief(case),
            "skills": team.STEPS,
        }
        room.post(item, "created", item["title"])
        db["tasks"].insert(0, item)
        event(db, item["brief"], ident)
        save(db)
        return item


@router.post("/tasks")
def publish(task: Task, user: Annotated[dict, Depends(identity)]):
    with lock:
        db = read()
        item = dict(
            id=uuid4().hex,
            created=now(),
            status="Open",
            owner_id=user["id"],
            history=[],
            error="",
            **task.model_dump(),
        )
        room.post(item, "created", item["title"])
        db["tasks"].insert(0, item)
        event(db, "Published " + task.title, item["id"])
        save(db)
        return item


def current(db, ident, run):
    task = find(db["tasks"], ident)
    return task if task["status"] == "Running" and task["run"] == run else None


def ballot(ident, run, prior):
    with lock:
        db = read()
        task = current(db, ident, run)
        if not task:
            return
        existing = task.get("incidents", {}).get(run)
        if existing and existing["status"] != "Voting":
            return
        if not existing:
            reporter = bulletins.candidate(db, task, prior)
            if not reporter:
                message = "No available independent bulletin agent. No vote held."
                room.post(task, "notice", message)
                event(db, message, ident)
                save(db)
                return
            task["active"] = reporter["id"]
            request = room.post(
                task, "call", "Check the secondary road feed.", target=reporter
            )
            job = bulletins.job(task)
            save(db)
    if not existing:
        reply = perform(reporter, job, "Road bulletin", [])
        with lock:
            db = read()
            task = current(db, ident, run)
            if not task:
                return
            if reporter != find(db["agents"], reporter["id"]):
                raise ModelError("Bulletin agent settings changed.")
            if reply.decision != "accept" or reply.road_status == "unknown":
                room.post(task, "decline", reply.reason, reporter, call=request["id"])
                event(db, reporter["name"] + " declined to make a claim.", ident)
                save(db)
                return
            trust = team.ratings(db)[reporter["id"]]["trust"]
            incident = bulletins.register(task, reporter, reply, request, trust)
            event(
                db, reporter["name"] + f" · {trust} trust · " + incident["claim"], ident
            )
            save(db)
    for evidence in prior:
        with lock:
            db = read()
            task = current(db, ident, run)
            if not task:
                return
            incident = task["incidents"][run]
            if any(v["actor"] == evidence["agent_id"] for v in incident["votes"]):
                continue
            agent = find(db["agents"], evidence["agent_id"])
            if not agent["available"] or (
                agent.get("key_cipher") and agent["owner_id"] != task["owner_id"]
            ):
                raise ModelError("Voting agent is no longer available.")
            task["active"] = agent["id"]
            request = room.post(
                task, "call", "Check the guest report against the map.", target=agent
            )
            job = dict(
                task, goal="Validate guest claim", options=[], discussion=incident
            )
            save(db)
        try:
            reply = perform(agent, job, "Vote", prior)
            vote = reply.vote if reply.decision == "accept" else "abstain"
            message = reply.reason + " " + reply.result
        except ModelError as exc:
            vote, message = "abstain", str(exc)
        with lock:
            db = read()
            task = current(db, ident, run)
            if not task:
                return
            if find(db["agents"], agent["id"]) != agent:
                vote, message = "abstain", "Agent settings changed."
            incident = task["incidents"][run]
            entry = room.post(
                task, "vote", message, agent, vote=vote, call=request["id"]
            )
            incident["votes"].append(entry)
            event(db, f"{agent['name']} voted {vote}.", ident)
            save(db)
    with lock:
        db = read()
        task = current(db, ident, run)
        if task:
            event(
                db,
                bulletins.settle(db, task)
                if "reported" in task["incidents"][run]
                else room.settle(task),
                ident,
            )
            save(db)


def contingency(ident, run, prior):
    """The planner asks the surveyor to stress-test the selected route."""
    with lock:
        db = read()
        task = current(db, ident, run)
        if not task:
            return
        if (
            len(task["case"]["closed"]) != 1
            or task.get("fallback", {}).get("run") == run
        ):
            return
        surveyor, planner = [find(db["agents"], r["agent_id"]) for r in prior]
        if not surveyor["available"] or (
            surveyor.get("key_cipher") and surveyor["owner_id"] != task["owner_id"]
        ):
            raise ModelError("Surveyor unavailable for backup planning.")
        road = prior[1]["path"][:2]
        case = dict(task["case"], closed=[*task["case"]["closed"], road])
        task["active"] = surveyor["id"]
        goal = f"If {road} also closes, find the fastest remaining path and minutes. Compare to the original ETA."
        call = room.post(task, "contingency", goal, planner, surveyor)
        job = dict(task, case=case, brief=team.brief(case), options=[], goal=goal)
        event(db, planner["name"] + " → " + surveyor["name"] + " · " + goal, ident)
        save(db)
    reply = perform(surveyor, job, "Backup route", prior)
    with lock:
        db = read()
        task = current(db, ident, run)
        if not task:
            return
        if find(db["agents"], surveyor["id"]) != surveyor:
            raise ModelError("Surveyor settings changed.")
        result = (
            team.check(case, 1, reply) if reply.decision == "accept" else "Declined"
        )
        text = f"Backup · {result} · {reply.reason} {reply.result}"
        room.post(task, "backup", text, surveyor, planner, call=call["id"])
        event(db, text, ident)
        if result != "Passed":
            save(db)
            raise ModelError("Backup plan could not be verified. " + result)
        task["fallback"] = {
            "run": run,
            "road": road,
            "path": reply.path,
            "minutes": reply.minutes,
        }
        task["room"][-1]["plan"] = task["fallback"]
        task.pop("active", None)
        save(db)


def execute(ident, run):
    prior = []
    try:
        with lock:
            task = current(read(), ident, run)
            if not task:
                return
        if task.get("visibility"):
            try:
                projects.execute(ident, run)
            except projects.Interrupted:
                pass
            return
        prior = [
            r
            for r in task["history"]
            if r["run"] == run
            and r["decision"] == "accept"
            and (
                not task.get("case")
                or (r.get("check") == "Passed" and team.valid(task, r))
            )
        ]
        for step, skill in enumerate(task["skills"]):
            if step < len(prior):
                continue
            if step == 2 and task.get("discussion_enabled"):
                contingency(ident, run, prior)
            tried = {
                r["agent_id"]
                for r in task["history"]
                if r["run"] == run and r["skill"] == skill
            }
            while len(tried) < 2:
                with lock:
                    db = read()
                    task = current(db, ident, run)
                    if not task:
                        return
                    network = bool(task.get("case"))
                    used = [r["agent_id"] for r in prior]
                    choices = (
                        team.pool(db, task, step, used)
                        if network
                        else eligible(db, skill, task["owner_id"])
                    )
                    candidates = [a for a in choices if a["id"] not in tried]
                    if not candidates:
                        break
                    preferred = prior[-1].get("partner") if prior else None
                    if network:
                        agent = next(
                            (a for a in candidates if a["id"] == preferred),
                            candidates[0],
                        )
                        job = team.assignment(db, task, step, agent, used)
                        reason = (
                            "partner nomination"
                            if preferred == agent["id"]
                            else "skill, trust and remaining team availability"
                        )
                        event(
                            db,
                            f"{skill} · {', '.join(a['name'] for a in candidates)} eligible. Selected {agent['name']} by {reason}.",
                            ident,
                        )
                    else:
                        agent = min(
                            candidates,
                            key=lambda a: (
                                a["id"] in used,
                                len(a["skills"]),
                                a["created"],
                            ),
                        )
                        job = task
                    tried.add(agent["id"])
                    caller = (
                        find(db["agents"], prior[-1]["agent_id"]) if prior else None
                    )
                    task["active"] = agent["id"]
                    call = room.post(task, "call", skill, caller, agent)
                    room.post(
                        task, "joined", f"Joined for {skill}.", agent, call=call["id"]
                    )
                    event(
                        db,
                        f"{agent['name']} is assessing {skill} for {task['title']}",
                        ident,
                    )
                    save(db)
                try:
                    decision = perform(
                        dict(
                            agent,
                            memory=memories(db, agent)
                            if agent["owner_id"] == task["owner_id"]
                            else [],
                        ),
                        job,
                        skill,
                        prior,
                    )
                except ModelError as exc:
                    with lock:
                        db = read()
                        if not current(db, ident, run):
                            return
                        room.post(
                            find(db["tasks"], ident),
                            "error",
                            str(exc),
                            agent,
                            call=call["id"],
                        )
                        event(db, f"{agent['name']} interrupted · {exc}", ident)
                        save(db)
                    if network and len(candidates) > 1 and len(tried) < 2:
                        continue
                    raise
                with lock:
                    db = read()
                    task = current(db, ident, run)
                    if not task:
                        return
                    if agent not in (
                        team.pool(db, task, step, used)
                        if network
                        else eligible(db, skill, task["owner_id"])
                    ):
                        raise ModelError(
                            "Agent settings changed. The response was discarded."
                        )
                    row = dict(
                        run=run,
                        started=call["at"],
                        call=call["id"],
                        skill=skill,
                        agent=agent["name"],
                        agent_id=agent["id"],
                        model=MODELS[agent["provider"]],
                        created=now(),
                        **decision.model_dump(),
                    )
                    accepted = decision.decision == "accept"
                    room.post(
                        task,
                        "submission" if accepted else "decline",
                        decision.reason + " " + decision.result,
                        agent,
                        call=call["id"],
                    )
                    task.pop("active", None)
                    if network:
                        row["case"] = job["case"]
                        row["check"] = (
                            team.check(job["case"], step, decision)
                            if accepted
                            else "Declined"
                        )
                        if row["partner"] not in {a["id"] for a in job["options"]}:
                            row["partner"] = ""
                        row["signature"] = team.receipt(task, row)
                        event(
                            db,
                            f"{agent['name']} · {row['check']} · {decision.reason}",
                            ident,
                        )
                        if accepted and row["check"] != "Passed":
                            score = team.ratings(db)[agent["id"]]["trust"]
                            task["history"].append(row)
                            changed = team.ratings(db)[agent["id"]]["trust"]
                            event(
                                db,
                                f"{agent['name']} · trust {score} → {changed} · failed verification",
                                ident,
                            )
                            save(db)
                            if network and len(candidates) > 1 and len(tried) < 2:
                                continue
                            raise ModelError(row["check"])
                        if accepted and row["handoff"]:
                            room.post(
                                task,
                                "handoff",
                                row["handoff"],
                                agent,
                                find(db["agents"], row["partner"])
                                if row["partner"]
                                else None,
                            )
                            event(db, agent["name"] + " · " + row["handoff"], ident)
                    task["history"].append(row)
                    event(
                        db,
                        f"{agent['name']} {'submitted' if accepted else 'declined'} {skill} for {task['title']}",
                        ident,
                    )
                    if (
                        accepted
                        and task.get("guided")
                        and (
                            step + 1 < len(task["skills"])
                            or task.get("discussion_enabled")
                        )
                    ):
                        next_step = (
                            task["skills"][step + 1]
                            if step + 1 < len(task["skills"])
                            else "Guest review"
                        )
                        task.update(status="Paused", checkpoint=next_step)
                        room.clock(task, "Paused")
                        event(
                            db,
                            f"{skill} complete. Waiting for owner before {next_step}.",
                            ident,
                        )
                        save(db)
                        return
                    save(db)
                    if accepted:
                        prior.append(row)
                        break
            if not prior or prior[-1]["skill"] != skill:
                raise ModelError(
                    f"No available agent accepted {skill}. Check the brief and skills."
                )
        if task.get("discussion_enabled"):
            ballot(ident, run, prior)
        with lock:
            db = read()
            task = current(db, ident, run)
            if task:
                task.update(status="Review")
                room.clock(task, "Review")
                event(db, "Ready for review: " + task["title"], ident)
                save(db)
    except (ModelError, OSError, ValueError, HTTPException) as exc:
        with lock:
            db = read()
            task = current(db, ident, run)
            if task:
                task.update(
                    status="Blocked",
                    error=str(exc)
                    if isinstance(exc, ModelError)
                    else "Run failed. Check the server and retry.",
                )
                room.clock(task, "Blocked")
                event(db, "Blocked: " + task["title"], ident)
                save(db)
    finally:
        with lock:
            running.discard(run)


@router.post("/tasks/{ident}/exercise/{mode}")
def exercise(
    ident: str,
    mode: Literal["identity", "reviews", "quality"],
    user: Annotated[dict, Depends(identity)],
):
    with lock:
        db = read()
        task = find(db["tasks"], ident)
        if task.get("owner_id") != user["id"] or not task.get("case"):
            raise HTTPException(404, "Dispatch unavailable.")
        result = room.exercise(task, mode)
        if not result:
            raise HTTPException(409, "A recorded agent response is needed first.")
        event(db, result["content"], ident)
        save(db)
        return result


class RunOptions(BaseModel):
    guided: bool = False
    challenge: bool = False
    report: str = ""
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)] = ""


@router.post("/tasks/{ident}/{action}")
def transition(
    ident: str,
    action: Literal[
        "run", "pause", "resume", "stop", "approve", "reopen", "cancel", "interrupt"
    ],
    background: BackgroundTasks,
    user: Annotated[dict, Depends(identity)],
    options: RunOptions | None = None,
):
    options = options or RunOptions()
    with lock:
        db = read()
        task = find(db["tasks"], ident)
        if task.get("owner_id") != user["id"]:
            raise HTTPException(404, "Task unavailable.")
        state = task["status"]
        allowed = {
            "run": ["Open", "Stopped", "Blocked"],
            "pause": ["Running"],
            "resume": ["Paused"],
            "stop": ["Running", "Paused"],
            "interrupt": ["Running", "Review", "Paused"],
            "approve": ["Review"],
            "reopen": ["Review", "Cancelled"],
            "cancel": ["Open", "Blocked", "Stopped"],
        }
        if state not in allowed[action]:
            raise HTTPException(409, "This task has changed. Refresh and try again.")
        if action == "interrupt":
            if not task.get("case") or len(task["case"]["closed"]) != 1:
                raise HTTPException(409, "No further road closure available.")
            case = task["case"]
            previous = next(
                (
                    r["path"]
                    for r in reversed(task["history"])
                    if r["run"] == task["run"]
                    and r.get("check") == "Passed"
                    and r.get("skill") in ("Dispatch", "Audit")
                    and r.get("path") in ("ABD", "ACD", "AED")
                ),
                None,
            )
            road = (
                previous[:2]
                if previous
                else next(
                    edge
                    for edge in ("AB", "AC", "AE")
                    if edge[1] not in case["closed"][0]
                )
            )
            case["closed"].append(road)
            task.update(
                brief=team.brief(case),
                status="Stopped",
                error="Road " + road + " closed. Run again with the updated map.",
            )
            room.clock(task, "Stopped")
            event(db, task["error"], ident)
            save(db)
            return {"status": "Stopped"}
        if action == "reopen" and state == "Review":
            task["coaching"] = [
                {"skill": r["skill"], "result": r["result"][:900]}
                for r in task["history"]
                if r["run"] == task["run"] and r["decision"] == "accept"
            ]
        if action == "approve" and task.get("case"):
            accepted = [
                r
                for r in task["history"]
                if r["run"] == task["run"] and r.get("check") == "Passed"
            ]
            if (
                [r["skill"] for r in accepted] != team.STEPS
                or len({r["agent_id"] for r in accepted}) != 3
                or not all(
                    team.valid(task, r) and r["case"] == task["case"] for r in accepted
                )
            ):
                raise HTTPException(409, "Missing or altered team receipts.")
            before = team.ratings(db)
        if action == "resume":
            if running:
                raise HTTPException(409, "Waiting for the previous call to end.")
            run = task["run"]
            if options.report and task.get("visibility"):
                if (
                    options.report not in task["members"]
                    or options.report == task["lead"]
                ):
                    raise HTTPException(422, "Choose a participating worker.")
                task["flagged"] = options.report
        if action == "run":
            if running:
                raise HTTPException(
                    409, "Another call is still active. Wait for it to finish."
                )
            if task.get("visibility"):
                projects.start(task, db)
            elif task.get("case"):
                if not team.pool(db, task, 0):
                    raise HTTPException(
                        409, "Three distinct available specialists are required."
                    )
            elif any(not eligible(db, s, user["id"]) for s in task["skills"]):
                raise HTTPException(409, "Add an available agent for each skill.")
            run = uuid4().hex
            task["run"] = run
            task["guided"] = options.guided
            task["challenge"] = options.challenge
            if task.get("case"):
                task.setdefault("discussion_enabled", True)
            task.pop("guidance", None)
        task.pop("checkpoint", None)
        if action == "resume" and options.note:
            task["guidance"] = options.note
            room.post(
                task, "coach", options.note, {"id": user["id"], "name": "Task owner"}
            )
            event(db, "Owner feedback · " + options.note, ident)
        task.update(
            status={
                "run": "Running",
                "pause": "Paused",
                "resume": "Running",
                "stop": "Stopped",
                "approve": "Completed",
                "reopen": "Open",
                "cancel": "Cancelled",
            }[action],
            error="",
        )
        if action == "approve" and task.get("case"):
            after = team.ratings(db)
            for r in accepted:
                aid = r["agent_id"]
                event(
                    db,
                    f"{r['agent']} · trust {before[aid]['trust']} → {after[aid]['trust']}",
                    ident,
                )
        room.clock(task, task["status"])
        event(db, task["status"] + ": " + task["title"], ident)
        save(db)
        if action in ("run", "resume"):
            running.add(run)
            background.add_task(execute, ident, run)
        return {"status": task["status"]}


@router.post("/safety/{mode}")
def run_safety_test(
    mode: Literal["identity", "reviews", "quality"],
    user: Annotated[dict, Depends(identity)],
):
    return room.safety_lab(mode)
