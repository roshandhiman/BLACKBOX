from unittest.mock import patch

import pytest
from fastapi import HTTPException

from .materials import ModelError, Upload, read_sources


def test_grounding_and_uploads(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake")
    with patch("backend.materials.httpx.post") as post:
        answer = {"content": {"parts": [{"text": "Extracted"}]}}
        post.return_value.json.return_value = {"candidates": [answer]}
        assert (
            read_sources("summary", [Upload(name="a", data="JVBERi0=")])["text"]
            == "Extracted"
        )
        assert "tools" not in post.call_args.kwargs["json"]
        with pytest.raises(HTTPException):
            read_sources("summary", [Upload(name="bad.pdf", data="bm90YSBwZGY=")])
        with pytest.raises(ModelError):
            read_sources("news")
        assert "tools" in post.call_args.kwargs["json"]
        answer["groundingMetadata"] = {
            "groundingChunks": [
                {"web": {"uri": "https://example.org", "title": "Source"}},
                {"web": {"uri": "javascript:alert(1)"}},
            ]
        }
        assert len(read_sources("news")["links"]) == 1
