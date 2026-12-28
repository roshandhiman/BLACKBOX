from unittest.mock import patch

from backend import seed
from backend.supabase import Snapshot


def test_seed_preserves_edits_and_does_not_create_work():
    people = [
        {"id": str(i), "display_name": name} for i, name in enumerate(seed.PEOPLE)
    ]
    db = Snapshot(
        {"agents": [], "events": [], "profiles": people, "tasks": [], "revision": 0}
    )
    with (
        patch.object(seed, "create_people", return_value=people),
        patch.object(seed, "load", return_value=db),
        patch.object(db, "persist"),
    ):
        seed.seed()
        db["agents"][0]["available"] = False
        seed.seed()
    assert not db["tasks"]
    assert len(db["events"]) == len(seed.ROSTER)
    assert len({a["owner_id"] for a in db["agents"]}) == len(people)
    assert not db["agents"][0]["available"]
    assert [a["name"] for a in db["agents"]] == [a[0] for a in seed.ROSTER]
