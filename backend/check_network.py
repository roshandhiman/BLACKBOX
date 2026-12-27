"""Read-only check for the linked Supabase demo. No credentials or prompts in output."""

from .supabase import DatabaseSettings, load


def verify():
    state = load()
    settings = DatabaseSettings()
    key = settings.supabase_publishable_key.get_secret_value()
    if not key:
        raise RuntimeError("Missing publishable key")
    with settings.client() as client:
        response = client.get("/auth/v1/admin/users", params={"per_page": 1000})
        response.raise_for_status()
        accounts = {
            user["id"]
            for user in response.json()["users"]
            if user["role"] == "authenticated"
        }
        public = {"apikey": key}
        client.get("/auth/v1/settings", headers=public).raise_for_status()
        for table in ("school", "agents", "profiles", "tasks", "activity"):
            response = client.get(
                "/rest/v1/" + table, params={"select": "id", "limit": 1}, headers=public
            )
            if response.status_code not in (401, 403):
                raise RuntimeError(
                    f"Unexpected public response on {table}: {response.status_code}"
                )
        response = client.post("/rest/v1/rpc/blackbox_read", headers=public, json={})
        if response.status_code not in (401, 403):
            raise RuntimeError("Public RPC access was not denied")
    profiles = {profile["id"] for profile in state["profiles"]}
    if not profiles or not profiles.issubset(accounts):
        raise RuntimeError("One or more profiles lack a matching Auth user")
    if not all(a["owner_id"] in profiles for a in state["agents"]):
        raise RuntimeError("Missing owner")
    print("Private tables and owner links checked.")
    for name in ("profiles", "agents", "tasks", "events"):
        print(name, len(state[name]))


if __name__ == "__main__":
    verify()
