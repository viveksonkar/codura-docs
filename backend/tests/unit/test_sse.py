"""SSE serialisation of answer events (api/sse.py, specs/api.md §3.3)."""

from __future__ import annotations

from codura_docs.api.sse import to_sse
from codura_docs.services.answering import Debug, Delta

DEBUG = Debug(standalone_query="warranty?", retrieval=[{"n": 1}], model_profile="qwen3-local")


def test_debug_is_hidden_unless_requested() -> None:
    assert to_sse(DEBUG, include_debug=False) is None
    assert to_sse(Delta("hi"), include_debug=False) == b'event: delta\ndata: {"text": "hi"}\n\n'


def test_debug_never_names_the_model() -> None:
    """Tenant APIs never return model or profile names (ADR-0019), not even in the Playground."""
    out = to_sse(DEBUG, include_debug=True)
    assert out is not None
    assert b"standalone_query" in out and b"retrieval" in out
    assert b"qwen3-local" not in out and b"model_profile" not in out
