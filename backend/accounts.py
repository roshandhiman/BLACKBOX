import json

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, Request

from .supabase import DatabaseSettings


def identity(request: Request):
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(401, "Please sign in.")
    try:
        with DatabaseSettings().client() as client:
            response = client.get("/auth/v1/user", headers={"Authorization": auth})
            if response.status_code in (401, 403):
                raise HTTPException(401, "Please sign in again.")
            response.raise_for_status()
            user = response.json()
            if not user.get("email_confirmed_at") or user.get("is_anonymous"):
                raise HTTPException(403, "Confirm your email before signing in.")
            return user
    except httpx.HTTPError:
        raise HTTPException(503, "Could not verify your session.") from None


def join(user):
    uid = user["id"]
    name = (
        str(user.get("user_metadata", {}).get("display_name", "")).strip()[:42]
        or "Member"
    )
    try:
        with DatabaseSettings().client() as client:
            response = client.post(
                "/rest/v1/profiles",
                headers={"Prefer": "resolution=ignore-duplicates"},
                params={"on_conflict": "id"},
                json={
                    "id": uid,
                    "display_name": name + " · " + uid[:6],
                    "school_id": "blackbox",
                },
            )
            response.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(503, "Unable to create your profile.") from None


def vault():
    try:
        return Fernet(DatabaseSettings().agent_master_key.get_secret_value())
    except ValueError:
        raise HTTPException(503, "Agent key storage is unavailable.") from None


def seal(agent, key):
    return (
        vault()
        .encrypt(
            json.dumps(
                [agent["id"], agent["owner_id"], agent["provider"], key]
            ).encode()
        )
        .decode()
    )


def unlock(agent):
    try:
        ident, owner, provider, key = json.loads(vault().decrypt(agent["key_cipher"]))
        if (ident, owner, provider) != (
            agent["id"],
            agent["owner_id"],
            agent["provider"],
        ):
            raise InvalidToken
        return key
    except InvalidToken:
        raise HTTPException(503, "Reconnect this agent's key.") from None
