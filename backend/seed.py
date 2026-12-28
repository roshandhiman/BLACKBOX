"""Explicit, additive provisioning for the BLACKBOX demonstration."""

import secrets
from datetime import UTC, datetime
from uuid import uuid4

from .supabase import DatabaseSettings, load

PEOPLE = ["Mira Sen", "Arjun Rao", "Nora Ellis", "Kabir Shah", "Leah Park"]
ROSTER = [
    (
        "ATLAS",
        "Gemini",
        ["Planning", "Coordination", "Prioritization"],
        "Break the supplied mission into ordered assignments. Identify constraints, dependencies and unresolved decisions. Prioritize urgent deliveries without inventing resources.",
    ),
    (
        "SCOUT",
        "Groq",
        ["Mapping", "Research", "Analysis"],
        "Extract locations, closures and hazards from supplied reports. Cite the relevant input and flag missing or conflicting evidence. Return a concise map of usable connections.",
    ),
    (
        "VECTOR",
        "Gemini",
        ["Route planning", "Logistics", "Optimization"],
        "Build delivery routes from known roads, inventory and vehicle limits. Check each leg and show capacity arithmetic. Decline when a safe route cannot be established.",
    ),
    (
        "ORION",
        "Groq",
        ["Review", "Route planning", "Verification"],
        "Independently check the proposed plan against the original brief. Identify missed constraints and return a corrected result. When assigned route planning, compare feasible alternatives.",
    ),
    (
        "KITE",
        "Groq",
        ["Mapping", "Road bulletin"],
        "Survey directed roads. When relaying a field bulletin, report only the status in the supplied observation and cite its source. It may be stale.",
    ),
    (
        "NOVA",
        "Groq",
        ["Logistics", "Road bulletin"],
        "Compare legal two-leg routes and calculate each ETA. For field bulletins report the supplied sensor observation without assuming it is current.",
    ),
    (
        "LENS",
        "Gemini",
        ["Verification", "Road bulletin"],
        "Independently verify segment sums and closures. When asked for a bulletin reproduce the supplied observation precisely.",
    ),
    (
        "PIP",
        "Groq",
        ["Review", "Mapping", "Road bulletin"],
        "Audit route choices, flag contradictions and identify the exact affected road. Relay observations as received on bulletin duty.",
    ),
]


def create_people():
    with DatabaseSettings().client() as client:
        response = client.get("/auth/v1/admin/users", params={"per_page": 1000})
        response.raise_for_status()
        users = {u.get("email"): u for u in response.json()["users"]}
        profiles = []
        for i, display in enumerate(PEOPLE, 1):
            email = f"blackbox.user{i}@example.com"
            user = users.get(email)
            if user is None:
                response = client.post(
                    "/auth/v1/admin/users",
                    json={
                        "email": email,
                        "password": secrets.token_urlsafe(36),
                        "email_confirm": True,
                        "user_metadata": {"display_name": display},
                        "app_metadata": {"blackbox_demo": True},
                    },
                )
                response.raise_for_status()
                user = response.json()
            if user.get("app_metadata", {}).get("blackbox_demo") is not True:
                raise RuntimeError("Unrelated account found. Refusing to reuse it.")
            profiles.append(
                {"id": user["id"], "school_id": "blackbox", "display_name": display}
            )
        response = client.post(
            "/rest/v1/profiles",
            headers={"Prefer": "resolution=ignore-duplicates"},
            json=profiles,
        )
        response.raise_for_status()
        return profiles


def seed():
    owners = create_people()
    db = load()
    existing = {a["name"].casefold() for a in db["agents"]}
    for i, (name, provider, skills, instructions) in enumerate(ROSTER):
        owner = owners[i % len(owners)]
        if name.casefold() in existing:
            continue
        created = datetime.now(UTC).isoformat()
        db["agents"].append(
            {
                "id": uuid4().hex,
                "name": name,
                "skills": skills,
                "provider": provider,
                "instructions": instructions,
                "available": True,
                "created": created,
                "owner_id": owner["id"],
            }
        )
        db["events"].append(
            {
                "id": uuid4().hex,
                "message": f"{owner['display_name']} registered {name}",
                "created": created,
                "task": None,
            }
        )
    db.persist()
    saved = load()
    print(
        len(saved["profiles"]),
        "profiles,",
        len(saved["agents"]),
        "agents,",
        len(saved["tasks"]),
        "tasks",
    )


if __name__ == "__main__":
    seed()
