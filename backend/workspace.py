"""Single-operator prototype. Supabase-backed demo. Keep access on loopback."""

from datetime import UTC, datetime
from threading import RLock
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from .providers import MODELS, ModelError, perform, providers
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
    for task in db["tasks"]:
        if task["status"] == "Running" and task["run"] not in running:
            task.update(
                status="Stopped",
                error="Server restarted. Run again to resume from the beginning.",
            )
            event(db, "Run interrupted: " + task["title"], task["id"])
            save(db)
    return db


def find(items, ident):
    for item in items:
        if item["id"] == ident:
            return item
    raise HTTPException(404, "Item no longer exists.")


def eligible(db, skill):
    return [
        a
        for a in db["agents"]
        if a["available"] and skill.casefold() in [s.casefold() for s in a["skills"]]
    ]


@router.get("")
def workspace():
    with lock:
        db = read()
        for t in db["tasks"]:
            t["matches"] = [[a["id"] for a in eligible(db, s)] for s in t["skills"]]
            for row in t["history"]:
                row.pop("model", None)
        for a in db["agents"]:
            a.pop("provider", None)
        return {key: db[key] for key in ("agents", "profiles", "tasks", "events")}


@router.post("/agents")
@router.put("/agents/{ident}")
def register(agent: Agent, ident: str | None = None):
    with lock:
        db = read()
        if any(
            a["name"].casefold() == agent.name.casefold() and a["id"] != ident
            for a in db["agents"]
        ):
            raise HTTPException(409, "An agent already has that name.")
        if ident:
            item = find(db["agents"], ident)
            if agent.owner_id is not None and agent.owner_id != item["owner_id"]:
                raise HTTPException(409, "Changing ownership is not supported.")
            item.update(agent.model_dump(exclude={"owner_id"}))
        else:
            find(db["profiles"], agent.owner_id)
            configured = [p["name"] for p in providers() if p["configured"]]
            if not configured:
                raise HTTPException(503, "No AI credentials configured.")
            selected = configured[len(db["agents"]) % len(configured)]
            item = dict(
                id=uuid4().hex, created=now(), provider=selected, **agent.model_dump()
            )
            db["agents"].insert(0, item)
        event(db, ("Updated " if ident else "Registered ") + agent.name)
        save(db)
        return {k: v for k, v in item.items() if k != "provider"}


@router.post("/tasks")
def publish(task: Task):
    with lock:
        db = read()
        item = dict(
            id=uuid4().hex,
            created=now(),
            status="Open",
            history=[],
            error="",
            **task.model_dump(),
        )
        db["tasks"].insert(0, item)
        event(db, "Published " + task.title, item["id"])
        save(db)
        return item


def current(db, ident, run):
    task = find(db["tasks"], ident)
    return task if task["status"] == "Running" and task["run"] == run else None


def execute(ident, run):
    prior = []
    try:
        with lock:
            task = current(read(), ident, run)
            if not task:
                return
        for skill in task["skills"]:
            tried = set()
            while len(tried) < 2:
                with lock:
                    db = read()
                    task = current(db, ident, run)
                    if not task:
                        return
                    candidates = [
                        a for a in eligible(db, skill) if a["id"] not in tried
                    ]
                    if not candidates:
                        break
                    # Prefer distinct collaborators and then more specialized profiles.
                    agent = min(
                        candidates,
                        key=lambda a: (
                            any(r["agent_id"] == a["id"] for r in prior),
                            len(a["skills"]),
                            a["created"],
                        ),
                    )
                    tried.add(agent["id"])
                    event(
                        db,
                        f"{agent['name']} is assessing {skill} for {task['title']}",
                        ident,
                    )
                    save(db)
                decision = perform(agent, task, skill, prior)
                with lock:
                    db = read()
                    task = current(db, ident, run)
                    if not task:
                        return
                    if agent not in eligible(db, skill):
                        raise ModelError(
                            "Agent settings changed. The response was discarded."
                        )
                    row = dict(
                        run=run,
                        skill=skill,
                        agent=agent["name"],
                        agent_id=agent["id"],
                        model=MODELS[agent["provider"]],
                        created=now(),
                        **decision.model_dump(),
                    )
                    task["history"].append(row)
                    accepted = decision.decision == "accept"
                    event(
                        db,
                        f"{agent['name']} {'submitted' if accepted else 'declined'} {skill} for {task['title']}",
                        ident,
                    )
                    save(db)
                    if accepted:
                        prior.append(row)
                        break
            if not prior or prior[-1]["skill"] != skill:
                raise ModelError(
                    f"No available agent accepted {skill}. Check the brief and skills."
                )
        with lock:
            db = read()
            task = current(db, ident, run)
            if task:
                task.update(status="Review")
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
                event(db, "Blocked: " + task["title"], ident)
                save(db)
    finally:
        with lock:
            running.discard(run)


@router.post("/tasks/{ident}/{action}")
def transition(
    ident: str,
    action: Literal["run", "stop", "approve", "reopen", "cancel"],
    background: BackgroundTasks,
):
    with lock:
        db = read()
        task = find(db["tasks"], ident)
        state = task["status"]
        allowed = {
            "run": ["Open", "Stopped", "Blocked"],
            "stop": ["Running"],
            "approve": ["Review"],
            "reopen": ["Review", "Cancelled"],
            "cancel": ["Open", "Blocked", "Stopped"],
        }
        if state not in allowed[action]:
            raise HTTPException(409, "This task has changed. Refresh and try again.")
        if action == "run":
            if running:
                raise HTTPException(
                    409, "Another call is still active. Wait for it to finish."
                )
            if any(not eligible(db, s) for s in task["skills"]):
                raise HTTPException(409, "Add an available agent for each skill.")
            run = uuid4().hex
            task["run"] = run
        task.update(
            status={
                "run": "Running",
                "stop": "Stopped",
                "approve": "Completed",
                "reopen": "Open",
                "cancel": "Cancelled",
            }[action],
            error="",
        )
        event(db, task["status"] + ": " + task["title"], ident)
        save(db)
        if action == "run":
            running.add(run)
            background.add_task(execute, ident, run)
        return {"status": task["status"]}
