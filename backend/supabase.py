"""Server-only persistence. The Supabase secret never leaves this process."""

import re
from copy import deepcopy
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    agent_master_key: SecretStr = SecretStr("")
    supabase_url: str = ""
    supabase_secret_key: SecretStr = SecretStr("")
    supabase_publishable_key: SecretStr = SecretStr("")

    def client(self):
        url = self.supabase_url.rstrip("/")
        key = self.supabase_secret_key.get_secret_value().strip()
        if not key or not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url):
            raise HTTPException(503, "Configure Supabase on the server.")
        return httpx.Client(
            base_url=url, headers={"apikey": key}, timeout=15, trust_env=False
        )


def rpc(method: Literal["blackbox_read", "blackbox_save"], payload: dict):
    try:
        with DatabaseSettings().client() as client:
            response = client.post("/rest/v1/rpc/" + method, json=payload)
        if response.status_code == 409:
            raise HTTPException(409, "The workspace changed. Refresh and try again.")
        response.raise_for_status()
        return response.json()
    except httpx.HTTPError, ValueError:
        raise HTTPException(
            503, "Supabase is unavailable. Check the connection and migrations."
        ) from None


class Snapshot(dict):
    """Track only changed rows, leaving previous history untouched."""

    def __init__(self, data):
        super().__init__(data)
        self.remember()

    def remember(self):
        self.original = {
            group: {item["id"]: deepcopy(item) for item in self[group]}
            for group in ("agents", "tasks", "events")
        }

    def persist(self):
        changes = {
            group + "_delta": [
                item for item in self[group] if original.get(item["id"]) != item
            ]
            for group, original in self.original.items()
        }
        if any(changes.values()):
            self["revision"] = rpc(
                "blackbox_save", {"expected": self["revision"], **changes}
            )
            self.remember()


def load():
    data = rpc("blackbox_read", {})
    if not isinstance(data, dict):
        raise HTTPException(503, "Apply the BLACKBOX schema first.")
    return Snapshot(data)
