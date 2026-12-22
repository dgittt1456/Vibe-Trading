"""API regressions for personal notes and the surface mandate-proposal endpoint.

Notes are a user-only scratchpad: create, list, update, delete, and a missing id
is a 404. ``POST /mandate/propose`` drafts clamped profiles for the user to pick
from; it writes a proposal, never a mandate.
"""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

import api_server


def _client(tmp_path: Path, monkeypatch) -> TestClient:
    # Redirect ``~/.vibe-trading`` at the home boundary so the notes document and
    # the proposal store resolve under tmp_path.
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path), raising=False)
    return TestClient(api_server.app, client=("127.0.0.1", 50000))


def test_notes_round_trip(tmp_path: Path, monkeypatch) -> None:
    client = _client(tmp_path, monkeypatch)

    created = client.post("/notes", json={"title": "Desk rules", "body": "no chasing"})
    assert created.status_code == 200
    note = created.json()["note"]
    assert note["title"] == "Desk rules"
    assert note["body"] == "no chasing"

    listed = client.get("/notes").json()["notes"]
    assert [item["id"] for item in listed] == [note["id"]]

    updated = client.put(f"/notes/{note['id']}", json={"body": "no chasing, ever"})
    assert updated.status_code == 200
    assert updated.json()["note"]["body"] == "no chasing, ever"
    assert updated.json()["note"]["title"] == "Desk rules"

    assert client.delete(f"/notes/{note['id']}").status_code == 200
    assert client.get("/notes").json()["notes"] == []


def test_notes_unknown_id_is_404(tmp_path: Path, monkeypatch) -> None:
    client = _client(tmp_path, monkeypatch)

    assert client.put("/notes/note_missing", json={"body": "x"}).status_code == 404
    assert client.delete("/notes/note_missing").status_code == 404


def test_propose_mandate_clamps_profiles(tmp_path: Path, monkeypatch) -> None:
    client = _client(tmp_path, monkeypatch)

    response = client.post(
        "/mandate/propose",
        json={
            "broker": "alpaca",
            "account_funding_usd": 10_000,
            "max_order_notional_usd": 250,
            "max_trades_per_day": 2,
            "instruments": ["equity"],
            "universe": ["aapl", "msft"],
        },
    )
    assert response.status_code == 200
    proposal = response.json()
    assert proposal["type"] == "mandate.proposal"
    assert proposal["proposal_id"].startswith("mp_")
    assert proposal["profiles"]
    for profile in proposal["profiles"]:
        assert profile["max_order_usd"] <= 250
        assert profile["daily_trade_cap"] <= 2
        assert profile["universe"] == ["AAPL", "MSFT"]


def test_propose_mandate_rejects_non_equity_for_alpaca(tmp_path: Path, monkeypatch) -> None:
    client = _client(tmp_path, monkeypatch)

    response = client.post(
        "/mandate/propose",
        json={"broker": "alpaca", "account_funding_usd": 5_000, "instruments": ["crypto"]},
    )
    assert response.status_code == 400
