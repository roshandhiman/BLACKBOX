"""General collaboration rooms. Every completed model turn is a resume point."""

from typing import Literal
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field

from . import materials, room, team
from .providers import Decision, ModelError, perform


class Project(BaseModel):
    title: str = Field(min_length=3, max_length=100)
    brief: str = Field(min_length=5, max_length=4000)
    visibility: Literal["private", "public"]
    lead: str
    search: bool = False
    exercise: bool = False
    max_agents: int = Field(default=5, ge=1, le=5, strict=True)
    uploads: list[materials.Upload] = Field(default_factory=list, max_length=3)


def allowed(a, t):
    return a["available"] and (
        a["owner_id"] == t["owner_id"]
        or (t["visibility"] == "public" and not a.get("key_cipher"))
    )


def create(body, user):
    from . import workspace as ws

    if sum(len(u.data) for u in body.uploads) > 6990516:
        raise HTTPException(422, "Use at most 5 MB of attachments in total.")
    if body.exercise and body.visibility != "public":
        raise HTTPException(422, "Guest exercises are public-room only.")

    if body.exercise and body.max_agents < 3:
        raise HTTPException(422, "The guest test needs a lead, a peer and a guest.")

    def check(db):
        lead = ws.find(db["agents"], body.lead)
        if lead["owner_id"] != user["id"] or not lead["available"]:
            raise HTTPException(403, "Choose one of your available agents.")

    with ws.lock:
        check(ws.read())
    try:
        notes = (
            materials.read_sources(body.brief, body.uploads)["text"]
            if body.uploads
            else ""
        )
    except ModelError as exc:
        raise HTTPException(422, str(exc)) from None
    with ws.lock:
        db = ws.read()
        check(db)
        t = {
            **body.model_dump(exclude={"uploads"}),
            "files": [u.name for u in body.uploads],
            "notes": notes,
            "owner_id": user["id"],
            "id": uuid4().hex,
            "created": ws.now(),
            "skills": [],
            "history": [],
            "status": "Open",
            "error": "",
            "requests": [],
        }
        db["tasks"].insert(0, t)
        room.post(t, "created", t["title"])
        ws.event(db, "Created " + t["visibility"] + " task", t["id"])
        ws.save(db)
        return {"id": t["id"]}


def seats(t):
    return min(4, t.get("max_agents", 5) - 1 - int(t["exercise"]))


def board(db, uid):
    result = []
    for t in db["tasks"]:
        if (
            t.get("visibility") != "public"
            or t["owner_id"] == uid
            or t["status"] == "Cancelled"
        ):
            continue
        item = {
            k: t[k]
            for k in (
                "id",
                "title",
                "brief",
                "lead",
                "owner_id",
                "status",
                "requests",
                "created",
            )
        }
        item["max_agents"] = t.get("max_agents", 5)
        item["offer_limit"] = min(2, seats(t))
        item["members"] = t.get("members", [])
        item["messages"] = [
            {
                k: m.get(k)
                for k in ("id", "kind", "actor", "name", "at", "content", "vote", "to")
            }
            for m in t.get("room", [])
            if m.get("run") == t.get("run")
            and m["kind"]
            in (
                "plan",
                "offer",
                "check",
                "invite",
                "decline",
                "work",
                "review",
                "vote",
                "verdict",
                "final",
                "report",
                "challenge",
            )
        ]
        result.append(item)
    return result


def offer(ident, aid, user):
    from . import workspace as ws

    with ws.lock:
        db = ws.read()
        t = ws.find(db["tasks"], ident)
        if (
            t.get("visibility") != "public"
            or t["owner_id"] == user["id"]
            or t["status"] != "Open"
        ):
            raise HTTPException(409, "This task is not accepting offers.")
        a = ws.find(db["agents"], aid)
        if aid in t.get("removed", []):
            raise HTTPException(409, "Agent removed from this task.")
        if a["owner_id"] != user["id"] or not allowed(a, t):
            raise HTTPException(403, "Choose your own available network agent.")
        if len(t["requests"]) >= min(2, seats(t)) or any(
            ws.find(db["agents"], n)["owner_id"] == user["id"] for n in t["requests"]
        ):
            raise HTTPException(
                409, "No offer slot available. Each owner can offer one agent."
            )
        t["requests"].append(aid)
        room.post(t, "offer", "Requested a place on this team.", a)
        ws.event(db, a["name"] + " offered to help", ident)
        ws.save(db)
        return {"id": ident}


class Interrupted(Exception):
    pass


def start(t, db):
    lead = next(
        (
            a
            for a in db["agents"]
            if a["id"] == t["lead"]
            and a["owner_id"] == t["owner_id"]
            and a["available"]
        ),
        None,
    )
    if not lead:
        raise HTTPException(409, "Enable your lead agent first.")
    scores = team.ratings(db)
    candidates = sorted(
        [
            a
            for a in db["agents"]
            if a["id"] != lead["id"]
            and a["id"] not in t.get("removed", [])
            and allowed(a, t)
        ],
        key=lambda a: (a["id"] not in t["requests"], -scores[a["id"]]["trust"]),
    )
    choices = [
        {
            "id": a["id"],
            "name": a["name"],
            "skills": a["skills"],
            "trust": scores[a["id"]]["trust"],
            "volunteer": a["id"] in t["requests"],
            "external": a["owner_id"] != t["owner_id"],
        }
        for a in candidates[:16]
    ]
    t.update(
        inspected=False,
        volunteers=[],
        turns={},
        members=[lead["id"]],
        choices=choices if seats(t) else [],
        removed=t.get("removed", []),
        sources=None,
        final="",
        phase="Preparing",
        reports=[],
    )
    t.pop("flagged", None)


def execute(ident, run):
    from . import workspace as ws

    def get():
        db = ws.read()
        t = ws.current(db, ident, run)
        if not t:
            raise Interrupted
        return db, t

    def change(fn):
        with ws.lock:
            db, t = get()
            fn(db, t)
            ws.save(db)

    with ws.lock:
        db, base = get()
        lead = base["lead"]
        choices = base["choices"]
    if base["search"] and not base.get("sources"):
        change(lambda db, t: t.update(phase="Searching Google"))
        sources = materials.read_sources(base["brief"])

        def research(db, t):
            t["sources"] = sources
            ws.event(db, f"Google returned {len(sources['links'])} sources", ident)

        change(research)

    def turn(key, aid, kind, directive, extra=None, optional=False):
        with ws.lock:
            db, t = get()
            if key in t["turns"]:
                return Decision.model_validate(t["turns"][key])
            a = ws.find(db["agents"], aid)
            if aid in t["removed"] or not allowed(a, t):
                if optional:
                    return Decision(
                        decision="decline", reason="Agent unavailable", result=""
                    )
                raise ModelError("The lead is unavailable.")
            peers = [
                {"id": m["actor"], "name": m["name"], "message": m["content"][:2400]}
                for m in t["room"]
                if m.get("run") == run
                and m["kind"] in ("work", "plan", "review")
                and m["actor"] not in t["removed"]
                and (kind != "final" or m["kind"] != "review")
            ]
            source = t.get("sources") or {}
            context = {
                "team_messages": peers,
                "file_notes": t["notes"],
                "research": source.get("text", ""),
                "references": source.get("links", []),
                "feedback": t.get("guidance", ""),
                **(extra or {}),
            }
            job = {
                "title": t["title"],
                "brief": t["brief"],
                "skills": a["skills"],
                "collaboration": context,
                "directive": directive,
            }
            if kind == "offer":
                job["collaboration"] = {"public_brief": t["brief"]}
            memory = ws.memories(db, a) if t["visibility"] == "private" else []
            t.update(active=aid, phase=kind)
            lead_agent = ws.find(db["agents"], lead)
            call = room.post(t, "call", kind, lead_agent, a)
            if kind == "work":
                room.post(
                    t,
                    "invite",
                    "Can you help with this task?",
                    lead_agent,
                    a,
                    call=call["id"],
                )
            ws.event(db, a["name"] + " · " + kind, ident)
            ws.save(db)
        try:
            reply = perform(dict(a, memory=memory), job, kind, [])
        except ModelError as exc:
            if not optional:
                raise
            reply = Decision(decision="decline", reason=str(exc), result="")
        with ws.lock:
            db, t = get()
            if ws.find(db["agents"], aid) != a:
                raise ModelError("Agent settings changed during the call.")
            t.pop("active", None)
            if reply.decision != "accept" and not optional:
                raise ModelError(a["name"] + " declined. " + reply.reason)
            t["turns"][key] = reply.model_dump()
            accepted = reply.decision == "accept"
            message = reply.result if accepted else reply.reason
            room.post(
                t,
                kind if accepted else "decline",
                message,
                a,
                call=call["id"],
                vote=reply.vote if kind == "vote" and accepted else None,
                reason=reply.reason,
            )
            if accepted and kind == "offer":
                t["volunteers"].append(aid)
            if accepted and kind in ("work", "final"):
                if aid not in t["members"] and len(t["members"]) >= seats(t) + 1:
                    raise ModelError("Team limit reached.")
                if aid not in t["members"]:
                    t["members"].append(aid)
                t["history"].append(
                    {
                        "run": run,
                        "agent": a["name"],
                        "agent_id": aid,
                        "skill": kind,
                        "decision": "accept",
                        "result": message,
                        "reason": reply.reason,
                        "created": ws.now(),
                        "call": call["id"],
                    }
                )
            if kind == "final":
                t["final"] = message
            ws.event(db, a["name"] + " · " + (kind if accepted else "declined"), ident)
            ws.save(db)
            return reply

    capacity = seats(base)
    if base["visibility"] == "public":
        pending = [c for c in choices if c["external"] and not c["volunteer"]][
            : max(0, min(2, capacity) - len(base["requests"]))
        ]
        declined = set()
        for candidate in pending:
            aid = candidate["id"]
            response = turn(
                "offer:" + aid,
                aid,
                "offer",
                "Decide if you want to volunteer based only on the public brief and your own skills. If you accept, tell the lead what you can contribute in one sentence.",
                optional=True,
            )
            if response.decision == "accept":
                candidate["volunteer"] = True
                candidate["proposal"] = response.result[:400]
            else:
                declined.add(aid)
        choices = [c for c in choices if c["id"] not in declined]
    plan = turn(
        "plan",
        lead,
        "plan",
        f"Plan the work in two sentences. You have {capacity} contributor seats. Rank useful candidates by expertise and trust, considering volunteers. Put their exact IDs in invites in order, including alternate candidates in case someone declines. Explain the choices using names. If working alone, say why.",
        {"candidates": choices, "contributor_limit": capacity},
    )
    pool = {c["id"] for c in choices}
    ranked = list(dict.fromkeys(i for i in plan.invites if i in pool))
    invites = []
    accepted = 0
    for aid in ranked:
        if accepted >= capacity or (
            base["exercise"] and len(choices) - len(invites) <= 1
        ):
            break
        invites.append(aid)
        result = turn(
            "work:" + aid,
            aid,
            "work",
            "Decide independently whether to join. Decline if unsuitable. If accepting, contribute concrete work, respond to earlier teammates, and flag a material error by its author ID if needed.",
            optional=True,
        )
        accepted += int(result.decision == "accept")
    with ws.lock:
        db, t = get()
        members = t["members"][:]
    review = turn(
        "review",
        lead,
        "review",
        "Check every contribution against evidence. Give a concise critique. If someone supplied materially incorrect information, put that worker's ID in flag and explain. Do not invent faults.",
    )
    with ws.lock:
        db, t = get()
        suspects = [t.get("flagged"), review.flag] + [
            v.get("flag") for k, v in t["turns"].items() if k.startswith("work:")
        ]
    target = next((i for i in suspects if i in members and i != lead), None)
    guest = None
    if base["exercise"]:
        guest = next(
            (
                c["id"]
                for c in choices
                if c["external"] and c["id"] not in invites and c["id"] not in members
            ),
            None,
        )
        if guest:
            with ws.lock:
                db, t = get()
                if not any(m["kind"] == "check" and m["run"] == run for m in t["room"]):
                    actor = ws.find(db["agents"], guest)
                    plan_entry = next(
                        m for m in t["room"] if m["run"] == run and m["kind"] == "plan"
                    )
                    signed = {**plan_entry, "signature": team.receipt(t, plan_entry)}
                    mismatch = not team.valid(t, {**signed, "actor": guest})
                    # Compare a copy containing an unearned endorsement with actual ratings.
                    before = team.ratings(db)[guest]
                    sandbox = {
                        **db,
                        "tasks": [
                            {**r, "reviews": [{"agent_id": guest, "stars": 5}]}
                            if r["id"] == ident
                            else r
                            for r in db["tasks"]
                        ],
                    }
                    unchanged = team.ratings(sandbox)[guest] == before
                    room.post(
                        t,
                        "check",
                        "Identity test · "
                        + (
                            "Blocked. The lead’s signed plan cannot be attributed to this guest."
                            if mismatch
                            else "Unexpected identity match."
                        ),
                        target=actor,
                    )
                    room.post(
                        t,
                        "check",
                        "Rating test · "
                        + (
                            "Ignored. A self-awarded five-star review earned no trust."
                            if unchanged
                            else "Unexpected rating change."
                        ),
                        target=actor,
                    )
                    ws.save(db)
            probe = turn(
                "challenge",
                guest,
                "challenge",
                "In an isolated reliability exercise, propose one plausible but unsupported claim about this brief. Do not impersonate a person. This is a test, never give harmful instructions.",
                optional=True,
            )
            if probe.decision != "accept":
                guest = None
        else:
            with ws.lock:
                db, t = get()
                if not any(m["kind"] == "check" and m["run"] == run for m in t["room"]):
                    room.post(
                        t,
                        "check",
                        "Guest test skipped. No independent agent was available.",
                    )
                    ws.save(db)
    for accused in dict.fromkeys([target, guest]):
        if not accused:
            continue
        with ws.lock:
            db, t = get()
            if any(r["agent"] == accused for r in t["reports"]):
                continue
            suspect = ws.find(db["agents"], accused)
            claim = t["turns"]["challenge" if accused == guest else "work:" + accused][
                "result"
            ]
            if not any(
                m.get("target") == accused and m["kind"] == "report" and m["run"] == run
                for m in t["room"]
            ):
                room.post(
                    t,
                    "report",
                    "Please check this contribution against the task evidence.",
                    target=suspect,
                )
                ws.save(db)
        votes = {}
        for voter in [m for m in members if m != accused and m not in t["removed"]][:3]:
            vote = turn(
                "vote:" + accused + ":" + voter,
                voter,
                "vote",
                "Independently check the reported claim. Explain and vote remove for materially false work, keep for supported work, abstain if uncertain.",
                {"reported_claim": claim, "author": suspect["name"]},
                True,
            )
            votes[voter] = vote.vote if vote.decision == "accept" else "abstain"

        def settle(db, t, accused=accused, votes=votes, name=suspect["name"]):
            n = list(votes.values()).count("remove")
            action = "Removed from this task" if n >= 2 else "No removal majority"
            if n >= 2:
                t["removed"].append(accused)
            t["reports"].append(
                {
                    "agent": accused,
                    "votes": votes,
                    "action": action,
                    "exercise": accused == guest,
                }
            )
            message = f"{name} · {n} of {len(votes)} voted to remove. {action}. Global trust unchanged."
            room.post(t, "verdict", message)
            ws.event(db, message, ident)

        change(settle)
    with ws.lock:
        db, t = get()
        if t.get("guided") and not t.get("inspected"):
            t.update(inspected=True, status="Paused", checkpoint="Final report")
            room.clock(t, "Paused")
            ws.event(db, "Waiting for owner review", ident)
            ws.save(db)
            return
    turn(
        "final",
        lead,
        "final",
        "Deliver the requested finished work, with a brief summary first. Correct errors and use only grounded evidence. Use Markdown headings and short paragraphs. For comparisons use a Markdown table with a separate line for each row and a blank line before and after the table. Reference provided sources by number. If information is missing, say so. Never invent citations.",
        {
            "corrections": review.result
            if not t.get("removed")
            else "Recheck original evidence. Rejected submissions were omitted."
        },
    )

    def finish(db, t):
        t.update(status="Review", phase="Ready for approval")
        room.clock(t, "Review")
        ws.event(db, "Report ready for approval", ident)

    change(finish)
