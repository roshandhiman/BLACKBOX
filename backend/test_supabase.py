from unittest.mock import patch

import httpx
import pytest
from fastapi import HTTPException

from backend.supabase import Snapshot, load


def test_write_sends_only_deltas():
    db = Snapshot(
        {
            "revision": 7,
            "events": [{"id": "old"}],
            "agents": [{"id": "abc", "available": True}],
            "tasks": [],
        }
    )
    with patch("backend.supabase.rpc", return_value=8) as rpc:
        db.persist()
        rpc.assert_not_called()
        db["agents"][0]["available"] = False
        db.persist()
        db.persist()
        rpc.assert_called_once_with(
            "blackbox_save",
            {
                "expected": 7,
                "agents_delta": [{"id": "abc", "available": False}],
                "events_delta": [],
                "tasks_delta": [],
            },
        )
        assert db["revision"] == 8


@pytest.mark.parametrize(("code", "expected"), [(409, 409), (502, 503)])
def test_supabase_failure_is_sanitized(code, expected):
    response = httpx.Response(
        code,
        text="internal payload",
        request=httpx.Request("POST", "https://example.invalid"),
    )
    with patch("backend.supabase.DatabaseSettings.client") as client:
        client.return_value.__enter__.return_value.post.return_value = response
        with pytest.raises(HTTPException) as err:
            load()
        assert err.value.status_code == expected
        assert "internal payload" not in err.value.detail


@pytest.mark.parametrize(
    "url",
    [
        "http://example.supabase.co",
        "https://example.org/t.supabase.co",
        "https://demo.supabase.co@elsewhere.test",
        "https://elsewhere.test",
    ],
)
def test_refuse_unexpected_database_destinations(monkeypatch, url):
    monkeypatch.setenv("SUPABASE_URL", url)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test")
    with patch("backend.supabase.httpx.Client") as client, pytest.raises(HTTPException):
        load()
    client.assert_not_called()
